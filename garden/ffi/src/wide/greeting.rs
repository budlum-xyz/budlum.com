//! What two phones say first on a stream between them.
//!
//! They met under a name only the people of one garden can work out
//! ([`super::Meet`]), at addresses anybody could have written there. So each
//! says who it is before anything else: a tag that needs the garden's secret
//! and holds for this pair of phones alone, and the member's signature over
//! it. Everything after that is the two nodes' own connection, which is
//! encrypted from end to end and accepts nobody but the member it named.

use std::io;
use std::time::{Duration, Instant};

use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::crypto::primitives::{verify_signature, KeyPair};
use libp2p::futures::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use libp2p::PeerId;

use super::session::Id;

const TAG: &[u8] = b"BDLM_GARDEN_LINK_V1";
const TAG_MEMBER: &[u8] = b"BDLM_GARDEN_LINK_MEMBER_V1";
/// How long the other side may take to say its part.
pub const PATIENCE: Duration = Duration::from_secs(12);

/// What a stream is opened for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Kind {
    /// To know who is there.
    Greet = 1,
    /// To carry a new session.
    Open = 2,
    /// To carry a session on.
    Resume = 3,
    /// An answer to the last two: there is no such session, or no node for
    /// it. Without it the other side would ask again and again, and use up
    /// what the relays lend.
    Gone = 4,
    /// To say where another phone of the network is: the note is its
    /// addresses. Two that came at the same time know of each other at once
    /// from whoever both have met.
    Meet = 5,
    /// To be passed on to the phone the note names, which the speaker has no
    /// direct way to and the other one may. Said back, it is.
    Pass = 6,
    /// What follows on this stream is from the phone the note names.
    Passed = 7,
}

/// Who speaks, and what the stream is for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hello {
    pub kind: Kind,
    pub tag: [u8; 32],
    pub member: [u8; 32],
    pub signature: [u8; 64],
    /// The session, and how much of it the speaker has.
    pub session: Id,
    pub got: u64,
    /// For how long the speaker has been where it is now, in milliseconds.
    pub here: u32,
    /// What this phone lets everyone in the network know of itself.
    pub note: Vec<u8>,
}

const HELLO: usize = 1 + 32 + 32 + 64 + 16 + 8 + 4 + 2;
/// The longest note.
pub const MAX_NOTE: usize = 2048;

/// The tag `from` shows `to` in the network whose secret this is.
#[must_use]
pub fn tag(secret: &[u8; 32], from: &PeerId, to: &PeerId) -> [u8; 32] {
    hash_fields_bytes(&[TAG, secret, &from.to_bytes(), &to.to_bytes()])
}

impl Hello {
    /// What `key`'s member says from `me` to `them`.
    #[must_use]
    pub fn new(secret: &[u8; 32], key: &KeyPair, me: &PeerId, them: &PeerId) -> Self {
        let tag = tag(secret, me, them);
        let signature = key.sign(&hash_fields_bytes(&[TAG_MEMBER, &tag]));
        Self {
            kind: Kind::Greet,
            tag,
            member: key.public_key_bytes(),
            signature: signature.as_ref().try_into().unwrap_or([0; 64]),
            session: [0; 16],
            got: 0,
            here: 0,
            note: Vec::new(),
        }
    }

    /// Of a phone that came here at `since`, with its note; one that is too
    /// long is left out.
    #[must_use]
    pub fn with(mut self, since: Instant, note: &[u8]) -> Self {
        self.here = u32::try_from(since.elapsed().as_millis()).unwrap_or(u32::MAX);
        if note.len() <= MAX_NOTE {
            self.note = note.to_vec();
        }
        self
    }

    /// Whether `them` said this to `me` in the network whose secret this is.
    #[must_use]
    pub fn holds(&self, secret: &[u8; 32], them: &PeerId, me: &PeerId) -> bool {
        self.tag == tag(secret, them, me)
            && verify_signature(
                &hash_fields_bytes(&[TAG_MEMBER, &self.tag]),
                &self.signature,
                &self.member,
            )
            .is_ok()
    }

    /// For a session.
    #[must_use]
    pub fn about(mut self, kind: Kind, session: Id, got: u64) -> Self {
        self.kind = kind;
        self.session = session;
        self.got = got;
        self
    }

    /// With something to say in place of the note.
    #[must_use]
    pub fn saying(mut self, note: Vec<u8>) -> Self {
        self.note = note;
        self
    }

    fn write(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(HELLO);
        out.push(self.kind as u8);
        out.extend(self.tag);
        out.extend(self.member);
        out.extend(self.signature);
        out.extend(self.session);
        out.extend(self.got.to_be_bytes());
        out.extend(self.here.to_be_bytes());
        out.extend((self.note.len() as u16).to_be_bytes());
        out.extend(&self.note);
        out
    }

    /// The head of what was said, and how long the note behind it is.
    fn read(raw: &[u8; HELLO]) -> Option<(Self, usize)> {
        let kind = match raw[0] {
            1 => Kind::Greet,
            2 => Kind::Open,
            3 => Kind::Resume,
            4 => Kind::Gone,
            5 => Kind::Meet,
            6 => Kind::Pass,
            7 => Kind::Passed,
            _ => return None,
        };
        let note = usize::from(u16::from_be_bytes([raw[157], raw[158]]));
        if note > MAX_NOTE {
            return None;
        }
        Some((
            Self {
                kind,
                tag: raw[1..33].try_into().ok()?,
                member: raw[33..65].try_into().ok()?,
                signature: raw[65..129].try_into().ok()?,
                session: raw[129..145].try_into().ok()?,
                got: u64::from_be_bytes(raw[145..153].try_into().ok()?),
                here: u32::from_be_bytes(raw[153..157].try_into().ok()?),
                note: Vec::new(),
            },
            note,
        ))
    }
}

/// Say `hello` on `stream`.
///
/// # Errors
///
/// When the stream is gone.
pub async fn say<S: AsyncWrite + Unpin>(stream: &mut S, hello: &Hello) -> io::Result<()> {
    let said = async {
        stream.write_all(&hello.write()).await?;
        stream.flush().await
    };
    tokio::time::timeout(PATIENCE, said)
        .await
        .map_err(|_| io::ErrorKind::TimedOut)?
}

/// Say on `stream` that what it was opened for is over here, and let that out.
pub async fn refuse<S: AsyncWrite + Unpin>(mut stream: S, answer: Hello) {
    let session = answer.session;
    if say(&mut stream, &answer.about(Kind::Gone, session, 0))
        .await
        .is_ok()
    {
        let _ = tokio::time::timeout(PATIENCE, stream.close()).await;
    }
}

/// Hear the other side's part on `stream`.
///
/// # Errors
///
/// When it says something else, says nothing in time, or is gone.
pub async fn hear<S: AsyncRead + Unpin>(stream: &mut S) -> io::Result<Hello> {
    let heard = async {
        let mut raw = [0u8; HELLO];
        stream.read_exact(&mut raw).await?;
        let (mut hello, note) =
            Hello::read(&raw).ok_or_else(|| io::Error::from(io::ErrorKind::InvalidData))?;
        hello.note = vec![0; note];
        stream.read_exact(&mut hello.note).await?;
        Ok(hello)
    };
    tokio::time::timeout(PATIENCE, heard)
        .await
        .map_err(|_| io::ErrorKind::TimedOut)?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(n: u8) -> KeyPair {
        match KeyPair::from_seed(&[n; 32]) {
            Ok(key) => key,
            Err(_) => panic!("key"),
        }
    }

    #[test]
    fn garden_greeting_needs_the_secret_and_the_pair_it_was_made_for() {
        let (a, b, c) = (PeerId::random(), PeerId::random(), PeerId::random());
        let hello = Hello::new(&[1; 32], &key(7), &a, &b).about(Kind::Resume, [9; 16], 70_000);
        assert!(hello.holds(&[1; 32], &a, &b));
        // Another garden, another listener, another speaker, the way back.
        assert!(!hello.holds(&[2; 32], &a, &b));
        assert!(!hello.holds(&[1; 32], &a, &c));
        assert!(!hello.holds(&[1; 32], &c, &b));
        assert!(!hello.holds(&[1; 32], &b, &a));
        // Nobody speaks for another member.
        let mut other = hello.clone();
        other.member = key(8).public_key_bytes();
        assert!(!other.holds(&[1; 32], &a, &b));
    }

    #[tokio::test]
    async fn garden_greeting_reads_back() {
        let (a, b) = (PeerId::random(), PeerId::random());
        let hello = Hello::new(&[1; 32], &key(7), &a, &b).about(Kind::Open, [3; 16], 12);
        let since = Instant::now()
            .checked_sub(Duration::from_secs(9))
            .unwrap_or_else(Instant::now);
        let full = hello.clone().with(since, b"two of us");
        assert!((9_000..10_000).contains(&full.here));
        for hello in [hello.clone(), full] {
            let mut said = libp2p::futures::io::Cursor::new(Vec::new());
            assert!(say(&mut said, &hello).await.is_ok());
            said.set_position(0);
            assert_eq!(hear(&mut said).await.ok(), Some(hello));
        }
        // A note nobody would read to its end is not said at all.
        assert!(hello
            .clone()
            .with(since, &[7; MAX_NOTE + 1])
            .note
            .is_empty());
        let mut bad = hello.write();
        bad[0] = 9;
        assert!(hear(&mut libp2p::futures::io::Cursor::new(bad))
            .await
            .is_err());
        let mut long = hello.write();
        (long[157], long[158]) = (0xff, 0xff);
        assert!(hear(&mut libp2p::futures::io::Cursor::new(long))
            .await
            .is_err());
    }
}
