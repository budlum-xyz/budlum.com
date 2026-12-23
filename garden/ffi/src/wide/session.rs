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
const WINDOW: usize = 768 * 1024;
/// The largest piece written at once.
const CHUNK: usize = 16 * 1024;
/// The largest piece read.
const MAX_FRAME: usize = 64 * 1024;
/// How much may arrive before it is confirmed.
const CONFIRM: u64 = 64 * 1024;
/// How long a session waits for something to carry it.
const PATIENCE: Duration = Duration::from_secs(40);
/// How long the last word of a session has to get out.
pub const LAST: Duration = Duration::from_millis(200);

const DATA: u8 = 1;
const SEEN: u8 = 2;
const END: u8 = 3;

/// A stream a session may go on with.
pub enum Offer<S> {
    /// This side opened it: `hello` is still to be said, and the answer is
    /// checked with `check`.
    Ours {
        stream: S,
        hello: Hello,
        check: Box<dyn Fn(&Hello) -> bool + Send>,
        load: Arc<AtomicU64>,
    },
    /// The other side opened it and has `theirs` bytes of the session;
    /// `answer` is still to be given.
    Theirs {
        stream: S,
        theirs: u64,
        answer: Hello,
        load: Arc<AtomicU64>,
    },
}

/// What a session tells its keeper.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Need {
    /// Nothing carries it any more.
    Stream,
    /// The stream it was offered came to nothing.
    Another,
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
    fn start<S>(stream: S, load: Arc<AtomicU64>) -> Self
    where
        S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
    {
        let (mut read, mut write) = stream.split();
        let (to, mut out) = mpsc::channel::<Vec<u8>>(4);
        let (heard, from) = mpsc::channel(4);
        let sent = load.clone();
        let writer = tokio::spawn(async move {
            while let Some(frame) = out.recv().await {
                sent.fetch_add(frame.len() as u64, Ordering::Relaxed);
                if write.write_all(&frame).await.is_err() {
                    return;
                }
                if out.is_empty() && write.flush().await.is_err() {
                    return;
                }
            }
            let _ = write.close().await;
        });
        let reader = tokio::spawn(async move {
            while let Ok((frame, size)) = next(&mut read).await {
                load.fetch_add(size, Ordering::Relaxed);
                if heard.send(frame).await.is_err() {
                    return;
                }
            }
        });
        Self {
            to,
            from,
            tasks: [writer, reader],
        }
    }
}

async fn next<R: AsyncRead + Unpin>(read: &mut R) -> io::Result<(Frame, u64)> {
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
    Ok((frame, 5 + size as u64))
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
async fn take<S>(offer: Offer<S>, got: u64) -> io::Result<Option<(S, u64, Arc<AtomicU64>)>>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    match offer {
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
/// carries it for [`PATIENCE`].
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
    let mut tick = tokio::time::interval(Duration::from_millis(120));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut confirm = false;
    loop {
        let unsent = base + kept.len() as u64 - sent;
        let last = closing && kept.is_empty();
        let speak = carrier.is_some() && (unsent > 0 || confirm || last);
        let out = carrier.as_ref().map(|c| c.to.clone());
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
                        carrier = Some(Carrier::start(stream, load));
                    }
                    Err(_) if carrier.is_none() => need(Need::Another),
                    Err(_) => {}
                }
            }
            frame = heard(&mut carrier) => match frame {
                Some(Frame::Data(data)) => {
                    // A node that has closed hears no more. What it said last
                    // is still to go out, and that it is gone.
                    if !deaf {
                        deaf = to_node.write_all(&data).await.is_err();
                    }
                    got += data.len() as u64;
                    confirm |= got - told >= CONFIRM;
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
                    need(Need::Stream);
                }
            },
            permit = room(out), if speak => {
                let Some(permit) = permit else {
                    carrier = None;
                    alone = Instant::now();
                    need(Need::Stream);
                    continue;
                };
                if confirm {
                    permit.send(frame(SEEN, &got.to_be_bytes()));
                    told = got;
                    confirm = false;
                } else if unsent > 0 {
                    let from = usize::try_from(sent - base).unwrap_or(kept.len());
                    let size = (kept.len() - from).min(CHUNK);
                    let piece: Vec<u8> = kept.range(from..from + size).copied().collect();
                    permit.send(frame(DATA, &piece));
                    sent += size as u64;
                } else {
                    permit.send(frame(END, &[]));
                    // The writer lets it out before the stream is dropped.
                    tokio::time::sleep(LAST).await;
                    break;
                }
            }
            read = from_node.read(&mut buffer), if !closing && kept.len() < WINDOW => match read {
                Ok(0) | Err(_) => closing = true,
                Ok(n) => kept.extend(&buffer[..n]),
            },
            _ = tick.tick() => {
                confirm |= got != told;
                if carrier.is_none() && alone.elapsed() > PATIENCE {
                    break;
                }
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
            load: Arc::default(),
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
            let _ = ask.send(need);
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
                let load = Arc::new(AtomicU64::new(0));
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
                    Some(Need::Over) | None => return used,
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
