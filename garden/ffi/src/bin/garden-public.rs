//! A peer of the open network, for the tests' own small internet.
//!
//!     garden-public --address <ip> --port <port> [--first <multiaddr> ...]
//!
//! It keeps a part of the table and lends itself as a relay for as long and
//! for as much as the programs out there do: two minutes, 128 KiB. It prints
//! its own address first.

use std::time::Duration;

use libp2p::futures::StreamExt;
use libp2p::kad::{self, store::MemoryStore};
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

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut ip = "127.0.0.1".to_string();
    let mut port = 4001u16;
    let mut first: Vec<Multiaddr> = Vec::new();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        let value = args.next().unwrap_or_default();
        match arg.as_str() {
            "--address" => ip = value,
            "--port" => port = value.parse()?,
            "--first" => first.push(value.parse()?),
            other => return Err(format!("unknown argument {other}").into()),
        }
    }
    tokio::runtime::Runtime::new()?.block_on(serve(&ip, port, first))
}

async fn serve(
    ip: &str,
    port: u16,
    first: Vec<Multiaddr>,
) -> Result<(), Box<dyn std::error::Error>> {
    let key = identity::Keypair::generate_ed25519();
    let me = key.public().to_peer_id();
    let mut swarm = libp2p::SwarmBuilder::with_existing_identity(key)
        .with_tokio()
        .with_tcp(
            tcp::Config::default().nodelay(true),
            (tls::Config::new, noise::Config::new),
            yamux::Config::default,
        )?
        .with_quic()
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
                ping: ping::Behaviour::default(),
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
    println!("/ip4/{ip}/tcp/{port}/p2p/{me}");
    for address in first {
        let named: Option<PeerId> = address.iter().find_map(|p| match p {
            Protocol::P2p(peer) => Some(peer),
            _ => None,
        });
        if let Some(peer) = named {
            swarm.behaviour_mut().kad.add_address(&peer, address);
        }
    }
    let _ = swarm.behaviour_mut().kad.bootstrap();
    loop {
        if let SwarmEvent::Behaviour(NetEvent::Identify(identify::Event::Received {
            peer_id,
            info,
            ..
        })) = swarm.select_next_some().await
        {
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
    }
}
