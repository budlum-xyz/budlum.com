//! The ways between this phone's nodes and those of the other phones.
//!
//! On one Wi-Fi the nodes find each other by themselves. For whoever they do
//! not find there, [`crate::wide`] has met the phone in the open network and
//! holds a door: a loopback port that comes out at that phone's node. What is
//! left to do is said here, every few seconds: which members the node is
//! connected to, whom it still misses, and which door it should try.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

use crate::rpc::Rpc;
use crate::wide::{Far, Seen, Wide};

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
}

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

/// Look after the ways of one node.
pub fn tend(wide: Option<&Wide>, seen: &Seen, node: &Node<'_>) -> Tended {
    let far = seen.far.get(&node.chain_id).cloned().unwrap_or_default();
    let Some(peers) = peers(node.operator) else {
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
        wide.here(node.chain_id, connected.clone(), connected.len() < wanted);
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
    let ways = connected
        .iter()
        .map(|member| {
            let way = match far.iter().find(|f| f.member == *member && f.carries) {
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
