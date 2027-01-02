//! The ways between this phone's nodes and those of the other phones.
//!
//! On one Wi-Fi the nodes find each other by themselves. For whoever they do
//! not find there, [`crate::wide`] has met the phone in the open network and
//! holds a door: a loopback port that comes out at that phone's node. What is
//! left to do is said here, every few seconds: which members the node is
//! connected to, whom it still misses, and which door it should try.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use budlum_core::garden::pulse;
use serde_json::{json, Value};

use crate::rest::Looks;
use crate::rpc::Rpc;
use crate::wide::{Far, Seen, Wide};

/// What wakes the thread that looks after the ways: somebody was met, or this
/// phone moved. A thread that is unparked while it waits for a node's answer
/// has used that up when it comes to its pause. This is heard there.
#[derive(Default)]
pub struct Ring(AtomicBool);

impl Ring {
    pub fn ring(&self) {
        self.0.store(true, Ordering::SeqCst);
        pulse::tell();
    }

    /// Wait until it rings, or for as long as `looks` waits that come every
    /// `pace`, and after `rest` while nothing goes on. That it rang since the
    /// last wait counts.
    pub fn wait(&self, looks: &mut Looks, pace: Duration, rest: Duration) {
        looks.wait(SOON, pace, rest, &|| self.0.load(Ordering::SeqCst));
        self.0.store(false, Ordering::SeqCst);
    }
}

/// How soon after a look comes the next one when something has happened in a
/// node: a member came or went.
const SOON: Duration = Duration::from_secs(1);

/// How a member's phone is reached.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Way {
    /// On the network this phone is on too.
    Near,
    /// Over the internet, from phone to phone.
    Direct,
    /// Over the internet, passed on by a relay that cannot read it.
    Relay,
}

impl Way {
    /// The code the page has words for.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Near => "near",
            Self::Direct => "direct",
            Self::Relay => "relay",
        }
    }
}

/// One of this phone's nodes.
pub struct Node<'a> {
    pub chain_id: u64,
    pub operator: &'a Rpc,
    /// The members it knows, this phone's own among them.
    pub members: &'a [[u8; 32]],
    pub me: [u8; 32],
    /// How many of the others it wants to be connected to.
    pub enough: usize,
    /// Whether the page is open, and somebody sees who is there.
    pub watched: bool,
    /// When this phone came into another network, if it has since the last
    /// look.
    pub moved: Option<Instant>,
}

/// How long the node has to close what it is told to.
const CLOSING: Duration = Duration::from_millis(150);
/// A phone hears of its new network a moment after it is in it.
const LATE: Duration = Duration::from_secs(1);

/// What one look found.
#[derive(Debug, Clone, Default)]
pub struct Tended {
    /// Who the node is connected to: members and phones that are on their
    /// way in.
    pub connected: BTreeSet<[u8; 32]>,
    /// How, by member.
    pub ways: BTreeMap<[u8; 32], Way>,
    /// The phones met in this network.
    pub far: Vec<Far>,
}

/// The peers a node is connected to, by name.
fn peers(operator: &Rpc) -> Option<BTreeSet<String>> {
    let info = operator.call_sync("bud_nodeInfo", json!([])).ok()?;
    serde_json::from_value(info.get("peers").cloned().unwrap_or(Value::Null)).ok()
}

/// The most phones a node is led to by this app, whoever wants to have them: it
/// takes no more than fifty, and some come by themselves.
const MOST: usize = 42;

/// Lead a node to phones met at one of the places out on the land, the first of
/// them first, until `enough` of them are there. Who of them is now.
pub fn lead(
    wide: &Wide,
    operator: &Rpc,
    number: u64,
    whom: &[Far],
    enough: usize,
    connected: &BTreeSet<[u8; 32]>,
) -> BTreeSet<[u8; 32]> {
    // Whoever was started again is not where the node still has them.
    for (member, since) in wide.anew(number) {
        let before = u64::try_from((since.elapsed() + LATE).as_millis()).unwrap_or(u64::MAX);
        if let Some(peer) = crate::peers::peer_id(&member) {
            let _ = operator.call_sync("bud_adminDropPeer", json!([peer, before]));
        }
    }
    let here = whom.iter().map(|f| f.member);
    let here: BTreeSet<[u8; 32]> = here.filter(|m| connected.contains(m)).collect();
    let mut room = enough
        .saturating_sub(here.len())
        .min(MOST.saturating_sub(connected.len()));
    for far in whom.iter().take(enough) {
        let (Some(port), Some(peer)) = (far.door, crate::peers::peer_id(&far.member)) else {
            continue;
        };
        if room == 0 {
            break;
        }
        if !here.contains(&far.member) {
            room -= 1;
            let door = format!("/ip4/127.0.0.1/tcp/{port}/p2p/{peer}");
            let _ = operator.call_sync("bud_adminDialPeer", json!([door]));
        }
    }
    here
}

/// Close what stands to phones that are no longer where it leads: what is
/// from before a phone came where it is now, be it this one or the other. A
/// phone that walks out of the Wi-Fi says no goodbye. For the node it is here
/// until its pings go unanswered, and is dialed nowhere else meanwhile.
fn hang_up(
    wide: Option<&Wide>,
    node: &Node<'_>,
    peers: BTreeSet<String>,
) -> Option<BTreeSet<String>> {
    let anew = wide.map(|w| w.anew(node.chain_id)).unwrap_or_default();
    let mut since: BTreeMap<String, Instant> = anew
        .into_iter()
        .filter_map(|(member, since)| Some((crate::peers::peer_id(&member)?, since)))
        .collect();
    if let Some(moved) = node.moved {
        since.extend(peers.iter().map(|peer| (peer.clone(), moved)));
        // Whoever is not connected is looked for near by again, and at once.
        if node.enough == usize::MAX {
            let members = node.members.iter().filter(|m| **m != node.me);
            since.extend(members.filter_map(|m| Some((crate::peers::peer_id(m)?, moved))));
        }
    }
    let mut closed = 0;
    for (peer, since) in since {
        let before = u64::try_from((since.elapsed() + LATE).as_millis()).unwrap_or(u64::MAX);
        let done = node
            .operator
            .call_sync("bud_adminDropPeer", json!([peer, before]));
        closed += done.map_or(0, |done| done["closed"].as_u64().unwrap_or(0));
    }
    if closed == 0 {
        return Some(peers);
    }
    std::thread::sleep(CLOSING);
    self::peers(node.operator)
}

/// Look after the ways of one node.
pub fn tend(wide: Option<&Wide>, seen: &Seen, node: &Node<'_>) -> Tended {
    let far = seen.far.get(&node.chain_id).cloned().unwrap_or_default();
    let Some(peers) = peers(node.operator).and_then(|peers| hang_up(wide, node, peers)) else {
        return Tended {
            far,
            ..Tended::default()
        };
    };
    let is_here =
        |member: &[u8; 32]| crate::peers::peer_id(member).is_some_and(|peer| peers.contains(&peer));
    let connected: BTreeSet<[u8; 32]> = node
        .members
        .iter()
        .copied()
        .chain(far.iter().map(|f| f.member))
        .filter(|m| *m != node.me && is_here(m))
        .collect();
    let others = node.members.iter().filter(|m| **m != node.me).count();
    // Whoever is only being let in knows no member yet, and looks for one.
    let wanted = others.clamp(1, node.enough.max(1));
    if let Some(wide) = wide {
        let missing = connected.len() < wanted;
        wide.here(node.chain_id, connected.clone(), missing, node.watched);
    }
    for door in far
        .iter()
        .filter(|f| f.open && !connected.contains(&f.member))
    {
        if connected.len() >= node.enough {
            break;
        }
        let (Some(port), Some(peer)) = (door.door, crate::peers::peer_id(&door.member)) else {
            continue;
        };
        let _ = node.operator.call_sync(
            "bud_adminDialPeer",
            json!([format!("/ip4/127.0.0.1/tcp/{port}/p2p/{peer}")]),
        );
    }
    // What carries a connection may have come while the node was asked.
    let now = wide.and_then(|w| w.seen().far.remove(&node.chain_id));
    let now = now.as_ref().unwrap_or(&far);
    let ways = connected
        .iter()
        .map(|member| {
            let way = match now.iter().find(|f| f.member == *member && f.carries) {
                Some(f) if f.direct => Way::Direct,
                Some(_) => Way::Relay,
                None => Way::Near,
            };
            (*member, way)
        })
        .collect();
    Tended {
        connected,
        ways,
        far,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_ring_is_heard_at_the_next_pause() {
        let ring = std::sync::Arc::new(Ring::default());
        let long = Duration::from_secs(20);
        let mut looks = Looks::default();
        let mut took = |ring: &Ring, long| {
            let began = Instant::now();
            ring.wait(&mut looks, long, long);
            began.elapsed()
        };
        // It rang while the thread was busy elsewhere, and more than once.
        ring.ring();
        ring.ring();
        assert!(took(&ring, long) < Duration::from_secs(5));
        // Once is once.
        let short = Duration::from_millis(30);
        assert!(took(&ring, short) >= short);
        let other = ring.clone();
        let rings = std::thread::spawn(move || {
            std::thread::sleep(short);
            other.ring();
        });
        assert!(took(&ring, long) < Duration::from_secs(5));
        assert!(rings.join().is_ok());
    }
}
