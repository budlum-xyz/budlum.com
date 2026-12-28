//! What is worth something only now: where everybody is in the game of a
//! garden, and the sound and the pictures of a call.
//!
//! A chat waits for whoever is away, keeps what was said and has it signed.
//! None of that helps somebody who walks beside another one, or speaks: what
//! is late there is of no use to anybody. So it has a way of its own, one
//! stream from each phone to every other that is here, on the connection the
//! two nodes hold anyway and as closed to everybody else as that. Nobody
//! stands between them, and nothing of it is kept.
//!
//! * **Where somebody is** goes out as it is at that moment. What was not
//!   sent yet when the next one comes was the past: it is not sent any more.
//!   Whoever is in the game hears it as often as it is said, and everybody
//!   else now and then, so that they know who is there.
//! * **A call** goes in the order it was said in. A piece of it is what QR
//!   symbols say ([`crate::film`]), and it is drawn as symbols where somebody
//!   looks at them. When a way cannot carry all of it, what waits is let go
//!   and the page is asked for a whole picture: a call does not run late.
//! * **A knock** says that something lies in a chat, so that nobody has to
//!   look for it again and again.
//!
//! A phone from before knows no such stream and closes it. It is asked again
//! after a while, and is reached the way it was before.

use std::collections::{BTreeMap, VecDeque};
use std::io;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::time::{Duration, Instant};

use libp2p::futures::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::Notify;
use tokio::time::timeout;

use crate::keep::{runtime, Keep};

/// The kinds of what goes over a lane.
const STILL: u8 = 0;
const LAND: u8 = 1;
const LEFT: u8 = 2;
const CALL: u8 = 3;
const KNOCK: u8 = 4;

/// The longest state of somebody in the game, and the longest piece of a call.
pub const MOST_STATE: usize = 1024;
const MOST_FRAME: usize = 64 * 1024;
/// So much of a call waits for its way at most, and for so long. What is more
/// than that is the past already.
const MOST_WAITS: usize = 700 * 1024;
const LATE: Duration = Duration::from_millis(900);
/// So much goes in one go, so that a slow way is seen to be one.
const ONE_GO: usize = 48 * 1024;
/// How often whoever is not in the game hears who is, and for how long
/// somebody is there who says nothing any more.
const NOW_AND_THEN: Duration = Duration::from_secs(3);
const GONE: Duration = Duration::from_secs(10);
/// A lane nobody needs is closed after a while, and a quiet one says that it
/// is still there.
const IDLE: Duration = Duration::from_secs(90);
const QUIET: Duration = Duration::from_secs(8);
/// How long it may take to open one, and to take what is sent.
const OPENS: Duration = Duration::from_secs(12);
const TAKES: Duration = Duration::from_secs(6);
/// The first pause before a way is tried again, the longest, and the one after
/// a phone did not know what was asked.
const FIRST: Duration = Duration::from_millis(250);
const LAST: Duration = Duration::from_secs(6);
const UNKNOWN: Duration = Duration::from_secs(90);

/// A member's key.
pub type Member = [u8; 32];

fn lock<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What the garden does with what comes.
pub trait Hears: Send + Sync {
    /// Where a member is in the game now, in words only the pages know.
    fn land(&self, from: &Member, state: &[u8]);
    /// Somebody came into the game, or is no longer there.
    fn lands(&self, gone: Option<&Member>);
    /// A piece of the call `session`.
    fn call(&self, from: &Member, session: &Member, piece: &[u8]);
    /// Something of the call `session` could not be sent to somebody.
    fn behind(&self, session: &Member);
    /// Something lies in a chat.
    fn knock(&self);
}

/// The way to one other phone.
#[derive(Default)]
struct Lane {
    /// It is open: the other phone has said that it listens.
    open: AtomicBool,
    /// Where this user is, when that was not sent yet.
    state: Mutex<Option<Vec<u8>>>,
    /// They were in the game and are not any more, which goes before that.
    left: AtomicBool,
    /// Something lies in a chat.
    knock: AtomicBool,
    /// The pieces of calls, in their order, and since when each waits.
    waits: Mutex<VecDeque<(Instant, Vec<u8>)>>,
    more: Notify,
    /// When somebody last had a use for it.
    used: Mutex<Option<Instant>>,
    /// When the other one last heard where this user is.
    told: Mutex<Option<Instant>>,
}

impl Lane {
    /// What there is to send now, in one go.
    fn load(&self) -> Vec<u8> {
        let mut out = Vec::new();
        if self.left.swap(false, Ordering::SeqCst) {
            frame(&mut out, LEFT, &[]);
        }
        if let Some(state) = lock(&self.state).take() {
            frame(&mut out, LAND, &state);
        }
        if self.knock.swap(false, Ordering::SeqCst) {
            frame(&mut out, KNOCK, &[]);
        }
        let mut waits = lock(&self.waits);
        while out.len() < ONE_GO {
            let Some((_, piece)) = waits.pop_front() else {
                break;
            };
            frame(&mut out, CALL, &piece);
        }
        out
    }

    /// Take these pieces of a call. False when others had to go for them.
    fn take(&self, pieces: impl Iterator<Item = Vec<u8>>) -> bool {
        let mut waits = lock(&self.waits);
        let long: usize = waits.iter().map(|(_, piece)| piece.len()).sum();
        let late = |(at, _): &(Instant, Vec<u8>)| at.elapsed() > LATE;
        let behind = long > MOST_WAITS || waits.front().is_some_and(late);
        if behind {
            waits.clear();
        }
        let now = Instant::now();
        waits.extend(pieces.map(|piece| (now, piece)));
        drop(waits);
        self.more.notify_one();
        !behind
    }

    fn idle(&self) -> bool {
        lock(&self.used).is_none_or(|at| at.elapsed() > IDLE)
    }
}

fn frame(out: &mut Vec<u8>, kind: u8, body: &[u8]) {
    out.push(kind);
    out.extend((body.len() as u32).to_be_bytes());
    out.extend_from_slice(body);
}

/// Who is in the game, as this phone hears it.
#[derive(Default)]
struct Land {
    /// This user, while they are in it, and when their page last said so.
    own: Option<Vec<u8>>,
    others: BTreeMap<Member, Instant>,
}

/// The ways from this phone to the others of one garden.
pub struct Lanes {
    keep: Arc<Keep>,
    hears: Box<dyn Hears>,
    lanes: Mutex<BTreeMap<Member, Arc<Lane>>>,
    land: Mutex<Land>,
    /// Somebody looks after the time.
    ticks: AtomicBool,
    ended: AtomicBool,
}

impl Lanes {
    /// Listen for the others' lanes, which come to `keep` like every stream
    /// of the garden.
    pub fn begin(keep: Arc<Keep>, hears: Box<dyn Hears>) -> Arc<Self> {
        let lanes = Arc::new(Self {
            keep: keep.clone(),
            hears,
            lanes: Mutex::default(),
            land: Mutex::default(),
            ticks: AtomicBool::new(false),
            ended: AtomicBool::new(false),
        });
        keep.listen(Arc::downgrade(&lanes));
        lanes
    }

    /// Nothing goes out any more.
    pub fn end(&self) {
        self.ended.store(true, Ordering::SeqCst);
        for lane in lock(&self.lanes).values() {
            lane.more.notify_one();
        }
    }

    fn over(&self) -> bool {
        self.ended.load(Ordering::SeqCst)
    }

    /// There will be something to say to these members: a way to each of them
    /// is opened, if there is none.
    pub fn want(self: &Arc<Self>, members: &[Member]) {
        let mut all = lock(&self.lanes);
        for member in members {
            if let Some(lane) = all.get(member) {
                *lock(&lane.used) = Some(Instant::now());
                continue;
            }
            let Some(runtime) = runtime().filter(|_| !self.over()) else {
                return;
            };
            let lane = Arc::new(Lane::default());
            *lock(&lane.used) = Some(Instant::now());
            all.insert(*member, lane.clone());
            runtime.spawn(run(Arc::downgrade(self), lane, *member));
        }
    }

    /// Whether what is said now goes to every one of them at once.
    #[must_use]
    pub fn open(&self, members: &[Member]) -> bool {
        let all = lock(&self.lanes);
        let open = |m| all.get(m).is_some_and(|l| l.open.load(Ordering::SeqCst));
        !members.is_empty() && members.iter().all(open)
    }

    // The game.

    /// This user is in the game, and this is where. `here` are the members
    /// whose phones can hear it.
    pub fn say(self: &Arc<Self>, here: &[Member], state: &[u8]) {
        if state.len() > MOST_STATE {
            return;
        }
        let inside: Vec<Member> = {
            let mut land = lock(&self.land);
            land.own = Some(state.to_vec());
            land.others.keys().copied().collect()
        };
        self.want(here);
        self.tick();
        let all = lock(&self.lanes);
        for member in here {
            let Some(lane) = all.get(member) else {
                continue;
            };
            let mut told = lock(&lane.told);
            let due = told.is_none_or(|at| at.elapsed() >= NOW_AND_THEN);
            if inside.contains(member) || due {
                *told = Some(Instant::now());
                *lock(&lane.state) = Some(state.to_vec());
                lane.more.notify_one();
            }
        }
    }

    /// This user is not in the game any more.
    pub fn leave(&self) {
        if lock(&self.land).own.take().is_none() {
            return;
        }
        for lane in lock(&self.lanes).values() {
            *lock(&lane.state) = None;
            *lock(&lane.told) = None;
            lane.left.store(true, Ordering::SeqCst);
            lane.more.notify_one();
        }
    }

    /// Whether this user is in the game, and which of the others are.
    #[must_use]
    pub fn who(&self) -> (bool, Vec<Member>) {
        let land = lock(&self.land);
        (land.own.is_some(), land.others.keys().copied().collect())
    }

    /// Whoever says nothing any more is not there, and whoever is there is
    /// known to be, however long their page is quiet.
    fn tick(self: &Arc<Self>) {
        if self.ticks.swap(true, Ordering::SeqCst) {
            return;
        }
        let Some(runtime) = runtime() else { return };
        let lanes = Arc::downgrade(self);
        runtime.spawn(async move {
            loop {
                tokio::time::sleep(NOW_AND_THEN).await;
                let Some(lanes) = lanes.upgrade().filter(|l| !l.over()) else {
                    return;
                };
                let (gone, own, left) = {
                    let mut land = lock(&lanes.land);
                    let late = |at: &Instant| at.elapsed() > GONE;
                    let gone: Vec<Member> = (land.others.iter())
                        .filter_map(|(m, at)| late(at).then_some(*m))
                        .collect();
                    land.others.retain(|_, at| !late(at));
                    (gone, land.own.clone(), land.others.is_empty())
                };
                for member in &gone {
                    lanes.hears.lands(Some(member));
                }
                if let Some(state) = &own {
                    for lane in lock(&lanes.lanes).values() {
                        *lock(&lane.used) = Some(Instant::now());
                        lock(&lane.state).get_or_insert_with(|| state.clone());
                        lane.more.notify_one();
                    }
                }
                if own.is_none() && left {
                    lanes.ticks.store(false, Ordering::SeqCst);
                    // Somebody may have come while this was said.
                    let land = lock(&lanes.land);
                    let still = land.own.is_none() && land.others.is_empty();
                    drop(land);
                    if still || lanes.ticks.swap(true, Ordering::SeqCst) {
                        return;
                    }
                }
            }
        });
    }

    // A call, and a chat.

    /// Say the pieces of `session` to these members, whose ways are open.
    pub fn send(&self, members: &[Member], session: &Member, pieces: &[Vec<u8>]) {
        let mut late = false;
        {
            let all = lock(&self.lanes);
            for member in members {
                let Some(lane) = all.get(member) else {
                    continue;
                };
                *lock(&lane.used) = Some(Instant::now());
                let named = |piece: &Vec<u8>| [session.as_slice(), piece].concat();
                late |= !lane.take(pieces.iter().map(named));
            }
        }
        if late {
            self.hears.behind(session);
        }
    }

    /// Something lies in a chat with these members.
    pub fn knock(self: &Arc<Self>, members: &[Member]) {
        self.want(members);
        let all = lock(&self.lanes);
        for lane in members.iter().filter_map(|m| all.get(m)) {
            lane.knock.store(true, Ordering::SeqCst);
            lane.more.notify_one();
        }
    }

    /// Take what comes over the lane another phone opened, until it is closed.
    ///
    /// # Errors
    ///
    /// When it is cut, or says what cannot be.
    pub async fn hear<S>(self: &Arc<Self>, stream: &mut S, from: Member) -> io::Result<()>
    where
        S: AsyncRead + AsyncWrite + Unpin,
    {
        // The other one speaks to this phone, so this one can speak to it.
        self.want(&[from]);
        while !self.over() {
            let mut head = [0u8; 5];
            timeout(QUIET * 4, stream.read_exact(&mut head)).await??;
            let long = u32::from_be_bytes([head[1], head[2], head[3], head[4]]) as usize;
            if long > MOST_FRAME {
                return Err(io::ErrorKind::InvalidData.into());
            }
            let mut body = vec![0u8; long];
            timeout(QUIET * 4, stream.read_exact(&mut body)).await??;
            match head[0] {
                LAND if long <= MOST_STATE => {
                    let new = lock(&self.land)
                        .others
                        .insert(from, Instant::now())
                        .is_none();
                    if new {
                        self.tick();
                        self.hears.lands(None);
                    }
                    self.hears.land(&from, &body);
                }
                LEFT => {
                    if lock(&self.land).others.remove(&from).is_some() {
                        self.hears.lands(Some(&from));
                    }
                }
                CALL => {
                    let (session, piece) = body
                        .split_first_chunk::<32>()
                        .ok_or(io::ErrorKind::InvalidData)?;
                    self.hears.call(&from, session, piece);
                }
                KNOCK => self.hears.knock(),
                // Something a later app says is nothing to this one.
                _ => {}
            }
        }
        Ok(())
    }
}

/// Keep the way to one member open as long as there is a use for it.
async fn run(lanes: Weak<Lanes>, lane: Arc<Lane>, member: Member) {
    let mut pause = FIRST;
    loop {
        let opened = {
            let Some(here) = lanes.upgrade().filter(|l| !l.over()) else {
                return;
            };
            if lane.idle() {
                lock(&here.lanes).remove(&member);
                return;
            }
            let keep = here.keep.clone();
            drop(here);
            timeout(OPENS, keep.lane(&member)).await
        };
        match opened {
            Ok(Ok(mut stream)) => {
                pause = FIRST;
                // What was meant for a way that was gone is the past.
                lock(&lane.waits).clear();
                *lock(&lane.told) = None;
                lane.open.store(true, Ordering::SeqCst);
                let _ = speak(&lanes, &lane, &mut stream).await;
                lane.open.store(false, Ordering::SeqCst);
                let _ = timeout(FIRST, stream.close()).await;
            }
            // It answered, and did not know what this is.
            Ok(Err(why)) if why.kind() == io::ErrorKind::Unsupported => pause = UNKNOWN,
            _ => {}
        }
        let _ = timeout(pause, lane_left(&lanes, &lane)).await;
        if pause < LAST {
            pause = (pause * 2).min(LAST);
        } else if pause == UNKNOWN {
            pause = LAST;
        }
    }
}

/// Returns when nobody needs the lane any more.
async fn lane_left(lanes: &Weak<Lanes>, lane: &Lane) {
    while lanes.upgrade().is_some_and(|l| !l.over()) && !lane.idle() {
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

async fn speak<S: AsyncWrite + Unpin + ?Sized>(
    lanes: &Weak<Lanes>,
    lane: &Lane,
    stream: &mut S,
) -> io::Result<()> {
    loop {
        let mut load = lane.load();
        if load.is_empty() {
            if timeout(QUIET, lane.more.notified()).await.is_err() {
                if lanes.upgrade().is_none_or(|l| l.over()) || lane.idle() {
                    return Ok(());
                }
                frame(&mut load, STILL, &[]);
            } else {
                if lanes.upgrade().is_none_or(|l| l.over()) {
                    return Ok(());
                }
                continue;
            }
        }
        timeout(TAKES, async {
            stream.write_all(&load).await?;
            stream.flush().await
        })
        .await??;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::keep::tests::Garden;

    /// What one phone heard.
    #[derive(Default)]
    struct Heard {
        land: Vec<(u8, Vec<u8>)>,
        lands: usize,
        gone: Vec<u8>,
        call: Vec<(u8, Vec<u8>)>,
        behind: usize,
        knocks: usize,
    }
    struct Ear(Arc<Mutex<Heard>>);
    impl Hears for Ear {
        fn land(&self, from: &Member, state: &[u8]) {
            lock(&self.0).land.push((from[0], state.to_vec()));
        }
        fn lands(&self, gone: Option<&Member>) {
            let mut heard = lock(&self.0);
            heard.lands += 1;
            heard.gone.extend(gone.map(|m| m[0]));
        }
        fn call(&self, from: &Member, _: &Member, piece: &[u8]) {
            lock(&self.0).call.push((from[0], piece.to_vec()));
        }
        fn behind(&self, _: &Member) {
            lock(&self.0).behind += 1;
        }
        fn knock(&self) {
            lock(&self.0).knocks += 1;
        }
    }

    fn phone(garden: &Garden, n: u8) -> (Arc<Lanes>, Arc<Mutex<Heard>>) {
        let heard = Arc::new(Mutex::new(Heard::default()));
        let lanes = Lanes::begin(garden.phone(n), Box::new(Ear(heard.clone())));
        (lanes, heard)
    }

    fn until(what: &str, done: impl Fn() -> bool) {
        let end = Instant::now() + Duration::from_secs(20);
        while !done() {
            assert!(Instant::now() < end, "{what}");
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    fn on(work: impl FnOnce()) {
        let runtime = tokio::runtime::Runtime::new().unwrap_or_else(|e| panic!("{e}"));
        let _inside = runtime.enter();
        work();
    }

    #[test]
    fn garden_everybody_in_the_game_hears_where_the_others_are() {
        on(|| {
            let garden = Garden::new();
            let (one, a) = phone(&garden, 1);
            let (two, b) = phone(&garden, 2);
            let (three, c) = phone(&garden, 3);
            let others = |n: u8| (1..4).filter(move |m| *m != n).map(|m| [m; 32]);
            let here = |n: u8| others(n).collect::<Vec<Member>>();
            // Said again and again, as a page does it, until both have heard.
            until("the first is seen", || {
                one.say(&here(1), b"one at the gate");
                two.say(&here(2), b"two at the well");
                let saw = |of: &Arc<Mutex<Heard>>, n| lock(of).land.iter().any(|l| l.0 == n);
                saw(&a, 2) && saw(&b, 1) && saw(&c, 1) && saw(&c, 2)
            });
            assert_eq!(three.who(), (false, vec![[1; 32], [2; 32]]));
            assert_eq!(one.who(), (true, vec![[2; 32]]));
            // Whoever only looks on hears it now and then, and not each time.
            let before = lock(&c).land.len();
            for n in 0..40u8 {
                one.say(&here(1), &[n]);
                std::thread::sleep(Duration::from_millis(5));
            }
            until("the last one is there", || {
                lock(&b).land.last().is_some_and(|l| l.1 == [39])
            });
            assert!(lock(&c).land.len() <= before + 2);
            // Whoever goes is gone at once.
            one.leave();
            until("the first is gone", || {
                lock(&b).gone == [1] && lock(&c).gone == [1]
            });
            assert_eq!(two.who(), (true, vec![]));
            drop(three);
        });
    }

    #[test]
    fn garden_a_call_goes_in_its_order_and_never_late() {
        on(|| {
            let garden = Garden::new();
            let (one, a) = phone(&garden, 1);
            let (_two, b) = phone(&garden, 2);
            let to = [[2; 32]];
            assert!(!one.open(&to));
            one.want(&to);
            until("the way is open", || one.open(&to));
            for n in 0..200u8 {
                one.send(&to, &[9; 32], &[vec![n; 900], vec![n; 30]]);
            }
            until("all of it came", || lock(&b).call.len() == 400);
            let said = lock(&b).call.clone();
            assert!(said.iter().enumerate().all(|(i, (from, piece))| {
                *from == 1 && piece[0] == (i / 2) as u8 && piece.len() == [900, 30][i % 2]
            }));
            // More than any way takes: what waits is let go, and that is said.
            for _ in 0..80 {
                one.send(&to, &[9; 32], &[vec![1; 60_000]]);
            }
            assert!(lock(&a).behind > 0);
            // A chat knocks once, however much lies in it.
            one.knock(&to);
            until("the knock", || lock(&b).knocks > 0);
        });
    }

    #[test]
    fn garden_a_lane_that_says_what_cannot_be_is_closed() {
        on(|| {
            let garden = Garden::new();
            let (one, a) = phone(&garden, 1);
            let hear = |said: Vec<u8>| {
                let mut stream = libp2p::futures::io::Cursor::new(said);
                let heard = one.hear(&mut stream, [7; 32]);
                tokio::runtime::Handle::current().block_on(heard)
            };
            let mut long = vec![CALL];
            long.extend(u32::MAX.to_be_bytes());
            let why = hear(long).map_err(|e| e.kind());
            assert_eq!(why, Err(io::ErrorKind::InvalidData));
            // A call without the name of its session, and a state too long to
            // be one: nothing of either is told.
            let mut short = Vec::new();
            frame(&mut short, LAND, &[1; MOST_STATE + 1]);
            frame(&mut short, 99, b"something a later app says");
            frame(&mut short, CALL, &[1; 31]);
            let why = hear(short).map_err(|e| e.kind());
            assert_eq!(why, Err(io::ErrorKind::InvalidData));
            let heard = lock(&a);
            assert!(heard.land.is_empty() && heard.call.is_empty());
        });
    }

    #[test]
    fn garden_a_way_that_is_cut_opens_again() {
        on(|| {
            let garden = Garden::new();
            garden.cut_after(4_000);
            let (one, _) = phone(&garden, 1);
            let (_two, b) = phone(&garden, 2);
            let to = [[2; 32]];
            one.want(&to);
            for round in 1..4 {
                until("the way is open", || one.open(&to));
                until("something came", || {
                    one.send(&to, &[9; 32], &[vec![round; 500]]);
                    std::thread::sleep(Duration::from_millis(2));
                    lock(&b).call.last().is_some_and(|c| c.1[0] == round)
                });
                until("it was cut", || {
                    one.send(&to, &[9; 32], &[vec![round; 900]]);
                    std::thread::sleep(Duration::from_millis(1));
                    !one.open(&to)
                });
            }
        });
    }
}
