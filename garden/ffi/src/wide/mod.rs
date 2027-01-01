//! How the phones of a garden meet when they are not on one Wi-Fi.
//!
//! A garden's node finds the others on its own network by itself. Two phones
//! behind two routers see nothing of each other, and no server of anybody's
//! introduces them: they meet in the open network libp2p programs share, the
//! way two people who do not know each other's address agree on a place.
//!
//! * **The place.** Everyone in a garden can work out one name for the day
//!   from the garden's own secret. A phone writes under it, in the network's
//!   distributed table, where it can be reached now; the others look there.
//!   To everybody else the name is 32 random bytes, and tomorrow it is
//!   another one.
//! * **The way.** A phone whose router lets it be reached is dialed
//!   directly. Otherwise the two begin over a relay, any of the many the
//!   network has, and use it to open a direct way through both routers at
//!   once. Where that cannot be done, a phone of the same garden that both
//!   have a direct way to passes on what goes between them, for as long as it
//!   takes; and where there is none they go on over relays, one circuit after
//!   the other.
//! * **Who is there.** Whoever has met two phones of a garden tells each of
//!   them where the other is: two that came at the same moment need not find
//!   each other's word first.
//! * **What travels.** The two nodes' own connection, encrypted from end to
//!   end with the members' keys. Whoever passes it on sees its size.
//!
//! Which computers a phone asks first is a file beside the app
//! (`meeting.json`) and not a line of this code; after the first day the
//! phone knows enough others by itself and asks those.

mod greeting;
mod host;
mod room;
mod session;
mod streams;

use std::collections::{BTreeMap, BTreeSet};
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, RwLock};
use std::time::{Duration, Instant};

use budlum_core::crypto::primitives::KeyPair;
use tokio::sync::mpsc;

pub use greeting::MAX_NOTE;

/// What a phone does at a place.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Part {
    /// It says there where it is, and looks who else has. So those do who
    /// have something in common.
    #[default]
    Both,
    /// It only says where it is, for whoever looks for it.
    Host,
    /// It only looks for whoever is at home there. That it came is known to
    /// nobody else.
    Guest,
}

/// How long a place has one name, in seconds, where nothing says otherwise: a
/// name of a phone that has moved on since stands there until then.
pub const WATCH: u64 = 3 * 60 * 60;

/// One network this phone wants to be met in.
#[derive(Clone)]
pub struct Meet {
    /// Its chain id.
    pub chain_id: u64,
    /// What everyone in it knows, and nobody else.
    pub secret: [u8; 32],
    /// This phone's member key in it.
    pub key: KeyPair,
    /// Where this phone's node of it listens.
    pub port: u16,
    /// The most phones to hold a way to; a garden wants everybody.
    pub most: usize,
    /// What the others are told of this phone when they meet it.
    pub note: Vec<u8>,
    /// Where one of the others said it is, when it invited this phone.
    pub known: Vec<String>,
    /// What this phone does there.
    pub part: Part,
    /// How long the place keeps its name ([`WATCH`]): where people come and go
    /// it is a short time, or the names of those who have gone fill it.
    pub watch: u64,
    /// Whoever has met two of them tells each where the other is.
    pub tells: bool,
    /// So many phones are let in by this one. Whoever comes after that finds
    /// the others there.
    pub room: usize,
}

impl Meet {
    /// Everybody of one chain this phone keeps with them.
    #[must_use]
    pub fn of(chain_id: u64, secret: [u8; 32], key: KeyPair, port: u16) -> Self {
        Self {
            chain_id,
            secret,
            key,
            port,
            most: usize::MAX,
            note: Vec::new(),
            known: Vec::new(),
            part: Part::Both,
            watch: WATCH,
            tells: true,
            room: usize::MAX,
        }
    }
}

/// Another phone, as this one reaches it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Far {
    /// The member it is.
    pub member: [u8; 32],
    /// The loopback port the node dials to come out at that phone's node,
    /// when dialing is this phone's part.
    pub door: Option<u16>,
    /// Whether the way there is direct and not over a relay.
    pub direct: bool,
    /// Whether a friend's phone passes on what goes there.
    pub passed: bool,
    /// Whether there is a way there now.
    pub open: bool,
    /// Whether the two nodes are connected over it.
    pub carries: bool,
    /// What it said of itself.
    pub note: Vec<u8>,
}

/// What this module knows at the moment.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Seen {
    /// Peers of the open network it is connected to.
    pub around: usize,
    /// Relays that keep a place for this phone.
    pub relays: usize,
    /// The router lets this phone be reached from outside.
    pub reachable: bool,
    /// Where one of them keeps it, for whoever is to come here now.
    pub place: Option<String>,
    /// The other phones, by network.
    pub far: BTreeMap<u64, Vec<Far>>,
}

/// Rings when there is something to look after.
pub type Bell = Box<dyn Fn() + Send>;

/// What the rest of the app tells the host.
enum Command {
    Meet(Box<Meet>),
    Leave(u64),
    Note(u64, Vec<u8>),
    Here {
        chain_id: u64,
        members: BTreeSet<[u8; 32]>,
        missing: bool,
        watched: bool,
    },
    Stop {
        farewell: bool,
    },
}

/// Where to begin, as the file beside the app says.
#[derive(Debug, Clone, Default, serde::Deserialize, PartialEq, Eq)]
pub struct Meeting {
    /// Addresses of computers of the open network to ask first.
    #[serde(default)]
    pub first: Vec<String>,
}

impl Meeting {
    /// Read the file.
    ///
    /// # Errors
    ///
    /// When it is not one, or an address in it names no peer.
    pub fn parse(text: &str) -> Result<Self, String> {
        let meeting: Self = serde_json::from_str(text).map_err(|e| format!("meeting: {e}"))?;
        for address in &meeting.first {
            let read: libp2p::Multiaddr = address
                .parse()
                .map_err(|e| format!("meeting: {address}: {e}"))?;
            if host::named(&read).is_none() {
                return Err(format!("meeting: {address} names no peer"));
            }
        }
        Ok(meeting)
    }
}

/// The members, by network, whose phones have greeted under a new name since
/// somebody last asked, and since when they have been where they are.
type Anew = Arc<Mutex<BTreeMap<(u64, [u8; 32]), Instant>>>;

/// The phone in the open network, while it is there.
pub struct Wide {
    commands: mpsc::UnboundedSender<Command>,
    seen: Arc<RwLock<Seen>>,
    anew: Anew,
    /// Who was said to be here last, by network: the host is not woken to
    /// hear the same again.
    said: Mutex<BTreeMap<u64, Said>>,
    thread: Mutex<Option<std::thread::JoinHandle<()>>>,
}

/// The members a node is connected to, whether it misses somebody, and
/// whether anybody looks.
type Said = (BTreeSet<[u8; 32]>, bool, bool);

impl Wide {
    /// Go there. `dir` keeps the addresses of others for the next time, and
    /// `dns` are the name servers of the network the phone is on, for a
    /// system that keeps them to itself. `bell` rings when a phone was met.
    ///
    /// # Errors
    ///
    /// When no runtime or socket can be had.
    pub fn start(
        dir: PathBuf,
        meeting: &Meeting,
        dns: Vec<IpAddr>,
        bell: Bell,
    ) -> Result<Self, String> {
        let (commands, orders) = mpsc::unbounded_channel();
        let seen = Arc::new(RwLock::new(Seen::default()));
        let anew = Anew::default();
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(1)
            .thread_name("garden-wide")
            .enable_all()
            .build()
            .map_err(|e| format!("runtime: {e}"))?;
        let host = {
            let _here = runtime.enter();
            let told = host::Told {
                seen: seen.clone(),
                anew: anew.clone(),
                bell,
            };
            host::Host::new(dir, &meeting.first, dns, orders, told)?
        };
        let thread = std::thread::Builder::new()
            .name("garden-wide".into())
            .spawn(move || {
                runtime.block_on(host.run());
                runtime.shutdown_timeout(Duration::from_secs(2));
            })
            .map_err(|e| format!("thread: {e}"))?;
        Ok(Self {
            commands,
            seen,
            anew,
            said: Mutex::default(),
            thread: Mutex::new(Some(thread)),
        })
    }

    /// Be met in this network from now on.
    pub fn meet(&self, meet: Meet) {
        // Nobody else says in between who is here: the host would not know yet
        // where that is, and would never hear it again.
        let mut said = self.said();
        said.remove(&meet.chain_id);
        let _ = self.commands.send(Command::Meet(Box::new(meet)));
    }

    /// Not in this one any more.
    pub fn leave(&self, chain_id: u64) {
        let mut said = self.said();
        said.remove(&chain_id);
        let _ = self.commands.send(Command::Leave(chain_id));
    }

    /// Tell the others of a network something new of this phone.
    pub fn note(&self, chain_id: u64, note: Vec<u8>) {
        let _ = self.commands.send(Command::Note(chain_id, note));
    }

    /// Who this phone's node of a network is connected to by now, by
    /// whatever way, whether it still misses somebody, and whether anybody
    /// has the page open to see them.
    pub fn here(&self, chain_id: u64, members: BTreeSet<[u8; 32]>, missing: bool, watched: bool) {
        let now = (members.clone(), missing, watched);
        let mut said = self.said();
        if said.get(&chain_id) == Some(&now) {
            return;
        }
        said.insert(chain_id, now);
        let _ = self.commands.send(Command::Here {
            chain_id,
            members,
            missing,
            watched,
        });
    }

    fn said(&self) -> MutexGuard<'_, BTreeMap<u64, Said>> {
        self.said.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What is known at the moment.
    #[must_use]
    pub fn seen(&self) -> Seen {
        self.seen.read().map(|s| s.clone()).unwrap_or_default()
    }

    /// The members of a network whose phones have greeted under a new name
    /// since the last time this was asked: they were started again, or are on
    /// another network now. And since when.
    #[must_use]
    pub fn anew(&self, chain_id: u64) -> Vec<([u8; 32], Instant)> {
        let mut of = Vec::new();
        if let Ok(mut anew) = self.anew.lock() {
            anew.retain(|(network, member), since| {
                if *network == chain_id {
                    of.push((*member, *since));
                }
                *network != chain_id
            });
        }
        of
    }

    /// Leave the open network: with a farewell once this phone's nodes have
    /// stopped, and without one when the network has already gone.
    pub fn stop(&self, farewell: bool) {
        let _ = self.commands.send(Command::Stop { farewell });
        let thread = self.thread.lock().ok().and_then(|mut t| t.take());
        if let Some(thread) = thread {
            let _ = thread.join();
        }
    }
}

impl Drop for Wide {
    fn drop(&mut self) {
        self.stop(false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_meeting_file_names_peers() {
        let good = r#"{"first":["/ip4/203.0.113.9/tcp/4001/p2p/12D3KooWRwcJjzcbrb6qHqhDYPWjhXsz5yQbaL4sCS6LAgjaQdVp"]}"#;
        assert_eq!(Meeting::parse(good).map(|m| m.first.len()), Ok(1));
        assert!(Meeting::parse(r#"{"first":["/ip4/203.0.113.9/tcp/4001"]}"#).is_err());
        assert!(Meeting::parse(r#"{"first":["away.example"]}"#).is_err());
        assert_eq!(Meeting::parse("{}"), Ok(Meeting::default()));
    }
}
