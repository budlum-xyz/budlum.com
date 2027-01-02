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
//!   Below a lane lie a session and a connection that would take seconds of a
//!   call and send them when they can, and there nothing can be let go. So the
//!   other phone answers a **mark** after each load, and while an answer is
//!   later than the way is long, nothing more is sent: what waits, waits here.
//! * **A knock** says that something lies in a chat, so that nobody has to
//!   look for it again and again.
//!
//! A phone from before knows no such stream and closes it. It is asked again
//! after a while, and is reached the way it was before.

use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::io;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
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
const MARK: u8 = 5;
const WEARS: u8 = 6;

/// The longest state of somebody in the game, and the longest piece of a call.
pub const MOST_STATE: usize = 1024;
/// The longest word of what somebody looks like. It is said once, and again
/// when it is another one: where they are only names it.
const MOST_WEARS: usize = 8 * 1024;
const MOST_FRAME: usize = 64 * 1024;
/// So much of a call waits for its way at most, and for so long. What is more
/// than that is the past already.
const MOST_WAITS: usize = 700 * 1024;
const LATE: Duration = Duration::from_millis(600);
/// So much goes in one go, so that a slow way is seen to be one.
const ONE_GO: usize = 48 * 1024;
/// So much later than the quickest answer one may come before the way counts
/// as full, and how long the quickest is taken to be until there was one.
const ROOM: Duration = Duration::from_millis(150);
const UNKNOWN_WAY: Duration = Duration::from_millis(400);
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

/// So often a lane is not opened to a phone that is here before that phone is
/// taken for one that knows no lanes.
const VAIN: u32 = 4;
/// So often in a row a phone closes a lane that is being opened before it is
/// taken for one from before: one that stops at that moment closes it as well.
const CLOSED: u32 = 3;
/// What somebody may say in a second over one lane, and what in one go: where
/// they are is one of these ([`weight`]), and an app says that ten times a
/// second. Whoever says more is heard later. On the land that may be anybody,
/// and a page shows all of it.
const PACE: f64 = 40.0;
const BURST: f64 = 80.0;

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
    /// What a member looks like in the game from now on, in words only the
    /// pages know.
    fn wears(&self, _from: &Member, _look: &[u8]) {}
    /// A piece of the call `session`.
    fn call(&self, from: &Member, session: &Member, piece: &[u8]);
    /// Something of the call `session` could not be sent to somebody.
    fn behind(&self, session: &Member);
    /// Something lies in a chat.
    fn knock(&self);
    /// The members who are here now. Whoever is none any more hears nothing,
    /// even where their lane still stands. `None` is everybody.
    fn here(&self) -> Option<Vec<Member>> {
        None
    }
    /// Those of them who hear where this user is. In a garden that is everybody
    /// who is here, and on the land all wallets share whoever is near.
    fn near(&self) -> Option<Vec<Member>> {
        self.here()
    }
    /// Whether one of those is told where that is, and not only that this user
    /// is out.
    fn sees(&self, _who: &Member) -> bool {
        true
    }
    /// Whether somebody is heard at all.
    fn lets_in(&self, _who: &Member) -> bool {
        true
    }
}

/// What a word weighs of what somebody may say. Some of them make this app look
/// at more than the word itself. The pieces of a call and their marks have a
/// measure of their own.
const fn weight(kind: u8) -> f64 {
    match kind {
        CALL | MARK => 0.0,
        LEFT | KNOCK => 4.0,
        WEARS => 10.0,
        _ => 1.0,
    }
}

/// How much somebody has left to say now.
struct Pace {
    left: f64,
    at: Instant,
}

impl Pace {
    fn new() -> Self {
        Self {
            left: BURST,
            at: Instant::now(),
        }
    }

    /// Somebody says something that weighs so much. How long it waits before it
    /// is heard, when that is too much.
    fn takes(&mut self, weight: f64, now: Instant) -> Option<Duration> {
        let since = now.saturating_duration_since(self.at).as_secs_f64();
        self.left = (self.left + since * PACE).min(BURST) - weight;
        self.at = now;
        (self.left < 0.0).then(|| Duration::from_secs_f64(-self.left / PACE))
    }
}

/// The way to one other phone.
#[derive(Default)]
struct Lane {
    /// It is open: the other phone has said that it listens.
    open: AtomicBool,
    /// The other phone does not know what a lane is, and how often in a row
    /// one could not be opened there before there ever was one.
    before: AtomicBool,
    vain: AtomicU32,
    /// Where this user is, when that was not sent yet.
    state: Mutex<Option<Vec<u8>>>,
    /// They were in the game and are not any more, which goes before that.
    left: AtomicBool,
    /// Something lies in a chat.
    knock: AtomicBool,
    /// What this user looks like, when it was not said there yet.
    wears: Mutex<Option<Arc<Vec<u8>>>>,
    /// The pieces of calls, in their order, and since when each waits.
    waits: Mutex<VecDeque<(Instant, Vec<u8>)>>,
    more: Notify,
    /// The other phone has just spoken: it need not be waited for to open it.
    wake: Notify,
    /// When somebody last had a use for it.
    used: Mutex<Option<Instant>>,
    /// When the other one last heard where this user is.
    told: Mutex<Option<Instant>>,
}

/// What goes in one go, and the calls that are in it.
#[derive(Default)]
struct Load {
    bytes: Vec<u8>,
    calls: BTreeSet<Member>,
    /// Calls of which something has waited too long, and does not go.
    lost: BTreeSet<Member>,
}

/// The calls these pieces are of.
fn calls(of: &VecDeque<(Instant, Vec<u8>)>) -> impl Iterator<Item = Member> + '_ {
    of.iter().filter_map(|(_, piece)| named(piece))
}
fn named(piece: &[u8]) -> Option<Member> {
    piece.first_chunk::<32>().copied()
}
fn late((at, _): &(Instant, Vec<u8>)) -> bool {
    at.elapsed() > LATE
}

impl Lane {
    /// What there is to send now, in one go.
    fn load(&self) -> Load {
        let mut load = Load::default();
        let out = &mut load.bytes;
        if self.left.swap(false, Ordering::SeqCst) {
            frame(out, LEFT, &[]);
        }
        // Before where they are, which names it.
        if let Some(look) = lock(&self.wears).take() {
            frame(out, WEARS, &look);
        }
        if let Some(state) = lock(&self.state).take() {
            frame(out, LAND, &state);
        }
        if self.knock.swap(false, Ordering::SeqCst) {
            frame(out, KNOCK, &[]);
        }
        let mut waits = lock(&self.waits);
        // What waited while the way was held up is late, whether or not
        // something new has been said since.
        if waits.front().is_some_and(late) {
            load.lost.extend(calls(&waits));
            waits.clear();
        }
        while out.len() < ONE_GO {
            let Some((_, piece)) = waits.pop_front() else {
                break;
            };
            load.calls.extend(named(&piece));
            frame(out, CALL, &piece);
        }
        load
    }

    /// Take these pieces of a call. False when others had to go for them.
    fn take(&self, pieces: impl Iterator<Item = Vec<u8>>) -> bool {
        let mut waits = lock(&self.waits);
        let long: usize = waits.iter().map(|(_, piece)| piece.len()).sum();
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
    /// What this user looks like in the game.
    look: Mutex<Option<Arc<Vec<u8>>>>,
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
            look: Mutex::default(),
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
    #[cfg(test)]
    fn open(&self, members: &[Member]) -> bool {
        let all = lock(&self.lanes);
        let open = |m| all.get(m).is_some_and(|l| l.open.load(Ordering::SeqCst));
        !members.is_empty() && members.iter().all(open)
    }

    /// Those of them a call goes to on lanes now. `None` when one of those who
    /// are `here` is from before there were lanes: then the call has to go the
    /// way it went before, for all of them. So it is when there is a lane to
    /// nobody and one of them cannot have one, whatever the reason.
    ///
    /// Whoever is not in the list has no way at this moment. That holds up
    /// nobody else, and what they miss is not sent to them later.
    #[must_use]
    pub fn ways(&self, members: &[Member], here: &[Member]) -> Option<Vec<Member>> {
        let all = lock(&self.lanes);
        let mut open = Vec::new();
        let mut vain = false;
        for member in members {
            let Some(lane) = all.get(member) else {
                continue;
            };
            if lane.open.load(Ordering::SeqCst) {
                open.push(*member);
            } else if lane.before.load(Ordering::SeqCst) {
                return None;
            } else if here.contains(member) && lane.vain.load(Ordering::SeqCst) >= VAIN {
                // One that has said it knows lanes has only no way now, and
                // the others do not go back to the slow one for that.
                if !self.keep.all_know([member]) {
                    return None;
                }
                vain = true;
            }
        }
        (!vain || !open.is_empty()).then_some(open)
    }

    fn has_here(&self, member: &Member) -> bool {
        let here = self.hears.here();
        here.is_none_or(|here| here.contains(member))
    }

    // The game.

    /// This user is in the game, and this is where. `here` are the members
    /// whose phones can hear it.
    pub fn say(self: &Arc<Self>, here: &[Member], state: &[u8]) {
        let here: Vec<_> = here.iter().map(|member| (*member, None)).collect();
        self.say_to(&here, state);
    }

    /// The same, where each of them hears it no more often than every so long:
    /// whoever is far away need not know of every step. Without a time of their
    /// own those hear all of it who are in the game themselves, and the others
    /// now and then.
    pub fn say_to(self: &Arc<Self>, here: &[(Member, Option<Duration>)], state: &[u8]) {
        if state.len() > MOST_STATE {
            return;
        }
        let members: Vec<Member> = here.iter().map(|(member, _)| *member).collect();
        self.want(&members);
        // Held until all of it is said: whoever leaves meanwhile leaves after.
        let mut land = lock(&self.land);
        land.own = Some(state.to_vec());
        self.tick();
        let all = lock(&self.lanes);
        for (member, every) in here {
            let Some(lane) = all.get(member) else {
                continue;
            };
            let mut told = lock(&lane.told);
            let every = every.unwrap_or_else(|| {
                let plays = land.others.contains_key(member);
                if plays {
                    Duration::ZERO
                } else {
                    NOW_AND_THEN
                }
            });
            if told.is_none_or(|at| at.elapsed() >= every) {
                *told = Some(Instant::now());
                *lock(&lane.state) = Some(self.told_to(member, state));
                lane.more.notify_one();
            }
        }
    }

    /// What somebody is told of where this user is: all of it, or nothing but
    /// that they are out.
    fn told_to(&self, member: &Member, state: &[u8]) -> Vec<u8> {
        if self.hears.sees(member) {
            state.to_vec()
        } else {
            Vec::new()
        }
    }

    /// This user looks like this from now on. Whoever there is a way to hears
    /// it now, and everybody else when there is one.
    pub fn wear(&self, look: Vec<u8>) {
        if look.len() > MOST_WEARS {
            return;
        }
        let look = Arc::new(look);
        *lock(&self.look) = Some(look.clone());
        for lane in lock(&self.lanes).values() {
            if lane.open.load(Ordering::SeqCst) {
                *lock(&lane.wears) = Some(look.clone());
                lane.more.notify_one();
            }
        }
    }

    /// This user is not in the game any more.
    pub fn leave(&self) {
        let mut land = lock(&self.land);
        if land.own.take().is_none() {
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
                let here = lanes.hears.near();
                let (gone, own, left) = {
                    let mut land = lock(&lanes.land);
                    let late = |at: &Instant| at.elapsed() > GONE;
                    let gone: Vec<Member> = (land.others.iter())
                        .filter_map(|(m, at)| late(at).then_some(*m))
                        .collect();
                    land.others.retain(|_, at| !late(at));
                    // Said while nobody can leave, so that it is not said
                    // of somebody who has.
                    if let Some(state) = &land.own {
                        for (member, lane) in lock(&lanes.lanes).iter() {
                            if here.as_ref().is_some_and(|h| !h.contains(member)) {
                                continue;
                            }
                            *lock(&lane.used) = Some(Instant::now());
                            lock(&lane.state).get_or_insert_with(|| lanes.told_to(member, state));
                            lane.more.notify_one();
                        }
                    }
                    (gone, land.own.is_some(), land.others.is_empty())
                };
                for member in &gone {
                    lanes.hears.lands(Some(member));
                }
                if !own && left {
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
        if !self.hears.lets_in(&from) {
            return Err(io::ErrorKind::ConnectionRefused.into());
        }
        let mut pace = Pace::new();
        // The other one speaks to this phone, so this one can speak to it.
        self.want(&[from]);
        let lane = lock(&self.lanes).get(&from).cloned();
        if let Some(lane) = lane.filter(|l| !l.open.load(Ordering::SeqCst)) {
            // Whatever was thought of it: it knows lanes, and it is there.
            lane.before.store(false, Ordering::SeqCst);
            lane.vain.store(0, Ordering::SeqCst);
            lane.wake.notify_one();
        }
        while !self.over() {
            let mut head = [0u8; 5];
            timeout(QUIET * 4, stream.read_exact(&mut head)).await??;
            let long = u32::from_be_bytes([head[1], head[2], head[3], head[4]]) as usize;
            if long > MOST_FRAME {
                return Err(io::ErrorKind::InvalidData.into());
            }
            let mut body = vec![0u8; long];
            timeout(QUIET * 4, stream.read_exact(&mut body)).await??;
            if let Some(wait) = pace.takes(weight(head[0]), Instant::now()) {
                tokio::time::sleep(wait).await;
            }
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
                WEARS if long <= MOST_WEARS => self.hears.wears(&from, &body),
                // Said back as it is, once all that came before it is heard.
                MARK if long == 8 => {
                    let mut back = Vec::new();
                    frame(&mut back, MARK, &body);
                    timeout(TAKES, async {
                        stream.write_all(&back).await?;
                        stream.flush().await
                    })
                    .await??;
                }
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
    // Whoever had one knows them, however long there is none now.
    let mut knows = false;
    let mut closed = 0;
    loop {
        let opened = {
            let Some(here) = lanes.upgrade().filter(|l| !l.over()) else {
                return;
            };
            {
                // Whoever wants it meanwhile waits, and gets a new one.
                let mut all = lock(&here.lanes);
                if lane.idle() {
                    all.remove(&member);
                    return;
                }
            }
            let keep = here.keep.clone();
            drop(here);
            timeout(OPENS, keep.lane(&member)).await
        };
        match opened {
            Ok(Ok(mut stream)) => {
                pause = FIRST;
                knows = true;
                closed = 0;
                *lock(&lane.told) = None;
                lane.before.store(false, Ordering::SeqCst);
                lane.vain.store(0, Ordering::SeqCst);
                let look = lanes.upgrade().and_then(|l| lock(&l.look).clone());
                *lock(&lane.wears) = look;
                lane.open.store(true, Ordering::SeqCst);
                let mut lost = BTreeSet::new();
                let _ = speak(&lanes, &lane, &mut stream, &mut lost).await;
                lane.open.store(false, Ordering::SeqCst);
                // What was meant for a way that is gone is the past, and the
                // calls it was of begin anew with a whole picture.
                {
                    let mut waits = lock(&lane.waits);
                    lost.extend(calls(&waits));
                    waits.clear();
                }
                behind(&lanes, &lost);
                let _ = timeout(FIRST, stream.close()).await;
            }
            // It answered, and did not know what this is.
            Ok(Err(why)) if why.kind() == io::ErrorKind::Unsupported && !knows => {
                closed += 1;
                if closed >= CLOSED {
                    lane.before.store(true, Ordering::SeqCst);
                    pause = UNKNOWN;
                }
            }
            _ if !knows => {
                closed = 0;
                // It says nothing about a phone that is not there.
                let here = lanes.upgrade().is_none_or(|l| l.has_here(&member));
                if here {
                    lane.vain.fetch_add(1, Ordering::SeqCst);
                } else {
                    lane.vain.store(0, Ordering::SeqCst);
                }
            }
            _ => {}
        }
        let _ = timeout(pause, async {
            tokio::select! {
                () = lane_left(&lanes, &lane) => {}
                () = lane.wake.notified() => {}
            }
        })
        .await;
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

/// Something of these calls did not come to somebody.
fn behind(lanes: &Weak<Lanes>, calls: &BTreeSet<Member>) {
    if let Some(lanes) = lanes.upgrade() {
        for call in calls {
            lanes.hears.behind(call);
        }
    }
}

/// What was sent and is not answered yet.
#[derive(Default)]
struct Marks {
    /// Each mark's number, when it went, and the calls that went with it.
    away: Mutex<VecDeque<(u64, Instant, BTreeSet<Member>)>>,
    /// The quickest answer there was. It is forgotten slowly: phones move.
    quick: Mutex<Option<Duration>>,
    came: Notify,
}

impl Marks {
    /// How long to wait before more may go. Nothing when there is room.
    fn full(&self) -> bool {
        let quick = lock(&self.quick).unwrap_or(UNKNOWN_WAY);
        let first = lock(&self.away).front().map(|(_, at, _)| at.elapsed());
        first.is_some_and(|since| since > quick + ROOM)
    }

    /// This mark was answered, and with it all before it.
    fn answered(&self, mark: u64) {
        let mut away = lock(&self.away);
        while away.front().is_some_and(|(n, ..)| *n <= mark) {
            let Some((n, at, _)) = away.pop_front() else {
                break;
            };
            if n == mark {
                let took = at.elapsed();
                let mut quick = lock(&self.quick);
                let had = quick.map_or(took, |had| had + had / 64);
                *quick = Some(had.min(took));
            }
        }
        drop(away);
        self.came.notify_one();
    }

    /// Whether the first of them is not answered at all.
    fn dead(&self) -> bool {
        let away = lock(&self.away);
        away.front().is_some_and(|(_, at, _)| at.elapsed() > TAKES)
    }
}

/// Hear the other phone's answers.
async fn answers<S: AsyncRead + Unpin>(marks: &Marks, stream: &mut S) -> io::Result<()> {
    loop {
        let mut head = [0u8; 13];
        stream.read_exact(&mut head).await?;
        let (Some((&MARK, _)), Some(mark)) = (head.split_first(), head.last_chunk::<8>()) else {
            return Err(io::ErrorKind::InvalidData.into());
        };
        marks.answered(u64::from_be_bytes(*mark));
    }
}

/// Send what there is until the way is gone. The calls whose last words may
/// have gone with it are left in `lost`.
async fn speak<S: AsyncRead + AsyncWrite + Unpin>(
    lanes: &Weak<Lanes>,
    lane: &Lane,
    stream: S,
    lost: &mut BTreeSet<Member>,
) -> io::Result<()> {
    let marks = Marks::default();
    let (mut from, mut to) = stream.split();
    let over = tokio::select! {
        over = answers(&marks, &mut from) => over,
        over = says(lanes, lane, &marks, &mut to) => over,
    };
    for (.., calls) in lock(&marks.away).drain(..) {
        lost.extend(calls);
    }
    over
}

async fn says<S: AsyncWrite + Unpin>(
    lanes: &Weak<Lanes>,
    lane: &Lane,
    marks: &Marks,
    stream: &mut S,
) -> io::Result<()> {
    let mut mark = 0u64;
    loop {
        // While the way is full, what comes meanwhile waits in the lane.
        while marks.full() {
            if marks.dead() || lanes.upgrade().is_none_or(|l| l.over()) {
                return Err(io::ErrorKind::TimedOut.into());
            }
            let _ = timeout(ROOM, marks.came.notified()).await;
        }
        let mut load = lane.load();
        behind(lanes, &load.lost);
        if load.bytes.is_empty() {
            if timeout(QUIET, lane.more.notified()).await.is_err() {
                if lanes.upgrade().is_none_or(|l| l.over()) || lane.idle() {
                    return Ok(());
                }
                frame(&mut load.bytes, STILL, &[]);
            } else {
                if lanes.upgrade().is_none_or(|l| l.over()) {
                    return Ok(());
                }
                continue;
            }
        }
        mark += 1;
        frame(&mut load.bytes, MARK, &mark.to_be_bytes());
        lock(&marks.away).push_back((mark, Instant::now(), load.calls));
        timeout(TAKES, async {
            stream.write_all(&load.bytes).await?;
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
        /// Those who are not told where this one is.
        far: Vec<u8>,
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
        fn sees(&self, who: &Member) -> bool {
            !lock(&self.0).far.contains(&who[0])
        }
        fn lets_in(&self, who: &Member) -> bool {
            who[0] != 66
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
    fn garden_who_is_far_away_hears_that_somebody_is_out_and_not_where() {
        on(|| {
            let garden = Garden::new();
            let (one, a) = phone(&garden, 1);
            let (two, b) = phone(&garden, 2);
            let (three, c) = phone(&garden, 3);
            lock(&a).far = vec![3];
            let to = [[2; 32], [3; 32]];
            let heard = |of: &Arc<Mutex<Heard>>| lock(of).land.iter().any(|l| l.0 == 1);
            until("both hear of the first", || {
                one.say(&to, b"at the gate");
                heard(&b) && heard(&c)
            });
            // What is said again by itself says no more than that either.
            std::thread::sleep(NOW_AND_THEN * 2);
            assert!(lock(&b).land.iter().all(|l| l.1 == b"at the gate"));
            assert!(lock(&c).land.iter().all(|l| l.1.is_empty()));
            one.leave();
            until("and both hear that they are gone", || {
                lock(&b).gone == [1] && lock(&c).gone == [1]
            });
            drop((two, three));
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
    fn garden_what_waited_too_long_does_not_go_and_its_call_begins_anew() {
        let lane = Lane::default();
        let piece = |call: u8, n: u8| [vec![call; 32], vec![n; 9]].concat();
        assert!(lane.take([piece(1, 1), piece(2, 1)].into_iter()));
        let load = lane.load();
        assert_eq!((load.calls.len(), load.lost.len()), (2, 0));
        // The way was held up, and nothing was said since.
        let then = Instant::now().checked_sub(LATE * 2).unwrap();
        lock(&lane.waits).push_back((then, piece(1, 2)));
        lock(&lane.waits).push_back((Instant::now(), piece(1, 3)));
        let load = lane.load();
        assert!(load.bytes.is_empty() && load.calls.is_empty());
        assert_eq!(load.lost.into_iter().collect::<Vec<_>>(), [[1; 32]]);
        assert!(lane.load().lost.is_empty());
    }

    #[test]
    fn garden_a_way_is_full_while_its_answers_are_late() {
        let marks = Marks::default();
        assert!(!marks.full() && !marks.dead());
        let ago = |ms| {
            Instant::now()
                .checked_sub(Duration::from_millis(ms))
                .unwrap()
        };
        let send = |n, ms| lock(&marks.away).push_back((n, ago(ms), BTreeSet::new()));
        // Nobody knows yet how long the way is.
        send(1, 300);
        assert!(!marks.full());
        send(2, 100);
        send(3, 0);
        marks.answered(2);
        assert_eq!(lock(&marks.away).len(), 1);
        let quick = lock(&marks.quick).unwrap();
        assert!((95..200).contains(&quick.as_millis()), "{quick:?}");
        // It takes a tenth of a second: three of them are too many.
        lock(&marks.away).clear();
        send(4, 400);
        assert!(marks.full() && !marks.dead());
        send(5, 0);
        assert!(marks.full(), "the first one counts");
        marks.answered(4);
        assert!(!marks.full());
        lock(&marks.away).clear();
        send(6, 7_000);
        assert!(marks.dead());
    }

    #[test]
    fn garden_whoever_has_left_the_game_is_not_said_to_be_in_it() {
        on(|| {
            let garden = Garden::new();
            let (one, _) = phone(&garden, 1);
            let to = [[2; 32]];
            one.want(&to);
            let lane = |of: &Arc<Lanes>| lock(&of.lanes).get(&to[0]).cloned().unwrap();
            for _ in 0..200 {
                std::thread::scope(|s| {
                    s.spawn(|| one.say(&to, b"at the gate"));
                    s.spawn(|| one.leave());
                });
                let (inside, _) = one.who();
                let said = lock(&lane(&one).state).is_some();
                assert!(inside || !said, "said to be there after leaving");
                one.leave();
            }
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
    fn garden_nobody_floods_a_page_and_some_are_not_heard_at_all() {
        on(|| {
            let garden = Garden::new();
            let (one, a) = phone(&garden, 1);
            let mut said = Vec::new();
            for n in 0..2_000u32 {
                frame(&mut said, LAND, &n.to_be_bytes());
            }
            let hear = |from: u8| {
                let mut stream = libp2p::futures::io::Cursor::new(said.clone());
                let heard = async {
                    timeout(Duration::from_secs(1), one.hear(&mut stream, [from; 32])).await
                };
                tokio::runtime::Handle::current().block_on(heard)
            };
            // All of it comes in its order, as fast as an app needs it and no
            // faster.
            assert!(hear(7).is_err(), "it goes on");
            let heard = lock(&a).land.len();
            assert!((80..=140).contains(&heard), "{heard} of them were heard");
            let why = hear(66).map(|done| done.map_err(|e| e.kind()));
            assert!(matches!(why, Ok(Err(io::ErrorKind::ConnectionRefused))));
            assert_eq!(lock(&a).land.len(), heard);
            // What an app says all the while is never held up.
            let (mut pace, began) = (Pace::new(), Instant::now());
            let walks = (0..600).all(|n| {
                let now = began + Duration::from_millis(50) * n;
                pace.takes(weight(LAND), now).is_none()
            });
            assert!(walks);
        });
    }

    #[test]
    fn garden_who_cannot_be_reached_holds_up_nobody_in_a_call() {
        on(|| {
            let garden = Garden::new();
            let (one, _) = phone(&garden, 1);
            let (_two, b) = phone(&garden, 2);
            let all = [[2; 32], [3; 32]];
            one.want(&all);
            // There is no third phone, and the call goes to the second.
            until("one way is open", || {
                one.ways(&all, &[[2; 32]]) == Some(vec![[2; 32]])
            });
            for n in 0..100u8 {
                let open = one.ways(&all, &[[2; 32]]).unwrap_or_default();
                one.send(&open, &[9; 32], &[vec![n; 300]]);
            }
            until("all of it came", || lock(&b).call.len() == 100);
            // One that is here and still has no lane is from before them.
            until("it is known to be old", || one.ways(&all, &all).is_none());
            assert_eq!(one.ways(&all, &[[2; 32]]), Some(vec![[2; 32]]));
        });
    }

    #[test]
    fn garden_one_that_knows_lanes_and_has_none_now_sends_nobody_back() {
        on(|| {
            let garden = Garden::new();
            let (one, _) = phone(&garden, 1);
            let (_two, _) = phone(&garden, 2);
            let all = [[2; 32], [3; 32]];
            one.keep.learn([3; 32]);
            one.want(&all);
            until("it was tried often enough", || {
                let lane = lock(&one.lanes).get(&all[1]).cloned();
                lane.is_some_and(|l| l.vain.load(Ordering::SeqCst) >= VAIN) && one.open(&all[..1])
            });
            // It counts as here, and the call goes on its way to the second.
            assert_eq!(one.ways(&all, &all), Some(vec![[2; 32]]));
            // A call with that one alone has no other way than the slow one.
            assert_eq!(one.ways(&all[1..], &all), None);
        });
    }

    #[test]
    fn garden_a_phone_that_speaks_is_not_from_before() {
        on(|| {
            let garden = Garden::new();
            let (one, _) = phone(&garden, 1);
            let to = [[2; 32]];
            one.want(&to);
            let lane = lock(&one.lanes).get(&to[0]).cloned().unwrap();
            // It was from before, and is not asked again for a long time.
            until("it was tried in vain", || {
                lane.vain.load(Ordering::SeqCst) >= VAIN
            });
            lane.before.store(true, Ordering::SeqCst);
            assert_eq!(one.ways(&to, &to), None);
            // The app is a new one now, and says something.
            let (two, _) = phone(&garden, 2);
            two.want(&[[1; 32]]);
            until("there is a way back", || one.open(&to));
            assert_eq!(one.ways(&to, &to), Some(to.to_vec()));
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
