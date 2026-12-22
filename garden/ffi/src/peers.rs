//! Where this phone can be reached, for the invites it signs.
//!
//! A garden has no server that introduces its members. An invite carries the
//! inviter's own addresses, and on one Wi-Fi the phones find each other by
//! themselves (mDNS). The peer name in every address is the inviter's
//! account key: a garden member's node is the peer its address names, so
//! nobody else can answer there.

use std::net::IpAddr;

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
/// at the garden node's `port`, naming the member's peer.
#[must_use]
pub fn invite_peers(address: &[u8; 32], port: u16) -> Vec<String> {
    let Some(peer) = peer_id(address) else {
        return Vec::new();
    };
    addresses()
        .into_iter()
        .flat_map(|ip| {
            let family = if ip.is_ipv4() { "ip4" } else { "ip6" };
            [
                format!("/{family}/{ip}/tcp/{port}/p2p/{peer}"),
                format!("/{family}/{ip}/udp/{port}/quic-v1/p2p/{peer}"),
            ]
        })
        .filter(|a| a.len() <= MAX_PEER_BYTES)
        .take(MAX_PEERS)
        .collect()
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
        for a in invite_peers(&address, 47630) {
            assert!(a.ends_with(&format!("/p2p/{peer}")), "{a}");
            assert!(a.contains("/47630"), "{a}");
        }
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
