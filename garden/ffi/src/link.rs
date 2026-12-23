//! What an invite link carries after its `#`: the signed invite, the genesis
//! it names, so the joiner's phone can start the garden's node, and the key
//! the garden's content is sealed under. The part after `#` reaches no
//! server; whoever is handed the link is handed the garden.
//!
//! A phone reads the link off another phone's screen, so every byte is a
//! smaller square in the picture: what follows from another field is left
//! out, and an address is its few bytes and not the text of it. The invite's
//! signature covers the text, which is written back from those bytes.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use budlum_core::garden::invite::{GardenInvite, MAX_PEERS, MAX_PEER_BYTES};
use budlum_core::garden::GardenGenesis;

/// The first byte: the form of the rest.
const FORM: u8 = 1;
/// The inviter is not the founder, so the founder is named too.
const FOUNDER: u8 = 1;
/// The invite names another genesis than the one beside it.
const DIGEST: u8 = 2;
/// The longest link read.
const MAX_LINK: usize = 16 * 1024;

/// One way to the inviter, as the link writes it.
const TEXT: u8 = 0;
const V4: u8 = 4;
const V6: u8 = 6;

/// An invite with what a joiner's phone needs besides.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bundle {
    /// The signed invite.
    pub invite: GardenInvite,
    /// The garden's genesis.
    pub genesis: GardenGenesis,
    /// The key the garden's content is sealed under.
    pub key: [u8; 32],
}

impl Bundle {
    /// The link form.
    #[must_use]
    pub fn write(&self) -> String {
        let (invite, genesis) = (&self.invite, &self.genesis);
        let digest = genesis.digest();
        let mut out = vec![FORM];
        out.push(
            if genesis.founder == invite.inviter {
                0
            } else {
                FOUNDER
            } | if digest == invite.genesis { 0 } else { DIGEST },
        );
        out.extend(genesis.chain_id.to_le_bytes());
        count(&mut out, genesis.created_unix_secs);
        run(&mut out, genesis.name.as_bytes());
        out.extend(self.key);
        out.extend(invite.inviter);
        if genesis.founder != invite.inviter {
            out.extend(genesis.founder);
        }
        if digest != invite.genesis {
            out.extend(invite.genesis);
        }
        count(&mut out, invite.expires_unix_secs);
        count(&mut out, u64::from(invite.max_uses));
        out.extend(invite.nonce);
        run(&mut out, &invite.signature);
        ways(&mut out, &invite.inviter, &invite.peers);
        URL_SAFE_NO_PAD.encode(out)
    }

    /// Read the link form, bounded before it is decoded. Nothing may follow.
    #[must_use]
    pub fn read(text: &str) -> Option<Self> {
        let text = text.trim();
        if text.is_empty() || text.len() > MAX_LINK {
            return None;
        }
        let raw = URL_SAFE_NO_PAD.decode(text.trim_end_matches('=')).ok()?;
        let mut from = From(&raw);
        if from.byte()? != FORM {
            return None;
        }
        let flags = from.byte()?;
        let chain_id = u64::from_le_bytes(from.exact()?);
        let created_unix_secs = from.count()?;
        let name = String::from_utf8(from.run()?.to_vec()).ok()?;
        let key = from.exact()?;
        let inviter: [u8; 32] = from.exact()?;
        let founder = if flags & FOUNDER == 0 {
            inviter
        } else {
            from.exact()?
        };
        let genesis = GardenGenesis {
            chain_id,
            founder,
            name,
            created_unix_secs,
        };
        let invite = GardenInvite {
            chain_id,
            genesis: if flags & DIGEST == 0 {
                genesis.digest()
            } else {
                from.exact()?
            },
            inviter,
            expires_unix_secs: from.count()?,
            max_uses: u32::try_from(from.count()?).ok()?,
            nonce: from.exact()?,
            signature: from.run()?.to_vec(),
            peers: from.ways(&inviter)?,
        };
        from.0.is_empty().then_some(Self {
            invite,
            genesis,
            key,
        })
    }
}

/// The two multiaddresses of one address: over TCP and over QUIC.
#[must_use]
pub fn both(ip: IpAddr, port: u16, peer: &str) -> [String; 2] {
    let family = if ip.is_ipv4() { "ip4" } else { "ip6" };
    [
        format!("/{family}/{ip}/tcp/{port}/p2p/{peer}"),
        format!("/{family}/{ip}/udp/{port}/quic-v1/p2p/{peer}"),
    ]
}

/// The address and port a pair of multiaddresses stands for, when it is one
/// [`both`] writes back letter for letter.
fn pair(peers: &[String], peer: &str) -> Option<(IpAddr, u16)> {
    let mut parts = peers.first()?.split('/').skip(2);
    let ip: IpAddr = parts.next()?.parse().ok()?;
    let port: u16 = parts.nth(1)?.parse().ok()?;
    (peers.get(..2)? == both(ip, port, peer)).then_some((ip, port))
}

fn ways(out: &mut Vec<u8>, inviter: &[u8; 32], peers: &[String]) {
    let peer = crate::peers::peer_id(inviter).unwrap_or_default();
    let mut rest = peers;
    while let Some(first) = rest.first() {
        if let Some((ip, port)) = pair(rest, &peer) {
            match ip {
                IpAddr::V4(v4) => {
                    out.push(V4);
                    out.extend(v4.octets());
                }
                IpAddr::V6(v6) => {
                    out.push(V6);
                    out.extend(v6.octets());
                }
            }
            out.extend(port.to_le_bytes());
            rest = &rest[2..];
        } else {
            out.push(TEXT);
            run(out, first.as_bytes());
            rest = &rest[1..];
        }
    }
}

/// A number in as few bytes as it needs, seven bits in each.
fn count(out: &mut Vec<u8>, mut n: u64) {
    while n >= 0x80 {
        out.push((n as u8 & 0x7f) | 0x80);
        n >>= 7;
    }
    out.push(n as u8);
}

fn run(out: &mut Vec<u8>, bytes: &[u8]) {
    count(out, bytes.len() as u64);
    out.extend(bytes);
}

/// What is left to read.
struct From<'a>(&'a [u8]);

impl<'a> From<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (taken, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(taken)
    }

    fn byte(&mut self) -> Option<u8> {
        self.take(1).map(|b| b[0])
    }

    fn exact<const N: usize>(&mut self) -> Option<[u8; N]> {
        self.take(N)?.try_into().ok()
    }

    fn count(&mut self) -> Option<u64> {
        let mut n = 0u64;
        for shift in (0..64).step_by(7) {
            let byte = self.byte()?;
            let bits = u64::from(byte & 0x7f);
            n |= bits.checked_shl(shift).filter(|v| v >> shift == bits)?;
            if byte & 0x80 == 0 {
                return Some(n);
            }
        }
        None
    }

    fn run(&mut self) -> Option<&'a [u8]> {
        let n = usize::try_from(self.count()?).ok()?;
        self.take(n)
    }

    fn ways(&mut self, inviter: &[u8; 32]) -> Option<Vec<String>> {
        let peer = crate::peers::peer_id(inviter)?;
        let mut peers = Vec::new();
        while !self.0.is_empty() {
            match self.byte()? {
                V4 => {
                    let ip = Ipv4Addr::from(self.exact::<4>()?);
                    peers.extend(both(ip.into(), u16::from_le_bytes(self.exact()?), &peer));
                }
                V6 => {
                    let ip = Ipv6Addr::from(self.exact::<16>()?);
                    peers.extend(both(ip.into(), u16::from_le_bytes(self.exact()?), &peer));
                }
                TEXT => peers.push(String::from_utf8(self.run()?.to_vec()).ok()?),
                _ => return None,
            }
        }
        (peers.len() <= MAX_PEERS && peers.iter().all(|p| p.len() <= MAX_PEER_BYTES))
            .then_some(peers)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use budlum_core::crypto::primitives::KeyPair;

    fn bundle(founder: bool, peers: Vec<String>) -> Bundle {
        let key = match KeyPair::from_seed(&[7; 32]) {
            Ok(key) => key,
            Err(_) => panic!("key"),
        };
        let genesis = GardenGenesis {
            chain_id: 0x4741_0102_0304_0506,
            founder: if founder {
                key.public_key_bytes()
            } else {
                [5; 32]
            },
            name: "Kiraz Soka\u{11f}\u{131}".into(),
            created_unix_secs: 1_797_986_094,
        };
        Bundle {
            invite: GardenInvite::sign(
                &key,
                genesis.chain_id,
                genesis.digest(),
                1_798_590_894,
                8,
                [3; 16],
                peers,
            ),
            genesis,
            key: [9; 32],
        }
    }

    fn inviter() -> String {
        crate::peers::peer_id(&bundle(true, Vec::new()).invite.inviter).unwrap_or_default()
    }

    #[test]
    fn garden_link_reads_back_what_was_signed() {
        let far = "/ip4/203.0.113.9/tcp/4001/p2p/12D3KooWRwcJjzcbrb6qHqhDYPWjhXsz5yQbaL4sCS6LAgjaQdVp/p2p-circuit";
        let v6: IpAddr = Ipv6Addr::new(0x2a02, 0xff0, 0, 0, 0, 0, 0, 1).into();
        let peers: Vec<String> = both(Ipv4Addr::new(10, 47, 0, 1).into(), 47630, &inviter())
            .into_iter()
            .chain(both(v6, 47630, &inviter()))
            .chain([far.to_string()])
            .collect();
        for founder in [true, false] {
            let one = bundle(founder, peers.clone());
            let link = one.write();
            assert!(link
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
            let back = Bundle::read(&link);
            assert_eq!(back.as_ref(), Some(&one));
            assert!(back.is_some_and(|b| b.invite.check_genesis(&b.genesis).is_ok()));
        }
    }

    #[test]
    fn garden_link_is_short_enough_for_a_phone_to_read_off_a_screen() {
        let home = both(Ipv4Addr::new(192, 168, 1, 20).into(), 47630, &inviter());
        let link = bundle(false, home.to_vec()).write();
        assert!(link.len() < 330, "{}", link.len());
    }

    #[test]
    fn garden_link_that_is_cut_or_longer_is_not_read() {
        let home = both(Ipv4Addr::new(192, 168, 1, 20).into(), 47630, &inviter());
        let raw = URL_SAFE_NO_PAD
            .decode(bundle(false, home.to_vec()).write())
            .unwrap_or_default();
        // Cut before the ways, the link is still a whole one with none.
        let whole = raw.len() - 7;
        for n in (0..raw.len()).filter(|n| *n != whole) {
            assert_eq!(
                Bundle::read(&URL_SAFE_NO_PAD.encode(&raw[..n])),
                None,
                "{n}"
            );
        }
        let mut more = raw;
        more.push(9);
        assert_eq!(Bundle::read(&URL_SAFE_NO_PAD.encode(more)), None);
    }
}
