//! Who may be connected to this phone, and how many.
//!
//! A walk through the table goes from stranger to stranger, dozens of them,
//! and several walks run at once. With one limit for everybody the strangers
//! had all of it within seconds, and the phone of a friend, or the relay it
//! is reached over, was refused until enough of them had gone: a minute and
//! more after every start and every change of networks. So the walks have a
//! room of their own. Whoever is dialed at an address, or by this host itself,
//! is somebody it wants, and is not counted in it.

use std::collections::{HashMap, HashSet};
use std::convert::Infallible;
use std::fmt;
use std::task::{Context, Poll};

use libp2p::core::transport::PortUse;
use libp2p::core::Endpoint;
use libp2p::swarm::{
    dummy, ConnectionDenied, ConnectionId, FromSwarm, NetworkBehaviour, THandler, THandlerInEvent,
    THandlerOutEvent, ToSwarm,
};
use libp2p::{Multiaddr, PeerId};

use super::host::relayed;

/// Connections the walks may have at a time, standing or on their way.
const WALKS: usize = 288;
/// Strangers that may have come by themselves. Phones come over relays.
const CALLERS: usize = 32;
/// Connections with one peer. A phone has several circuits at a time.
const WITH_ONE: usize = 8;

/// There was no room.
#[derive(Debug)]
struct Full(&'static str);

impl fmt::Display for Full {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "no room for more {}", self.0)
    }
}

impl std::error::Error for Full {}

/// The behaviour.
#[derive(Default)]
pub struct Behaviour {
    /// The table's connections.
    walks: HashSet<ConnectionId>,
    callers: HashSet<ConnectionId>,
    /// Dials of the host's own that name no address.
    ours: HashSet<ConnectionId>,
    with: HashMap<PeerId, HashSet<ConnectionId>>,
}

impl Behaviour {
    /// The host itself dials somebody under this name.
    pub fn ours(&mut self, dial: ConnectionId) {
        self.ours.insert(dial);
    }

    /// How many connections the table has now.
    #[must_use]
    pub fn walks(&self) -> usize {
        self.walks.len()
    }

    fn one_more_with(&self, peer: &PeerId) -> Result<(), ConnectionDenied> {
        if self.with.get(peer).map_or(0, HashSet::len) >= WITH_ONE {
            return Err(ConnectionDenied::new(Full("connections with one peer")));
        }
        Ok(())
    }

    fn over(&mut self, id: ConnectionId) {
        self.walks.remove(&id);
        self.callers.remove(&id);
        self.ours.remove(&id);
    }
}

impl NetworkBehaviour for Behaviour {
    type ConnectionHandler = dummy::ConnectionHandler;
    type ToSwarm = Infallible;

    fn handle_pending_inbound_connection(
        &mut self,
        id: ConnectionId,
        here: &Multiaddr,
        _: &Multiaddr,
    ) -> Result<(), ConnectionDenied> {
        if relayed(here) {
            return Ok(());
        }
        if self.callers.len() >= CALLERS {
            return Err(ConnectionDenied::new(Full("callers")));
        }
        self.callers.insert(id);
        Ok(())
    }

    fn handle_established_inbound_connection(
        &mut self,
        _: ConnectionId,
        peer: PeerId,
        _: &Multiaddr,
        _: &Multiaddr,
    ) -> Result<THandler<Self>, ConnectionDenied> {
        self.one_more_with(&peer)?;
        Ok(dummy::ConnectionHandler)
    }

    fn handle_pending_outbound_connection(
        &mut self,
        id: ConnectionId,
        _: Option<PeerId>,
        addresses: &[Multiaddr],
        _: Endpoint,
    ) -> Result<Vec<Multiaddr>, ConnectionDenied> {
        // The table names whom it wants and leaves it to itself to say where
        // that is. Relays, and phones through both routers, are dialed at an
        // address.
        if !addresses.is_empty() || self.ours.contains(&id) {
            return Ok(Vec::new());
        }
        if self.walks.len() >= WALKS {
            return Err(ConnectionDenied::new(Full("walks")));
        }
        self.walks.insert(id);
        Ok(Vec::new())
    }

    fn handle_established_outbound_connection(
        &mut self,
        _: ConnectionId,
        peer: PeerId,
        _: &Multiaddr,
        _: Endpoint,
        _: PortUse,
    ) -> Result<THandler<Self>, ConnectionDenied> {
        self.one_more_with(&peer)?;
        Ok(dummy::ConnectionHandler)
    }

    fn on_swarm_event(&mut self, event: FromSwarm) {
        match event {
            FromSwarm::ConnectionEstablished(now) => {
                let with = self.with.entry(now.peer_id).or_default();
                with.insert(now.connection_id);
            }
            FromSwarm::ConnectionClosed(closed) => {
                self.over(closed.connection_id);
                if let Some(with) = self.with.get_mut(&closed.peer_id) {
                    with.remove(&closed.connection_id);
                    if with.is_empty() {
                        self.with.remove(&closed.peer_id);
                    }
                }
            }
            FromSwarm::DialFailure(failed) => self.over(failed.connection_id),
            FromSwarm::ListenFailure(failed) => self.over(failed.connection_id),
            _ => {}
        }
    }

    fn on_connection_handler_event(
        &mut self,
        _: PeerId,
        _: ConnectionId,
        event: THandlerOutEvent<Self>,
    ) {
        match event {}
    }

    fn poll(&mut self, _: &mut Context<'_>) -> Poll<ToSwarm<Self::ToSwarm, THandlerInEvent<Self>>> {
        Poll::Pending
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dial(room: &mut Behaviour, id: usize, addresses: &[Multiaddr]) -> bool {
        let id = ConnectionId::new_unchecked(id);
        let peer = Some(PeerId::random());
        room.handle_pending_outbound_connection(id, peer, addresses, Endpoint::Dialer)
            .is_ok()
    }

    #[test]
    fn garden_strangers_leave_room_for_phones() {
        let mut room = Behaviour::default();
        let walks = (0..WALKS + 20).filter(|n| dial(&mut room, *n, &[])).count();
        assert_eq!((walks, room.walks()), (WALKS, WALKS));
        // A relay at its address, and a phone this host names itself.
        let relay: Multiaddr = Multiaddr::empty();
        assert!(dial(&mut room, 1_000, &[relay]));
        room.ours(ConnectionId::new_unchecked(1_001));
        assert!(dial(&mut room, 1_001, &[]));
        assert_eq!(room.walks(), WALKS);
        // One stranger less, one more.
        assert!(!dial(&mut room, 1_002, &[]));
        room.over(ConnectionId::new_unchecked(0));
        assert!(dial(&mut room, 1_003, &[]));
    }

    #[test]
    fn garden_strangers_do_not_come_in_crowds() {
        let mut room = Behaviour::default();
        let ask = |room: &mut Behaviour, id: usize, here: &str| {
            let here: Multiaddr = here.parse().unwrap_or(Multiaddr::empty());
            let id = ConnectionId::new_unchecked(id);
            room.handle_pending_inbound_connection(id, &here, &Multiaddr::empty())
                .is_ok()
        };
        let come = (0..CALLERS + 5)
            .filter(|n| ask(&mut room, *n, "/ip4/203.0.113.7/tcp/4001"))
            .count();
        assert_eq!(come, CALLERS);
        // A phone comes over a relay.
        let over = format!(
            "/ip4/203.0.113.9/tcp/4001/p2p/{}/p2p-circuit",
            PeerId::random()
        );
        assert!(ask(&mut room, 1_000, &over));
    }
}
