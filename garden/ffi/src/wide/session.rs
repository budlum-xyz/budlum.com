//! One connection between the nodes of two phones, carried over whatever
//! there is between the phones at the moment.
//!
//! A relay on the open internet lends itself for a couple of minutes and a
//! hundred kilobytes, a hole punched through two routers comes a few seconds
//! later, and a phone changes from Wi-Fi to its mobile network in the middle
//! of a sentence. The nodes should notice none of it. So each side keeps what
//! the other has not confirmed, and when the stream under a session ends the
//! next one goes on from the byte the other side has.

use std::collections::VecDeque;
use std::io;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use libp2p::futures::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::io::{AsyncReadExt as _, AsyncWriteExt as _};
use tokio::net::TcpStream;
use tokio::sync::mpsc;
use tokio::task::JoinHandle;

use super::greeting::{self, Hello, Kind};

/// A session's name.
pub type Id = [u8; 16];

/// The most one side keeps for the other: what is on its way.
///
/// A window empties once in every round trip: over the sea and back, with as
/// much as a good line carries meanwhile.
const WINDOW: usize = 6 * 1024 * 1024;
/// The largest piece written at once.
const CHUNK: usize = 16 * 1024;
/// The smallest that is worth it at the end of a circuit.
const LEAST: usize = 1024;
/// The largest piece read.
const MAX_FRAME: usize = 64 * 1024;
/// How much may arrive before it is confirmed, and how long the rest waits.
/// Most of what one node says to another is answered within that, and then the
/// confirmation goes with the answer and wakes nobody by itself.
const CONFIRM: u64 = 64 * 1024;
const CONFIRM_IN: Duration = Duration::from_millis(250);
/// How long a session waits for something to carry it.
const PATIENCE: Duration = Duration::from_secs(40);
/// How long what was said may go without a word from the other side before
/// the way it went is taken for dead. A connection says so itself only much
/// later, and while nothing is said nobody has to know.
const UNHEARD: Duration = Duration::from_secs(12);
/// How long the last word of a session has to get out.
pub const LAST: Duration = Duration::from_millis(200);

const DATA: u8 = 1;
const SEEN: u8 = 2;
const END: u8 = 3;

/// What has passed on a connection, and what may.
///
/// A relay lends itself for so many bytes and then cuts the circuit. What is
/// on its way at that moment is lost and goes once more, over a circuit that
/// is cut in its turn. A session stops short of that: all it sent arrives,
/// and it goes on where the next circuit begins.
#[derive(Debug, Clone)]
pub struct Load {
    passed: Arc<AtomicU64>,
    ask: u64,
    most: u64,
}

impl Load {
    /// Of a way nobody cuts.
    #[must_use]
    pub fn free() -> Self {
        Self {
            passed: Arc::default(),
            ask: u64::MAX,
            most: u64::MAX,
        }
    }

    /// Of a circuit that is cut after `bytes`, both directions together. The
    /// next one is wanted from `ask` of them on, and nothing more goes after
    /// `most`: the rest is for what the two phones say besides.
    #[must_use]
    pub fn of(bytes: u64, ask: f64, most: f64) -> Self {
        let part = |of: f64| (bytes as f64 * of) as u64;
        Self {
            passed: Arc::default(),
            ask: part(ask),
            most: part(most),
        }
    }

    #[must_use]
    pub fn passed(&self) -> u64 {
        self.passed.load(Ordering::Relaxed)
    }

    /// So much more has passed.
    pub fn add(&self, bytes: usize) {
        self.passed.fetch_add(bytes as u64, Ordering::Relaxed);
    }

    /// How much of a frame may still go: nothing, before it is hardly any.
    fn room(&self) -> usize {
        let left = self.most.saturating_sub(self.passed());
        usize::try_from(left).map_or(CHUNK, |left| if left < LEAST { 0 } else { left.min(CHUNK) })
    }
}

/// A stream a session may go on with.
pub enum Offer<S> {
    /// This side opened it: `hello` is still to be said, and the answer is
    /// checked with `check`.
    Ours {
        stream: S,
        hello: Hello,
        check: Box<dyn Fn(&Hello) -> bool + Send>,
        load: Load,
    },
    /// The other side opened it and has `theirs` bytes of the session;
    /// `answer` is still to be given.
    Theirs {
        stream: S,
        theirs: u64,
        answer: Hello,
        load: Load,
    },
    /// Nothing carries it for now, and nobody looks for something that does
    /// until there is something to say.
    Rest,
}

/// What a session tells its keeper.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Need {
    /// Nothing carries it any more.
    Stream,
    /// The same, and all this side said has arrived: it can wait.
    Quiet,
    /// Nobody answers on what carried it, though that still stands.
    Dead,
    /// The stream it was offered came to nothing.
    Another,
    /// What carries it is a circuit, and the next one is wanted: soon, or
    /// now that nothing more goes on this one.
    Room,
    /// Nothing: the stream it was offered carries it now.
    Nothing,
    /// It is over.
    Over,
}

enum Frame {
    Data(Vec<u8>),
    Seen(u64),
    End,
}

/// A stream at work.
struct Carrier {
    to: mpsc::Sender<Vec<u8>>,
    from: mpsc::Receiver<Frame>,
    load: Load,
    /// How often the next circuit was asked for.
    asked: u8,
    tasks: [JoinHandle<()>; 2],
}

impl Drop for Carrier {
    fn drop(&mut self) {
        for task in &self.tasks {
            task.abort();
        }
    }
}

impl Carrier {
    fn start<S>(stream: S, load: Load) -> Self
    where
        S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
    {
        let (mut read, mut write) = stream.split();
        let (to, mut out) = mpsc::channel::<Vec<u8>>(4);
        let (heard, from) = mpsc::channel(4);
        let writer = tokio::spawn(async move {
            while let Some(frame) = out.recv().await {
                if write.write_all(&frame).await.is_err() {
                    return;
                }
                if out.is_empty() && write.flush().await.is_err() {
                    return;
                }
            }
            let _ = write.close().await;
        });
        let passed = load.clone();
        let reader = tokio::spawn(async move {
            while let Ok((frame, size)) = next(&mut read).await {
                passed.add(size);
                if heard.send(frame).await.is_err() {
                    return;
                }
            }
        });
        Self {
            to,
            from,
            load,
            asked: 0,
            tasks: [writer, reader],
        }
    }

    /// Let a frame out.
    fn send(&self, permit: mpsc::OwnedPermit<Vec<u8>>, frame: Vec<u8>) {
        self.load.add(frame.len());
        permit.send(frame);
    }

    /// Whether the next circuit is to be asked for: once when it is time to,
    /// and once more when nothing more goes on this one.
    fn wants(&mut self) -> bool {
        let time = u8::from(self.load.passed() >= self.load.ask) + u8::from(self.load.room() == 0);
        let more = time > self.asked;
        self.asked = self.asked.max(time);
        more
    }
}

async fn next<R: AsyncRead + Unpin>(read: &mut R) -> io::Result<(Frame, usize)> {
    let mut head = [0u8; 5];
    read.read_exact(&mut head).await?;
    let size = u32::from_be_bytes([head[1], head[2], head[3], head[4]]) as usize;
    if size > MAX_FRAME {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut body = vec![0u8; size];
    read.read_exact(&mut body).await?;
    let frame = match head[0] {
        DATA => Frame::Data(body),
        SEEN => Frame::Seen(u64::from_be_bytes(
            body.try_into().map_err(|_| io::ErrorKind::InvalidData)?,
        )),
        END => Frame::End,
        _ => return Err(io::ErrorKind::InvalidData.into()),
    };
    Ok((frame, 5 + size))
}

fn frame(kind: u8, body: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(5 + body.len());
    out.push(kind);
    out.extend((body.len() as u32).to_be_bytes());
    out.extend_from_slice(body);
    out
}

/// Take an offer: the stream, and how much of the session the other side has.
/// Nothing, when the session is over there.
async fn take<S>(offer: Offer<S>, got: u64) -> io::Result<Option<(S, u64, Load)>>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    match offer {
        Offer::Rest => Err(io::ErrorKind::WouldBlock.into()),
        Offer::Ours {
            mut stream,
            mut hello,
            check,
            load,
        } => {
            hello.got = got;
            greeting::say(&mut stream, &hello).await?;
            let answer = greeting::hear(&mut stream).await?;
            if !check(&answer) || answer.session != hello.session {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            Ok((answer.kind != Kind::Gone).then_some((stream, answer.got, load)))
        }
        Offer::Theirs {
            mut stream,
            theirs,
            mut answer,
            load,
        } => {
            answer.got = got;
            greeting::say(&mut stream, &answer).await?;
            Ok(Some((stream, theirs, load)))
        }
    }
}

async fn until(due: Option<Instant>) {
    match due {
        Some(due) => tokio::time::sleep_until(due.into()).await,
        None => std::future::pending().await,
    }
}

async fn heard(carrier: &mut Option<Carrier>) -> Option<Frame> {
    match carrier {
        Some(carrier) => carrier.from.recv().await,
        None => std::future::pending().await,
    }
}

/// Room for one more frame on the way out.
async fn room(to: Option<mpsc::Sender<Vec<u8>>>) -> Option<mpsc::OwnedPermit<Vec<u8>>> {
    match to {
        Some(to) => to.reserve_owned().await.ok(),
        None => std::future::pending().await,
    }
}

/// Carry `node`'s connection until one of its ends closes it or nothing
/// carries it for [`PATIENCE`]. While it rests ([`Offer::Rest`]) that only
/// counts from when there is something to say.
pub async fn run<S>(
    node: TcpStream,
    mut offers: mpsc::Receiver<Offer<S>>,
    need: impl Fn(Need) + Send,
) where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let _ = node.set_nodelay(true);
    let (mut from_node, mut to_node) = node.into_split();
    // What went out and is not confirmed, from byte `base` on; `sent` of all
    // that has gone into the stream of the moment.
    let mut kept: VecDeque<u8> = VecDeque::new();
    let (mut base, mut sent) = (0u64, 0u64);
    // What came in, and how much of it the other side knows of.
    let (mut got, mut told) = (0u64, 0u64);
    let (mut closing, mut deaf) = (false, false);
    let mut carrier: Option<Carrier> = None;
    let mut alone = Instant::now();
    let mut buffer = vec![0u8; CHUNK];
    // Since when something waits to be confirmed. With nothing to confirm and
    // something to carry it a session waits for no time to pass.
    let mut owed: Option<Instant> = None;
    let mut confirm = false;
    // Since when this side speaks and hears nothing.
    let mut unheard: Option<Instant> = None;
    let mut rests = false;
    loop {
        let quiet = kept.is_empty() && !closing;
        if rests && !quiet && carrier.is_none() {
            rests = false;
            alone = Instant::now();
            need(Need::Stream);
        }
        let lost = if quiet { Need::Quiet } else { Need::Stream };
        let unsent = base + kept.len() as u64 - sent;
        let last = closing && kept.is_empty();
        if carrier.as_mut().is_some_and(Carrier::wants) {
            need(Need::Room);
        }
        let room_left = carrier.as_ref().map_or(0, |c| c.load.room());
        let speak = carrier.is_some() && ((unsent > 0 && room_left > 0) || confirm || last);
        let out = carrier.as_ref().map(|c| c.to.clone());
        let due = match (&carrier, owed) {
            (None, _) => (!rests).then(|| alone + PATIENCE),
            _ => {
                let owed = owed.filter(|_| !confirm).map(|at| at + CONFIRM_IN);
                let dead = unheard.map(|at| at + UNHEARD);
                owed.into_iter().chain(dead).min()
            }
        };
        tokio::select! {
            offer = offers.recv() => {
                let Some(offer) = offer else {
                    // This phone leaves the network, or the other one has
                    // another name now. The node knows at once. If anybody
                    // is there still, they are told, and need not wait for
                    // it to be carried on.
                    drop((from_node, to_node));
                    if let Some(carrier) = &carrier {
                        let end = carrier.to.send(frame(END, &[]));
                        let _ = tokio::time::timeout(LAST, end).await;
                        tokio::time::sleep(LAST).await;
                    }
                    break;
                };
                if matches!(offer, Offer::Rest) {
                    rests = true;
                    continue;
                }
                match take(offer, got).await {
                    Ok(None) => break,
                    Ok(Some((stream, theirs, load))) => {
                        // It has what it confirmed at the least, and no more
                        // than went out.
                        let Some(more) = theirs.checked_sub(base).and_then(|n| usize::try_from(n).ok()).filter(|n| *n <= kept.len()) else { break };
                        kept.drain(..more);
                        base = theirs;
                        sent = theirs;
                        told = got;
                        confirm = false;
                        owed = None;
                        unheard = None;
                        rests = false;
                        carrier = Some(Carrier::start(stream, load));
                        need(Need::Nothing);
                    }
                    // What carries it now goes on, if there is room on it.
                    Err(_) if room_left == 0 => need(Need::Another),
                    Err(_) => {}
                }
            }
            frame = heard(&mut carrier) => { unheard = None; match frame {
                Some(Frame::Data(data)) => {
                    // A node that has closed hears no more. What it said last
                    // is still to go out, and that it is gone.
                    if !deaf {
                        deaf = to_node.write_all(&data).await.is_err();
                    }
                    got += data.len() as u64;
                    confirm |= got - told >= CONFIRM;
                    owed.get_or_insert_with(Instant::now);
                }
                Some(Frame::Seen(seen)) => {
                    let Some(more) = seen.checked_sub(base).and_then(|n| usize::try_from(n).ok()) else { continue };
                    if more > kept.len() {
                        break;
                    }
                    kept.drain(..more);
                    base = seen;
                    sent = sent.max(base);
                }
                Some(Frame::End) => break,
                None => {
                    carrier = None;
                    alone = Instant::now();
                    need(lost);
                }
            } },
            permit = room(out), if speak => {
                let (Some(permit), Some(to)) = (permit, &carrier) else {
                    carrier = None;
                    alone = Instant::now();
                    need(lost);
                    continue;
                };
                if confirm {
                    to.send(permit, frame(SEEN, &got.to_be_bytes()));
                    told = got;
                    confirm = false;
                    owed = None;
                } else if unsent > 0 {
                    let from = usize::try_from(sent - base).unwrap_or(kept.len());
                    // Another session may have used the way meanwhile.
                    let size = (kept.len() - from).min(to.load.room());
                    let piece: Vec<u8> = kept.range(from..from + size).copied().collect();
                    if size > 0 {
                        to.send(permit, frame(DATA, &piece));
                        unheard.get_or_insert_with(Instant::now);
                    }
                    sent += size as u64;
                } else {
                    to.send(permit, frame(END, &[]));
                    // The writer lets it out before the stream is dropped.
                    tokio::time::sleep(LAST).await;
                    break;
                }
            }
            read = from_node.read(&mut buffer), if !closing && kept.len() < WINDOW => match read {
                Ok(0) | Err(_) => closing = true,
                Ok(n) => kept.extend(&buffer[..n]),
            },
            () = until(due) => {
                if carrier.is_none() {
                    break;
                }
                if unheard.is_some_and(|since| since.elapsed() >= UNHEARD) {
                    carrier = None;
                    alone = Instant::now();
                    unheard = None;
                    need(Need::Dead);
                    continue;
                }
                confirm = got != told;
                owed = None;
            }
        }
    }
    need(Need::Over);
}

#[cfg(test)]
mod tests {
    use super::*;
    use budlum_core::crypto::primitives::KeyPair;
    use libp2p::PeerId;
    use tokio::net::TcpListener;
    use tokio_util::compat::TokioAsyncReadCompatExt;

    type Wire = tokio_util::compat::Compat<tokio::io::DuplexStream>;

    async fn pair() -> (TcpStream, TcpStream) {
        let door = match TcpListener::bind("127.0.0.1:0").await {
            Ok(door) => door,
            Err(e) => panic!("{e}"),
        };
        let to = match door.local_addr() {
            Ok(to) => to,
            Err(e) => panic!("{e}"),
        };
        let (out, inn) = tokio::join!(TcpStream::connect(to), door.accept());
        match (out, inn) {
            (Ok(out), Ok((inn, _))) => (out, inn),
            _ => panic!("loopback"),
        }
    }

    fn hello() -> Hello {
        let key = match KeyPair::from_seed(&[7; 32]) {
            Ok(key) => key,
            Err(_) => panic!("key"),
        };
        Hello::new(&[1; 32], &key, &PeerId::random(), &PeerId::random())
    }

    /// The other phone was started again, or its node takes nobody: it says
    /// so, and the session ends there and then, with the node's connection.
    #[tokio::test]
    async fn garden_session_the_other_side_does_not_know_is_over() {
        let (mut node, end) = pair().await;
        let (offers, taken) = mpsc::channel::<Offer<Wire>>(4);
        let (wants, mut wanted) = mpsc::unbounded_channel();
        let session = tokio::spawn(run(end, taken, move |need| {
            let _ = wants.send(need);
        }));
        let offer = |stream: Wire| Offer::Ours {
            stream,
            hello: hello().about(Kind::Resume, [5; 16], 0),
            check: Box::new(|_| true),
            load: Load::free(),
        };
        // A stream that ends without an answer says nothing about it.
        let (near, far) = tokio::io::duplex(8 * 1024);
        drop(far);
        assert!(offers.send(offer(near.compat())).await.is_ok());
        assert_eq!(wanted.recv().await, Some(Need::Another));
        let (near, far) = tokio::io::duplex(8 * 1024);
        assert!(offers.send(offer(near.compat())).await.is_ok());
        let mut far = far.compat();
        let Ok(asked) = greeting::hear(&mut far).await else {
            panic!("nothing was asked")
        };
        assert_eq!((asked.kind, asked.session), (Kind::Resume, [5; 16]));
        greeting::refuse(far, hello().about(Kind::Resume, [5; 16], 0)).await;
        let over = tokio::time::timeout(Duration::from_secs(5), wanted.recv()).await;
        assert_eq!(over, Ok(Some(Need::Over)));
        assert!(session.await.is_ok());
        assert_eq!(node.read(&mut [0; 1]).await.ok(), Some(0));
    }

    /// A relay says how much it lends. The sessions stop short of that and
    /// wait for the next circuit, so none is cut and nothing goes twice.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn garden_session_stops_short_of_where_a_circuit_is_cut() {
        const LENT: u64 = 60_000;
        let (mut near, near_end) = pair().await;
        let (mut far, far_end) = pair().await;
        let (offer_near, near_offers) = mpsc::channel::<Offer<Wire>>(4);
        let (offer_far, far_offers) = mpsc::channel::<Offer<Wire>>(4);
        let (wants, mut wanted) = mpsc::unbounded_channel();
        let one = tokio::spawn(run(near_end, near_offers, move |need| {
            if need != Need::Nothing {
                let _ = wants.send(need);
            }
        }));
        let two = tokio::spawn(run(far_end, far_offers, |_| {}));
        let there: Vec<u8> = (0..400_000u32).map(|n| (n * 7 % 251) as u8).collect();
        let mut heard = vec![0; there.len()];
        let passed = Arc::new(AtomicU64::new(0));
        let all = passed.clone();
        let circuits = tokio::spawn(async move {
            let mut most = 0;
            loop {
                let (a, a_relay) = tokio::io::duplex(8 * 1024);
                let (b, b_relay) = tokio::io::duplex(8 * 1024);
                let (mut a_in, mut a_out) = tokio::io::split(a_relay);
                let (mut b_in, mut b_out) = tokio::io::split(b_relay);
                let through = Arc::new(AtomicU64::new(0));
                let count = through.clone();
                tokio::spawn(async move {
                    let mut piece = [0u8; 1500];
                    while let Ok(n @ 1..) = a_in.read(&mut piece).await {
                        count.fetch_add(n as u64, Ordering::Relaxed);
                        if b_out.write_all(&piece[..n]).await.is_err() {
                            return;
                        }
                    }
                });
                let count = through.clone();
                tokio::spawn(async move {
                    let mut piece = [0u8; 1500];
                    while let Ok(n @ 1..) = b_in.read(&mut piece).await {
                        count.fetch_add(n as u64, Ordering::Relaxed);
                        if a_out.write_all(&piece[..n]).await.is_err() {
                            return;
                        }
                    }
                });
                let offer = Offer::Ours {
                    stream: a.compat(),
                    hello: hello(),
                    check: Box::new(|_| true),
                    load: Load::of(LENT, 0.33, 0.85),
                };
                if offer_near.send(offer).await.is_err() {
                    return most;
                }
                let mut b = b.compat();
                let Ok(said) = greeting::hear(&mut b).await else {
                    return most;
                };
                let answer = Offer::Theirs {
                    stream: b,
                    theirs: said.got,
                    answer: hello(),
                    load: Load::of(LENT, 0.33, 0.85),
                };
                let _ = offer_far.send(answer).await;
                // It is time for the next one, and then there is no more room.
                let asked = [wanted.recv().await, wanted.recv().await];
                // The next circuit takes a while.
                tokio::time::sleep(Duration::from_millis(60)).await;
                let through = through.load(Ordering::Relaxed);
                most = most.max(through);
                all.fetch_add(through, Ordering::Relaxed);
                if asked != [Some(Need::Room); 2] {
                    return most;
                }
            }
        });
        let whole = tokio::time::timeout(Duration::from_secs(30), async {
            tokio::try_join!(near.write_all(&there), async {
                far.read_exact(&mut heard).await.map(|_| ())
            })
        });
        assert!(matches!(whole.await, Ok(Ok(_))) && heard == there);
        drop((near, far));
        let _ = tokio::time::timeout(Duration::from_secs(5), one).await;
        two.abort();
        let most = tokio::time::timeout(Duration::from_secs(5), circuits).await;
        assert!(most.is_ok_and(|most| most.is_ok_and(|most| most < LENT)));
        // What the phones say besides the data is little.
        let passed = passed.load(Ordering::Relaxed);
        assert!(passed < 400_000 + 8_000, "{passed}");
    }

    /// Streams that die after a few kilobytes, one after the other, the way
    /// a relay's circuits do: not a byte is lost, doubled or out of place.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn garden_session_goes_on_over_the_next_stream() {
        let (mut near, near_end) = pair().await;
        let (mut far, far_end) = pair().await;
        let (offer_near, near_offers) = mpsc::channel::<Offer<Wire>>(4);
        let (offer_far, far_offers) = mpsc::channel::<Offer<Wire>>(4);
        let (wants, mut wanted) = mpsc::unbounded_channel();
        let ask = wants.clone();
        let one = tokio::spawn(run(near_end, near_offers, move |need| {
            if need != Need::Nothing {
                let _ = ask.send(need);
            }
        }));
        let two = tokio::spawn(run(far_end, far_offers, |_| {}));
        let circuits = tokio::spawn(async move {
            let mut used = 0;
            loop {
                // A circuit of 40 KB, cut without a word.
                let (a, mut a_relay) = tokio::io::duplex(8 * 1024);
                let (b, mut b_relay) = tokio::io::duplex(8 * 1024);
                let cut = tokio::spawn(async move {
                    let mut left = 40_000usize;
                    let (mut x, mut y) = ([0u8; 1500], [0u8; 1500]);
                    while left > 0 {
                        tokio::select! {
                            n = a_relay.read(&mut x) => { let n = n.unwrap_or(0); if n == 0 || b_relay.write_all(&x[..n]).await.is_err() { return; } left = left.saturating_sub(n); }
                            n = b_relay.read(&mut y) => { let n = n.unwrap_or(0); if n == 0 || a_relay.write_all(&y[..n]).await.is_err() { return; } left = left.saturating_sub(n); }
                        }
                    }
                });
                let mut b = b.compat();
                let load = Load::free();
                let _ = offer_near
                    .send(Offer::Ours {
                        stream: a.compat(),
                        hello: hello(),
                        check: Box::new(|_| true),
                        load: load.clone(),
                    })
                    .await;
                let Ok(said) = greeting::hear(&mut b).await else {
                    return used;
                };
                let _ = offer_far
                    .send(Offer::Theirs {
                        stream: b,
                        theirs: said.got,
                        answer: hello(),
                        load,
                    })
                    .await;
                used += 1;
                let _ = cut.await;
                match wanted.recv().await {
                    Some(Need::Stream | Need::Another) => {}
                    _ => return used,
                }
            }
        });
        let there: Vec<u8> = (0..400_000u32).map(|n| (n * 7 % 251) as u8).collect();
        let back: Vec<u8> = (0..90_000u32).map(|n| (n * 11 % 253) as u8).collect();
        let (mut heard_far, mut heard_near) = (vec![0; there.len()], vec![0; back.len()]);
        {
            let (mut near_in, mut near_out) = near.split();
            let (mut far_in, mut far_out) = far.split();
            let all = tokio::time::timeout(Duration::from_secs(60), async {
                tokio::try_join!(
                    near_out.write_all(&there),
                    far_out.write_all(&back),
                    async { far_in.read_exact(&mut heard_far).await.map(|_| ()) },
                    async { near_in.read_exact(&mut heard_near).await.map(|_| ()) },
                )
            })
            .await;
            assert!(matches!(all, Ok(Ok(_))), "{all:?}");
        }
        assert!(heard_far == there && heard_near == back);
        drop(near);
        drop(far);
        let _ = tokio::time::timeout(Duration::from_secs(5), one).await;
        two.abort();
        circuits.abort();
    }
}
