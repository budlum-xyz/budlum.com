//! The phone in the open network: whom it asks, where it leaves word, which
//! relays keep a place for it, and the ways it holds to other phones.

use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::num::NonZeroUsize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::garden::pulse;
use hickory_resolver::config::NameServerConfig;
use libp2p::core::transport::ListenerId;
use libp2p::core::{upgrade, ConnectedPoint, Endpoint};
use libp2p::futures::StreamExt;
use libp2p::kad::{self, store::MemoryStore, QueryId, QueryResult, RecordKey};
use libp2p::multiaddr::Protocol;
use libp2p::swarm::dial_opts::{DialOpts, PeerCondition};
use libp2p::swarm::{
    ConnectionId, DialError, FromSwarm, NetworkBehaviour, NewExternalAddrCandidate, Stream,
    SwarmEvent,
};
use libp2p::{
    dcutr, identify, identity, noise, ping, relay, tcp, tls, upnp, yamux, Multiaddr, PeerId,
    StreamProtocol, Swarm,
};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;
use tracing::{debug, info};

use super::greeting::{self, Hello, Kind};
use super::session::{self, Id, Load, Need, Offer};
use super::{room, streams, Anew, Bell, Command, Far, Meet, Part, Seen, WATCH};
use crate::link::Place;
use crate::rest::until_the_minute;

/// The table the open network's programs keep together.
const TABLE: StreamProtocol = StreamProtocol::new("/ipfs/kad/1.0.0");
/// What a peer that lends itself as a relay speaks.
const RELAY: StreamProtocol = StreamProtocol::new("/libp2p/circuit/relay/0.2.0/hop");
/// How many peers one walk through the table asks at a time: ten. Many of
/// them are gone, and each of those is waited for.
const WALKERS: NonZeroUsize = NonZeroUsize::MIN.saturating_add(9);
/// How many keep a word, and are asked for one: the ten nearest to its place.
/// The table's own twenty cost twice as much, and are for what has to last
/// longer than the three hours a word is good for.
const KEEPERS: NonZeroUsize = NonZeroUsize::MIN.saturating_add(9);
/// How long whoever is dialed may take to answer. In every table a third is
/// gone without a word, and a walk waits for each of those.
const SILENT: Duration = Duration::from_secs(6);
/// How many strangers of one half of the table are kept in mind, of a quarter
/// as many, and so on. The table's own twenty hold hardly any of those around
/// a place, and every walk to it would find the way anew.
const MINDED: NonZeroUsize = NonZeroUsize::MIN.saturating_add(255);
/// How long a walk to the place where word is left goes on when so many have
/// answered. What it still waits for then is mostly gone. With ten answers a
/// slow phone in a table of thousands would be no more than on its way, and
/// leave its word where nobody looks for it.
const HURRY: Duration = Duration::from_secs(4);
const ANSWERS: u32 = 20;
/// How long a connection stays with nothing on it. The next look at a place
/// asks much the same peers as the one before.
const IDLE: Duration = Duration::from_secs(15);
/// How many relays keep a place for this phone. Each of them says every
/// fifteen or thirty seconds that it is there, day and night, and the radio
/// goes on for each.
const RELAYS: usize = 2;
/// The same while something large is on its way: it goes over all of them. Of
/// these only the phones there is a way to are told.
const RELAYS_MOST: usize = 4;
/// What a relay lends itself for when it does not say.
const CIRCUIT_BYTES: u64 = 128 * 1024;
const CIRCUIT_TIME: Duration = Duration::from_secs(120);
/// How much of what a relay lends is used when the next circuit is asked for,
/// when what runs on this one moves there, and when it waits for that.
const ASK_AT: f64 = 0.33;
const MOVE_AT: f64 = 0.8;
const FULL_AT: f64 = 0.85;
/// How much of the time is over when the next one is asked for. Bytes can go
/// in a moment, and time goes no faster than it does.
const LATE: f64 = 0.7;
/// How much of the time is over when a circuit that ends has ended by that. A
/// relay counts from a moment earlier.
const OVER_AT: f64 = 0.95;
/// Two circuits that began within this long carry something large, and then
/// so many more are kept ready: each takes about a second to come.
const LARGE: Duration = Duration::from_secs(4);
const READY: usize = 5;
/// So many circuits to one phone within this long over each relay there is,
/// and then one after the other: the relays are other people's. A picture
/// goes at once, a film takes its time, and nobody waits so long for an answer
/// that they ask again.
const CIRCUITS: usize = 20;
const CIRCUITS_IN: Duration = Duration::from_secs(40);
const PACE: Duration = Duration::from_secs(2);
/// How long nobody is asked for the next circuit after one was refused.
const REFUSED: Duration = Duration::from_secs(5);
/// How long a dial of this phone's own is waited for before another goes out
/// beside it.
const DIALING: Duration = Duration::from_secs(5);
/// How many times the pause doubles before a phone that does not answer is
/// dialed again. It begins with half a second. One that this phone has met
/// waits four minutes at the most while something goes on here, and an hour
/// otherwise, as a name that never answered: most are switched off, and will
/// look for this phone when they come back.
const DOUBLED_MET: u32 = 10;
const DOUBLED: u32 = 14;
/// How many addresses are taken at a time from the word of a phone. Strangers
/// keep it, and could say what they like.
const PLACES: usize = 4;
/// How often the table is asked where a phone is of which it only gave the
/// name. That is a walk of its own, and the next look tells it too.
const FIND_AGAIN: Duration = Duration::from_secs(10 * 60);
/// How soon the place is looked at again while somebody is missing, the first
/// times ([`SOON`]), then four times as long every time, and at most. It takes
/// one look when a phone comes, and one when its own word is left: of two that
/// come at the same time the second finds the word of the first. Where both
/// words were still on their way neither did, and those who have just come are
/// looked for a few times more before it is left to the longer pauses.
const LOOK: Duration = Duration::from_secs(8);
const SOON: u8 = 6;
const LOOK_MOST: Duration = Duration::from_secs(WATCH);
/// Somebody who opens the page wants to know who is there, and it is looked at
/// once: but not twice within a minute. (Tabs stay open for days. That one is
/// open is no reason to look more often.)
const LOOKED: Duration = Duration::from_secs(60);
/// How long into a watch the place of the one before is looked at too, as a
/// part of the watch: some phones have not left word in this one yet, and some
/// clocks are wrong. That is a quarter of an hour where a place has one name
/// for three, and no less than a minute anywhere.
const CHANGE: u64 = 12;
const CHANGES: u64 = 60;
/// How long after the last of this phone's new addresses its word is left.
const MOVED: Duration = Duration::from_secs(3);
/// How long a word waits for somebody to take it, and how long after nobody did
/// it is left again.
const TAKEN: Duration = Duration::from_secs(12);
const LOST: Duration = Duration::from_secs(60);
/// How often a connection is asked whether it still stands. Each time wakes
/// the radio, and the one at the other end: what is said tells it sooner
/// ([`Need::Dead`]).
const PING: Duration = Duration::from_secs(60);
/// How long nobody at all has to be silent before somebody is asked whether
/// the internet is there, and twice as long before it is taken for gone without
/// an answer. The programs out there leave every second ping unanswered when
/// they come this seldom: some end a stream for pings after half a minute, and
/// some only read it again when something else is on the connection. So this is
/// longer than two pings and the wait for one that was lost.
const SILENCE: Duration = Duration::from_secs(180);
/// The same once a phone has stopped answering and the strangers around were
/// asked whether they hear this one: what an answer takes over a bad line.
const IN_DOUBT: Duration = Duration::from_secs(8);
/// How often a connection with nothing on it says that it is there: what a
/// router lets in it forgets after half a minute, and hardly any sooner. And
/// how long it stands with nothing heard on it. The programs of the open
/// network keep their own pace, a word every fifteen seconds.
const STANDS: Duration = Duration::from_secs(25);
const STANDS_AT_MOST: u32 = 60_000;
/// How often a peer is asked who it is once more. Whatever is news of a phone
/// it says by itself.
const WHO_AGAIN: Duration = Duration::from_secs(60 * 60);
/// How often those this phone begins with are asked while nobody is there: as
/// long as it waits for one that is silent. In an outage of six minutes and
/// more a third of it is enough, and in one that takes all night every five
/// minutes, unless somebody looks: a phone that comes into another network
/// begins anew anyway.
const ASK_AGAIN: Duration = SILENT;
const ASK_AT_MOST: Duration = Duration::from_secs(5 * 60);
/// How often this host looks what is to be done while something goes on, and
/// while a circuit is in use or a walk is under way: a circuit can be used up
/// within a second.
const TICK: Duration = Duration::from_secs(1);
const TICK_SOON: Duration = Duration::from_millis(250);
/// The same while nothing goes on but a circuit stands: it ends by its time.
const TICK_CIRCUIT: Duration = Duration::from_secs(5);
/// How many dials of a phone may come to nothing before nothing waits for it
/// any more: it is dialed on, with pauses, and may dial itself.
const IN_VAIN: u32 = 5;
/// How long a phone that could not pass something on is not asked to again,
/// and how many streams this one passes on for its friends at a time.
const NO_PASS: Duration = Duration::from_secs(45);
const PASSES: usize = 16;
/// How many addresses one phone tells another of a third one.
const TOLD: usize = 6;
/// How long a relay that refused is not asked again.
const NOT_AGAIN: Duration = Duration::from_secs(10 * 60);
/// How many strangers that answered are kept in mind to begin with, how many
/// of them for the next time, and how many are dialed at once.
const MET: usize = 240;
const KEPT: usize = 80;
const AT_ONCE: usize = 12;

#[derive(NetworkBehaviour)]
struct Net {
    room: room::Behaviour,
    identify: identify::Behaviour,
    ping: ping::Behaviour,
    kad: kad::Behaviour<MemoryStore>,
    relay: relay::client::Behaviour,
    dcutr: dcutr::Behaviour,
    upnp: upnp::tokio::Behaviour,
    streams: streams::Behaviour,
}

/// The names this phone had before `me`, as long as word of them can stand:
/// it would look for itself there. Its own new one is written beside them.
fn names(path: &Path, me: PeerId) -> BTreeSet<PeerId> {
    let now = unix();
    let mut names: Vec<(String, u64)> = std::fs::read(path)
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default();
    // It had the last one until now, and may have left word every watch.
    if let Some((_, until)) = names.last_mut() {
        *until = now;
    }
    names.retain(|(_, until)| now.saturating_sub(*until) < WATCH + change(WATCH));
    let was = names.iter().filter_map(|(name, _)| name.parse().ok());
    let was = was.filter(|name| *name != me).collect();
    names.push((me.to_string(), now));
    if let (Some(dir), Ok(raw)) = (path.parent(), serde_json::to_vec(&names)) {
        let _ = std::fs::create_dir_all(dir);
        let _ = std::fs::write(path, raw);
    }
    was
}

/// The peer an address ends at.
pub(super) fn named(address: &Multiaddr) -> Option<PeerId> {
    match address.iter().last() {
        Some(Protocol::P2p(peer)) => Some(peer),
        _ => None,
    }
}

pub(super) fn relayed(address: &Multiaddr) -> bool {
    address.iter().any(|p| p == Protocol::P2pCircuit)
}

/// Whether anybody on the internet could dial this address.
fn global(address: &Multiaddr) -> bool {
    match address.iter().next() {
        Some(Protocol::Ip4(ip)) => global_v4(ip),
        Some(Protocol::Ip6(ip)) => global_v6(ip),
        _ => false,
    }
}

fn global_v4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    !(ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || o[0] == 0
        || (o[0] == 100 && (64..128).contains(&o[1])))
}

fn global_v6(ip: Ipv6Addr) -> bool {
    // 2000::/3 is what is routed.
    ip.segments()[0] & 0xe000 == 0x2000
}

/// The name of a network's place in a watch, in the table's own form: a
/// SHA-256 multihash.
fn place(secret: &[u8; 32], watch: u64) -> RecordKey {
    let digest = hash_fields_bytes(&[b"BDLM_GARDEN_MEET_V1", secret, &watch.to_le_bytes()]);
    let mut key = vec![0x12, 0x20];
    key.extend(digest);
    RecordKey::new(&key)
}

fn change(watch: u64) -> u64 {
    (watch / CHANGE).max(CHANGES)
}

/// The watches whose places are looked at: this one, and the one before while
/// some phones have not left word in this one yet.
fn watches(seconds: u64, watch: u64) -> impl Iterator<Item = u64> {
    let now = seconds / watch;
    let before = (seconds % watch < change(watch)).then(|| now.saturating_sub(1));
    std::iter::once(now).chain(before)
}

fn unix() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// One connection to a peer.
struct Way {
    id: ConnectionId,
    relayed: bool,
    /// The bytes and the time its relay lends it.
    lent: (u64, Duration),
    /// This phone dialed it, so it can dial the next one the same way.
    dialed: bool,
    address: Multiaddr,
    since: Instant,
    /// Bytes this phone's sessions have sent and heard on it.
    load: Load,
    /// The last ping on it was not answered.
    mute: bool,
}

/// A phone somebody left word of.
#[derive(Default)]
struct Wanted {
    networks: BTreeSet<u64>,
    /// When its word was last seen.
    seen: Option<Instant>,
    /// It has another name now.
    gone: bool,
    /// Addresses it was reached at before.
    known: Vec<Multiaddr>,
    fails: u32,
    next: Option<Instant>,
    /// Its addresses are being asked for.
    asked: Option<Instant>,
    /// The dial under way, of those this host makes: the tries at both
    /// routers are others.
    dialing: Option<(ConnectionId, Instant)>,
    /// The circuits that are to follow the present one and are not here yet,
    /// and where they were asked for.
    coming: Vec<(ConnectionId, Multiaddr)>,
    /// The next circuit was refused, and is asked for again then.
    refused: Option<Instant>,
    /// Where the last circuit was asked for: the next one is asked for at
    /// another relay.
    asked_at: Option<Multiaddr>,
    /// When the last circuits to it began.
    circuits: VecDeque<Instant>,
}

impl Wanted {
    /// Its word says it is here. Whether that is news.
    fn told(&mut self, here: Vec<Multiaddr>) -> bool {
        let news = here.into_iter().rev().filter(|a| !self.known.contains(a));
        let news: Vec<Multiaddr> = news.take(PLACES).collect();
        if news.is_empty() {
            return false;
        }
        // Where it was reached stands first, and stays.
        self.known.truncate(PLACES);
        self.known.extend(news);
        true
    }

    /// The phone itself says it is here. Whatever else is known is from
    /// before, or from strangers, but for where it was reached last.
    fn says(&mut self, here: Vec<Multiaddr>) {
        if !here.is_empty() {
            self.known.truncate(1);
            let more = here.into_iter().filter(|a| !self.known.contains(a));
            let more: Vec<Multiaddr> = more.take(PLACES - 1).collect();
            self.known.extend(more);
        }
    }

    /// Until when the relays are left alone, if they did enough for now.
    fn rest(&mut self, now: Instant) -> Option<Instant> {
        while let Some(first) = self.circuits.front().copied() {
            if now.duration_since(first) < CIRCUITS_IN {
                break;
            }
            self.circuits.pop_front();
        }
        // Each of the relays is asked for as much as one alone would be.
        let relays = self.known.iter().filter(|a| relayed(a)).count().max(1);
        if self.circuits.len() + self.coming.len() < CIRCUITS * relays {
            return None;
        }
        let pace = PACE / u32::try_from(relays).unwrap_or(1);
        let last = self.circuits.back().map_or(now, |last| *last + pace);
        if self.coming.is_empty() {
            (last > now).then_some(last)
        } else {
            Some(last.max(now + pace))
        }
    }
}

/// Another phone of a network, once it has said who it is.
struct Linked {
    peer: PeerId,
    /// The names it had before, until it says since when it has this one.
    former: Vec<PeerId>,
    door: Option<Door>,
    note: Vec<u8>,
}

/// A loopback port that comes out at another phone's node.
struct Door {
    port: u16,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Door {
    fn drop(&mut self) {
        self.task.abort();
    }
}

struct Network {
    meet: Meet,
    linked: BTreeMap<[u8; 32], Linked>,
    here: BTreeSet<[u8; 32]>,
    missing: bool,
    /// The watch the last word was left in, and when.
    word: Option<(u64, Instant)>,
    /// When it is left again, since nobody kept it.
    again: Option<Instant>,
    look_next: Instant,
    look_every: Duration,
    /// How many looks are still to come soon after each other.
    soon: u8,
    /// Whether anybody has the page open.
    watched: bool,
    /// This phone's word was just left, and it looks for those of the others.
    look_now: bool,
    /// When it was looked at last.
    looked: Option<Instant>,
}

/// A session, as the host keeps it.
struct Kept {
    chain_id: u64,
    peer: PeerId,
    /// This phone opened it, so this phone finds it its streams.
    ours: bool,
    offers: mpsc::Sender<Offer<Stream>>,
    /// The connection it was last given a stream of, and whether it has gone
    /// on there yet.
    on: Option<ConnectionId>,
    there: bool,
    waiting: bool,
    retry: Option<Instant>,
    /// How many streams in a row came to nothing.
    fails: u32,
    /// The phone that passes it on, when one does.
    by: Option<PeerId>,
    /// The circuit that carried it is over, and the next one is asked for
    /// when there is something to say.
    asleep: bool,
}

impl Way {
    /// How much of what its relay lends a circuit has used, of the bytes and
    /// of the time. A direct way uses nothing up.
    fn used(&self) -> (f64, f64) {
        if !self.relayed {
            return (0.0, 0.0);
        }
        let (bytes, time) = self.lent;
        (
            self.load.passed() as f64 / bytes as f64,
            self.since.elapsed().as_secs_f64() / time.as_secs_f64(),
        )
    }

    /// Whether something may begin on it, and no other is wanted yet.
    fn fresh(&self) -> bool {
        let (bytes, time) = self.used();
        bytes < ASK_AT && time < LATE
    }

    /// Whether what runs on it is to go on elsewhere.
    fn spent(&self) -> bool {
        let (bytes, time) = self.used();
        bytes.max(time) > MOVE_AT
    }

    /// Whether its relay ends it about now, and nobody else does.
    fn over(&self) -> bool {
        self.used().1 > OVER_AT
    }
}

/// Whether hardly anything was said on these circuits.
fn unused(ways: &[Way]) -> bool {
    ways.iter().all(|w| w.used().0 < ASK_AT)
}

/// What a stream that is being opened is for.
enum Ticket {
    /// To leave word at a place with one of those that keep it.
    Word(RecordKey),
    Greet {
        chain_id: u64,
        peer: PeerId,
    },
    /// To say where others are.
    Meet {
        chain_id: u64,
        peer: PeerId,
        others: Vec<Multiaddr>,
    },
    /// To have `by` pass a session on.
    Pass {
        session: Id,
        by: PeerId,
        connection: ConnectionId,
        kind: Kind,
    },
    /// To pass on what `from` sends, which waits with its answer.
    Passed {
        chain_id: u64,
        from: PeerId,
        to: PeerId,
        stream: Box<Stream>,
        answer: Box<Hello>,
    },
    Carry {
        session: Id,
        connection: ConnectionId,
        kind: Kind,
    },
}

/// What a greeting tells of the phone that gives it.
struct Said {
    note: Vec<u8>,
    /// Since when it has been where it is now.
    here: Instant,
}

impl Said {
    fn by(hello: Hello) -> Self {
        let now = Instant::now();
        Self {
            here: now
                .checked_sub(Duration::from_millis(hello.here.into()))
                .unwrap_or(now),
            note: hello.note,
        }
    }
}

/// What this host's own tasks tell it.
enum Inner {
    /// Somebody who keeps the table has got a word of this phone.
    Kept(RecordKey),
    Hello {
        peer: PeerId,
        connection: ConnectionId,
        stream: Stream,
        hello: Box<Hello>,
    },
    Greeted {
        chain_id: u64,
        peer: PeerId,
        member: [u8; 32],
        said: Said,
    },
    Knock {
        chain_id: u64,
        member: [u8; 32],
        node: TcpStream,
    },
    Need(Id, Need),
    /// A phone passes a session on, or it cannot.
    Passes {
        session: Id,
        by: PeerId,
        connection: ConnectionId,
        kind: Kind,
        stream: Option<Box<Stream>>,
    },
}

/// The relays that keep a place for this phone, and those that may.
#[derive(Default)]
struct Relays {
    may: VecDeque<(PeerId, Multiaddr)>,
    asked: HashMap<ListenerId, (PeerId, Multiaddr, Instant)>,
    held: HashMap<PeerId, (ListenerId, Multiaddr)>,
    /// Those among all of them that are there for something large.
    more: BTreeSet<PeerId>,
    /// Those that kept one when a relay last said yes: the first to be asked
    /// after this phone was away.
    good: Vec<(PeerId, Multiaddr)>,
    /// Peers that refused or went away, and until when they are not asked.
    not: HashMap<PeerId, Instant>,
    /// What each said it lends itself for.
    lends: HashMap<PeerId, (u64, Duration)>,
}

/// Where the host leaves what the app is to know.
pub(super) struct Told {
    pub(super) seen: Arc<RwLock<Seen>>,
    pub(super) anew: Anew,
    pub(super) bell: Bell,
}

pub(super) struct Host {
    swarm: Swarm<Net>,
    me: PeerId,
    /// What it was called before, in the networks it was in lately.
    was: BTreeSet<PeerId>,
    dir: PathBuf,
    /// The computers the app was delivered with.
    given: Vec<Multiaddr>,
    /// Strangers that answered, the last one last.
    met: VecDeque<Multiaddr>,
    /// How often they were asked since that led anywhere.
    asks: usize,
    orders: mpsc::UnboundedReceiver<Command>,
    app: Told,
    told: mpsc::UnboundedSender<Inner>,
    tells: mpsc::UnboundedReceiver<Inner>,
    networks: BTreeMap<u64, Network>,
    ways: HashMap<PeerId, Vec<Way>>,
    wanted: HashMap<PeerId, Wanted>,
    sessions: HashMap<Id, Kept>,
    tickets: HashMap<u64, Ticket>,
    ticket: u64,
    relays: Relays,
    /// Who could not pass something on to whom, and until when that counts.
    no_pass: HashMap<(PeerId, PeerId), Instant>,
    /// What this phone passes on at the moment.
    passes: Arc<tokio::sync::Semaphore>,
    /// Lookups under way: the network each is for.
    looks: HashMap<QueryId, u64>,
    /// Questions for one phone's addresses.
    finds: HashMap<QueryId, PeerId>,
    /// The ways to the places where word is to be left, and until when each
    /// word that was sent waits for somebody to take it.
    leaves: HashMap<QueryId, RecordKey>,
    sent: HashMap<RecordKey, Instant>,
    /// When this phone's own addresses last changed.
    moved: Option<Instant>,
    /// The phones there is a way to have not been told of the change yet.
    news: bool,
    /// When anybody was last heard.
    heard: Instant,
    /// The question whose answer says whether the internet is there, and
    /// since when it is waited for.
    doubt: Option<(QueryId, Instant)>,
    /// Nobody is there: this phone is out of the open network.
    cut: bool,
    began: Instant,
    asked_first: Instant,
    saved: Instant,
}

impl Host {
    /// Build the host. Runs inside the runtime it will live in.
    pub(super) fn new(
        dir: PathBuf,
        first: &[String],
        dns: Vec<IpAddr>,
        orders: mpsc::UnboundedReceiver<Command>,
        app: Told,
    ) -> Result<Self, String> {
        // A new name every time: nobody follows a phone by it from one
        // network into the next.
        let key = identity::Keypair::generate_ed25519();
        let me = key.public().to_peer_id();
        let swarm = swarm(key, dns)?;
        let known = |addresses: &[String]| -> Vec<Multiaddr> {
            let read = addresses.iter().filter_map(|a| a.parse().ok());
            read.filter(|a| named(a).is_some()).collect()
        };
        let kept: Vec<String> = std::fs::read(dir.join("around.json"))
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_default();
        let was = names(&dir.join("names.json"), me);
        let (told, tells) = mpsc::unbounded_channel();
        let now = Instant::now();
        Ok(Self {
            swarm,
            me,
            was,
            dir,
            given: known(first),
            met: known(&kept).into(),
            asks: 0,
            orders,
            app,
            told,
            tells,
            networks: BTreeMap::new(),
            ways: HashMap::new(),
            wanted: HashMap::new(),
            sessions: HashMap::new(),
            tickets: HashMap::new(),
            ticket: 0,
            relays: Relays::default(),
            no_pass: HashMap::new(),
            passes: Arc::new(tokio::sync::Semaphore::new(PASSES)),
            looks: HashMap::new(),
            finds: HashMap::new(),
            leaves: HashMap::new(),
            sent: HashMap::new(),
            moved: None,
            news: false,
            heard: now,
            doubt: None,
            cut: false,
            began: now,
            asked_first: now,
            saved: now,
        })
    }

    pub(super) async fn run(mut self) {
        for address in [
            "/ip4/0.0.0.0/udp/0/quic-v1",
            "/ip4/0.0.0.0/tcp/0",
            "/ip6/::/udp/0/quic-v1",
            "/ip6/::/tcp/0",
        ] {
            if let Some(Err(e)) = address.parse().ok().map(|a| self.swarm.listen_on(a)) {
                debug!("Not listening on {address}: {e}");
            }
        }
        self.ask_first();
        let mut ticked = Instant::now();
        let mut hurried = ticked;
        let mut minute = ticked + until_the_minute();
        loop {
            let tick = self.next_tick(ticked, minute);
            let hurry = self.hurries().map(|pause| hurried + pause);
            let due = hurry.map_or(tick, |hurry| hurry.min(tick));
            tokio::select! {
                event = self.swarm.select_next_some() => self.on_swarm(event),
                order = self.orders.recv() => match order {
                    Some(Command::Stop { farewell }) => {
                        if farewell {
                            self.farewell().await;
                        }
                        break;
                    }
                    None => break,
                    Some(order) => self.on_order(order),
                },
                Some(inner) = self.tells.recv() => self.on_inner(inner),
                () = tokio::time::sleep_until(due.into()) => {
                    hurried = Instant::now();
                    self.renew_circuits();
                    self.hurry();
                    self.tell_phones();
                    if tick <= hurried {
                        ticked = hurried;
                        minute = ticked + until_the_minute();
                        self.on_tick();
                    }
                }
            }
        }
        self.save();
    }

    /// How soon the circuits and the walks are to be looked after again, while
    /// there are any.
    fn hurries(&mut self) -> Option<Duration> {
        if self.news
            || self
                .swarm
                .behaviour_mut()
                .kad
                .iter_queries()
                .next()
                .is_some()
        {
            return Some(TICK_SOON);
        }
        let goes_on = pulse::goes_on();
        let circuits = self.sessions.values().filter_map(|k| {
            let ways = self.ways.get(&k.peer).filter(|_| k.by.is_none())?;
            ways.iter().all(|w| w.relayed).then_some(ways)
        });
        // The last one that nothing is said on ends by itself: see `sleeps`.
        let mut open = circuits.filter(|ways| goes_on || ways.len() > 1 || !unused(ways));
        open.next()
            .map(|_| if goes_on { TICK_SOON } else { TICK_CIRCUIT })
    }

    /// When there is something for the next tick to do, after the one at
    /// `ticked`: see [`Self::rests_until`].
    fn next_tick(&self, ticked: Instant, minute: Instant) -> Instant {
        let relays = &self.relays;
        let some = !relays.asked.is_empty()
            || (relays.held.len() < self.enough() && !relays.may.is_empty() && !self.cut)
            || self.doubt.is_some()
            || self.sessions.values().any(|k| k.ours && k.waiting);
        let rests = !pulse::goes_on() && !some;
        let next = rests.then(|| self.rests_until(ticked, minute));
        next.unwrap_or(ticked).max(ticked + TICK)
    }

    /// While nothing goes on, everything that has no time of its own comes once
    /// a minute with the rest of what this phone does: at `minute`, the first
    /// one after the last tick.
    fn rests_until(&self, ticked: Instant, minute: Instant) -> Instant {
        let now = Instant::now();
        let asks = (self.ways.is_empty() || self.wants_relays())
            .then(|| self.asked_first + self.ask_pause(now));
        // The word that waits for the last of this phone's addresses.
        let moved = self.moved.map(|at| at + MOVED).filter(|at| *at > ticked);
        let networks = self.networks.values().flat_map(|network| {
            let misses = network.missing && network.linked.len() < network.meet.most;
            let misses = misses && network.meet.part != Part::Host;
            let looks = (network.look_now || misses).then_some(network.look_next);
            looks.into_iter().chain(network.again)
        });
        let dials = self.wanted.iter().filter_map(|(peer, w)| {
            let wants = || w.networks.iter().any(|n| self.wants(*n, peer));
            let next = w.next.filter(|_| !self.ways.contains_key(peer))?;
            wants().then_some(next)
        });
        let sent = self.sent.values().copied();
        let all = asks.into_iter().chain(moved).chain(networks).chain(dials);
        let all = all.chain(sent);
        // A phone that slept has slept through a part of the minute.
        let minute = minute.min(now + until_the_minute());
        all.fold(minute, Instant::min)
    }

    /// How long those this phone begins with are left alone.
    fn ask_pause(&self, now: Instant) -> Duration {
        if self.ways.is_empty() {
            let most = if pulse::attended() {
                ASK_AGAIN * 3
            } else {
                ASK_AT_MOST
            };
            return (now.duration_since(self.heard) / 20).clamp(ASK_AGAIN, most);
        }
        // One relay is enough to be reached, and the second can wait.
        let most = if self.relays.held.is_empty() { 6 } else { 9 };
        ASK_AGAIN * (1 << self.asks.min(most))
    }

    /// The sessions tell the other phones that they are over. Give them the
    /// moment that takes, and not much more to a phone that is off itself.
    async fn farewell(&mut self) {
        let began = Instant::now();
        let mut tick = tokio::time::interval(session::LAST / 4);
        while began.elapsed() < session::LAST * 2
            || (!self.sessions.is_empty() && began.elapsed() < session::LAST * 8)
        {
            tokio::select! {
                event = self.swarm.select_next_some() => self.on_swarm(event),
                Some(inner) = self.tells.recv() => self.on_inner(inner),
                _ = tick.tick() => {}
            }
        }
    }

    /// Some of the strangers that answered before, others every time: who was
    /// there yesterday can be gone, or be where the way out of this network
    /// does not lead. When that comes to nothing, those the app was delivered
    /// with are asked too.
    fn whom_to_ask(&mut self) -> Vec<Multiaddr> {
        let before = self.asks;
        self.asks += 1;
        let met = self.met.iter().rev().cycle();
        let met = met.skip(before * AT_ONCE % self.met.len().max(1));
        let mut ask: Vec<Multiaddr> = met.take(AT_ONCE.min(self.met.len())).cloned().collect();
        if before > 0 || ask.len() < AT_ONCE {
            ask.extend(self.given.iter().cloned());
        }
        ask
    }

    /// Begin, or begin again.
    fn ask_first(&mut self) {
        self.asked_first = Instant::now();
        if self.asks == 0 {
            // The table fills from there.
            for address in self.met.iter().chain(&self.given) {
                if let Some(peer) = named(address) {
                    let kad = &mut self.swarm.behaviour_mut().kad;
                    kad.add_address(&peer, address.clone());
                }
            }
        }
        for address in self.whom_to_ask() {
            if let Err(e) = self.swarm.dial(address.clone()) {
                debug!("{address} is not dialed: {e}");
            }
        }
    }

    /// A stranger answered there.
    fn meet(&mut self, peer: PeerId, address: &Multiaddr) {
        if !self.dialable(address) || self.wanted.contains_key(&peer) {
            return;
        }
        if let Ok(address) = address.clone().with_p2p(peer) {
            self.met.retain(|a| named(a) != Some(peer));
            self.met.push_back(address);
            if self.met.len() > MET {
                self.met.pop_front();
            }
        }
    }

    fn save(&mut self) {
        self.saved = Instant::now();
        let before = self.met.len().saturating_sub(KEPT);
        let around: Vec<String> = self
            .met
            .iter()
            .skip(before)
            .map(Multiaddr::to_string)
            .collect();
        if around.is_empty() {
            return;
        }
        let _ = std::fs::create_dir_all(&self.dir);
        if let Ok(raw) = serde_json::to_vec(&around) {
            let _ = std::fs::write(self.dir.join("around.json"), raw);
        }
    }

    // What the app says.

    fn on_order(&mut self, order: Command) {
        match order {
            Command::Meet(meet) => {
                let now = Instant::now();
                let (chain_id, known) = (meet.chain_id, meet.known.clone());
                match self.networks.get_mut(&chain_id) {
                    Some(network) => network.meet = *meet,
                    None => {
                        self.networks.insert(
                            chain_id,
                            Network {
                                meet: *meet,
                                linked: BTreeMap::new(),
                                here: BTreeSet::new(),
                                missing: true,
                                word: None,
                                again: None,
                                look_next: now,
                                look_every: LOOK,
                                soon: SOON,
                                watched: false,
                                look_now: false,
                                looked: None,
                            },
                        );
                    }
                }
                for address in known {
                    self.invited(chain_id, &address);
                }
                self.on_tick();
            }
            Command::Leave(chain_id) => {
                let mut left = Vec::new();
                if let Some(network) = self.networks.remove(&chain_id) {
                    if let Some((watch, _)) = network.word {
                        self.sent.remove(&place(&network.meet.secret, watch));
                    }
                    left.extend(network.linked.values().map(|l| l.peer));
                }
                // Whoever is met nowhere else is not held on to.
                left.retain(|peer| !self.is_phone(peer));
                for peer in left {
                    self.hold(peer, false);
                }
                self.sessions.retain(|_, kept| kept.chain_id != chain_id);
                for wanted in self.wanted.values_mut() {
                    wanted.networks.remove(&chain_id);
                }
                self.wanted.retain(|_, w| !w.networks.is_empty());
                self.tell();
            }
            Command::Note(chain_id, note) => {
                let Some(network) = self
                    .networks
                    .get_mut(&chain_id)
                    .filter(|n| n.meet.note != note)
                else {
                    return;
                };
                network.meet.note = note;
                let peers: Vec<PeerId> = network.linked.values().map(|l| l.peer).collect();
                for peer in peers {
                    if let Some(connection) = self.best(&peer).map(|w| w.id) {
                        self.open(peer, connection, Ticket::Greet { chain_id, peer });
                    }
                }
            }
            Command::Here {
                chain_id,
                members,
                missing,
                watched,
            } => {
                if let Some(network) = self.networks.get_mut(&chain_id) {
                    let now = Instant::now();
                    if missing && !network.missing {
                        // Somebody left, or somebody has just come and is a
                        // member before there is a way to them.
                        network.look_every = LOOK;
                        network.soon = SOON;
                        network.look_next = now + LOOK / 4;
                    } else if watched && !network.watched {
                        let soon = network.looked.map_or(now, |at| at + LOOKED);
                        network.look_every = LOOK;
                        network.look_next = network.look_next.min(soon.max(now));
                    }
                    let opened = watched && !network.watched;
                    network.here = members;
                    network.missing = missing;
                    network.watched = watched;
                    if opened {
                        self.try_again();
                    }
                }
            }
            Command::Stop { .. } => {}
        }
    }

    // What has to be done from time to time.

    fn on_tick(&mut self) {
        let now = Instant::now();
        if self.ways.is_empty() {
            self.doubt = None;
        } else {
            let silent = now.duration_since(self.heard);
            if self.is_gone(now) || silent > SILENCE * 2 {
                self.let_go();
            } else if silent > SILENCE {
                self.doubt();
            }
        }
        let asks = self.ways.is_empty() || self.wants_relays();
        if asks && now.duration_since(self.asked_first) >= self.ask_pause(now) {
            self.ask_first();
        }
        if now.duration_since(self.saved) > Duration::from_secs(300) {
            self.save();
        }
        self.keep_relays(now);
        self.words_lost(now);
        self.leave_word(now);
        self.look(now);
        self.reach_out(now);
        let again: Vec<Id> = self
            .sessions
            .iter()
            .filter(|(_, k)| k.ours && k.waiting && k.retry.is_none_or(|at| at <= now))
            .map(|(id, _)| *id)
            .collect();
        // What runs over a relay goes to a friend that has come meanwhile.
        let better = self.sessions.iter().filter(|(_, k)| {
            let settled = k.ours && k.there && !k.waiting && k.by.is_none();
            settled && k.retry.is_none() && self.passer(&k.peer).is_some()
        });
        let better: Vec<Id> = better.map(|(id, _)| *id).collect();
        for id in again.into_iter().chain(better) {
            self.carry(id);
        }
        self.tell();
    }

    /// Nobody answers any more, or has been heard for so long that the internet
    /// is gone, whatever the phone's network says. Connections can stand for a
    /// quarter of an hour more, and nothing is dialed beside them: let them go,
    /// and begin with whoever answers first.
    fn let_go(&mut self) {
        info!("Nobody is heard any more");
        let mut places: Vec<ListenerId> = self.relays.asked.drain().map(|(id, _)| id).collect();
        places.extend(self.relays.held.drain().map(|(_, (id, _))| id));
        // The first that let this phone in again are where it is found.
        self.relays.more.clear();
        for id in places {
            self.swarm.remove_listener(id);
        }
        for peer in std::mem::take(&mut self.ways).into_keys() {
            // Closing them can take as long as they would have stood.
            let _ = self.swarm.disconnect_peer_id(peer);
            self.no_way(peer);
        }
    }

    /// A phone does not answer. That is it, or the internet is gone, and then
    /// every other connection stands for a minute more and is in the way of
    /// new ones: ask those who would know.
    fn doubt(&mut self) {
        if self.doubt.is_none() && self.heard.elapsed() > IN_DOUBT {
            let me = self.me;
            let question = self.swarm.behaviour_mut().kad.get_closest_peers(me);
            self.doubt = Some((question, Instant::now()));
        }
    }

    /// Whether nobody at all has answered in time. The first answer is enough,
    /// and nobody further is asked.
    fn is_gone(&mut self, now: Instant) -> bool {
        let Some((question, since)) = self.doubt else {
            return false;
        };
        let kad = &mut self.swarm.behaviour_mut().kad;
        let mut asked = kad.query_mut(&question);
        let told = asked.as_ref().map(|q| *q.stats());
        let answered = told.as_ref().is_some_and(|t| t.num_successes() > 0);
        let gone = !answered && self.heard <= since && now - since > IN_DOUBT;
        if answered || gone || self.heard > since {
            if let Some(asked) = asked.as_mut() {
                asked.finish();
            }
            self.doubt = None;
        }
        if answered {
            self.hear();
        }
        gone
    }

    /// Somebody is there. After an outage everything that failed meanwhile is
    /// tried again at once.
    fn hear(&mut self) {
        self.heard = Instant::now();
        if std::mem::take(&mut self.cut) {
            info!("In the open network again");
            self.asks = 0;
            self.swarm.behaviour_mut().room.forgive();
            // The relays did not refuse, and may keep the place they gave.
            self.relays.not.clear();
            for (peer, address) in std::mem::take(&mut self.relays.good) {
                self.relays.may.retain(|(p, _)| *p != peer);
                self.relays.may.push_front((peer, address));
            }
            // Before anybody else offers itself: where this phone was is where
            // the others look for it first.
            self.keep_relays(self.heard);
            self.back();
        }
    }

    /// Too few relays keep a place for this phone, and of the strangers it is
    /// connected to nobody is left who might.
    fn wants_relays(&self) -> bool {
        let relays = &self.relays;
        relays.held.len() < RELAYS && relays.asked.is_empty() && relays.may.is_empty()
    }

    /// How many relays there are to be now.
    fn enough(&self) -> usize {
        let large = |w: &Wanted| {
            let before = w.circuits.iter().rev().nth(1);
            before.is_some_and(|at| at.elapsed() < CIRCUITS_IN)
        };
        if self.wanted.values().any(large) {
            RELAYS_MOST
        } else {
            RELAYS
        }
    }

    /// Whether what this phone says of itself changes when a relay comes or
    /// goes. The table is not told of those that are there for a moment.
    fn counts(&mut self, relay: &PeerId) -> bool {
        let more = self.relays.more.remove(relay);
        self.news |= more;
        !more
    }

    fn keep_relays(&mut self, now: Instant) {
        if self.cut {
            return;
        }
        let late: Vec<ListenerId> = self
            .relays
            .asked
            .iter()
            .filter(|(_, (_, _, since))| now.duration_since(*since) > Duration::from_secs(20))
            .map(|(id, _)| *id)
            .collect();
        for id in late {
            self.swarm.remove_listener(id);
            self.lost_relay(id);
        }
        self.relays.not.retain(|_, until| *until > now);
        let enough = self.enough();
        while self.relays.held.len() > enough {
            let Some(peer) = self.relays.more.pop_last() else {
                break;
            };
            if let Some((id, address)) = self.relays.held.remove(&peer) {
                self.swarm.remove_listener(id);
                self.relays.may.push_front((peer, address));
                self.news = true;
            }
        }
        while self.relays.held.len() + self.relays.asked.len() < enough {
            // Whoever this phone is connected to is there.
            let may = self.relays.may.iter();
            let there = |(peer, _): &(PeerId, Multiaddr)| self.ways.contains_key(peer);
            let at = may.clone().position(there).unwrap_or(0);
            let Some((peer, address)) = self.relays.may.remove(at) else {
                break;
            };
            if self.relays.held.contains_key(&peer)
                || self.relays.asked.values().any(|(p, _, _)| *p == peer)
                || self.relays.not.contains_key(&peer)
            {
                continue;
            }
            let circuit = address
                .clone()
                .with(Protocol::P2p(peer))
                .with(Protocol::P2pCircuit);
            match self.swarm.listen_on(circuit) {
                Ok(id) => {
                    if self.relays.held.len() + self.relays.asked.len() >= RELAYS {
                        self.relays.more.insert(peer);
                    }
                    self.relays.asked.insert(id, (peer, address, now));
                }
                Err(e) => debug!("{peer} is not asked to relay: {e}"),
            }
        }
    }

    /// A relay refused, or it is gone.
    fn lost_relay(&mut self, id: ListenerId) {
        if let Some((peer, _, _)) = self.relays.asked.remove(&id) {
            self.relays.more.remove(&peer);
            self.relays.not.insert(peer, Instant::now() + NOT_AGAIN);
            return;
        }
        let held = self.relays.held.iter().find(|(_, (held, _))| *held == id);
        let Some(peer) = held.map(|(peer, _)| *peer) else {
            return;
        };
        info!("Relay {peer} keeps no place for this phone any more");
        if self.counts(&peer) {
            self.moved = Some(Instant::now());
            // One that was there for a moment takes its place.
            self.relays.more.pop_first();
        }
        if let Some((_, address)) = self.relays.held.remove(&peer) {
            // It gave one before, and the connection may be all that is lost.
            self.relays.may.push_front((peer, address));
        }
    }

    /// Say under each network's name where this phone is.
    fn leave_word(&mut self, now: Instant) {
        if self.swarm.external_addresses().next().is_none() {
            return;
        }
        let seconds = unix();
        let moved = self.moved;
        let mut new = Vec::new();
        let on_the_way = |walk: &kad::QueryRef| walk.stats().num_successes() < ANSWERS;
        let walks = self.swarm.behaviour_mut().kad.iter_queries();
        let looked_at: BTreeSet<u64> = walks
            .filter(|walk| on_the_way(walk))
            .filter_map(|walk| self.looks.get(&walk.id()).copied())
            .collect();
        for (chain_id, network) in &mut self.networks {
            // Whoever only looks for somebody is not looked for.
            if network.meet.part == Part::Guest {
                continue;
            }
            let watch = seconds / network.meet.watch;
            // A look asks its way to the same place. The word goes behind it
            // and asks nobody for the way twice.
            let looking = network.looked.is_some_and(|at| now < at + HURRY);
            if looking && looked_at.contains(chain_id) {
                continue;
            }
            let stale = match network.word {
                None => true,
                Some((left, at)) => {
                    left != watch
                        || network.again.is_some_and(|again| again <= now)
                        // Addresses come one after the other; the word waits
                        // for the last of them.
                        || moved.is_some_and(|moved| {
                            moved > at && now.duration_since(moved) >= MOVED
                        })
                }
            };
            if stale {
                network.word = Some((watch, now));
                network.again = None;
                new.push(place(&network.meet.secret, watch));
            }
        }
        for key in new {
            let kad = &mut self.swarm.behaviour_mut().kad;
            let walk = kad.get_closest_peers(key.to_vec());
            self.leaves.insert(walk, key);
        }
    }

    /// The way to a place is walked: the word goes to each of those nearest to
    /// it, and to more than one of them for some of them will be gone.
    fn send_word(&mut self, key: RecordKey, nearest: impl IntoIterator<Item = PeerId>) {
        for peer in nearest {
            self.ticket += 1;
            let word = Ticket::Word(key.clone());
            self.tickets.insert(self.ticket, word);
            let streams = &mut self.swarm.behaviour_mut().streams;
            streams.open_table(peer, self.ticket);
        }
        self.sent.insert(key, Instant::now() + TAKEN);
    }

    /// Somebody has taken a word of this phone. Whoever left one at the same
    /// place at the same time finds it, and is looked for once more.
    fn word_is_left(&mut self, key: &RecordKey) {
        if self.sent.remove(key).is_none() {
            return;
        }
        for network in self.networks.values_mut() {
            let word = network.word.map(|(w, _)| place(&network.meet.secret, w));
            network.look_now |= word.as_ref() == Some(key);
        }
        info!(
            "Word is left of where this phone is, {:.1} s after the start, {} strangers around",
            self.began.elapsed().as_secs_f32(),
            self.swarm.behaviour().room.walks()
        );
    }

    /// The words nobody has taken are left again a while later.
    fn words_lost(&mut self, now: Instant) {
        let sent = &mut self.sent;
        let lost: Vec<RecordKey> = sent
            .iter()
            .filter(|(_, until)| **until <= now)
            .map(|(key, _)| key.clone())
            .collect();
        for key in lost {
            debug!("No word was left: nobody took it");
            sent.remove(&key);
            for network in self.networks.values_mut() {
                let left = network.word.map(|(w, _)| place(&network.meet.secret, w));
                if left.as_ref() == Some(&key) {
                    network.again = Some(now + LOST);
                }
            }
        }
    }

    /// End the walks that have what they went for: a word is left with the
    /// nearest of those that answered, and nobody waits for who is gone.
    fn hurry(&mut self) {
        for mut walk in self.swarm.behaviour_mut().kad.iter_queries_mut() {
            let to_a_place = self.leaves.contains_key(&walk.id())
                || matches!(walk.info(), kad::QueryInfo::GetProviders { .. });
            let stats = walk.stats();
            if to_a_place && stats.num_successes() >= ANSWERS && stats.duration() > Some(HURRY) {
                walk.finish();
            }
        }
    }

    /// Look under each network's name for the others.
    fn look(&mut self, now: Instant) {
        if self.ways.is_empty() {
            return;
        }
        // Whose word is seen no more is dialed no more, but for those this
        // phone has met.
        let met: BTreeSet<PeerId> = self
            .networks
            .values()
            .flat_map(|n| n.linked.values().map(|l| l.peer))
            .collect();
        self.wanted.retain(|peer, wanted| {
            met.contains(peer)
                || wanted.seen.is_none_or(|seen| {
                    now.duration_since(seen) < Duration::from_secs(WATCH + change(WATCH))
                })
        });
        let seconds = unix();
        let mut keys = Vec::new();
        let lost = self.lost();
        for (chain_id, network) in &mut self.networks {
            if network.look_next <= now {
                network.look_next = now + network.look_every;
                if network.soon > 0 {
                    network.soon -= 1;
                } else {
                    network.look_every = (network.look_every * 4).min(LOOK_MOST);
                }
            } else if network.look_now {
                network.look_next = network.look_next.max(now + LOOK);
            } else {
                continue;
            }
            network.look_now = false;
            if network.meet.part == Part::Host {
                continue;
            }
            let misses = network.missing && network.linked.len() < network.meet.most;
            if !misses && !lost.contains(chain_id) {
                continue;
            }
            network.looked = Some(now);
            for watch in watches(seconds, network.meet.watch) {
                keys.push((*chain_id, place(&network.meet.secret, watch)));
            }
        }
        for (chain_id, key) in keys {
            debug!("Looking for the others of {chain_id:016x}");
            let id = self.swarm.behaviour_mut().kad.get_providers(key);
            self.looks.insert(id, chain_id);
        }
    }

    /// Dial the phones word was left of, until they answer or have not for
    /// too long.
    fn reach_out(&mut self, now: Instant) {
        let due: Vec<PeerId> = self
            .wanted
            .iter()
            .filter(|(peer, w)| {
                w.next.is_some_and(|at| at <= now)
                    && !self.ways.contains_key(peer)
                    && w.networks.iter().any(|n| self.wants(*n, peer))
            })
            .map(|(peer, _)| *peer)
            .collect();
        for peer in due {
            // The dial before has come to nothing so far. A second one goes
            // out beside it, and then the pauses begin.
            let wanted = self.wanted.get_mut(&peer);
            if wanted.is_some_and(|w| w.dialing.take().is_some()) {
                self.failed(peer);
                if self.is_phone(&peer) {
                    self.doubt();
                }
                if self.wanted.get(&peer).is_some_and(|w| w.fails > 1) {
                    continue;
                }
            }
            self.dial(peer);
        }
    }

    /// Whether a network still wants a way to this phone.
    fn wants(&self, chain_id: u64, peer: &PeerId) -> bool {
        self.networks.get(&chain_id).is_some_and(|network| {
            let known = network
                .linked
                .iter()
                .find(|(_, linked)| linked.peer == *peer)
                .map(|(member, _)| *member);
            match known {
                Some(member) if !network.here.contains(&member) => true,
                None if network.missing => network.linked.len() < network.meet.most,
                _ => self.lost().contains(&chain_id),
            }
        })
    }

    /// The networks in which something waits for a phone that no way leads to
    /// any more. For its node the connection still stands, and it takes the
    /// better part of a minute to miss anybody.
    fn lost(&self) -> BTreeSet<u64> {
        let waits = |kept: &&Kept| !kept.asleep && !self.ways.contains_key(&kept.peer);
        let waiting = self.sessions.values().filter(waits);
        waiting.map(|kept| kept.chain_id).collect()
    }

    fn dial(&mut self, peer: PeerId) {
        let now = Instant::now();
        let known = match self.wanted.get_mut(&peer) {
            Some(wanted) => {
                if wanted
                    .dialing
                    .is_some_and(|(_, at)| now.duration_since(at) < DIALING)
                {
                    return;
                }
                wanted.next = wanted.rest(now);
                if wanted.next.is_some() {
                    return;
                }
                wanted.known.clone()
            }
            None => Vec::new(),
        };
        // Whether there is a way this host knows best: a connection that was
        // let go can take long to close, and a try at both routers goes on
        // for half a minute after the circuit it began on has ended.
        let opts = DialOpts::peer_id(peer)
            .condition(PeerCondition::Always)
            .addresses(known)
            .extend_addresses_through_behaviour()
            .build();
        let id = opts.connection_id();
        self.swarm.behaviour_mut().room.ours(id);
        match self.swarm.dial(opts) {
            Ok(()) => {
                info!("Dialing the phone {peer}");
                if let Some(wanted) = self.wanted.get_mut(&peer) {
                    wanted.dialing = Some((id, now));
                    wanted.next = Some(now + DIALING);
                }
            }
            Err(DialError::NoAddresses) => self.find(peer),
            Err(e) => {
                debug!("The phone {peer} is not dialed: {e}");
                self.failed(peer);
            }
        }
    }

    /// Ask the table where a phone is that it only gave the name of.
    fn find(&mut self, peer: PeerId) {
        let now = Instant::now();
        let ask = match self.wanted.get_mut(&peer) {
            Some(wanted) => {
                let ask = wanted
                    .asked
                    .is_none_or(|at| now.duration_since(at) > FIND_AGAIN);
                if ask {
                    wanted.asked = Some(now);
                }
                ask
            }
            None => false,
        };
        if ask {
            let id = self.swarm.behaviour_mut().kad.get_closest_peers(peer);
            self.finds.insert(id, peer);
        } else {
            self.failed(peer);
        }
    }

    fn failed(&mut self, peer: PeerId) {
        let most = if pulse::goes_on() && self.is_phone(&peer) {
            DOUBLED_MET
        } else {
            DOUBLED
        };
        if let Some(wanted) = self.wanted.get_mut(&peer).filter(|w| !w.gone) {
            wanted.fails = (wanted.fails + 1).min(most);
            // The first times it is tried again at once: a relay that is just
            // being dialed for something else carries nobody yet.
            wanted.next = Some(Instant::now() + Duration::from_millis(250 << wanted.fails));
        }
    }

    /// Whom this phone could not reach so far it tries again at once.
    fn try_again(&mut self) {
        let now = Instant::now();
        for wanted in self.wanted.values_mut().filter(|w| w.fails > 0 && !w.gone) {
            wanted.fails = 0;
            wanted.next = Some(now);
        }
    }

    /// This phone is in the open network again, and what it could not reach
    /// from outside it can wait no longer.
    fn back(&mut self) {
        self.try_again();
        let now = Instant::now();
        for network in self.networks.values_mut() {
            network.look_every = LOOK;
            network.look_next = now;
        }
    }

    /// The phone that invited this one said where it is: it is dialed there
    /// before any word of it is looked for.
    fn invited(&mut self, chain_id: u64, address: &str) {
        let Ok(address) = address.parse::<Multiaddr>() else {
            return;
        };
        let Some(peer) = named(&address).filter(|p| relayed(&address) && *p != self.me) else {
            return;
        };
        info!("The invite says where a phone of {chain_id:016x} is: {peer}");
        let wanted = self.wanted.entry(peer).or_default();
        wanted.networks.insert(chain_id);
        wanted.seen = Some(Instant::now());
        if !wanted.known.contains(&address) {
            wanted.known.insert(0, address);
        }
        // The two may have met in another network of theirs already.
        if self.ways.contains_key(&peer) {
            self.greet(peer);
        } else {
            self.dial(peer);
        }
    }

    /// Where the word says a phone is. The table knows that only while the
    /// answer is coming in.
    fn told_of(&mut self, peer: PeerId) -> Vec<Multiaddr> {
        let id = ConnectionId::new_unchecked(usize::MAX);
        let kad = &mut self.swarm.behaviour_mut().kad;
        let told = kad.handle_pending_outbound_connection(id, Some(peer), &[], Endpoint::Dialer);
        let told = told.unwrap_or_default().into_iter();
        told.filter_map(|address| address.with_p2p(peer).ok())
            .collect()
    }

    /// Word was left of these phones.
    fn found(&mut self, chain_id: u64, peers: impl IntoIterator<Item = PeerId>) {
        for peer in peers {
            if peer == self.me || self.was.contains(&peer) {
                continue;
            }
            let wanted = self.wanted.entry(peer).or_default();
            wanted.seen = Some(Instant::now());
            let fresh = wanted.networks.insert(chain_id);
            if self.ways.contains_key(&peer) {
                debug!("Word of {peer}, who is met already, in {chain_id:016x}");
                if fresh {
                    self.greet(peer);
                }
                continue;
            }
            let told = self.told_of(peer);
            let Some(wanted) = self.wanted.get_mut(&peer) else {
                continue;
            };
            let elsewhere = wanted.told(told);
            // Tried in vain where it was, and it is elsewhere now.
            if elsewhere && wanted.fails > 0 {
                wanted.fails = 0;
                wanted.next = None;
            }
            if wanted.next.is_none() && !wanted.gone {
                info!("Word of a phone of {chain_id:016x}: {peer}");
                if self.wants(chain_id, &peer) {
                    self.dial(peer);
                }
            }
        }
    }

    // The ways between phones.

    /// The direct way, if there is one. Of circuits, the first that is fresh,
    /// and else the one that has used the least.
    fn best(&self, peer: &PeerId) -> Option<&Way> {
        let ways = self.ways.get(peer)?;
        let used = |way: &Way| {
            let (bytes, time) = way.used();
            bytes.max(time)
        };
        ways.iter()
            .rev()
            .find(|w| !w.relayed)
            .or_else(|| ways.iter().find(|w| w.fresh()))
            .or_else(|| ways.iter().min_by(|a, b| used(a).total_cmp(&used(b))))
    }

    fn open(&mut self, peer: PeerId, connection: ConnectionId, ticket: Ticket) {
        self.ticket += 1;
        self.tickets.insert(self.ticket, ticket);
        self.swarm
            .behaviour_mut()
            .streams
            .open(peer, connection, self.ticket);
    }

    /// Say who this phone is, in every network the other was found in.
    fn greet(&mut self, peer: PeerId) {
        let Some(connection) = self.best(&peer).map(|w| w.id) else {
            return;
        };
        let networks: Vec<u64> = self
            .wanted
            .get(&peer)
            .map(|w| w.networks.iter().copied().collect())
            .unwrap_or_default();
        for chain_id in networks {
            // Whoever has a name since it is not known when is greeted too.
            let known = |l: &Linked| l.peer == peer && l.former.is_empty();
            let known = self
                .networks
                .get(&chain_id)
                .is_none_or(|n| n.linked.values().any(known));
            if !known {
                self.open(peer, connection, Ticket::Greet { chain_id, peer });
            }
        }
    }

    /// Another phone has shown that it is `member` of a network.
    fn link(&mut self, chain_id: u64, peer: PeerId, member: [u8; 32], said: Option<Said>) {
        let told = self.told.clone();
        let Some(network) = self.networks.get_mut(&chain_id) else {
            return;
        };
        let me = network.meet.key.public_key_bytes();
        if member == me {
            // This phone's own account on another phone: one of them is here.
            return;
        }
        let first = !network.linked.contains_key(&member);
        let linked = network.linked.entry(member).or_insert_with(|| {
            info!("A way to a member of {chain_id:016x} is open");
            Linked {
                peer,
                former: Vec::new(),
                door: None,
                note: Vec::new(),
            }
        });
        // It may have started again under another name. A session of its can
        // be here before the greeting that says since when it has that one.
        let former = std::mem::replace(&mut linked.peer, peer);
        if former != peer {
            linked.former.push(former);
        }
        linked.former.retain(|name| *name != peer);
        let mut anew = None;
        if let Some(said) = said {
            linked.note = said.note;
            anew = Some((std::mem::take(&mut linked.former), said.here));
        }
        // One of the two opens the nodes' connection: the lower address.
        if me < member && linked.door.is_none() {
            linked.door = door(chain_id, member, told);
        }
        let mut renamed = false;
        if let Some((former, here)) = anew {
            for former in former {
                self.renamed(chain_id, member, former, here);
                renamed = true;
            }
        }
        let wanted = self.wanted.entry(peer).or_default();
        wanted.networks.insert(chain_id);
        wanted.fails = 0;
        wanted.gone = false;
        self.hold(peer, true);
        self.tell();
        if first || renamed {
            self.news = true;
            self.introduce(chain_id, peer);
        }
        if first || renamed {
            (self.app.bell)();
        }
    }

    /// Where a phone is, as far as this one knows: what it said itself, and
    /// where this one reaches it.
    fn whereabouts(&self, peer: &PeerId) -> Vec<Multiaddr> {
        let direct = self.ways.get(peer).into_iter().flatten();
        let direct = direct.filter(|w| !w.relayed && w.dialed);
        let direct = direct.filter_map(|w| w.address.clone().with_p2p(*peer).ok());
        let known = self.wanted.get(peer).into_iter().flat_map(|w| &w.known);
        let mut all: Vec<Multiaddr> = Vec::new();
        for address in direct.chain(known.cloned()) {
            if named(&address) == Some(*peer) && self.dialable(&address) && !all.contains(&address)
            {
                all.push(address);
            }
        }
        all.truncate(TOLD);
        all
    }

    /// Two phones that came at the same time have each left word before the
    /// other's could be found, and would look again minutes later. Whoever has
    /// met both tells them.
    fn introduce(&mut self, chain_id: u64, new: PeerId) {
        let Some(network) = self.networks.get(&chain_id) else {
            return;
        };
        // Of a testnet everybody knows enough others.
        if !network.meet.tells {
            return;
        }
        let others = network.linked.values().map(|l| l.peer);
        let others: Vec<PeerId> = others
            .filter(|peer| *peer != new && self.ways.contains_key(peer))
            .collect();
        let is_new = self.whereabouts(&new);
        let known: Vec<Multiaddr> = others.iter().flat_map(|p| self.whereabouts(p)).collect();
        for (peer, others) in others
            .into_iter()
            .map(|peer| (peer, is_new.clone()))
            .chain(known.chunks(16).map(|some| (new, some.to_vec())))
        {
            let connection = self.best(&peer).map(|w| w.id);
            if let (Some(connection), false) = (connection, others.is_empty()) {
                let ticket = Ticket::Meet {
                    chain_id,
                    peer,
                    others,
                };
                self.open(peer, connection, ticket);
            }
        }
    }

    /// Somebody of the network says where others of it are.
    fn introduced(&mut self, chain_id: u64, note: &[u8]) {
        let said: Vec<String> = serde_json::from_slice(note).unwrap_or_default();
        let mut found: BTreeMap<PeerId, Vec<Multiaddr>> = BTreeMap::new();
        for address in said.iter().take(32).filter_map(|a| a.parse().ok()) {
            if let Some(peer) = named(&address).filter(|_| self.dialable(&address)) {
                found.entry(peer).or_default().push(address);
            }
        }
        for (peer, here) in found {
            if peer == self.me || self.was.contains(&peer) || self.ways.contains_key(&peer) {
                continue;
            }
            info!("A friend says where a phone of {chain_id:016x} is: {peer}");
            let wanted = self.wanted.entry(peer).or_default();
            wanted.networks.insert(chain_id);
            wanted.seen = Some(Instant::now());
            wanted.told(here);
            if !wanted.gone && self.wants(chain_id, &peer) {
                self.dial(peer);
            }
        }
    }

    /// Tell the phones there is a way to where else this one is reached now.
    /// The strangers of the walks need not hear of it: that would be a hundred
    /// messages for every relay.
    fn tell_phones(&mut self) {
        if std::mem::take(&mut self.news) {
            let phones = self.ways.keys().filter(|peer| self.is_phone(peer));
            let phones: Vec<PeerId> = phones.copied().collect();
            self.swarm.behaviour_mut().identify.push(phones);
        }
    }

    /// A phone greets under a new name: it was started again, or it changed
    /// networks. What ran to the former one is over, and is said to be over
    /// now. The nodes hold two connections to a member at the most: with the
    /// dead ones in place no new one would come in before they were given up.
    fn renamed(&mut self, chain_id: u64, member: [u8; 32], former: PeerId, here: Instant) {
        self.sessions
            .retain(|_, kept| kept.chain_id != chain_id || kept.peer != former);
        if let Ok(mut anew) = self.app.anew.lock() {
            anew.insert((chain_id, member), here);
        }
        if self.is_phone(&former) {
            return;
        }
        self.hold(former, false);
        // The word it left stands for a while. Nobody answers there any more.
        if let Some(wanted) = self.wanted.get_mut(&former) {
            wanted.gone = true;
            wanted.next = None;
            wanted.seen = Some(Instant::now());
        }
    }

    /// Keep the connections to a phone, or let them go when they are idle.
    fn hold(&mut self, peer: PeerId, hold: bool) {
        let ids: Vec<ConnectionId> = self
            .ways
            .get(&peer)
            .map(|ways| ways.iter().map(|w| w.id).collect())
            .unwrap_or_default();
        for id in ids {
            self.swarm.behaviour_mut().streams.hold(peer, id, hold);
        }
    }

    fn is_phone(&self, peer: &PeerId) -> bool {
        self.networks
            .values()
            .any(|n| n.linked.values().any(|l| l.peer == *peer))
    }

    /// Find a stream for a session of this phone's.
    fn carry(&mut self, id: Id) {
        let Some(kept) = self.sessions.get(&id) else {
            return;
        };
        let peer = kept.peer;
        let kind = if kept.on.is_none() {
            Kind::Open
        } else {
            Kind::Resume
        };
        if let Some((by, connection)) = self.passer(&peer) {
            if let Some(kept) = self.sessions.get_mut(&id) {
                kept.waiting = false;
                kept.retry = Some(Instant::now() + Duration::from_secs(4));
            }
            let ticket = Ticket::Pass {
                session: id,
                by,
                connection,
                kind,
            };
            self.open(by, connection, ticket);
            return;
        }
        let best = self.best(&peer).map(|w| w.id);
        if let Some(kept) = self.sessions.get_mut(&id) {
            kept.waiting = best.is_none();
            kept.retry = Some(Instant::now() + Duration::from_secs(2));
        }
        match best {
            Some(connection) => self.open(
                peer,
                connection,
                Ticket::Carry {
                    session: id,
                    connection,
                    kind,
                },
            ),
            None => {
                // The first times at once, and then with the pauses of
                // `reach_out`: a phone that is switched off answers no sooner
                // for being dialed every second.
                if self.wanted.entry(peer).or_default().fails < IN_VAIN {
                    self.dial(peer);
                }
            }
        }
    }

    /// Whether a phone cannot be reached, as often as it was tried.
    fn is_away(&self, peer: &PeerId) -> bool {
        let in_vain = |w: &Wanted| w.gone || w.fails >= IN_VAIN;
        !self.ways.contains_key(peer) && self.wanted.get(peer).is_some_and(in_vain)
    }

    /// Whoever could pass something on to `to`: a phone of the same garden
    /// with a direct way from here, when there is none to `to` itself. The
    /// relays of the open network lend themselves for a hundred kilobytes; a
    /// friend does for as long as it takes, and reads as little of it.
    fn passer(&self, to: &PeerId) -> Option<(PeerId, ConnectionId)> {
        let direct = |peer: &PeerId| {
            let ways = self.ways.get(peer)?;
            Some(ways.iter().rev().find(|w| !w.relayed)?.id)
        };
        if direct(to).is_some() {
            return None;
        }
        let gardens = self
            .networks
            .values()
            .filter(|n| n.meet.most == usize::MAX && n.linked.values().any(|l| l.peer == *to));
        let mut friends = gardens.flat_map(|n| n.linked.values().map(|l| l.peer));
        friends.find_map(|friend| {
            let now = Instant::now();
            let refused = self.no_pass.get(&(friend, *to)).is_some_and(|at| *at > now);
            if friend == *to || refused {
                return None;
            }
            Some((friend, direct(&friend)?))
        })
    }

    /// Say on `stream` for whom what follows is, and hear whether it goes on.
    fn ask_to_pass(
        &mut self,
        (session, by, connection, kind): (Id, PeerId, ConnectionId, Kind),
        mut stream: Stream,
    ) {
        let told = self.told.clone();
        let asked = self.sessions.get(&session).and_then(|kept| {
            let network = self.networks.get(&kept.chain_id)?;
            let hello = Hello::new(&network.meet.secret, &network.meet.key, &self.me, &by);
            let hello = hello.about(Kind::Pass, session, 0);
            Some((
                hello.saying(kept.peer.to_bytes()),
                network.meet.secret,
                self.me,
            ))
        });
        let Some((hello, secret, me)) = asked else {
            return;
        };
        tokio::spawn(async move {
            let passes = async {
                greeting::say(&mut stream, &hello).await?;
                greeting::hear(&mut stream).await
            };
            let passes = passes
                .await
                .is_ok_and(|said| said.kind == Kind::Pass && said.holds(&secret, &by, &me));
            let _ = told.send(Inner::Passes {
                session,
                by,
                connection,
                kind,
                stream: passes.then(|| Box::new(stream)),
            });
        });
    }

    /// `by` does not pass this session on: somebody else may, or the relays.
    fn no_favour(&mut self, session: Id, by: PeerId) {
        if let Some(to) = self.sessions.get(&session).map(|k| k.peer) {
            let now = Instant::now();
            self.no_pass.retain(|_, until| *until > now);
            self.no_pass.insert((by, to), now + NO_PASS);
            self.carry(session);
        }
    }

    /// Pass on what `from` sends: `to` has the other end of it now.
    fn pass_on(
        &self,
        (chain_id, from, to): (u64, PeerId, PeerId),
        mut stream: Stream,
        answer: Hello,
        mut on: Stream,
    ) {
        let (Some(network), Ok(turn)) = (
            self.networks.get(&chain_id),
            self.passes.clone().try_acquire_owned(),
        ) else {
            tokio::spawn(greeting::refuse(stream, answer));
            return;
        };
        let hello = Hello::new(&network.meet.secret, &network.meet.key, &self.me, &to);
        let hello = hello.about(Kind::Passed, answer.session, 0);
        let hello = hello.saying(from.to_bytes());
        tokio::spawn(async move {
            if greeting::say(&mut on, &hello).await.is_err() {
                greeting::refuse(stream, answer).await;
                return;
            }
            if greeting::say(&mut stream, &answer).await.is_ok() {
                info!("Passing on from one phone to another");
                streams::join(stream, on).await;
            }
            drop(turn);
        });
    }

    /// The offer to go on with a stream this phone opened.
    fn offer(&mut self, id: Id, connection: ConnectionId, kind: Kind, stream: Stream) {
        let me = self.me;
        let way = self.ways.values().flatten().find(|w| w.id == connection);
        let load = way.map_or_else(Load::free, |w| w.load.clone());
        let Some(kept) = self.sessions.get_mut(&id) else {
            return;
        };
        let peer = kept.peer;
        let Some(network) = self.networks.get(&kept.chain_id) else {
            return;
        };
        let secret = network.meet.secret;
        let hello = Hello::new(&secret, &network.meet.key, &me, &peer).about(kind, id, 0);
        // Over a friend's phone the connection is one with that phone.
        let of = self
            .ways
            .iter()
            .find(|(_, w)| w.iter().any(|w| w.id == connection));
        kept.by = of.map(|(by, _)| *by).filter(|by| *by != peer);
        kept.on = Some(connection);
        kept.there = false;
        kept.waiting = false;
        kept.asleep = false;
        kept.retry = None;
        let offered = kept.offers.try_send(Offer::Ours {
            stream,
            hello,
            check: Box::new(move |answer| answer.holds(&secret, &peer, &me)),
            load,
        });
        if offered.is_err() {
            kept.waiting = true;
        }
    }

    fn begin(
        &mut self,
        chain_id: u64,
        peer: PeerId,
        id: Id,
        ours: bool,
        node: TcpStream,
    ) -> mpsc::Sender<Offer<Stream>> {
        let (offers, taken) = mpsc::channel(4);
        let told = self.told.clone();
        tokio::spawn(session::run(node, taken, move |need| {
            let _ = told.send(Inner::Need(id, need));
        }));
        self.sessions.insert(
            id,
            Kept {
                chain_id,
                peer,
                ours,
                offers: offers.clone(),
                on: None,
                there: false,
                waiting: false,
                retry: None,
                fails: 0,
                by: None,
                asleep: false,
            },
        );
        offers
    }

    fn on_inner(&mut self, inner: Inner) {
        match inner {
            Inner::Hello {
                peer,
                connection,
                stream,
                hello,
            } => self.answer(peer, connection, stream, *hello),
            Inner::Kept(key) => self.word_is_left(&key),
            Inner::Greeted {
                chain_id,
                peer,
                member,
                said,
            } => self.link(chain_id, peer, member, Some(said)),
            Inner::Knock {
                chain_id,
                member,
                node,
            } => {
                let peer = self
                    .networks
                    .get(&chain_id)
                    .and_then(|n| n.linked.get(&member))
                    .map(|l| l.peer);
                // Nothing leads there, not even by way of a friend, and the node
                // hears so at once.
                let leads = |peer: &PeerId| !self.is_away(peer) || self.passer(peer).is_some();
                let peer = peer.filter(leads);
                let mut id = [0u8; 16];
                if let (Some(peer), Ok(())) = (peer, getrandom::fill(&mut id)) {
                    self.begin(chain_id, peer, id, true, node);
                    self.carry(id);
                    self.tell();
                }
            }
            Inner::Need(id, Need::Over) => {
                self.sessions.remove(&id);
                self.tell();
            }
            Inner::Passes {
                session,
                by,
                connection,
                kind,
                stream,
            } => match stream {
                Some(stream) => self.offer(session, connection, kind, *stream),
                None => self.no_favour(session, by),
            },
            Inner::Need(_, Need::Room) => self.renew_circuits(),
            Inner::Need(id, Need::Nothing) => {
                if let Some(kept) = self.sessions.get_mut(&id) {
                    kept.there = true;
                    kept.fails = 0;
                }
                self.close_circuits();
            }
            // The circuit has just ended, or it is about to.
            Inner::Need(id, Need::Quiet) if self.sleeps(id) => self.tell(),
            Inner::Need(id, need) => {
                if need == Need::Dead {
                    self.dead(id);
                }
                self.awake(id);
                let Some(kept) = self.sessions.get_mut(&id).filter(|k| k.ours) else {
                    return;
                };
                kept.waiting = true;
                kept.fails = match need {
                    Need::Another => kept.fails + 1,
                    _ => 0,
                };
                // Once more at once: the stream may have been the last on its
                // connection. What comes to nothing again can wait.
                if kept.fails < 2 {
                    self.carry(id);
                } else {
                    kept.retry = Some(Instant::now() + Duration::from_secs(1));
                }
            }
        }
    }

    /// Have a session wait until there is something to say, now that nothing
    /// goes on and its relay has ended the circuit: it does so every other
    /// minute, and the next one would be for nothing. Whether it does.
    fn sleeps(&mut self, id: Id) -> bool {
        let Some(kept) = self.sessions.get_mut(&id).filter(|k| !k.asleep) else {
            return true;
        };
        let ways = self.ways.get(&kept.peer);
        let over = ways.is_some_and(|ways| ways.iter().all(Way::over));
        let rests = over && kept.by.is_none() && !pulse::goes_on();
        kept.asleep = rests && kept.offers.try_send(Offer::Rest).is_ok();
        kept.asleep
    }

    /// A session has something to say. Whoever opened it finds the way, but
    /// that one may sleep as well.
    fn awake(&mut self, id: Id) {
        let Some(kept) = self.sessions.get_mut(&id) else {
            return;
        };
        let (woke, ours, peer) = (std::mem::take(&mut kept.asleep), kept.ours, kept.peer);
        if woke && !ours && !self.ways.contains_key(&peer) {
            self.dial(peer);
        }
    }

    /// Nobody answers a session on the connection that carries it: that is
    /// over, whatever it says itself, and so nothing begins on it any more.
    /// Neither does anything on the others to that phone: one of them that
    /// leads there is made again in a moment, and to wait on each of several
    /// circuits in turn takes a minute.
    fn dead(&mut self, session: Id) {
        let on = self.sessions.get(&session).and_then(|kept| kept.on);
        let of = |(peer, ways): (&PeerId, &Vec<Way>)| {
            let way = ways.iter().find(|w| Some(w.id) == on)?;
            Some((*peer, way.id))
        };
        // A friend that passes it on may well be there.
        let of = self.ways.iter().find_map(of);
        let of = of.filter(|(peer, _)| {
            let kept = self.sessions.get(&session);
            kept.is_some_and(|kept| kept.peer == *peer)
        });
        if let Some((peer, id)) = of {
            info!("Nobody answers any more on a way to {peer}");
            let others = self.ways.get(&peer).into_iter().flatten().map(|w| w.id);
            let all: Vec<ConnectionId> = others.filter(|other| *other != id).collect();
            for way in all.into_iter().chain([id]) {
                self.swarm.close_connection(way);
                self.closed(peer, way);
            }
            self.doubt();
        } else if let Some((by, to)) = self
            .sessions
            .get(&session)
            .and_then(|kept| Some((kept.by?, kept.peer)))
        {
            self.no_pass.insert((by, to), Instant::now() + NO_PASS);
        }
    }

    /// Another phone said who it is; say the same, and do what it came for.
    fn answer(&mut self, peer: PeerId, connection: ConnectionId, mut stream: Stream, hello: Hello) {
        if matches!(hello.kind, Kind::Meet | Kind::Pass | Kind::Passed) {
            self.favour(peer, connection, stream, hello);
            return;
        }
        let me = self.me;
        let Some((chain_id, network)) = self
            .networks
            .iter()
            .find(|(_, n)| hello.holds(&n.meet.secret, &peer, &me))
        else {
            debug!("{peer} is of no network of this phone");
            return;
        };
        let chain_id = *chain_id;
        let full = network.linked.len() >= network.meet.room;
        if full && !network.linked.contains_key(&hello.member) {
            debug!("No room for {peer} in {chain_id:016x}");
            return;
        }
        let port = network.meet.port;
        let mut answer = Hello::new(&network.meet.secret, &network.meet.key, &me, &peer).about(
            hello.kind,
            hello.session,
            0,
        );
        // Only a greeting tells of the phone; a session is opened often.
        let greets = hello.kind == Kind::Greet;
        if greets {
            answer = answer.with(self.began, &network.meet.note);
        }
        let (kind, session, got) = (hello.kind, hello.session, hello.got);
        let member = hello.member;
        self.link(chain_id, peer, member, greets.then(|| Said::by(hello)));
        if !greets {
            self.greet(peer);
        }
        let ways = self.ways.get(&peer);
        let way = ways.and_then(|ways| ways.iter().find(|w| w.id == connection));
        let load = way.map_or_else(Load::free, |w| w.load.clone());
        match kind {
            Kind::Greet => {
                tokio::spawn(async move {
                    let _ = greeting::say(&mut stream, &answer).await;
                });
            }
            Kind::Open if !self.sessions.contains_key(&session) => {
                // Out at this phone's own node, and nowhere else.
                let (offers, taken) = mpsc::channel(4);
                let told = self.told.clone();
                let id = session;
                self.sessions.insert(
                    id,
                    Kept {
                        chain_id,
                        peer,
                        ours: false,
                        offers: offers.clone(),
                        on: Some(connection),
                        there: false,
                        waiting: false,
                        retry: None,
                        fails: 0,
                        by: None,
                        asleep: false,
                    },
                );
                self.tell();
                tokio::spawn(async move {
                    let Some(node) = node_at(port).await else {
                        let _ = told.send(Inner::Need(id, Need::Over));
                        greeting::refuse(stream, answer).await;
                        return;
                    };
                    let _ = offers.try_send(Offer::Theirs {
                        stream,
                        theirs: got,
                        answer,
                        load,
                    });
                    // Only the host offers it streams from now on.
                    drop(offers);
                    session::run(node, taken, move |need| {
                        let _ = told.send(Inner::Need(id, need));
                    })
                    .await;
                });
            }
            Kind::Open | Kind::Gone | Kind::Meet | Kind::Pass | Kind::Passed => {}
            Kind::Resume => {
                if let Some(kept) = self
                    .sessions
                    .get_mut(&session)
                    .filter(|k| k.peer == peer && !k.ours)
                {
                    kept.on = Some(connection);
                    kept.there = false;
                    kept.asleep = false;
                    let _ = kept.offers.try_send(Offer::Theirs {
                        stream,
                        theirs: got,
                        answer,
                        load,
                    });
                } else {
                    tokio::spawn(greeting::refuse(stream, answer));
                }
            }
        }
    }

    /// What friends do for each other: say where a third one is, and pass
    /// something on to it.
    fn favour(&mut self, peer: PeerId, connection: ConnectionId, mut stream: Stream, hello: Hello) {
        let me = self.me;
        let mut networks = self.networks.iter();
        let network = networks.find(|(_, n)| hello.holds(&n.meet.secret, &peer, &me));
        // Only whoever is known to be of this garden, and only for its own.
        let Some((chain_id, network)) = network.filter(|(_, n)| n.meet.most == usize::MAX) else {
            return;
        };
        let chain_id = *chain_id;
        let other = PeerId::from_bytes(&hello.note).ok();
        match hello.kind {
            Kind::Meet => self.introduced(chain_id, &hello.note),
            Kind::Pass => {
                let answer = Hello::new(&network.meet.secret, &network.meet.key, &me, &peer).about(
                    Kind::Pass,
                    hello.session,
                    0,
                );
                let direct = other
                    .filter(|to| network.linked.values().any(|l| l.peer == *to))
                    .and_then(|to| {
                        let ways = self.ways.get(&to)?;
                        Some((to, ways.iter().rev().find(|w| !w.relayed)?.id))
                    });
                match direct {
                    Some((to, on)) => {
                        let ticket = Ticket::Passed {
                            chain_id,
                            from: peer,
                            to,
                            stream: Box::new(stream),
                            answer: Box::new(answer),
                        };
                        self.open(to, on, ticket);
                    }
                    None => {
                        tokio::spawn(greeting::refuse(stream, answer));
                    }
                }
            }
            Kind::Passed => {
                // From here on it is that phone's stream, and says itself who
                // it is.
                let Some(peer) = other else { return };
                let told = self.told.clone();
                tokio::spawn(async move {
                    if let Ok(hello) = greeting::hear(&mut stream).await {
                        let session = matches!(hello.kind, Kind::Open | Kind::Resume);
                        if session {
                            let _ = told.send(Inner::Hello {
                                peer,
                                connection,
                                stream,
                                hello: Box::new(hello),
                            });
                        }
                    }
                });
            }
            _ => {}
        }
    }

    /// A relay lends itself for so long and for so much. The next circuit is
    /// asked for before this one ends, by the phone that dialed it, and what
    /// runs moves there when this one is nearly used up.
    fn renew_circuits(&mut self) {
        self.ask_for_circuits();
        self.move_sessions();
        self.close_circuits();
    }

    fn ask_for_circuits(&mut self) {
        let now = Instant::now();
        // What a friend passes on needs none.
        let busy = self.sessions.values().filter(|k| k.by.is_none());
        let busy: BTreeSet<PeerId> = busy.map(|k| k.peer).collect();
        let mut next = Vec::new();
        for peer in &busy {
            let Some((ways, wanted)) = self.ways.get(peer).zip(self.wanted.get_mut(peer)) else {
                continue;
            };
            // A direct way needs none.
            if ways.iter().any(|w| !w.relayed) || wanted.refused.is_some_and(|until| until > now) {
                continue;
            }
            // It ends, and nobody misses it: see `sleeps`.
            if unused(ways) && !pulse::goes_on() {
                continue;
            }
            let Some(way) = ways.iter().rev().find(|w| w.dialed) else {
                continue;
            };
            let before = wanted.circuits.iter().rev().nth(1);
            let large = before.is_some_and(|at| now.duration_since(*at) < LARGE);
            let ready = ways.iter().filter(|w| w.fresh()).count() + wanted.coming.len();
            for _ in ready..if large { READY } else { 1 } {
                if wanted.rest(now).is_some() {
                    break;
                }
                // Through one relay after the other, where several are known.
                let places: Vec<&Multiaddr> = wanted.known.iter().filter(|a| relayed(a)).collect();
                let last = wanted.asked_at.as_ref();
                let at = places.iter().position(|a| Some(*a) == last);
                let next_one = places.get(at.map_or(0, |i| (i + 1) % places.len().max(1)));
                let address = next_one.map_or(&way.address, |a| *a).clone();
                wanted.asked_at = Some(address.clone());
                let opts = DialOpts::peer_id(*peer)
                    .condition(PeerCondition::Always)
                    .addresses(vec![address.clone()])
                    .build();
                wanted.coming.push((opts.connection_id(), address));
                next.push((*peer, opts));
            }
        }
        for (peer, opts) in next {
            let id = opts.connection_id();
            if let Err(e) = self.swarm.dial(opts) {
                debug!("No next circuit to {peer}: {e}");
                self.no_circuit(peer, id);
            }
        }
    }

    fn move_sessions(&mut self) {
        let now = Instant::now();
        let moving: Vec<Id> = self
            .sessions
            .iter()
            .filter(|(_, k)| k.ours && !k.waiting && k.retry.is_none_or(|at| at <= now))
            .filter(|(_, k)| {
                self.ways.get(&k.peer).is_some_and(|ways| {
                    let on = ways.iter().find(|w| Some(w.id) == k.on);
                    on.is_some_and(Way::spent) && ways.iter().any(Way::fresh)
                })
            })
            .map(|(id, _)| *id)
            .collect();
        for id in moving {
            self.carry(id);
        }
    }

    /// A relay has so many circuits for one phone and no more. What is used up
    /// is given back as soon as all that ran on it has gone on elsewhere.
    fn close_circuits(&mut self) {
        let mut closing = Vec::new();
        for (peer, ways) in &self.ways {
            if ways.len() < 2 || !ways.iter().any(Way::spent) {
                continue;
            }
            let of = || self.sessions.values().filter(|k| k.peer == *peer);
            if of().any(|k| !k.there) {
                continue;
            }
            let last = ways.last().map(|w| w.id);
            let empty = |w: &&Way| Some(w.id) != last && !of().any(|k| k.on == Some(w.id));
            let spent = ways.iter().filter(|w| w.spent()).filter(empty);
            closing.extend(spent.map(|w| (*peer, w.id)));
        }
        for (peer, id) in closing {
            self.swarm.close_connection(id);
            self.closed(peer, id);
        }
    }

    /// A circuit that was to follow the present one is not coming.
    fn no_circuit(&mut self, peer: PeerId, connection: ConnectionId) {
        let Some(wanted) = self.wanted.get_mut(&peer) else {
            return;
        };
        let Some(at) = wanted.coming.iter().position(|(id, _)| *id == connection) else {
            return;
        };
        let (_, refused) = wanted.coming.remove(at);
        // Where another relay is known, that one is asked now. This one is
        // named again when the other phone next says where it is.
        if wanted.known.iter().any(|a| relayed(a) && *a != refused) {
            wanted.known.retain(|a| *a != refused);
        } else {
            wanted.refused = Some(Instant::now() + REFUSED);
        }
    }

    // What the network says.

    fn on_swarm(&mut self, event: SwarmEvent<NetEvent>) {
        match event {
            SwarmEvent::ExternalAddrConfirmed { .. } => self.news = true,
            SwarmEvent::NewListenAddr { address, .. } => {
                self.news = true;
                if !relayed(&address) && global(&address) {
                    // An address of its own; whether the router lets anybody
                    // in is for whoever dials it to find out. Where it lets
                    // nobody in who was not spoken to first, two that dial at
                    // the same moment have both spoken: with addresses of
                    // their own that always works, whatever the network does
                    // to the old ones.
                    let addr = &address;
                    let candidate =
                        FromSwarm::NewExternalAddrCandidate(NewExternalAddrCandidate { addr });
                    self.swarm.behaviour_mut().dcutr.on_swarm_event(candidate);
                    self.swarm.add_external_address(address);
                    self.moved = Some(Instant::now());
                }
            }
            SwarmEvent::ListenerClosed { listener_id, .. } => self.lost_relay(listener_id),
            SwarmEvent::ConnectionEstablished {
                peer_id,
                connection_id,
                endpoint,
                ..
            } => {
                let address = endpoint.get_remote_address().clone();
                let relayed = endpoint.is_relayed();
                let over = match &endpoint {
                    ConnectedPoint::Dialer { address, .. } => address,
                    ConnectedPoint::Listener { local_addr, .. } => local_addr,
                };
                let relay = over.iter().find_map(|p| match p {
                    Protocol::P2p(peer) => Some(peer),
                    _ => None,
                });
                let lent = relay.and_then(|relay| self.relays.lends.get(&relay));
                let lent = lent.copied().unwrap_or((CIRCUIT_BYTES, CIRCUIT_TIME));
                self.ways.entry(peer_id).or_default().push(Way {
                    id: connection_id,
                    relayed,
                    lent,
                    dialed: endpoint.is_dialer(),
                    address: address.clone(),
                    since: Instant::now(),
                    load: if relayed {
                        Load::of(lent.0, ASK_AT, FULL_AT)
                    } else {
                        Load::free()
                    },
                    mute: false,
                });
                self.hear();
                if endpoint.is_dialer() && !relayed {
                    self.meet(peer_id, &address);
                }
                if let Some(wanted) = self.wanted.get_mut(&peer_id) {
                    wanted.dialing = None;
                    wanted.coming.retain(|(id, _)| *id != connection_id);
                    if relayed {
                        wanted.circuits.push_back(Instant::now());
                    }
                }
                self.on_way(peer_id, relayed, endpoint.is_dialer().then_some(address));
            }
            SwarmEvent::ConnectionClosed {
                peer_id,
                connection_id,
                ..
            } => self.closed(peer_id, connection_id),
            SwarmEvent::OutgoingConnectionError {
                peer_id: Some(peer),
                connection_id,
                error,
            } => {
                self.no_circuit(peer, connection_id);
                // A try at both routers that came to nothing says nothing of
                // the phone.
                let own = self
                    .wanted
                    .get_mut(&peer)
                    .filter(|w| w.dialing.is_some_and(|(id, _)| id == connection_id));
                let Some(wanted) = own else { return };
                wanted.dialing = None;
                // Where it was tried is where it is tried again: the table
                // tells that only while a walk is under way.
                if let (true, DialError::Transport(tried)) = (wanted.known.is_empty(), &error) {
                    let tried = tried.iter().map(|(address, _)| address.clone());
                    wanted.known = tried.take(PLACES).collect();
                }
                info!("The phone {peer} does not answer: {error}");
                if self.ways.contains_key(&peer) {
                    return;
                }
                if matches!(error, DialError::NoAddresses) {
                    self.find(peer);
                } else {
                    self.failed(peer);
                }
            }
            SwarmEvent::Behaviour(event) => self.on_net(event),
            _ => {}
        }
    }

    /// A connection to a peer is over.
    fn closed(&mut self, peer: PeerId, connection: ConnectionId) {
        let Some(ways) = self.ways.get(&peer) else {
            return;
        };
        if ways.iter().all(|w| w.id == connection) {
            let of = self.sessions.iter().filter(|(_, k)| k.peer == peer);
            let of: Vec<Id> = of.map(|(id, _)| *id).collect();
            for id in of {
                self.sleeps(id);
            }
        }
        let Some(ways) = self.ways.get_mut(&peer) else {
            return;
        };
        ways.retain(|w| w.id != connection);
        if ways.is_empty() {
            self.ways.remove(&peer);
            self.no_way(peer);
        }
    }

    /// The last connection to a peer is over.
    fn no_way(&mut self, peer: PeerId) {
        self.cut = self.ways.is_empty();
        if self.is_phone(&peer) {
            info!("The way to {peer} is closed");
            let wanted = self.wanted.entry(peer).or_default();
            wanted.next = Some(Instant::now() + Duration::from_millis(500));
            wanted.fails = 0;
            // The nodes notice much later, and until then somebody else may
            // carry what goes there.
            let waits = |k: &Kept| k.peer == peer && !k.asleep;
            if self.sessions.values().any(waits) {
                pulse::tell();
            }
            // It may be elsewhere, and say so in a moment.
            let lost = self.lost();
            for (chain_id, network) in &mut self.networks {
                if lost.contains(chain_id) {
                    let looked = network.looked.map(|at| at + LOOKED);
                    let soon = (Instant::now() + LOOK).max(looked.unwrap_or(self.began));
                    network.look_next = network.look_next.min(soon);
                }
            }
        }
    }

    /// Whether the last ping on a connection was answered. One that is not,
    /// twice in a row, is dead, whatever is heard on others.
    fn pinged(&mut self, peer: PeerId, connection: ConnectionId, answered: bool) {
        if answered {
            self.hear();
        }
        let ways = self.ways.get_mut(&peer);
        let Some(way) = ways.and_then(|ways| ways.iter_mut().find(|w| w.id == connection)) else {
            return;
        };
        if !answered && way.mute {
            debug!("{peer} is not heard any more");
            self.swarm.close_connection(connection);
            self.closed(peer, connection);
            if !self.ways.contains_key(&peer) {
                if let Some(id) = self.relays.held.get(&peer).map(|(id, _)| *id) {
                    self.swarm.remove_listener(id);
                    self.lost_relay(id);
                }
            }
        } else {
            way.mute = !answered;
        }
    }

    /// There is one more connection to a peer.
    fn on_way(&mut self, peer: PeerId, relayed: bool, dialed: Option<Multiaddr>) {
        if let (Some(address), Some(wanted)) = (dialed, self.wanted.get_mut(&peer)) {
            wanted.known.retain(|a| *a != address);
            wanted.known.insert(0, address);
            wanted.known.truncate(PLACES);
            wanted.fails = 0;
            wanted.next = None;
        }
        self.greet(peer);
        if !self.is_phone(&peer) {
            return;
        }
        info!(
            "{} to the phone {peer}",
            if relayed { "A circuit" } else { "A direct way" }
        );
        self.hold(peer, true);
        // What runs over a relay moves to the direct way at once. The next
        // circuit is for what has none now, and for when this one ends.
        let ways = self.ways.get(&peer);
        let ours: Vec<Id> = self
            .sessions
            .iter()
            .filter(|(_, k)| k.ours && k.peer == peer)
            .filter(|(_, k)| {
                !relayed
                    || k.waiting
                    || !ways.is_some_and(|ways| ways.iter().any(|w| Some(w.id) == k.on))
            })
            .map(|(id, _)| *id)
            .collect();
        for id in ours {
            self.carry(id);
        }
        self.renew_circuits();
        self.tell();
    }

    /// The table would like to know everybody, and asks for that by itself. A
    /// phone looks for a few names, and pays for every stranger it asks.
    fn fill_nothing(&mut self) {
        for mut walk in self.swarm.behaviour_mut().kad.iter_queries_mut() {
            if matches!(walk.info(), kad::QueryInfo::Bootstrap { .. }) {
                walk.finish();
            }
        }
    }

    fn on_net(&mut self, event: NetEvent) {
        if matches!(event, NetEvent::Kad(_)) {
            self.fill_nothing();
        }
        match event {
            NetEvent::Identify(identify::Event::Received { peer_id, info, .. }) => {
                // Another phone tells of every relay that keeps it a place.
                if let Some(wanted) = self.wanted.get_mut(&peer_id) {
                    let places = info.listen_addrs.iter().filter(|a| relayed(a));
                    let places = places.filter_map(|a| a.clone().with_p2p(peer_id).ok());
                    wanted.says(places.collect());
                }
                if info.protocols.contains(&RELAY) && !self.relays.not.contains_key(&peer_id) {
                    let address = self
                        .ways
                        .get(&peer_id)
                        .and_then(|ways| ways.iter().find(|w| !w.relayed))
                        .map(|w| w.address.clone())
                        .into_iter()
                        .chain(info.listen_addrs)
                        .find(|a| !relayed(a) && self.dialable(a));
                    if let Some(address) = address {
                        let address: Multiaddr = address
                            .iter()
                            .filter(|p| !matches!(p, Protocol::P2p(_)))
                            .collect();
                        self.relays.may.retain(|(p, _)| *p != peer_id);
                        self.relays.may.push_front((peer_id, address));
                        self.relays.may.truncate(40);
                    }
                }
            }
            NetEvent::Relay(relay::client::Event::ReservationReqAccepted {
                relay_peer_id,
                renewal,
                limit,
            }) => {
                self.lends(
                    relay_peer_id,
                    limit.as_ref().and_then(|l| l.data_in_bytes()),
                    limit.as_ref().and_then(|l| l.duration()),
                );
                if !renewal {
                    let id = self
                        .relays
                        .asked
                        .iter()
                        .find(|(_, (peer, _, _))| *peer == relay_peer_id)
                        .map(|(id, _)| *id);
                    if let Some((id, (peer, address, _))) =
                        id.and_then(|id| self.relays.asked.remove_entry(&id))
                    {
                        self.relays.held.insert(peer, (id, address));
                        let held = self.relays.held.iter();
                        self.relays.good = held.map(|(p, (_, a))| (*p, a.clone())).collect();
                    }
                    if self.relays.more.contains(&relay_peer_id) {
                        self.news = true;
                    } else {
                        self.moved = Some(Instant::now());
                    }
                    self.asks = 0;
                    info!(
                        "Relay {relay_peer_id} keeps a place for this phone, {:.1} s after the start",
                        self.began.elapsed().as_secs_f32()
                    );
                    if self.relays.held.len() == 1 {
                        self.try_again();
                    }
                }
            }
            NetEvent::Relay(relay::client::Event::OutboundCircuitEstablished {
                relay_peer_id,
                limit,
            }) => self.lends(
                relay_peer_id,
                limit.as_ref().and_then(|l| l.data_in_bytes()),
                limit.as_ref().and_then(|l| l.duration()),
            ),
            NetEvent::Relay(_) => {}
            NetEvent::Ping(ping::Event {
                peer,
                connection,
                result,
            }) => match result {
                Ok(_) => self.pinged(peer, connection, true),
                Err(ping::Failure::Timeout) => self.pinged(peer, connection, false),
                Err(_) => {}
            },
            NetEvent::Dcutr(dcutr::Event {
                remote_peer_id,
                result,
            }) => match result {
                Ok(_) => info!("Through both routers to {remote_peer_id}"),
                Err(e) => info!("No way through the routers to {remote_peer_id}: {e}"),
            },
            NetEvent::Upnp(upnp::Event::NewExternalAddr { external_addr, .. }) => {
                info!("The router lets this phone be reached at {external_addr}");
                self.moved = Some(Instant::now());
            }
            NetEvent::Kad(kad::Event::OutboundQueryProgressed {
                id,
                result,
                step,
                stats,
            }) => {
                if self.doubt.is_some_and(|(question, _)| question == id) {
                    // With nobody to ask it says nothing.
                    if stats.num_requests() == 0 {
                        self.doubt = None;
                    } else if stats.num_successes() > 0 {
                        self.hear();
                    }
                }
                self.on_table(id, result, step.last);
            }
            NetEvent::Streams(streams::Event::Incoming {
                peer,
                connection,
                mut stream,
            }) => {
                let told = self.told.clone();
                tokio::spawn(async move {
                    if let Ok(hello) = greeting::hear(&mut stream).await {
                        let _ = told.send(Inner::Hello {
                            peer,
                            connection,
                            stream,
                            hello: Box::new(hello),
                        });
                    }
                });
            }
            NetEvent::Streams(streams::Event::Opened { ticket, stream, .. }) => {
                match self.tickets.remove(&ticket) {
                    Some(Ticket::Word(key)) => self.say_word(key, stream),
                    Some(Ticket::Greet { chain_id, peer }) => {
                        self.say_hello(chain_id, peer, stream);
                    }
                    Some(Ticket::Carry {
                        session,
                        connection,
                        kind,
                    }) => self.offer(session, connection, kind, stream),
                    Some(Ticket::Meet {
                        chain_id,
                        peer,
                        others,
                    }) => self.tell_of(chain_id, peer, &others, stream),
                    Some(Ticket::Pass {
                        session,
                        by,
                        connection,
                        kind,
                    }) => self.ask_to_pass((session, by, connection, kind), stream),
                    Some(Ticket::Passed {
                        chain_id,
                        from,
                        to,
                        stream: waits,
                        answer,
                    }) => self.pass_on((chain_id, from, to), *waits, *answer, stream),
                    None => {}
                }
            }
            NetEvent::Streams(streams::Event::Refused { ticket }) => {
                match self.tickets.remove(&ticket) {
                    Some(Ticket::Carry { session, .. }) => {
                        if let Some(kept) = self.sessions.get_mut(&session) {
                            kept.waiting = true;
                        }
                    }
                    Some(Ticket::Pass { session, by, .. }) => self.no_favour(session, by),
                    Some(Ticket::Passed { stream, answer, .. }) => {
                        tokio::spawn(greeting::refuse(*stream, *answer));
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }

    /// Whether this phone can dial an address: in a test's own small internet
    /// every address is one nobody routes.
    fn dialable(&self, address: &Multiaddr) -> bool {
        global(address) || cfg!(feature = "dev-origins")
    }

    /// What a relay said it lends itself for; none, or none of one, is no
    /// limit it knows of.
    fn lends(&mut self, relay: PeerId, bytes: Option<u64>, time: Option<Duration>) {
        self.relays.lends.insert(
            relay,
            (
                bytes.filter(|n| *n > 0).unwrap_or(CIRCUIT_BYTES),
                time.filter(|t| !t.is_zero()).unwrap_or(CIRCUIT_TIME),
            ),
        );
    }

    fn say_hello(&mut self, chain_id: u64, peer: PeerId, mut stream: Stream) {
        let Some(network) = self.networks.get(&chain_id) else {
            return;
        };
        let (secret, me, told) = (network.meet.secret, self.me, self.told.clone());
        let hello =
            Hello::new(&secret, &network.meet.key, &me, &peer).with(self.began, &network.meet.note);
        tokio::spawn(async move {
            if greeting::say(&mut stream, &hello).await.is_err() {
                return;
            }
            if let Ok(answer) = greeting::hear(&mut stream).await {
                if answer.holds(&secret, &peer, &me) {
                    let _ = told.send(Inner::Greeted {
                        chain_id,
                        peer,
                        member: answer.member,
                        said: Said::by(answer),
                    });
                }
            }
        });
    }

    /// Say on `stream` that this phone is to be found at a place.
    fn say_word(&self, key: RecordKey, stream: Stream) {
        let (me, told) = (self.me, self.told.clone());
        let places: Vec<Multiaddr> = self.swarm.external_addresses().cloned().collect();
        tokio::spawn(async move {
            if streams::leave(stream, key.as_ref(), me, &places).await {
                let _ = told.send(Inner::Kept(key));
            }
        });
    }

    /// Say on `stream` where others of a network are.
    fn tell_of(&self, chain_id: u64, peer: PeerId, others: &[Multiaddr], mut stream: Stream) {
        let Some(network) = self.networks.get(&chain_id) else {
            return;
        };
        let mut note = Vec::new();
        for count in (1..=others.len()).rev() {
            let some: Vec<String> = others[..count].iter().map(Multiaddr::to_string).collect();
            note = serde_json::to_vec(&some).unwrap_or_default();
            if note.len() <= greeting::MAX_NOTE {
                break;
            }
        }
        let hello = Hello::new(&network.meet.secret, &network.meet.key, &self.me, &peer);
        let hello = hello.about(Kind::Meet, [0; 16], 0).saying(note);
        tokio::spawn(async move {
            let _ = greeting::say(&mut stream, &hello).await;
        });
    }

    fn on_table(&mut self, id: QueryId, result: QueryResult, last: bool) {
        match result {
            QueryResult::GetProviders(Ok(kad::GetProvidersOk::FoundProviders {
                providers,
                ..
            })) => {
                if let Some(chain_id) = self.looks.get(&id).copied() {
                    self.found(chain_id, providers);
                }
            }
            QueryResult::GetClosestPeers(answer) if self.leaves.contains_key(&id) => {
                // They come together, when the walk is over.
                if let Some(key) = self.leaves.remove(&id) {
                    let (Ok(kad::GetClosestPeersOk { peers, .. })
                    | Err(kad::GetClosestPeersError::Timeout { peers, .. })) = answer;
                    self.send_word(key, peers.into_iter().map(|p| p.peer_id));
                }
            }
            QueryResult::GetClosestPeers(answer) => {
                if let Some(peer) = self.finds.get(&id).copied() {
                    let peers = match answer {
                        Ok(ok) => ok.peers,
                        Err(kad::GetClosestPeersError::Timeout { peers, .. }) => peers,
                    };
                    let addresses = peers
                        .into_iter()
                        .find(|p| p.peer_id == peer)
                        .map(|p| p.addrs)
                        .unwrap_or_default();
                    if addresses.is_empty() {
                        if last {
                            self.failed(peer);
                        }
                    } else if let Some(wanted) = self.wanted.get_mut(&peer) {
                        wanted.known = addresses;
                        self.dial(peer);
                    }
                }
            }
            _ => {}
        }
        if last {
            self.looks.remove(&id);
            self.finds.remove(&id);
            self.leaves.remove(&id);
        }
    }

    /// Where a relay keeps a place for this phone, for an invite to say: at
    /// an address of the kind every phone can dial, if there is one.
    fn place(&self) -> Option<String> {
        let places = self.relays.held.iter().filter_map(|(relay, (_, at))| {
            let at = at.clone().with(Protocol::P2p(*relay));
            let at = at.with(Protocol::P2pCircuit).with(Protocol::P2p(self.me));
            Place::read(&at.to_string())
        });
        let first = places.min_by_key(|p| (p.ip.is_ipv6(), p.relay));
        first.map(|place| place.write())
    }

    /// Let the app see what is known now.
    fn tell(&self) {
        let far = self
            .networks
            .iter()
            .map(|(chain_id, network)| {
                let phones = network
                    .linked
                    .iter()
                    .map(|(member, linked)| {
                        let best = self.best(&linked.peer);
                        Far {
                            member: *member,
                            door: linked.door.as_ref().map(|d| d.port),
                            direct: best.is_some_and(|w| !w.relayed),
                            passed: self
                                .sessions
                                .values()
                                .any(|k| k.peer == linked.peer && k.by.is_some()),
                            open: best.is_some()
                                || self
                                    .sessions
                                    .values()
                                    .any(|k| k.asleep && k.peer == linked.peer),
                            carries: self
                                .sessions
                                .values()
                                .any(|k| k.chain_id == *chain_id && k.peer == linked.peer),
                            note: linked.note.clone(),
                        }
                    })
                    .collect();
                (*chain_id, phones)
            })
            .collect();
        let reachable = self
            .swarm
            .external_addresses()
            .any(|a| !relayed(a) && global(a));
        let now = Seen {
            around: self.ways.len(),
            relays: self.relays.held.len(),
            reachable,
            place: self.place(),
            far,
        };
        let mut comes = false;
        if let Ok(mut seen) = self.app.seen.write() {
            // A way to somebody the node misses, where there was none.
            comes = now.far.iter().any(|(chain_id, phones)| {
                let before = seen.far.get(chain_id);
                let stood = |member| {
                    let mut before = before.into_iter().flatten();
                    before.any(|far: &Far| far.open && far.member == member)
                };
                let here = self.networks.get(chain_id).map(|n| &n.here);
                let is_here = |member| here.is_some_and(|here| here.contains(&member));
                let mut open = phones.iter().filter(|far| far.open);
                open.any(|far| !is_here(far.member) && !stood(far.member))
            });
            if *seen != now {
                *seen = now;
            }
        }
        if comes {
            (self.app.bell)();
        }
    }
}

/// This phone's own node, which may only just be starting.
async fn node_at(port: u16) -> Option<TcpStream> {
    for _ in 0..12 {
        if let Ok(node) = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await {
            return Some(node);
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    None
}

/// A loopback port for this phone's node: whoever connects to it comes out
/// at the node of `member`.
fn door(chain_id: u64, member: [u8; 32], told: mpsc::UnboundedSender<Inner>) -> Option<Door> {
    let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).ok()?;
    listener.set_nonblocking(true).ok()?;
    let port = listener.local_addr().ok()?.port();
    let listener = TcpListener::from_std(listener).ok()?;
    let task = tokio::spawn(async move {
        while let Ok((node, _)) = listener.accept().await {
            let knock = Inner::Knock {
                chain_id,
                member,
                node,
            };
            if told.send(knock).is_err() {
                return;
            }
        }
    });
    Some(Door { port, task })
}

fn swarm(key: identity::Keypair, dns: Vec<IpAddr>) -> Result<Swarm<Net>, String> {
    let net = |key: &identity::Keypair, relay: relay::client::Behaviour| {
        let me = key.public().to_peer_id();
        let mut table = kad::Config::new(TABLE);
        table
            .set_query_timeout(Duration::from_secs(40))
            // Word is left again when this phone has moved, not by the clock
            // of the table.
            .set_provider_publication_interval(None)
            .set_publication_interval(None)
            // A phone looks for its own few names and for nothing else.
            .set_periodic_bootstrap_interval(None)
            .set_parallelism(WALKERS)
            .set_replication_factor(KEEPERS)
            .set_kbucket_size(MINDED);
        let mut kad = kad::Behaviour::with_config(me, MemoryStore::new(me), table);
        // A phone asks the table and keeps no part of it.
        kad.set_mode(Some(kad::Mode::Client));
        Net {
            room: room::Behaviour::default(),
            identify: identify::Behaviour::new(
                identify::Config::new("ipfs/0.1.0".into(), key.public())
                    .with_agent_version("libp2p".into())
                    .with_interval(WHO_AGAIN)
                    // The addresses of the phone's own Wi-Fi are nobody's
                    // business out there.
                    .with_hide_listen_addrs(true),
            ),
            ping: ping::Behaviour::new(ping::Config::new().with_interval(PING)),
            kad,
            relay,
            dcutr: dcutr::Behaviour::new(me),
            upnp: upnp::tokio::Behaviour::default(),
            streams: streams::Behaviour::default(),
        }
    };
    let transports = libp2p::SwarmBuilder::with_existing_identity(key)
        .with_tokio()
        .with_tcp(
            tcp::Config::default().nodelay(true),
            (tls::Config::new, noise::Config::new),
            yamux::Config::default,
        )
        .map_err(|e| format!("transport: {e}"))?
        // To find out how large a packet may be takes half of what is said to
        // a stranger in all, and little is gained by it afterwards.
        .with_quic_config(|config| {
            let mut config = config.disable_path_mtu_discovery();
            config.keep_alive_interval = STANDS;
            config.max_idle_timeout = STANDS_AT_MOST;
            config
        });
    let idle = |config: libp2p::swarm::Config| {
        // Whoever opens a stream here says something on it at once, and need
        // not wait to hear that it is understood.
        config
            .with_idle_connection_timeout(IDLE)
            .with_substream_upgrade_protocol_override(upgrade::Version::V1Lazy)
    };
    macro_rules! finish {
        ($builder:expr) => {
            Ok($builder
                .with_relay_client(
                    (tls::Config::new, noise::Config::new),
                    yamux::Config::default,
                )
                .map_err(|e| format!("relay: {e}"))?
                .with_behaviour(net)
                .map_err(|e| format!("behaviour: {e}"))?
                .with_swarm_config(idle)
                .with_connection_timeout(SILENT)
                .build())
        };
    }
    if dns.is_empty() {
        // The system says which name servers it uses, or there are none and
        // only plain addresses are dialed.
        return match std::fs::metadata("/etc/resolv.conf") {
            Ok(_) => finish!(transports.with_dns().map_err(|e| format!("dns: {e}"))?),
            Err(_) => finish!(transports),
        };
    }
    let servers = dns.into_iter().map(NameServerConfig::udp_and_tcp).collect();
    let config = libp2p::dns::ResolverConfig::from_parts(None, Vec::new(), servers);
    finish!(transports.with_dns_config(config, libp2p::dns::ResolverOpts::default()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use budlum_core::crypto::primitives::KeyPair;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn key(n: u8) -> KeyPair {
        match KeyPair::from_seed(&[n; 32]) {
            Ok(key) => key,
            Err(_) => panic!("key"),
        }
    }

    /// A host that goes nowhere.
    fn host(app: Told) -> Host {
        let (_orders, taken) = mpsc::unbounded_channel();
        let nowhere = std::env::temp_dir().join("garden-host-of-a-test");
        match Host::new(nowhere, &[], Vec::new(), taken, app) {
            Ok(host) => host,
            Err(e) => panic!("{e}"),
        }
    }

    fn quiet() -> Told {
        Told {
            seen: Arc::default(),
            anew: Anew::default(),
            bell: Box::new(|| ()),
        }
    }

    /// A connection to somebody, with nothing passed on it.
    fn way(id: ConnectionId, relayed: bool) -> Way {
        let load = if relayed {
            Load::of(CIRCUIT_BYTES, ASK_AT, FULL_AT)
        } else {
            Load::free()
        };
        Way {
            id,
            relayed,
            lent: (CIRCUIT_BYTES, CIRCUIT_TIME),
            dialed: true,
            address: Multiaddr::from(Ipv4Addr::new(203, 0, 113, 9)).with(Protocol::Tcp(4001)),
            since: Instant::now(),
            load,
            mute: false,
        }
    }

    /// What a node opens to a door of this phone's.
    async fn node() -> TcpStream {
        let Ok(door) = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await else {
            panic!("loopback")
        };
        let at = door.local_addr().unwrap_or_else(|e| panic!("{e}"));
        let Ok(node) = TcpStream::connect(at).await else {
            panic!("loopback")
        };
        node
    }

    fn garden(chain_id: u64, known: Vec<String>) -> Command {
        Command::Meet(Box::new(Meet {
            most: 8,
            known,
            tells: false,
            ..Meet::of(chain_id, [1; 32], key(7), 1)
        }))
    }

    #[test]
    fn garden_place_is_another_one_in_every_watch_and_garden() {
        let now = place(&[1; 32], 150_000);
        assert_eq!(now, place(&[1; 32], 150_000));
        assert_ne!(now, place(&[1; 32], 150_001));
        assert_ne!(now, place(&[2; 32], 150_000));
        // The table takes multihashes: SHA-256, 32 bytes.
        assert_eq!(now.as_ref()[..2], [0x12, 0x20]);
        assert_eq!(now.as_ref().len(), 34);
        // Word is looked for where it is left, and for a while where it was.
        let looked = |seconds| watches(seconds, WATCH).collect::<Vec<_>>();
        let change = change(WATCH);
        assert_eq!(change, 15 * 60);
        assert_eq!(looked(150_000 * WATCH), [150_000, 149_999]);
        assert_eq!(looked(150_000 * WATCH + change - 1), [150_000, 149_999]);
        assert_eq!(looked(150_000 * WATCH + change), [150_000]);
        assert_eq!(looked(150_001 * WATCH - 1), [150_000]);
        // Where people come and go a place has another name more often.
        let busy = |seconds| watches(seconds, 600).collect::<Vec<_>>();
        assert_eq!(busy(6_000 + 59), [10, 9]);
        assert_eq!(busy(6_000 + 60), [10]);
    }

    #[test]
    fn garden_relays_are_left_alone_after_a_picture() {
        let mut wanted = Wanted::default();
        let began = Instant::now();
        for n in 0..CIRCUITS as u32 {
            assert_eq!(wanted.rest(began + Duration::from_secs(1) * n), None);
            wanted
                .circuits
                .push_back(began + Duration::from_secs(1) * n);
        }
        // From here on one after the other.
        let last = began + Duration::from_secs(1) * (CIRCUITS as u32 - 1);
        assert_eq!(wanted.rest(last), Some(last + PACE));
        assert_eq!(wanted.rest(last + PACE), None);
        let somewhere = Multiaddr::empty();
        let coming = (ConnectionId::new_unchecked(1), somewhere);
        wanted.coming.push(coming);
        assert!(wanted.rest(last + PACE).is_some());
        wanted.coming.clear();
        wanted.circuits.push_back(last + PACE);
        assert_eq!(wanted.rest(last + PACE), Some(last + PACE * 2));
        // And after a while without any, many at once again.
        assert_eq!(wanted.rest(last + CIRCUITS_IN), None);
        assert!(wanted.circuits.len() < 3);
    }

    /// Circuits are other people's: the next one is asked for in time, more of
    /// them while something large is on its way, by turns where the other
    /// phone has a place, and not at all where there is a direct way.
    #[tokio::test]
    async fn garden_circuits_are_asked_for_in_time_and_by_turns() {
        let mut host = host(quiet());
        let (her, relays) = (PeerId::random(), [PeerId::random(), PeerId::random()]);
        let at = |relay: PeerId| {
            Multiaddr::from(Ipv4Addr::new(203, 0, 113, 9))
                .with(Protocol::Tcp(4001))
                .with(Protocol::P2p(relay))
                .with(Protocol::P2pCircuit)
                .with(Protocol::P2p(her))
        };
        let circuit = |id: usize, passed: u64| {
            let circuit = way(ConnectionId::new_unchecked(id), true);
            circuit.load.add(passed as usize);
            Way {
                address: at(relays[0]),
                ..circuit
            }
        };
        host.begin(1, her, [1; 16], true, node().await);
        let wanted = host.wanted.entry(her).or_default();
        wanted.known = relays.map(at).to_vec();
        let coming = |host: &Host| host.wanted.get(&her).map_or(0, |w| w.coming.len());

        // Little has passed: the one there is will do. A third, and the next
        // one is asked for, once.
        host.ways.insert(her, vec![circuit(1, 20_000)]);
        host.renew_circuits();
        assert_eq!(coming(&host), 0);
        host.ways.insert(her, vec![circuit(1, 60_000)]);
        host.renew_circuits();
        host.renew_circuits();
        assert_eq!(coming(&host), 1);

        // The second one within a moment: more are to be ready, by turns over
        // the relays there are.
        let wanted = host.wanted.entry(her).or_default();
        wanted.circuits.extend([Instant::now(); 2]);
        host.renew_circuits();
        let asked: Vec<Multiaddr> = host.wanted[&her]
            .coming
            .iter()
            .map(|c| c.1.clone())
            .collect();
        let turns: Vec<Multiaddr> = (0..READY).map(|n| at(relays[n % 2])).collect();
        assert_eq!(asked, turns);

        // One relay refuses: the other is asked. That one too: a pause.
        let refused = host.wanted[&her].coming[1].0;
        host.no_circuit(her, refused);
        assert_eq!(host.wanted[&her].known, [at(relays[0])]);
        assert!(host.wanted[&her].refused.is_none());
        host.renew_circuits();
        assert_eq!(coming(&host), READY);
        let refused = host.wanted[&her].coming[0].0;
        host.no_circuit(her, refused);
        assert!(host.wanted[&her].refused.is_some());
        host.renew_circuits();
        assert_eq!(coming(&host), READY - 1);

        // The routers let the two through.
        let direct = Way {
            relayed: false,
            ..circuit(2, 0)
        };
        let wanted = host.wanted.entry(her).or_default();
        (wanted.refused, wanted.coming) = (None, Vec::new());
        host.ways.insert(her, vec![circuit(1, 120_000), direct]);
        host.renew_circuits();
        assert_eq!(coming(&host), 0);
        assert!(host.best(&her).is_some_and(|way| !way.relayed));
    }

    #[tokio::test]
    async fn garden_others_are_asked_when_nobody_answers() {
        let mut host = host(quiet());
        let at = |n: usize| -> Multiaddr {
            let at = format!("/ip4/203.0.113.{n}/tcp/4001");
            at.parse().unwrap_or(Multiaddr::empty())
        };
        let peers: Vec<PeerId> = (0..40).map(|_| PeerId::random()).collect();
        let full = |n: usize| at(n).with(Protocol::P2p(peers[n]));
        host.met.clear();
        host.given = vec![full(38), full(39)];
        // Nobody was met yet.
        assert_eq!(host.whom_to_ask(), [full(38), full(39)]);
        for (n, peer) in peers.iter().enumerate().take(30) {
            host.meet(*peer, &at(n));
        }
        // It answered before, and does so again.
        host.meet(peers[0], &at(0));
        assert_eq!(host.met.len(), 30);
        host.asks = 0;
        let mut asked: Vec<Multiaddr> = (18..30).map(full).collect();
        asked.remove(0);
        asked.push(full(0));
        asked.reverse();
        assert_eq!(host.whom_to_ask(), asked);
        // The first ones are gone: others, and those it was delivered with.
        let next = host.whom_to_ask();
        assert_eq!(next.len(), AT_ONCE + 2);
        assert!(asked.iter().all(|a| !next.contains(a)));
        assert!(next.contains(&full(38)) && next.contains(&full(39)));
        // Everybody has been asked before anybody is asked again.
        let last = host.whom_to_ask();
        let all: BTreeSet<_> = asked.iter().chain(&next).chain(&last).collect();
        assert_eq!(all.len(), 32);
        // What is kept for the next time ends with who answered last, and a
        // phone is not a stranger.
        for _ in 0..MET {
            host.meet(PeerId::random(), &at(7));
        }
        let friend = PeerId::random();
        host.wanted.entry(friend).or_default();
        host.meet(friend, &at(8));
        assert_eq!(host.met.len(), MET);
        assert!(host.met.iter().all(|a| named(a) != Some(friend)));
    }

    #[tokio::test]
    async fn garden_relays_are_asked_first_where_somebody_is() {
        let mut host = host(quiet());
        let at: Multiaddr = "/ip4/203.0.113.7/tcp/4001"
            .parse()
            .unwrap_or(Multiaddr::empty());
        let peers: Vec<PeerId> = (0..RELAYS + 2).map(|_| PeerId::random()).collect();
        let friend = peers[RELAYS + 1];
        assert!(host.wants_relays());
        host.relays.may = peers.iter().map(|peer| (*peer, at.clone())).collect();
        host.ways.insert(friend, Vec::new());
        assert!(!host.wants_relays());
        host.keep_relays(Instant::now());
        let asked: BTreeSet<PeerId> = host.relays.asked.values().map(|(p, _, _)| *p).collect();
        let first = peers.iter().take(RELAYS - 1).copied();
        assert_eq!(asked, first.chain([friend]).collect());
    }

    #[tokio::test]
    async fn garden_phone_that_moved_is_dialed_where_its_word_says() {
        let mut host = host(quiet());
        host.on_order(garden(1, Vec::new()));
        let her = PeerId::random();
        let at = |relay: PeerId| -> Multiaddr {
            let at = format!("/ip4/203.0.113.9/tcp/4001/p2p/{relay}/p2p-circuit/p2p/{her}");
            at.parse().unwrap_or(Multiaddr::empty())
        };
        let (before, now) = (at(PeerId::random()), at(PeerId::random()));
        let later = Instant::now() + Duration::from_secs(1_000);
        let wanted = host.wanted.entry(her).or_default();
        wanted.networks.insert(1);
        (wanted.fails, wanted.next) = (6, Some(later));
        wanted.known.push(before.clone());
        // Its word says nothing new: it is dialed when its time has come.
        let table = &mut host.swarm.behaviour_mut().kad;
        table.add_address(&her, before.clone());
        host.found(1, [her]);
        assert_eq!(host.wanted[&her].next, Some(later));
        // Another relay keeps it now.
        host.swarm
            .behaviour_mut()
            .kad
            .add_address(&her, now.clone());
        host.found(1, [her]);
        let wanted = &host.wanted[&her];
        assert!(wanted.dialing.is_some() && wanted.fails == 0);
        assert_eq!(wanted.known, [before.clone(), now.clone()]);
        // However many a stranger names, what was known stays.
        let wanted = host.wanted.entry(her).or_default();
        for _ in 0..3 {
            let many = (0..50).map(|_| at(PeerId::random())).collect();
            assert!(wanted.told(many));
        }
        assert_eq!(wanted.known.len(), 2 * PLACES);
        assert_eq!(wanted.known[..2], [before.clone(), now.clone()]);
        // What the phone says itself counts for more.
        let other = at(PeerId::random());
        wanted.says(vec![now.clone(), other.clone()]);
        assert_eq!(wanted.known, [before.clone(), now, other]);
        wanted.says(Vec::new());
        wanted.says(vec![before]);
        assert_eq!(wanted.known.len(), 1);
    }

    #[tokio::test]
    async fn garden_friend_is_looked_for_before_the_node_misses_it() {
        let mut host = host(quiet());
        host.on_order(garden(1, Vec::new()));
        let (her, stranger) = (PeerId::random(), PeerId::random());
        host.link(1, her, [9; 32], None);
        host.on_order(Command::Here {
            chain_id: 1,
            members: BTreeSet::from([[9; 32]]),
            missing: false,
            watched: false,
        });
        host.begin(1, her, [1; 16], true, node().await);
        host.ways.insert(her, Vec::new());
        host.ways.insert(stranger, Vec::new());
        let hours = Instant::now() + LOOK_MOST;
        let looks_at = |host: &mut Host, at: Instant| {
            if let Some(network) = host.networks.get_mut(&1) {
                network.look_next = at;
            }
        };
        // There is a way to her, and nobody is looked for.
        assert!(!host.wants(1, &her) && !host.wants(1, &stranger));
        looks_at(&mut host, Instant::now());
        host.look(Instant::now());
        assert!(host.looks.is_empty());
        // It ends. The node goes on as if she were there, and this phone looks
        // for her, by the name it knows or by another.
        looks_at(&mut host, hours);
        host.ways.remove(&her);
        host.no_way(her);
        assert!(host.wants(1, &her) && host.wants(1, &stranger));
        assert!(host.networks[&1].look_next <= Instant::now() + LOOK);
        looks_at(&mut host, Instant::now());
        host.look(Instant::now());
        assert!(!host.looks.is_empty());
        // Phones that come and go are not looked for more than once a minute.
        looks_at(&mut host, hours);
        host.no_way(her);
        assert!(host.networks[&1].look_next > Instant::now() + LOOK);
        assert!(host.networks[&1].look_next <= Instant::now() + LOOKED);
        // Nothing waits for her any more, and the node knows by now.
        host.sessions.clear();
        assert!(!host.wants(1, &her));
    }

    #[tokio::test]
    async fn garden_friends_are_looked_for_when_the_page_is_opened() {
        let mut host = host(quiet());
        host.on_order(garden(1, Vec::new()));
        let here = |watched| Command::Here {
            chain_id: 1,
            members: BTreeSet::new(),
            missing: true,
            watched,
        };
        let hours = Instant::now() + LOOK_MOST;
        // In the pocket for a day, and the next look is hours away.
        let mut opened = |looked: Duration| {
            host.on_order(here(false));
            if let Some(network) = host.networks.get_mut(&1) {
                network.look_every = LOOK_MOST;
                network.look_next = hours;
                network.looked = Instant::now().checked_sub(looked);
            }
            host.on_order(here(false));
            assert_eq!(host.networks[&1].look_next, hours);
            host.on_order(here(true));
            let next = host.networks[&1].look_next;
            assert_eq!(host.networks[&1].look_every, LOOK);
            // That it stays open changes nothing.
            host.on_order(here(true));
            assert_eq!(host.networks[&1].look_next, next);
            next.saturating_duration_since(Instant::now())
        };
        assert_eq!(opened(Duration::from_secs(3_600)), Duration::ZERO);
        // Opened, closed and opened: it was just looked.
        let wait = opened(Duration::from_secs(20));
        assert!(wait > Duration::from_secs(35) && wait <= Duration::from_secs(40));
    }

    #[test]
    fn garden_phone_does_not_look_for_itself() {
        let Ok(dir) = tempfile::tempdir() else {
            panic!("a folder")
        };
        let path = dir.path().join("wide").join("names.json");
        let had: Vec<PeerId> = (0..3).map(|_| PeerId::random()).collect();
        assert!(names(&path, had[0]).is_empty());
        assert_eq!(names(&path, had[1]), BTreeSet::from([had[0]]));
        assert_eq!(names(&path, had[2]), BTreeSet::from([had[0], had[1]]));
        // What it was called two watches ago nobody finds any more, but for
        // the name it had until now.
        let old = unix() - 2 * WATCH;
        let old: Vec<_> = had.iter().map(|name| (name.to_string(), old)).collect();
        assert!(std::fs::write(&path, serde_json::to_vec(&old).unwrap_or_default()).is_ok());
        let now = PeerId::random();
        assert_eq!(names(&path, now), BTreeSet::from([had[2]]));
        // A file that cannot be read is begun again.
        assert!(std::fs::write(&path, b"[").is_ok());
        assert!(names(&path, had[0]).is_empty());
        assert_eq!(names(&path, had[1]), BTreeSet::from([had[0]]));
    }

    #[tokio::test]
    async fn garden_way_that_comes_back_rings_for_whom_the_node_misses() {
        let rung = Arc::new(AtomicU64::new(0));
        let bell = rung.clone();
        let app = Told {
            seen: Arc::default(),
            anew: Anew::default(),
            bell: Box::new(move || {
                bell.fetch_add(1, Ordering::Relaxed);
            }),
        };
        let mut host = host(app);
        host.on_order(garden(1, Vec::new()));
        let (her, phone) = (key(8).public_key_bytes(), PeerId::random());
        host.link(1, phone, her, None);
        let rings = |host: &mut Host, stands: bool| {
            let before = rung.load(Ordering::Relaxed);
            if stands {
                let id = ConnectionId::new_unchecked(1);
                let way = way(id, true);
                host.ways.insert(phone, vec![way]);
            } else {
                host.ways.remove(&phone);
            }
            host.tell();
            host.tell();
            rung.load(Ordering::Relaxed) - before
        };
        // No greeting is said to a phone that is known. The node has to hear
        // of the way all the same, once.
        assert_eq!([true, false, true].map(|s| rings(&mut host, s)), [1, 0, 1]);
        // Whoever the node is connected to it does not look for.
        host.on_order(Command::Here {
            chain_id: 1,
            members: BTreeSet::from([her]),
            missing: false,
            watched: false,
        });
        assert_eq!([false, true].map(|s| rings(&mut host, s)), [0, 0]);
    }

    #[tokio::test]
    async fn garden_silent_phone_is_no_outage_until_nobody_answers() {
        let mut host = host(quiet());
        let now = Instant::now();
        let Some(before) = now.checked_sub(IN_DOUBT * 2) else {
            return;
        };
        let question = host.swarm.behaviour_mut().kad.get_closest_peers(host.me);
        let (stranger, id) = (PeerId::random(), ConnectionId::new_unchecked(1));
        let asked = |host: &mut Host, since, heard| {
            host.ways.insert(stranger, vec![way(id, false)]);
            (host.doubt, host.heard) = (Some((question, since)), heard);
            host.on_tick();
            (host.ways.is_empty(), host.doubt.is_some())
        };
        // The answer may still come, it came from somebody, and it did not.
        assert_eq!(asked(&mut host, now, before), (false, true));
        assert_eq!(asked(&mut host, before, now), (false, false));
        assert_eq!(asked(&mut host, before, before), (true, false));
        // Whoever has just been heard is not asked.
        host.hear();
        host.doubt();
        assert!(host.doubt.is_none());
        host.heard = before;
        host.doubt();
        assert!(host.doubt.is_some());
        // Nobody is waited for who is not there.
        host.ways.clear();
        host.on_tick();
        assert!(host.doubt.is_none());
        // For a while nothing at all is heard of the strangers here, and that
        // is a reason to ask and none to go.
        let Some(quiet) = now.checked_sub(SILENCE + IN_DOUBT) else {
            return;
        };
        host.ways.insert(stranger, vec![way(id, false)]);
        host.heard = quiet;
        host.on_tick();
        assert!(host.doubt.is_some() && !host.ways.is_empty());
    }

    /// A phone that cannot be reached is one the node hears so of at once,
    /// unless a friend passes on what is for it.
    #[tokio::test]
    async fn garden_friend_leads_to_whom_nothing_else_does() {
        let mut host = host(quiet());
        let mut order = garden(1, Vec::new());
        if let Command::Meet(meet) = &mut order {
            (meet.most, meet.tells) = (usize::MAX, true);
        }
        host.on_order(order);
        let (her, friend) = (PeerId::random(), PeerId::random());
        host.link(1, her, [9; 32], None);
        host.link(1, friend, [8; 32], None);
        host.wanted.entry(her).or_default().fails = IN_VAIN;
        for leads in [false, true] {
            if leads {
                let way = way(ConnectionId::new_unchecked(1), false);
                host.ways.insert(friend, vec![way]);
            }
            host.on_inner(Inner::Knock {
                chain_id: 1,
                member: [9; 32],
                node: node().await,
            });
            assert_eq!(host.sessions.len(), usize::from(leads));
        }
    }

    /// What is heard in between does not bring the next tick forward, nor put
    /// it off, however often it comes.
    #[tokio::test]
    async fn garden_what_has_no_time_of_its_own_comes_with_the_minute() {
        let mut host = host(quiet());
        let id = ConnectionId::new_unchecked(1);
        host.ways.insert(PeerId::random(), vec![way(id, false)]);
        for _ in 0..RELAYS {
            let held = (ListenerId::next(), Multiaddr::empty());
            host.relays.held.insert(PeerId::random(), held);
        }
        let now = Instant::now();
        let Some(ticked) = now.checked_sub(Duration::from_secs(25)) else {
            return;
        };
        let minute = now + Duration::from_millis(900);
        for _ in 0..3 {
            assert_eq!(host.rests_until(ticked, minute), minute);
        }
        // It moved, and has not said so: that is due until a tick was there.
        host.moved = Some(ticked);
        assert_eq!(host.rests_until(ticked, minute), ticked + MOVED);
        assert_eq!(host.rests_until(now, minute), minute);
    }

    #[tokio::test]
    async fn garden_phone_under_a_new_name_leaves_nothing_behind() {
        let (anew, rung) = (Anew::default(), Arc::new(AtomicU64::new(0)));
        let bell = rung.clone();
        let app = Told {
            seen: Arc::default(),
            anew: anew.clone(),
            bell: Box::new(move || {
                bell.fetch_add(1, Ordering::Relaxed);
            }),
        };
        let mut host = host(app);
        for chain_id in [1, 2] {
            host.on_order(garden(chain_id, Vec::new()));
        }
        let her = key(8).public_key_bytes();
        let (former, now) = (PeerId::random(), PeerId::random());
        let said = || {
            Some(Said {
                note: Vec::new(),
                here: Instant::now(),
            })
        };
        let Ok(node) = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await else {
            panic!("loopback")
        };
        for chain_id in [1, 2] {
            host.link(chain_id, former, her, said());
            let Ok(to) = node.local_addr() else {
                panic!("loopback")
            };
            let Ok(node) = TcpStream::connect(to).await else {
                panic!("loopback")
            };
            host.begin(chain_id, former, [chain_id as u8; 16], false, node);
        }
        // Whoever is met rings; the same phone again does not.
        host.link(1, former, her, said());
        assert_eq!(rung.load(Ordering::Relaxed), 2);
        assert_eq!(host.sessions.len(), 2);
        // Under its new name it says so in one network and then in the other.
        host.link(1, now, her, said());
        assert_eq!(host.sessions.keys().collect::<Vec<_>>(), [&[2; 16]]);
        assert!(host.is_phone(&former));
        // There a session of its is here before the greeting: what ran to
        // the former name is over once that says since when it is former.
        host.link(2, now, her, None);
        assert_eq!(host.sessions.len(), 1);
        assert_eq!(anew.lock().map(|anew| anew.len()).ok(), Some(1));
        host.link(2, now, her, said());
        assert!(host.sessions.is_empty() && !host.is_phone(&former));
        // The word it left under the former one is followed no more, whatever
        // comes of a dial that was on its way.
        host.found(1, [former]);
        host.failed(former);
        host.back();
        assert!(host.wanted.get(&former).is_some_and(|w| w.next.is_none()));
        // The phone itself is never given up. It is dialed less and less
        // often, and at once when this one was the one that was away.
        for _ in 0..40 {
            host.failed(now);
        }
        let next = |host: &Host| host.wanted.get(&now).and_then(|w| w.next);
        let soon = Instant::now() + Duration::from_secs(1);
        assert!(next(&host).is_some_and(|at| at > soon && at < soon + Duration::from_secs(300)));
        host.back();
        assert!(next(&host).is_some_and(|at| at < soon));
        assert_eq!(rung.load(Ordering::Relaxed), 4);
        let anew: Vec<_> = match anew.lock() {
            Ok(anew) => anew.keys().copied().collect(),
            Err(_) => panic!("anew"),
        };
        assert_eq!(anew, [(1, her), (2, her)]);
    }

    #[tokio::test]
    async fn garden_silence_ends_what_only_seems_to_stand() {
        let mut host = host(quiet());
        let at = |n: u8| -> Multiaddr {
            Multiaddr::from(Ipv4Addr::new(203, 0, 113, n)).with(Protocol::Tcp(4001))
        };
        let way = |id: usize| Way {
            id: ConnectionId::new_unchecked(id),
            relayed: false,
            lent: (CIRCUIT_BYTES, CIRCUIT_TIME),
            dialed: true,
            address: at(id as u8),
            since: Instant::now(),
            load: Load::free(),
            mute: false,
        };
        let (kept, other, no) = (PeerId::random(), PeerId::random(), PeerId::random());
        for (n, peer) in [(1, kept), (2, other)] {
            host.ways.insert(peer, vec![way(n)]);
        }
        host.relays.held.insert(kept, (ListenerId::next(), at(1)));
        host.relays.good.push((kept, at(1)));
        host.relays.more.insert(kept);
        let last: Vec<PeerId> = (0..RELAYS - 1).map(|_| PeerId::random()).collect();
        host.relays.may.push_back((other, at(2)));
        let more = last.iter().map(|peer| (*peer, at(3)));
        host.relays.may.extend(more.chain([(no, at(4))]));
        host.relays.not.insert(no, Instant::now() + NOT_AGAIN);

        // One ping that is lost says nothing, and two of them that this one
        // connection is dead.
        let two = ConnectionId::new_unchecked(2);
        for (answered, there) in [(false, true), (true, true), (false, true), (false, false)] {
            host.pinged(other, two, answered);
            assert_eq!(host.ways.contains_key(&other), there);
        }
        assert!(!host.cut && host.relays.held.contains_key(&kept));

        // Nobody at all for longer than an answer takes: what stands is let
        // go, and nobody is taken for a relay that refused.
        let Some(long_ago) = Instant::now().checked_sub(SILENCE * 2) else {
            return;
        };
        host.heard = long_ago;
        host.on_tick();
        assert!(host.cut && host.ways.is_empty() && host.relays.held.is_empty());
        assert!(host.relays.more.is_empty());
        assert!(host.relays.asked.is_empty() && host.relays.may.len() == RELAYS + 1);

        // Somebody is there again: the relay that kept a place is asked before
        // any other, and whoever did not answer meanwhile is dialed at once.
        let phone = PeerId::random();
        host.wanted.entry(phone).or_default().fails = 7;
        host.hear();
        assert!(!host.cut && host.relays.not.is_empty());
        let asked: BTreeSet<PeerId> = host.relays.asked.values().map(|(p, _, _)| *p).collect();
        let first = last.iter().take(RELAYS - 2).copied();
        assert_eq!(asked, first.chain([kept, other]).collect());
        assert_eq!(host.relays.may.len(), 2);
        assert!(host
            .wanted
            .get(&phone)
            .is_some_and(|w| w.fails == 0 && w.next.is_some()));
    }

    #[tokio::test]
    async fn garden_invite_leads_to_the_phone_that_gave_it() {
        // One phone has a place at two relays, and names the one that phones
        // without IPv6 can dial too.
        let mut hers = host(quiet());
        assert_eq!(hers.place(), None);
        for (address, relay) in [
            ("/ip6/2a02:ff0::1/udp/4001/quic-v1", PeerId::random()),
            (
                "/ip4/203.0.113.9/udp/4001/quic-v1",
                identity::Keypair::generate_ed25519().public().into(),
            ),
        ] {
            let Ok(address) = address.parse() else {
                panic!("{address}")
            };
            let held = &mut hers.relays.held;
            held.insert(relay, (ListenerId::next(), address));
        }
        let place = hers.place().unwrap_or_default();
        assert!(place.starts_with("/ip4/203.0.113.9/udp/4001/quic-v1/p2p/12D3KooW"));
        assert!(place.ends_with(&format!("/p2p-circuit/p2p/{}", hers.me)));

        // The other dials it there, and looks for no word of it first. What
        // names nobody, or itself, is nothing to dial.
        let mut his = host(quiet());
        let own = place.replace(&hers.me.to_string(), &his.me.to_string());
        let near =
            "/ip4/192.168.1.20/tcp/47630/p2p/12D3KooWRwcJjzcbrb6qHqhDYPWjhXsz5yQbaL4sCS6LAgjaQdVp";
        let known = [&place, &own, near, "somewhere"].map(String::from);
        his.on_order(garden(1, known.to_vec()));
        assert_eq!(his.wanted.keys().collect::<Vec<_>>(), [&hers.me]);
        assert!(his.wanted.values().all(|w| w.dialing.is_some()));
        assert!(his.looks.is_empty());
    }

    #[test]
    fn garden_only_routed_addresses_are_left_word_of() {
        let ok = |a: &str| a.parse().is_ok_and(|a: Multiaddr| global(&a));
        assert!(ok("/ip4/81.2.69.142/udp/4001/quic-v1"));
        assert!(ok("/ip6/2a02:ff0::1/tcp/4001"));
        for not in [
            "/ip4/192.168.1.20/tcp/4001",
            "/ip4/100.72.1.2/tcp/4001",
            "/ip4/127.0.0.1/tcp/4001",
            "/ip6/fe80::1/tcp/4001",
            "/ip6/fd00::1/tcp/4001",
            "/dns4/example.com/tcp/4001",
        ] {
            assert!(!ok(not), "{not}");
        }
    }
}
