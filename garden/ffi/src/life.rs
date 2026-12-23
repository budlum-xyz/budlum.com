//! The open garden as this phone lives in it: what its members share, who is
//! here, what is being said. The chain and the node are the record; this is
//! the reading of them, kept in memory and made again at every start.
//!
//! Three threads work for one open garden. One looks at the chain and the
//! chats and tells the page what changed. One plants: it takes what the user
//! shares, seals it, registers it, mints the record over it and hands every
//! member's phone its share, and goes on until all of them have it. One keeps:
//! it reads what others shared while they are here, so it opens later when
//! they are not. The page never waits for any of them.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::core::transaction::TransactionType;
use budlum_core::garden::invite::GardenInvite;
use budlum_core::socialfi::{NftMeta, NftMintData, VaultTx};
use budlum_core::validators::ValidatorTx;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::broadcast;

use crate::methods::{refuse, Refusal};
use crate::rpc::Rpc;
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
/// nobody does.
const LOOK_OPEN: Duration = Duration::from_millis(900);
const LOOK_IDLE: Duration = Duration::from_secs(6);
/// How long a phone that asks to be let in hears nothing before it says so.
const ASKED_LONG: Duration = Duration::from_secs(90);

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
}

/// What an object a member minted says, once it is opened.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Doc {
    /// Something shared with the garden.
    Post {
        /// When, by its author's clock, in milliseconds.
        at: u64,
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
}

impl Doc {
    /// Read a document from opened content. Content of another shape is not
    /// one: whoever wrote it, nothing of it is shown.
    #[must_use]
    pub fn read(content: &[u8]) -> Option<Self> {
        let mut doc: Self = serde_json::from_slice(content).ok()?;
        match &mut doc {
            Self::Post { text, media, .. } => {
                if text.len() > MAX_TEXT_BYTES || media.len() > MAX_MEDIA {
                    return None;
                }
                media.retain(|m| crate::soil::parse32(&m.object).is_some());
                if text.trim().is_empty() && media.is_empty() {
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
        }
        Some(doc)
    }

    const fn at(&self) -> u64 {
        match self {
            Self::Post { at, .. }
            | Self::Profile { at, .. }
            | Self::List { at, .. }
            | Self::Kept { at, .. } => *at,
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
    /// When, by its sender's clock, in milliseconds.
    pub at: u64,
    /// `text`, `voice`, `image` or `file`.
    pub kind: String,
    /// Its text, or its file name.
    pub text: String,
    /// Its media type, when it carries bytes.
    pub media_type: String,
    /// The bytes it carries.
    pub body: Vec<u8>,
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
}

/// The wire form of a message.
#[must_use]
pub fn write_message(kind: &str, name: &str, media_type: &str, body: &[u8]) -> Vec<u8> {
    let head = MessageHead {
        k: kind.to_string(),
        at: now_ms(),
        n: name.to_string(),
        t: media_type.to_string(),
    };
    let mut out = serde_json::to_vec(&head).unwrap_or_default();
    out.push(b'\n');
    out.extend_from_slice(body);
    out
}

/// Read the wire form back; anything else is no message.
#[must_use]
pub fn read_message(sender: &str, seq: u64, raw: &[u8]) -> Option<Message> {
    let end = raw.iter().position(|b| *b == b'\n')?;
    let head: MessageHead = serde_json::from_slice(raw.get(..end)?).ok()?;
    let body = raw.get(end + 1..)?.to_vec();
    let known = matches!(head.k.as_str(), "text" | "voice" | "image" | "file");
    if !known {
        return None;
    }
    let text = if head.k == "text" {
        String::from_utf8(body.clone()).ok()?
    } else {
        short(&head.n, 120)
    };
    Some(Message {
        sender: sender.to_string(),
        seq,
        at: head.at,
        body: if head.k == "text" { Vec::new() } else { body },
        kind: head.k,
        text,
        media_type: head.t,
    })
}

/// One chat or call as this phone knows it.
#[derive(Debug, Clone, Default)]
struct Chat {
    parties: Vec<String>,
    call: bool,
    opener: String,
    /// Links in all its parties' chains: it moves when anything is said.
    links: u64,
    /// This phone's links the others have not taken yet.
    waiting: u64,
    messages: Vec<Message>,
}

/// Something for the user while no page is open to show it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notice {
    /// The chat it belongs to.
    pub session: String,
    /// Who it is from: a name, or the start of an address.
    pub from: String,
    /// `text`, `voice`, `image`, `file` or `call`.
    pub kind: String,
    /// The text of a text message, its first words.
    pub text: String,
}

/// Where notices go.
pub type Bell = Arc<dyn Fn(Notice) + Send + Sync>;

#[derive(Default)]
struct State {
    height: Option<u64>,
    /// When the height last moved.
    moved: Option<Instant>,
    /// Since when this phone asks to be let in.
    asking: Option<Instant>,
    /// The members whose phones this one is connected to now.
    here: BTreeSet<String>,
    members: Vec<String>,
    shared: BTreeMap<u64, Shared>,
    /// Every record up to here was seen or asked for once.
    walked: u64,
    pending: BTreeMap<String, Pending>,
    chats: BTreeMap<String, Chat>,
    lists: BTreeMap<u64, Vec<u64>>,
    /// Why the invite did not admit this phone, when it did not.
    join_refused: Option<String>,
}

/// The open garden.
pub struct Life {
    /// Its objects.
    pub soil: Soil,
    rpc: Rpc,
    operator: Rpc,
    me: String,
    dir: PathBuf,
    state: Mutex<State>,
    events: broadcast::Sender<String>,
    bell: Bell,
    stop: AtomicBool,
    work: Condvar,
    asked: Mutex<bool>,
}

impl Life {
    /// Begin living in the garden whose node answers at `rpc` and `operator`.
    /// `dir` is the garden's own directory; what changes goes to `events`, and
    /// what the user should know while no page listens there to `bell`.
    pub fn begin(
        soil: Soil,
        rpc: Rpc,
        operator: Rpc,
        dir: PathBuf,
        events: broadcast::Sender<String>,
        bell: Bell,
    ) -> Arc<Self> {
        let me = format!("0x{}", soil.me().to_hex());
        for name in ["pending", "uploads"] {
            let _ = std::fs::create_dir_all(dir.join(name));
        }
        let life = Arc::new(Self {
            soil,
            rpc,
            operator,
            me,
            state: Mutex::new(State {
                pending: read_pending(&dir.join("pending")),
                ..State::default()
            }),
            dir,
            events,
            bell,
            stop: AtomicBool::new(false),
            work: Condvar::new(),
            asked: Mutex::new(false),
        });
        for (name, run) in [
            ("garden-look", Self::look_on as fn(&Self)),
            ("garden-plant", Self::plant_on),
            ("garden-keep", Self::keep_on),
        ] {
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
        self.work.notify_all();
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

    /// Say something to every page that listens.
    pub fn tell(&self, event: &Value) {
        let _ = self.events.send(event.to_string());
    }

    /// Wake the planting thread: there is something to do.
    fn wake(&self) {
        *self.asked.lock().unwrap_or_else(PoisonError::into_inner) = true;
        self.work.notify_all();
    }

    /// Wait for work or for `at_most`.
    fn rest(&self, at_most: Duration) {
        let asked = self.asked.lock().unwrap_or_else(PoisonError::into_inner);
        if let Ok((mut asked, _)) = self
            .work
            .wait_timeout_while(asked, at_most, |asked| !*asked && !self.ended())
        {
            *asked = false;
        }
    }

    fn pause(&self, long: Duration) {
        let end = Instant::now() + long;
        while !self.ended() && Instant::now() < end {
            std::thread::sleep(Duration::from_millis(100).min(long));
        }
    }

    // Looking.

    fn look_on(&self) {
        // What was said before this start is no news.
        let mut news = false;
        while !self.ended() {
            self.look();
            self.read_new();
            news = self.listen(news) || news;
            // Close by while someone looks or waits for something: a page is
            // open, the garden is only being entered, a share is growing.
            let close = self.events.receiver_count() > 0 || {
                let st = self.lock();
                !st.members.contains(&self.me) || !st.pending.is_empty()
            };
            self.pause(if close { LOOK_OPEN } else { LOOK_IDLE });
        }
    }

    /// The chain: its height, its members and the records minted since.
    fn look(&self) {
        let Some(height) = self
            .rpc
            .call_sync("bud_getStatus", json!([]))
            .ok()
            .and_then(|s| s.get("blockNumber").and_then(number))
        else {
            return;
        };
        let connected: BTreeSet<String> = self
            .operator
            .call_sync("bud_nodeInfo", json!([]))
            .ok()
            .and_then(|v| serde_json::from_value(v.get("peers")?.clone()).ok())
            .unwrap_or_default();
        {
            let mut st = self.lock();
            let moved = st.height != Some(height);
            let here = here(&st.members, &connected);
            if st.here != here || st.height.is_none() {
                st.here = here;
                st.height = Some(height);
                drop(st);
                self.tell(&json!({ "type": "status" }));
                self.tell(&json!({ "type": "members" }));
                // Someone came: what they are still owed goes now.
                self.wake();
            }
            if !moved {
                return;
            }
        }
        let members: Vec<String> = self
            .rpc
            .call_sync("bud_gardenMembers", json!([]))
            .ok()
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default();
        let window = self
            .rpc
            .call_sync("bud_socialGetFeed", json!([FEED_WINDOW]))
            .ok()
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default();
        let lists = self.read_lists();
        let mut st = self.lock();
        st.height = Some(height);
        st.moved = Some(Instant::now());
        let mut told = Vec::new();
        if st.members != members {
            st.here = here(&members, &connected);
            st.members = members;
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
        for nft in &window {
            insert(&mut st.shared, nft);
        }
        // A record that was in the window's range and is not there was burnt
        // by its author.
        let before = st.shared.len();
        let whole = (window.len() as u64) < FEED_WINDOW;
        st.shared
            .retain(|id, _| ids.contains(id) || (!whole && *id < oldest) || *id > newest.max(1));
        if st.shared.len() != before {
            told.push(json!({ "type": "posts" }));
        }
        let from = if whole { newest } else { st.walked };
        st.walked = st.walked.max(newest);
        drop(st);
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
        for event in told {
            self.tell(&event);
        }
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
            let read = self.soil.read(&object).and_then(|path| {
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
                        Unread::Gone | Unread::Closed => 600,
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
        let Some(listed) = self
            .operator
            .call_sync("bud_partyList", json!([]))
            .ok()
            .and_then(|v| v.get("sessions")?.as_array().cloned())
        else {
            return false;
        };
        let sessions: Vec<String> = listed
            .iter()
            .filter_map(|s| s.get("session")?.as_str().map(str::to_string))
            .collect();
        {
            let mut st = self.lock();
            let before = st.chats.len();
            st.chats.retain(|id, _| sessions.contains(id));
            if st.chats.len() != before {
                drop(st);
                self.tell(&json!({ "type": "chats" }));
            }
        }
        for session in sessions {
            if self.ended() {
                return true;
            }
            let Ok(status) = self.operator.call_sync("bud_partyStatus", json!([session])) else {
                continue;
            };
            let parties = status
                .get("parties")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let count = |field: &str| -> u64 {
                parties.iter().filter_map(|p| p.get(field)?.as_u64()).sum()
            };
            let (links, waiting) = (count("objects"), count("pending"));
            let known = self.lock().chats.get(&session).cloned();
            let new = known.is_none();
            if known
                .as_ref()
                .is_some_and(|c| c.links == links && c.waiting == waiting)
            {
                continue;
            }
            let mut chat = known.unwrap_or_default();
            let said = chat.links != links || new;
            chat.links = links;
            chat.waiting = waiting;
            chat.call = status.get("kind").and_then(Value::as_str) == Some("call");
            chat.opener = text_of(&status, "opener");
            chat.parties = parties.iter().map(|p| text_of(p, "address")).collect();
            if chat.call {
                if new && chat.opener != self.me {
                    self.ring(&session, &chat);
                }
            } else if said {
                let had = chat.messages.len();
                chat.messages = self.open_messages(&session);
                if news {
                    self.notice(&session, chat.messages.get(had..).unwrap_or_default());
                }
            }
            let call = chat.call;
            self.lock().chats.insert(session.clone(), chat);
            if !call {
                self.tell(&json!({ "type": "chat", "session": session }));
            }
        }
        true
    }

    /// Tell the user of the newest of `messages` that another member said,
    /// unless a page is open and shows it.
    fn notice(&self, session: &str, messages: &[Message]) {
        if self.events.receiver_count() > 0 {
            return;
        }
        if let Some(m) = messages.iter().rev().find(|m| m.sender != self.me) {
            let from = called(&self.lock(), &m.sender);
            (self.bell)(Notice {
                session: session.to_string(),
                from,
                kind: m.kind.clone(),
                text: m.text.chars().take(160).collect(),
            });
        }
    }

    fn open_messages(&self, session: &str) -> Vec<Message> {
        let mut messages: Vec<Message> = self
            .operator
            .call_sync("bud_partyExport", json!([session, false]))
            .ok()
            .and_then(|v| v.get("messages")?.as_array().cloned())
            .unwrap_or_default()
            .iter()
            .filter_map(|m| {
                let raw = hex::decode(m.get("content_hex")?.as_str()?).ok()?;
                read_message(
                    m.get("sender")?.as_str()?,
                    m.get("first_seq")?.as_u64()?,
                    &raw,
                )
            })
            .collect();
        messages.sort_by(|a, b| (a.at, &a.sender, a.seq).cmp(&(b.at, &b.sender, b.seq)));
        messages
    }

    /// Someone opened a call with this phone: its first frame says so and
    /// when. An old one is not rung.
    fn ring(&self, session: &str, chat: &Chat) {
        for _ in 0..10 {
            let frames = self.call_frames(session, 1).unwrap_or_default();
            for frame in frames {
                if frame.control.get("k").and_then(Value::as_str) == Some("ring") {
                    let at = frame.control.get("at").and_then(Value::as_u64).unwrap_or(0);
                    if now().saturating_sub(at / 1000) <= RING_SECS {
                        self.tell(&json!({
                            "type": "ring",
                            "session": session,
                            "from": chat.opener,
                            "with": chat.parties,
                            "video": frame.control.get("video"),
                        }));
                        if self.events.receiver_count() == 0 {
                            let from = called(&self.lock(), &chat.opener);
                            (self.bell)(Notice {
                                session: session.to_string(),
                                from,
                                kind: "call".into(),
                                text: String::new(),
                            });
                        }
                    }
                    return;
                }
            }
            self.pause(Duration::from_millis(200));
        }
    }

    // Planting.

    fn plant_on(&self) {
        let mut due: BTreeMap<String, (Instant, u32)> = BTreeMap::new();
        while !self.ended() {
            self.join();
            let next = self
                .lock()
                .pending
                .values()
                .find(|p| p.failed.is_none() && !p.minted)
                .cloned();
            if let Some(pending) = next {
                self.grow(pending);
                continue;
            }
            if let Some(note) = self.spent_note() {
                let _ = self.remove(note);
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
            self.rest(Duration::from_secs(3));
        }
    }

    /// The invite this phone came with, until the chain has taken it.
    fn join(&self) {
        let file = self.dir.join("pending-join.txt");
        let Ok(record) = std::fs::read_to_string(&file) else {
            return;
        };
        let member = {
            let st = self.lock();
            if st.height.is_none() {
                return;
            }
            st.members.contains(&self.me)
        };
        if member {
            let _ = std::fs::remove_file(&file);
            self.lock().join_refused = None;
            self.tell(&json!({ "type": "status" }));
            return;
        }
        let Ok(invite) = GardenInvite::from_record(record.trim()) else {
            let _ = std::fs::remove_file(&file);
            return;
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
            Doc::List { .. } | Doc::Kept { .. } => {}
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
        if self.wanted(&pending.id) {
            self.write_pending(pending);
        }
    }

    fn write_pending(&self, pending: &Pending) {
        let path = self.dir.join("pending").join(&pending.id);
        if let Ok(raw) = serde_json::to_vec(pending) {
            let tmp = path.with_extension("tmp");
            if std::fs::write(&tmp, raw).is_ok() {
                let _ = std::fs::rename(tmp, path);
            }
        }
        self.lock()
            .pending
            .insert(pending.id.clone(), pending.clone());
    }

    /// Where the page's upload `name` is kept.
    ///
    /// # Errors
    ///
    /// `bad_request` for a name this phone did not give.
    pub fn upload_path(&self, name: &str) -> Result<PathBuf, Refusal> {
        if name.is_empty() || !name.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(refuse("bad_request", "upload"));
        }
        Ok(self.dir.join("uploads").join(name))
    }

    // Keeping.

    /// Read what others shared while they are here.
    fn keep_on(&self) {
        let mut later: BTreeMap<String, Instant> = BTreeMap::new();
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
                    .find(|m| {
                        !later.contains_key(&m.object)
                            && !self.soil.content_path(&m.object).exists()
                    })
                    .map(|m| m.object.clone());
                missing
            };
            let Some(object) = next else {
                self.pause(Duration::from_secs(2));
                continue;
            };
            match self.soil.read(&object) {
                Ok(_) => self.tell(&json!({ "type": "object", "object": object })),
                Err(_) => {
                    later.insert(object, clock + Duration::from_secs(30));
                }
            }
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

    /// The members, each with what they are called.
    #[must_use]
    pub fn members(&self) -> Vec<Value> {
        let st = self.lock();
        st.members
            .iter()
            .map(|address| person_of(&st, address, &self.me))
            .collect()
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
                Some(Doc::Post { at, text, .. }) => pick
                    .query
                    .is_none_or(|q| {
                        text.to_lowercase().contains(q)
                            || name_of(&st, &s.owner).to_lowercase().contains(q)
                    })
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
        let posts: Vec<Value> = found
            .iter()
            .skip(from)
            .take(pick.limit)
            .filter_map(|(_, id)| self.post_json(&st, *id))
            .collect();
        // Shared, and not readable on this phone yet: said, not hidden.
        let unread = st
            .shared
            .values()
            .filter(|s| s.doc.is_none() && matches!(s.unread, None | Some(Unread::Away)))
            .count();
        json!({ "posts": posts, "more": more, "unread": unread })
    }

    fn post_json(&self, st: &State, id: u64) -> Option<Value> {
        let shared = st.shared.get(&id)?;
        let Some(Doc::Post { at, text, media }) = &shared.doc else {
            return None;
        };
        Some(json!({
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
                let text = match &p.doc {
                    Doc::Post { text, .. } => text.clone(),
                    _ => String::new(),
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
        if let Some(map) = one.as_object_mut() {
            map.insert(
                "member".into(),
                json!(st.members.iter().any(|m| m == address)),
            );
        }
        one
    }

    /// Take something to share. It is on disk when this returns.
    ///
    /// # Errors
    ///
    /// `storage` when it cannot be kept.
    pub fn share(&self, doc: Doc, seeds: Vec<Seed>) -> Result<String, Refusal> {
        self.begin_share(doc, seeds, None)
    }

    fn begin_share(
        &self,
        doc: Doc,
        seeds: Vec<Seed>,
        list: Option<u64>,
    ) -> Result<String, Refusal> {
        let id = crate::nodes::fresh_key()
            .map_err(|e| refuse("storage", e))?
            .chars()
            .take(16)
            .collect::<String>();
        self.write_pending(&Pending {
            id: id.clone(),
            doc,
            seeds,
            list,
            sealed: None,
            object: None,
            minted: false,
            failed: None,
            detail: None,
        });
        self.wake();
        self.tell(&json!({ "type": "posts" }));
        Ok(id)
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
            let mut objects = vec![shared.object.clone()];
            if let Some(doc) = &shared.doc {
                objects.extend(objects_of(doc).map(|m| m.object.clone()));
            }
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
        for object in objects {
            self.give_back(&object);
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

    /// A note of this user's that no list holds and no share is bringing.
    fn spent_note(&self) -> Option<u64> {
        let st = self.lock();
        if st.height.is_none() || st.lists.is_empty() || alone(&st) {
            return None;
        }
        st.shared
            .iter()
            .find(|(id, s)| {
                s.owner == self.me
                    && note_of(s).is_some()
                    && !st.lists.values().any(|l| l.contains(id))
                    && !st
                        .pending
                        .values()
                        .any(|p| p.object.as_ref() == Some(&s.object))
            })
            .map(|(id, _)| *id)
    }

    /// The chats, the one spoken in last first. `read` answers how many of
    /// the others' messages this user has read in a session.
    #[must_use]
    pub fn chats(&self, read: &dyn Fn(&str) -> u64) -> Vec<Value> {
        let st = self.lock();
        let mut all: Vec<(u64, Value)> = st
            .chats
            .iter()
            .filter(|(_, c)| !c.call)
            .map(|(id, c)| {
                let theirs = c.messages.iter().filter(|m| m.sender != self.me).count() as u64;
                let last = c.messages.last();
                (
                    last.map_or(0, |m| m.at),
                    json!({
                        "session": id,
                        "with": others(&st, &c.parties, &self.me),
                        "last": last.map(|m| json!({ "at": m.at, "kind": m.kind, "text": m.text, "mine": m.sender == self.me })),
                        "unread": theirs.saturating_sub(read(id)),
                        "waiting": c.waiting,
                    }),
                )
            })
            .collect();
        all.sort_by_key(|(at, _)| std::cmp::Reverse(*at));
        all.into_iter().map(|(_, v)| v).collect()
    }

    /// One chat, oldest first, and how many of the others' messages it holds.
    ///
    /// # Errors
    ///
    /// `no_chat` for a session this phone is no party of.
    pub fn chat(&self, session: &str) -> Result<(Value, u64), Refusal> {
        let st = self.lock();
        let chat = st
            .chats
            .get(session)
            .filter(|c| !c.call)
            .ok_or_else(|| refuse("no_chat", session))?;
        let theirs = chat.messages.iter().filter(|m| m.sender != self.me).count() as u64;
        let mine = chat.messages.iter().filter(|m| m.sender == self.me).count() as u64;
        let mut own = 0;
        let messages: Vec<Value> = chat
            .messages
            .iter()
            .map(|m| {
                let mine_now = m.sender == self.me;
                own += u64::from(mine_now);
                json!({
                    "id": format!("{}-{}", m.sender.trim_start_matches("0x"), m.seq),
                    "sender": m.sender,
                    "mine": mine_now,
                    "at": m.at,
                    "kind": m.kind,
                    "text": m.text,
                    "type": m.media_type,
                    "bytes": m.body.len(),
                    // The newest of this phone's messages wait while a party
                    // is away.
                    "waiting": mine_now && mine.saturating_sub(own) < chat.waiting,
                })
            })
            .collect();
        let with = others(&st, &chat.parties, &self.me);
        Ok((
            json!({ "session": session, "with": with, "messages": messages }),
            theirs,
        ))
    }

    /// The bytes a message carries, with their media type.
    #[must_use]
    pub fn message_body(&self, session: &str, id: &str) -> Option<(String, Vec<u8>)> {
        let (sender, seq) = id.split_once('-')?;
        let seq: u64 = seq.parse().ok()?;
        let st = self.lock();
        st.chats
            .get(session)?
            .messages
            .iter()
            .find(|m| m.seq == seq && m.sender.trim_start_matches("0x") == sender)
            .map(|m| (m.media_type.clone(), m.body.clone()))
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
        let known = {
            let st = self.lock();
            st.chats
                .iter()
                .find(|(_, c)| {
                    let mut parties = c.parties.clone();
                    parties.sort();
                    !c.call && parties == wanted
                })
                .map(|(id, _)| id.clone())
        };
        match known {
            Some(session) => Ok(session),
            None => self.open_session(with, "message"),
        }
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

    /// Say something in a chat.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn say(&self, session: &str, message: &[u8]) -> Result<(), Refusal> {
        self.operator
            .call_sync(
                "bud_partySend",
                json!([session, hex::encode(message), false]),
            )
            .map_err(|e| refuse("node", e))?;
        let messages = self.open_messages(session);
        if let Some(chat) = self.lock().chats.get_mut(session) {
            chat.messages = messages;
        }
        self.tell(&json!({ "type": "chat", "session": session }));
        Ok(())
    }

    /// Drop this phone's copy of a chat. The others keep theirs.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn drop_chat(&self, session: &str) -> Result<(), Refusal> {
        self.operator
            .call_sync("bud_partyDelete", json!([session]))
            .map_err(|e| refuse("node", e))?;
        self.lock().chats.remove(session);
        self.tell(&json!({ "type": "chats" }));
        Ok(())
    }

    // Calls. A call is a session of its own: each side puts about a second of
    // sound and picture in a frame and the other takes it from the session.

    /// Call `with`.
    ///
    /// # Errors
    ///
    /// The node's refusal.
    pub fn call(&self, with: &[String], video: bool) -> Result<String, Refusal> {
        let session = self.open_session(with, "call")?;
        self.push_frame(
            &session,
            0,
            json!({ "k": "ring", "video": video, "at": now_ms() })
                .to_string()
                .as_bytes(),
        )?;
        Ok(session)
    }

    /// Put one frame in a call: `kind` 0 is a control word, 1 is media.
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
        let answer = self
            .operator
            .call_sync("bud_partyCallNext", json!([session, max]))
            .map_err(|e| refuse("node", e))?;
        Ok(answer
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
            .collect())
    }

    /// End a call: say so and forget it.
    pub fn hang_up(&self, session: &str) {
        let _ = self.push_frame(session, 0, json!({ "k": "bye" }).to_string().as_bytes());
        // The word goes out with the push; this phone's copy goes after it.
        std::thread::sleep(Duration::from_millis(400));
        let _ = self.operator.call_sync("bud_partyDelete", json!([session]));
        self.lock().chats.remove(session);
    }

    // The node, for whoever wants to see it.

    /// The chain of this garden: its height, its last blocks and who signed
    /// each.
    #[must_use]
    pub fn node(&self) -> Value {
        let height = self.lock().height;
        let mut blocks = Vec::new();
        if let Some(height) = height {
            for block_number in (height.saturating_sub(9)..=height).rev() {
                let Ok(block) = self
                    .rpc
                    .call_sync("bud_getBlockByNumber", json!([block_number]))
                else {
                    continue;
                };
                let producer = text_of(&block, "producer");
                blocks.push(json!({
                    "number": block_number,
                    "hash": block.get("hash"),
                    "producer": (!producer.is_empty()).then(|| profile_of(&self.lock(), &with_prefix(&producer))),
                    "at": block.get("timestamp").and_then(number),
                    "transactions": block.get("transactions").and_then(Value::as_array).map_or(0, Vec::len),
                }));
            }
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
    /// Among these.
    pub only: Option<&'a [u64]>,
    /// Older than this one.
    pub after: Option<u64>,
    /// At most this many.
    pub limit: usize,
}

/// One frame of a call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    /// Who sent it.
    pub from: String,
    /// The control word, or null for media.
    pub control: Value,
    /// The media bytes.
    pub media: Vec<u8>,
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
            },
            _ => Frame {
                from: from.to_string(),
                control: Value::Null,
                media: body.to_vec(),
            },
        });
        raw = rest.get(len..).unwrap_or_default();
    }
    frames
}

fn insert(shared: &mut BTreeMap<u64, Shared>, nft: &Value) {
    let Some(id) = nft.get("id").and_then(Value::as_u64) else {
        return;
    };
    let object = text_of(nft, "object").trim_start_matches("0x").to_string();
    if object.len() != 64 {
        return;
    }
    shared.entry(id).or_insert_with(|| Shared {
        owner: with_prefix(&text_of(nft, "owner")),
        object,
        doc: None,
        unread: None,
        tries: 0,
        next: None,
    });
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

fn objects_of(doc: &Doc) -> impl Iterator<Item = &Media> {
    let (many, one): (&[Media], Option<&Media>) = match doc {
        Doc::Post { media, .. } => (media, None),
        Doc::Profile { avatar, .. } => (&[], avatar.as_ref()),
        Doc::List { .. } | Doc::Kept { .. } => (&[], None),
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
    }
    one
}

/// What a member is called: the name they gave, or the start of the address.
fn called(st: &State, address: &str) -> String {
    match profile_of(st, address).get("name").and_then(Value::as_str) {
        Some(name) => name.to_string(),
        None => address.chars().take(8).collect(),
    }
}

/// The newest profile `address` shared, or the address alone.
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
    match newest {
        Some((_, name, about, avatar)) => {
            json!({ "address": address, "name": name, "about": about, "avatar": avatar })
        }
        None => json!({ "address": address, "name": null, "about": "", "avatar": null }),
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
        let raw = write_message("text", "", "", "merhaba".as_bytes());
        let m = read_message("0xaa", 3, &raw);
        assert_eq!(m.as_ref().map(|m| m.text.as_str()), Some("merhaba"));
        assert_eq!(m.as_ref().map(|m| m.seq), Some(3));
        let voice = write_message("voice", "", "audio/webm", &[0, 10, 255]);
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
