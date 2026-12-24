//! Where this phone can be reached, for the invites it signs.
//!
//! A garden has no server that introduces its members. An invite carries the
//! inviter's own addresses, and on one Wi-Fi the phones find each other by
//! themselves (mDNS). The peer name in every address is the inviter's
//! account key: a garden member's node is the peer its address names, so
//! nobody else can answer there.
//!
//! For somebody who is not on that Wi-Fi it carries one more: the place a
//! relay of the open network keeps for the inviter's phone at the moment.
//! Whoever opens the invite there and then needs no other word of it. Later
//! the phone has another name out there, and is looked for by the garden's.

use std::net::IpAddr;
use std::path::Path;
use std::time::Duration;

use budlum_core::garden::invite::{MAX_PEERS, MAX_PEER_BYTES};

/// The peer name of the member `address`.
#[must_use]
pub fn peer_id(address: &[u8; 32]) -> Option<String> {
    budlum_core::network::bud_protocol::ed25519_key_to_peer_id(address)
        .ok()
        .map(|p| p.to_string())
}

/// Every address of this phone another phone could reach it at, best first:
/// the local network, then addresses the internet can route.
#[must_use]
pub fn addresses() -> Vec<IpAddr> {
    let mut found: Vec<IpAddr> = if_addrs::get_if_addrs()
        .map(|all| all.into_iter().map(|i| i.ip()).collect())
        .unwrap_or_default();
    found.retain(reachable);
    found.sort_by_key(|ip| (rank(ip), *ip));
    found.dedup();
    found
}

fn reachable(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => !(v4.is_loopback() || v4.is_link_local() || v4.is_unspecified()),
        // Link-local and unique-local addresses name nothing past one cable.
        IpAddr::V6(v6) => {
            let first = v6.segments()[0];
            !(v6.is_loopback()
                || v6.is_unspecified()
                || (first & 0xffc0) == 0xfe80
                || (first & 0xfe00) == 0xfc00)
        }
    }
}

fn rank(ip: &IpAddr) -> u8 {
    match ip {
        IpAddr::V4(v4) if v4.is_private() => 0,
        IpAddr::V6(_) => 1,
        IpAddr::V4(_) => 2,
    }
}

/// The multiaddresses an invite carries: each address over TCP and over QUIC,
/// at the garden node's `port`, naming the member's peer, and the place a
/// relay keeps for this phone, if one does.
#[must_use]
pub fn invite_peers(address: &[u8; 32], port: u16, place: Option<String>) -> Vec<String> {
    let Some(peer) = peer_id(address) else {
        return Vec::new();
    };
    let place = place.filter(|a| a.len() <= MAX_PEER_BYTES);
    let most = MAX_PEERS - if place.is_some() { 2 } else { 0 };
    addresses()
        .into_iter()
        .flat_map(|ip| crate::link::both(ip, port, &peer))
        .filter(|a| a.len() <= MAX_PEER_BYTES)
        .take(most)
        .chain(place)
        .collect()
}

/// How long after an invite was opened its place at a relay is worth a try.
const FRESH: Duration = Duration::from_secs(60 * 60);

/// The addresses the last invite to a garden gave: those its node can dial,
/// and those in the open network while they are worth a try.
#[must_use]
pub fn invited(garden_dir: &Path) -> (Vec<String>, Vec<String>) {
    let file = garden_dir.join("peers.json");
    let peers: Vec<String> = std::fs::read(&file)
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default();
    let (mut far, near): (Vec<String>, Vec<String>) =
        peers.into_iter().partition(|a| a.contains("/p2p-circuit"));
    let opened = std::fs::metadata(&file).and_then(|m| m.modified()).ok();
    if opened.is_none_or(|at| at.elapsed().is_ok_and(|age| age > FRESH)) {
        far.clear();
    }
    (near, far)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_invites_name_the_inviters_own_peer() {
        let address = budlum_core::crypto::primitives::KeyPair::from_seed(&[7; 32])
            .map(|k| k.public_key_bytes())
            .unwrap_or_default();
        let peer = peer_id(&address).unwrap_or_default();
        assert!(peer.starts_with("12D3KooW"));
        for a in invite_peers(&address, 47630, None) {
            assert!(a.ends_with(&format!("/p2p/{peer}")), "{a}");
            assert!(a.contains("/47630"), "{a}");
        }
        let place = "/ip4/203.0.113.9/tcp/4001/p2p/x/p2p-circuit/p2p/y".to_string();
        let peers = invite_peers(&address, 47630, Some(place.clone()));
        assert!(peers.len() <= MAX_PEERS && peers.last() == Some(&place));
    }

    #[test]
    fn garden_node_is_not_sent_to_a_relay_and_nobody_is_after_an_hour() {
        let dir = std::env::temp_dir().join(format!("garden-invited-{}", std::process::id()));
        let file = dir.join("peers.json");
        let near = "/ip4/192.168.1.20/tcp/47630/p2p/x";
        let far = "/ip4/203.0.113.9/tcp/4001/p2p/x/p2p-circuit/p2p/y";
        let written = std::fs::create_dir_all(&dir)
            .and_then(|()| std::fs::write(&file, format!("[\"{near}\",\"{far}\"]")));
        assert!(written.is_ok());
        assert_eq!(
            invited(&dir),
            (vec![near.to_string()], vec![far.to_string()])
        );
        let old = std::time::SystemTime::now() - FRESH * 2;
        let aged = std::fs::File::options()
            .write(true)
            .open(&file)
            .and_then(|f| f.set_modified(old));
        assert!(aged.is_ok());
        assert_eq!(invited(&dir), (vec![near.to_string()], Vec::new()));
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(invited(&dir), (Vec::new(), Vec::new()));
    }

    #[test]
    fn garden_invites_carry_no_address_nobody_can_reach() {
        for ip in ["127.0.0.1", "169.254.3.4", "::1", "fe80::1", "fd00::1"] {
            let ip: Option<IpAddr> = ip.parse().ok();
            assert!(ip.is_some_and(|ip| !reachable(&ip)), "{ip:?}");
        }
        for ip in ["192.168.1.20", "10.47.0.11", "2a02:ff0::1"] {
            let ip: Option<IpAddr> = ip.parse().ok();
            assert!(ip.is_some_and(|ip| reachable(&ip)), "{ip:?}");
        }
    }
}
