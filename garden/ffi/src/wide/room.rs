//! Who may be connected to this phone, and how many.
//!
//! A walk through the table goes from stranger to stranger, dozens of them,
//! and several walks run at once. With one limit for everybody the strangers
//! had all of it within seconds, and the phone of a friend, or the relay it
//! is reached over, was refused until enough of them had gone: a minute and
//! more after every start and every change of networks. So the walks have a
//! room of their own. Whoever is dialed at an address, or by this host itself,
//! is somebody it wants, and is not counted in it.
//!
//! A third of whom the strangers name is gone. The next walk to the same
//! place hears of the same ones, and would wait for each of them again, so
//! this phone keeps in mind who did not answer it.

use std::collections::{HashMap, HashSet};
use std::convert::Infallible;
use std::fmt;
use std::task::{Context, Poll};
use std::time::{Duration, Instant};

use libp2p::core::transport::PortUse;
use libp2p::core::Endpoint;
use libp2p::swarm::{
    dummy, ConnectionDenied, ConnectionId, DialError, FromSwarm, NetworkBehaviour, THandler,
    THandlerInEvent, THandlerOutEvent, ToSwarm,
};
use libp2p::{Multiaddr, PeerId};

use super::host::relayed;

/// Connections the walks may have at a time, standing or on their way.
const WALKS: usize = 288;
/// Strangers that may have come by themselves. Phones come over relays.
const CALLERS: usize = 32;
/// Connections with one peer. A phone has several circuits at a time.
const WITH_ONE: usize = 8;
/// How long a stranger that did not answer is left alone, four times as long
/// after every other time, and at most.
const ALONE: Duration = Duration::from_secs(5 * 60);
const ALONE_MOST: Duration = Duration::from_secs(3 * 60 * 60);
/// How many of them are kept in mind.
const MINDED: usize = 4096;

/// There was no room.
#[derive(Debug)]
struct Full(&'static str);

impl fmt::Display for Full {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "no room for more {}", self.0)
    }
}

impl std::error::Error for Full {}

/// It did not answer a while ago.
#[derive(Debug)]
struct Silent;

impl fmt::Display for Silent {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("it did not answer lately")
    }
}

impl std::error::Error for Silent {}

/// The behaviour.
#[derive(Default)]
pub struct Behaviour {
    /// The table's connections, and since when.
    walks: HashMap<ConnectionId, Instant>,
    callers: HashSet<ConnectionId>,
    /// Dials of the host's own that name no address.
    ours: HashSet<ConnectionId>,
    with: HashMap<PeerId, HashSet<ConnectionId>>,
    /// Who did not answer the walks: how often, and until when it is left
    /// alone.
    silent: HashMap<PeerId, (u32, Instant)>,
    /// When anybody answered last.
    answered: Option<Instant>,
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

    /// This phone was cut off, and nobody could answer it.
    pub fn forgive(&mut self) {
        self.silent.clear();
    }

    fn one_more_with(&self, peer: &PeerId) -> Result<(), ConnectionDenied> {
        if self.with.get(peer).map_or(0, HashSet::len) >= WITH_ONE {
            return Err(ConnectionDenied::new(Full("connections with one peer")));
        }
        Ok(())
    }

    /// A walk's dial since `began` came to nothing.
    fn did_not_answer(&mut self, peer: PeerId, began: Instant) {
        // With no internet at all nobody answers, and all of them are there.
        if self.answered.is_none_or(|at| at < began) {
            return;
        }
        let now = Instant::now();
        if self.silent.len() >= MINDED {
            self.silent.retain(|_, (_, until)| *until > now);
        }
        if self.silent.len() < MINDED {
            let (times, until) = self.silent.entry(peer).or_insert((0, now));
            *until = now + (ALONE * 4u32.saturating_pow(*times)).min(ALONE_MOST);
            *times = (*times + 1).min(8);
        }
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
        peer: Option<PeerId>,
        addresses: &[Multiaddr],
        _: Endpoint,
    ) -> Result<Vec<Multiaddr>, ConnectionDenied> {
        // The table names whom it wants and leaves it to itself to say where
        // that is. Relays, and phones through both routers, are dialed at an
        // address.
        if !addresses.is_empty() || self.ours.contains(&id) {
            return Ok(Vec::new());
        }
        let now = Instant::now();
        let silent = peer.and_then(|peer| self.silent.get(&peer));
        if silent.is_some_and(|(_, until)| *until > now) {
            return Err(ConnectionDenied::new(Silent));
        }
        if self.walks.len() >= WALKS {
            return Err(ConnectionDenied::new(Full("walks")));
        }
        self.walks.insert(id, now);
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
                self.silent.remove(&now.peer_id);
                self.answered = Some(Instant::now());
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
            FromSwarm::DialFailure(failed) => {
                let walk = self.walks.get(&failed.connection_id).copied();
                if let (Some(began), Some(peer), DialError::Transport(_)) =
                    (walk, failed.peer_id, failed.error)
                {
                    self.did_not_answer(peer, began);
                }
                self.over(failed.connection_id);
            }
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
    use libp2p::core::ConnectedPoint;
    use libp2p::swarm::behaviour::{ConnectionEstablished, DialFailure};

    use super::*;

    fn dial(room: &mut Behaviour, id: usize, addresses: &[Multiaddr]) -> bool {
        dial_one(room, id, PeerId::random(), addresses)
    }

    fn dial_one(room: &mut Behaviour, id: usize, peer: PeerId, addresses: &[Multiaddr]) -> bool {
        let id = ConnectionId::new_unchecked(id);
        room.handle_pending_outbound_connection(id, Some(peer), addresses, Endpoint::Dialer)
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
    fn garden_strangers_that_are_silent_are_left_alone() {
        let mut room = Behaviour::default();
        let (gone, there) = (PeerId::random(), PeerId::random());
        let fails = |room: &mut Behaviour, id: usize, peer: PeerId| {
            room.on_swarm_event(FromSwarm::DialFailure(DialFailure {
                peer_id: Some(peer),
                error: &DialError::Transport(Vec::new()),
                connection_id: ConnectionId::new_unchecked(id),
            }));
        };
        let answers = |room: &mut Behaviour, id: usize, peer: PeerId| {
            room.on_swarm_event(FromSwarm::ConnectionEstablished(ConnectionEstablished {
                peer_id: peer,
                connection_id: ConnectionId::new_unchecked(id),
                endpoint: &ConnectedPoint::Dialer {
                    address: Multiaddr::empty(),
                    role_override: Endpoint::Dialer,
                    port_use: PortUse::New,
                },
                failed_addresses: &[],
                other_established: 0,
            }));
        };
        // Nobody answers at all: this phone has no internet.
        assert!(dial_one(&mut room, 1, gone, &[]));
        fails(&mut room, 1, gone);
        assert!(dial_one(&mut room, 2, gone, &[]));
        // Somebody answers, and this one does not.
        assert!(dial_one(&mut room, 3, there, &[]));
        answers(&mut room, 3, there);
        fails(&mut room, 2, gone);
        assert!(!dial_one(&mut room, 4, gone, &[]));
        assert!(dial_one(&mut room, 5, there, &[]));
        // The host itself may ask for it all the same.
        room.ours(ConnectionId::new_unchecked(6));
        assert!(dial_one(&mut room, 6, gone, &[]));
        assert!(dial_one(&mut room, 7, gone, &[Multiaddr::empty()]));
        // It is there again.
        answers(&mut room, 7, gone);
        assert!(dial_one(&mut room, 8, gone, &[]));
        // Whoever stays silent is left alone for longer and longer.
        let mut pauses = Vec::new();
        for _ in 0..5 {
            room.did_not_answer(gone, Instant::now() - Duration::from_secs(1));
            let until = room.silent.get(&gone).map(|(_, until)| *until);
            let pause = until.map(|at| at.duration_since(Instant::now()).as_secs() + 1);
            pauses.push(pause.unwrap_or_default());
        }
        assert_eq!(pauses, [300, 1_200, 4_800, 10_800, 10_800]);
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
