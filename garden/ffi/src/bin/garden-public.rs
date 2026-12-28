//! A peer of the open network, for the tests' own small internet.
//!
//!     garden-public --address <ip> --port <port> [--first <multiaddr> ...]
//!                   [--many <peers>] [--with <ip>/<peers> ...]
//!                   [--gone <ip>/<peers> ...]
//!
//! It keeps a part of the table and lends itself as a relay for as long and
//! for as much as the programs out there do: two minutes, 128 KiB. It prints
//! its own address first. With `--many` it is a crowd that knows itself, one
//! peer to a port: a walk through the table meets hundreds out there. `--with`
//! names the crowd at another address, which begins at the same port, and
//! `--gone` one that is there no more, as every table out there tells of. Of
//! all these each peer has another part in its table.

use std::hash::{DefaultHasher, Hash, Hasher};
use std::time::Duration;

use libp2p::futures::StreamExt;
use libp2p::kad::{self, store::MemoryStore, QueryResult};
use libp2p::multiaddr::Protocol;
use libp2p::swarm::{NetworkBehaviour, SwarmEvent};
use libp2p::{
    identify, identity, noise, ping, relay, tcp, tls, yamux, Multiaddr, PeerId, StreamProtocol,
};

#[derive(NetworkBehaviour)]
struct Net {
    identify: identify::Behaviour,
    ping: ping::Behaviour,
    kad: kad::Behaviour<MemoryStore>,
    relay: relay::Behaviour,
}

/// The peer at an address of the crowd: whoever knows where it is knows its
/// name too.
fn key(ip: &str, port: u16) -> Result<identity::Keypair, Box<dyn std::error::Error>> {
    let ip: std::net::Ipv4Addr = ip.parse()?;
    let mut seed = [7; 32];
    seed[..4].copy_from_slice(&ip.octets());
    seed[4..6].copy_from_slice(&port.to_be_bytes());
    Ok(identity::Keypair::ed25519_from_bytes(seed)?)
}

/// The crowd `<ip>/<peers>`, from this port on.
fn others(named: &str, port: u16) -> Result<Vec<Multiaddr>, Box<dyn std::error::Error>> {
    let (ip, peers) = named.split_once('/').ok_or("<ip>/<peers>")?;
    let ports = port..port + peers.parse::<u16>()?;
    ports
        .map(|port| {
            let peer = key(ip, port)?.public().to_peer_id();
            Ok(format!("/ip4/{ip}/tcp/{port}/p2p/{peer}").parse()?)
        })
        .collect()
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut ip = "127.0.0.1".to_string();
    let mut port = 4001u16;
    let mut first: Vec<Multiaddr> = Vec::new();
    let mut many = 1u16;
    let mut more: Vec<String> = Vec::new();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        let value = args.next().unwrap_or_default();
        match arg.as_str() {
            "--address" => ip = value,
            "--port" => port = value.parse()?,
            "--first" => first.push(value.parse()?),
            "--many" => many = value.parse()?,
            "--with" | "--gone" => more.push(value),
            other => return Err(format!("unknown argument {other}").into()),
        }
    }
    let mut keys = Vec::new();
    for port in port..port + many {
        keys.push((port, key(&ip, port)?));
    }
    let own = others(&format!("{ip}/{many}"), port)?;
    println!("{}", own[0]);
    let mut crowd: Vec<Multiaddr> = first;
    crowd.extend(own);
    for named in more {
        crowd.extend(others(&named, port)?);
    }
    let run = tokio::runtime::Runtime::new()?;
    run.block_on(async {
        let mut peers = tokio::task::JoinSet::new();
        for (port, key) in keys {
            let (ip, crowd) = (ip.clone(), crowd.clone());
            peers.spawn(async move {
                let end = serve(&ip, port, key, crowd, many > 1).await;
                end.map_err(|e| e.to_string())
            });
        }
        while let Some(end) = peers.join_next().await {
            end??;
        }
        Ok(())
    })
}

async fn serve(
    ip: &str,
    port: u16,
    key: identity::Keypair,
    first: Vec<Multiaddr>,
    knows_all: bool,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let me = key.public().to_peer_id();
    let mut swarm = libp2p::SwarmBuilder::with_existing_identity(key)
        .with_tokio()
        .with_tcp(
            tcp::Config::default().nodelay(true),
            (tls::Config::new, noise::Config::new),
            yamux::Config::default,
        )?
        // As the open network's own programs have it.
        .with_quic_config(|mut config| {
            config.keep_alive_interval = Duration::from_secs(15);
            config.max_idle_timeout = 30_000;
            config
        })
        .with_behaviour(|key| {
            let mut kad = kad::Behaviour::with_config(
                me,
                MemoryStore::new(me),
                kad::Config::new(StreamProtocol::new("/ipfs/kad/1.0.0")),
            );
            kad.set_mode(Some(kad::Mode::Server));
            Net {
                identify: identify::Behaviour::new(identify::Config::new(
                    "ipfs/0.1.0".into(),
                    key.public(),
                )),
                // They answer, and hardly ever ask.
                ping: ping::Behaviour::new(
                    ping::Config::new().with_interval(Duration::from_secs(5 * 60)),
                ),
                kad,
                relay: relay::Behaviour::new(
                    me,
                    // As the open network's own programs have it.
                    relay::Config {
                        max_circuit_bytes: 128 * 1024,
                        max_circuit_duration: Duration::from_secs(120),
                        max_circuits: 128,
                        max_circuits_per_peer: 16,
                        circuit_src_rate_limiters: Vec::new(),
                        ..relay::Config::default()
                    },
                ),
            }
        })?
        .with_swarm_config(|c| c.with_idle_connection_timeout(Duration::from_secs(60)))
        .build();
    let own: [Multiaddr; 2] = [
        format!("/ip4/{ip}/tcp/{port}").parse()?,
        format!("/ip4/{ip}/udp/{port}/quic-v1").parse()?,
    ];
    for address in own {
        swarm.listen_on(address.clone())?;
        swarm.add_external_address(address);
    }
    let mut first = first;
    first.sort_by_cached_key(|address| {
        let mut turn = DefaultHasher::new();
        (me, address).hash(&mut turn);
        turn.finish()
    });
    for address in first {
        let named: Option<PeerId> = address.iter().find_map(|p| match p {
            Protocol::P2p(peer) => Some(peer),
            _ => None,
        });
        if let Some(peer) = named.filter(|peer| *peer != me) {
            swarm.behaviour_mut().kad.add_address(&peer, address);
        }
    }
    let begun = swarm.behaviour_mut().kad.bootstrap().ok();
    // Whoever knows everybody has nobody to look for.
    if let Some(id) = begun.filter(|_| knows_all) {
        if let Some(mut query) = swarm.behaviour_mut().kad.query_mut(&id) {
            query.finish();
        }
    }
    loop {
        match swarm.select_next_some().await {
            SwarmEvent::Behaviour(NetEvent::Identify(identify::Event::Received {
                peer_id,
                info,
                ..
            })) => {
                // Whoever keeps a part of the table too is known from now on.
                if info
                    .protocols
                    .iter()
                    .any(|p| p.as_ref() == "/ipfs/kad/1.0.0")
                {
                    for address in info.listen_addrs {
                        swarm.behaviour_mut().kad.add_address(&peer_id, address);
                    }
                }
            }
            SwarmEvent::Behaviour(NetEvent::Kad(kad::Event::OutboundQueryProgressed {
                id,
                result: QueryResult::Bootstrap(_),
                ..
            })) if knows_all => {
                if let Some(mut query) = swarm.behaviour_mut().kad.query_mut(&id) {
                    query.finish();
                }
            }
            _ => {}
        }
    }
}
