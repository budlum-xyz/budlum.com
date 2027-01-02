//! The calls the page makes. Each is answered from a garden as this phone
//! lives in it ([`crate::life`]), from the testnet node or from the device
//! file; every chain rule is the node's. A call says which garden it is about,
//! and without a word it is the one that was opened last.
//!
//! Two kinds, by what they may wait for. A device call reads and changes this
//! phone's own choices and returns at once. A garden call may wait for a
//! block or for another phone, and runs on a thread of its own, so one page's
//! wait never holds up another call.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use budlum_core::core::address::Address;
use budlum_core::core::transaction::{Transaction, TransactionType};
use budlum_core::crypto::primitives::KeyPair;
use budlum_core::garden::invite::{GardenInvite, InviteContext, InviteRefusal};
use budlum_core::garden::GardenGenesis;
use serde_json::{json, Value};

use crate::device::{ChatMarks, Device, GardenEntry, Seen, MOST_KEPT};
use crate::life::{
    is_message_id, now, Doc, Kind, Life, Media, Pick, Seed, MAX_MEDIA, MAX_TEXT_BYTES,
};
use crate::link::Bundle;
use crate::rpc::Rpc;
use crate::soil::{number, parse32};

/// How long a new invite lasts.
pub const INVITE_SECS: u64 = 7 * 24 * 60 * 60;
/// How many joins a new invite admits.
pub const INVITE_USES: u32 = 8;
/// The invite a phone came with, until the chain has taken it.
pub const PENDING_JOIN: &str = "pending-join.txt";
/// Posts one answer carries.
const PAGE: usize = 30;

/// A refused call: a code the page translates, and a detail.
pub type Refusal = (String, String);

/// A refusal with `code` and what it is about.
#[must_use]
pub fn refuse(code: &str, detail: impl std::fmt::Display) -> Refusal {
    (code.to_string(), detail.to_string())
}

/// What a device call reads and changes.
pub struct Ctx<'a> {
    /// The app's private directory.
    pub data_dir: &'a Path,
    /// The device file.
    pub device: &'a mut Device,
    /// The phone's key.
    pub key: &'a KeyPair,
    /// The garden the call is about, if its node runs.
    pub life: Option<&'a Arc<Life>>,
    /// Every garden whose node runs.
    pub lives: &'a [Arc<Life>],
    /// What is known now of each garden whose node runs, by chain id.
    pub kept: &'a BTreeMap<String, Value>,
    /// Whether the testnet node runs.
    pub testnet_runs: bool,
    /// The testnet step code, as the duty last saw it.
    pub testnet_step: &'a str,
    /// When the faucet said to ask again.
    pub testnet_retry_at: Option<u64>,
    /// What is known of the testnet the phones carry, while it is that one.
    pub testnet_seen: Option<&'a crate::commons::View>,
    /// The app version.
    pub version: &'a str,
    /// The chain id of the testnet this phone serves.
    pub testnet_chain: u64,
}

/// What a call asks of the app beyond its answer.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Effect {
    /// Nothing more.
    #[default]
    None,
    /// Start or stop nodes to match the device file.
    Reconcile,
    /// Stop the open garden's node and start it again with the device file
    /// as it is now (its deny list).
    Restart,
    /// Note how far what the others said was seen in a chat, under each of its
    /// names.
    Read(Vec<String>, Seen),
}

fn text(params: &Value, name: &str) -> Option<String> {
    params.get(name).and_then(Value::as_str).map(str::to_string)
}

fn need(params: &Value, name: &str) -> Result<String, Refusal> {
    text(params, name).ok_or_else(|| refuse("bad_request", name))
}

/// The message this one answers, when it answers one.
fn answered(params: &Value) -> Result<Option<String>, Refusal> {
    let to = text(params, "to");
    if to.as_deref().is_some_and(|id| !is_message_id(id)) {
        return Err(refuse("bad_request", "to"));
    }
    Ok(to)
}

/// A member's address as the chain writes it, `0x` and 64 hex digits.
fn address(params: &Value, name: &str) -> Result<String, Refusal> {
    let raw = need(params, name)?;
    parse32(&raw)
        .map(|a| format!("0x{}", hex::encode(a)))
        .ok_or_else(|| refuse("bad_request", name))
}

impl Ctx<'_> {
    /// Where this phone stands in the testnet, and what it sees of it.
    fn testnet(&self) -> Value {
        json!({
            "state": self.testnet_step,
            "retry_at": self.testnet_retry_at,
            "serve": self.device.testnet,
            "chain_id": chain_name(self.testnet_chain),
            "height": self.testnet_seen.and_then(|v| v.height),
            "members": self.testnet_seen.map(|v| v.members),
            "here": self.testnet_seen.map(|v| v.here),
            "month": self.testnet_seen.map(|v| v.month.as_str()),
        })
    }

    fn save(&self) -> Result<(), Refusal> {
        self.device
            .save(self.data_dir)
            .map_err(|e| refuse("storage", e))
    }

    fn me(&self) -> String {
        format!("0x{}", hex::encode(self.key.public_key_bytes()))
    }

    fn gardens(&self) -> Vec<Value> {
        self.device
            .gardens
            .values()
            .map(|g| {
                let marks = self.device.chats.get(&g.chain_id);
                let mut one = json!({
                    "chain_id": g.chain_id,
                    "name": g.name,
                    "serve": g.serve,
                    "muted_until": marks.map_or(0, |m| m.muted_until),
                });
                let now = self.kept.get(&g.chain_id).and_then(Value::as_object);
                if let (Some(map), Some(now)) = (one.as_object_mut(), now) {
                    map.extend(now.clone());
                }
                one
            })
            .collect()
    }
}

/// Whether a call is about what people say to each other, and about nothing a
/// garden has.
#[must_use]
pub fn is_between_people(method: &str) -> bool {
    ["chat.", "call."].iter().any(|of| method.starts_with(of))
        || matches!(
            method,
            "chats" | "members" | "profile" | "land.who" | "data"
        )
}

/// Answer a device call; `None` when `method` is not one.
///
/// # Errors
///
/// A refusal the page shows: its code is a key the page translates.
#[allow(clippy::too_many_lines)]
pub fn device_call(
    ctx: &mut Ctx<'_>,
    method: &str,
    params: &Value,
) -> Option<Result<(Value, Effect), Refusal>> {
    let none = Effect::None;
    Some(match method {
        "status" => Ok((
            json!({
                "version": ctx.version,
                "address": ctx.me(),
                "testnet": ctx.testnet(),
                "gardens": ctx.gardens(),
                "current": ctx.device.current,
                "garden": ctx.life.map(|l| l.status()),
                "settings": settings(ctx.device),
            }),
            none,
        )),
        "gardens" => Ok((
            json!({ "gardens": ctx.gardens(), "current": ctx.device.current }),
            none,
        )),
        "garden.found" => found(ctx, params),
        "garden.join" => join(ctx, params),
        "garden.open" => (|| {
            let id = need(params, "chain_id")?;
            if !ctx.device.gardens.contains_key(&id) {
                return Err(refuse("no_garden", id));
            }
            ctx.device.current = Some(id.clone());
            ctx.save()?;
            Ok((json!({ "current": id }), Effect::Reconcile))
        })(),
        "garden.serve" => (|| {
            // Whether this phone validates the garden: its node runs also
            // while the page has another one open.
            let id = need(params, "chain_id")?;
            let serve = params
                .get("serve")
                .and_then(Value::as_bool)
                .ok_or_else(|| refuse("bad_request", "serve"))?;
            let room = ctx.device.has_room();
            let garden = ctx
                .device
                .gardens
                .get_mut(&id)
                .ok_or_else(|| refuse("no_garden", &id))?;
            if serve && !garden.serve && !room {
                return Err(refuse("too_many", MOST_KEPT));
            }
            garden.serve = serve;
            ctx.save()?;
            Ok((json!({ "chain_id": id, "serve": serve }), Effect::Reconcile))
        })(),
        "testnet" => Ok((ctx.testnet(), none)),
        "testnet.exit" => (|| {
            // The duty releases the shares and unbonds once the phone no
            // longer serves; the gardens keep running.
            let joined = ctx.device.testnet_joined
                || ctx.testnet_runs
                || matches!(
                    ctx.testnet_step,
                    "registering" | "validator" | "suspended" | "exiting"
                );
            ctx.device.testnet = false;
            ctx.device.testnet_joined = joined;
            ctx.device.testnet_exit_pending = joined;
            ctx.save()?;
            Ok((json!({ "serve": false }), Effect::None))
        })(),
        "testnet.set" => (|| {
            let serve = params
                .get("serve")
                .and_then(Value::as_bool)
                .ok_or_else(|| refuse("bad_request", "serve"))?;
            if serve && ctx.device.testnet_exit_pending {
                return Err(refuse("exiting", "wait for the testnet exit to finish"));
            }
            ctx.device.testnet = serve;
            ctx.save()?;
            Ok((json!({ "serve": ctx.device.testnet }), Effect::Reconcile))
        })(),
        "block" | "unblock" => (|| {
            let who = address(params, "address")?;
            let block = method == "block";
            let changed = if block {
                ctx.device.blocked.insert(who.clone())
            } else {
                ctx.device.blocked.remove(&who)
            };
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            // The node's own `[party] deny` list: only this phone refuses
            // the member's sessions. The garden node starts again with it.
            Ok((
                json!({ "address": who, "blocked": block }),
                if changed {
                    Effect::Restart
                } else {
                    Effect::None
                },
            ))
        })(),
        "nick" => (|| {
            // What this user calls somebody: on this phone and nowhere else.
            let who = address(params, "address")?;
            let nick: String = text(params, "name")
                .unwrap_or_default()
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(crate::life::MAX_NAME_CHARS)
                .collect();
            if nick.is_empty() {
                ctx.device.nicks.remove(&who);
            } else {
                ctx.device.nicks.insert(who.clone(), nick.clone());
            }
            ctx.save()?;
            for life in ctx.lives {
                life.set_nicks(&ctx.device.nicks);
            }
            Ok((json!({ "address": who, "nick": nick }), Effect::None))
        })(),
        "talk.prefs" => (|| {
            // How loud a whole garden is, on this phone and nowhere else.
            let id = match text(params, "garden") {
                Some(id) => id,
                None => ctx.device.current.clone().unwrap_or_default(),
            };
            if !ctx.device.gardens.contains_key(&id) {
                return Err(refuse("no_garden", id));
            }
            let marks = ctx.device.chats.entry(id).or_default();
            if let Some(until) = params.get("muted_until").and_then(Value::as_u64) {
                marks.muted_until = until;
            }
            let answer = json!({ "muted_until": marks.muted_until });
            ctx.save()?;
            if let Some(life) = ctx.life {
                life.tell(&json!({ "type": "chats" }));
            }
            Ok((answer, Effect::None))
        })(),
        "chat.prefs" => (|| {
            // Muted, unread and pinned are this phone's own choices.
            let session = need(params, "session")?;
            // A chat of several sessions is marked in all of them.
            let names = match ctx.life {
                Some(life) => life.names_of(&session),
                None => ctx.device.chat_names(&session),
            };
            let mut answer = Value::Null;
            for name in names.into_iter().rev() {
                let marks = ctx.device.chats.entry(name).or_default();
                if let Some(until) = params.get("muted_until").and_then(Value::as_u64) {
                    marks.muted_until = until;
                }
                if let Some(unread) = params.get("unread").and_then(Value::as_bool) {
                    marks.unread = unread;
                }
                if let Some(pinned) = params.get("pinned").and_then(Value::as_bool) {
                    marks.pinned = pinned;
                }
                answer = json!({ "session": session, "muted_until": marks.muted_until, "unread": marks.unread, "pinned": marks.pinned });
            }
            ctx.save()?;
            if let Some(life) = ctx.life {
                life.tell(&json!({ "type": "chats" }));
            }
            Ok((answer, Effect::None))
        })(),
        "data.quota" => (|| {
            let quota = params
                .get("bytes")
                .and_then(Value::as_u64)
                .ok_or_else(|| refuse("bad_request", "bytes"))?;
            ctx.device.quota_bytes = quota.clamp(64 << 20, 64 << 30);
            ctx.save()?;
            Ok((
                json!({ "quota_bytes": ctx.device.quota_bytes }),
                Effect::Reconcile,
            ))
        })(),
        "settings" => Ok((settings(ctx.device), none)),
        "settings.set" => (|| {
            if let Some(b) = params.get("start_on_boot").and_then(Value::as_bool) {
                ctx.device.start_on_boot = b;
            }
            if let Some(b) = params.get("wifi_only").and_then(Value::as_bool) {
                ctx.device.wifi_only = b;
            }
            // A word of the page's own: the app keeps it and does not read it.
            let word = |name: &str| {
                text(params, name).filter(|w| {
                    (1..=16).contains(&w.len())
                        && w.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
                })
            };
            if let Some(theme) = word("theme") {
                ctx.device.theme = Some(theme);
            }
            if let Some(language) = word("language") {
                ctx.device.language = Some(language);
            }
            ctx.save()?;
            Ok((settings(ctx.device), Effect::None))
        })(),
        _ => return None,
    })
}

fn settings(device: &Device) -> Value {
    json!({
        "start_on_boot": device.start_on_boot,
        "wifi_only": device.wifi_only,
        "testnet": device.testnet,
        "quota_bytes": device.quota_bytes,
        "theme": device.theme,
        "language": device.language,
    })
}

fn found(ctx: &mut Ctx<'_>, params: &Value) -> Result<(Value, Effect), Refusal> {
    let name = need(params, "name")?;
    let mut nonce = [0u8; 8];
    getrandom::fill(&mut nonce).map_err(|e| refuse("storage", e))?;
    let mut key = zeroize::Zeroizing::new([0u8; 32]);
    getrandom::fill(key.as_mut()).map_err(|e| refuse("storage", e))?;
    let genesis = GardenGenesis::new(
        ctx.key.public_key_bytes(),
        name.trim(),
        u64::from_le_bytes(nonce),
        now(),
    )
    .map_err(|e| refuse("bad_name", format!("{e:?}")))?;
    add_garden(ctx, &genesis, &key)?;
    Ok((
        json!({ "chain_id": chain_name(genesis.chain_id), "name": genesis.name }),
        Effect::Reconcile,
    ))
}

fn join(ctx: &mut Ctx<'_>, params: &Value) -> Result<(Value, Effect), Refusal> {
    let bundle = Bundle::read(&need(params, "invite")?)
        .ok_or_else(|| refuse("malformed", "the invite cannot be read"))?;
    let named =
        |r: InviteRefusal| refuse(r.code().trim_start_matches("garden_invite_"), r.reason());
    bundle
        .invite
        .check_genesis(&bundle.genesis)
        .map_err(named)?;
    bundle.genesis.check().map_err(|e| refuse("malformed", e))?;
    let chain_id = bundle.genesis.chain_id;
    // What the chain will refuse is refused before this phone keeps anything
    // of it. Whether the inviter is a member, and how often the invite was
    // used, only the chain knows.
    bundle
        .invite
        .verify(&InviteContext {
            chain_id,
            now_unix_secs: now(),
            inviter_is_member: true,
            uses: 0,
        })
        .map_err(named)?;
    let record = bundle.invite.to_record().map_err(named)?;
    let id = chain_name(chain_id);
    let known = ctx.device.gardens.contains_key(&id);
    if !known {
        add_garden(ctx, &bundle.genesis, &bundle.key)?;
    }
    let dir = crate::nodes::garden_dir(ctx.data_dir, chain_id);
    // Whoever still waits with an invite that ran out, or was used up, comes
    // in with this one.
    let joining = !known || dir.join(PENDING_JOIN).exists();
    // Whoever reads one of them meanwhile finds all of it.
    let write = |name: &str, body: &[u8]| {
        let whole = dir.join(format!("{name}.tmp"));
        std::fs::write(&whole, body)
            .and_then(|()| std::fs::rename(whole, dir.join(name)))
            .map_err(|e| refuse("storage", e))
    };
    // The addresses of the newest invite are the ones to try.
    write(
        "peers.json",
        &serde_json::to_vec(&bundle.invite.peers).map_err(|e| refuse("storage", e))?,
    )?;
    if joining {
        write(PENDING_JOIN, record.as_bytes())?;
    }
    ctx.device.current = Some(id.clone());
    ctx.save()?;
    Ok((
        json!({ "chain_id": id, "name": bundle.genesis.name, "joining": joining }),
        if known {
            Effect::Restart
        } else {
            Effect::Reconcile
        },
    ))
}

fn chain_name(chain_id: u64) -> String {
    format!("0x{chain_id:016x}")
}

fn add_garden(ctx: &mut Ctx<'_>, genesis: &GardenGenesis, key: &[u8; 32]) -> Result<(), Refusal> {
    let dir = crate::nodes::garden_dir(ctx.data_dir, genesis.chain_id);
    std::fs::create_dir_all(&dir).map_err(|e| refuse("storage", e))?;
    let write = |name: &str, body: &[u8]| {
        std::fs::write(dir.join(name), body).map_err(|e| refuse("storage", e))
    };
    write(
        "garden.json",
        &serde_json::to_vec(genesis).map_err(|e| refuse("storage", e))?,
    )?;
    write(
        "genesis.json",
        &serde_json::to_vec(&genesis.to_genesis_config()).map_err(|e| refuse("storage", e))?,
    )?;
    budlum_core::crypto::key_file::write_atomic_owner_only(
        &dir.join("garden.key"),
        hex::encode(key).as_bytes(),
    )
    .map_err(|e| refuse("storage", e))?;
    let id = chain_name(genesis.chain_id);
    let rel = dir
        .strip_prefix(ctx.data_dir)
        .map_err(|e| refuse("storage", e))?
        .display()
        .to_string();
    ctx.device.gardens.insert(
        id.clone(),
        GardenEntry {
            chain_id: id.clone(),
            name: genesis.name.clone(),
            dir: rel,
            serve: ctx.device.has_room(),
            seat: Some(ctx.device.free_seat()),
        },
    );
    ctx.device.current = Some(id);
    ctx.save()
}

/// The key the garden in `dir` seals its content under.
#[must_use]
pub fn garden_key(dir: &Path) -> Option<[u8; 32]> {
    parse32(std::fs::read_to_string(dir.join("garden.key")).ok()?.trim())
}

/// This phone's own choices, as a garden call reads them.
#[derive(Debug, Clone, Default)]
pub struct View {
    /// The garden the call is about, as its chain id is written.
    pub garden: String,
    /// The members it blocked.
    pub blocked: Vec<String>,
    /// Its marks on chats.
    pub chats: BTreeMap<String, ChatMarks>,
    /// The app's private directory.
    pub data_dir: PathBuf,
    /// That garden's own directory.
    pub garden_dir: PathBuf,
    /// The block of ports its node has.
    pub seat: u16,
    /// The space given to storage.
    pub quota_bytes: u64,
    /// The place a relay keeps for this phone now, for an invite to name.
    pub place: Option<String>,
}

impl View {
    /// Mark on a member's JSON whether this phone blocked them.
    fn mark(&self, mut member: Value) -> Value {
        if let Some(map) = member.as_object_mut() {
            let who = map
                .get("address")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            map.insert("blocked".into(), json!(self.blocked.contains(&who)));
        }
        member
    }
}

/// Answer a garden call. It may wait, so it runs on a thread that may block.
///
/// # Errors
///
/// A refusal the page shows: its code is a key the page translates.
#[allow(clippy::too_many_lines)]
pub fn garden_call(
    life: &Arc<Life>,
    key: &KeyPair,
    view: &View,
    method: &str,
    params: &Value,
) -> Result<(Value, Effect), Refusal> {
    let none = Effect::None;
    let session = || need(params, "session");
    let after = params.get("after").and_then(Value::as_u64);
    let pick = Pick {
        author: None,
        without: &view.blocked,
        query: None,
        kind: text(params, "kind").as_deref().and_then(Kind::named),
        only: None,
        after,
        limit: PAGE,
    };
    match method {
        "feed" => {
            let mut answer = life.posts(&pick);
            if let (Some(map), None) = (answer.as_object_mut(), after) {
                map.insert("pending".into(), json!(life.pending()));
            }
            Ok((answer, none))
        }
        "members" => Ok((
            json!({ "members": life.members().into_iter().map(|m| view.mark(m)).collect::<Vec<_>>() }),
            none,
        )),
        "profile" => {
            let who = match params.get("address") {
                Some(_) => address(params, "address")?,
                None => life.me().to_string(),
            };
            let mut answer = life.posts(&Pick {
                author: Some(&who),
                without: &[],
                ..pick
            });
            if let Some(map) = answer.as_object_mut() {
                map.insert("member".into(), view.mark(life.profile(&who)));
            }
            Ok((answer, none))
        }
        "profile.set" => {
            let seeds = seeds(params)?;
            // Every garden has its own copy of a face: the one it has stays.
            let stays = params.get("keep_avatar").is_some_and(|k| !k.is_null());
            let kept = stays.then(|| life.face()).flatten();
            let doc = Doc::Profile {
                at: crate::life::now_ms(),
                name: need(params, "name")?,
                about: text(params, "about").unwrap_or_default(),
                avatar: kept,
            };
            checked(&doc)?;
            Ok((
                json!({ "pending": life.share(doc, seeds, shared(params))? }),
                none,
            ))
        }
        "post" => {
            let body = text(params, "text").unwrap_or_default();
            let seeds = seeds(params)?;
            if body.trim().is_empty() && seeds.is_empty() {
                return Err(refuse("bad_request", "nothing to share"));
            }
            if body.len() > MAX_TEXT_BYTES {
                return Err(refuse("too_long", MAX_TEXT_BYTES));
            }
            let doc = Doc::Post {
                at: crate::life::now_ms(),
                title: text(params, "title").unwrap_or_default().trim().to_string(),
                text: body,
                media: Vec::new(),
            };
            Ok((
                json!({ "pending": life.share(doc, seeds, shared(params))? }),
                none,
            ))
        }
        "mark" => {
            let step = u8::try_from(need_id(params, "step")?).unwrap_or(u8::MAX);
            // Nought is no mark, unless it is said to be one.
            let given = step > 0 || params.get("given").and_then(Value::as_bool) == Some(true);
            life.mark(need_id(params, "post")?, given.then_some(step))?;
            Ok((json!({}), none))
        }
        "words" => Ok((
            {
                let post = need_id(params, "post")?;
                json!({ "words": life.words(post, &view.blocked), "post": life.post(post, &view.blocked) })
            },
            none,
        )),
        "word" => {
            life.word(
                need_id(params, "post")?,
                params.get("to").and_then(number),
                &need(params, "text")?,
            )?;
            Ok((json!({}), none))
        }
        "post.again" | "post.drop" => {
            life.settle(&need(params, "pending")?, method == "post.again");
            Ok((json!({}), none))
        }
        "post.remove" => {
            life.remove(need_id(params, "id")?)?;
            Ok((json!({}), none))
        }
        "post.holders" => {
            // Which phones keep it: the ones that said so, of all that should.
            let (have, of) = life.soil.holders(&need(params, "object")?);
            Ok((json!({ "have": have, "of": of }), none))
        }
        "search" => {
            let q = text(params, "q").unwrap_or_default().trim().to_lowercase();
            if q.is_empty() && pick.kind.is_none() {
                return Ok((
                    json!({ "q": q, "posts": [], "members": [], "messages": [], "more": false }),
                    none,
                ));
            }
            let mut answer = life.posts(&Pick {
                query: (!q.is_empty()).then_some(&q),
                ..pick
            });
            let members: Vec<Value> = life
                .members()
                .into_iter()
                .filter(|m| {
                    ["name", "nick"].iter().any(|field| {
                        m.get(*field)
                            .and_then(Value::as_str)
                            .is_some_and(|n| !q.is_empty() && n.to_lowercase().contains(&q))
                    })
                })
                .map(|m| view.mark(m))
                .collect();
            let messages = if q.is_empty() || pick.kind.is_some() {
                Vec::new()
            } else {
                life.heard(&q, &view.blocked, PAGE)
            };
            if let Some(map) = answer.as_object_mut() {
                map.insert("q".into(), json!(q));
                map.insert("members".into(), json!(members));
                map.insert("messages".into(), json!(messages));
            }
            Ok((answer, none))
        }
        "lists" => Ok((
            json!({ "lists": life.lists(), "growing": life.growing_lists() }),
            none,
        )),
        "list" => {
            let folder = need_id(params, "id")?;
            let only = life.list_posts(folder);
            Ok((
                life.posts(&Pick {
                    only: Some(&only),
                    ..pick
                }),
                none,
            ))
        }
        "list.create" => {
            let doc = Doc::List {
                at: crate::life::now_ms(),
                name: need(params, "name")?,
            };
            checked(&doc)?;
            Ok((
                json!({ "pending": life.share(doc, Vec::new(), false)? }),
                none,
            ))
        }
        "list.add" | "list.remove" => {
            let member = need_id(params, "post")?;
            let folder = need_id(params, "list")?;
            if method == "list.add" {
                life.gather(folder, member)?;
            } else {
                life.ungather(folder, member)?;
            }
            Ok((json!({ "list": folder, "post": member }), none))
        }
        "chats" => {
            let chats: Vec<Value> = life
                .chats(&view.chats)
                .into_iter()
                .filter(|c| {
                    // A blocked member's chat is not shown on this phone.
                    !c.get("with").and_then(Value::as_array).is_some_and(|with| {
                        with.iter().any(|p| {
                            p.get("address")
                                .and_then(Value::as_str)
                                .is_some_and(|a| view.blocked.iter().any(|b| b == a))
                        })
                    })
                })
                .map(|mut c| {
                    let names = c.as_object_mut().and_then(|map| map.remove("names"));
                    let marks: Vec<&ChatMarks> = names
                        .as_ref()
                        .and_then(Value::as_array)
                        .into_iter()
                        .flatten()
                        .filter_map(|name| view.chats.get(name.as_str()?))
                        .collect();
                    let muted = marks.iter().map(|m| m.muted_until).max().unwrap_or(0);
                    if let Some(map) = c.as_object_mut() {
                        map.insert("muted_until".into(), json!(muted));
                        map.insert("marked".into(), json!(marks.iter().any(|m| m.unread)));
                        map.insert("pinned".into(), json!(marks.iter().any(|m| m.pinned)));
                    }
                    c
                })
                .collect();
            Ok((json!({ "chats": chats }), none))
        }
        "chat.open" => {
            let with = parties(params, view)?;
            Ok((json!({ "session": life.open_chat(&with)? }), none))
        }
        "chat.messages" => {
            let session = session()?;
            let (answer, seen) = life.chat(&session)?;
            // It is marked under every name it may be asked for by.
            let names = life.names_of(&session);
            let known = |name: &String| view.chats.get(name).is_some_and(|m| m.covers(&seen));
            let effect = if names.iter().all(known) {
                none
            } else {
                Effect::Read(names, seen)
            };
            Ok((answer, effect))
        }
        "talk" => {
            // What everybody in the garden says to each other. It is marked
            // as read under the garden's own name.
            let (mut answer, seen) = life.talk(&view.blocked);
            let marks = view.chats.get(&view.garden).cloned().unwrap_or_default();
            if let Some(map) = answer.as_object_mut() {
                map.insert("muted_until".into(), json!(marks.muted_until));
            }
            let effect = if marks.covers(&seen) {
                none
            } else {
                Effect::Read(vec![view.garden.clone()], seen)
            };
            Ok((answer, effect))
        }
        "chat.send" => {
            let body = need(params, "text")?;
            if body.trim().is_empty() || body.len() > MAX_TEXT_BYTES {
                return Err(refuse("bad_request", "text"));
            }
            tell(
                life,
                view,
                params,
                &Said {
                    kind: "text",
                    name: "",
                    media: "",
                    body: body.as_bytes(),
                    kept: None,
                },
            )?;
            Ok((json!({}), none))
        }
        "chat.attach" => {
            // A voice message, a picture or a file is one more message of the
            // session: its bytes go to the parties and nowhere else.
            let kind = need(params, "kind")?;
            if !matches!(kind.as_str(), "voice" | "image" | "file") {
                return Err(refuse("bad_request", "kind"));
            }
            let file = life.take_upload(&need(params, "upload")?, false)?;
            let media = media_type(params)?;
            // To everybody, or in the chat it names.
            let session = if params.get("group").and_then(Value::as_bool) == Some(true) {
                None
            } else {
                Some(need(params, "session")?)
            };
            let kept = life.attach(session.as_deref(), &view.blocked, &file)?;
            let body = match &kept {
                Some(_) => Vec::new(),
                None => std::fs::read(&file).map_err(|e| refuse("storage", e))?,
            };
            tell(
                life,
                view,
                params,
                &Said {
                    kind: &kind,
                    name: &text(params, "name").unwrap_or_default(),
                    media: &media,
                    body: &body,
                    kept,
                },
            )?;
            let _ = std::fs::remove_file(file);
            Ok((json!({}), none))
        }
        "chat.unsay" => {
            life.unsay(&session()?, &need(params, "id")?)?;
            Ok((json!({}), none))
        }
        "chat.delete" => {
            let session = session()?;
            // What goes was seen, and what comes after it was not.
            let seen = life.chat(&session).map(|(_, seen)| seen);
            let names = life.names_of(&session);
            life.drop_chat(&session)?;
            let effect = seen.map_or(Effect::None, |seen| Effect::Read(names, seen));
            Ok((json!({ "session": session }), effect))
        }
        "call.start" => {
            let with = parties(params, view)?;
            let is = |field: &str| params.get(field).and_then(Value::as_bool) == Some(true);
            let session = life.call(&with, is("video"), is("group"))?;
            Ok((json!({ "session": session }), none))
        }
        "call.say" => {
            let word = need(params, "word")?;
            if !matches!(word.as_str(), "here" | "no" | "mute" | "unmute") {
                return Err(refuse("bad_request", "word"));
            }
            life.push_frame(&session()?, 0, json!({ "k": word }).to_string().as_bytes())?;
            Ok((json!({}), none))
        }
        "call.push" => {
            let media = need(params, "media").and_then(|m| {
                URL_SAFE_NO_PAD
                    .decode(m)
                    .map_err(|e| refuse("bad_request", e))
            })?;
            let scene = life.show(&session()?, &media)?;
            Ok((json!({ "scene": URL_SAFE_NO_PAD.encode(scene) }), none))
        }
        "call.next" => {
            let frames: Vec<Value> = life
                .call_frames(&session()?, 32)?
                .into_iter()
                .map(|f| {
                    if f.control.is_null() {
                        json!({
                            "from": f.from,
                            "media": URL_SAFE_NO_PAD.encode(f.media),
                            "scene": URL_SAFE_NO_PAD.encode(f.scene),
                        })
                    } else {
                        json!({ "from": f.from, "word": f.control.get("k") })
                    }
                })
                .collect();
            Ok((json!({ "frames": frames }), none))
        }
        "call.end" => {
            life.hang_up(&session()?);
            Ok((json!({}), none))
        }
        "land.who" => Ok((json!({ "people": life.in_the_game() }), none)),
        "garden.invite" => invite(key, view),
        "data" => Ok((
            json!({ "quota_bytes": view.quota_bytes, "used_bytes": dir_bytes(&view.data_dir) }),
            none,
        )),
        "node" => Ok((life.node(), none)),
        _ => Err(refuse("unknown_method", method)),
    }
}

/// What is said, before it is written for the wire.
struct Said<'a> {
    kind: &'a str,
    name: &'a str,
    media: &'a str,
    body: &'a [u8],
    kept: Option<(String, u64)>,
}

/// Say it in the chat the call names, or to the whole garden.
fn tell(life: &Life, view: &View, params: &Value, said: &Said<'_>) -> Result<(), Refusal> {
    let to = answered(params)?;
    let write = |to: Option<String>, group: Option<u64>| {
        crate::life::write_message(
            said.kind,
            said.name,
            said.media,
            to,
            group,
            said.body,
            said.kept.clone(),
        )
    };
    if params.get("group").and_then(Value::as_bool) == Some(true) {
        life.say_to_all(&view.blocked, &|number| write(to.clone(), Some(number)))
    } else {
        // The one it answers is told by its place in the session it stands in.
        let of = match text(params, "of") {
            Some(_) => Some(address(params, "of")?),
            None => None,
        };
        let to = to.as_deref().map(|to| (to, of.as_deref()));
        life.say(&need(params, "session")?, to, &|to| write(to, None))
    }
}

fn need_id(params: &Value, name: &str) -> Result<u64, Refusal> {
    params
        .get(name)
        .and_then(number)
        .ok_or_else(|| refuse("bad_request", name))
}

/// A document this phone would refuse to read is refused before it is shared.
fn checked(doc: &Doc) -> Result<(), Refusal> {
    serde_json::to_vec(doc)
        .ok()
        .and_then(|raw| Doc::read(&raw))
        .map(|_| ())
        .ok_or_else(|| refuse("bad_name", "a name"))
}

/// The members a chat or a call is opened with: none of them blocked here.
fn parties(params: &Value, view: &View) -> Result<Vec<String>, Refusal> {
    let with: Vec<String> = params
        .get("with")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .filter_map(parse32)
                .map(|a| format!("0x{}", hex::encode(a)))
                .collect()
        })
        .unwrap_or_default();
    if with.is_empty() {
        return Err(refuse("bad_request", "with"));
    }
    if with.iter().any(|a| view.blocked.contains(a)) {
        return Err(refuse("blocked", "a party is blocked on this phone"));
    }
    Ok(with)
}

/// Whether another garden takes the same files after this one.
fn shared(params: &Value) -> bool {
    params.get("shared").and_then(Value::as_bool) == Some(true)
}

/// The files a share carries: uploads the page made, each with a media type.
fn seeds(params: &Value) -> Result<Vec<Seed>, Refusal> {
    let Some(items) = params.get("media").and_then(Value::as_array) else {
        return Ok(Vec::new());
    };
    if items.len() > MAX_MEDIA {
        return Err(refuse("too_many_files", MAX_MEDIA));
    }
    items
        .iter()
        .map(|item| {
            let size = |name: &str| {
                item.get(name)
                    .and_then(Value::as_u64)
                    .and_then(|n| u32::try_from(n).ok())
                    .unwrap_or(0)
            };
            Ok(Seed {
                upload: need(item, "upload")?,
                media: Media {
                    object: String::new(),
                    media_type: media_type(item)?,
                    width: size("width"),
                    height: size("height"),
                    name: text(item, "name")
                        .unwrap_or_default()
                        .chars()
                        .take(120)
                        .collect(),
                    bytes: item.get("bytes").and_then(Value::as_u64).unwrap_or(0),
                    kept: false,
                },
                sealed: None,
            })
        })
        .collect()
}

fn media_token(value: &str) -> bool {
    !value.is_empty()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&byte))
}

fn valid_media_type(value: &str) -> bool {
    if value.len() > 127 {
        return false;
    }
    let Some((major, minor)) = value.split_once('/') else {
        return false;
    };
    !minor.contains('/') && media_token(major) && media_token(minor)
}

/// A media type is exactly two nonempty MIME tokens such as image/jpeg;
/// parameters and malformed slash pairs never enter a document.
fn media_type(params: &Value) -> Result<String, Refusal> {
    let media = text(params, "type").unwrap_or_else(|| "application/octet-stream".into());
    valid_media_type(&media)
        .then_some(media)
        .ok_or_else(|| refuse("bad_request", "type"))
}

/// Sign an invite: any member may, and nobody has to agree to whoever uses it.
fn invite(key: &KeyPair, view: &View) -> Result<(Value, Effect), Refusal> {
    let genesis: GardenGenesis = std::fs::read(view.garden_dir.join("garden.json"))
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .ok_or_else(|| refuse("no_garden", "genesis"))?;
    let garden_key = garden_key(&view.garden_dir).ok_or_else(|| refuse("storage", "key"))?;
    let mut nonce = [0u8; 16];
    getrandom::fill(&mut nonce).map_err(|e| refuse("storage", e))?;
    let signed = GardenInvite::sign(
        key,
        genesis.chain_id,
        genesis.digest(),
        now() + INVITE_SECS,
        INVITE_USES,
        nonce,
        crate::peers::invite_peers(
            &key.public_key_bytes(),
            crate::nodes::garden_ports(view.seat),
            view.place.clone(),
        ),
    );
    signed
        .check_shape()
        .map_err(|r| refuse(r.code(), r.reason()))?;
    let bundle = Bundle {
        invite: signed,
        genesis,
        key: garden_key,
    };
    Ok((
        json!({ "invite": bundle.write(), "expires_at": bundle.invite.expires_unix_secs, "uses": INVITE_USES }),
        Effect::None,
    ))
}

/// The testnet balance and the transfer: value moves on the testnet only, a
/// garden carries none.
///
/// # Errors
///
/// A refusal the page shows.
pub async fn wallet_call(
    testnet: Option<Rpc>,
    key: &KeyPair,
    chain_id: u64,
    method: &str,
    params: &Value,
) -> Result<Value, Refusal> {
    let me = Address::from(key.public_key_bytes());
    let Some(node) = testnet else {
        return if method == "wallet" {
            Ok(json!({ "address": format!("0x{}", me.to_hex()), "balance": null }))
        } else {
            Err(refuse("testnet_off", "the testnet node does not run"))
        };
    };
    if method == "wallet" {
        let balance = node
            .call("bud_getBalance", json!([me.to_hex()]))
            .await
            .ok()
            .as_ref()
            .and_then(number);
        return Ok(json!({ "address": format!("0x{}", me.to_hex()), "balance": balance }));
    }
    let to = parse32(&need(params, "to")?).ok_or_else(|| refuse("bad_request", "to"))?;
    let amount = params
        .get("amount")
        .and_then(Value::as_u64)
        .filter(|a| *a > 0)
        .ok_or_else(|| refuse("bad_request", "amount"))?;
    let nonce = node
        .call("bud_getNonce", json!([me.to_hex()]))
        .await
        .ok()
        .as_ref()
        .and_then(number)
        .ok_or_else(|| refuse("node", "nonce"))?;
    // The testnet the phones carry is a garden, and a garden takes no fee.
    let fee = if budlum_core::garden::is_garden_chain_id(chain_id) {
        0
    } else {
        budlum_core::core::account::MIN_TX_FEE
    };
    let mut tx = Transaction::new_with_chain_id(
        me,
        Address::from(to),
        amount,
        fee,
        nonce,
        Vec::new(),
        chain_id,
        TransactionType::Transfer,
    );
    tx.sign(key);
    let sent = node
        .call("bud_sendRawTransaction", json!([tx]))
        .await
        .map_err(|e| refuse("refused", e))?;
    Ok(json!({ "tx": sent }))
}

/// How much a directory holds.
#[must_use]
pub fn dir_bytes(dir: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => dir_bytes(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words() -> String {
        "abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual".into()
    }

    fn key() -> KeyPair {
        match budlum_core::garden::identity::phone_keys(&words()) {
            Ok(keys) => keys.sig_key,
            Err(_) => panic!("keys"),
        }
    }

    static NONE: BTreeMap<String, Value> = BTreeMap::new();

    fn ctx<'a>(dir: &'a Path, device: &'a mut Device, key: &'a KeyPair, step: &'a str) -> Ctx<'a> {
        Ctx {
            kept: &NONE,
            data_dir: dir,
            device,
            key,
            life: None,
            lives: &[],
            testnet_runs: false,
            testnet_step: step,
            testnet_retry_at: None,
            testnet_seen: None,
            version: "1",
            testnet_chain: 45261,
        }
    }

    fn ask(ctx: &mut Ctx<'_>, method: &str, params: Value) -> Result<(Value, Effect), Refusal> {
        device_call(ctx, method, &params).unwrap_or_else(|| Err(refuse("unknown_method", method)))
    }

    #[test]
    fn garden_media_types_are_two_nonempty_tokens() {
        assert!(valid_media_type("text/plain"));
        assert!(valid_media_type("image/vnd.example+json"));
        assert!(!valid_media_type(""));
        assert!(!valid_media_type("/jpeg"));
        assert!(!valid_media_type("image/"));
        assert!(!valid_media_type("///"));
        assert!(!valid_media_type("image/jpeg/extra"));
        assert!(!valid_media_type("image/jpeg; charset=utf-8"));
    }

    #[test]
    fn garden_search_runs_on_the_device() {
        // Searching reads what this phone has opened, in memory: neither file
        // that does it names a service.
        for source in [include_str!("methods.rs"), include_str!("life.rs")] {
            assert!(!source.contains(concat!("http", "s://")));
        }
        let arm = include_str!("methods.rs")
            .split("\"search\" =>")
            .nth(1)
            .and_then(|s| s.split("\"lists\" =>").next())
            .unwrap_or_default();
        assert!(!arm.contains("call_sync") && !arm.contains("soil"));
    }

    #[test]
    fn garden_block_is_local() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (mut device, key) = (Device::fresh(), key());
        let who = format!("0x{}", "bb".repeat(32));
        let mut ctx = ctx(&dir, &mut device, &key, "looking");
        let blocked = ask(&mut ctx, "block", json!({ "address": who }));
        // The node of this phone, and no other, refuses the member's sessions:
        // it starts again with its own deny list, and no transaction is made.
        assert_eq!(blocked.map(|b| b.1).ok(), Some(Effect::Restart));
        assert!(Device::load(&dir).blocked.contains(&who));
        let spec = crate::nodes::Spec {
            network: crate::nodes::Network::Testnet,
            dir: "/d".into(),
            first_port: 1,
            peers: Vec::new(),
            key_file: "/k".into(),
            key_env: "K".into(),
            deny: vec![who.clone()],
            open: false,
        };
        let doors = crate::nodes::Doors::free(spec.first_port);
        assert!(spec
            .config(&doors)
            .contains(&format!("[party]\ndeny = [\"{who}\"]")));
        assert!(ask(&mut ctx, "block", json!({ "address": "someone" })).is_err());
        assert_eq!(
            ask(&mut ctx, "unblock", json!({ "address": who }))
                .map(|b| b.1)
                .ok(),
            Some(Effect::Restart)
        );
        assert!(Device::load(&dir).blocked.is_empty());
    }

    #[test]
    fn garden_testnet_exit_keeps_the_node_until_holdings_are_proven_empty() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (mut device, key) = (Device::fresh(), key());
        let mut ctx = ctx(&dir, &mut device, &key, "validator");
        assert!(ask(&mut ctx, "testnet.exit", json!({})).is_ok());
        assert!(!ctx.device.testnet);
        assert!(ctx.device.testnet_exit_pending);
        assert!(Device::load(&dir).testnet_exit_pending);
        let refused = ask(&mut ctx, "testnet.set", json!({ "serve": true }));
        assert_eq!(refused.err().map(|error| error.0), Some("exiting".into()));
        assert!(ctx.device.testnet_exit_pending);
    }

    #[test]
    fn garden_never_opened_testnet_can_be_reenabled_after_exit() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (mut device, key) = (Device::fresh(), key());
        let mut ctx = ctx(&dir, &mut device, &key, "looking");
        assert!(ask(&mut ctx, "testnet.exit", json!({})).is_ok());
        assert!(!ctx.device.testnet_joined);
        assert!(!ctx.device.testnet_exit_pending);
        assert!(!ctx.device.testnet);
        assert!(ask(&mut ctx, "testnet.set", json!({ "serve": true })).is_ok());
        assert!(ctx.device.testnet);
    }

    #[test]
    fn garden_leaving_wipes_the_device() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (mut device, key) = (Device::fresh(), key());
        let mut ctx = ctx(&dir, &mut device, &key, "looking");
        let id = ask(&mut ctx, "garden.found", json!({ "name": "Allotment" }))
            .ok()
            .and_then(|(v, _)| text(&v, "chain_id"))
            .unwrap_or_default();
        assert!(id.starts_with("0x4741"));
        let chain_id = u64::from_str_radix(id.trim_start_matches("0x"), 16).unwrap_or(0);
        let garden_dir = crate::nodes::garden_dir(&dir, chain_id);
        assert!(garden_key(&garden_dir).is_some());
        std::fs::write(garden_dir.join("chain.db"), b"blocks").unwrap_or(());
        assert!(ctx.device.wipe_garden(&dir, &id).is_ok());
        assert!(!garden_dir.exists());
        assert!(ctx.device.gardens.is_empty());
        assert_eq!(ctx.device.current, None);
        assert!(Device::load(&dir).gardens.is_empty());
    }

    #[test]
    fn garden_the_user_says_which_gardens_this_phone_validates() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (mut device, key) = (Device::fresh(), key());
        let mut ctx = ctx(&dir, &mut device, &key, "looking");
        let ids: Vec<String> = (0..=MOST_KEPT)
            .filter_map(|n| {
                let name = format!("Allotment {n}");
                let (made, _) = ask(&mut ctx, "garden.found", json!({ "name": name })).ok()?;
                text(&made, "chain_id")
            })
            .collect();
        assert_eq!(ids.len(), MOST_KEPT + 1);
        // One's own gardens are validated as long as the phone carries them.
        let serves = |ctx: &Ctx<'_>, id: &str| ctx.device.gardens.get(id).map(|g| g.serve);
        assert_eq!(serves(&ctx, &ids[0]), Some(true));
        assert_eq!(serves(&ctx, &ids[MOST_KEPT]), Some(false));
        let more = json!({ "chain_id": ids[MOST_KEPT], "serve": true });
        let refused = ask(&mut ctx, "garden.serve", more.clone());
        assert_eq!(refused.err().map(|r| r.0), Some("too_many".to_string()));
        // Another one is let go for it, and stays this phone's garden.
        let less = json!({ "chain_id": ids[0], "serve": false });
        assert_eq!(
            ask(&mut ctx, "garden.serve", less).map(|r| r.1).ok(),
            Some(Effect::Reconcile)
        );
        assert!(ask(&mut ctx, "garden.serve", more).is_ok());
        let after = Device::load(&dir);
        assert_eq!(after.gardens.len(), MOST_KEPT + 1);
        assert_eq!(after.gardens.get(&ids[0]).map(|g| g.serve), Some(false));
        // No two of them have the same ports.
        let seats: std::collections::BTreeSet<_> =
            after.gardens.values().filter_map(|g| g.seat).collect();
        assert_eq!(seats.len(), MOST_KEPT + 1);
        let nowhere = json!({ "chain_id": "0x1", "serve": true });
        assert!(ask(&mut ctx, "garden.serve", nowhere).is_err());
    }

    #[test]
    fn garden_invite_carries_the_garden_and_its_refusals_say_why() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (mut device, key) = (Device::fresh(), key());
        let mut founder = ctx(&dir, &mut device, &key, "looking");
        let id = ask(&mut founder, "garden.found", json!({ "name": "Allotment" }))
            .ok()
            .and_then(|(v, _)| text(&v, "chain_id"))
            .unwrap_or_default();
        let chain_id = u64::from_str_radix(id.trim_start_matches("0x"), 16).unwrap_or(0);
        let garden_dir = crate::nodes::garden_dir(&dir, chain_id);
        let view = View {
            garden_dir: garden_dir.clone(),
            ..View::default()
        };
        let link = invite(&key, &view)
            .ok()
            .and_then(|(v, _)| text(&v, "invite"))
            .unwrap_or_default();
        assert!(link
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));

        // Another phone starts the same garden from the link alone: the same
        // genesis file and the same key.
        let there = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let other = match KeyPair::from_seed(&[9; 32]) {
            Ok(k) => k,
            Err(_) => panic!("key"),
        };
        let mut phone = Device::fresh();
        let mut joiner = ctx(&there, &mut phone, &other, "looking");
        let joined = ask(&mut joiner, "garden.join", json!({ "invite": link }));
        assert_eq!(
            joined.ok().and_then(|(v, _)| text(&v, "chain_id")),
            Some(id.clone())
        );
        let theirs = crate::nodes::garden_dir(&there, chain_id);
        for file in ["genesis.json", "garden.key"] {
            assert_eq!(
                std::fs::read(theirs.join(file)).ok(),
                std::fs::read(garden_dir.join(file)).ok(),
                "{file}"
            );
        }
        let waits = theirs.join(PENDING_JOIN);
        let first = std::fs::read(&waits).unwrap_or_default();
        assert!(!first.is_empty());
        // The first one ran out before anybody was there to take it: another
        // one stands in its place. A member needs none.
        let newer = invite(&key, &view)
            .ok()
            .and_then(|(v, _)| text(&v, "invite"))
            .unwrap_or_default();
        let again = ask(&mut joiner, "garden.join", json!({ "invite": newer }));
        assert_eq!(
            again.ok().map(|(v, effect)| (v["joining"].clone(), effect)),
            Some((json!(true), Effect::Restart))
        );
        assert!(std::fs::read(&waits).is_ok_and(|second| !second.is_empty() && second != first));
        assert!(std::fs::remove_file(&waits).is_ok());
        let member = ask(&mut joiner, "garden.join", json!({ "invite": newer }));
        assert_eq!(
            member.ok().map(|(v, _)| v["joining"].clone()),
            Some(json!(false))
        );
        assert!(!waits.exists());

        for bad in ["not an invite", ""] {
            let refused = ask(&mut joiner, "garden.join", json!({ "invite": bad }));
            assert_eq!(refused.err().map(|r| r.0), Some("malformed".to_string()));
        }
        // One that was cut is no link any more, or, where a whole address is
        // what is missing, not the one that was signed.
        for cut in 1..40 {
            let refused = ask(
                &mut joiner,
                "garden.join",
                json!({ "invite": &link[..link.len() - cut] }),
            );
            let why = refused.err().map(|r| r.0).unwrap_or_default();
            assert!(
                ["malformed", "bad_signature"].contains(&why.as_str()),
                "{cut}: {why}"
            );
        }
        // An invite signed for another garden's genesis says so.
        let mut wrong = match Bundle::read(&link) {
            Some(b) => b,
            None => panic!("the link reads back"),
        };
        wrong.genesis.name = "Somewhere else".into();
        let refused = ask(
            &mut joiner,
            "garden.join",
            json!({ "invite": wrong.write() }),
        );
        assert_eq!(
            refused.err().map(|r| r.0),
            Some("wrong_genesis".to_string())
        );
    }
}
