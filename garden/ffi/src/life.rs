//! A garden as this phone lives in it: what its members share, who is here,
//! what is being said. The chain and the node are the record; this is the
//! reading of them, kept in memory and made again at every start.
//!
//! Three threads work for each garden that runs. One looks at the chain and the
//! chats and tells the page what changed. One plants: it takes what the user
//! shares, seals it, registers it, mints the record over it and hands every
//! member's phone its share, and goes on until all of them have it. One keeps:
//! it reads what others shared while they are here, so it opens later when
//! they are not. The page never waits for any of them.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError, Weak};
use std::time::{Duration, Instant};

use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::core::transaction::TransactionType;
use budlum_core::garden::invite::GardenInvite;
use budlum_core::garden::pulse;
use budlum_core::socialfi::{NftMeta, NftMintData, VaultTx};
use budlum_core::validators::ValidatorTx;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::broadcast;

use crate::blocks::Blocks;
use crate::device::{ChatMarks, Seen};
use crate::film::Hand;
use crate::land::Land;
use crate::lane::{Hears, Lanes, Member};
use crate::methods::{refuse, Refusal};
use crate::near::{Near, SOUGHT};
use crate::out::Wishes;
use crate::rest::{until_the_minute, Looks};
use crate::rpc::Rpc;
use crate::seats::Seats;
use crate::soil::{number, Soil, Unread};

/// The commitment of a sealed post's metadata: the chain keeps this and no
/// name, tag or text.
const TAG_POST_META: &[u8] = b"BDLM_GARDEN_POST_META_V1";
/// The longest document read from the garden: a post's text and what it names.
const MAX_DOC_BYTES: u64 = 256 * 1024;
/// The longest text of one post.
pub const MAX_TEXT_BYTES: usize = 64 * 1024;
/// Pictures and files one post carries.
pub const MAX_MEDIA: usize = 10;
/// The longest name of a member or a list.
pub const MAX_NAME_CHARS: usize = 48;
/// Newest records asked of the node at once.
const FEED_WINDOW: u64 = 100;
/// How long a ring is worth answering.
const RING_SECS: u64 = 45;
/// Between two looks while someone waits for what they show, and while
/// nobody does. When nothing goes on either, they rest ([`crate::rest`]).
const LOOK_OPEN: Duration = Duration::from_millis(900);
/// The same for a garden the open page asked nothing of for a while.
const LOOK_NEAR: Duration = Duration::from_secs(2);
const ASKED_FOR: u64 = 30_000;
const LOOK_IDLE: Duration = Duration::from_secs(6);
/// Between two looks when something has happened since the first of them: a
/// message is not kept waiting, and a hundred blocks are not a hundred looks.
const LOOK_SOON: Duration = Duration::from_millis(400);
/// And after another phone has knocked.
const LOOK_KNOCKED: Duration = Duration::from_millis(100);
/// How long what is said waits for a node that is only being started.
const NODE_COMES: Duration = Duration::from_secs(20);
/// Where what is still owed to somebody lies, one file for each message; and
/// when this phone came upon what does not open.
const OWED: &str = "outbox";
/// How long what nobody is there for lies until it is looked at again.
const POST_IDLE: Duration = Duration::from_secs(3600);
/// See [`OWED`].
const STOOD: &str = "later.json";
/// How long a phone that asks to be let in hears nothing before it says so.
const ASKED_LONG: Duration = Duration::from_secs(90);
/// The longest title of a post, in characters.
const MAX_TITLE_CHARS: usize = 120;
/// How often this phone looks for copies of what is no longer in the garden.
const SWEEP: Duration = Duration::from_secs(20 * 60);
/// A message carries so many bytes itself, and more of them stay with whoever
/// sent it until the others open it.
const LARGE: u64 = 512 * 1024;
/// The most a message carried before that was so.
const MOST_BEFORE: u64 = 64 << 20;
/// So much of what says more than it weighs is kept of the chats. The apps
/// before let such messages go, and they are to stand there still; but whoever
/// sends one after the other must not fill this phone.
const ROOM: u64 = 128 << 20;
/// So long the last word of a call is still brought to whoever is connected.
const LAST_WORD: Duration = Duration::from_secs(12);
/// Where the order is kept in which the members of a garden came.
const SEATS: &str = "seats.json";
/// How long after its last frame a call is over, however it ended.
const CALL_OVER: Duration = Duration::from_secs(100);
/// Where what was said out on the land is kept: its chain is another one every
/// month, and the sessions go with it.
const TALKS: &str = "talks";
/// So much of one talk is kept that way.
const MOST_TALK: usize = 600;
/// How often somebody out there is looked for again to whom something is still
/// to be said, while a page is open and while none is, and for how long each
/// time. They may have come back by then.
const SEEKS_OPEN: Duration = Duration::from_secs(45);
const SEEKS: Duration = Duration::from_secs(10 * 60);
const SEEKS_FOR: Duration = Duration::from_secs(25);
/// So often what the chain says of who has made something is read.
const MAKERS: Duration = Duration::from_secs(5 * 60);
/// So many words somebody may be told who has never answered: the node of
/// whoever hears them takes no more.
const UNANSWERED: usize = 8;

/// Seconds since 1970.
#[must_use]
pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// Milliseconds since 1970.
#[must_use]
pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

/// A picture or a file a document names: an object of its own.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Media {
    /// The object that holds it.
    pub object: String,
    /// Its media type, as its author named it.
    #[serde(rename = "type")]
    pub media_type: String,
    /// Its size in pixels, when it is a picture or a video.
    #[serde(default)]
    pub width: u32,
    /// See `width`.
    #[serde(default)]
    pub height: u32,
    /// Its file name, for a file.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    /// Its length.
    #[serde(default)]
    pub bytes: u64,
    /// It is no object of the chain: it stays with whoever shared it, and
    /// comes from there ([`crate::keep`]).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub kept: bool,
}

/// What an object a member minted says, once it is opened.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Doc {
    /// Something shared with the garden.
    Post {
        /// When, by its author's clock, in milliseconds.
        at: u64,
        /// What it is called, when it is called something.
        #[serde(default, skip_serializing_if = "String::is_empty")]
        title: String,
        /// The text.
        #[serde(default)]
        text: String,
        /// Pictures and files.
        #[serde(default)]
        media: Vec<Media>,
    },
    /// What a member wants to be called. The newest one stands.
    Profile {
        /// When.
        at: u64,
        /// The name.
        name: String,
        /// A line about them.
        #[serde(default)]
        about: String,
        /// Their picture.
        #[serde(default)]
        avatar: Option<Media>,
    },
    /// A list: the folder token's name.
    List {
        /// When.
        at: u64,
        /// The name.
        name: String,
    },
    /// Another member's post in a list of this one's. A folder of the chain
    /// holds its owner's records and nobody else's, so what it holds of the
    /// others' is a note that names their post. The post stays its author's:
    /// when they take it back, the note names nothing and shows nothing.
    Kept {
        /// When.
        at: u64,
        /// The post's number.
        post: u64,
        /// The post's object.
        object: String,
    },
    /// What a member says under a post.
    Word {
        /// When.
        at: u64,
        /// The post's number.
        post: u64,
        /// The word it answers, when it answers one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to: Option<u64>,
        /// The text.
        text: String,
    },
    /// How much a member likes which posts: the sparkle under each, so many of
    /// its four parts, and none of them is an answer as well. The newest one
    /// stands.
    Marks {
        /// When.
        at: u64,
        /// The posts and the step of each, nought to four.
        marks: Vec<(u64, u8)>,
    },
}

/// The steps of a sparkle, and the most posts one member marks.
const STEPS: u8 = 4;
const MAX_MARKS: usize = 4_000;
/// The longest word under a post, in bytes.
const MAX_WORD_BYTES: usize = 4 * 1024;
/// How long a mark waits for the next tap before it is planted.
const MARK_WAIT_MS: u64 = 2_500;

impl Doc {
    /// Read a document from opened content. Content of another shape is not
    /// one: whoever wrote it, nothing of it is shown.
    #[must_use]
    pub fn read(content: &[u8]) -> Option<Self> {
        let mut doc: Self = serde_json::from_slice(content).ok()?;
        match &mut doc {
            Self::Post {
                title, text, media, ..
            } => {
                if text.len() > MAX_TEXT_BYTES || media.len() > MAX_MEDIA {
                    return None;
                }
                *title = short(title, MAX_TITLE_CHARS);
                media.retain(|m| crate::soil::parse32(&m.object).is_some());
                if title.is_empty() && text.trim().is_empty() && media.is_empty() {
                    return None;
                }
            }
            Self::Profile {
                name,
                about,
                avatar,
                ..
            } => {
                *name = short(name, MAX_NAME_CHARS);
                *about = short(about, 160);
                if avatar
                    .as_ref()
                    .is_some_and(|m| crate::soil::parse32(&m.object).is_none())
                {
                    *avatar = None;
                }
                if name.is_empty() {
                    return None;
                }
            }
            Self::List { name, .. } => {
                *name = short(name, MAX_NAME_CHARS);
                if name.is_empty() {
                    return None;
                }
            }
            Self::Kept { object, .. } => {
                crate::soil::parse32(object)?;
            }
            Self::Word { text, .. } => {
                if text.trim().is_empty() || text.len() > MAX_WORD_BYTES {
                    return None;
                }
            }
            Self::Marks { marks, .. } => {
                marks.truncate(MAX_MARKS);
                marks.retain(|(_, step)| *step <= STEPS);
            }
        }
        Some(doc)
    }

    const fn at(&self) -> u64 {
        match self {
            Self::Post { at, .. }
            | Self::Profile { at, .. }
            | Self::List { at, .. }
            | Self::Kept { at, .. }
            | Self::Word { at, .. }
            | Self::Marks { at, .. } => *at,
        }
    }
}

/// `text` on one line, trimmed and at most `max` characters.
fn short(text: &str, max: usize) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|c| !c.is_control())
        .take(max)
        .collect()
}

/// One minted record of the garden and what this phone read of it.
#[derive(Debug, Clone)]
struct Shared {
    owner: String,
    object: String,
    doc: Option<Doc>,
    unread: Option<Unread>,
    tries: u32,
    next: Option<Instant>,
}

/// A picture or file on its way into the soil.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Seed {
    /// The file the page handed over, by its upload name.
    pub upload: String,
    /// What it will be named in the document; its object is empty until it is
    /// planted.
    #[serde(flatten)]
    pub media: Media,
    /// Its object, sealed and not known to be in the garden yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sealed: Option<String>,
}

/// Something this user shared that is not in the garden yet. It is on disk
/// until it is, so a phone that stops goes on where it was.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Pending {
    /// Its name on this phone.
    pub id: String,
    /// What it will say.
    pub doc: Doc,
    /// The files it carries.
    #[serde(default)]
    pub seeds: Vec<Seed>,
    /// The list it goes into, for a note of another's post.
    #[serde(default)]
    pub list: Option<u64>,
    /// Not to be planted before this, in milliseconds since 1970: it may still
    /// change.
    #[serde(default)]
    pub not_before: u64,
    /// The document's object, sealed and not known to be in the garden yet.
    #[serde(default)]
    pub sealed: Option<String>,
    /// The document's object, once planted.
    #[serde(default)]
    pub object: Option<String>,
    /// Whether the record over it was minted.
    #[serde(default)]
    pub minted: bool,
    /// Why it stopped, when it did: a code the page translates.
    #[serde(default)]
    pub failed: Option<String>,
    /// The node's own words for it.
    #[serde(default)]
    pub detail: Option<String>,
}

/// One message of a chat, opened.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    /// Who sent it.
    pub sender: String,
    /// Its place in its sender's chain.
    pub seq: u64,
    /// The last link of that chain it goes on to: a long one is in several.
    pub last: u64,
    /// When, by its sender's clock, in milliseconds.
    pub at: u64,
    /// `text`, `voice`, `image` or `file`, or [`LATER`].
    pub kind: String,
    /// Its text, or its file name.
    pub text: String,
    /// Its media type, when it carries bytes.
    pub media_type: String,
    /// The message it answers, as the page names one.
    pub to: Option<String>,
    /// Its number, when it was said to the whole garden.
    pub group: Option<u64>,
    /// The bytes it carries.
    pub body: Vec<u8>,
    /// What it carries is too large for that: its name at whoever sent it,
    /// and its length.
    pub kept: Option<(String, u64)>,
}

/// The kind of a message this app cannot open: a later one wrote it in a way it
/// does not know, or what came of it does not open at all. It stands where it
/// was said, so that whoever reads the chat knows of it and can come by a newer
/// app, and nothing that was said after it waits for it.
pub const LATER: &str = "later";

impl Message {
    /// One of [`LATER`]: all that is known of it is who said it and where it
    /// stands, unless its `head` can be read.
    fn later(sender: &str, (seq, last): (u64, u64), head: Option<MessageHead>) -> Self {
        let head = head.unwrap_or_default();
        Self {
            sender: sender.to_string(),
            seq,
            last,
            at: head.at.min(now_ms()),
            kind: LATER.into(),
            text: String::new(),
            media_type: String::new(),
            to: None,
            group: head.g,
            body: Vec::new(),
            kept: None,
        }
    }

    /// What the page names it by: its sender, and its place in their chain or
    /// its number in the garden.
    fn id(&self) -> String {
        let sender = self.sender.trim_start_matches("0x");
        format!("{sender}-{}", self.group.unwrap_or(self.seq))
    }
}

/// The head line of a message on the wire: one line of JSON, then its bytes.
#[derive(Debug, Default, Serialize, Deserialize)]
struct MessageHead {
    k: String,
    at: u64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    n: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    t: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    r: Option<String>,
    /// Said to the whole garden, and its number there. A garden of more than
    /// eight has several sessions for that, so its place in a chain names it
    /// in one of them alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    g: Option<u64>,
    /// What it carries, when that stays with its sender.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    o: Option<(String, u64)>,
}

/// Whether `id` names a message: its sender, and its place in their chain.
#[must_use]
pub fn is_message_id(id: &str) -> bool {
    id.split_once('-').is_some_and(|(sender, seq)| {
        crate::soil::parse32(sender).is_some()
            && !sender.starts_with("0x")
            && seq.parse::<u64>().is_ok()
    })
}

/// Two who write to each other for the first time at the same moment, or while
/// one of them is away, begin two sessions, and theirs is one chat all the
/// same. In it a place in a chain names a message in one session alone. So the
/// messages of all but the first session have that session's mark in their
/// number, above everything a place or a number in the garden comes to.
const MARKED: u64 = 1 << 63;
fn mark_of(session: &str) -> u64 {
    let start = session.trim_start_matches("0x").get(..8);
    let start = start.and_then(|hex| u64::from_str_radix(hex, 16).ok());
    MARKED | (start.unwrap_or_default() << 32)
}
fn numbered(id: &str, number: impl Fn(u64) -> u64) -> String {
    let parts = id.split_once('-');
    let parts = parts.and_then(|(sender, n)| Some((sender, n.parse::<u64>().ok()?)));
    parts.map_or_else(
        || id.to_string(),
        |(sender, n)| format!("{sender}-{}", number(n)),
    )
}
/// What the message called `id` in `session` is called in the chat, or in the
/// session `first`.
fn from_session(id: &str, session: &str, first: &str) -> String {
    numbered(id, |n| {
        let marked = if n < 1 << 32 { mark_of(session) | n } else { n };
        if marked & !0xffff_ffff == mark_of(first) {
            marked & 0xffff_ffff
        } else {
            marked
        }
    })
}

/// The wire form of a message. `to` is the one it answers, and `group` its
/// number when it is said to the whole garden.
#[must_use]
pub fn write_message(
    kind: &str,
    name: &str,
    media_type: &str,
    to: Option<String>,
    group: Option<u64>,
    body: &[u8],
    kept: Option<(String, u64)>,
) -> Vec<u8> {
    let head = MessageHead {
        k: kind.to_string(),
        at: now_ms(),
        n: name.to_string(),
        t: media_type.to_string(),
        r: to,
        g: group,
        o: kept,
    };
    let mut out = serde_json::to_vec(&head).unwrap_or_default();
    out.push(b'\n');
    out.extend_from_slice(body);
    out
}

/// The head line of a message, and what comes after it.
fn head_of(raw: &[u8]) -> Option<(MessageHead, &[u8])> {
    let end = raw.iter().position(|b| *b == b'\n')?;
    let head = serde_json::from_slice(raw.get(..end)?).ok()?;
    Some((head, raw.get(end + 1..)?))
}

/// Read the wire form back; anything else is no message.
#[must_use]
pub fn read_message(sender: &str, seq: u64, raw: &[u8]) -> Option<Message> {
    let (head, body) = head_of(raw)?;
    let body = body.to_vec();
    let known = matches!(head.k.as_str(), "text" | "voice" | "image" | "file");
    if !known {
        return None;
    }
    let text = if head.k == "text" {
        String::from_utf8(body.clone()).ok()?
    } else {
        short(&head.n, 120)
    };
    // What it names has no name anything here can have.
    let named = |name: &str| crate::soil::parse32(name).is_some();
    if head.o.as_ref().is_some_and(|(name, _)| !named(name)) {
        return None;
    }
    Some(Message {
        sender: sender.to_string(),
        seq,
        last: seq,
        // A phone whose clock is ahead said it now: what comes after it is not
        // put before it.
        at: head.at.min(now_ms()),
        body: if head.k == "text" { Vec::new() } else { body },
        kind: head.k,
        text,
        media_type: head.t,
        to: head.r.filter(|id| is_message_id(id)),
        group: head.g,
        kept: head.o,
    })
}

/// The number in the garden of a message that does not say its own: where it
/// stands. It is above every place in a chain, marked like nothing else, and
/// small enough for every reader of JSON.
const PLACED: u64 = 1 << 52;
fn placed(session: &str, seq: u64) -> u64 {
    let mark = (mark_of(session) & !MARKED) >> 32;
    PLACED | ((mark & 0xf_ffff) << 32) | (seq & 0xffff_ffff)
}
fn is_placed(number: u64) -> bool {
    number & PLACED != 0
}

/// What this phone said to the whole garden and the node has not yet taken for
/// everybody: a session could not be opened, or nothing could be put in it.
/// It is said all the same. It stands in the talk from the moment it was
/// written, on the disk as well, and goes to each of them as soon as it can.
struct Owed {
    message: Message,
    list: OwedTo,
    /// When it is tried again, and how often it was.
    next: Instant,
    tries: u32,
}

/// To whom, as it stands on the disk before the message as it is on the wire.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct OwedTo {
    /// Whom it still has to go to. Nobody yet when nobody else was in the
    /// garden: then it is for whoever comes first.
    to: Option<BTreeSet<String>>,
    /// Who is not to have it.
    without: BTreeSet<String>,
    /// Where the node has taken it already: each session, and the first link
    /// it has there. A look that fails finds nothing of it, and what is taken
    /// back is taken back there as well.
    #[serde(default)]
    places: BTreeSet<(String, u64)>,
}

/// What lies on the disk of one [`Owed`]: to whom, and what.
fn owed_in(file: &Path) -> Option<(OwedTo, Vec<u8>)> {
    let mut all = std::fs::read(file).ok()?;
    let end = all.iter().position(|b| *b == b'\n')?;
    let list = serde_json::from_slice(all.get(..end)?).ok()?;
    Some((list, all.split_off(end + 1)))
}

/// What [`Owed`] lies in `dir`.
fn read_owed(dir: &Path, me: &str) -> BTreeMap<u64, Owed> {
    let files = std::fs::read_dir(dir).into_iter().flatten().flatten();
    let one = |file: std::fs::DirEntry| {
        let name = file.file_name();
        let number = u64::from_str_radix(name.to_str()?, 16).ok()?;
        let (list, raw) = owed_in(&file.path())?;
        let message = read_message(me, 0, &raw).filter(|m| m.group == Some(number))?;
        let (next, tries) = (Instant::now(), 0);
        let owed = Owed {
            message,
            list,
            next,
            tries,
        };
        Some((number, owed))
    };
    files.filter_map(one).collect()
}

/// What one party said, as it is read one message after the other.
struct Chain {
    sender: String,
    /// The link the next message begins with.
    next: u64,
    /// What does not open, since the last one that does.
    shut: Vec<Message>,
}

/// What came of one answer of the node.
enum Took {
    /// There is no more.
    Nothing,
    /// Something this app cannot open.
    Shut,
    One(Box<Message>),
}

impl Chain {
    fn new(sender: &str, next: u64) -> Self {
        Self {
            sender: sender.to_string(),
            next,
            shut: Vec::new(),
        }
    }

    /// Links that do not open, one after the other: that is one message that
    /// is long, as far as anybody can tell.
    fn shuts(&mut self, first: u64, last: u64, head: Option<MessageHead>) {
        match self.shut.last_mut().filter(|one| one.last + 1 == first) {
            Some(one) if head.is_none() => one.last = last,
            _ => (self.shut).push(Message::later(&self.sender, (first, last), head)),
        }
    }

    /// Take in what the node answered, and `play` the video in it. It has said
    /// which links it passed over on its way to the next message.
    fn takes(&mut self, answer: &Value, play: &dyn Fn(&[u8]) -> Option<Vec<u8>>) -> Took {
        for seq in links_of(answer, "unopened").range(self.next..) {
            self.shuts(*seq, *seq, None);
            self.next = seq + 1;
        }
        let place = |field: &str| answer.get("message")?.get(field)?.as_u64();
        let (Some(first), Some(last)) = (place("first_seq"), place("last_seq")) else {
            return Took::Nothing;
        };
        self.next = last + 1;
        let content = |answer: &Value| {
            let hex = answer.get("message")?.get("content_hex")?.as_str()?;
            hex::decode(hex).ok()
        };
        let raw = content(answer).and_then(|video| play(&video));
        let raw = raw.as_deref();
        if let Some(read) = raw.and_then(|raw| read_message(&self.sender, first, raw)) {
            return Took::One(Box::new(Message { last, ..read }));
        }
        // Without a beginning it is the rest of one whose beginning is lost.
        self.shuts(first, last, raw.and_then(head_of).map(|(head, _)| head));
        Took::Shut
    }
}

/// The links an answer of the node names under `field`.
fn links_of(answer: &Value, field: &str) -> BTreeSet<u64> {
    let links = answer.get(field).cloned();
    links
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default()
}

/// One chat or call as this phone knows it.
#[derive(Debug, Clone, Default)]
struct Chat {
    parties: Vec<String>,
    call: bool,
    /// This phone opened it for the whole garden. Whether it is for that is
    /// said by what is said in it; until then only its opener knows.
    talk: bool,
    /// How a call rings, for a page that is opened by its notification, and
    /// since when.
    rung: Option<(Instant, Value)>,
    /// Since when it is known that somebody calls here, while the word that
    /// says how it rings has not come yet: over a slow way it comes later than
    /// the call itself.
    unheard: Option<Instant>,
    opener: String,
    /// Links in all its parties' chains: it moves when anything is said.
    links: u64,
    /// The first of this phone's links that somebody who is still in the
    /// garden has not taken yet.
    waits_from: Option<u64>,
    /// This phone is new, and has not yet back from everybody what it once
    /// said in it: nothing can be said in it until then.
    lost: bool,
    /// The links that were taken back, in all its parties' chains.
    withdrawn: u64,
    /// The node did not say all of it when it was last read: how often in a
    /// row, and since when.
    behind: Option<(u32, Instant)>,
    /// The link each party's next message begins with.
    next: BTreeMap<String, u64>,
    messages: Vec<Message>,
    /// When this phone last had something to do with it, for a call.
    touched: Option<Instant>,
    /// It is from a month whose chain is over. It is kept, and nothing is said
    /// in it any more: what comes now is in another session of the same chat.
    past: bool,
}

impl Chat {
    /// Whether it is one of those in which the whole garden talks.
    fn is_talk(&self) -> bool {
        self.talk || self.messages.iter().any(|m| m.group.is_some())
    }

    /// Whether this is said to the whole garden cannot be read in a message
    /// that does not open. It is where everything else in its session is, and
    /// where nothing else is, in one of more than two.
    fn is_all_talk(&self) -> bool {
        let opens = |m: &&Message| m.kind != LATER;
        let of = |group: bool| {
            let mut all = self.messages.iter().filter(opens);
            all.any(|m| m.group.is_some() == group)
        };
        self.talk || of(true) || (self.parties.len() > 2 && !of(false))
    }

    /// Whether what the node did not say is asked for again now: soon at
    /// first, and less often while it goes on saying nothing.
    fn reads_again(&self) -> bool {
        self.behind.is_some_and(|(times, at)| {
            let pause = Duration::from_millis(500) * (1 << times.min(9));
            at.elapsed() >= pause
        })
    }

    /// Whether its parties speak with each other in it and with nobody else.
    fn is_chat(&self) -> bool {
        !self.call && (self.own().next().is_some() || !self.is_talk())
    }

    /// What was said to its parties alone.
    fn own(&self) -> impl DoubleEndedIterator<Item = &Message> {
        self.messages.iter().filter(|m| m.group.is_none())
    }

    /// The messages `me` sent that not everybody has taken yet.
    fn waits(&self, me: &str) -> BTreeSet<(String, u64)> {
        let Some(from) = self.waits_from else {
            return BTreeSet::new();
        };
        self.messages
            .iter()
            .filter(|m| m.sender == me && m.last >= from)
            .map(|m| (m.sender.clone(), m.seq))
            .collect()
    }
}

/// How a call that came rings.
enum Rings {
    /// It does, and this is what the page is told of it.
    Now(Value),
    /// It did, while this phone was away.
    Before,
    /// Nobody has said yet.
    Unheard,
}

/// The sessions that are one chat with `session`: those between the same
/// people in which nobody speaks to the whole garden. The first of them is
/// the one the chat is called by and what is said now goes into, and it is
/// the same one on every phone.
fn together<'a>(st: &'a State, session: &str) -> Vec<(&'a String, &'a Chat)> {
    let Some((id, chat)) = st.chats.get_key_value(session) else {
        return Vec::new();
    };
    if !chat.is_chat() {
        return vec![(id, chat)];
    }
    let of = |c: &'a Chat| c.parties.iter().collect::<BTreeSet<&String>>();
    let parties = of(chat);
    let all = st.chats.iter().filter(|(_, c)| c.is_chat());
    let mut all: Vec<(&String, &Chat)> = all.filter(|(_, c)| of(c) == parties).collect();
    in_order(&mut all);
    all
}

/// The names of the sessions that are one chat with `session`, the chat's
/// own first.
fn names(st: &State, session: &str) -> Vec<String> {
    let mut names: Vec<String> = together(st, session)
        .into_iter()
        .map(|(id, _)| id.clone())
        .collect();
    if names.is_empty() {
        names.push(session.to_string());
    }
    names
}

/// Every chat once, as the sessions it consists of.
fn firsts(st: &State) -> Vec<Vec<(&String, &Chat)>> {
    let mut chats: BTreeMap<Vec<&String>, Vec<(&String, &Chat)>> = BTreeMap::new();
    for (id, chat) in st.chats.iter().filter(|(_, c)| c.is_chat()) {
        let mut parties: Vec<&String> = chat.parties.iter().collect();
        parties.sort();
        chats.entry(parties).or_default().push((id, chat));
    }
    let mut chats: Vec<_> = chats.into_values().collect();
    chats.iter_mut().for_each(|all| in_order(all));
    chats
}

/// The sessions of one chat as every phone has them. One in which nothing was
/// said yet is perhaps for the whole garden, and comes last.
fn in_order(all: &mut [(&String, &Chat)]) {
    all.sort_by_key(|(id, c)| (c.own().next().is_none(), *id));
}

/// The chain a message stands in, as this phone notes how far it was seen.
fn chain_of(session: &str, m: &Message) -> String {
    format!("{session}/{}", m.sender)
}

/// Up to where all of `theirs` was seen by whoever looks at it now.
fn seen_of(theirs: &[(&str, &Message)]) -> Seen {
    let mut seen = Seen::new();
    for (session, m) in theirs {
        let upto = seen.entry(chain_of(session, m)).or_default();
        *upto = (*upto).max(m.seq + 1);
    }
    seen
}

/// How many of `theirs` were not seen yet, by what was noted under any of the
/// `names` the chat has.
fn unread(theirs: &[(&str, &Message)], names: &[&str], all: &BTreeMap<String, ChatMarks>) -> usize {
    let marks = || names.iter().filter_map(|name| all.get(*name));
    if marks().all(|m| m.seen.is_empty()) {
        // A version before noted how many they were in each of its sessions.
        let left = |name: &&str| {
            let there = match names {
                [_] => theirs.len(),
                _ => theirs.iter().filter(|(session, _)| session == name).count(),
            };
            let read = all.get(*name).map_or(0, |m| m.read);
            there.saturating_sub(usize::try_from(read).unwrap_or(usize::MAX))
        };
        return names.iter().map(left).sum();
    }
    let new = |(session, m): &&(&str, &Message)| {
        let chain = chain_of(session, m);
        let upto = marks().filter_map(|k| k.seen.get(&chain)).max();
        upto.is_none_or(|upto| m.seq >= *upto)
    };
    theirs.iter().filter(new).count()
}

/// The parties of a session at most, the node's own bound.
const MOST_PARTIES: usize = 8;
/// A session, and who of the others is told what is said in it.
type Told = (String, BTreeSet<String>);

/// Something for the user while no page is open to show it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notice {
    /// The chat it belongs to, or the garden when everybody in it was told.
    pub session: String,
    /// Every name this phone may know that chat by.
    pub names: Vec<String>,
    /// The address of whoever it is from.
    pub who: String,
    /// What they are called: a name, or the start of that address.
    pub from: String,
    /// `text`, `voice`, `image`, `file`, `call` or [`LATER`].
    pub kind: String,
    /// The text of a text message, its first words.
    pub text: String,
}

/// Where notices go.
pub type Bell = Arc<dyn Fn(Notice) + Send + Sync>;

#[derive(Default)]
struct State {
    height: Option<u64>,
    /// The height the records were last read at.
    read: Option<(u64, String)>,
    /// When the height last moved.
    moved: Option<Instant>,
    /// Since when this phone asks to be let in.
    asking: Option<Instant>,
    /// The members whose phones this one is connected to now.
    here: BTreeSet<String>,
    /// Since when each of them is.
    since: BTreeMap<String, Instant>,
    /// How each of them is reached.
    ways: BTreeMap<String, &'static str>,
    /// What this user calls the others.
    nicks: BTreeMap<String, String>,
    members: Vec<String>,
    shared: BTreeMap<u64, Shared>,
    /// Every record up to here was seen or asked for once.
    walked: u64,
    /// The garden's records were all looked through since the start.
    whole: bool,
    pending: BTreeMap<String, Pending>,
    /// What somebody wanted to see while nobody who has it was here.
    wanted: BTreeSet<String>,
    chats: BTreeMap<String, Chat>,
    /// What was said to everybody and is still to go to some, by its number.
    owed: BTreeMap<u64, Owed>,
    lists: BTreeMap<u64, Vec<u64>>,
    /// Why the invite did not admit this phone, when it did not.
    join_refused: Option<String>,
    /// Out on the land, whoever is there is called what they are called there;
    /// and each member by the name of their node.
    land: Option<Arc<Land>>,
    peers: BTreeMap<String, String>,
    /// Every session the node has was looked at since the start.
    listened: bool,
}

impl State {
    /// The message that is called `id` in `session`. What the whole garden is
    /// told stands under the garden's name until a session has it, and is found
    /// by that afterwards as well.
    fn message(&self, garden: &str, session: &str, id: &str) -> Option<&Message> {
        if session == garden {
            let owed = self.owed.values().map(|one| &one.message);
            let said = self.chats.values().flat_map(|chat| &chat.messages);
            let mut all = owed.chain(said.filter(|m| m.group.is_some()));
            return all.find(|m| m.id() == id);
        }
        let id = from_session(id, session, session);
        let messages = &self.chats.get(session)?.messages;
        messages.iter().find(|m| m.id() == id)
    }

    /// Whether a session has what this phone, `me`, said to everybody under
    /// this number.
    fn has_said(&self, me: &str, number: u64) -> bool {
        let mut said = self.chats.values().flat_map(|chat| &chat.messages);
        said.any(|m| m.group == Some(number) && m.sender == me)
    }

    /// Somebody came, or is new: what is owed is tried now.
    fn hurry(&mut self) {
        for one in self.owed.values_mut() {
            (one.next, one.tries) = (Instant::now(), 0);
        }
    }

    /// These members are here now.
    fn now_here(&mut self, here: BTreeSet<String>) {
        self.since.retain(|who, _| here.contains(who));
        for who in &here {
            self.since.entry(who.clone()).or_insert_with(Instant::now);
        }
        self.here = here;
    }
}

/// Where a garden is kept: its name, its own directory, and the one a page's
/// uploads come to, whichever garden they are for.
pub struct Place {
    /// Its chain id as it is written, `0x` and sixteen digits.
    pub garden: String,
    /// Its own directory.
    pub dir: PathBuf,
    /// Where uploads arrive.
    pub uploads: PathBuf,
    /// Where what is worth something only now goes to the pages.
    pub pages: Pages,
    /// It is no garden but the land all wallets of the testnet share.
    pub open: Option<Open>,
    /// Where it is kept what the others of a garden were seen to look like.
    pub seen: Option<Arc<crate::out::Seen>>,
}

/// What belongs to a life out on the land, where nobody is a member with the
/// others and everybody may talk with everybody: the land, who is near on it,
/// and what this user wants to be there.
#[derive(Clone)]
pub struct Open {
    pub land: Arc<Land>,
    pub near: Arc<Near>,
    pub wishes: Arc<Wishes>,
}

/// What goes to the pages as bytes, each saying first what it is.
pub type Pages = broadcast::Sender<Arc<Vec<u8>>>;

/// What a page says on the way for what is worth something only now, and what
/// comes back there: where somebody is in the game, that they left it, a piece
/// of a call, whether somebody looks at a call's symbols, the symbol of one's
/// own piece, and that a whole picture is needed. The garden follows, in the
/// eight bytes of its chain id.
pub const NOW_LAND: u8 = 1;
/// See [`NOW_LAND`].
pub const NOW_LEFT: u8 = 2;
/// See [`NOW_LAND`].
pub const NOW_CALL: u8 = 3;
/// See [`NOW_LAND`].
pub const NOW_LOOKS: u8 = 4;
/// See [`NOW_LAND`].
pub const NOW_SYMBOL: u8 = 5;
/// See [`NOW_LAND`].
pub const NOW_WHOLE: u8 = 6;
/// On which lot of the land this user is now, as two numbers of four bytes, so
/// that the app knows who is near. Nothing behind it: they are not out there.
pub const NOW_LOT: u8 = 8;
/// What somebody looks like in the game: who (32), eight bytes that name it
/// there, and what it says. For one of the four it says which, and has no name.
pub const NOW_WEARS: u8 = 9;
/// So often a phone that was knocked at looks again soon after: what lies in
/// the chat may be a moment behind the knock.
const KNOCKED: u8 = 5;

/// What the lanes of the others say, for the garden they belong to.
struct Ear(Weak<Life>);

impl Hears for Ear {
    fn land(&self, from: &Member, state: &[u8]) {
        if let Some(life) = self.0.upgrade() {
            // Whoever says where they are to somebody far away, or to somebody
            // who wants nothing to do with them, says it to nobody.
            let heard = life
                .open
                .as_ref()
                .is_none_or(|open| open.near.is_near(from));
            if heard {
                life.to_pages(NOW_LAND, &[from, state]);
            }
        }
    }

    fn lands(&self, gone: Option<&Member>) {
        if let Some(life) = self.0.upgrade() {
            if let Some(gone) = gone {
                life.to_pages(NOW_LEFT, &[gone]);
            }
            life.tell(&json!({ "type": "land" }));
        }
    }

    fn call(&self, from: &Member, session: &Member, piece: &[u8]) {
        if let Some(life) = self.0.upgrade() {
            life.heard_now(from, session, piece);
        }
    }

    fn behind(&self, session: &Member) {
        if let Some(life) = self.0.upgrade() {
            life.to_pages(NOW_WHOLE, &[session]);
        }
    }

    fn wears(&self, from: &Member, said: &[u8]) {
        let Some(life) = self.0.upgrade() else { return };
        let look = serde_json::from_slice(said).ok();
        let Some(look) = look.as_ref().and_then(crate::land::Look::read) else {
            return;
        };
        if let Some(seen) = &life.seen {
            seen.keep(from, &look);
        }
        let (name, text) = look.told();
        life.to_pages(NOW_WEARS, &[from, &name, text.as_bytes()]);
    }

    fn here(&self) -> Option<Vec<Member>> {
        self.0.upgrade().map(|life| life.near())
    }

    fn near(&self) -> Option<Vec<Member>> {
        let life = self.0.upgrade()?;
        let Some(open) = &life.open else {
            return Some(life.near());
        };
        Some(open.near.hears().into_iter().map(|(who, _)| who).collect())
    }

    fn sees(&self, who: &Member) -> bool {
        let life = self.0.upgrade();
        let open = life.as_ref().and_then(|life| life.open.as_ref());
        open.is_none_or(|open| open.near.sees(who))
    }

    fn lets_in(&self, who: &Member) -> bool {
        let life = self.0.upgrade();
        let open = life.as_ref().and_then(|life| life.open.as_ref());
        !open.is_some_and(|open| open.near.is_blocked(who))
    }

    fn knock(&self) {
        if let Some(life) = self.0.upgrade() {
            life.knocked.store(KNOCKED, Ordering::SeqCst);
            // That is looked for at once.
            pulse::tell();
        }
    }
}

/// Which page has this user in the game of which garden. One that closes late,
/// when another has come after it, takes nobody out of there.
#[derive(Default)]
pub struct Player(Mutex<BTreeMap<String, u64>>);
impl Player {
    /// `page` says something of this kind in `garden`, and `says` does it.
    pub fn says(&self, page: u64, garden: &str, kind: u8, says: impl FnOnce()) {
        let mut of = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        match kind {
            NOW_LAND => {
                of.insert(garden.to_string(), page);
            }
            NOW_LEFT if of.get(garden) != Some(&page) => return,
            NOW_LEFT => {
                of.remove(garden);
            }
            // Nothing of the game: a call waits for nobody.
            _ => drop(of),
        }
        says();
    }

    /// `page` is gone, and `leaves` is what that means for the game of each
    /// garden it had this user in.
    pub fn over(&self, page: u64, leaves: impl Fn(&str)) {
        let mut of = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        of.retain(|garden, whose| {
            if *whose == page {
                leaves(garden);
            }
            *whose != page
        });
    }
}

/// Whether `from` is one of the others in a call with these parties.
fn may_speak(parties: &[String], me: &str, from: &Member) -> bool {
    let is = |p: &String| p != me && crate::soil::parse32(p).as_ref() == Some(from);
    parties.iter().any(is)
}

/// A garden this phone lives in.
pub struct Life {
    /// Its objects.
    pub soil: Soil,
    garden: String,
    uploads: PathBuf,
    rpc: Rpc,
    operator: Rpc,
    me: String,
    dir: PathBuf,
    state: Mutex<State>,
    events: broadcast::Sender<String>,
    /// Whether it is the one that was opened last.
    shown: AtomicBool,
    /// When a page last asked something of it, in milliseconds since 1970.
    asked_at: AtomicU64,
    bell: Bell,
    stop: AtomicBool,
    /// How often there was something to do for the threads that plant and
    /// keep, and what wakes them.
    work: Condvar,
    asked: Mutex<u64>,
    /// The symbols of the calls going on, by call and by who shows them.
    lives: Mutex<BTreeMap<(String, String), crate::film::Live>>,
    /// The ways to the phones that are here, for what is worth something only
    /// now; where it goes from there; and whether one of them has knocked.
    lanes: Arc<Lanes>,
    pages: Pages,
    knocked: AtomicU8,
    /// How much of [`ROOM`] is taken. Whoever plays into it holds it, so that
    /// two do not take the same.
    taken: Mutex<u64>,
    /// Held while a chat is brought up to what its session holds: whoever
    /// reads it writes it back whole.
    reading: Mutex<()>,
    /// Held while a session is looked for and opened when there is none.
    opening: Mutex<()>,
    /// Held while something is taken from what is owed to the others.
    posting: Mutex<()>,
    /// When this phone first came upon each message that does not open: it says
    /// no time of its own that could be read.
    stood: Mutex<BTreeMap<String, u64>>,
    /// The calls whose symbols a page looks at.
    looks: Mutex<BTreeSet<String>>,
    /// The calls this phone has left, whose last word is still on its way.
    leaving: Mutex<BTreeSet<String>>,
    /// The last blocks, each as it was read once.
    blocks: Blocks,
    /// What there is only out on the land, when it is that.
    open: Option<Open>,
    seen: Option<Arc<crate::out::Seen>>,
    /// In which order the members came, for the lots they have in the game.
    seats: Mutex<Seats>,
    /// When somebody was last looked for there because something is still to
    /// be said to them, and when it was last read who has made something.
    sought: Mutex<BTreeMap<String, Instant>>,
    makers: Mutex<Option<Instant>>,
}

/// What one of a life's threads does all the while.
type Work = fn(&Arc<Life>);

impl Life {
    /// Begin living in the garden whose node answers at `rpc` and `operator`
    /// and that is kept at `place`; what changes goes to `events`, and what
    /// the user should know while no page listens there to `bell`.
    pub fn begin(
        soil: Soil,
        rpc: Rpc,
        operator: Rpc,
        place: Place,
        events: broadcast::Sender<String>,
        bell: Bell,
    ) -> Arc<Self> {
        let me = format!("0x{}", soil.me().to_hex());
        let Place {
            garden,
            dir,
            uploads,
            pages,
            open,
            seen,
        } = place;
        let seats = Seats::load(&dir.join(SEATS));
        for name in ["pending", "uploads", OWED, TALKS] {
            let _ = std::fs::create_dir_all(dir.join(name));
        }
        let (out, land) = (open.is_some(), open.as_ref().map(|o| o.land.clone()));
        let chats = if out {
            read_talks(&dir.join(TALKS))
        } else {
            BTreeMap::new()
        };
        soil.keep.serve();
        let keep = soil.keep.clone();
        let owed = read_owed(&dir.join(OWED), &me);
        let life = Arc::new_cyclic(|life| Self {
            lanes: Lanes::begin(keep, Box::new(Ear(life.clone()))),
            pages,
            knocked: AtomicU8::new(0),
            taken: Mutex::default(),
            reading: Mutex::default(),
            opening: Mutex::default(),
            posting: Mutex::default(),
            stood: Mutex::new(
                std::fs::read(dir.join(STOOD))
                    .ok()
                    .and_then(|raw| serde_json::from_slice(&raw).ok())
                    .unwrap_or_default(),
            ),
            looks: Mutex::default(),
            leaving: Mutex::default(),
            soil,
            garden,
            uploads,
            rpc,
            operator,
            me,
            state: Mutex::new(State {
                pending: read_pending(&dir.join("pending")),
                owed,
                chats,
                land,
                ..State::default()
            }),
            open,
            seen,
            seats: Mutex::new(seats),
            sought: Mutex::default(),
            makers: Mutex::default(),
            dir,
            events,
            shown: AtomicBool::new(false),
            asked_at: AtomicU64::new(0),
            bell,
            stop: AtomicBool::new(false),
            work: Condvar::new(),
            asked: Mutex::new(0),
            lives: Mutex::default(),
            blocks: Blocks::default(),
        });
        // Nobody posts out there, and there is no talk of all of them.
        let threads: &[(&str, Work)] = if out {
            &[
                ("garden-look", Self::look_on),
                ("garden-keep", |life| life.keep_on()),
                ("garden-stand", |life| life.stand_on()),
            ]
        } else {
            &[
                ("garden-look", Self::look_on),
                ("garden-plant", |life| life.plant_on()),
                ("garden-keep", |life| life.keep_on()),
                ("garden-post", |life| life.post_on()),
            ]
        };
        for (name, run) in threads.iter().copied() {
            let life = life.clone();
            let _ = std::thread::Builder::new()
                .name(name.into())
                // Sealing and coding hold a segment's symbols on the stack's
                // frames; the default of a second thread is too small in a
                // debug build.
                .stack_size(8 * 1024 * 1024)
                .spawn(move || run(&life));
        }
        life
    }

    /// End every thread of it. What was not finished goes on at the next
    /// start.
    pub fn end(&self) {
        self.stop.store(true, Ordering::SeqCst);
        self.soil.keep.end();
        self.lanes.end();
        self.wake();
        pulse::tell();
    }

    fn ended(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// This phone's address.
    #[must_use]
    pub fn me(&self) -> &str {
        &self.me
    }

    /// Say something to every page, with the garden it is about.
    pub fn tell(&self, event: &Value) {
        let mut event = event.clone();
        if let Some(map) = event.as_object_mut() {
            map.insert("garden".into(), json!(self.garden));
        }
        let _ = self.events.send(event.to_string());
    }

    /// Whether a page is open: it shows every garden that runs.
    fn watched(&self) -> bool {
        self.events.receiver_count() > 0
    }

    /// Whether somebody looks at one of the pages that are open.
    fn looked_at(&self) -> bool {
        self.events.receiver_count() > crate::rest::Unseen::pages()
    }

    /// Whether what happens here should be seen at once: a page is open, and
    /// it asked something of this garden a moment ago.
    fn close_by(&self) -> bool {
        let asked = self.asked_at.load(Ordering::SeqCst);
        self.watched()
            && (self.shown.load(Ordering::SeqCst) || now_ms().saturating_sub(asked) < ASKED_FOR)
    }

    /// This garden was opened last, or another one.
    pub fn set_shown(&self, shown: bool) {
        self.shown.store(shown, Ordering::SeqCst);
    }

    /// A page asks something of this garden.
    pub fn asked(&self) {
        self.asked_at.store(now_ms(), Ordering::SeqCst);
    }

    /// The name of this garden, `0x` and sixteen digits.
    #[must_use]
    pub fn garden(&self) -> &str {
        &self.garden
    }

    /// What `session` is, when this phone is a party of it: whether the whole
    /// garden talks there, and how it rings when it is a call.
    #[must_use]
    pub fn has_chat(&self, session: &str) -> Option<(bool, Option<Value>)> {
        let st = self.lock();
        let chat = st.chats.get(session)?;
        // An old ring is over: nobody waits at the other end.
        let rung = chat.rung.as_ref();
        let ring = rung.filter(|(at, _)| at.elapsed().as_secs() <= RING_SECS);
        Some((chat.is_talk(), ring.map(|(_, ring)| ring.clone())))
    }

    /// In how many chats something was said that was not seen here yet, by its
    /// `marks`.
    pub fn news(&self, marks: &BTreeMap<String, ChatMarks>) -> usize {
        let st = self.lock();
        let chats = firsts(&st);
        let news = chats.iter().filter(|all| self.unread_in(all, marks) > 0);
        news.count()
    }

    /// Wake the threads that plant and keep: there is something to do.
    fn wake(&self) {
        let mut asked = self.asked.lock().unwrap_or_else(PoisonError::into_inner);
        *asked = asked.wrapping_add(1);
        self.work.notify_all();
    }

    /// Wait for work that came after `seen`, or for `at_most`.
    fn rest(&self, seen: &mut u64, at_most: Duration) {
        let asked = self.asked.lock().unwrap_or_else(PoisonError::into_inner);
        let (asked, _) = self
            .work
            .wait_timeout_while(asked, at_most, |asked| *asked == *seen && !self.ended())
            .unwrap_or_else(PoisonError::into_inner);
        *seen = *asked;
    }

    /// Wait for so long, whatever there is to do, unless this ends.
    fn pause(&self, long: Duration) {
        let asked = self.asked.lock().unwrap_or_else(PoisonError::into_inner);
        let _over = self
            .work
            .wait_timeout_while(asked, long, |_| !self.ended())
            .unwrap_or_else(PoisonError::into_inner);
    }

    /// Whether another phone has said that something lies in a chat, and this
    /// one has not looked often enough since.
    fn knocked(&self) -> bool {
        let less = |knocks: u8| knocks.checked_sub(1);
        self.knocked
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, less)
            .is_ok()
    }

    // Looking.

    fn look_on(self: &Arc<Self>) {
        // What was said before this start is no news.
        let mut news = false;
        let mut looks = Looks::default();
        while !self.ended() {
            self.look();
            self.meet();
            self.read_new();
            news = self.listen(news) || news;
            // Close by while someone looks or waits for something: a page is
            // open, the garden is only being entered, a share is growing.
            let close = self.close_by() || {
                let st = self.lock();
                !st.members.contains(&self.me) || !st.pending.is_empty()
            };
            let pace = if self.knocked() {
                LOOK_KNOCKED
            } else if close {
                LOOK_OPEN
            } else if self.watched() {
                LOOK_NEAR
            } else {
                LOOK_IDLE
            };
            looks.wait(LOOK_SOON, pace, until_the_minute(), &|| self.ended());
        }
    }

    /// Hear what the phones that are here understand, and say what the posts
    /// name now.
    fn meet(self: &Arc<Self>) {
        let (all, here, names) = {
            let st = self.lock();
            let keys = |of: &mut dyn Iterator<Item = &String>| -> Vec<[u8; 32]> {
                of.filter(|m| **m != self.me)
                    .filter_map(|m| crate::soil::parse32(m))
                    .collect()
            };
            let posts = st.shared.values().filter_map(|s| s.doc.as_ref());
            let kept = posts.flat_map(objects_of).filter(|m| m.kept);
            (
                keys(&mut st.members.iter()),
                keys(&mut st.here.iter()),
                kept.map(|m| m.object.clone()).collect(),
            )
        };
        let keep = &self.soil.keep;
        keep.say_open(names);
        self.soil.set_renewed(keep.all_know(&all));
        let life = Arc::downgrade(self);
        let told: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
            if let Some(life) = life.upgrade() {
                life.wake();
            }
        });
        keep.ask_who(&here, &told);
    }

    /// Whether the phones of all these members know what stays with its owner
    /// and the machine of today.
    fn all_know(&self, members: &[String]) -> bool {
        let others = members.iter().filter(|m| **m != self.me);
        let keys: Vec<[u8; 32]> = others.filter_map(|m| crate::soil::parse32(m)).collect();
        self.soil.keep.all_know(&keys)
    }

    /// The chain: its height, its members and the records minted since.
    fn look(&self) {
        if let Some(open) = &self.open {
            self.look_out(open);
            return;
        }
        let Some(height) = self
            .rpc
            .call_sync("bud_getStatus", json!([]))
            .ok()
            .and_then(|s| s.get("blockNumber").and_then(number))
        else {
            return;
        };
        let info = self.operator.call_sync("bud_nodeInfo", json!([])).ok();
        // A node that is busy has not said that nobody is here.
        let connected: Option<BTreeSet<String>> = info
            .as_ref()
            .and_then(|v| serde_json::from_value(v.get("peers")?.clone()).ok());
        // Another block of the same height can take the place of the last one,
        // when two phones made theirs apart from each other.
        let tip = info.as_ref().map(|v| text_of(v, "blockHash"));
        let (read, tip) = {
            let mut st = self.lock();
            let read = st.read.clone();
            let tip = tip.or_else(|| read.as_ref().map(|(_, tip)| tip.clone()));
            let here = connected
                .as_ref()
                .map_or_else(|| st.here.clone(), |who| here(&st.members, who));
            if st.here != here || st.height.is_none() {
                st.now_here(here);
                st.height = Some(height);
                st.hurry();
                drop(st);
                self.tell(&json!({ "type": "status" }));
                self.tell(&json!({ "type": "members" }));
                // Someone came: what they are still owed goes now.
                self.wake();
            }
            (read, tip.unwrap_or_default())
        };
        // Who came first does not wait for what was shared.
        let known = self.lock().members.clone();
        if !known.is_empty() && self.seats().follow(&self.rpc, height) {
            self.tell(&json!({ "type": "members" }));
        }
        if read.as_ref() == Some(&(height, tip.clone())) {
            return;
        }
        // A node that does not answer has said nothing about the garden: the
        // same height is read again at the next look.
        let Some(members) = self
            .rpc
            .call_sync("bud_gardenMembers", json!([]))
            .ok()
            .and_then(|v| serde_json::from_value::<Vec<String>>(v).ok())
        else {
            return;
        };
        let Some(window) = self
            .rpc
            .call_sync("bud_socialGetFeed", json!([FEED_WINDOW]))
            .ok()
            .and_then(|v| v.as_array().cloned())
        else {
            return;
        };
        let lists = self.read_lists();
        let mut st = self.lock();
        st.height = Some(height);
        st.moved = Some(Instant::now());
        let mut told = Vec::new();
        if st.members != members {
            if let Some(connected) = &connected {
                let here = here(&members, connected);
                st.now_here(here);
            }
            st.members = members;
            st.hurry();
            self.wake();
            told.push(json!({ "type": "status" }));
            told.push(json!({ "type": "members" }));
        }
        if st.lists != lists {
            st.lists = lists;
            told.push(json!({ "type": "lists" }));
        }
        let ids: Vec<u64> = window
            .iter()
            .filter_map(|n| n.get("id")?.as_u64())
            .collect();
        let newest = ids.iter().copied().max().unwrap_or(0);
        let oldest = ids.iter().copied().min().unwrap_or(0);
        // The window holds the newest records there are. One of this range that
        // is not in it was burnt by its author, the newest of all included.
        let whole = (window.len() as u64) < FEED_WINDOW;
        let burnt: Vec<u64> = st
            .shared
            .keys()
            .filter(|id| !ids.contains(id) && (whole || **id > oldest))
            .copied()
            .collect();
        // What it named goes from this phone with it: the document, and the
        // pictures and files no other record names.
        let mut gone = BTreeSet::new();
        for id in burnt {
            if let Some(shared) = st.shared.remove(&id) {
                gone.extend(objects_named(&shared));
            }
        }
        for nft in &window {
            if let Some(other) = insert(&mut st.shared, nft) {
                gone.extend(objects_named(&other));
            }
        }
        let gone: Vec<String> = {
            let named = named(&st);
            gone.into_iter().filter(|o| !named.contains(o)).collect()
        };
        if !gone.is_empty() {
            told.push(json!({ "type": "posts" }));
        }
        let from = if whole { newest } else { st.walked };
        st.walked = st.walked.max(newest);
        let older: Vec<(u64, String)> = st
            .shared
            .range(..oldest)
            .map(|(id, s)| (*id, s.owner.clone()))
            .collect();
        drop(st);
        self.let_go(&gone);
        if !older.is_empty() {
            let read = read.map(|(height, _)| height);
            self.look_back(&older, self.burners(read, height).as_ref());
        }
        // Older than the window: each record once, by its number.
        if !whole {
            for id in from.saturating_add(1)..oldest {
                if self.ended() {
                    return;
                }
                if let Ok(nft) = self.rpc.call_sync("bud_socialGetPost", json!([id])) {
                    insert(&mut self.lock().shared, &nft);
                }
            }
        }
        {
            let mut st = self.lock();
            st.whole = true;
            st.read = Some((height, tip));
        }
        for event in told {
            self.tell(&event);
        }
        // A share that is in the garden now, or one that stands in the way of
        // nothing any more.
        self.wake();
    }

    /// One look out on the land: how far the chain is, who is there by it and
    /// where, and whom this phone is connected to.
    fn look_out(&self, open: &Open) {
        let status = self.rpc.call_sync("bud_getStatus", json!([])).ok();
        let Some(height) = status.and_then(|s| s.get("blockNumber").and_then(number)) else {
            return;
        };
        let info = self.operator.call_sync("bud_nodeInfo", json!([])).ok();
        let connected: Option<Vec<String>> = info
            .as_ref()
            .and_then(|v| serde_json::from_value(v.get("peers")?.clone()).ok());
        let tip = info.as_ref().map(|v| text_of(v, "blockHash"));
        let tip = tip.unwrap_or_default();
        let moved = self.lock().read.as_ref() != Some(&(height, tip.clone()));
        let mut told = Vec::new();
        let (mut done, mut changed) = (!moved, false);
        if moved {
            let asked = self.rpc.call_sync("bud_gardenMembers", json!([])).ok();
            let members = asked.and_then(|v| serde_json::from_value::<Vec<String>>(v).ok());
            loop {
                let read = open.land.follow(&self.rpc, height);
                changed |= read.changed;
                done = open.land.height() == Some(height);
                if !read.more || self.ended() {
                    break;
                }
                // Whoever waits for it sees the first of them already.
                self.tell(&json!({ "type": "lots" }));
            }
            if let Some(members) = members {
                let keys = members.iter().filter_map(|m| crate::soil::parse32(m));
                changed |= open.land.set_roles(keys.collect(), self.read_makers());
                let mut st = self.lock();
                if st.members != members {
                    let named = members.iter().filter_map(|m| {
                        let peer = crate::peers::peer_id(&crate::soil::parse32(m)?)?;
                        Some((peer, m.clone()))
                    });
                    st.peers = named.collect();
                    st.members = members;
                }
            }
        }
        {
            let mut st = self.lock();
            let here = connected.map(|all| {
                let known = all.iter().filter_map(|peer| st.peers.get(peer).cloned());
                known.collect::<BTreeSet<String>>()
            });
            if let Some(here) = here.filter(|here| *here != st.here) {
                st.now_here(here);
                told.push(json!({ "type": "members" }));
            }
            if st.height.is_none() {
                told.push(json!({ "type": "status" }));
            }
            st.height = Some(height);
            if moved {
                st.moved = Some(Instant::now());
            }
            st.whole = true;
            if done {
                st.read = Some((height, tip));
            }
        }
        if changed {
            told.push(json!({ "type": "lots" }));
        }
        for event in &told {
            self.tell(event);
        }
        if moved || !told.is_empty() {
            self.wake();
        }
        self.seek_waiting(open);
    }

    /// Who has made something that stands on the chain: their lot has the wide
    /// flower. Nothing when it was asked a moment ago.
    fn read_makers(&self) -> Option<BTreeSet<Member>> {
        let mut read = self.makers.lock().unwrap_or_else(PoisonError::into_inner);
        if read.is_some_and(|at| at.elapsed() < MAKERS) {
            return None;
        }
        let apps = self.rpc.call_sync("bud_hubGetApps", json!([0, 100])).ok()?;
        *read = Some(Instant::now());
        let who = |app: &Value| crate::soil::parse32(app.get("developer")?.as_str()?);
        Some(apps.as_array()?.iter().filter_map(who).collect())
    }

    /// Look for these people out there: something is to be said to them, or
    /// somebody looks at what was.
    fn reach(&self, with: &[String], long: Duration) {
        let Some(open) = &self.open else { return };
        let now = Instant::now();
        let others = with.iter().filter(|who| **who != self.me);
        for who in others.filter_map(|who| crate::soil::parse32(who)) {
            open.near.seek(who, long, now);
        }
    }

    /// Whoever has not got yet what was said to them is looked for again from
    /// time to time: they may be there by now, and do not know that anybody
    /// waits for them.
    fn seek_waiting(&self, open: &Open) {
        let every = if self.close_by() { SEEKS_OPEN } else { SEEKS };
        let waits: BTreeSet<String> = {
            let st = self.lock();
            let chats = st.chats.values().filter(|c| !c.past && !c.call);
            let chats = chats.filter(|c| c.waits_from.is_some() && !c.messages.is_empty());
            let others = chats.flat_map(|c| &c.parties).filter(|p| **p != self.me);
            others.filter(|p| !st.here.contains(*p)).cloned().collect()
        };
        let mut sought = self.sought.lock().unwrap_or_else(PoisonError::into_inner);
        sought.retain(|who, _| waits.contains(who));
        let now = Instant::now();
        for who in waits {
            if sought.get(&who).is_some_and(|at| now < *at + every) {
                continue;
            }
            if let Some(member) = crate::soil::parse32(&who) {
                open.near.seek(member, SEEKS_FOR, now);
                sought.insert(who, now);
            }
        }
    }

    /// Have the chain say what this user wants to be on the land: where they
    /// stand, and what they look like. Every month's chain is told anew.
    fn stand_on(&self) {
        let Some(open) = &self.open else { return };
        let Some(me) = crate::soil::parse32(&self.me) else {
            return;
        };
        let mut seen = 0;
        while !self.ended() {
            let ready = {
                let st = self.lock();
                let knows = st.height == open.land.height() && st.listened;
                st.members.contains(&self.me) && knows
            };
            let word = ready.then(|| open.wishes.to_say(&open.land, &me)).flatten();
            if let Some(word) = word {
                let said = || {
                    let next = open.wishes.to_say(&open.land, &me);
                    next.as_ref() != Some(&word)
                };
                let raw = word.write();
                let transfer = TransactionType::Transfer;
                let sent = self
                    .soil
                    .send_patiently(&transfer, &raw, &said, &|| self.ended());
                if let Err((code, why)) = &sent {
                    tracing::debug!("Not said on the land: {code} {why}");
                }
                // The look that reads the block tells everybody.
                pulse::tell();
                self.pause(Duration::from_secs(if sent.is_ok() { 3 } else { 20 }));
                continue;
            }
            if ready && self.bring_places(open, &me) {
                continue;
            }
            if ready {
                open.wishes.settle(&open.land, &me);
                self.say_again();
            }
            self.rest(&mut seen, until_the_minute());
        }
    }

    /// Bring cubes to the chain that were taken on budlum.xyz, where that is
    /// this phone's to do. Whether there were any.
    fn bring_places(&self, open: &Open, me: &Member) -> bool {
        let all = open.land.to_bring(me);
        if all.is_empty() {
            return false;
        }
        let there = || {
            let mut all = all.iter();
            all.all(|one| open.land.shows(&one.whose, one.at, one.when))
        };
        let (raw, transfer) = (crate::claim::Claim::bring(&all), TransactionType::Transfer);
        let sent = self
            .soil
            .send_patiently(&transfer, &raw, &there, &|| self.ended());
        if let Err((code, why)) = &sent {
            tracing::debug!("Not brought to the land: {code} {why}");
        }
        pulse::tell();
        self.pause(Duration::from_secs(if sent.is_ok() { 2 } else { 20 }));
        true
    }

    /// What nobody had taken yet when the last month's chain ended is said once
    /// more, in this one's.
    fn say_again(&self) {
        let waits: Vec<(String, Vec<String>, Vec<Message>)> = {
            let st = self.lock();
            let past = st.chats.iter().filter(|(_, c)| c.past);
            past.filter_map(|(id, c)| {
                let from = c.waits_from?;
                let own = c
                    .messages
                    .iter()
                    .filter(|m| m.sender == self.me && m.seq >= from && m.kind != LATER);
                let with = c.parties.iter().filter(|p| **p != self.me);
                Some((id.clone(), with.cloned().collect(), own.cloned().collect()))
            })
            .collect()
        };
        for (session, with, messages) in waits {
            for m in &messages {
                let body = if m.kind == "text" {
                    m.text.as_bytes()
                } else {
                    &m.body
                };
                let name = if m.kind == "text" { "" } else { &m.text };
                let write = |_: &str| {
                    let (media, kept) = (&m.media_type, m.kept.clone());
                    write_message(&m.kind, name, media, None, None, body, kept)
                };
                if self.open_chat(&with).is_err() || self.say_anew_into(&with, &write).is_err() {
                    return;
                }
            }
            if let Some(chat) = self.lock().chats.get_mut(&session) {
                chat.messages.retain(|m| !messages.contains(m));
                chat.waits_from = None;
            }
            self.keep_talk(&session);
        }
    }

    /// Say something in the session there is with these people, and in a new
    /// one where there is none this phone can speak in.
    fn say_anew_into(
        &self,
        with: &[String],
        write: &dyn Fn(&str) -> Vec<u8>,
    ) -> Result<(), Refusal> {
        let live = {
            let st = self.lock();
            let parties: BTreeSet<&String> = with.iter().collect();
            let mut all = st
                .chats
                .iter()
                .filter(|(_, c)| !c.past && !c.call && !c.lost);
            let same = |c: &Chat| {
                let others = c.parties.iter().filter(|p| **p != self.me);
                others.collect::<BTreeSet<&String>>() == parties
            };
            all.find(|(_, c)| same(c)).map(|(id, _)| id.clone())
        };
        match live {
            Some(into) => self.say_into(&into, &write(&into)),
            None => self.say_anew(with, write),
        }
    }

    /// Keep what was said in a session beside the chain it goes with.
    fn keep_talk(&self, session: &str) {
        if self.open.is_none() {
            return;
        }
        let Some(name) = crate::soil::parse32(session) else {
            return;
        };
        let file = self.dir.join(TALKS).join(hex::encode(name));
        let kept = {
            let st = self.lock();
            let chat = st.chats.get(session).filter(|c| !c.call);
            chat.and_then(|chat| talk_of(chat, &self.me))
        };
        let Some(raw) = kept else {
            let _ = std::fs::remove_file(file);
            return;
        };
        let begun = file.with_extension("new");
        if std::fs::write(&begun, raw).is_ok() {
            let _ = std::fs::rename(begun, file);
        }
    }

    /// Who took a record back since the height `read`: `None` when that cannot
    /// be told, and it may have been anybody. The last blocks before it are
    /// read again, since others may stand in their place now.
    fn burners(&self, read: Option<u64>, height: u64) -> Option<BTreeSet<String>> {
        let from = read
            .filter(|read| *read < height && height - read <= FEED_WINDOW)?
            .saturating_sub(8);
        let mut all = BTreeSet::new();
        for number in from..=height {
            let block = self
                .rpc
                .call_sync("bud_getBlockByNumber", json!([number]))
                .ok()?;
            for tx in block.get("transactions")?.as_array()? {
                if tx.get("type").and_then(Value::as_str) == Some("NftBurn") {
                    all.insert(with_prefix(&text_of(tx, "from")));
                }
            }
        }
        Some(all)
    }

    /// Look whether the records older than the window are still there, those
    /// of `burners` alone when they are known.
    fn look_back(&self, older: &[(u64, String)], burners: Option<&BTreeSet<String>>) {
        for (id, owner) in older {
            if self.ended() {
                return;
            }
            if burners.is_some_and(|all| !all.contains(owner)) {
                continue;
            }
            if !matches!(
                self.rpc.call_sync("bud_socialGetPost", json!([id])),
                Ok(Value::Null)
            ) {
                continue;
            }
            let gone: Vec<String> = {
                let mut st = self.lock();
                let Some(shared) = st.shared.remove(id) else {
                    continue;
                };
                let named = named(&st);
                objects_named(&shared)
                    .filter(|o| !named.contains(o))
                    .collect()
            };
            self.let_go(&gone);
            self.tell(&json!({ "type": "posts" }));
        }
    }

    /// The opened content of `object`, for the page or for this phone. What no
    /// record of the garden names is not opened, and neither is what was taken
    /// back while it was being opened: a copy of it would outlive it.
    ///
    /// # Errors
    ///
    /// Why it cannot be read now.
    pub fn open_object(&self, object: &str) -> Result<PathBuf, Unread> {
        let owner = {
            let st = self.lock();
            if !is_named(&st, object) {
                return Err(Unread::Gone);
            }
            owner_of(&st, object)
        };
        let path = match owner {
            Some(owner) => self.fetch(object, &owner, &|st| is_named(st, object))?,
            None => self.soil.read(object)?,
        };
        if is_named(&self.lock(), object) {
            return Ok(path);
        }
        self.let_go(&[object.to_string()]);
        Err(Unread::Gone)
    }

    /// What stays with `owner`, from them or from whoever has it as well. The
    /// page hears how much of it is here.
    fn fetch(
        &self,
        object: &str,
        owner: &str,
        wanted: &(dyn Fn(&State) -> bool + Sync),
    ) -> Result<PathBuf, Unread> {
        let keep = &self.soil.keep;
        if keep.has(object) {
            keep.seen(object);
            return Ok(self.soil.content_path(object));
        }
        // The page may ask for it twice, and it comes once.
        let _reading = self.soil.alone(object);
        if keep.has(object) {
            return Ok(self.soil.content_path(object));
        }
        let from: Vec<crate::keep::Source> = {
            let st = self.lock();
            let first = st.here.get(owner).into_iter();
            let others = st.here.iter().filter(|m| *m != owner);
            first
                .chain(others)
                .filter_map(|m| {
                    Some(crate::keep::Source {
                        member: crate::soil::parse32(m)?,
                        relayed: st.ways.get(m) == Some(&"relay"),
                    })
                })
                .collect()
        };
        let (events, garden, name) = (self.events.clone(), self.garden.clone(), object.to_string());
        let told = move |have: u64, of: u64| {
            let event = json!({ "type": "coming", "garden": garden, "object": name, "have": have, "of": of });
            let _ = events.send(event.to_string());
        };
        // Whoever fetches it waits on another thread than those that carry it.
        let over = Arc::new(AtomicBool::new(false));
        let is_over = over.clone();
        let found = std::thread::scope(|all| {
            let (done, waits) = std::sync::mpsc::channel::<()>();
            all.spawn(move || {
                let look = Duration::from_millis(500);
                while waits.recv_timeout(look) == Err(std::sync::mpsc::RecvTimeoutError::Timeout) {
                    if self.ended() || !wanted(&self.lock()) {
                        over.store(true, Ordering::SeqCst);
                    }
                }
            });
            let over = Arc::new(move || is_over.load(Ordering::SeqCst));
            let found = keep.fetch(object, &from, Arc::new(told), over);
            drop(done);
            found
        });
        let news = {
            let mut st = self.lock();
            match &found {
                Err(Unread::Away) => st.wanted.insert(object.to_string()),
                _ => {
                    st.wanted.remove(object);
                    false
                }
            }
        };
        if news {
            self.wake();
        }
        found
    }

    /// What the message `id` carries, when that is more than a message holds.
    #[must_use]
    pub fn open_attached(&self, session: &str, id: &str) -> Option<Result<PathBuf, Unread>> {
        let (object, owner) = {
            let st = self.lock();
            let one = st.message(&self.garden, session, id)?;
            (one.kept.as_ref()?.0.clone(), one.sender.clone())
        };
        Some(self.fetch(&object, &owner, &|st| {
            attached(st).any(|name| *name == object)
        }))
    }

    /// Drop this phone's copies of `objects`, and have every page drop what it
    /// shows of them.
    fn let_go(&self, objects: &[String]) {
        for object in objects {
            self.soil.forget(object);
            self.tell(&json!({ "type": "gone", "object": object }));
        }
    }

    /// Drop the copies of what no record of the garden names any more: it was
    /// taken back while this phone was off. False while that cannot be told
    /// yet.
    fn sweep(&self) -> bool {
        let left: Vec<String> = {
            let st = self.lock();
            if !st.whole
                || !st.pending.is_empty()
                || st
                    .shared
                    .values()
                    .any(|s| s.doc.is_none() && s.unread.is_none())
            {
                return false;
            }
            let named = named(&st);
            self.soil
                .copies()
                .into_iter()
                .filter(|object| !named.contains(object))
                .collect()
        };
        // What this phone is only now sharing has no record yet.
        let owed = self.soil.owed();
        let left: Vec<String> = left.into_iter().filter(|o| !owed.contains(o)).collect();
        self.let_go(&left);
        true
    }

    fn read_lists(&self) -> BTreeMap<u64, Vec<u64>> {
        self.rpc
            .call_sync("bud_vaultFolders", json!([self.me]))
            .ok()
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
            .iter()
            .filter_map(|f| {
                let folder = f.get("folder")?.as_u64()?;
                let members = f
                    .get("members")?
                    .as_array()?
                    .iter()
                    .filter_map(Value::as_u64)
                    .collect();
                Some((folder, members))
            })
            .collect()
    }

    /// Open the documents not opened yet, newest first.
    fn read_new(&self) {
        let due: Vec<(u64, String)> = {
            let st = self.lock();
            let clock = Instant::now();
            st.shared
                .iter()
                .rev()
                .filter(|(_, s)| s.doc.is_none() && s.next.is_none_or(|at| at <= clock))
                .map(|(id, s)| (*id, s.object.clone()))
                .take(24)
                .collect()
        };
        let mut opened = false;
        for (id, object) in due {
            if self.ended() {
                return;
            }
            let read = self.open_object(&object).and_then(|path| {
                read_small(&path, MAX_DOC_BYTES)
                    .and_then(|raw| Doc::read(&raw))
                    .ok_or(Unread::Closed)
            });
            let mut st = self.lock();
            let Some(shared) = st.shared.get_mut(&id) else {
                continue;
            };
            match read {
                Ok(doc) => {
                    shared.doc = Some(doc);
                    shared.unread = None;
                    opened = true;
                }
                Err(why) => {
                    shared.tries = shared.tries.saturating_add(1);
                    let wait = match why {
                        Unread::Away => 2u64 << shared.tries.min(5),
                        Unread::Gone | Unread::Closed | Unread::Later => 600,
                    };
                    shared.next = Some(Instant::now() + Duration::from_secs(wait));
                    opened |= shared.unread.as_ref() != Some(&why);
                    shared.unread = Some(why);
                }
            }
            self.settle_grown(&mut st);
        }
        if opened {
            self.tell(&json!({ "type": "posts" }));
            // What it names is to be kept too.
            self.wake();
        }
    }

    /// Let go of what is no longer on its way: its record is in the garden
    /// and opened here. The record is what counts and not this phone's own
    /// step, since a block can carry it before the step hears of it. A list
    /// has one step after its record, and so has a note in one.
    fn settle_grown(&self, st: &mut State) {
        let done: Vec<String> = st
            .pending
            .iter()
            .filter(|(_, p)| p.minted || !matches!(p.doc, Doc::List { .. } | Doc::Kept { .. }))
            .filter(|(_, p)| {
                p.object.as_ref().is_some_and(|object| {
                    st.shared.iter().any(|(id, s)| {
                        s.doc.is_some()
                            && s.object == *object
                            && p.list.is_none_or(|list| {
                                st.lists.get(&list).is_some_and(|l| l.contains(id))
                            })
                    })
                })
            })
            .map(|(id, _)| id.clone())
            .collect();
        for id in done {
            st.pending.remove(&id);
            let _ = std::fs::remove_file(self.dir.join("pending").join(id));
        }
    }

    /// The chats and the calls: what was said since the last look, which is
    /// news for the user when `news` holds. False while the node does not
    /// answer.
    fn listen(&self, news: bool) -> bool {
        // One that is opened meanwhile is not in the list, and stays.
        let known: BTreeSet<String> = self.lock().chats.keys().cloned().collect();
        let Ok(mut sessions) = self.sessions() else {
            return false;
        };
        sessions.retain(|session| !self.leaves(session));
        {
            let mut st = self.lock();
            let before = st.chats.len();
            st.chats
                .retain(|id, c| c.past || sessions.contains(id) || !known.contains(id));
            if st.chats.len() != before {
                drop(st);
                self.tell(&json!({ "type": "chats" }));
            }
        }
        for session in sessions {
            if self.ended() {
                return true;
            }
            self.hear(&session, news);
        }
        self.lock().listened = true;
        true
    }

    /// The sessions the node has.
    fn sessions(&self) -> Result<Vec<String>, String> {
        let listed = self.operator.call_sync("bud_partyList", json!([]))?;
        let listed = listed.get("sessions").and_then(Value::as_array);
        let listed = listed.ok_or_else(|| String::from("sessions"))?;
        let name = |s: &Value| s.get("session")?.as_str().map(str::to_string);
        Ok(listed.iter().filter_map(name).collect())
    }

    /// The sessions the node has, once it is there and has said who is in the
    /// garden: what is said on a phone that is only being switched on waits a
    /// moment, and is not refused.
    fn node_is_there(&self) -> Result<Vec<String>, Refusal> {
        let began = Instant::now();
        loop {
            let sessions = self.sessions();
            let comes = sessions.is_err() || self.lock().members.is_empty();
            if !comes || self.ended() || began.elapsed() > NODE_COMES {
                return sessions.map_err(|e| refuse("node", e));
            }
            self.pause(LOOK_KNOCKED);
        }
    }

    /// Before something is said to `with`: know the chats there are with them.
    /// A phone that was only just switched on has not looked yet, and a chat
    /// it does not know of would begin a second time.
    fn hear_of(&self, with: &dyn Fn(&BTreeSet<String>) -> bool) -> Result<(), Refusal> {
        for session in self.node_is_there()? {
            if self.lock().chats.contains_key(&session) {
                continue;
            }
            let status = self.operator.call_sync("bud_partyStatus", json!([session]));
            let Ok(status) = status else { continue };
            if status.get("kind").and_then(Value::as_str) == Some("call") {
                continue;
            }
            let parties = status.get("parties").and_then(Value::as_array);
            let parties = parties.into_iter().flatten().map(|p| text_of(p, "address"));
            if with(&parties.filter(|p| *p != self.me).collect()) {
                self.hear(&session, false);
            }
        }
        Ok(())
    }

    /// Look at one session.
    fn hear(&self, session: &str, news: bool) {
        // What this phone says is read into the chat by another thread,
        // and neither puts back what the other has just found.
        let reading = self.read_alone();
        if self.leaves(session) {
            return;
        }
        let Ok(status) = self.operator.call_sync("bud_partyStatus", json!([session])) else {
            return;
        };
        let parties = status
            .get("parties")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        // What is here before the key to it cannot be read yet: it counts,
        // and is read, once that has come as well.
        let opens = status.get("has_secret").and_then(Value::as_bool) != Some(false);
        let count = |field: &str| -> u64 {
            let all = parties.iter().filter_map(|p| p.get(field)?.as_u64());
            all.filter(|_| opens).sum()
        };
        let (links, withdrawn) = (count("objects"), count("withdrawn"));
        // What one of them has not taken waits, however many have not. Who
        // has left the garden is waited for no more.
        let waits_from = {
            let st = self.lock();
            parties
                .iter()
                .filter(|p| st.members.is_empty() || st.members.contains(&text_of(p, "address")))
                .filter_map(|p| p.get("waits_from")?.as_u64())
                .min()
        };
        let is_call = status.get("kind").and_then(Value::as_str) == Some("call");
        let reading = (!is_call).then_some(reading);
        let lost = status.get("lost").and_then(Value::as_bool) == Some(true);
        // What was kept of it is not needed where the node has all of it.
        let known = self.lock().chats.get(session).filter(|c| !c.past).cloned();
        let new = known.is_none();
        if let Some(known) = &known {
            if known.call && known.touched.is_some_and(|at| at.elapsed() > CALL_OVER) {
                // Nobody is in it any more: what was said in it goes.
                self.forget_call(session);
                return;
            }
            if known.links == links
                && known.waits_from == waits_from
                && known.withdrawn == withdrawn
                && known.lost == lost
                && !known.reads_again()
            {
                return;
            }
        }
        let mut chat = known.unwrap_or_default();
        let changed = chat.links != links
            || chat.withdrawn != withdrawn
            || chat.waits_from != waits_from
            || chat.lost != lost
            || new;
        let said = chat.links != links || chat.withdrawn != withdrawn || new || chat.reads_again();
        chat.links = links;
        chat.waits_from = waits_from;
        chat.lost = lost;
        chat.withdrawn = withdrawn;
        chat.touched.get_or_insert_with(Instant::now);
        chat.call = is_call;
        chat.opener = text_of(&status, "opener");
        chat.parties = parties.iter().map(|p| text_of(p, "address")).collect();
        if chat.call {
            if new && chat.opener != self.me {
                chat.unheard = Some(Instant::now());
            }
            let waits = |at: &Instant| at.elapsed() < Duration::from_secs(RING_SECS);
            chat.unheard = chat.unheard.filter(waits);
            if chat.unheard.is_some() {
                match self.ring(session, &chat) {
                    Rings::Now(ring) => {
                        (chat.rung, chat.unheard) = (Some((Instant::now(), ring)), None);
                    }
                    Rings::Before => chat.unheard = None,
                    Rings::Unheard => {}
                }
            }
        }
        let mut came = Vec::new();
        let was_behind = chat.behind.is_some();
        if said && !is_call {
            came = self.read_chat(session, &mut chat);
        }
        if came.iter().any(|m| m.sender != self.me) {
            // They wait for an answer now, and it is to find its way.
            self.reach(&chat.parties, SOUGHT);
        }
        // What was taken back goes from the page once the node says so.
        let caught_up = was_behind && chat.behind.is_none();
        let call = chat.call;
        let gone: Vec<String> = {
            let mut st = self.lock();
            // What was done with it while its first word was waited for.
            if let Some(now) = st.chats.get(session) {
                chat.touched = chat.touched.max(now.touched);
                chat.talk |= now.talk;
            } else if !new {
                // It was left meanwhile.
                return;
            }
            let before = st.chats.insert(session.to_string(), chat);
            let carried = before.into_iter().flat_map(|chat| chat.messages);
            let carried = carried.filter_map(|m| Some(m.kept?.0));
            let carried: Vec<String> = carried.collect();
            carried.into_iter().filter(|o| !is_named(&st, o)).collect()
        };
        drop(reading);
        self.let_go(&gone);
        if news {
            self.notice(session, &came);
        }
        if !call && (changed || caught_up || !came.is_empty()) {
            self.said_in(session);
            if new {
                self.tell(&json!({ "type": "chats" }));
            }
        }
    }

    /// To bring a chat up to its session, one at a time.
    fn read_alone(&self) -> MutexGuard<'_, ()> {
        self.reading.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Tell the page that a chat changed, or what the whole garden says.
    fn said_in(&self, session: &str) {
        self.keep_talk(session);
        let (talk, names) = {
            let st = self.lock();
            let talk = st.chats.get(session).is_some_and(Chat::is_talk);
            (talk, names(&st, session))
        };
        let kind = if talk { "talk" } else { "chat" };
        // A page may know the chat by the name of any of its sessions.
        for name in names {
            self.tell(&json!({ "type": kind, "session": name }));
        }
    }

    /// Tell the user of the newest of `messages` that another member said,
    /// unless a page is open and shows it.
    fn notice(&self, session: &str, messages: &[Message]) {
        if self.looked_at() {
            return;
        }
        if let Some(m) = messages.iter().rev().find(|m| m.sender != self.me) {
            let (from, names) = {
                let st = self.lock();
                let names = match m.group {
                    Some(_) => vec![self.garden.clone()],
                    None => names(&st, session),
                };
                (called(&st, &m.sender), names)
            };
            let place = names.first().map_or(session, String::as_str);
            (self.bell)(Notice {
                session: place.to_string(),
                names: names.clone(),
                who: m.sender.clone(),
                from,
                kind: m.kind.clone(),
                text: m.text.chars().take(160).collect(),
            });
        }
    }

    /// Bring `chat` up to what its session holds: play the videos of the
    /// messages that came since the last look, and let go of those that were
    /// taken back. Returns the ones that came. One that does not open stands
    /// there as such, and the next one is read all the same. Where the node does
    /// not answer the chat is `behind`, and is read again at the next look.
    fn read_chat(&self, session: &str, chat: &mut Chat) -> Vec<Message> {
        let mut came = Vec::new();
        let failed = chat.behind.take().map_or(0, |(times, _)| times);
        for sender in chat.parties.clone() {
            let known = chat.next.get(&sender).copied();
            let mut chain = Chain::new(&sender, known.unwrap_or(0));
            let stands = |one: &Message, else_: u64| Message {
                at: self.stood_at(session, one, else_),
                ..one.clone()
            };
            loop {
                let read = json!([session, sender, chain.next]);
                let Ok(answer) = self.operator.call_sync("bud_partyRead", read) else {
                    chat.behind = Some((failed + 1, Instant::now()));
                    break;
                };
                let gone = links_of(&answer, "withdrawn");
                chat.messages
                    .retain(|m| m.sender != sender || !gone.contains(&m.seq));
                match chain.takes(&answer, &|video| self.play(video)) {
                    Took::Nothing => break,
                    Took::Shut => {}
                    Took::One(read) => {
                        // It was said before what comes after it.
                        let at = if known.is_some() { now_ms() } else { read.at };
                        let shut = chain.shut.drain(..);
                        came.extend(shut.map(|one| stands(&one, at.min(read.at))));
                        came.push(*read);
                    }
                }
            }
            let before = chat.messages.iter().chain(&came);
            let before = before.filter(|m| m.sender == sender).map(|m| m.at).max();
            let at = before.filter(|_| known.is_none()).unwrap_or_else(now_ms);
            let shut: Vec<_> = chain.shut.iter().map(|one| stands(one, at)).collect();
            came.extend(shut);
            let next = chain.next;
            chat.next.insert(sender, next);
        }
        chat.messages.extend(came.iter().cloned());
        let all = chat.is_all_talk();
        for one in chat.messages.iter_mut().chain(&mut came) {
            if one.kind == LATER && one.group.is_none_or(is_placed) {
                one.group = all.then(|| placed(session, one.seq));
            }
        }
        chat.messages
            .sort_by(|a, b| (a.at, &a.sender, a.seq).cmp(&(b.at, &b.sender, b.seq)));
        came
    }

    /// When a message that does not open was said: what it says itself, or when
    /// this phone first came upon it, `else_`.
    fn stood_at(&self, session: &str, one: &Message, else_: u64) -> u64 {
        if one.at > 0 {
            return one.at;
        }
        let place = format!("{session}/{}/{}", one.sender, one.seq);
        let mut stood = self.stood.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(at) = stood.get(&place) {
            return *at;
        }
        stood.insert(place, else_);
        if let Ok(raw) = serde_json::to_vec(&*stood) {
            let _ = std::fs::write(self.dir.join(STOOD), raw);
        }
        else_
    }

    /// What a message says that came as this video.
    fn play(&self, video: &[u8]) -> Option<Vec<u8>> {
        if let Ok(raw) = crate::film::play(video) {
            return Some(raw);
        }
        let mut taken = self.taken.lock().unwrap_or_else(PoisonError::into_inner);
        let raw = crate::film::play_within(video, ROOM.saturating_sub(*taken)).ok()?;
        *taken += raw.len() as u64;
        Some(raw)
    }

    /// The video a message came as, as the session keeps it.
    fn message_film(&self, session: &str, id: &str) -> Option<Vec<u8>> {
        let (session, sender, first) = {
            let st = self.lock();
            let m = st.message(&self.garden, session, id)?;
            let owed = m.group.filter(|number| st.owed.contains_key(number));
            if let Some(number) = owed.filter(|_| m.sender == self.me) {
                // Perhaps nobody has it as a video yet.
                drop(st);
                let (_, raw) = owed_in(&self.owed_at(number))?;
                return crate::film::film(&raw, Hand::New).ok();
            }
            let holds = |chat: &Chat| {
                let mut all = chat.messages.iter();
                all.any(|one| (&one.sender, one.seq, one.group) == (&m.sender, m.seq, m.group))
            };
            let mut all = st.chats.iter();
            let place = match st.chats.get_key_value(session) {
                Some((id, _)) => id,
                None => all.find(|(_, chat)| holds(chat))?.0,
            };
            (place.clone(), m.sender.clone(), m.seq)
        };
        let answer = self
            .operator
            .call_sync("bud_partyRead", json!([session, sender, first]))
            .ok()?;
        let message = answer.get("message")?;
        if message.get("first_seq")?.as_u64()? != first {
            return None;
        }
        hex::decode(message.get("content_hex")?.as_str()?).ok()
    }

    /// Someone opened a call with this phone: its first frame says so and
    /// when. An old one is not rung, nor one that is over. Returns how it
    /// rings.
    fn ring(&self, session: &str, chat: &Chat) -> Rings {
        // The word is mostly right behind the call. A later one is heard at a
        // later look, and what is said in the chats meanwhile does not wait.
        let mut frames = self.call_frames(session, 1).unwrap_or_default();
        for _ in 0..2 {
            if !frames.is_empty() {
                break;
            }
            self.pause(Duration::from_millis(150));
            frames = self.call_frames(session, 1).unwrap_or_default();
        }
        let says = |frame: &Frame, word: &str| {
            frame.control.get("k").and_then(Value::as_str) == Some(word)
        };
        let Some(ring) = frames.iter().find(|frame| says(frame, "ring")) else {
            return Rings::Unheard;
        };
        // Whoever called has given up already: nobody waits there.
        if frames
            .iter()
            .any(|f| f.from == chat.opener && says(f, "bye"))
        {
            return Rings::Before;
        }
        let at = ring.control.get("at").and_then(Value::as_u64).unwrap_or(0);
        let old = now().saturating_sub(at / 1000) > RING_SECS;
        // The clocks of two phones may be apart. What comes from somebody who
        // was connected all the while was said just now, whatever theirs says.
        let since = self.lock().since.get(&chat.opener).map(Instant::elapsed);
        if old && since.is_none_or(|since| since.as_secs() <= RING_SECS) {
            return Rings::Before;
        }
        let ring = json!({
            "type": "ring",
            "session": session,
            "from": chat.opener,
            "with": chat.parties,
            "video": ring.control.get("video"),
            // To the whole garden, whoever of it is in it.
            "group": ring.control.get("group").and_then(Value::as_bool) == Some(true),
            "at": at,
        });
        self.tell(&ring);
        if !self.watched() {
            let from = called(&self.lock(), &chat.opener);
            (self.bell)(Notice {
                session: session.to_string(),
                names: vec![session.to_string()],
                who: chat.opener.clone(),
                from,
                kind: "call".into(),
                text: String::new(),
            });
        }
        Rings::Now(ring)
    }

    // Planting.

    fn plant_on(&self) {
        let mut due: BTreeMap<String, (Instant, u32)> = BTreeMap::new();
        let mut seen = 0;
        while !self.ended() {
            let joining = self.join();
            let next = self
                .lock()
                .pending
                .values()
                .find(|p| p.failed.is_none() && !p.minted && p.not_before <= now_ms())
                .cloned();
            if let Some(pending) = next {
                self.grow(pending);
                continue;
            }
            if let Some(spent) = self.spent() {
                let _ = self.remove(spent);
            }
            let clock = Instant::now();
            let owed = self.soil.owed();
            due.retain(|object, _| owed.contains(object));
            for object in owed {
                if self.ended() {
                    return;
                }
                let (at, tries) = due.get(&object).copied().unwrap_or((clock, 0));
                if at > clock || self.lock().here.is_empty() && tries > 0 {
                    continue;
                }
                match self.soil.deliver(&object) {
                    Ok(true) => {
                        due.remove(&object);
                        self.tell(&json!({ "type": "posts" }));
                    }
                    _ => {
                        let wait = Duration::from_secs(3u64 << tries.min(6));
                        due.insert(object, (Instant::now() + wait, tries.saturating_add(1)));
                    }
                }
            }
            // What waits for nothing but its time is not late.
            let marked = {
                let st = self.lock();
                let marked = st.pending.values().filter_map(|p| {
                    let waits = p.failed.is_none() && !p.minted && p.not_before > 0;
                    waits.then(|| Duration::from_millis(p.not_before.saturating_sub(now_ms())))
                });
                marked.min().unwrap_or(Duration::MAX)
            };
            let next = if pulse::goes_on() && (joining || !due.is_empty()) {
                Duration::from_secs(3)
            } else {
                until_the_minute()
            };
            self.rest(&mut seen, next.min(marked));
        }
    }

    /// The invite this phone came with, until the chain has taken it. Whether
    /// it is still to be taken.
    fn join(&self) -> bool {
        let file = self.dir.join(crate::methods::PENDING_JOIN);
        let Ok(record) = std::fs::read_to_string(&file) else {
            return false;
        };
        let member = {
            let st = self.lock();
            if st.height.is_none() {
                return true;
            }
            st.members.contains(&self.me)
        };
        if member {
            let _ = std::fs::remove_file(&file);
            self.lock().join_refused = None;
            self.tell(&json!({ "type": "status" }));
            return false;
        }
        let Ok(invite) = GardenInvite::from_record(record.trim()) else {
            // Another one may have come meanwhile.
            if std::fs::read_to_string(&file).is_ok_and(|now| now == record) {
                let _ = std::fs::remove_file(&file);
            }
            return false;
        };
        let since = *self.lock().asking.get_or_insert_with(Instant::now);
        let sent = self.soil.send(
            &TransactionType::Validator(ValidatorTx::GardenJoin {
                invite: Box::new(invite),
            }),
            &[],
        );
        let refused = match sent {
            Ok(_) => None,
            Err((_, reason)) if reason.contains("garden_already_member") => None,
            // Until this phone has caught up it knows the garden as it was
            // founded, and whoever joined later and invited it is a stranger.
            Err((_, reason))
                if reason.contains("garden_invite_inviter_not_member") && self.catching_up() =>
            {
                (since.elapsed() > ASKED_LONG).then(|| "slow".to_string())
            }
            Err((code, reason)) => Some(join_refusal(&code, &reason)),
        };
        let mut st = self.lock();
        if st.join_refused != refused {
            st.join_refused = refused;
            drop(st);
            self.tell(&json!({ "type": "status" }));
        }
        true
    }

    /// Whether this phone may still be behind the garden: it reaches nobody
    /// it knows as a member, or blocks have just come in.
    fn catching_up(&self) -> bool {
        let st = self.lock();
        st.here.is_empty()
            || st
                .moved
                .is_none_or(|at| at.elapsed() < Duration::from_secs(10))
    }

    /// Bring one share into the garden: its files, its document, the record
    /// over it. Every step is on disk before the next begins.
    fn grow(&self, mut pending: Pending) {
        if let Err((code, detail)) = self.grow_steps(&mut pending) {
            // A phone that is stopping, or a node that is, is no failure, and
            // neither is a share that was dropped while it waited.
            if self.ended() || code == "node" || !self.wanted(&pending.id) {
                self.pause(Duration::from_secs(if self.wanted(&pending.id) {
                    2
                } else {
                    0
                }));
                return;
            }
            pending.failed = Some(code);
            pending.detail = Some(detail);
        }
        self.keep_pending(&pending);
        self.settle_grown(&mut self.lock());
        self.tell(&json!({ "type": "posts" }));
    }

    /// Whether the share `id` was not dropped meanwhile.
    fn wanted(&self, id: &str) -> bool {
        self.lock().pending.contains_key(id)
    }

    fn grow_steps(&self, pending: &mut Pending) -> Result<(), Refusal> {
        let id = pending.id.clone();
        let over = || self.ended() || !self.wanted(&id);
        for i in 0..pending.seeds.len() {
            let Some(seed) = pending.seeds.get(i).cloned() else {
                break;
            };
            if !seed.media.object.is_empty() {
                continue;
            }
            let file = self.upload_path(&seed.upload)?;
            // A face is everybody's. What a post carries stays here, unless
            // somebody's app could not come for it.
            let stays = matches!(pending.doc, Doc::Post { .. })
                && seed.sealed.is_none()
                && (self.all_know(&self.lock().members)
                    || seed.media.bytes > crate::soil::MAX_OBJECT_BYTES);
            if stays {
                let name = self
                    .soil
                    .keep
                    .take(&file)
                    .map_err(|e| refuse("storage", e))?;
                if let Some(seed) = pending.seeds.get_mut(i) {
                    seed.media.object = name;
                    seed.media.kept = true;
                }
                self.keep_pending(pending);
                let _ = std::fs::remove_file(file);
                self.tell(&json!({ "type": "posts" }));
                continue;
            }
            let object = match seed.sealed {
                Some(object) => object,
                None => self.soil.seal(&file)?,
            };
            if let Some(seed) = pending.seeds.get_mut(i) {
                seed.sealed = Some(object.clone());
            }
            self.keep_pending(pending);
            self.soil.plant(&object, &over)?;
            let _ = std::fs::remove_file(file);
            if let Some(seed) = pending.seeds.get_mut(i) {
                seed.media.object = object;
                seed.sealed = None;
            }
            self.keep_pending(pending);
            self.tell(&json!({ "type": "posts" }));
        }
        let object = match pending.object.clone() {
            Some(object) => object,
            None => {
                let object = match pending.sealed.clone() {
                    Some(object) => object,
                    None => self.seal_document(pending)?,
                };
                self.soil.plant(&object, &over)?;
                pending.object = Some(object.clone());
                pending.sealed = None;
                self.keep_pending(pending);
                object
            }
        };
        let raw = crate::soil::parse32(&object).ok_or_else(|| refuse("storage", "object"))?;
        let data = bincode::serialize(&NftMintData {
            object: raw,
            meta: NftMeta::Sealed {
                meta_commitment: hash_fields_bytes(&[TAG_POST_META, &raw]),
            },
        })
        .map_err(|e| refuse("coding", e))?;
        let minted = || self.minted_over(&object).is_some();
        self.soil
            .send_patiently(&TransactionType::NftMint, &data, &minted, &over)?;
        match (&pending.doc, pending.list) {
            (Doc::List { .. }, _) => {
                let folder = self.record_over(&object)?;
                let made = || self.read_lists().contains_key(&folder);
                self.last_step(VaultTx::RegisterFolder { folder }, &made, &over)?;
            }
            (Doc::Kept { .. }, Some(folder)) => {
                let member = self.record_over(&object)?;
                let held = || {
                    let lists = self.read_lists();
                    lists.get(&folder).is_some_and(|l| l.contains(&member))
                };
                self.last_step(VaultTx::AddMember { folder, member }, &held, &over)?;
            }
            _ => {}
        }
        pending.minted = true;
        Ok(())
    }

    /// What a list or a note in one needs after its record.
    fn last_step(
        &self,
        step: VaultTx,
        done: &dyn Fn() -> bool,
        over: &dyn Fn() -> bool,
    ) -> Result<(), Refusal> {
        self.soil
            .send_patiently(&TransactionType::Vault(step), &[], done, over)?;
        let lists = self.read_lists();
        self.lock().lists = lists;
        self.tell(&json!({ "type": "lists" }));
        Ok(())
    }

    /// Seal what `pending` says, once everything it carries is in the garden.
    fn seal_document(&self, pending: &mut Pending) -> Result<String, Refusal> {
        let media: Vec<Media> = pending.seeds.iter().map(|s| s.media.clone()).collect();
        match &mut pending.doc {
            Doc::Post { media: named, .. } => *named = media,
            Doc::Profile { avatar, .. } => {
                if let Some(first) = media.into_iter().next() {
                    *avatar = Some(first);
                }
            }
            Doc::List { .. } | Doc::Kept { .. } | Doc::Word { .. } | Doc::Marks { .. } => {}
        }
        let raw = serde_json::to_vec(&pending.doc).map_err(|e| refuse("storage", e))?;
        let file = self.dir.join("uploads").join(format!("{}.doc", pending.id));
        std::fs::write(&file, raw).map_err(|e| refuse("storage", e))?;
        let object = self.soil.seal(&file)?;
        let _ = std::fs::remove_file(file);
        pending.sealed = Some(object.clone());
        self.keep_pending(pending);
        Ok(object)
    }

    /// The same number, which there is once the record is minted.
    fn record_over(&self, object: &str) -> Result<u64, Refusal> {
        self.minted_over(object)
            .ok_or_else(|| refuse("node", "the record just minted"))
    }

    /// The number of this phone's record over `object`.
    fn minted_over(&self, object: &str) -> Option<u64> {
        self.rpc
            .call_sync("bud_socialGetProfile", json!([self.me, 0, FEED_WINDOW]))
            .ok()?
            .as_array()?
            .iter()
            .find(|n| text_of(n, "object").trim_start_matches("0x") == object)?
            .get("id")?
            .as_u64()
    }

    /// Write down how far a share is, unless it was dropped meanwhile.
    fn keep_pending(&self, pending: &Pending) {
        let mut st = self.lock();
        if let Some(known) = st.pending.get_mut(&pending.id) {
            known.clone_from(pending);
            // Written while it is held: one that is dropped is not written
            // once more after its file is gone.
            self.write_down(pending);
        }
    }

    /// Something new is to be brought into the garden, by the thread that
    /// rests until it hears of that.
    fn write_pending(&self, pending: &Pending) {
        self.write_down(pending);
        self.lock()
            .pending
            .insert(pending.id.clone(), pending.clone());
        self.wake();
    }

    fn write_down(&self, pending: &Pending) {
        let path = self.dir.join("pending").join(&pending.id);
        if let Ok(raw) = serde_json::to_vec(pending) {
            let tmp = path.with_extension("tmp");
            if std::fs::write(&tmp, raw).is_ok() {
                let _ = std::fs::rename(tmp, path);
            }
        }
    }

    /// Where the page's upload `name` is kept once this garden has it.
    fn upload_path(&self, name: &str) -> Result<PathBuf, Refusal> {
        if name.is_empty() || !name.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(refuse("bad_request", "upload"));
        }
        Ok(self.dir.join("uploads").join(name))
    }

    /// Take the page's upload `name`. It came before anybody said which
    /// garden it is for: from here on this one alone has it, unless another
    /// one takes it after (`shared`). What is left where it came would stand
    /// there in the open.
    ///
    /// # Errors
    ///
    /// `bad_request` for a name this phone did not give, `storage` when it is
    /// there no longer.
    pub fn take_upload(&self, name: &str, shared: bool) -> Result<PathBuf, Refusal> {
        let own = self.upload_path(name)?;
        take(&self.uploads.join(name), &own, shared).map_err(|e| refuse("storage", e))?;
        Ok(own)
    }

    // Keeping.

    /// Read what others shared while they are here.
    fn keep_on(&self) {
        let mut later: BTreeMap<String, Instant> = BTreeMap::new();
        let mut swept: Option<Instant> = None;
        let mut seen = 0;
        while !self.ended() {
            let clock = Instant::now();
            later.retain(|_, at| *at > clock);
            let next = {
                let st = self.lock();
                let missing = st
                    .shared
                    .values()
                    .rev()
                    .filter_map(|s| s.doc.as_ref())
                    .flat_map(objects_of)
                    // What stays with its owner is fetched by whoever opens it.
                    .find(|m| {
                        !m.kept
                            && !later.contains_key(&m.object)
                            && !self.soil.content_path(&m.object).exists()
                    })
                    .map(|m| m.object.clone());
                missing
            };
            // Somebody looked at it while its owner was away, and somebody is
            // here now.
            let next = next.or_else(|| {
                let st = self.lock();
                let mut waits = st.wanted.iter().filter(|_| !st.here.is_empty());
                waits.find(|o| !later.contains_key(*o)).cloned()
            });
            let Some(object) = next else {
                if swept.is_none_or(|at| at.elapsed() > SWEEP) && self.sweep() {
                    self.tidy();
                    swept = Some(Instant::now());
                }
                let next = later.values().min().filter(|_| pulse::goes_on());
                let next = next.map(|at| at.saturating_duration_since(Instant::now()));
                self.rest(&mut seen, next.unwrap_or_else(until_the_minute));
                continue;
            };
            match self.open_named(&object) {
                Ok(_) => self.tell(&json!({ "type": "object", "object": object })),
                Err(Unread::Gone) => {
                    self.lock().wanted.remove(&object);
                    later.insert(object, clock + Duration::from_secs(30));
                }
                Err(_) => {
                    later.insert(object, clock + Duration::from_secs(30));
                }
            }
        }
    }

    /// Something a post names, or a message.
    fn open_named(&self, object: &str) -> Result<PathBuf, Unread> {
        let sender = {
            let st = self.lock();
            let messages = st.chats.values().flat_map(|chat| &chat.messages);
            let mut carries = messages.filter(|m| m.kept.as_ref().is_some_and(|k| k.0 == object));
            carries.next().map(|m| m.sender.clone())
        };
        match sender {
            Some(sender) => self.fetch(object, &sender, &|st| attached(st).any(|o| o == object)),
            None => self.open_object(object),
        }
    }

    /// What the others shared takes no more room here than this user gave it.
    /// It is still theirs, and comes again when it is opened again.
    fn tidy(&self) {
        let device = self.uploads.parent().map(crate::device::Device::load);
        let most = device.map_or(u64::MAX, |device| device.quota_bytes);
        for object in self.soil.keep.tidy(most) {
            self.tell(&json!({ "type": "gone", "object": object }));
        }
    }

    // What the page asks. All of it is read from memory.

    /// Whether the node answers yet, whether this phone is a member, and who
    /// is here.
    #[must_use]
    pub fn status(&self) -> Value {
        let st = self.lock();
        let member = st.members.contains(&self.me);
        let state = if st.height.is_none() {
            "starting"
        } else if member {
            "open"
        } else {
            "joining"
        };
        json!({
            "state": state,
            "height": st.height,
            "here": st.here.len(),
            "members": st.members.len(),
            "join_refused": st.join_refused,
            "me": profile_of(&st, &self.me),
        })
    }

    /// The members' keys, as the chain has them.
    #[must_use]
    pub fn member_keys(&self) -> Vec<[u8; 32]> {
        self.lock()
            .members
            .iter()
            .filter_map(|address| crate::soil::parse32(address))
            .collect()
    }

    /// What this user calls the others from now on.
    pub fn set_nicks(&self, nicks: &BTreeMap<String, String>) {
        let mut st = self.lock();
        if st.nicks != *nicks {
            st.nicks.clone_from(nicks);
            drop(st);
            for kind in ["members", "posts", "chats"] {
                self.tell(&json!({ "type": kind }));
            }
        }
    }

    /// How the phones that are here are reached.
    pub fn set_ways(&self, ways: &BTreeMap<[u8; 32], crate::ways::Way>) {
        let ways: BTreeMap<String, &'static str> = ways
            .iter()
            .map(|(member, way)| (format!("0x{}", hex::encode(member)), way.code()))
            .collect();
        let mut st = self.lock();
        if st.ways != ways {
            st.ways = ways;
            drop(st);
            self.tell(&json!({ "type": "members" }));
        }
    }

    fn seats(&self) -> MutexGuard<'_, Seats> {
        self.seats.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The members, each with what they are called, and the how manieth they
    /// came to the garden: that stays, whoever comes or leaves after them. Out
    /// on the land there are far too many for a page, and it is told of those
    /// who are near and those this user talks with.
    #[must_use]
    pub fn members(&self) -> Vec<Value> {
        let st = self.lock();
        if let Some(open) = &self.open {
            let near = open.near.hears().into_iter();
            let near = near.map(|(who, _)| format!("0x{}", hex::encode(who)));
            let talks = st.chats.values().flat_map(|c| c.parties.iter().cloned());
            let all: BTreeSet<String> = near.chain(talks).chain([self.me.clone()]).collect();
            return all
                .iter()
                .map(|who| person_of(&st, who, &self.me))
                .collect();
        }
        let seats = self.seats();
        st.members
            .iter()
            .map(|address| {
                let mut one = person_of(&st, address, &self.me);
                one["seat"] = json!(seats.of(address));
                one
            })
            .collect()
    }

    /// Somebody, whoever they are, as the page meets them.
    #[must_use]
    pub fn person(&self, address: &str) -> Value {
        person_of(&self.lock(), address, &self.me)
    }

    /// This user looks like this in the game from now on.
    pub fn wear(&self, look: &crate::land::Look) {
        self.lanes.wear(look.told().1.into_bytes());
    }

    /// Everybody in the garden, the user first, and whether they are here now.
    #[must_use]
    pub fn people(&self) -> Vec<(String, bool)> {
        let st = self.lock();
        let others = st.members.iter().filter(|m| **m != self.me);
        std::iter::once((self.me.clone(), true))
            .chain(others.map(|m| (m.clone(), st.here.contains(m))))
            .collect()
    }

    /// What the member with this address is called, if it is one.
    #[must_use]
    pub fn member_name(&self, address: &str) -> Option<String> {
        let st = self.lock();
        let address = address.to_ascii_lowercase();
        let known = st.members.contains(&address);
        known.then(|| called(&st, &address))
    }

    /// Whether another member than `address` is called `name` as well.
    #[must_use]
    pub fn has_twin(&self, address: &str, name: &str) -> bool {
        let st = self.lock();
        let name = name.trim().to_lowercase();
        let mut others = st.members.iter().filter(|m| **m != address);
        others.any(|m| called(&st, m).trim().to_lowercase() == name)
    }

    /// The posts of the garden, newest first: of `author` alone when one is
    /// named, holding `query` when one is given, among `only` when a list is.
    #[must_use]
    pub fn posts(&self, pick: &Pick<'_>) -> Value {
        let st = self.lock();
        let mut found: Vec<(u64, u64)> = st
            .shared
            .iter()
            .filter(|(id, s)| {
                pick.author.is_none_or(|a| s.owner == a)
                    && !pick.without.contains(&s.owner)
                    && pick.only.is_none_or(|only| only.contains(id))
            })
            .filter_map(|(id, s)| match &s.doc {
                Some(Doc::Post {
                    at,
                    title,
                    text,
                    media,
                }) => (pick.kind.is_none_or(|k| k.holds(text, media))
                    && pick.query.is_none_or(|q| {
                        text.to_lowercase().contains(q)
                            || title.to_lowercase().contains(q)
                            || name_of(&st, &s.owner).to_lowercase().contains(q)
                    }))
                .then_some(((*at).min(now_ms()), *id)),
                _ => None,
            })
            .collect();
        found.sort_unstable_by(|a, b| b.cmp(a));
        let from = match pick.after {
            Some(after) => found
                .iter()
                .position(|(_, id)| *id == after)
                .map_or(found.len(), |i| i + 1),
            None => 0,
        };
        let more = found.len() > from + pick.limit;
        let said = self.said(&st, pick.without);
        let posts: Vec<Value> = found
            .iter()
            .skip(from)
            .take(pick.limit)
            .filter_map(|(_, id)| self.post_json(&st, &said, *id))
            .collect();
        // Shared, and not readable on this phone yet: said, not hidden.
        let unread = st
            .shared
            .values()
            .filter(|s| s.doc.is_none() && matches!(s.unread, None | Some(Unread::Away)))
            .count();
        json!({ "posts": posts, "more": more, "unread": unread })
    }

    /// What the members say of the posts: their sparkles and their words.
    fn said(&self, st: &State, without: &[String]) -> Said {
        let mut said = Said::default();
        for owner in st.members.iter().filter(|m| !without.contains(m)) {
            if *owner == self.me {
                continue;
            }
            for (post, step) in marks_of(st, owner).map(|(_, m)| m).unwrap_or_default() {
                let one = said.marks.entry(*post).or_default();
                *one = (one.0 + u64::from(*step), one.1 + 1);
            }
        }
        said.mine = self.my_marks(st);
        for (post, step) in &said.mine {
            let one = said.marks.entry(*post).or_default();
            *one = (one.0 + u64::from(*step), one.1 + 1);
        }
        for shared in st.shared.values().filter(|s| !without.contains(&s.owner)) {
            if let Some(Doc::Word { post, .. }) = &shared.doc {
                *said.words.entry(*post).or_default() += 1;
            }
        }
        said
    }

    /// This user's own marks, with those that are still on their way.
    fn my_marks(&self, st: &State) -> BTreeMap<u64, u8> {
        let coming = st
            .pending
            .values()
            .filter_map(|p| match &p.doc {
                Doc::Marks { at, marks } => Some((*at, marks.as_slice())),
                _ => None,
            })
            .max_by_key(|(at, _)| *at)
            .map(|(_, marks)| marks);
        coming
            .or_else(|| marks_of(st, &self.me).map(|(_, marks)| marks))
            .unwrap_or_default()
            .iter()
            .copied()
            .collect()
    }

    /// Mark a post: `step` is how many of the sparkle's four parts are full.
    /// Nought of them is a mark too; `None` takes it back.
    ///
    /// # Errors
    ///
    /// `no_post`, or `storage`.
    pub fn mark(&self, post: u64, step: Option<u8>) -> Result<(), Refusal> {
        let (mut marks, waiting) = {
            let st = self.lock();
            if !st
                .shared
                .get(&post)
                .is_some_and(|s| matches!(s.doc, Some(Doc::Post { .. })))
            {
                return Err(refuse("no_post", post));
            }
            // One that is not sealed yet still changes: taps come in a row.
            let waiting = st
                .pending
                .values()
                .find(|p| {
                    matches!(p.doc, Doc::Marks { .. })
                        && p.sealed.is_none()
                        && p.object.is_none()
                        && p.not_before > now_ms() + 200
                })
                .cloned();
            (self.my_marks(&st), waiting)
        };
        match step {
            Some(step) => marks.insert(post, step.min(STEPS)),
            None => marks.remove(&post),
        };
        // The newest are kept when there are too many.
        let doc = Doc::Marks {
            at: now_ms(),
            marks: marks.into_iter().rev().take(MAX_MARKS).rev().collect(),
        };
        let mut pending = match waiting {
            Some(pending) => pending,
            None => self.new_pending(doc.clone(), Vec::new(), None)?,
        };
        pending.doc = doc;
        pending.not_before = now_ms() + MARK_WAIT_MS;
        self.write_pending(&pending);
        self.tell(&json!({ "type": "marks", "post": post }));
        Ok(())
    }

    /// Say something under a post, or in answer to a word there.
    ///
    /// # Errors
    ///
    /// `no_post`, `bad_request` or `storage`.
    pub fn word(&self, post: u64, to: Option<u64>, text: &str) -> Result<(), Refusal> {
        let text = text.trim();
        if text.is_empty() || text.len() > MAX_WORD_BYTES {
            return Err(refuse("bad_request", "text"));
        }
        if !self
            .lock()
            .shared
            .get(&post)
            .is_some_and(|s| matches!(s.doc, Some(Doc::Post { .. })))
        {
            return Err(refuse("no_post", post));
        }
        let doc = Doc::Word {
            at: now_ms(),
            post,
            to,
            text: text.to_string(),
        };
        self.share(doc, Vec::new(), false)?;
        self.tell(&json!({ "type": "words", "post": post }));
        Ok(())
    }

    /// What was said under a post, oldest first, and what this user is only
    /// now saying there.
    #[must_use]
    pub fn words(&self, post: u64, without: &[String]) -> Vec<Value> {
        let st = self.lock();
        let mut all: Vec<(u64, Value)> = st
            .shared
            .iter()
            .filter(|(_, s)| !without.contains(&s.owner))
            .filter_map(|(id, s)| match &s.doc {
                Some(Doc::Word {
                    at,
                    post: of,
                    to,
                    text,
                }) if *of == post => Some((
                    *at,
                    json!({
                        "id": id,
                        "author": profile_of(&st, &s.owner),
                        "mine": s.owner == self.me,
                        "at": (*at).min(now_ms()),
                        "to": to,
                        "text": text,
                    }),
                )),
                _ => None,
            })
            .collect();
        all.extend(st.pending.values().filter_map(|p| match &p.doc {
            Doc::Word {
                at,
                post: of,
                to,
                text,
            } if *of == post => Some((
                *at,
                json!({
                    "pending": p.id,
                    "author": profile_of(&st, &self.me),
                    "mine": true,
                    "at": at,
                    "to": to,
                    "text": text,
                    "failed": p.failed,
                }),
            )),
            _ => None,
        }));
        all.sort_by_key(|(at, _)| *at);
        all.into_iter().map(|(_, word)| word).collect()
    }

    /// One post by itself, however many came after it. None when it is gone,
    /// or when it is of somebody in `without`.
    #[must_use]
    pub fn post(&self, id: u64, without: &[String]) -> Option<Value> {
        let st = self.lock();
        if without.contains(&st.shared.get(&id)?.owner) {
            return None;
        }
        self.post_json(&st, &self.said(&st, without), id)
    }

    fn post_json(&self, st: &State, said: &Said, id: u64) -> Option<Value> {
        let shared = st.shared.get(&id)?;
        let Some(Doc::Post {
            at,
            title,
            text,
            media,
        }) = &shared.doc
        else {
            return None;
        };
        let (sum, count) = said.marks.get(&id).copied().unwrap_or_default();
        // What is still with whoever shared it comes when it is opened.
        let media: Vec<Value> = media
            .iter()
            .map(|one| {
                let mut said = json!(one);
                if one.kept && !self.soil.keep.has(&one.object) {
                    said["away"] = json!(true);
                }
                said
            })
            .collect();
        Some(json!({
            "title": title,
            "marks": {
                "sum": sum,
                "count": count,
                "mine": said.mine.get(&id).copied().unwrap_or(0),
                "given": said.mine.contains_key(&id),
            },
            "words": said.words.get(&id).copied().unwrap_or(0),
            "id": id,
            "object": shared.object,
            "author": profile_of(st, &shared.owner),
            "mine": shared.owner == self.me,
            "at": (*at).min(now_ms()),
            "text": text,
            "media": media,
            "lists": st.lists.keys().filter(|f| gathered(st, **f).contains(&id)).collect::<Vec<_>>(),
        }))
    }

    /// What this user shared and the garden does not have yet, newest first.
    #[must_use]
    pub fn pending(&self) -> Vec<Value> {
        let st = self.lock();
        let mut all: Vec<&Pending> = st
            .pending
            .values()
            .filter(|p| matches!(p.doc, Doc::Post { .. }))
            .collect();
        all.sort_by_key(|p| std::cmp::Reverse(p.doc.at()));
        all.into_iter()
            .map(|p| {
                let (title, text) = match &p.doc {
                    Doc::Post { title, text, .. } => (title.clone(), text.clone()),
                    _ => Default::default(),
                };
                let done = p
                    .seeds
                    .iter()
                    .filter(|s| !s.media.object.is_empty())
                    .count()
                    + usize::from(p.object.is_some())
                    + usize::from(p.minted);
                json!({
                    "pending": p.id,
                    "author": profile_of(&st, &self.me),
                    "mine": true,
                    "at": p.doc.at(),
                    "title": title,
                    "text": text,
                    "media": p.seeds,
                    "step": done,
                    "steps": p.seeds.len() + 2,
                    "failed": p.failed,
                    "detail": p.detail,
                })
            })
            .collect()
    }

    /// One member: what they are called and what they say about themselves.
    #[must_use]
    pub fn profile(&self, address: &str) -> Value {
        let st = self.lock();
        let mut one = person_of(&st, address, &self.me);
        // What this user has only now chosen to be called is on its way into
        // the garden, and theirs to see at once.
        let coming = st
            .pending
            .values()
            .filter(|_| address == self.me)
            .filter_map(|p| match &p.doc {
                Doc::Profile {
                    at, name, about, ..
                } => Some((*at, name, about)),
                _ => None,
            })
            .max_by_key(|(at, ..)| *at);
        if let Some(map) = one.as_object_mut() {
            map.insert(
                "member".into(),
                json!(st.members.iter().any(|m| m == address)),
            );
            map.insert("growing".into(), json!(coming.is_some()));
            if let Some((_, name, about)) = coming {
                map.insert("name".into(), json!(name));
                map.insert("about".into(), json!(about));
            }
        }
        one
    }

    /// The picture this user has in this garden.
    #[must_use]
    pub fn face(&self) -> Option<Media> {
        let one = profile_of(&self.lock(), &self.me);
        serde_json::from_value(one.get("avatar")?.clone()).ok()
    }

    /// Take something to share. It is on disk when this returns. Files that
    /// another garden takes after this one are `shared`.
    ///
    /// # Errors
    ///
    /// `storage` when it cannot be kept.
    pub fn share(&self, doc: Doc, seeds: Vec<Seed>, shared: bool) -> Result<String, Refusal> {
        for seed in &seeds {
            self.take_upload(&seed.upload, shared)?;
        }
        self.begin_share(doc, seeds, None)
    }

    fn begin_share(
        &self,
        doc: Doc,
        seeds: Vec<Seed>,
        list: Option<u64>,
    ) -> Result<String, Refusal> {
        let pending = self.new_pending(doc, seeds, list)?;
        self.write_pending(&pending);
        self.tell(&json!({ "type": "posts" }));
        Ok(pending.id)
    }

    fn new_pending(
        &self,
        doc: Doc,
        seeds: Vec<Seed>,
        list: Option<u64>,
    ) -> Result<Pending, Refusal> {
        let id = crate::nodes::fresh_key()
            .map_err(|e| refuse("storage", e))?
            .chars()
            .take(16)
            .collect::<String>();
        Ok(Pending {
            id,
            doc,
            seeds,
            list,
            not_before: 0,
            sealed: None,
            object: None,
            minted: false,
            failed: None,
            detail: None,
        })
    }

    /// Try a stopped share again, or drop it, with whatever of it is in the
    /// garden already.
    pub fn settle(&self, id: &str, again: bool) {
        let found = self.lock().pending.get(id).cloned();
        let Some(mut pending) = found else { return };
        if again {
            pending.failed = None;
            pending.detail = None;
            self.keep_pending(&pending);
            self.wake();
        } else {
            self.lock().pending.remove(id);
            let _ = std::fs::remove_file(self.dir.join("pending").join(id));
            for seed in &pending.seeds {
                if let Ok(path) = self.upload_path(&seed.upload) {
                    let _ = std::fs::remove_file(path);
                }
                self.give_back(&seed.media.object);
                self.give_back(seed.sealed.as_deref().unwrap_or_default());
            }
            for object in [&pending.object, &pending.sealed].into_iter().flatten() {
                self.give_back(object);
            }
        }
        self.tell(&json!({ "type": "posts" }));
        self.tell(&json!({ "type": "lists" }));
    }

    /// Delete an object of this phone's own, so that every member's phone lets
    /// go of its share.
    fn give_back(&self, object: &str) {
        let Some(key) = crate::soil::parse32(object) else {
            return;
        };
        if self.soil.lives(object) {
            let _ = self.soil.send(
                &TransactionType::Bud(Box::new(budlum_core::bud::tx::BudTx::DeleteObject {
                    object: key,
                })),
                &[],
            );
        }
        self.soil.forget(object);
    }

    /// Take a post back: its record is burnt and its objects are deleted, so
    /// every member's phone lets go of its share.
    ///
    /// # Errors
    ///
    /// `not_yours`, or the node's refusal.
    pub fn remove(&self, id: u64) -> Result<(), Refusal> {
        self.not_alone()?;
        let (objects, folders) = {
            let st = self.lock();
            let shared = st
                .shared
                .get(&id)
                .filter(|s| s.owner == self.me)
                .ok_or_else(|| refuse("not_yours", id))?;
            // A picture another record of this user's names too stays: a new
            // profile keeps the face of the one before it.
            let others: BTreeSet<String> = st
                .shared
                .iter()
                .filter(|(other, _)| **other != id)
                .flat_map(|(_, s)| objects_named(s))
                .chain(st.pending.values().flat_map(|p| {
                    let doc = objects_of(&p.doc).map(|m| m.object.clone());
                    doc.chain(p.seeds.iter().map(|s| s.media.object.clone()))
                        .collect::<Vec<_>>()
                }))
                .collect();
            let objects: Vec<String> = objects_named(shared)
                .filter(|o| !others.contains(o))
                .collect();
            let folders: Vec<u64> = st
                .lists
                .iter()
                .filter(|(_, ids)| ids.contains(&id))
                .map(|(f, _)| *f)
                .collect();
            (objects, folders)
        };
        for folder in folders {
            self.soil.send(
                &TransactionType::Vault(VaultTx::ExtractMember { folder, member: id }),
                &[],
            )?;
        }
        let data = bincode::serialize(&id).map_err(|e| refuse("coding", e))?;
        self.soil.send(&TransactionType::NftBurn, &data)?;
        for object in &objects {
            self.give_back(object);
        }
        for object in &objects {
            self.tell(&json!({ "type": "gone", "object": object }));
        }
        self.lock().shared.remove(&id);
        self.tell(&json!({ "type": "posts" }));
        Ok(())
    }

    /// This user's lists.
    #[must_use]
    pub fn lists(&self) -> Vec<Value> {
        let st = self.lock();
        st.lists
            .keys()
            .filter_map(|folder| {
                let name = match st.shared.get(folder).and_then(|s| s.doc.as_ref()) {
                    Some(Doc::List { name, .. }) => name.clone(),
                    _ => return None,
                };
                let posts = gathered(&st, *folder);
                let cover = posts.iter().rev().find_map(|id| {
                    let doc = st.shared.get(id)?.doc.as_ref()?;
                    let found = objects_of(doc)
                        .find(|m| m.media_type.starts_with("image/"))
                        .cloned();
                    found
                });
                Some(json!({ "id": folder, "name": name, "count": posts.len(), "posts": posts, "cover": cover }))
            })
            .collect()
    }

    /// The posts of the list `folder`.
    #[must_use]
    pub fn list_posts(&self, folder: u64) -> Vec<u64> {
        gathered(&self.lock(), folder)
    }

    /// Put `post` into the list `folder`: this user's own by its record,
    /// another member's by a note of it, which is a share like any other.
    ///
    /// # Errors
    ///
    /// `no_post`, `no_list`, or the node's refusal.
    pub fn gather(&self, folder: u64, post: u64) -> Result<(), Refusal> {
        let (object, member) = {
            let st = self.lock();
            if !st.lists.contains_key(&folder) {
                return Err(refuse("no_list", folder));
            }
            if gathered(&st, folder).contains(&post) {
                return Ok(());
            }
            let shared = st
                .shared
                .get(&post)
                .filter(|s| matches!(s.doc, Some(Doc::Post { .. })))
                .ok_or_else(|| refuse("no_post", post))?;
            let member = if shared.owner == self.me {
                Some(post)
            } else {
                st.shared
                    .iter()
                    .find(|(_, s)| s.owner == self.me && note_of(s) == Some(post))
                    .map(|(id, _)| *id)
            };
            (shared.object.clone(), member)
        };
        let Some(member) = member else {
            self.begin_share(
                Doc::Kept {
                    at: now_ms(),
                    post,
                    object,
                },
                Vec::new(),
                Some(folder),
            )?;
            self.tell(&json!({ "type": "lists" }));
            return Ok(());
        };
        self.list_step(VaultTx::AddMember { folder, member })
    }

    /// Take `post` out of the list `folder`.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn ungather(&self, folder: u64, post: u64) -> Result<(), Refusal> {
        let (waiting, member) = {
            let st = self.lock();
            let waiting = st
                .pending
                .values()
                .find(|p| {
                    p.list == Some(folder)
                        && matches!(p.doc, Doc::Kept { post: of, .. } if of == post)
                })
                .map(|p| p.id.clone());
            let member = st
                .lists
                .get(&folder)
                .into_iter()
                .flatten()
                .copied()
                .find(|id| *id == post || st.shared.get(id).and_then(note_of) == Some(post));
            (waiting, member)
        };
        if let Some(id) = waiting {
            self.settle(&id, false);
        }
        match member {
            Some(member) => self.list_step(VaultTx::ExtractMember { folder, member }),
            None => Ok(()),
        }
    }

    /// One change of a list, in the garden and then in what this phone shows.
    fn list_step(&self, step: VaultTx) -> Result<(), Refusal> {
        self.not_alone()?;
        self.soil.send(&TransactionType::Vault(step), &[])?;
        let lists = self.read_lists();
        self.lock().lists = lists;
        self.tell(&json!({ "type": "lists" }));
        self.tell(&json!({ "type": "posts" }));
        // A note that is in no list any more is tidied away.
        self.wake();
        Ok(())
    }

    /// What changes something of the garden at once needs another phone of it,
    /// unless it has no other: a block made here alone would stand beside
    /// theirs.
    fn not_alone(&self) -> Result<(), Refusal> {
        if alone(&self.lock()) {
            Err(refuse("alone", "no other phone of the garden is here"))
        } else {
            Ok(())
        }
    }

    /// The lists that are being made, by their names.
    #[must_use]
    pub fn growing_lists(&self) -> Vec<Value> {
        self.lock()
            .pending
            .values()
            .filter_map(|p| match &p.doc {
                Doc::List { name, .. } => {
                    Some(json!({ "pending": p.id, "name": name, "failed": p.failed }))
                }
                _ => None,
            })
            .collect()
    }

    /// A record of this user's that says nothing any more: a note no list
    /// holds, a profile or marks a newer one stands for, a word under a post
    /// that was taken back. Its phone takes it back, so that nothing old stays
    /// on anybody's.
    fn spent(&self) -> Option<u64> {
        let st = self.lock();
        if st.height.is_none() || !st.whole || alone(&st) {
            return None;
        }
        let newest = |of: &dyn Fn(&Doc) -> bool| {
            st.shared
                .iter()
                .filter(|(_, s)| s.owner == self.me)
                .filter_map(|(id, s)| s.doc.as_ref().filter(|d| of(d)).map(|d| (d.at(), *id)))
                .max()
                .map(|(_, id)| id)
        };
        let profile = newest(&|d| matches!(d, Doc::Profile { .. }));
        let marks = newest(&|d| matches!(d, Doc::Marks { .. }));
        st.shared
            .iter()
            .find(|(id, s)| {
                let spent = match &s.doc {
                    Some(Doc::Kept { .. }) => {
                        !st.lists.is_empty() && !st.lists.values().any(|l| l.contains(id))
                    }
                    Some(Doc::Profile { .. }) => profile != Some(**id),
                    Some(Doc::Marks { .. }) => marks != Some(**id),
                    Some(Doc::Word { post, .. }) => !st.shared.contains_key(post),
                    _ => false,
                };
                spent
                    && s.owner == self.me
                    && !st
                        .pending
                        .values()
                        .any(|p| p.object.as_ref() == Some(&s.object))
            })
            .map(|(id, _)| *id)
    }

    /// As [`names`], for whoever marks the chat.
    #[must_use]
    pub fn names_of(&self, session: &str) -> Vec<String> {
        names(&self.lock(), session)
    }

    /// The messages of the others in a chat, each with its session.
    fn theirs<'a>(&self, all: &[(&'a String, &'a Chat)]) -> Vec<(&'a str, &'a Message)> {
        let of = all
            .iter()
            .flat_map(|(id, c)| c.own().map(|m| (id.as_str(), m)));
        of.filter(|(_, m)| m.sender != self.me).collect()
    }

    fn unread_in(&self, all: &[(&String, &Chat)], marks: &BTreeMap<String, ChatMarks>) -> usize {
        let names: Vec<&str> = all.iter().map(|(id, _)| id.as_str()).collect();
        unread(&self.theirs(all), &names, marks)
    }

    /// The chats, the one spoken in last first. `marks` is what this phone
    /// notes of them: how far each was seen, and whether one with nothing in
    /// it is wanted all the same.
    #[must_use]
    pub fn chats(&self, marks: &BTreeMap<String, ChatMarks>) -> Vec<Value> {
        let opened = |id: &str| marks.get(id).is_some_and(|m| m.pinned);
        let st = self.lock();
        let mut all: Vec<(u64, Value)> = firsts(&st)
            .into_iter()
            .filter(|all| {
                all.iter()
                    .any(|(id, c)| c.own().next().is_some() || opened(id))
            })
            .map(|all| {
                let last = all
                    .iter()
                    .filter_map(|(_, c)| c.own().last())
                    .max_by_key(|m| m.at);
                let waits = all.iter().map(|(_, c)| c.waits(&self.me).len());
                let (id, first) = all[0];
                (
                    last.map_or(0, |m| m.at),
                    json!({
                        "session": id,
                        "names": all.iter().map(|(id, _)| id).collect::<Vec<_>>(),
                        "with": others(&st, &first.parties, &self.me),
                        "last": last.map(|m| json!({ "at": m.at, "kind": m.kind, "text": m.text, "mine": m.sender == self.me })),
                        "unread": self.unread_in(&all, marks),
                        "waiting": waits.sum::<usize>(),
                    }),
                )
            })
            .collect();
        all.sort_by_key(|(at, _)| std::cmp::Reverse(*at));
        all.into_iter().map(|(_, v)| v).collect()
    }

    /// One chat, oldest first, and how far whoever looks at it now has seen it.
    ///
    /// # Errors
    ///
    /// `no_chat` for a session this phone is no party of.
    pub fn chat(&self, session: &str) -> Result<(Value, Seen), Refusal> {
        // Somebody looks at it, and wants to know whether the other is there.
        self.reach(&self.parties_of(session), SOUGHT);
        let st = self.lock();
        let all = together(&st, session);
        let (first, chat) = (all.first())
            .filter(|(_, c)| !c.call)
            .ok_or_else(|| refuse("no_chat", session))?;
        let mut messages: Vec<(&Message, Value)> = Vec::new();
        for (id, chat) in &all {
            // The newest of this phone's messages wait while a party is away.
            let waits = chat.waits(&self.me);
            messages.extend(chat.own().map(|m| {
                let waiting = waits.contains(&(m.sender.clone(), m.seq));
                (m, self.message_in(m, id, first, waiting))
            }));
        }
        messages.sort_by_key(|(m, _)| (m.at, &m.sender, m.seq));
        let messages: Vec<Value> = messages.into_iter().map(|(_, m)| m).collect();
        let with = others(&st, &chat.parties, &self.me);
        Ok((
            json!({ "session": first, "with": with, "messages": messages }),
            seen_of(&self.theirs(&all)),
        ))
    }

    /// One message of `session` as it is called in the chat that begins with
    /// the session `first`.
    fn message_in(&self, m: &Message, session: &str, first: &str, waiting: bool) -> Value {
        let mut message = self.message_json(m, session, waiting);
        message["id"] = json!(from_session(&m.id(), session, first));
        // Where it stands stays, whichever session comes first later.
        message["place"] = json!(format!("{session}/{}", m.id()));
        message["to"] = json!(m.to.as_ref().map(|to| from_session(to, session, first)));
        message
    }

    /// One message as the page reads it.
    fn message_json(&self, m: &Message, session: &str, waiting: bool) -> Value {
        json!({
            "id": m.id(),
            "place": m.id(),
            "session": session,
            "sender": m.sender,
            "mine": m.sender == self.me,
            "at": m.at,
            "kind": m.kind,
            "text": m.text,
            "type": m.media_type,
            "bytes": m.kept.as_ref().map_or(m.body.len() as u64, |k| k.1),
            // There is nothing in it, and nothing is missing.
            "empty": m.kind == "file" && m.kept.is_none() && m.body.is_empty(),
            "object": m.kept.as_ref().map(|k| &k.0),
            "away": m.kept.as_ref().is_some_and(|k| !self.soil.keep.has(&k.0)),
            "to": m.to,
            "waiting": waiting,
        })
    }

    // What the whole garden says. The node's sessions hold eight at most and
    // the same ones for good, so this is what was said to everybody in all of
    // them: those of the members there were, and of those there are.

    /// Everything said to the whole garden, oldest first: the message, where
    /// it stands, and whether somebody has not taken it. What went out in
    /// several sessions stands once, and nothing of `without`.
    fn talked<'a>(
        &'a self,
        st: &'a State,
        without: &[String],
    ) -> Vec<(&'a Message, &'a String, bool)> {
        let mut once: BTreeMap<_, (&'a Message, &'a String, bool)> = BTreeMap::new();
        // Its number is what a message is told by: when it was read is not the
        // same in every session.
        for (session, chat) in st.chats.iter().filter(|(_, c)| !c.call) {
            let waits = chat.waits(&self.me);
            for m in &chat.messages {
                if m.group.is_none() || without.contains(&m.sender) {
                    continue;
                }
                let waiting = waits.contains(&(m.sender.clone(), m.seq));
                once.entry((&m.sender, m.group))
                    .and_modify(|one| one.2 |= waiting)
                    .or_insert((m, session, waiting));
            }
        }
        for Owed { message: m, .. } in st.owed.values() {
            once.entry((&m.sender, m.group))
                .and_modify(|one| one.2 = true)
                .or_insert((m, &self.garden, true));
        }
        let mut said: Vec<_> = once.into_values().collect();
        said.sort_by_key(|(m, ..)| (m.at, &m.sender, m.group));
        said
    }

    /// What the whole garden says, without what the members of `without` do,
    /// and how far whoever looks at it now has seen it.
    #[must_use]
    pub fn talk(&self, without: &[String]) -> (Value, Seen) {
        let st = self.lock();
        let said = self.talked(&st, without);
        let theirs = said.iter().filter(|(m, ..)| m.sender != self.me);
        let theirs: Vec<(&str, &Message)> = theirs.map(|(m, id, _)| (id.as_ref(), *m)).collect();
        let messages: Vec<Value> = said
            .iter()
            .map(|(m, session, waiting)| self.message_json(m, session, *waiting))
            .collect();
        let with = others(&st, &st.members, &self.me);
        let seen = seen_of(&theirs);
        (json!({ "with": with, "messages": messages }), seen)
    }

    /// The garden in a list: what was said last, how much of it is not seen
    /// yet, and how much was shared in it.
    #[must_use]
    pub fn line(&self, marks: &BTreeMap<String, ChatMarks>, without: &[String]) -> Value {
        let st = self.lock();
        let said = self.talked(&st, without);
        let theirs = said.iter().filter(|(m, ..)| m.sender != self.me);
        let theirs: Vec<(&str, &Message)> = theirs.map(|(m, id, _)| (id.as_ref(), *m)).collect();
        let last = said.last().map(|(m, ..)| {
            let mine = m.sender == self.me;
            json!({
                "at": m.at,
                "kind": m.kind,
                "text": m.text,
                "mine": mine,
                "from": (!mine).then(|| profile_of(&st, &m.sender)),
            })
        });
        let posts = st.shared.values();
        json!({
            "said": last,
            "unread": unread(&theirs, &[&self.garden], marks),
            "posts": posts.filter(|s| matches!(s.doc, Some(Doc::Post { .. }))).count(),
        })
    }

    /// What was said that holds `query`, the newest first and `most` at most:
    /// to the whole garden, and in chats with nobody of `without`.
    #[must_use]
    pub fn heard(&self, query: &str, without: &[String], most: usize) -> Vec<Value> {
        let st = self.lock();
        let holds = |m: &Message| m.text.to_lowercase().contains(query);
        let mut found: Vec<(u64, Value)> = self
            .talked(&st, without)
            .into_iter()
            .filter(|(m, ..)| holds(m))
            .map(|(m, session, waiting)| {
                let message = self.message_json(m, session, waiting);
                let one =
                    json!({ "session": session, "group": true, "with": [], "message": message });
                (m.at, one)
            })
            .collect();
        let chats = st
            .chats
            .iter()
            .filter(|(_, c)| !c.call && !c.parties.iter().any(|p| without.contains(p)));
        for (session, chat) in chats {
            let with = others(&st, &chat.parties, &self.me);
            let names = names(&st, session);
            let first = names.first().unwrap_or(session);
            for m in chat.own().filter(|m| holds(m)) {
                let message = self.message_in(m, session, first, false);
                let one =
                    json!({ "session": first, "group": false, "with": with, "message": message });
                found.push((m.at, one));
            }
        }
        found.sort_by_key(|(at, _)| std::cmp::Reverse(*at));
        found.into_iter().take(most).map(|(_, one)| one).collect()
    }

    /// The symbols a message came as, from the `from`th on.
    #[must_use]
    pub fn message_symbols(
        &self,
        session: &str,
        id: &str,
        from: u64,
    ) -> Option<(u64, Vec<bud_qrv::qr::Symbol>)> {
        if let Some(opened) = self.open_attached(session, id) {
            let mut file = std::fs::File::open(opened.ok()?).ok()?;
            return crate::film::symbols(&mut file, from).ok();
        }
        crate::film::symbols_of(&self.message_film(session, id)?, from).ok()
    }

    /// The bytes a message carries, with their media type.
    #[must_use]
    pub fn message_body(&self, session: &str, id: &str) -> Option<(String, Vec<u8>)> {
        let st = self.lock();
        let one = st.message(&self.garden, session, id)?;
        Some((one.media_type.clone(), one.body.clone()))
    }

    /// The chat with exactly these members, opened when there is none.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn open_chat(&self, with: &[String]) -> Result<String, Refusal> {
        let mut wanted: Vec<String> = with.to_vec();
        wanted.push(self.me.clone());
        wanted.sort();
        wanted.dedup();
        if wanted.len() < 2 {
            return Err(refuse("bad_request", "with"));
        }
        self.reach(with, SOUGHT);
        // Two first words at once are said in one chat.
        let _alone = self.opening.lock().unwrap_or_else(PoisonError::into_inner);
        let others: BTreeSet<String> = wanted.iter().filter(|p| **p != self.me).cloned().collect();
        self.hear_of(&|parties| *parties == others)?;
        let known = {
            let st = self.lock();
            let one = st.chats.iter().find(|(_, c)| {
                let mut parties = c.parties.clone();
                parties.sort();
                !c.call && !c.is_talk() && parties == wanted
            });
            one.and_then(|(id, _)| names(&st, id).into_iter().next())
        };
        match known {
            Some(session) => Ok(session),
            None => self.open_session(with, "message"),
        }
    }

    /// The sessions that reach as many of `whom` as can be reached, each with
    /// whom it reaches: one while they are few enough, as many as it takes
    /// otherwise. Those there are are used again, and what is missing is opened.
    /// Somebody no session can be opened with keeps nobody else out of one.
    fn talk_sessions(&self, whom: &BTreeSet<String>) -> Result<Vec<Told>, Refusal> {
        let _alone = self.opening.lock().unwrap_or_else(PoisonError::into_inner);
        let whole = whom.len() < MOST_PARTIES;
        self.hear_of(&|parties| {
            if whole {
                parties == whom
            } else {
                !parties.is_empty() && parties.is_subset(whom)
            }
        })?;
        let mut left = whom.clone();
        let mut sessions = self.talks_among(&mut left, whole);
        let all: Vec<String> = left.into_iter().collect();
        let mut shut = BTreeSet::new();
        for some in all.chunks(MOST_PARTIES - 1) {
            match self.open_talk(some) {
                Some(told) => sessions.push(told),
                None => shut.extend(some.iter().cloned()),
            }
        }
        sessions.extend(self.talks_among(&mut shut, false));
        let mut parts = vec![shut.into_iter().collect::<Vec<_>>()];
        while let Some(some) = parts.pop() {
            // All of them together was tried.
            if some.len() < all.len().min(MOST_PARTIES - 1) && !some.is_empty() {
                if let Some(told) = self.open_talk(&some) {
                    sessions.push(told);
                    continue;
                }
            }
            if some.len() > 1 {
                let (one, two) = some.split_at(some.len() / 2);
                parts.extend([one.to_vec(), two.to_vec()]);
            }
        }
        Ok(sessions)
    }

    /// The talks there are among `left`, the largest first: with exactly those,
    /// or with some of them. Whoever is in one is no longer left.
    fn talks_among(&self, left: &mut BTreeSet<String>, exactly: bool) -> Vec<Told> {
        let st = self.lock();
        let talks = st.chats.iter().filter(|(_, c)| {
            // A phone that is new says nothing in one until it has back what it
            // once said there.
            !c.call && c.is_talk() && !c.lost
        });
        let mut known: Vec<Told> = talks
            .map(|(id, c)| {
                let others = c.parties.iter().filter(|p| **p != self.me);
                (id.clone(), others.cloned().collect())
            })
            .collect();
        known.sort_by_key(|(id, parties)| (std::cmp::Reverse(parties.len()), id.clone()));
        known.retain(|(_, parties)| {
            let fits = !parties.is_empty()
                && if exactly {
                    parties == left
                } else {
                    parties.is_subset(left)
                };
            if fits {
                left.retain(|m| !parties.contains(m));
            }
            fits
        });
        known
    }

    fn open_talk(&self, with: &[String]) -> Option<Told> {
        let session = self.open_session(with, "message").ok()?;
        // A look that goes on meanwhile puts back what it began with.
        let reading = self.read_alone();
        if let Some(chat) = self.lock().chats.get_mut(&session) {
            chat.talk = true;
        }
        drop(reading);
        Some((session, with.iter().cloned().collect()))
    }

    fn open_session(&self, with: &[String], kind: &str) -> Result<String, Refusal> {
        let opened = self
            .operator
            .call_sync("bud_partyOpen", json!([with, kind]))
            .map_err(|e| refuse("node", e))?;
        let session = text_of(&opened, "session");
        if session.is_empty() {
            return Err(refuse("node", "session"));
        }
        self.listen_soon(&session, with, kind == "call");
        Ok(session)
    }

    /// Know a session this phone opened before the next look finds it.
    fn listen_soon(&self, session: &str, with: &[String], call: bool) {
        let mut parties = with.to_vec();
        parties.push(self.me.clone());
        self.lock().chats.insert(
            session.to_string(),
            Chat {
                parties,
                call,
                opener: self.me.clone(),
                ..Chat::default()
            },
        );
    }

    /// Say something in a chat: its QR video goes to the others. `to` is the
    /// message it answers, as it is called in the chat, and the session that
    /// one stands in where it is known: another session may be the chat's
    /// first by now. `message` writes it with that one's name in the session
    /// it goes into.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn say(
        &self,
        session: &str,
        to: Option<(&str, Option<&str>)>,
        message: &dyn Fn(Option<String>) -> Vec<u8>,
    ) -> Result<(), Refusal> {
        self.node_is_there()?;
        let (first, into, with, here) = {
            let st = self.lock();
            let all = together(&st, session);
            let first = all.first().map_or(session, |(id, _)| id.as_str());
            // A phone that is new has not yet back what it once said in a
            // session, and says nothing in it until it has.
            let into = all
                .iter()
                .find(|(_, c)| !c.lost)
                .map(|(id, _)| (*id).clone());
            let parties = all.first().map(|(_, c)| c.parties.as_slice());
            let others = parties.unwrap_or_default().iter();
            let with: Vec<String> = others.filter(|p| **p != self.me).cloned().collect();
            let here = with.iter().all(|p| st.here.contains(p));
            (first.to_string(), into, with, here)
        };
        let write =
            |into: &str| message(to.map(|(to, of)| from_session(to, of.unwrap_or(&first), into)));
        // Who is here gives it back at once. For who is away nobody waits: it
        // is said in a session that begins now, and it is one chat all the same.
        let new = into.is_none() && !with.is_empty();
        if new && !here {
            return self.say_anew(&with, &write);
        }
        let into = into.unwrap_or_else(|| first.clone());
        let said = self.say_into(&into, &write(&into));
        if new && said.is_err() {
            return self.say_anew(&with, &write);
        }
        said
    }

    fn say_anew(&self, with: &[String], write: &dyn Fn(&str) -> Vec<u8>) -> Result<(), Refusal> {
        let into = {
            let _alone = self.opening.lock().unwrap_or_else(PoisonError::into_inner);
            self.open_session(with, "message")?
        };
        self.say_into(&into, &write(&into))
    }

    fn say_into(&self, session: &str, message: &[u8]) -> Result<(), Refusal> {
        if self.open.is_some() {
            let parties = self.parties_of(session);
            self.reach(&parties, SOUGHT);
            if self.is_unanswered(&parties) {
                return Err(refuse("unanswered", "they have not answered yet"));
            }
        }
        let hand = self.hand(session);
        let video = crate::film::film(message, hand).map_err(|e| refuse("coding", e))?;
        let sent = self
            .operator
            .call_sync("bud_partySend", json!([session, hex::encode(video), false]))
            .map_err(|e| refuse("node", e))?;
        self.sent(session, &sent);
        self.knock(session);
        Ok(())
    }

    fn parties_of(&self, session: &str) -> Vec<String> {
        let st = self.lock();
        let chat = st.chats.get(session);
        chat.map(|c| c.parties.clone()).unwrap_or_default()
    }

    /// Whether these people have been told so many words out there, and never
    /// answered one, that the next has to wait for that. It would lie at their
    /// door, which takes no more of somebody nobody has answered.
    fn is_unanswered(&self, parties: &[String]) -> bool {
        let st = self.lock();
        let parties: BTreeSet<&String> = parties.iter().collect();
        let same = |c: &&Chat| !c.call && c.parties.iter().collect::<BTreeSet<_>>() == parties;
        let (mut said, mut answered) = (0, false);
        for m in st.chats.values().filter(same).flat_map(|c| &c.messages) {
            if m.sender == self.me {
                said += 1;
            } else {
                answered = true;
            }
        }
        !answered && said >= UNANSWERED
    }

    /// Say something to the whole garden but `without`. `message` writes it
    /// with the number it has there. It is said once it is kept here, whoever
    /// can be told of it now: [`Self::post_on`] sees to that.
    ///
    /// # Errors
    ///
    /// `storage`, when this phone cannot keep it.
    pub fn say_to_all(
        &self,
        without: &[String],
        message: &dyn Fn(u64) -> Vec<u8>,
    ) -> Result<(), Refusal> {
        let mut number = [0u8; 8];
        getrandom::fill(&mut number).map_err(|e| refuse("storage", e))?;
        // Small enough for every reader of JSON, and below what is placed.
        let number = u64::from_le_bytes(number) >> 12;
        let raw = message(number);
        let one = read_message(&self.me, 0, &raw).ok_or_else(|| refuse("bad_request", "text"))?;
        let list = OwedTo {
            to: None,
            without: without.iter().cloned().collect(),
            places: BTreeSet::new(),
        };
        self.keep_owed(number, &list, &raw)
            .map_err(|e| refuse("storage", e))?;
        let owed = Owed {
            message: one,
            list,
            next: Instant::now(),
            tries: 0,
        };
        self.lock().owed.insert(number, owed);
        self.said_to_all();
        self.wake();
        Ok(())
    }

    fn said_to_all(&self) {
        self.tell(&json!({ "type": "talk", "session": self.garden }));
    }

    fn owed_at(&self, number: u64) -> PathBuf {
        self.dir.join(OWED).join(format!("{number:016x}"))
    }

    /// Keep on the disk to whom a message is still to go.
    fn keep_owed(&self, number: u64, list: &OwedTo, raw: &[u8]) -> std::io::Result<()> {
        let mut all = serde_json::to_vec(list)?;
        all.push(b'\n');
        all.extend_from_slice(raw);
        let path = self.owed_at(number);
        let begun = path.with_extension("new");
        std::fs::write(&begun, all)?;
        std::fs::rename(begun, path)
    }

    /// Hand on what was said to everybody, for as long as somebody has to have
    /// it: whoever said it does not wait for that, and need not even know.
    fn post_on(&self) {
        let mut seen = 0;
        while !self.ended() {
            let due: Vec<u64> = {
                let st = self.lock();
                let now = Instant::now();
                let due = st.owed.iter().filter(|(_, one)| one.next <= now);
                let mut due: Vec<_> = due.map(|(n, one)| (one.message.at, *n)).collect();
                due.sort_unstable();
                due.into_iter().map(|(_, n)| n).collect()
            };
            for number in due {
                if self.ended() {
                    return;
                }
                self.post_to_all(number);
            }
            let next = {
                let st = self.lock();
                st.owed.values().map(|one| one.next).min()
            };
            let wait = next.map_or(POST_IDLE, |at| at.saturating_duration_since(Instant::now()));
            self.rest(&mut seen, wait);
        }
    }

    /// Put one message into the sessions of whoever is still to have it. It
    /// stays owed until all of them can get it, and is seen in one of those.
    fn post_to_all(&self, number: u64) {
        let _posting = self.posting.lock().unwrap_or_else(PoisonError::into_inner);
        let Some((raw, mut list, whom)) = self.is_for(number) else {
            // Whoever comes is seen, and it is looked at again then.
            if let Some(one) = self.lock().owed.get_mut(&number) {
                one.next = Instant::now() + POST_IDLE;
            }
            return;
        };
        let mut said = false;
        if !whom.is_empty() {
            for (session, told) in self.talk_sessions(&whom).unwrap_or_default() {
                // Whoever has an app from before can play what is written with
                // the machine from before, and all the others as well.
                let hand = self.hand(&session);
                let video = crate::film::film(&raw, hand);
                let video = video.or_else(|_| crate::film::film(&raw, Hand::New));
                let Ok(video) = video else { continue };
                let sent = json!([session, hex::encode(video), false]);
                let Ok(sent) = self.operator.call_sync("bud_partySend", sent) else {
                    continue;
                };
                if let Some(to) = &mut list.to {
                    to.retain(|m| !told.contains(m));
                }
                if let Some(first) = sent.get("first_seq").and_then(Value::as_u64) {
                    list.places.insert((session.clone(), first));
                }
                // Said twice after a sudden end it stands once all the same.
                let _ = self.keep_owed(number, &list, &raw);
                self.sent(&session, &sent);
                self.knock(&session);
                said = true;
            }
        }
        let over = {
            let mut st = self.lock();
            let all = list.to.as_ref().is_some_and(BTreeSet::is_empty);
            let over = all && st.has_said(&self.me, number);
            if over {
                st.owed.remove(&number);
            } else if let Some(one) = st.owed.get_mut(&number) {
                one.tries = if said { 0 } else { one.tries + 1 };
                one.next = Instant::now() + Duration::from_secs(1 << one.tries.min(8));
                one.list = list;
            }
            over
        };
        if over {
            let _ = std::fs::remove_file(self.owed_at(number));
        }
        if over || said {
            self.said_to_all();
        }
    }

    /// What is owed under this number, and who of the garden is still to have
    /// it. `None` when nothing is, or nobody can say yet.
    fn is_for(&self, number: u64) -> Option<(Vec<u8>, OwedTo, BTreeSet<String>)> {
        let mut st = self.lock();
        // Before the garden has said who is in it nobody is known to be alone.
        if !st.members.contains(&self.me) {
            return None;
        }
        let members: BTreeSet<String> = st.members.iter().cloned().collect();
        let had = st.has_said(&self.me, number);
        let one = st.owed.get_mut(&number)?;
        let others = |m: &&String| **m != self.me && !one.list.without.contains(*m);
        let others: BTreeSet<String> = members.iter().filter(others).cloned().collect();
        let whom: BTreeSet<String> = match &one.list.to {
            // Who has left the garden is owed nothing any more.
            Some(to) => to.intersection(&others).cloned().collect(),
            None => others,
        };
        let gone = one.list.to.as_ref().is_none_or(|to| !to.is_empty());
        if whom.is_empty() && !had && gone {
            // Nobody else is there. It stands here, for whoever comes.
            one.list.to = None;
            return None;
        }
        one.list.to = Some(whom.clone());
        let list = one.list.clone();
        drop(st);
        let raw = if whom.is_empty() {
            Vec::new()
        } else {
            owed_in(&self.owed_at(number))?.1
        };
        Some((raw, list, whom))
    }

    /// The machine a chat's messages are written with: the one all its parties
    /// have.
    fn hand(&self, session: &str) -> Hand {
        let parties = {
            let st = self.lock();
            let chat = st.chats.get(session);
            chat.map(|c| c.parties.clone()).unwrap_or_default()
        };
        if !parties.is_empty() && self.all_know(&parties) {
            Hand::New
        } else {
            Hand::Before
        }
    }

    /// Keep what a message is to carry here, when it is large and everybody
    /// who gets the message can come for it. `session` is the chat; without
    /// one it goes to the whole garden but `without`. What no message holds
    /// stays here in any case: whoever has an app that cannot come for it is
    /// told so by it, and everybody else has it.
    ///
    /// # Errors
    ///
    /// `storage`.
    pub fn attach(
        &self,
        session: Option<&str>,
        without: &[String],
        file: &Path,
    ) -> Result<Option<(String, u64)>, Refusal> {
        let long = std::fs::metadata(file)
            .map_err(|e| refuse("storage", e))?
            .len();
        // What somebody out there sends stays with them, however small it is:
        // nobody has asked for it, and it comes to whoever does.
        let out = self.open.is_some();
        if long <= LARGE && !out {
            return Ok(None);
        }
        let parties: Vec<String> = {
            let st = self.lock();
            match session {
                Some(session) => {
                    let chat = st.chats.get(session);
                    chat.map(|c| c.parties.clone()).unwrap_or_default()
                }
                None => {
                    let told = st.members.iter().filter(|m| !without.contains(m));
                    told.cloned().collect()
                }
            }
        };
        let small = long <= MOST_BEFORE && !out;
        if small && (parties.is_empty() || !self.all_know(&parties)) {
            return Ok(None);
        }
        let name = self.soil.keep.take(file);
        Ok(Some((name.map_err(|e| refuse("storage", e))?, long)))
    }

    /// Something was just said in a chat, and the node has it: it stands there
    /// now, and waits until a look finds that the others have it.
    fn sent(&self, session: &str, sent: &Value) {
        let reading = self.read_alone();
        if let Some(chat) = self.lock().chats.get_mut(session) {
            let first = sent.get("first_seq").and_then(Value::as_u64);
            chat.waits_from = chat.waits_from.or(first);
        }
        drop(reading);
        self.look_at(session);
    }

    /// Read a chat now, and not at the next look.
    fn look_at(&self, session: &str) {
        let reading = self.read_alone();
        let Some(mut chat) = self.lock().chats.get(session).cloned() else {
            return;
        };
        self.read_chat(session, &mut chat);
        if let Some(known) = self.lock().chats.get_mut(session) {
            known.messages = chat.messages;
            known.next = chat.next;
            known.behind = chat.behind;
        }
        drop(reading);
        self.said_in(session);
    }

    /// Take a message of this phone's own back. Its bytes go here at once and
    /// on every other phone of the chat as soon as it is reached.
    ///
    /// # Errors
    ///
    /// `not_yours`, or the node's refusal.
    pub fn unsay(&self, session: &str, id: &str) -> Result<(), Refusal> {
        let id = &from_session(id, session, session);
        if self.forget_past(session, Some(id)) {
            return Ok(());
        }
        // What nobody has yet goes to nobody any more.
        let posting = self.posting.lock().unwrap_or_else(PoisonError::into_inner);
        let mut owed = {
            let mut st = self.lock();
            let mut all = st.owed.iter();
            let number = all
                .find(|(_, one)| one.message.id() == *id)
                .map(|(n, _)| *n);
            let raw = number.and_then(|number| owed_in(&self.owed_at(number)));
            // What stays on the disk goes out after the next start.
            match number.map(|number| std::fs::remove_file(self.owed_at(number))) {
                Some(Err(e)) if e.kind() != std::io::ErrorKind::NotFound => {
                    return Err(refuse("storage", e));
                }
                _ => number.and_then(|number| {
                    let raw = raw.map(|(_, raw)| raw).unwrap_or_default();
                    Some((number, st.owed.remove(&number)?, raw))
                }),
            }
        };
        drop(posting);
        if owed.is_some() {
            self.said_to_all();
        }
        // Said to the whole garden it may stand in several sessions.
        let places: BTreeSet<(String, u64)> = {
            let st = self.lock();
            let taken = owed
                .iter()
                .flat_map(|one| one.1.list.places.iter().cloned());
            st.chats
                .iter()
                .flat_map(|(at, c)| c.messages.iter().map(move |m| (at, m)))
                .filter(|(at, m)| {
                    m.sender == self.me && m.id() == *id && (m.group.is_some() || *at == session)
                })
                .map(|(at, m)| (at.clone(), m.seq))
                .chain(taken)
                .collect()
        };
        if places.is_empty() && owed.is_none() {
            return Err(refuse("not_yours", id));
        }
        // One of them that does not take it back keeps it in no other.
        let mut all = Ok(());
        for (session, first) in places {
            let gone = self
                .operator
                .call_sync("bud_partyWithdraw", json!([session, first]))
                .map(|_| self.look_at(&session))
                .map_err(|e| refuse("node", e));
            if let (Ok(()), Some((_, one, _))) = (&gone, &mut owed) {
                one.list.places.remove(&(session, first));
            }
            all = all.and(gone);
        }
        let Some((number, mut one, raw)) = owed else {
            return all;
        };
        if all.is_ok() {
            let kept = one.message.kept.iter().map(|(object, _)| object.clone());
            let kept: Vec<String> = {
                let st = self.lock();
                kept.filter(|object| !is_named(&st, object)).collect()
            };
            self.let_go(&kept);
        } else {
            // It stands here still, to be taken back once more, and goes to
            // nobody who has not got it.
            one.list.to = Some(BTreeSet::new());
            let _ = self.keep_owed(number, &one.list, &raw);
            self.lock().owed.insert(number, one);
            self.said_to_all();
        }
        all
    }

    /// What is from a month whose chain is over is on this phone alone, and
    /// goes here: the message `id` in `session`, or all of them. Whether it was
    /// such a one.
    fn forget_past(&self, session: &str, id: Option<&str>) -> bool {
        {
            let mut st = self.lock();
            let Some(chat) = st.chats.get_mut(session).filter(|c| c.past) else {
                return false;
            };
            chat.messages.retain(|m| id.is_some_and(|id| m.id() != id));
            if chat.messages.is_empty() {
                st.chats.remove(session);
            }
        }
        self.said_in(session);
        true
    }

    /// Empty a chat: what this phone said in it goes on every phone, and what
    /// the others said goes here. The chat stands again when somebody says
    /// something new in it.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn drop_chat(&self, session: &str) -> Result<(), Refusal> {
        let named = session;
        let sessions: Vec<String> = {
            // One in which this phone has read nothing is perhaps the whole
            // garden's, and what waits there is not thrown away unread.
            let st = self.lock();
            let holds = |c: &Chat| c.own().next().is_some() && !c.is_talk();
            let all = names(&st, named).into_iter();
            all.filter(|id| id == named || st.chats.get(id).is_some_and(holds))
                .collect()
        };
        let mut all = Ok(());
        for session in sessions {
            if self.forget_past(&session, None) {
                continue;
            }
            let gone = self
                .operator
                .call_sync("bud_partyClear", json!([session]))
                .map(|_| self.look_at(&session))
                .map_err(|e| refuse("node", e));
            all = all.and(gone);
        }
        self.tell(&json!({ "type": "chats" }));
        all
    }

    // Calls. A call is a session of its own: each side puts about a second of
    // sound and picture in a frame and the other takes it from the session.

    /// Call `with`: a `group` call is the whole garden's, whoever of it is in
    /// it.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn call(&self, with: &[String], video: bool, group: bool) -> Result<String, Refusal> {
        self.reach(with, SOUGHT);
        let session = self.open_session(with, "call")?;
        self.push_frame(
            &session,
            0,
            json!({ "k": "ring", "video": video, "group": group, "at": now_ms() })
                .to_string()
                .as_bytes(),
        )?;
        self.knock(&session);
        Ok(session)
    }

    /// Say a piece of sound or picture in a call: it goes as the content of
    /// QR symbols, as many as it takes. Returns the last of them, for the
    /// page to show.
    ///
    /// # Errors
    ///
    /// `too_large`, or the node's refusal.
    pub fn show(&self, session: &str, media: &[u8]) -> Result<Vec<u8>, Refusal> {
        let (said, symbol) = {
            let mut lives = self.lives.lock().unwrap_or_else(PoisonError::into_inner);
            lives
                .entry((session.to_string(), self.me.clone()))
                .or_default()
                .show(media)
                .map_err(|e| refuse("too_large", e))?
        };
        for payload in said {
            self.push_frame(session, 1, &payload)?;
        }
        Ok(crate::film::packed(&symbol))
    }

    /// Put one frame in a call: `kind` 0 is a control word, 1 is a symbol of
    /// sound or picture.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn push_frame(&self, session: &str, kind: u8, body: &[u8]) -> Result<(), Refusal> {
        let mut framed = Vec::with_capacity(body.len() + 5);
        framed.push(kind);
        framed.extend_from_slice(
            &u32::try_from(body.len())
                .map_err(|e| refuse("too_large", e))?
                .to_be_bytes(),
        );
        framed.extend_from_slice(body);
        self.touch(session);
        self.operator
            .call_sync("bud_partyCallPush", json!([session, hex::encode(framed)]))
            .map(|_| ())
            .map_err(|e| refuse("node", e))
    }

    /// The frames of a call this phone has not taken, oldest first.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn call_frames(&self, session: &str, max: u32) -> Result<Vec<Frame>, Refusal> {
        self.touch(session);
        let answer = self
            .operator
            .call_sync("bud_partyCallNext", json!([session, max]))
            .map_err(|e| refuse("node", e))?;
        let mut frames: Vec<Frame> = answer
            .get("segments")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
            .iter()
            .flat_map(|s| {
                let from = text_of(s, "sender");
                let raw = s
                    .get("content_hex")
                    .and_then(Value::as_str)
                    .and_then(|h| hex::decode(h).ok())
                    .unwrap_or_default();
                read_frames(&from, &raw)
            })
            .collect();
        // Every symbol is seen before what it says is heard.
        let mut lives = self.lives.lock().unwrap_or_else(PoisonError::into_inner);
        frames.retain_mut(|frame| {
            if !crate::film::is_live(&frame.media) {
                return true;
            }
            let live = lives
                .entry((session.to_string(), frame.from.clone()))
                .or_default();
            match live.see(&frame.media) {
                Ok((piece, symbol)) => {
                    frame.media = piece.unwrap_or_default();
                    frame.scene = crate::film::packed(&symbol);
                    true
                }
                Err(_) => false,
            }
        });
        Ok(frames)
    }

    /// This phone is in this call now.
    fn touch(&self, session: &str) {
        if let Some(chat) = self.lock().chats.get_mut(session) {
            chat.touched = Some(Instant::now());
        }
    }

    /// Nothing of a call stays on this phone.
    fn forget_call(&self, session: &str) {
        let _ = self.operator.call_sync("bud_partyDelete", json!([session]));
        self.leave_call(session);
    }

    /// Nothing that comes of it is heard any more.
    fn leave_call(&self, session: &str) {
        self.lock().chats.remove(session);
        self.lives
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .retain(|(of, _), _| of != session);
        let mut looks = self.looks.lock().unwrap_or_else(PoisonError::into_inner);
        looks.remove(session);
    }

    /// End a call: say so and forget it. Whoever is connected still hears that
    /// this phone has left, however slow their way is, and nobody waits here
    /// for that.
    pub fn hang_up(self: &Arc<Self>, session: &str) {
        self.leaving().insert(session.to_string());
        let (life, session) = (self.clone(), session.to_string());
        let last = move || {
            let bye = json!({ "k": "bye" }).to_string();
            let _ = life.push_frame(&session, 0, bye.as_bytes());
            life.leave_call(&session);
            let began = Instant::now();
            while began.elapsed() < LAST_WORD && !life.ended() && life.owes(&session) {
                life.pause(Duration::from_millis(200));
            }
            life.forget_call(&session);
            life.leaving().remove(&session);
        };
        let thread = std::thread::Builder::new().name("garden-bye".into());
        let _ = thread.spawn(last);
    }

    /// Whether somebody who is here has not taken yet what was said last.
    fn owes(&self, session: &str) -> bool {
        let status = self.operator.call_sync("bud_partyStatus", json!([session]));
        let Ok(status) = status else { return false };
        let parties = status.get("parties").and_then(Value::as_array);
        let st = self.lock();
        let waits = |p: &Value| p.get("pending").and_then(Value::as_u64).unwrap_or(0) > 0;
        let owed = |p: &&Value| waits(p) && st.here.contains(&text_of(p, "address"));
        parties.into_iter().flatten().any(|p| owed(&p))
    }

    fn leaving(&self) -> MutexGuard<'_, BTreeSet<String>> {
        self.leaving.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Whether this phone has left that call.
    fn leaves(&self, session: &str) -> bool {
        self.leaving().contains(session)
    }

    // What is worth something only now.

    /// The other parties of a chat or a call.
    fn others_in(&self, session: &str) -> Vec<Member> {
        let st = self.lock();
        let parties = st.chats.get(session).map(|c| c.parties.as_slice());
        let others = parties.unwrap_or_default().iter();
        others
            .filter(|p| **p != self.me)
            .filter_map(|p| crate::soil::parse32(p))
            .collect()
    }

    /// Tell the others that something lies in a chat. Those who are away find
    /// it when they come back.
    fn knock(&self, session: &str) {
        let others = self.others_in(session);
        let here: Vec<Member> = self.near();
        let there: Vec<Member> = others.into_iter().filter(|m| here.contains(m)).collect();
        self.lanes.knock(&there);
    }

    /// The members whose phones this one is connected to now.
    fn near(&self) -> Vec<Member> {
        let st = self.lock();
        let others = st.here.iter().filter(|m| **m != self.me);
        others.filter_map(|m| crate::soil::parse32(m)).collect()
    }

    /// Say something to every page that listens, with this garden's number.
    fn to_pages(&self, kind: u8, parts: &[&[u8]]) {
        let chain = u64::from_str_radix(self.garden.trim_start_matches("0x"), 16);
        let mut out = vec![kind];
        out.extend(chain.unwrap_or_default().to_be_bytes());
        for part in parts {
            out.extend_from_slice(part);
        }
        let _ = self.pages.send(Arc::new(out));
    }

    /// The call these bytes name, as it is written here.
    fn call_named(&self, session: &Member) -> Option<String> {
        let name = hex::encode(session);
        let st = self.lock();
        let known = |id: &String| st.chats.get(id).is_some_and(|c| c.call);
        [name.clone(), format!("0x{name}")].into_iter().find(known)
    }

    /// Whether a page looks at the symbols of this call.
    fn looked(&self, session: &str) -> bool {
        let looks = self.looks.lock().unwrap_or_else(PoisonError::into_inner);
        looks.contains(session)
    }

    /// What a page says on the way for what is worth something only now:
    /// `kind` is one of [`NOW_LAND`] and those after it. It may wait for the
    /// node when a call has to go the way it went before.
    pub fn now_said(&self, kind: u8, body: &[u8]) {
        match kind {
            NOW_LAND => match &self.open {
                None => self.lanes.say(&self.near(), body),
                Some(open) => {
                    let hears = open.near.hears().into_iter();
                    let hears: Vec<_> = hears.map(|(who, every)| (who, Some(every))).collect();
                    self.lanes.say_to(&hears, body);
                }
            },
            NOW_LEFT => self.now_over(),
            NOW_LOT => self.stands_on(body),
            NOW_CALL | NOW_LOOKS => {
                let Some((raw, said)) = body.split_first_chunk::<32>() else {
                    return;
                };
                let Some(session) = self.call_named(raw) else {
                    return;
                };
                if kind == NOW_CALL {
                    self.show_now(raw, &session, said);
                } else {
                    let looks = said.first().is_some_and(|flag| *flag == 1);
                    self.lanes.want(&self.others_in(&session));
                    let mut all = self.looks.lock().unwrap_or_else(PoisonError::into_inner);
                    if looks {
                        all.insert(session);
                    } else {
                        all.remove(&session);
                    }
                }
            }
            _ => {}
        }
    }

    /// A page is gone: its user is no longer in the game.
    pub fn now_over(&self) {
        self.lanes.leave();
        self.stands_on(&[]);
    }

    /// This user is on that lot of the land now, or not out there any more.
    fn stands_on(&self, said: &[u8]) {
        let Some(open) = &self.open else { return };
        let number = |at: usize| {
            said.get(at..at + 4)?
                .try_into()
                .ok()
                .map(i32::from_be_bytes)
        };
        let at = number(0).zip(number(4));
        let at = at.and_then(|(x, y)| crate::land::Spot::new(x.into(), y.into()));
        let me = crate::soil::parse32(&self.me);
        let home = me.and_then(|me| open.land.spot_of(&me));
        open.near
            .walks(at, home.filter(|_| at.is_some()), Instant::now());
    }

    /// What belongs to a life out on the land.
    #[must_use]
    pub const fn open(&self) -> Option<&Open> {
        self.open.as_ref()
    }

    /// Something this user wants to be on the land is another than before.
    pub fn stand(&self) {
        self.wake();
    }

    /// Say a piece of a call: to each phone on its own way. Whoever has none
    /// at this moment misses it, and holds up nobody else. Only where somebody
    /// is from before there were such ways it goes in the call's session, which
    /// waits for all of them.
    fn show_now(&self, raw: &Member, session: &str, media: &[u8]) {
        let others = self.others_in(session);
        self.lanes.want(&others);
        self.touch(session);
        if media.is_empty() {
            return;
        }
        let looked = self.looked(session);
        let symbol = if let Some(open) = self.lanes.ways(&others, &self.near()) {
            let mut lives = self.lives.lock().unwrap_or_else(PoisonError::into_inner);
            let own = lives.entry((session.to_string(), self.me.clone()));
            let live = own.or_default();
            let Ok(pieces) = live.say(media) else {
                // Longer than a piece may be: the page makes it smaller.
                drop(lives);
                self.to_pages(NOW_WHOLE, &[raw]);
                return;
            };
            let last = pieces.last().filter(|_| looked);
            let symbol = last.and_then(|piece| live.draw(piece).ok());
            drop(lives);
            self.lanes.send(&open, raw, &pieces);
            symbol.map(|s| crate::film::packed(&s))
        } else {
            let Ok(shown) = self.show(session, media) else {
                // It did not go, and what comes after it is made from it.
                self.to_pages(NOW_WHOLE, &[raw]);
                return;
            };
            looked.then_some(shown)
        };
        if let Some(symbol) = symbol {
            self.to_pages(NOW_SYMBOL, &[raw, &symbol]);
        }
    }

    /// A piece of a call came on its own way.
    fn heard_now(&self, from: &Member, raw: &Member, piece: &[u8]) {
        let Some(session) = self.call_named(raw) else {
            return;
        };
        // Only a party of the call has something to say in it.
        let parties = {
            let st = self.lock();
            let chat = st.chats.get(&session);
            chat.map(|c| c.parties.clone()).unwrap_or_default()
        };
        if !may_speak(&parties, &self.me, from) {
            return;
        }
        let looked = self.looked(&session);
        let from_ = format!("0x{}", hex::encode(from));
        let (media, symbol) = {
            let mut lives = self.lives.lock().unwrap_or_else(PoisonError::into_inner);
            let live = lives.entry((session, from_)).or_default();
            let Ok(Some(media)) = live.hear(piece) else {
                return;
            };
            let symbol = looked.then(|| live.draw(piece).ok()).flatten();
            (media, symbol.map(|s| crate::film::packed(&s)))
        };
        let long = (media.len() as u32).to_be_bytes();
        let symbol = symbol.unwrap_or_default();
        self.to_pages(NOW_CALL, &[raw, from, &long, &media, &symbol]);
    }

    /// Who is in the game of this garden now, this user among them.
    #[must_use]
    pub fn in_the_game(&self) -> Vec<String> {
        let (own, others) = self.lanes.who();
        let me = own.then(|| self.me.clone()).into_iter();
        me.chain(others.iter().map(|m| format!("0x{}", hex::encode(m))))
            .collect()
    }

    // The node, for whoever wants to see it.

    /// The chain of this garden: its height, its last blocks and who signed
    /// each.
    #[must_use]
    pub fn node(&self) -> Value {
        let height = self.lock().height;
        let mut blocks = height.map_or_else(Vec::new, |h| self.blocks.read(&self.rpc, h));
        for block in &mut blocks {
            let producer = text_of(block, "producer");
            block["producer"] =
                json!((!producer.is_empty()).then(|| profile_of(&self.lock(), &producer)));
        }
        let st = self.lock();
        json!({
            "height": height,
            "here": st.here.len(),
            "members": st.members.len(),
            "records": st.shared.len(),
            "blocks": blocks,
        })
    }

    /// Leave: the chain drops this phone's seat, if a block takes it in time.
    pub fn leave(&self) {
        let _ = self
            .soil
            .send(&TransactionType::Validator(ValidatorTx::GardenLeave), &[]);
    }
}

/// Which posts are asked for.
#[derive(Debug, Clone, Copy)]
pub struct Pick<'a> {
    /// Of one member.
    pub author: Option<&'a str>,
    /// Not of these.
    pub without: &'a [String],
    /// Holding this, in lower case.
    pub query: Option<&'a str>,
    /// Of one kind.
    pub kind: Option<Kind>,
    /// Among these.
    pub only: Option<&'a [u64]>,
    /// Older than this one.
    pub after: Option<u64>,
    /// At most this many.
    pub limit: usize,
}

/// What a post mainly is: the three kinds the search is asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// It carries a video.
    Video,
    /// It carries a picture.
    Picture,
    /// It has words.
    Words,
}

impl Kind {
    /// The kind the page names.
    #[must_use]
    pub fn named(name: &str) -> Option<Self> {
        match name {
            "video" => Some(Self::Video),
            "picture" => Some(Self::Picture),
            "words" => Some(Self::Words),
            _ => None,
        }
    }

    fn holds(self, text: &str, media: &[Media]) -> bool {
        let carries = |kind: &str| media.iter().any(|m| m.media_type.starts_with(kind));
        match self {
            Self::Video => carries("video/"),
            Self::Picture => carries("image/"),
            Self::Words => !text.trim().is_empty(),
        }
    }
}

/// What the members say of the posts.
#[derive(Default)]
struct Said {
    /// The sum of the steps, and of how many members, by post.
    marks: BTreeMap<u64, (u64, u64)>,
    mine: BTreeMap<u64, u8>,
    words: BTreeMap<u64, u64>,
}

/// One frame of a call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    /// Who sent it.
    pub from: String,
    /// The control word, or null for media.
    pub control: Value,
    /// The media bytes: a whole piece, or nothing while its symbols are still
    /// coming.
    pub media: Vec<u8>,
    /// The symbol it came as, for the page to show ([`crate::film::packed`]).
    pub scene: Vec<u8>,
}

/// Cut a segment into its frames: several may have been joined on the way.
#[must_use]
pub fn read_frames(from: &str, mut raw: &[u8]) -> Vec<Frame> {
    let mut frames = Vec::new();
    while let Some((head, rest)) = raw.split_first_chunk::<5>() {
        let len = u32::from_be_bytes([head[1], head[2], head[3], head[4]]) as usize;
        let Some(body) = rest.get(..len) else { break };
        frames.push(match head[0] {
            0 => Frame {
                from: from.to_string(),
                control: serde_json::from_slice(body).unwrap_or(Value::Null),
                media: Vec::new(),
                scene: Vec::new(),
            },
            _ => Frame {
                from: from.to_string(),
                control: Value::Null,
                media: body.to_vec(),
                scene: Vec::new(),
            },
        });
        raw = rest.get(len..).unwrap_or_default();
    }
    frames
}

/// Know the record `nft`. Returns the one its number stood for before, when
/// that was another: the garden can change its mind about its last blocks.
fn insert(shared: &mut BTreeMap<u64, Shared>, nft: &Value) -> Option<Shared> {
    let id = nft.get("id").and_then(Value::as_u64)?;
    let object = text_of(nft, "object").trim_start_matches("0x").to_string();
    if object.len() != 64 || shared.get(&id).is_some_and(|known| known.object == object) {
        return None;
    }
    shared.insert(
        id,
        Shared {
            owner: with_prefix(&text_of(nft, "owner")),
            object,
            doc: None,
            unread: None,
            tries: 0,
            next: None,
        },
    )
}

fn with_prefix(address: &str) -> String {
    format!("0x{}", address.trim_start_matches("0x"))
}

fn text_of(value: &Value, field: &str) -> String {
    value
        .get(field)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

/// Every object a record names: its document and what that carries.
fn objects_named(shared: &Shared) -> impl Iterator<Item = String> + '_ {
    std::iter::once(shared.object.clone()).chain(
        shared
            .doc
            .iter()
            .flat_map(objects_of)
            .map(|m| m.object.clone()),
    )
}

/// Whoever shared something that stays with them: the member to ask first.
/// `None` for an object of the chain.
fn owner_of(st: &State, object: &str) -> Option<String> {
    let kept = |doc: &Doc| objects_of(doc).any(|m| m.kept && m.object == object);
    st.shared
        .values()
        .find(|s| s.doc.as_ref().is_some_and(kept))
        .map(|s| s.owner.clone())
}

/// What the messages of this phone's chats carry and do not hold themselves.
fn attached(st: &State) -> impl Iterator<Item = &String> {
    let messages = st.chats.values().flat_map(|chat| &chat.messages);
    let messages = messages.chain(st.owed.values().map(|one| &one.message));
    messages.filter_map(|m| Some(&m.kept.as_ref()?.0))
}

/// Every object that is still wanted here: what the garden's records name and
/// its chats, and what this phone is bringing into it.
fn named(st: &State) -> BTreeSet<String> {
    let mut all: BTreeSet<String> = st.shared.values().flat_map(objects_named).collect();
    all.extend(attached(st).cloned());
    for pending in st.pending.values() {
        all.extend(pending.object.clone());
        all.extend(pending.sealed.clone());
        for seed in &pending.seeds {
            all.insert(seed.media.object.clone());
            all.extend(seed.sealed.clone());
        }
    }
    all
}

/// Whether a record of the garden names `object`, or something this phone is
/// only now sharing.
fn is_named(st: &State, object: &str) -> bool {
    st.shared
        .values()
        .any(|s| objects_named(s).any(|o| o == object))
        || attached(st).any(|name| name == object)
        || st.pending.values().any(|p| {
            p.object.as_deref() == Some(object)
                || p.sealed.as_deref() == Some(object)
                || p.seeds.iter().any(|seed| {
                    seed.media.object == object || seed.sealed.as_deref() == Some(object)
                })
        })
}

/// The marks a member stands by: their newest record of them.
fn marks_of<'a>(st: &'a State, owner: &str) -> Option<(u64, &'a [(u64, u8)])> {
    st.shared
        .iter()
        .filter(|(_, s)| s.owner == owner)
        .filter_map(|(id, s)| match &s.doc {
            Some(Doc::Marks { at, marks }) => Some((*at, *id, marks.as_slice())),
            _ => None,
        })
        .max_by_key(|(at, id, _)| (*at, *id))
        .map(|(_, id, marks)| (id, marks))
}

fn objects_of(doc: &Doc) -> impl Iterator<Item = &Media> {
    let (many, one): (&[Media], Option<&Media>) = match doc {
        Doc::Post { media, .. } => (media, None),
        Doc::Profile { avatar, .. } => (&[], avatar.as_ref()),
        Doc::List { .. } | Doc::Kept { .. } | Doc::Word { .. } | Doc::Marks { .. } => (&[], None),
    };
    many.iter().chain(one)
}

/// Whether this phone reaches none of the other members.
fn alone(st: &State) -> bool {
    st.members.len() > 1 && st.here.is_empty()
}

/// The post a record notes, when it is a note.
fn note_of(shared: &Shared) -> Option<u64> {
    match shared.doc {
        Some(Doc::Kept { post, .. }) => Some(post),
        _ => None,
    }
}

/// The posts the list `folder` holds and the garden still has: the user's own
/// by their records, the others' by the notes of them, and those whose note is
/// on its way.
fn gathered(st: &State, folder: u64) -> Vec<u64> {
    let held = st
        .lists
        .get(&folder)
        .into_iter()
        .flatten()
        .map(|id| st.shared.get(id).and_then(note_of).unwrap_or(*id));
    let coming = st
        .pending
        .values()
        .filter(|p| p.list == Some(folder) && p.failed.is_none())
        .filter_map(|p| match p.doc {
            Doc::Kept { post, .. } => Some(post),
            _ => None,
        });
    let mut posts = Vec::new();
    for id in held.chain(coming) {
        let there = st
            .shared
            .get(&id)
            .is_some_and(|s| matches!(s.doc, Some(Doc::Post { .. })));
        if there && !posts.contains(&id) {
            posts.push(id);
        }
    }
    posts
}

/// The members whose phones are among the `connected` peers: a member's node
/// is the peer its address names.
fn here(members: &[String], connected: &BTreeSet<String>) -> BTreeSet<String> {
    members
        .iter()
        .filter(|address| {
            crate::soil::parse32(address)
                .and_then(|raw| crate::peers::peer_id(&raw))
                .is_some_and(|peer| connected.contains(&peer))
        })
        .cloned()
        .collect()
}

/// The parties of a chat but this phone.
fn others(st: &State, parties: &[String], me: &str) -> Vec<Value> {
    parties
        .iter()
        .filter(|p| *p != me)
        .map(|p| person_of(st, p, me))
        .collect()
}

/// One person as the page meets them: their profile, and whether their phone
/// is here now.
fn person_of(st: &State, address: &str, me: &str) -> Value {
    let mut one = profile_of(st, address);
    if let Some(map) = one.as_object_mut() {
        map.insert("you".into(), json!(address == me));
        map.insert(
            "here".into(),
            json!(address == me || st.here.contains(address)),
        );
        map.insert("way".into(), json!(st.ways.get(address)));
    }
    one
}

/// Make `own` of what `came`, which stays only when it is `shared`.
fn take(came: &std::path::Path, own: &std::path::Path, shared: bool) -> std::io::Result<()> {
    match (own.exists(), shared) {
        (true, true) => Ok(()),
        (true, false) => {
            let _ = std::fs::remove_file(came);
            Ok(())
        }
        (false, true) => {
            std::fs::hard_link(came, own).or_else(|_| std::fs::copy(came, own).map(|_| ()))
        }
        (false, false) => std::fs::rename(came, own),
    }
}

/// What a member is called: the name they gave, or the start of the address.
fn called(st: &State, address: &str) -> String {
    let one = profile_of(st, address);
    let name = one.get("nick").filter(|n| n.is_string());
    match name.or_else(|| one.get("name")).and_then(Value::as_str) {
        Some(name) => name.to_string(),
        None => address.chars().take(8).collect(),
    }
}

/// A session as it is kept beside its chain: who it is between, from which of
/// this phone's messages on they wait, and what was said, the last of it. What
/// was carried in it stays with whoever sent it. Nothing when nothing was said.
fn talk_of(chat: &Chat, me: &str) -> Option<Vec<u8>> {
    let from = chat.messages.len().saturating_sub(MOST_TALK);
    let all = chat.messages.get(from..)?;
    if all.is_empty() {
        return None;
    }
    let waits = chat.waits(me).into_iter().map(|(_, seq)| seq).min();
    let messages: Vec<Value> = all
        .iter()
        .map(|m| {
            json!({
                "s": m.sender, "q": m.seq, "l": m.last, "a": m.at, "k": m.kind, "t": m.text,
                "m": m.media_type, "r": m.to, "o": m.kept,
            })
        })
        .collect();
    let talk = json!({ "parties": chat.parties, "waits": waits, "messages": messages });
    serde_json::to_vec(&talk).ok()
}

/// The sessions that are kept in `dir`, each under its name.
fn read_talks(dir: &Path) -> BTreeMap<String, Chat> {
    let files = std::fs::read_dir(dir).into_iter().flatten().flatten();
    let read = files.filter_map(|file| {
        let name = file.file_name().into_string().ok()?;
        crate::soil::parse32(&name)?;
        let raw = std::fs::read(file.path()).ok()?;
        let said: Value = serde_json::from_slice(&raw).ok()?;
        let parties: Vec<String> = serde_json::from_value(said.get("parties")?.clone()).ok()?;
        let messages = said.get("messages")?.as_array()?;
        let messages: Vec<Message> = messages
            .iter()
            .filter_map(|m| {
                Some(Message {
                    sender: text_of(m, "s"),
                    seq: m.get("q")?.as_u64()?,
                    last: m.get("l")?.as_u64()?,
                    at: m.get("a")?.as_u64()?,
                    kind: text_of(m, "k"),
                    text: text_of(m, "t"),
                    media_type: text_of(m, "m"),
                    to: m.get("r").and_then(Value::as_str).map(str::to_string),
                    group: None,
                    body: Vec::new(),
                    kept: m
                        .get("o")
                        .and_then(|o| serde_json::from_value(o.clone()).ok())
                        .flatten(),
                })
            })
            .collect();
        let chat = Chat {
            opener: parties.first().cloned().unwrap_or_default(),
            parties,
            waits_from: said.get("waits").and_then(Value::as_u64),
            lost: true,
            past: true,
            messages,
            ..Chat::default()
        };
        Some((with_prefix(&name), chat))
    });
    read.collect()
}

/// The newest profile `address` shared, or the address alone. Out on the land
/// nobody shares one, and somebody is called what they are called there.
fn profile_of(st: &State, address: &str) -> Value {
    let newest = st
        .shared
        .values()
        .filter(|s| s.owner == address)
        .filter_map(|s| match &s.doc {
            Some(Doc::Profile {
                at,
                name,
                about,
                avatar,
            }) => Some((*at, name, about, avatar)),
            _ => None,
        })
        .max_by_key(|(at, ..)| *at);
    let nick = st.nicks.get(address);
    match newest {
        Some((_, name, about, avatar)) => {
            json!({ "address": address, "name": name, "nick": nick, "about": about, "avatar": avatar })
        }
        None => {
            let land = st.land.as_ref();
            let name = land.and_then(|land| land.name_of(&crate::soil::parse32(address)?));
            json!({ "address": address, "name": name, "nick": nick, "about": "", "avatar": null })
        }
    }
}

fn name_of(st: &State, address: &str) -> String {
    text_of(&profile_of(st, address), "name")
}

fn read_pending(dir: &Path) -> BTreeMap<String, Pending> {
    std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|e| std::fs::read(e.path()).ok())
                .filter_map(|raw| serde_json::from_slice::<Pending>(&raw).ok())
                .map(|p| (p.id.clone(), p))
                .collect()
        })
        .unwrap_or_default()
}

fn read_small(path: &Path, max: u64) -> Option<Vec<u8>> {
    let len = std::fs::metadata(path).ok()?.len();
    (len <= max).then(|| std::fs::read(path).ok()).flatten()
}

/// The word the page translates for a join the chain did not take.
fn join_refusal(code: &str, reason: &str) -> String {
    for known in [
        "garden_invite_expired",
        "garden_invite_used_up",
        "garden_invite_inviter_not_member",
        "garden_invite_wrong_genesis",
        "garden_invite_wrong_chain",
        "garden_invite_bad_signature",
        "garden_invite_malformed",
    ] {
        if reason.contains(known) {
            return known.trim_start_matches("garden_invite_").to_string();
        }
    }
    code.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_a_page_that_closes_late_takes_nobody_out_of_the_game() {
        let player = Player::default();
        let said = std::cell::Cell::new(0);
        let once = || said.set(said.get() + 1);
        player.says(1, "a", NOW_LAND, once);
        player.says(2, "a", NOW_LAND, once);
        player.says(1, "b", NOW_LAND, once);
        assert_eq!(said.get(), 3);
        // The first one goes, and the user walks on in the second.
        player.says(1, "a", NOW_LEFT, || panic!("not theirs to end"));
        player.over(1, |garden| {
            assert_eq!(garden, "b");
            once();
        });
        player.says(1, "a", NOW_CALL, once);
        player.over(2, |garden| {
            assert_eq!(garden, "a");
            once();
        });
        assert_eq!(said.get(), 6);
        player.over(2, |_| panic!("they have left"));
    }

    #[test]
    fn garden_only_a_party_of_a_call_is_heard_in_it() {
        let name = |n: u8| format!("0x{}", hex::encode([n; 32]));
        let parties = [name(1), name(2)];
        assert!(may_speak(&parties, &name(1), &[2; 32]));
        // Another member of the garden is none, and nobody speaks as this user.
        assert!(!may_speak(&parties, &name(1), &[3; 32]));
        assert!(!may_speak(&parties, &name(1), &[1; 32]));
        assert!(!may_speak(&[], &name(1), &[2; 32]));
    }

    #[test]
    fn garden_documents_are_held_to_their_shape() {
        let object = "ab".repeat(32);
        let post = json!({ "kind": "post", "at": 5, "text": "hello", "media": [
            { "object": object, "type": "image/webp", "width": 10, "height": 20 },
            { "object": "../../device.json", "type": "image/webp" },
        ] });
        let Some(Doc::Post { media, text, .. }) = Doc::read(post.to_string().as_bytes()) else {
            panic!("a post")
        };
        assert_eq!(text, "hello");
        assert_eq!(media.len(), 1, "an object is named by its commitment alone");
        for nothing in [
            json!({ "kind": "post", "at": 5, "text": "  " }),
            json!({ "kind": "post", "at": 5, "text": "x".repeat(MAX_TEXT_BYTES + 1) }),
            json!({ "kind": "profile", "at": 5, "name": " \n " }),
            json!({ "kind": "poll", "at": 5 }),
            json!("text"),
        ] {
            assert!(
                Doc::read(nothing.to_string().as_bytes()).is_none(),
                "{nothing}"
            );
        }
        let Some(Doc::Profile { name, .. }) = Doc::read(
            json!({ "kind": "profile", "at": 1, "name": format!("a\n{}", "b".repeat(90)) })
                .to_string()
                .as_bytes(),
        ) else {
            panic!("a profile")
        };
        assert_eq!(name.chars().count(), MAX_NAME_CHARS);
        assert!(!name.contains('\n'));
    }

    #[test]
    fn garden_messages_come_back_as_they_were_said() {
        let raw = write_message("text", "", "", None, None, "merhaba".as_bytes(), None);
        let m = read_message("0xaa", 3, &raw);
        assert_eq!(m.as_ref().map(|m| m.text.as_str()), Some("merhaba"));
        assert_eq!(m.as_ref().map(|m| m.seq), Some(3));
        let voice = write_message("voice", "", "audio/webm", None, None, &[0, 10, 255], None);
        let m = read_message("0xaa", 0, &voice);
        assert_eq!(
            m.map(|m| (m.kind, m.body)),
            Some(("voice".into(), vec![0, 10, 255]))
        );
        assert!(read_message("0xaa", 0, b"no head").is_none());
        assert!(read_message("0xaa", 0, b"{\"k\":\"poll\",\"at\":1}\nx").is_none());
        // A message that ends in the middle of a character is no text.
        assert!(read_message("0xaa", 0, b"{\"k\":\"text\",\"at\":1}\n\xff").is_none());
    }

    /// No server has the time for everybody. What a phone with a clock that is
    /// ahead says stands where it came, and not under all that is said later.
    #[test]
    fn garden_a_clock_that_is_ahead_moves_no_message() {
        let at = |at: u64| {
            let raw = format!("{{\"k\":\"text\",\"at\":{at}}}\nhello");
            read_message("0xaa", 0, raw.as_bytes()).map(|m| m.at)
        };
        let before = now_ms();
        let ahead = at(before + 7_200_000).expect("a message");
        assert!((before..=now_ms()).contains(&ahead), "{ahead}");
        assert_eq!(at(5), Some(5));
    }

    /// An upload stands in the open until a garden seals it. The last garden
    /// that takes it leaves nothing where it came.
    #[test]
    fn garden_an_upload_is_left_nowhere_once_it_is_taken() {
        let dir = tempfile::tempdir().expect("a directory");
        let at = |name: &str| dir.path().join(name);
        std::fs::write(at("came"), b"a picture").expect("written");
        take(&at("came"), &at("first"), true).expect("the first garden has it");
        assert!(at("came").exists(), "another garden takes it as well");
        take(&at("came"), &at("last"), false).expect("the last garden has it");
        assert!(!at("came").exists(), "it was left where it came");
        for own in ["first", "last"] {
            assert_eq!(std::fs::read(at(own)).expect("read"), b"a picture");
        }
        // Asked again, it is where it is; what is nowhere is said to be.
        take(&at("came"), &at("last"), false).expect("it has it already");
        assert!(take(&at("came"), &at("late"), false).is_err());
        assert!(take(&at("came"), &at("late"), true).is_err());
    }

    /// A garden of more than eight is told in several sessions, and hears it
    /// once: the message has a number there, whatever its place in each chain.
    #[test]
    fn garden_what_is_said_to_all_is_one_message_in_every_session() {
        let said = |seq: u64, group: Option<u64>| {
            let raw = write_message("text", "", "", None, group, "selam".as_bytes(), None);
            read_message(&format!("0x{}", "aa".repeat(32)), seq, &raw)
        };
        let id = |seq, group| said(seq, group).map(|m| m.id()).unwrap_or_default();
        assert_eq!(id(3, Some(7)), id(9, Some(7)));
        assert_eq!(id(3, Some(7)), format!("{}-7", "aa".repeat(32)));
        // What was said to its parties alone is named by its place.
        assert_ne!(id(3, None), id(9, None));
        for one in [id(3, Some(7)), id(3, None)] {
            assert!(is_message_id(&one), "{one}");
        }
    }

    #[test]
    fn garden_a_chat_is_the_gardens_by_what_is_said_in_it() {
        let said = |sender: &str, seq: u64, group: Option<u64>| {
            let raw = write_message("text", "", "", None, group, b"selam", None);
            read_message(sender, seq, &raw)
        };
        let mut chat = Chat::default();
        chat.messages.extend(said("0xaa", 0, None));
        assert!(!chat.is_talk(), "two who talk are no garden");
        chat.messages.extend(said("0xbb", 0, Some(1)));
        chat.messages.extend(said("0xaa", 1, Some(1)));
        assert!(chat.is_talk());
        assert_eq!(
            chat.own().count(),
            1,
            "and it shows nothing of the garden's"
        );
        // Of what this phone sent, the last ones are those that still wait.
        assert!(chat.waits("0xaa").is_empty());
        chat.waits_from = Some(1);
        assert_eq!(
            chat.waits("0xaa"),
            BTreeSet::from([("0xaa".to_string(), 1)])
        );
        chat.waits_from = Some(0);
        assert_eq!(chat.waits("0xaa").len(), 2);
        assert_eq!(chat.waits("0xbb").len(), 1);
    }

    /// Two who wrote to each other first at the same moment have two sessions,
    /// and one chat: the same one on both phones.
    #[test]
    fn garden_two_sessions_between_the_same_two_are_one_chat() {
        let said = |sender: &str, seq: u64, group: Option<u64>| {
            let raw = write_message("text", "", "", None, group, b"selam", None);
            read_message(sender, seq, &raw)
        };
        let chat = |parties: &[&str], said: Option<Message>| Chat {
            parties: parties.iter().map(ToString::to_string).collect(),
            messages: said.into_iter().collect(),
            ..Chat::default()
        };
        let mut st = State::default();
        let a = "0x22".to_string() + &"0".repeat(62);
        let b = "0x33".to_string() + &"0".repeat(62);
        for (id, chat) in [
            (a.as_str(), chat(&["0xaa", "0xbb"], said("0xaa", 0, None))),
            (b.as_str(), chat(&["0xbb", "0xaa"], said("0xbb", 0, None))),
            // Nothing was said in it yet: it is perhaps for the garden.
            ("0x11", chat(&["0xaa", "0xbb"], None)),
            ("0x10", chat(&["0xaa", "0xbb"], said("0xbb", 0, Some(5)))),
            (
                "0x12",
                chat(&["0xaa", "0xbb", "0xcc"], said("0xcc", 0, None)),
            ),
        ] {
            st.chats.insert(id.to_string(), chat);
        }
        let one = vec![a.clone(), b.clone(), "0x11".to_string()];
        for name in &one {
            assert_eq!(names(&st, name), one);
        }
        for alone in ["0x10", "0x12", "0x99"] {
            assert_eq!(names(&st, alone), [alone]);
        }
        let all = firsts(&st);
        assert_eq!(all.len(), 2, "one of the two, and one of the three");
        // What was said to everybody is no part of it.
        assert!(all.iter().flatten().all(|(id, _)| *id != "0x10"));
    }

    /// What comes after some of it was taken back, or after the chat was
    /// emptied, is new all the same.
    #[test]
    fn garden_what_comes_after_something_was_taken_back_is_unread() {
        let raw = write_message("text", "", "", None, None, b"selam", None);
        let said = |seq: u64| read_message("0xbb", seq, &raw).expect("a message");
        let (one, two, three) = (said(0), said(1), said(4));
        let all = [("0x1", &one), ("0x1", &two)];
        let noted = |some: &[(&str, &ChatMarks)]| {
            let all = some.iter().map(|(id, m)| (id.to_string(), (*m).clone()));
            all.collect::<BTreeMap<String, ChatMarks>>()
        };
        let mut marks = ChatMarks::default();
        assert_eq!(unread(&all, &["0x1"], &noted(&[])), 2);
        assert_eq!(unread(&all, &["0x1"], &noted(&[("0x1", &marks)])), 2);
        assert!(!marks.covers(&seen_of(&all)));
        marks.look(&seen_of(&all));
        assert!(marks.covers(&seen_of(&all)));
        // Looking at less later leaves what was seen.
        marks.look(&seen_of(&[]));
        let seen = noted(&[("0x1", &marks), ("0x2", &ChatMarks::default())]);
        assert_eq!(unread(&all, &["0x1"], &seen), 0);
        let less = [("0x1", &two), ("0x1", &three)];
        assert_eq!(unread(&less, &["0x1"], &seen), 1);
        assert_eq!(unread(&[("0x1", &three)], &["0x1"], &seen), 1);
        // It was seen under whichever name, and in no other session.
        assert_eq!(unread(&all, &["0x2", "0x1"], &seen), 0);
        assert_eq!(unread(&[("0x2", &one)], &["0x2", "0x1"], &seen), 1);
        // A version before noted a number, for each session its own.
        let before = |read| ChatMarks {
            read,
            ..ChatMarks::default()
        };
        assert_eq!(unread(&all, &["0x1"], &noted(&[("0x1", &before(1))])), 1);
        let both = [("0x1", &one), ("0x2", &two)];
        let read = noted(&[("0x1", &before(1)), ("0x2", &before(1))]);
        assert_eq!(unread(&both, &["0x1", "0x2"], &read), 0);
        let read = noted(&[("0x1", &before(2))]);
        assert_eq!(unread(&both, &["0x1", "0x2"], &read), 1);
        // What is said to all is read under the garden's name.
        assert_eq!(unread(&all, &["0x9"], &noted(&[("0x9", &before(1))])), 1);
    }

    #[test]
    fn garden_a_message_has_one_name_in_a_chat_of_two_sessions() {
        let sender = "aa".repeat(32);
        let (first, other) = (format!("0x{}", "2b".repeat(32)), "ff".repeat(32));
        let id = format!("{sender}-3");
        // In the first session it is called as it always was.
        assert_eq!(from_session(&id, &first, &first), id);
        // The one of the same place in the other session is another one, and
        // is found again by the name it has.
        let there = from_session(&id, &other, &first);
        assert_ne!(there, id);
        assert!(is_message_id(&there), "{there}");
        assert_eq!(from_session(&there, &other, &other), id);
        assert_eq!(from_session(&there, &other, &first), there);
        // An answer in the other session to a message of the first says so,
        // and both phones find what it means.
        let answers = from_session(&id, &first, &other);
        assert_eq!(from_session(&answers, &other, &first), id);
        // A number in the garden is nobody's place.
        let all = format!("{sender}-{}", u64::MAX >> 11);
        assert_eq!(from_session(&all, &other, &other), all);
        assert_eq!(from_session("nothing", &other, &first), "nothing");
    }

    /// Whoever cannot open a message knows that it is there, and everything
    /// said after it is there as well.
    #[test]
    fn garden_what_does_not_open_stands_there_and_holds_up_nothing() {
        let said = |first: u64, last: u64, raw: &[u8], unopened: &[u64]| {
            json!({ "message": { "first_seq": first, "last_seq": last,
                "content_hex": hex::encode(raw) }, "withdrawn": [], "unopened": unopened })
        };
        let text = |group| write_message("text", "", "", None, group, b"selam", None);
        let play = |raw: &[u8]| (raw != b"a film of tomorrow").then(|| raw.to_vec());
        let mut chain = Chain::new("0xaa", 0);
        let mut takes = |answer: Value| {
            let one = match chain.takes(&answer, &play) {
                Took::One(one) => Some(one.text),
                _ => None,
            };
            let shut = chain.shut.iter().map(|one| (one.seq, one.last, one.group));
            (one, shut.collect::<Vec<_>>(), chain.next)
        };
        let hello = Some("selam".to_string());
        assert_eq!(
            takes(said(0, 0, &text(None), &[])),
            (hello.clone(), vec![], 1)
        );
        // Two of its links are lost, and what is left of it says nothing.
        let one = (None, vec![(1, 4, None)], 5);
        assert_eq!(takes(said(3, 4, b"the rest", &[1, 2])), one);
        // A later app says something of a kind this one does not know, to all.
        let poll = br#"{"k":"poll","at":7,"g":9}
what"#;
        let two = vec![(1, 4, None), (5, 5, Some(9))];
        assert_eq!(takes(said(5, 5, poll, &[])), (None, two.clone(), 6));
        // One more is a film of a machine that came after this app.
        let mut three = two;
        three.last_mut().expect("it").1 = 6;
        let film = said(6, 6, b"a film of tomorrow", &[]);
        assert_eq!(takes(film), (None, three.clone(), 7));
        assert_eq!(takes(said(8, 8, &text(None), &[7])).0, hello);
        // Nothing is left, and one link at the end does not open either.
        three.last_mut().expect("it").1 = 7;
        let end = json!({ "message": null, "withdrawn": [], "unopened": [9] });
        three.push((9, 9, None));
        assert_eq!(takes(end), (None, three, 10));
    }

    /// Whether it was said to everybody cannot be read: it stands where the
    /// rest of its session is.
    #[test]
    fn garden_what_does_not_open_stands_in_the_talk_it_was_said_in() {
        let shut = Message::later("0xaa", (3, 3), None);
        let said = |group| {
            let raw = write_message("text", "", "", None, group, b"selam", None);
            read_message("0xbb", 0, &raw)
        };
        let chat = |many: usize, said: Option<Message>| Chat {
            parties: (0..many).map(|n| format!("0x{n}")).collect(),
            messages: said.into_iter().chain([shut.clone()]).collect(),
            ..Chat::default()
        };
        assert!(!chat(2, None).is_all_talk() && !chat(2, said(None)).is_all_talk());
        assert!(chat(2, said(Some(5))).is_all_talk() && chat(3, None).is_all_talk());
        assert!(!chat(3, said(None)).is_all_talk());
        // Its number there is nobody else's, and one every reader of JSON has.
        let of = |session: &str, seq| placed(&format!("0x{}", session.repeat(32)), seq);
        let all = [of("ab", 3), of("ab", 4), of("cd", 3)];
        assert_eq!(BTreeSet::from(all).len(), 3);
        for number in all {
            assert!(is_placed(number) && number < 1 << 53);
            assert!(!is_placed(u64::MAX >> 12));
        }
    }

    /// What was said to everybody is on the disk before anybody has it, with
    /// whom it is still to go to.
    #[test]
    fn garden_what_is_owed_is_still_owed_at_the_next_start() {
        let dir = tempfile::tempdir().expect("a directory");
        let raw = write_message("text", "", "", None, Some(18), b"selam", None);
        let list = OwedTo {
            to: Some(BTreeSet::from(["0xbb".to_string()])),
            without: BTreeSet::from(["0xcc".to_string()]),
            places: BTreeSet::from([("0x5".to_string(), 4)]),
        };
        let mut all = serde_json::to_vec(&list).expect("written");
        all.push(b'\n');
        all.extend_from_slice(&raw);
        let at = |name: &str| dir.path().join(name);
        std::fs::write(at("0000000000000012"), &all).expect("written");
        // Neither one that was never written whole, nor one of another number.
        std::fs::write(at("0000000000000012.new"), &all).expect("written");
        std::fs::write(at("0000000000000013"), &all).expect("written");
        std::fs::write(at("0000000000000014"), b"half").expect("written");
        let owed = read_owed(dir.path(), "0xaa");
        assert_eq!(owed.keys().copied().collect::<Vec<_>>(), [18]);
        let one = owed.get(&18).expect("it is owed");
        assert_eq!(one.message.text, "selam");
        assert_eq!((&one.list.to, &one.list.without), (&list.to, &list.without));
        assert_eq!(one.list.places, list.places);
        assert_eq!(owed_in(&at("0000000000000012")).expect("it").1, raw);
        // It is found under the garden's name, before and after a session has it.
        let mut st = State {
            owed,
            ..State::default()
        };
        let id = one_id(&st);
        assert!(st.message("0x7", "0x7", &id).is_some() && !st.has_said("0xaa", 18));
        let said = read_message("0xaa", 4, &raw).expect("a message");
        st.owed.clear();
        st.chats
            .entry("0x5".into())
            .or_default()
            .messages
            .push(said);
        assert!(st.has_said("0xaa", 18) && !st.has_said("0xbb", 18));
        assert_eq!(st.message("0x7", "0x7", &id).map(|m| m.seq), Some(4));
    }

    fn one_id(st: &State) -> String {
        let mut owed = st.owed.values();
        owed.next().map(|one| one.message.id()).unwrap_or_default()
    }

    #[test]
    fn garden_a_chat_that_was_not_read_whole_is_read_again() {
        let mut chat = Chat::default();
        assert!(!chat.reads_again());
        let ago = |ms| Instant::now().checked_sub(Duration::from_millis(ms));
        chat.behind = ago(0).map(|at| (1, at));
        assert!(!chat.reads_again(), "not at once");
        chat.behind = ago(1_100).map(|at| (1, at));
        assert!(chat.reads_again());
        chat.behind = ago(1_100).map(|at| (5, at));
        assert!(!chat.reads_again(), "and less often every time");
    }

    #[test]
    fn garden_a_message_in_several_links_waits_alone() {
        let said = |seq: u64, last: u64| {
            let raw = write_message("text", "", "", None, None, b"selam", None);
            read_message("0xaa", seq, &raw).map(|m| Message { last, ..m })
        };
        let mut chat = Chat::default();
        chat.messages.extend(said(0, 0));
        chat.messages.extend(said(1, 4));
        // Three of its five links are there, and the one before it is.
        chat.waits_from = Some(3);
        assert_eq!(
            chat.waits("0xaa"),
            BTreeSet::from([("0xaa".to_string(), 1)])
        );
        chat.waits_from = Some(5);
        assert!(chat.waits("0xaa").is_empty());
    }

    #[test]
    fn garden_call_frames_survive_being_joined() {
        let frame = |kind: u8, body: &[u8]| {
            let mut out = vec![kind];
            out.extend_from_slice(&u32::try_from(body.len()).unwrap_or(0).to_be_bytes());
            out.extend_from_slice(body);
            out
        };
        let mut joined = frame(0, br#"{"k":"ring"}"#);
        joined.extend(frame(1, &[1, 2, 3]));
        joined.extend(frame(1, &[4]));
        let frames = read_frames("0xaa", &joined);
        assert_eq!(frames.len(), 3);
        assert_eq!(frames[0].control, json!({ "k": "ring" }));
        assert_eq!(frames[1].media, vec![1, 2, 3]);
        assert_eq!(frames[2].media, vec![4]);
        // A cut frame ends the reading and takes nothing with it.
        joined.extend([1, 0, 0, 0, 9, 1]);
        assert_eq!(read_frames("0xaa", &joined).len(), 3);
    }

    #[test]
    fn garden_join_says_why_it_was_refused() {
        assert_eq!(
            join_refusal(
                "refused",
                "Invalid params: garden_invite_expired: the invite"
            ),
            "expired"
        );
        assert_eq!(join_refusal("slow", "no block took it yet"), "slow");
    }
}
