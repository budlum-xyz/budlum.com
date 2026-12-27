//! Raw streams between two phones, each opened on the connection it is asked
//! for. A pair may hold a relayed connection and a direct one for a while,
//! and which of them carries a stream is this module's callers' choice.

use std::collections::{HashMap, VecDeque};
use std::task::{Context, Poll};

use libp2p::core::transport::PortUse;
use libp2p::core::upgrade::ReadyUpgrade;
use libp2p::core::Endpoint;
use libp2p::futures::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use libp2p::swarm::handler::{
    ConnectionEvent, DialUpgradeError, FullyNegotiatedInbound, FullyNegotiatedOutbound,
};
use libp2p::swarm::{
    ConnectionDenied, ConnectionHandler, ConnectionHandlerEvent, ConnectionId, FromSwarm,
    NetworkBehaviour, NotifyHandler, Stream, SubstreamProtocol, THandler, THandlerInEvent,
    THandlerOutEvent, ToSwarm,
};
use libp2p::{Multiaddr, PeerId, StreamProtocol};

/// What a stream between two phones speaks.
pub const PROTOCOL: StreamProtocol = StreamProtocol::new("/budlum/garden/link/1");

/// What the behaviour tells of.
#[derive(Debug)]
pub enum Event {
    /// The other side opened a stream.
    Incoming {
        peer: PeerId,
        connection: ConnectionId,
        stream: Stream,
    },
    /// A stream this side asked for is open.
    Opened { ticket: u64, stream: Stream },
    /// A stream this side asked for did not open.
    Refused { ticket: u64 },
}

/// What a connection is told.
#[derive(Debug)]
pub enum Order {
    /// Open a stream and hand it out under this ticket.
    Open(u64),
    /// Whether to hold the connection while nothing is on it.
    Hold(bool),
}

/// The behaviour.
#[derive(Default)]
pub struct Behaviour {
    queue: VecDeque<ToSwarm<Event, Order>>,
    /// Tickets not answered yet, by the connection they were asked of.
    asked: HashMap<ConnectionId, Vec<u64>>,
}

impl Behaviour {
    /// Open a stream to `peer` on `connection`.
    pub fn open(&mut self, peer: PeerId, connection: ConnectionId, ticket: u64) {
        self.asked.entry(connection).or_default().push(ticket);
        self.queue.push_back(ToSwarm::NotifyHandler {
            peer_id: peer,
            handler: NotifyHandler::One(connection),
            event: Order::Open(ticket),
        });
    }

    /// Hold `connection` open while nothing is on it, or let it go.
    pub fn hold(&mut self, peer: PeerId, connection: ConnectionId, hold: bool) {
        self.queue.push_back(ToSwarm::NotifyHandler {
            peer_id: peer,
            handler: NotifyHandler::One(connection),
            event: Order::Hold(hold),
        });
    }

    fn answered(&mut self, connection: ConnectionId, ticket: u64) {
        if let Some(open) = self.asked.get_mut(&connection) {
            open.retain(|t| *t != ticket);
            if open.is_empty() {
                self.asked.remove(&connection);
            }
        }
    }
}

impl NetworkBehaviour for Behaviour {
    type ConnectionHandler = Handler;
    type ToSwarm = Event;

    fn handle_established_inbound_connection(
        &mut self,
        _: ConnectionId,
        _: PeerId,
        _: &Multiaddr,
        _: &Multiaddr,
    ) -> Result<THandler<Self>, ConnectionDenied> {
        Ok(Handler::default())
    }

    fn handle_established_outbound_connection(
        &mut self,
        _: ConnectionId,
        _: PeerId,
        _: &Multiaddr,
        _: Endpoint,
        _: PortUse,
    ) -> Result<THandler<Self>, ConnectionDenied> {
        Ok(Handler::default())
    }

    fn on_swarm_event(&mut self, event: FromSwarm) {
        if let FromSwarm::ConnectionClosed(closed) = event {
            // What was asked of a connection that is gone is refused.
            for ticket in self.asked.remove(&closed.connection_id).unwrap_or_default() {
                self.queue
                    .push_back(ToSwarm::GenerateEvent(Event::Refused { ticket }));
            }
        }
    }

    fn on_connection_handler_event(
        &mut self,
        peer: PeerId,
        connection: ConnectionId,
        event: THandlerOutEvent<Self>,
    ) {
        let event = match event {
            Told::Incoming(stream) => Event::Incoming {
                peer,
                connection,
                stream,
            },
            Told::Opened(ticket, stream) => {
                self.answered(connection, ticket);
                Event::Opened { ticket, stream }
            }
            Told::Refused(ticket) => {
                self.answered(connection, ticket);
                Event::Refused { ticket }
            }
        };
        self.queue.push_back(ToSwarm::GenerateEvent(event));
    }

    fn poll(&mut self, _: &mut Context<'_>) -> Poll<ToSwarm<Self::ToSwarm, THandlerInEvent<Self>>> {
        match self.queue.pop_front() {
            Some(event) => Poll::Ready(event),
            None => Poll::Pending,
        }
    }
}

/// Carry what comes on one stream out on the other, both ways, until one of
/// them ends.
pub async fn join(one: Stream, two: Stream) {
    async fn over(mut from: impl AsyncRead + Unpin, mut to: impl AsyncWrite + Unpin) {
        let mut some = vec![0u8; 32 * 1024];
        while let Ok(n) = from.read(&mut some).await {
            if n == 0 || to.write_all(&some[..n]).await.is_err() || to.flush().await.is_err() {
                break;
            }
        }
        let _ = to.close().await;
    }
    let ((from_one, to_one), (from_two, to_two)) = (one.split(), two.split());
    // Either side's end is the end of both: a session goes on elsewhere, on a
    // stream of its own.
    tokio::select! {
        () = over(from_one, to_two) => {}
        () = over(from_two, to_one) => {}
    }
}

/// What a connection tells the behaviour.
#[derive(Debug)]
pub enum Told {
    Incoming(Stream),
    Opened(u64, Stream),
    Refused(u64),
}

/// One connection's part.
#[derive(Default)]
pub struct Handler {
    asked: VecDeque<u64>,
    told: VecDeque<Told>,
    hold: bool,
}

impl ConnectionHandler for Handler {
    type FromBehaviour = Order;
    type ToBehaviour = Told;
    type InboundProtocol = ReadyUpgrade<StreamProtocol>;
    type OutboundProtocol = ReadyUpgrade<StreamProtocol>;
    type InboundOpenInfo = ();
    type OutboundOpenInfo = u64;

    fn listen_protocol(&self) -> SubstreamProtocol<Self::InboundProtocol, Self::InboundOpenInfo> {
        SubstreamProtocol::new(ReadyUpgrade::new(PROTOCOL), ())
    }

    fn connection_keep_alive(&self) -> bool {
        // An open stream holds the connection by itself.
        self.hold || !self.asked.is_empty()
    }

    fn on_behaviour_event(&mut self, order: Self::FromBehaviour) {
        match order {
            Order::Open(ticket) => self.asked.push_back(ticket),
            Order::Hold(hold) => self.hold = hold,
        }
    }

    fn poll(
        &mut self,
        _: &mut Context<'_>,
    ) -> Poll<
        ConnectionHandlerEvent<Self::OutboundProtocol, Self::OutboundOpenInfo, Self::ToBehaviour>,
    > {
        if let Some(told) = self.told.pop_front() {
            return Poll::Ready(ConnectionHandlerEvent::NotifyBehaviour(told));
        }
        if let Some(ticket) = self.asked.pop_front() {
            return Poll::Ready(ConnectionHandlerEvent::OutboundSubstreamRequest {
                protocol: SubstreamProtocol::new(ReadyUpgrade::new(PROTOCOL), ticket),
            });
        }
        Poll::Pending
    }

    fn on_connection_event(
        &mut self,
        event: ConnectionEvent<
            Self::InboundProtocol,
            Self::OutboundProtocol,
            Self::InboundOpenInfo,
            Self::OutboundOpenInfo,
        >,
    ) {
        match event {
            ConnectionEvent::FullyNegotiatedInbound(FullyNegotiatedInbound {
                protocol: stream,
                ..
            }) => self.told.push_back(Told::Incoming(stream)),
            ConnectionEvent::FullyNegotiatedOutbound(FullyNegotiatedOutbound {
                protocol: stream,
                info: ticket,
            }) => self.told.push_back(Told::Opened(ticket, stream)),
            ConnectionEvent::DialUpgradeError(DialUpgradeError { info: ticket, .. }) => {
                self.told.push_back(Told::Refused(ticket));
            }
            _ => {}
        }
    }
}
