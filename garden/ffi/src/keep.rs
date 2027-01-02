//! What a member shares stays with that member, whatever its size.
//!
//! A text of the garden is small, and everybody has it. A picture, a film or
//! a file is not made an object of the chain: it stays once on the phone of
//! whoever shared it, and goes from there to whoever opens it. Nobody carries
//! what somebody else shared unless they want to have it; whoever has opened
//! something has it, and hands it on while its owner is away.
//!
//! * **Its name** is worked out from what is in it and the garden's key. The
//!   same content has the same name whoever shares it and however often, so
//!   it is kept once and sent to nobody who has it. Outside the garden the
//!   name says nothing.
//! * **Its pieces** are four mebibytes each, and every one is known by its own
//!   digest. They come from everybody who has them, several at once; what is
//!   there stays there when a way ends, and what another content on this
//!   phone holds already is not asked for.
//! * **What travels** is the QR video of a piece ([`crate::film`]), written by
//!   the difference machine beside what the other phone has. Over a direct
//!   way a long piece goes as its scenes are: the machine would take longer
//!   than the way does.
//!
//! The streams are the node's ([`budlum_core::garden::streams`]), between the
//! members' phones alone and encrypted from end to end.

use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError, Weak};
use std::time::{Duration, Instant, SystemTime};

use bud_qrv::map::{traces, Traces};
use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::garden::streams;
use libp2p::futures::future::BoxFuture;
use libp2p::futures::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, StreamExt};
use tokio::runtime::Runtime;
use tokio::sync::Semaphore;
use tokio::time::timeout;

use crate::lane::Lanes;
use crate::soil::{parse32, Unread};

const TAG_NAME: &[u8] = b"BDLM_GARDEN_KEPT_V1";
const TAG_PIECE: &[u8] = b"BDLM_GARDEN_PIECE_V1";
/// How much of a content is one piece.
pub const PIECE: u64 = 4 << 20;
/// Up to here a piece goes through the machine over any way.
const QUICK: usize = 1 << 20;
/// The most pieces a list names: sixteen tebibytes of them.
const MOST_PIECES: u32 = 4 << 20;
/// The most a piece's video is longer than the piece.
const MORE: usize = 64 * 1024;
/// How long a phone may be silent while something is asked of it: as long as
/// it takes to go on over another relay, and to film a piece.
const SILENT: Duration = Duration::from_secs(60);
/// How long it takes to hear whether a phone has something.
const ASKED: Duration = Duration::from_secs(12);
/// Streams to one phone at a time, over a direct way and over a relay.
const LANES: usize = 4;
const LANES_RELAY: usize = 2;
/// How often in a row a lane begins again before it is given up.
const TRIES: u32 = 6;
/// Streams of all the others this phone answers at a time, and pieces it
/// films at a time.
const GUESTS: usize = 112;
/// So many of them one phone may have at a time: on a chain everybody can enter
/// nobody takes the room of all the others.
const OF_ONE: usize = 24;
/// How soon a node that does not take streams yet is asked again, and at most
/// how late.
const STARTS: Duration = Duration::from_millis(400);
const STARTS_AT_MOST: Duration = Duration::from_secs(10);
const FILMS: usize = 2;
/// The videos kept for whoever asks for the same piece next.
const RECENT: usize = 6;
/// Contents a new one is laid beside, and how many of them a video names.
const BESIDE: usize = 48;
const NEAR: usize = 3;

const WHO: u8 = 1;
const LIST: u8 = 2;
const GIVE: u8 = 3;
/// What is worth something only now comes on this stream from here on
/// ([`crate::lane`]).
const NOW: u8 = 4;
/// The answers: it is not here, here it is, and not beside those contents.
const NOT_HERE: u8 = 0;
const HERE: u8 = 1;
const ALONE: u8 = 2;
/// How a piece comes: as its scenes are, or as a video of the differences.
const SCENES: u8 = 0;
const VIDEO: u8 = 1;
/// What this phone understands, for the answer to [`WHO`]: these streams, and
/// the third machine.
const KNOWS: [u8; 2] = [1, 3];

/// The threads the streams of every garden run on.
pub(crate) fn runtime() -> Option<&'static Runtime> {
    static RUNTIME: OnceLock<Option<Runtime>> = OnceLock::new();
    RUNTIME
        .get_or_init(|| {
            tokio::runtime::Builder::new_multi_thread()
                .worker_threads(2)
                .thread_name("garden-keep")
                // The machine holds a piece's scenes on the stack's frames.
                .thread_stack_size(8 * 1024 * 1024)
                .enable_all()
                .build()
                .ok()
        })
        .as_ref()
}

fn lock<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The pieces of a content.
#[derive(Debug, Clone, PartialEq, Eq)]
struct List {
    len: u64,
    pieces: Vec<[u8; 32]>,
}

impl List {
    fn of(source: &mut impl Read) -> io::Result<Self> {
        let (mut len, mut pieces) = (0u64, Vec::new());
        let mut piece = Vec::new();
        loop {
            piece.clear();
            source.by_ref().take(PIECE).read_to_end(&mut piece)?;
            if piece.is_empty() && len > 0 {
                break;
            }
            len += piece.len() as u64;
            pieces.push(digest(&piece));
            if (piece.len() as u64) < PIECE {
                break;
            }
        }
        Ok(Self { len, pieces })
    }

    fn name(&self, key: &[u8; 32]) -> String {
        let all = self.pieces.concat();
        hex::encode(hash_fields_bytes(&[
            TAG_NAME,
            key,
            &self.len.to_be_bytes(),
            &all,
        ]))
    }

    /// Where a piece is, and how long.
    fn place(&self, index: usize) -> (u64, usize) {
        let from = index as u64 * PIECE;
        let long = self.len.saturating_sub(from).min(PIECE);
        (from, usize::try_from(long).unwrap_or(0))
    }

    fn write(&self) -> Vec<u8> {
        let mut out = self.len.to_be_bytes().to_vec();
        out.extend((self.pieces.len() as u32).to_be_bytes());
        out.extend(self.pieces.concat());
        out
    }

    fn read(raw: &[u8]) -> Option<Self> {
        let (len, rest) = raw.split_first_chunk::<8>()?;
        let (count, rest) = rest.split_first_chunk::<4>()?;
        let list = Self {
            len: u64::from_be_bytes(*len),
            pieces: rest.as_chunks::<32>().0.to_vec(),
        };
        let whole =
            rest.len() % 32 == 0 && list.pieces.len() == u32::from_be_bytes(*count) as usize;
        (whole && list.holds()).then_some(list)
    }

    /// Whether it has as many pieces as its length takes.
    fn holds(&self) -> bool {
        self.len.div_ceil(PIECE).max(1) == self.pieces.len() as u64
    }
}

fn digest(piece: &[u8]) -> [u8; 32] {
    hash_fields_bytes(&[TAG_PIECE, piece])
}

/// A piece's video, for whoever asks for it next: which piece it is, beside
/// what it was filmed, and whether it is one.
struct Filmed {
    of: ([u8; 32], Vec<String>, bool),
    how: u8,
    body: Arc<Vec<u8>>,
}

/// A stream to another phone, or from one.
pub(crate) trait Both: AsyncRead + AsyncWrite + Unpin + Send {}
impl<S: AsyncRead + AsyncWrite + Unpin + Send> Both for S {}
pub(crate) type Way = Box<dyn Both>;
/// The member whose key names this peer: such a name holds the key itself.
fn member_of(peer: &libp2p::PeerId) -> Option<[u8; 32]> {
    let raw = peer.to_bytes();
    let key = raw.strip_prefix(&[0x00, 0x24, 0x08, 0x01, 0x12, 0x20])?;
    key.try_into().ok()
}

/// How a way to a member is opened.
type Opens = Box<dyn Fn([u8; 32]) -> BoxFuture<'static, Result<Way, String>> + Send + Sync>;

fn over_the_node(chain_id: u64) -> Opens {
    Box::new(move |member| {
        Box::pin(async move {
            let stream = streams::open(chain_id, &member).await?;
            Ok(Box::new(stream) as Way)
        })
    })
}

/// What this phone keeps of a garden, and hands on.
pub struct Keep {
    chain_id: u64,
    opens: Opens,
    dir: PathBuf,
    key: [u8; 32],
    /// The members whose phones know these streams.
    knows: Mutex<BTreeSet<[u8; 32]>>,
    asked: Mutex<HashMap<[u8; 32], Instant>>,
    /// The names everybody in the garden knows. Of what was sent to somebody
    /// alone the others hear nothing.
    open: Mutex<BTreeSet<String>>,
    recent: Mutex<VecDeque<Filmed>>,
    /// The traces of what was laid beside others before.
    traced: Mutex<HashMap<String, Arc<Vec<u64>>>>,
    /// Who listens to what is worth something only now.
    now: Mutex<Weak<Lanes>>,
    films: Semaphore,
    guests: Arc<Semaphore>,
    /// How many of those each phone has now.
    guest: Mutex<HashMap<libp2p::PeerId, usize>>,
    ended: AtomicBool,
    /// The same, for whoever waits.
    over: tokio::sync::watch::Sender<bool>,
}

/// Who may have something, and how they are reached.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Source {
    pub member: [u8; 32],
    pub relayed: bool,
}

impl Keep {
    /// What is kept under `dir`, beside the garden's objects.
    ///
    /// # Errors
    ///
    /// When its directories cannot be made.
    pub fn new(chain_id: u64, dir: &Path, garden_key: &[u8; 32]) -> io::Result<Arc<Self>> {
        Self::over(over_the_node(chain_id), chain_id, dir, garden_key)
    }

    fn over(
        opens: Opens,
        chain_id: u64,
        dir: &Path,
        garden_key: &[u8; 32],
    ) -> io::Result<Arc<Self>> {
        for name in ["content", "list", "own", "part"] {
            std::fs::create_dir_all(dir.join(name))?;
        }
        let knows: Vec<String> = std::fs::read(dir.join("knows.json"))
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_default();
        Ok(Arc::new(Self {
            chain_id,
            opens,
            dir: dir.to_path_buf(),
            key: *garden_key,
            knows: Mutex::new(knows.iter().filter_map(|k| parse32(k)).collect()),
            asked: Mutex::default(),
            open: Mutex::default(),
            recent: Mutex::default(),
            traced: Mutex::default(),
            now: Mutex::default(),
            films: Semaphore::new(FILMS),
            guests: Arc::new(Semaphore::new(GUESTS)),
            guest: Mutex::default(),
            ended: AtomicBool::new(false),
            over: tokio::sync::watch::Sender::new(false),
        }))
    }

    fn path(&self, of: &str, name: &str) -> PathBuf {
        self.dir.join(of).join(name)
    }

    fn list(&self, name: &str) -> Option<List> {
        List::read(&std::fs::read(self.path("list", name)).ok()?)
    }

    /// Whether all of it is on this phone.
    #[must_use]
    pub fn has(&self, name: &str) -> bool {
        self.path("content", name).exists() && self.path("list", name).exists()
    }

    /// Whether this phone's own user shared it.
    #[must_use]
    pub fn is_own(&self, name: &str) -> bool {
        self.path("own", name).exists()
    }

    /// Keep the file at `source` as this user's own, once however often it is
    /// shared. It is the same file under another name and no copy; `source`
    /// is whoever's it was to take away. Returns its name.
    ///
    /// # Errors
    ///
    /// When the storage refuses.
    pub fn take(&self, source: &Path) -> io::Result<String> {
        let list = List::of(&mut std::fs::File::open(source)?)?;
        let name = list.name(&self.key);
        std::fs::write(self.path("own", &name), b"")?;
        if self.has(&name) {
            return Ok(name);
        }
        std::fs::write(self.path("list", &name), list.write())?;
        let to = self.path("content", &name);
        let _ = std::fs::remove_file(&to);
        std::fs::hard_link(source, &to).or_else(|_| std::fs::copy(source, &to).map(|_| ()))?;
        self.drop_part(&name);
        Ok(name)
    }

    fn drop_part(&self, name: &str) {
        let _ = std::fs::remove_file(self.path("part", name));
        let _ = std::fs::remove_file(self.path("part", &format!("{name}.have")));
    }

    /// Nothing of it stays here. What of it was a content is let go of by
    /// whoever keeps those.
    pub fn forget(&self, name: &str) {
        for of in ["list", "own"] {
            let _ = std::fs::remove_file(self.path(of, name));
        }
        self.drop_part(name);
        lock(&self.traced).remove(name);
        lock(&self.open).remove(name);
        lock(&self.recent).clear();
    }

    /// The names the posts of the garden say now.
    pub fn say_open(&self, names: BTreeSet<String>) {
        *lock(&self.open) = names;
    }

    /// Let go of what others shared until no more than `most` bytes of it are
    /// left, what was opened longest ago first. Their owners have it.
    pub fn tidy(&self, most: u64) -> Vec<String> {
        let mut all: Vec<(SystemTime, u64, String)> = std::fs::read_dir(self.dir.join("list"))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().into_string().ok()?;
                let seen = e.metadata().ok()?.modified().ok()?;
                let long = std::fs::metadata(self.path("content", &name)).ok()?.len();
                (!self.is_own(&name)).then_some((seen, long, name))
            })
            .collect();
        all.sort();
        let mut held: u64 = all.iter().map(|one| one.1).sum();
        let mut gone = Vec::new();
        for (_, long, name) in all {
            if held <= most {
                break;
            }
            held -= long;
            let _ = std::fs::remove_file(self.path("content", &name));
            self.forget(&name);
            gone.push(name);
        }
        gone
    }

    /// Somebody looks at it now.
    pub fn seen(&self, name: &str) {
        if let Ok(list) = std::fs::File::options()
            .append(true)
            .open(self.path("list", name))
        {
            let _ = list.set_modified(SystemTime::now());
        }
    }

    // Who understands this.

    /// Whether every one of `members` has a phone that knows these streams and
    /// the machine of today.
    #[must_use]
    pub fn all_know<'a>(&self, members: impl IntoIterator<Item = &'a [u8; 32]>) -> bool {
        let knows = lock(&self.knows);
        members.into_iter().all(|m| knows.contains(m))
    }

    /// Ask those of `members`, who are here, whether they do. The answers
    /// come by themselves; `told` is called when one is news.
    pub fn ask_who(self: &Arc<Self>, members: &[[u8; 32]], told: &Arc<dyn Fn() + Send + Sync>) {
        let Some(runtime) = runtime() else { return };
        for member in members.iter().copied() {
            if lock(&self.knows).contains(&member) {
                continue;
            }
            {
                let mut asked = lock(&self.asked);
                let again = |at: &Instant| at.elapsed() > Duration::from_secs(20);
                if !asked.get(&member).is_none_or(again) {
                    continue;
                }
                asked.insert(member, Instant::now());
            }
            let (keep, told) = (self.clone(), told.clone());
            runtime.spawn(async move {
                if timeout(ASKED, keep.asks_who(&member)).await == Ok(Some(())) {
                    keep.learn(member);
                    told();
                }
            });
        }
    }

    async fn asks_who(&self, member: &[u8; 32]) -> Option<()> {
        let mut stream = (self.opens)(*member).await.ok()?;
        ask(&mut stream, WHO, &[0; 32], 0, 0, false, &[])
            .await
            .ok()?;
        let mut said = [0u8; 2];
        stream.read_exact(&mut said).await.ok()?;
        (said[0] >= KNOWS[0] && said[1] >= KNOWS[1]).then_some(())
    }

    /// `member` has a phone that knows all this.
    pub fn learn(&self, member: [u8; 32]) {
        let mut knows = lock(&self.knows);
        if knows.insert(member) {
            let all: Vec<String> = knows.iter().map(hex::encode).collect();
            if let Ok(raw) = serde_json::to_vec(&all) {
                let _ = std::fs::write(self.dir.join("knows.json"), raw);
            }
        }
    }

    // What is worth something only now.

    /// `lanes` hears what the others say from now on.
    pub(crate) fn listen(&self, lanes: Weak<Lanes>) {
        *lock(&self.now) = lanes;
    }

    /// Open a lane to `member`.
    ///
    /// # Errors
    ///
    /// When the phone is away; `Unsupported` when it knows no such thing.
    pub(crate) async fn lane(&self, member: &[u8; 32]) -> io::Result<Way> {
        let mut stream = (self.opens)(*member).await.map_err(io::Error::other)?;
        ask(&mut stream, NOW, &[0; 32], 0, 0, false, &[]).await?;
        let mut said = [0u8; 1];
        match stream.read_exact(&mut said).await {
            Ok(()) if said[0] == HERE => Ok(stream),
            Ok(()) => Err(io::ErrorKind::Other.into()),
            Err(why) if why.kind() == io::ErrorKind::UnexpectedEof => {
                Err(io::ErrorKind::Unsupported.into())
            }
            Err(why) => Err(why),
        }
    }

    // Handing on.

    /// Answer the others from now on, until [`end`](Self::end).
    pub fn serve(self: &Arc<Self>) {
        let Some(runtime) = runtime() else { return };
        let keep = Arc::downgrade(self);
        runtime.spawn(async move {
            let mut starts = STARTS;
            loop {
                let Some(here) = keep.upgrade().filter(|k| !k.ended.load(Ordering::SeqCst)) else {
                    return;
                };
                let incoming = streams::accept(here.chain_id);
                let mut over = here.over.subscribe();
                drop(here);
                // The node may only just be starting, or start again.
                let Some(mut incoming) = incoming else {
                    tokio::time::sleep(starts).await;
                    starts = (starts * 2).min(STARTS_AT_MOST);
                    continue;
                };
                starts = STARTS;
                loop {
                    let next = tokio::select! {
                        next = incoming.next() => next,
                        // It ended, or it is dropped.
                        _ = over.changed() => return,
                    };
                    let Some(here) = keep.upgrade().filter(|k| !k.ended.load(Ordering::SeqCst))
                    else {
                        return;
                    };
                    match next {
                        None => break,
                        Some((peer, stream)) => {
                            let room = here.guests.clone().try_acquire_owned();
                            if let (Ok(room), true) = (room, here.lets(peer)) {
                                tokio::spawn(async move {
                                    let _ = here.answer(stream, member_of(&peer)).await;
                                    here.left(&peer);
                                    drop(room);
                                });
                            }
                        }
                    }
                }
            }
        });
    }

    /// Whether `peer` may have one more stream here, which it then has.
    fn lets(&self, peer: libp2p::PeerId) -> bool {
        let mut guest = lock(&self.guest);
        let has = guest.entry(peer).or_default();
        let room = *has < OF_ONE;
        *has += usize::from(room);
        room
    }

    /// One of its streams is over.
    fn left(&self, peer: &libp2p::PeerId) {
        let mut guest = lock(&self.guest);
        if let Some(has) = guest.get_mut(peer) {
            *has -= 1;
            if *has == 0 {
                guest.remove(peer);
            }
        }
    }

    /// Hand nothing on any more.
    pub fn end(&self) {
        self.ended.store(true, Ordering::SeqCst);
        self.over.send_replace(true);
    }

    /// Answer what is asked on a stream that `from` opened.
    async fn answer<S>(self: &Arc<Self>, mut stream: S, from: Option<[u8; 32]>) -> io::Result<()>
    where
        S: AsyncRead + AsyncWrite + Unpin,
    {
        while !self.ended.load(Ordering::SeqCst) {
            let mut head = [0u8; HEAD];
            timeout(SILENT, stream.read_exact(&mut head)).await??;
            let asked = Asked::read(&head)?;
            let mut beside = Vec::new();
            for _ in 0..asked.beside {
                let mut one = [0u8; 32];
                timeout(ASKED, stream.read_exact(&mut one)).await??;
                beside.push(hex::encode(one));
            }
            match asked.kind {
                WHO => say(&mut stream, &KNOWS).await?,
                LIST => {
                    let keep = self.clone();
                    let name = asked.name.clone();
                    let found = blocking(move || Ok(keep.listed(&name))).await?;
                    say(&mut stream, &found).await?;
                }
                GIVE => self.give(&mut stream, asked, beside).await?,
                NOW => {
                    let (lanes, Some(from)) = (lock(&self.now).upgrade(), from) else {
                        return Err(io::ErrorKind::InvalidData.into());
                    };
                    // Nobody listens yet: it is asked for again in a moment.
                    let Some(lanes) = lanes else {
                        return say(&mut stream, &[NOT_HERE]).await;
                    };
                    say(&mut stream, &[HERE]).await?;
                    return lanes.hear(&mut stream, from).await;
                }
                _ => return Err(io::ErrorKind::InvalidData.into()),
            }
        }
        Ok(())
    }

    /// The answer to a question for a list: it, and the names of what is near
    /// it here.
    fn listed(&self, name: &str) -> Vec<u8> {
        let list = self.has(name).then(|| self.list(name)).flatten();
        let Some(list) = list else {
            return vec![NOT_HERE];
        };
        let near = self.near(name, &list);
        let mut out = vec![HERE, near.len() as u8];
        for one in &near {
            out.extend(parse32(one).unwrap_or_default());
        }
        out.extend(list.write());
        out
    }

    /// What this phone has that a content of one piece is most like: an
    /// earlier version of it, most of the time.
    fn near(&self, name: &str, list: &List) -> Vec<String> {
        if list.pieces.len() != 1 || list.len < 2_048 || !lock(&self.open).contains(name) {
            return Vec::new();
        }
        let mut others: Vec<(SystemTime, String)> = {
            let open = lock(&self.open);
            let others = open.iter().filter(|one| *one != name);
            others
                .filter_map(|one| {
                    let file = std::fs::metadata(self.path("content", one)).ok()?;
                    let fits = file.len() <= PIECE && self.path("list", one).exists();
                    fits.then_some((file.modified().ok()?, one.clone()))
                })
                .collect()
        };
        others.sort_by(|a, b| b.cmp(a));
        others.truncate(BESIDE);
        let mut all = Traces::default();
        for ((_, one), i) in others.iter().zip(0u32..) {
            if let Some(left) = self.traces_of(one) {
                all.add(i, &left);
            }
        }
        let Ok(content) = std::fs::read(self.path("content", name)) else {
            return Vec::new();
        };
        let nearest = all.nearest(&content).into_iter().take(NEAR);
        nearest
            .filter_map(|i| Some(others.get(i as usize)?.1.clone()))
            .collect()
    }

    fn traces_of(&self, name: &str) -> Option<Arc<Vec<u64>>> {
        if let Some(known) = lock(&self.traced).get(name) {
            return Some(known.clone());
        }
        let left = Arc::new(traces(&std::fs::read(self.path("content", name)).ok()?));
        lock(&self.traced).insert(name.to_string(), left.clone());
        Some(left)
    }

    async fn give<S>(
        self: &Arc<Self>,
        stream: &mut S,
        asked: Asked,
        beside: Vec<String>,
    ) -> io::Result<()>
    where
        S: AsyncWrite + Unpin,
    {
        let list = self.has(&asked.name).then(|| self.list(&asked.name));
        let digest = list
            .flatten()
            .and_then(|list| list.pieces.get(asked.index as usize).copied());
        let Some(digest) = digest else {
            return say(stream, &[NOT_HERE]).await;
        };
        // Only what everybody knows is named, and only what is here.
        let known = {
            let open = lock(&self.open);
            beside.iter().all(|one| open.contains(one))
        } && beside.iter().all(|one| self.has(one));
        if !known {
            return say(stream, &[ALONE]).await;
        }
        let of = (digest, beside, asked.thin);
        let had = {
            let recent = lock(&self.recent);
            let one = recent.iter().find(|one| one.of == of);
            one.map(|one| (one.how, one.body.clone()))
        };
        let (how, body) = match had {
            Some(had) => had,
            None => {
                let _turn = self.films.acquire().await.map_err(io::Error::other)?;
                let (keep, of) = (self.clone(), of);
                let (name, index) = (asked.name.clone(), asked.index as usize);
                blocking(move || keep.filmed(&name, index, of)).await?
            }
        };
        let mut head = vec![HERE, how];
        head.extend((body.len() as u32).to_be_bytes());
        head.extend(hash_fields_bytes(&[TAG_PIECE, &body]));
        say(stream, &head).await?;
        let from = usize::try_from(asked.from).unwrap_or(usize::MAX);
        for part in body.get(from..).unwrap_or_default().chunks(64 * 1024) {
            timeout(SILENT, stream.write_all(part)).await??;
        }
        timeout(SILENT, stream.flush()).await?
    }

    /// Film a piece for somebody.
    fn filmed(
        &self,
        name: &str,
        index: usize,
        of: ([u8; 32], Vec<String>, bool),
    ) -> io::Result<(u8, Arc<Vec<u8>>)> {
        let list = self.list(name).ok_or(io::ErrorKind::NotFound)?;
        let piece = read_at(&self.path("content", name), list.place(index))?;
        let (_, beside, thin) = &of;
        let film = if *thin || !beside.is_empty() || piece.len() <= QUICK {
            let known = self.contents(beside)?;
            let known: Vec<&[u8]> = known.iter().map(Vec::as_slice).collect();
            crate::film::film_beside(&piece, &known).ok()
        } else {
            None
        };
        // When the machine makes nothing shorter the scenes go as they are.
        let (how, body) = match film.filter(|film| film.len() < piece.len()) {
            Some(film) => (VIDEO, Arc::new(film)),
            None => (SCENES, Arc::new(piece)),
        };
        let mut recent = lock(&self.recent);
        recent.push_back(Filmed {
            of,
            how,
            body: body.clone(),
        });
        if recent.len() > RECENT {
            recent.pop_front();
        }
        Ok((how, body))
    }

    fn contents(&self, names: &[String]) -> io::Result<Vec<Vec<u8>>> {
        let read = |one: &String| std::fs::read(self.path("content", one));
        names.iter().map(read).collect()
    }

    // Having it.

    /// Fetch `name` from whoever of `from` has it, the first of them first.
    /// `told` hears how much of it is here, and of how much; `over` says that
    /// nobody wants it any more. What came stays when the rest did not.
    ///
    /// # Errors
    ///
    /// [`Unread::Away`] when nobody who is here has it.
    pub fn fetch(
        self: &Arc<Self>,
        name: &str,
        from: &[Source],
        told: Arc<dyn Fn(u64, u64) + Send + Sync>,
        over: Arc<dyn Fn() -> bool + Send + Sync>,
    ) -> Result<PathBuf, Unread> {
        let whole = self.path("content", name);
        if self.has(name) {
            return Ok(whole);
        }
        let runtime = runtime().ok_or(Unread::Away)?;
        let (keep, name, from) = (self.clone(), name.to_string(), from.to_vec());
        let done = runtime.spawn(async move { keep.gather(name, from, told, over).await });
        match runtime.block_on(done) {
            Ok(Ok(())) => Ok(whole),
            Ok(Err(why)) => Err(why),
            Err(_) => Err(Unread::Away),
        }
    }

    /// Ask one phone for the list.
    async fn lists(&self, source: Source, name: &str) -> Option<(List, Vec<String>)> {
        let raw = parse32(name)?;
        let mut stream = (self.opens)(source.member).await.ok()?;
        ask(&mut stream, LIST, &raw, 0, 0, source.relayed, &[])
            .await
            .ok()?;
        let mut byte = [0u8; 1];
        stream.read_exact(&mut byte).await.ok()?;
        if byte[0] != HERE {
            return None;
        }
        stream.read_exact(&mut byte).await.ok()?;
        let mut near = Vec::new();
        for _ in 0..usize::from(byte[0]).min(NEAR) {
            let mut one = [0u8; 32];
            stream.read_exact(&mut one).await.ok()?;
            near.push(hex::encode(one));
        }
        let mut head = [0u8; 12];
        stream.read_exact(&mut head).await.ok()?;
        let count = u32::from_be_bytes([head[8], head[9], head[10], head[11]]);
        if count > MOST_PIECES {
            return None;
        }
        // A list is as long as it says, and not made room for before it came.
        let mut raw = head.to_vec();
        let body = u64::from(count) * 32;
        (&mut stream).take(body).read_to_end(&mut raw).await.ok()?;
        let list = List::read(&raw)?;
        // Whatever it says, it is the list of this name or of none.
        (list.name(&self.key) == name).then_some((list, near))
    }

    async fn gather(
        self: Arc<Self>,
        name: String,
        from: Vec<Source>,
        told: Arc<dyn Fn(u64, u64) + Send + Sync>,
        over: Arc<dyn Fn() -> bool + Send + Sync>,
    ) -> Result<(), Unread> {
        let mut asking = tokio::task::JoinSet::new();
        for (i, source) in from.into_iter().enumerate() {
            let (keep, name) = (self.clone(), name.clone());
            asking.spawn(async move {
                let said = timeout(ASKED, keep.lists(source, &name)).await.ok()??;
                Some((i, source, said))
            });
        }
        // Whoever answers first begins; the others join in.
        let mut work: Option<Arc<Work>> = None;
        let mut lanes = tokio::task::JoinSet::new();
        loop {
            tokio::select! {
                Some(said) = asking.join_next(), if !asking.is_empty() => {
                    let Ok(Some((_, source, (list, near)))) = said else { continue };
                    let work = match &work {
                        Some(work) => work.clone(),
                        None => {
                            let (keep, name) = (self.clone(), name.clone());
                            let (told, over) = (told.clone(), over.clone());
                            let begun = blocking(move || Work::begin(keep, name, list, told, over));
                            let begun = Arc::new(begun.await.map_err(|_| Unread::Away)?);
                            work = Some(begun.clone());
                            begun
                        }
                    };
                    let near: Vec<String> = near.into_iter().filter(|one| self.has(one)).collect();
                    let count = if source.relayed { LANES_RELAY } else { LANES };
                    for _ in 0..count.min(work.left()) {
                        lanes.spawn(work.clone().lane(source, near.clone()));
                    }
                }
                Some(_) = lanes.join_next(), if !lanes.is_empty() => {}
                else => break,
            }
            if work.as_ref().is_some_and(|work| work.done()) || over() {
                break;
            }
        }
        lanes.shutdown().await;
        let work = work.ok_or(Unread::Away)?;
        if !work.done() {
            return Err(Unread::Away);
        }
        blocking(move || work.finish())
            .await
            .map_err(|_| Unread::Away)
    }
}

/// A question, as it is written.
struct Asked {
    kind: u8,
    name: String,
    index: u32,
    from: u64,
    thin: bool,
    beside: u8,
}

const HEAD: usize = 1 + 32 + 4 + 8 + 1 + 1;

impl Asked {
    fn read(raw: &[u8; HEAD]) -> io::Result<Self> {
        let bad = || io::Error::from(io::ErrorKind::InvalidData);
        let asked = Self {
            kind: raw[0],
            name: hex::encode(&raw[1..33]),
            index: u32::from_be_bytes(raw[33..37].try_into().map_err(|_| bad())?),
            from: u64::from_be_bytes(raw[37..45].try_into().map_err(|_| bad())?),
            thin: raw[45] == 1,
            beside: raw[46],
        };
        if usize::from(asked.beside) > NEAR {
            return Err(bad());
        }
        Ok(asked)
    }
}

/// Ask something on a stream. `thin` says that the way is one where every
/// byte counts.
async fn ask<S: AsyncWrite + Unpin>(
    stream: &mut S,
    kind: u8,
    name: &[u8; 32],
    index: u32,
    from: u64,
    thin: bool,
    beside: &[[u8; 32]],
) -> io::Result<()> {
    let mut out = vec![kind];
    out.extend(name);
    out.extend(index.to_be_bytes());
    out.extend(from.to_be_bytes());
    out.push(u8::from(thin));
    out.push(beside.len() as u8);
    out.extend(beside.concat());
    say(stream, &out).await
}

async fn say<S: AsyncWrite + Unpin>(stream: &mut S, bytes: &[u8]) -> io::Result<()> {
    timeout(SILENT, async {
        stream.write_all(bytes).await?;
        stream.flush().await
    })
    .await?
}

/// Do something with the storage or the machine where it holds up nobody.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> io::Result<T> + Send + 'static,
) -> io::Result<T> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(io::Error::other)?
}

fn read_at(path: &Path, (from, long): (u64, usize)) -> io::Result<Vec<u8>> {
    let mut file = std::fs::File::open(path)?;
    file.seek(SeekFrom::Start(from))?;
    let mut piece = vec![0; long];
    file.read_exact(&mut piece)?;
    Ok(piece)
}

/// What has come of a piece's video when its stream ended.
struct Begun {
    digest: [u8; 32],
    body: Vec<u8>,
}

/// One piece, what it is a difference to, and whether it came as a video.
type Part = (usize, Vec<String>, bool);

/// One content on its way here.
struct Work {
    keep: Arc<Keep>,
    name: String,
    list: List,
    queue: Mutex<VecDeque<usize>>,
    begun: Mutex<HashMap<Part, Begun>>,
    have: Mutex<Vec<bool>>,
    missing: AtomicUsize,
    /// Bytes of it that are here, those of pieces that are not whole
    /// included.
    came: AtomicU64,
    said: Mutex<Option<Instant>>,
    told: Arc<dyn Fn(u64, u64) + Send + Sync>,
    over: Arc<dyn Fn() -> bool + Send + Sync>,
}

/// Why a piece did not come.
enum Lost {
    /// The way ended, or the other side was silent: once more.
    Way,
    /// It does not have it any more, or says something else than it is.
    Phone,
    /// It cannot film it beside those contents.
    Beside,
}

impl From<io::Error> for Lost {
    fn from(_: io::Error) -> Self {
        Self::Way
    }
}

impl Work {
    fn begin(
        keep: Arc<Keep>,
        name: String,
        list: List,
        told: Arc<dyn Fn(u64, u64) + Send + Sync>,
        over: Arc<dyn Fn() -> bool + Send + Sync>,
    ) -> io::Result<Self> {
        let part = keep.path("part", &name);
        let count = list.pieces.len();
        // What an earlier try left here is looked at again: the phone may
        // have gone off in the middle of a piece.
        let noted = std::fs::read(keep.path("part", &format!("{name}.have"))).unwrap_or_default();
        let mut have = vec![false; count];
        for (i, held) in have.iter_mut().enumerate() {
            *held = noted.get(i) == Some(&1)
                && read_at(&part, list.place(i)).is_ok_and(|p| digest(&p) == list.pieces[i]);
        }
        let file = std::fs::File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(&part)?;
        file.set_len(list.len)?;
        let work = Self {
            queue: Mutex::default(),
            begun: Mutex::default(),
            missing: AtomicUsize::new(have.iter().filter(|h| !**h).count()),
            came: AtomicU64::new(
                (0..count)
                    .filter(|i| have[*i])
                    .map(|i| list.place(i).1 as u64)
                    .sum(),
            ),
            have: Mutex::new(have),
            said: Mutex::new(None),
            keep,
            name,
            list,
            told,
            over,
        };
        work.borrow()?;
        let have = lock(&work.have).clone();
        *lock(&work.queue) = (0..count).filter(|i| !have[*i]).collect();
        work.tell(true);
        Ok(work)
    }

    /// Take the pieces that another content on this phone holds: a longer
    /// version of a film begins as the one before it did.
    fn borrow(&self) -> io::Result<()> {
        let have = lock(&self.have).clone();
        let mut wanted: BTreeMap<[u8; 32], Vec<usize>> = BTreeMap::new();
        for (i, piece) in self.list.pieces.iter().enumerate() {
            if !have[i] {
                wanted.entry(*piece).or_default().push(i);
            }
        }
        for entry in std::fs::read_dir(self.keep.dir.join("list"))?.flatten() {
            if wanted.is_empty() {
                break;
            }
            let Ok(other) = entry.file_name().into_string() else {
                continue;
            };
            let Some(list) = self.keep.list(&other).filter(|_| self.keep.has(&other)) else {
                continue;
            };
            for (k, piece) in list.pieces.iter().enumerate() {
                let Some(places) = wanted.remove(piece) else {
                    continue;
                };
                let held = read_at(&self.keep.path("content", &other), list.place(k));
                let Some(held) = held.ok().filter(|p| digest(p) == *piece) else {
                    continue;
                };
                for i in places {
                    self.came.fetch_add(held.len() as u64, Ordering::Relaxed);
                    self.put(i, &held)?;
                }
            }
        }
        Ok(())
    }

    fn left(&self) -> usize {
        self.missing.load(Ordering::SeqCst)
    }

    fn done(&self) -> bool {
        self.left() == 0
    }

    fn tell(&self, now: bool) {
        {
            let mut said = lock(&self.said);
            if !now && said.is_some_and(|at| at.elapsed() < Duration::from_millis(250)) {
                return;
            }
            *said = Some(Instant::now());
        }
        let came = self.came.load(Ordering::Relaxed).min(self.list.len);
        (self.told)(came, self.list.len);
    }

    /// Bytes that counted as here are not.
    fn lose(&self, bytes: u64) {
        let mut came = self.came.load(Ordering::Relaxed);
        while let Err(now) = self.came.compare_exchange_weak(
            came,
            came.saturating_sub(bytes),
            Ordering::Relaxed,
            Ordering::Relaxed,
        ) {
            came = now;
        }
    }

    /// A piece is here.
    fn put(&self, index: usize, piece: &[u8]) -> io::Result<()> {
        let mut file = std::fs::File::options()
            .write(true)
            .open(self.keep.path("part", &self.name))?;
        file.seek(SeekFrom::Start(self.list.place(index).0))?;
        file.write_all(piece)?;
        let mut have = lock(&self.have);
        if !std::mem::replace(&mut have[index], true) {
            self.missing.fetch_sub(1, Ordering::SeqCst);
        }
        let noted: Vec<u8> = have.iter().map(|h| u8::from(*h)).collect();
        std::fs::write(
            self.keep.path("part", &format!("{}.have", self.name)),
            noted,
        )
    }

    fn finish(&self) -> io::Result<()> {
        let keep = &self.keep;
        std::fs::write(keep.path("list", &self.name), self.list.write())?;
        std::fs::rename(
            keep.path("part", &self.name),
            keep.path("content", &self.name),
        )?;
        keep.drop_part(&self.name);
        self.tell(true);
        Ok(())
    }

    /// Take one piece after another from `source`, on one stream as long as it
    /// holds.
    async fn lane(self: Arc<Self>, source: Source, mut near: Vec<String>) {
        let mut stream = None;
        let mut fails = 0;
        while !self.done() && !(self.over)() {
            let Some(index) = lock(&self.queue).pop_front() else {
                // Another lane may give one back.
                tokio::time::sleep(Duration::from_millis(120)).await;
                continue;
            };
            let before = self.came.load(Ordering::Relaxed);
            let took = self.piece(source, index, &near, &mut stream).await;
            let Err(lost) = took else {
                fails = 0;
                continue;
            };
            stream = None;
            lock(&self.queue).push_front(index);
            match lost {
                Lost::Phone => return,
                Lost::Beside => near.clear(),
                Lost::Way => {
                    // A way that carried something is no way that fails.
                    let moved = self.came.load(Ordering::Relaxed) > before;
                    fails = if moved { 1 } else { fails + 1 };
                    if fails > TRIES {
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(200 << fails)).await;
                }
            }
        }
    }

    async fn piece(
        self: &Arc<Self>,
        source: Source,
        index: usize,
        near: &[String],
        stream: &mut Option<Way>,
    ) -> Result<(), Lost> {
        let way = match stream {
            Some(way) => way,
            None => {
                let opened = timeout(ASKED, (self.keep.opens)(source.member)).await;
                let opened = opened.map_err(|_| Lost::Way)?;
                stream.insert(opened.map_err(|_| Lost::Way)?)
            }
        };
        let beside: Vec<[u8; 32]> = near.iter().filter_map(|one| parse32(one)).collect();
        let name = parse32(&self.name).ok_or(Lost::Phone)?;
        let long = self.list.place(index).1;
        let key = (index, near.to_vec(), source.relayed);
        let begun = lock(&self.begun).remove(&key);
        let from = begun.as_ref().map_or(0, |b| b.body.len() as u64);
        let at = u32::try_from(index).map_err(|_| Lost::Phone)?;
        ask(way, GIVE, &name, at, from, source.relayed, &beside).await?;
        let mut byte = [0u8; 1];
        heard(way.read_exact(&mut byte)).await?;
        match byte[0] {
            HERE => {}
            ALONE => return Err(Lost::Beside),
            _ => return Err(Lost::Phone),
        }
        let mut head = [0u8; 37];
        heard(way.read_exact(&mut head)).await?;
        let size = u32::from_be_bytes([head[1], head[2], head[3], head[4]]) as usize;
        let of: [u8; 32] = head[5..].try_into().map_err(|_| Lost::Phone)?;
        if size > long + MORE {
            return Err(Lost::Phone);
        }
        if begun.as_ref().is_some_and(|b| b.digest != of) {
            // It was filmed another way since: what came goes, and it begins
            // anew.
            self.lose(long as u64 * from / size.max(1) as u64);
            return Err(Lost::Way);
        }
        let mut body = begun.map(|b| b.body).unwrap_or_default();
        let mut part = vec![0u8; 64 * 1024];
        while body.len() < size {
            let want = part.len().min(size - body.len());
            match heard(way.read(&mut part[..want])).await {
                Ok(n) if n > 0 => {
                    body.extend(&part[..n]);
                    // As much of the content as this is of its video.
                    let share = long as u64 * n as u64 / size.max(1) as u64;
                    self.came.fetch_add(share, Ordering::Relaxed);
                    self.tell(false);
                }
                _ => {
                    lock(&self.begun).insert(key, Begun { digest: of, body });
                    return Err(Lost::Way);
                }
            }
            if (self.over)() {
                return Err(Lost::Way);
            }
        }
        let (work, near, how) = (self.clone(), near.to_vec(), head[0]);
        let came = blocking(move || {
            let whole = hash_fields_bytes(&[TAG_PIECE, &body]) == of;
            if !whole {
                return Ok(false);
            }
            let piece = if how == SCENES {
                body
            } else {
                let known = work.keep.contents(&near)?;
                let known: Vec<&[u8]> = known.iter().map(Vec::as_slice).collect();
                crate::film::play_beside(&body, &known, long).unwrap_or_default()
            };
            if digest(&piece) != work.list.pieces[index] {
                return Ok(false);
            }
            work.put(index, &piece)?;
            Ok(true)
        })
        .await?;
        if came {
            self.tell(false);
            return Ok(());
        }
        // What had come before may have been of another video.
        self.lose(long as u64);
        if from > 0 {
            Err(Lost::Way)
        } else {
            Err(Lost::Phone)
        }
    }
}

async fn heard<T>(read: impl std::future::Future<Output = io::Result<T>>) -> io::Result<T> {
    timeout(SILENT, read).await?
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use tokio_util::compat::TokioAsyncReadCompatExt;

    const KEY: [u8; 32] = [7; 32];

    fn noise(length: usize, seed: u64) -> Vec<u8> {
        let mut n = seed;
        let mut next = || {
            n ^= n << 13;
            n ^= n >> 7;
            n ^= n << 17;
            n as u8
        };
        (0..length).map(|_| next()).collect()
    }

    type Phones = Arc<Mutex<HashMap<[u8; 32], Arc<Keep>>>>;

    /// A garden without a node between its phones: a way opened to one of
    /// them comes out at what it keeps. Every way is cut after `cut` bytes.
    pub(crate) struct Garden {
        phones: Phones,
        ways: Arc<AtomicUsize>,
        passed: Arc<AtomicU64>,
        cut: Arc<AtomicU64>,
        dir: tempfile::TempDir,
    }

    impl Garden {
        pub(crate) fn new() -> Self {
            Self {
                phones: Phones::default(),
                ways: Arc::default(),
                passed: Arc::default(),
                cut: Arc::new(AtomicU64::new(u64::MAX)),
                dir: tempfile::tempdir().unwrap_or_else(|e| panic!("{e}")),
            }
        }

        /// Every way ends after so many bytes from the phone that was asked,
        /// or to it.
        pub(crate) fn cut_after(&self, bytes: u64) {
            self.cut.store(bytes, Ordering::SeqCst);
        }

        pub(crate) fn phone(&self, n: u8) -> Arc<Keep> {
            let (phones, ways) = (self.phones.clone(), self.ways.clone());
            let (passed, cut) = (self.passed.clone(), self.cut.clone());
            let opens: Opens = Box::new(move |member| {
                let (phones, passed) = (phones.clone(), passed.clone());
                ways.fetch_add(1, Ordering::SeqCst);
                let most = cut.load(Ordering::SeqCst);
                Box::pin(async move {
                    let phone = lock(&phones).get(&member).cloned().ok_or("away")?;
                    let (near, here) = tokio::io::duplex(256 * 1024);
                    let (there, far) = tokio::io::duplex(256 * 1024);
                    tokio::spawn(async move { phone.answer(far.compat(), Some([n; 32])).await });
                    tokio::spawn(async move {
                        use tokio::io::{AsyncReadExt, AsyncWriteExt};
                        let (mut asks, mut to) = tokio::io::split(here);
                        let (mut from, mut on) = tokio::io::split(there);
                        let up = tokio::spawn(async move {
                            let (mut gone, mut some) = (0u64, vec![0; 16 * 1024]);
                            while let Ok(n) = asks.read(&mut some).await {
                                gone += n as u64;
                                if n == 0 || gone > most || on.write_all(&some[..n]).await.is_err()
                                {
                                    break;
                                }
                            }
                            let _ = on.shutdown().await;
                        });
                        let (mut gone, mut some) = (0u64, vec![0; 16 * 1024]);
                        while let Ok(n) = from.read(&mut some).await {
                            gone += n as u64;
                            passed.fetch_add(n as u64, Ordering::SeqCst);
                            if n == 0 || gone > most || to.write_all(&some[..n]).await.is_err() {
                                break;
                            }
                        }
                        up.abort();
                    });
                    Ok(Box::new(near.compat()) as Way)
                })
            });
            let dir = self.dir.path().join(n.to_string());
            let keep = Keep::over(opens, 1, &dir, &KEY).unwrap_or_else(|e| panic!("{e}"));
            lock(&self.phones).insert([n; 32], keep.clone());
            keep
        }

        fn shares(&self, phone: &Keep, content: &[u8]) -> String {
            let file = self.dir.path().join("upload");
            assert!(std::fs::write(&file, content).is_ok());
            let name = phone.take(&file).unwrap_or_else(|e| panic!("{e}"));
            assert!(std::fs::remove_file(file).is_ok());
            name
        }
    }

    fn from(n: u8, relayed: bool) -> Source {
        Source {
            member: [n; 32],
            relayed,
        }
    }

    fn fetch(phone: &Arc<Keep>, name: &str, from: &[Source]) -> Result<Vec<u8>, Unread> {
        let path = phone.fetch(name, from, Arc::new(|_, _| {}), Arc::new(|| false))?;
        std::fs::read(path).map_err(|_| Unread::Closed)
    }

    #[test]
    fn garden_a_file_of_any_size_comes_from_whoever_has_it() {
        let garden = Garden::new();
        let (one, two, three) = (garden.phone(1), garden.phone(2), garden.phone(3));
        for content in [
            Vec::new(),
            b"hello".to_vec(),
            noise(3 * PIECE as usize + 77, 5),
        ] {
            let name = garden.shares(&one, &content);
            assert!(one.has(&name) && one.is_own(&name));
            assert_eq!(fetch(&three, &name, &[from(2, false)]), Err(Unread::Away));
            assert_eq!(fetch(&two, &name, &[from(1, false)]).as_ref(), Ok(&content));
            assert!(!two.is_own(&name));
            // Whoever opened it hands it on.
            assert_eq!(fetch(&three, &name, &[from(2, true)]), Ok(content));
        }
    }

    #[test]
    fn garden_what_is_shared_again_is_kept_and_sent_once() {
        let garden = Garden::new();
        let (one, two) = (garden.phone(1), garden.phone(2));
        let content = noise(300_000, 9);
        let name = garden.shares(&one, &content);
        assert_eq!(garden.shares(&one, &content), name);
        assert_eq!(fetch(&two, &name, &[from(1, false)]).as_ref(), Ok(&content));
        // The other one shares the same: it has the same name, and nothing
        // of it is on its way anywhere.
        let passed = garden.passed.load(Ordering::SeqCst);
        assert_eq!(garden.shares(&two, &content), name);
        assert!(fetch(&one, &name, &[from(2, false)]).is_ok());
        assert_eq!(garden.passed.load(Ordering::SeqCst), passed);
        let count = |n: u8| std::fs::read_dir(garden.dir.path().join(format!("{n}/content")));
        assert_eq!(count(1).map(Iterator::count).ok(), Some(1));
        assert_eq!(count(2).map(Iterator::count).ok(), Some(1));
    }

    #[test]
    fn garden_a_later_version_sends_its_difference_alone() {
        let garden = Garden::new();
        let (one, two) = (garden.phone(1), garden.phone(2));
        let before = noise(600_000, 11);
        let mut after = before.clone();
        after.splice(300_000..300_004, *b"a line that was not there");
        let (old, new) = (garden.shares(&one, &before), garden.shares(&one, &after));
        for phone in [&one, &two] {
            phone.say_open([old.clone(), new.clone()].into());
        }
        assert!(fetch(&two, &old, &[from(1, false)]).is_ok());
        let passed = garden.passed.load(Ordering::SeqCst);
        assert_eq!(fetch(&two, &new, &[from(1, false)]), Ok(after));
        let more = garden.passed.load(Ordering::SeqCst) - passed;
        assert!(more < 4_000, "{more}");
    }

    #[test]
    fn garden_a_longer_version_begins_with_the_pieces_that_are_here() {
        let garden = Garden::new();
        let (one, two) = (garden.phone(1), garden.phone(2));
        let long = noise(3 * PIECE as usize, 13);
        let old = garden.shares(&one, &long[..2 * PIECE as usize]);
        let new = garden.shares(&one, &long);
        assert!(fetch(&two, &old, &[from(1, false)]).is_ok());
        let passed = garden.passed.load(Ordering::SeqCst);
        assert_eq!(fetch(&two, &new, &[from(1, false)]), Ok(long));
        let more = garden.passed.load(Ordering::SeqCst) - passed;
        assert!(more < PIECE + 100_000, "{more}");
    }

    #[test]
    fn garden_a_way_that_is_cut_goes_on_where_it_was() {
        let garden = Garden::new();
        let (one, two) = (garden.phone(1), garden.phone(2));
        let content = noise(2 * PIECE as usize, 17);
        let name = garden.shares(&one, &content);
        // Less than a piece at a time, as a relay lends itself.
        garden.cut.store(700_000, Ordering::SeqCst);
        assert_eq!(fetch(&two, &name, &[from(1, true)]).as_ref(), Ok(&content));
        let passed = garden.passed.load(Ordering::SeqCst);
        assert!(passed < 3 * PIECE, "{passed}");
        assert!(garden.ways.load(Ordering::SeqCst) > 10);
    }

    #[test]
    fn garden_what_came_before_a_stop_is_not_fetched_again() {
        let garden = Garden::new();
        let (one, two) = (garden.phone(1), garden.phone(2));
        let content = noise(3 * PIECE as usize, 19);
        let name = garden.shares(&one, &content);
        let half = Arc::new(AtomicBool::new(false));
        let (seen, over) = (half.clone(), half.clone());
        let stopped = two.fetch(
            &name,
            &[from(1, false)],
            Arc::new(move |came, _| {
                if came > PIECE * 3 / 2 {
                    seen.store(true, Ordering::SeqCst);
                }
            }),
            Arc::new(move || over.load(Ordering::SeqCst)),
        );
        assert!(stopped.is_err() || half.load(Ordering::SeqCst));
        assert_eq!(fetch(&two, &name, &[from(1, false)]), Ok(content));
    }

    #[test]
    fn garden_a_phone_that_lies_is_not_believed() {
        let garden = Garden::new();
        let (one, two, three) = (garden.phone(1), garden.phone(2), garden.phone(3));
        let content = noise(50_000, 23);
        let name = garden.shares(&one, &content);
        assert!(fetch(&two, &name, &[from(1, false)]).is_ok());
        // The second one's copy is changed: the list still says what it was.
        assert!(std::fs::write(two.path("content", &name), noise(50_000, 24)).is_ok());
        assert!(fetch(&three, &name, &[from(2, false)]).is_err());
        assert_eq!(
            fetch(&three, &name, &[from(2, false), from(1, false)]),
            Ok(content)
        );
    }

    /// Of what was sent to somebody alone the garden hears nothing, not even
    /// that something is like it.
    #[test]
    fn garden_no_phone_takes_the_room_of_all_the_others() {
        let garden = Garden::new();
        let keep = garden.phone(1);
        let (one, two) = (libp2p::PeerId::random(), libp2p::PeerId::random());
        assert!((0..OF_ONE).all(|_| keep.lets(one)));
        assert!(!keep.lets(one) && keep.lets(two));
        keep.left(&one);
        assert!(keep.lets(one) && !keep.lets(one));
        (0..OF_ONE).for_each(|_| keep.left(&one));
        keep.left(&two);
        assert!(lock(&keep.guest).is_empty());
    }

    #[test]
    fn garden_what_was_sent_to_one_is_named_to_nobody() {
        let garden = Garden::new();
        let one = garden.phone(1);
        let before = noise(60_000, 29);
        let mut after = before.clone();
        after.extend(b"and a line");
        let (old, new) = (garden.shares(&one, &before), garden.shares(&one, &after));
        one.say_open([new.clone()].into());
        assert_eq!(one.listed(&new)[1], 0);
        one.say_open([old, new.clone()].into());
        assert_eq!(one.listed(&new)[1], 1);
    }

    #[test]
    fn garden_the_others_things_make_room_and_ones_own_stay() {
        let garden = Garden::new();
        let (one, two) = (garden.phone(1), garden.phone(2));
        let names: Vec<String> = (0..3)
            .map(|n| garden.shares(&one, &noise(10_000, 31 + n)))
            .collect();
        for name in &names {
            assert!(fetch(&two, name, &[from(1, false)]).is_ok());
            std::thread::sleep(Duration::from_millis(20));
        }
        two.seen(&names[0]);
        assert_eq!(two.tidy(20_000), [names[1].clone()]);
        assert!(two.has(&names[0]) && two.has(&names[2]) && !two.has(&names[1]));
        assert!(one.tidy(0).is_empty());
    }

    #[test]
    fn garden_a_phone_says_what_it_knows() {
        let garden = Garden::new();
        let (one, _two) = (garden.phone(1), garden.phone(2));
        assert!(!one.all_know([&[2; 32]]));
        let (told, heard) = std::sync::mpsc::channel();
        let told: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
            let _ = told.send(());
        });
        one.ask_who(&[[2; 32], [3; 32]], &told);
        assert!(heard.recv_timeout(Duration::from_secs(5)).is_ok());
        assert!(one.all_know([&[2; 32]]) && !one.all_know([&[2; 32], &[3; 32]]));
        // It is known after a start as well.
        let again = Keep::over(over_the_node(1), 1, &one.dir, &KEY);
        assert!(again.is_ok_and(|keep| keep.all_know([&[2; 32]])));
    }
}
