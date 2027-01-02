//! The Garden app's native half: one object the Android app drives.
//!
//! The switch turns the whole phone service on or off: the listener for the
//! page on 127.0.0.1, the testnet node and the open garden's node. When it is
//! off nothing listens and no node runs. Every chain rule, encoding and key
//! derivation is the protocol's own code, called from here.

#![deny(unsafe_code)]

pub mod blocks;
pub mod claim;
pub mod code;
pub mod commons;
pub mod device;
pub mod film;
pub mod host;
pub mod keep;
pub mod land;
pub mod lane;
pub mod life;
pub mod link;
pub mod listener;
pub mod methods;
pub mod near;
pub mod nodes;
pub mod out;
pub mod peers;
pub mod rest;
pub mod rpc;
pub mod seats;
pub mod soil;
pub mod testnet;
pub mod trouble;
pub mod ways;
pub mod wide;
pub mod yes;

use std::collections::{BTreeMap, BTreeSet};
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use budlum_core::crypto::key_file;
use budlum_core::crypto::primitives::ValidatorKeys;
use budlum_core::garden::duty::TestnetStep;
use budlum_core::garden::pulse;
use serde_json::{json, Value};
use tokio::sync::{broadcast, Mutex};
use zeroize::Zeroizing;

use crate::device::Device;
use crate::host::{AppHost, Group, NetworkDefinition, Shown, BUDLUM};
use crate::land::Land;
use crate::life::{Life, Open, Place};
use crate::listener::{Content, Handler, Listener, Session};
use crate::near::Near;
use crate::nodes::{Network, Running, Spec};
use crate::out::{Out, Seen, Wishes};
use crate::wide::{Meet, Meeting, Wide};
use crate::yes::{Deed, Word, Yes};

uniffi::setup_scaffolding!();

/// Where the page is paired back to.
pub const PAIRED_URL: &str = "https://budlum.com/garden/#paired=";

/// An error the app shows.
#[derive(Debug, uniffi::Error)]
pub enum GardenError {
    /// The phone's storage refused.
    Storage { detail: String },
    /// A node or the listener could not start.
    Start { detail: String },
}

impl std::fmt::Display for GardenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Storage { detail } => write!(f, "storage: {detail}"),
            Self::Start { detail } => write!(f, "start: {detail}"),
        }
    }
}

impl std::error::Error for GardenError {}

fn storage(e: impl std::fmt::Display) -> GardenError {
    GardenError::Storage {
        detail: e.to_string(),
    }
}

fn testnet_wanted(device: &Device) -> bool {
    device.testnet || device.testnet_exit_pending
}

/// A garden whose node runs on this phone, and the garden as this phone lives
/// in it.
struct Kept {
    node: Running,
    life: Option<Arc<Life>>,
}

/// The number a garden's chain id is written for.
fn chain_number(id: &str) -> Option<u64> {
    u64::from_str_radix(id.trim_start_matches("0x"), 16).ok()
}

struct Inner {
    data_dir: PathBuf,
    secret: Zeroizing<String>,
    version: String,
    device: Device,
    keys: Option<ValidatorKeys>,
    listener: Option<Listener>,
    testnet: Option<Running>,
    /// The gardens whose nodes run: the open one, and those this phone
    /// validates beside it.
    gardens: BTreeMap<u64, Kept>,
    /// What changed, told to the page.
    events: broadcast::Sender<String>,
    /// What is worth something only now, for the pages.
    pages: life::Pages,
    duty: testnet::Duty,
    step: TestnetStep,
    /// The testnet as the APK describes it. While it names nobody to ask,
    /// the phones carry a testnet of their own ([`commons`]).
    network: NetworkDefinition,
    /// What the page is shown of that one.
    commons: commons::View,
    /// The newest blocks of the testnet that were read.
    blocks: Arc<blocks::Blocks>,
    /// This phone out on the land all wallets of the testnet share, while its
    /// node runs, and what this user wants to be there.
    out: Option<Out>,
    wishes: Option<Arc<Wishes>>,
    claims: Option<Arc<claim::Claims>>,
    /// What the others were last seen to look like in the game.
    seen: Option<Arc<Seen>>,
    /// It is being begun: another node of it runs until that is done.
    beginning: bool,
    /// Whom to ask first in the open network, and the name servers of the
    /// network this phone is on now.
    meeting: Meeting,
    dns: Vec<IpAddr>,
    /// The phone in the open network, while a node runs.
    wide: Option<Arc<Wide>>,
    /// The networks it is met in, each with the number of that meeting.
    met: BTreeMap<u64, u64>,
    meetings: u64,
    /// The place of every short code this phone has given, worked out once,
    /// and the one it looks for an invite with now.
    places: BTreeMap<String, code::Place>,
    looking_for: Option<code::Place>,
    /// When this phone came into another network, until its ways are looked
    /// after, and what wakes the thread that looks after them.
    moved: Option<Instant>,
    ring: Arc<ways::Ring>,
    /// The app around this half: confirmation and HTTPS.
    host: Option<Arc<dyn AppHost>>,
    /// Why the nodes are paused, when they are: `battery`, `heat`,
    /// `metered` or `user`. The listener stays so the page can say so.
    paused: Option<String>,
}

struct Shared {
    inner: Mutex<Inner>,
    session: Arc<Mutex<Session>>,
    /// The version, read by the door without the app's lock.
    version: String,
    /// Where the device file is, for the same reason.
    data_dir: PathBuf,
    /// The gardens this phone lives in, for the same reason: a page's
    /// pictures do not wait for a node that is starting. The one opened last
    /// is the first.
    lives: std::sync::RwLock<Vec<Arc<Life>>>,
    /// What the user is asked to confirm: an answer waits for no node either.
    yes: std::sync::Mutex<Yes>,
    /// What the app around this half is to say of it, one after the other: a
    /// question, or that nothing is asked any longer.
    asks: std::sync::mpsc::Sender<Option<Deed>>,
    /// The same channel the garden tells the page of what changed.
    events: broadcast::Sender<String>,
    /// And the one for what is worth something only now.
    pages: life::Pages,
    player: life::Player,
    me: std::sync::Weak<Shared>,
}

/// A garden call that panics or is cancelled answers with this.
fn lost(e: impl std::fmt::Display) -> methods::Refusal {
    methods::refuse("node", e)
}

impl Shared {
    /// Bring the nodes in line with the device file, then let the door see
    /// the gardens that run now. Blocks: it stops and starts nodes.
    fn reconcile(&self, inner: &mut Inner) -> Result<(), GardenError> {
        let before = inner.runs();
        let done = inner.reconcile();
        if let Ok(mut lives) = self.lives.write() {
            let mut all = inner.lived();
            all.sort_by_key(|(.., open)| !open);
            let gardens = all.into_iter().map(|(_, life, ..)| life);
            let out = inner.out.iter().map(|out| out.life.clone());
            *lives = gardens.chain(out).collect();
        }
        if inner.runs() != before {
            // Whoever looks after the ways has something else to look after.
            pulse::tell();
        }
        done
    }

    fn lives(&self) -> Vec<Arc<Life>> {
        self.lives.read().map(|l| l.clone()).unwrap_or_default()
    }

    fn yes(&self) -> std::sync::MutexGuard<'_, Yes> {
        self.yes
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// What only the user may do waits for Android's own window on the
    /// phone: the answer is whether it could check who confirmed it.
    fn confirmed(&self, method: &str, params: &Value) -> Result<bool, methods::Refusal> {
        let lives = self.lives();
        let named = |to: &str| {
            let to = to.to_ascii_lowercase();
            let name = lives.iter().find_map(|l| l.member_name(&to))?;
            let twin = lives.iter().any(|l| l.has_twin(&to, &name));
            Some((name, !twin))
        };
        let word = self.yes().about(method, params, now(), named);
        match word {
            Word::Free => Ok(true),
            Word::Given(no_lock) => {
                self.settled();
                Ok(!no_lock)
            }
            Word::Refused => {
                self.settled();
                Err(methods::refuse("auth_refused", "not confirmed"))
            }
            Word::Ask(deed) => {
                let _ = self.asks.send(Some(deed));
                Err(methods::refuse("auth_required", "confirm on your phone"))
            }
            Word::Wait => Err(methods::refuse("auth_required", "confirm on your phone")),
        }
    }

    /// The user has said yes or no: the page may come for it.
    fn answered(&self, whether: bool) {
        if whether {
            let _ = self.events.send(json!({ "type": "answered" }).to_string());
        }
    }

    /// Nothing is asked any longer: the phone need not say so.
    fn settled(&self) {
        let _ = self.asks.send(None);
    }

    /// Do what an answered call about `garden` asks of the app. The answer
    /// waits for it.
    async fn apply(&self, effect: methods::Effect, garden: &str) -> Result<(), methods::Refusal> {
        match effect {
            methods::Effect::None => Ok(()),
            methods::Effect::Read(names, seen) => {
                let mut inner = self.inner.lock().await;
                let inner = &mut *inner;
                for name in names {
                    inner.device.chats.entry(name).or_default().look(&seen);
                }
                inner
                    .device
                    .save(&inner.data_dir)
                    .map_err(|e| methods::refuse("storage", e))?;
                if let Some(life) = inner.life(garden) {
                    life.tell(&serde_json::json!({ "type": "chats" }));
                }
                Ok(())
            }
            effect => {
                let Some(shared) = self.me.upgrade() else {
                    return Ok(());
                };
                let restart = effect == methods::Effect::Restart;
                tokio::task::spawn_blocking(move || {
                    let mut inner = shared.inner.blocking_lock();
                    if restart {
                        inner.close_gardens();
                        // Somebody who is blocked is a stranger there as well.
                        inner.close_testnet();
                    }
                    let done = shared.reconcile(&mut inner);
                    // The user wants something else: no node has to start or
                    // stop for that, and it is not left for the next minute.
                    pulse::tell();
                    done
                })
                .await
                .map_err(lost)?
                .map_err(|e| methods::refuse("start", e))
            }
        }
    }

    /// The invite a short code stands for, from the phone that gave it. It
    /// goes on by itself when the page does not wait for it.
    async fn invite_of(&self, code: code::Code) -> Result<String, methods::Refusal> {
        let shared = self
            .me
            .upgrade()
            .ok_or_else(|| methods::refuse("node", "stopping"))?;
        tokio::task::spawn_blocking(move || shared.look_for(&code))
            .await
            .map_err(lost)?
    }

    fn look_for(&self, code: &code::Code) -> Result<String, methods::Refusal> {
        let place = code.place();
        let enter = |place: Option<code::Place>| {
            let mut inner = self.inner.blocking_lock();
            // Again from the start: a new meeting looks at once.
            if let Some(old) = inner.looking_for.take() {
                inner.unmeet(old.number);
            }
            inner.looking_for = place;
            if inner.device.switch_on {
                let key = inner.keys().ok().map(|k| k.sig_key.clone());
                if let Some(key) = key {
                    inner.go_wide(&key);
                }
            }
            inner.wide.is_some()
        };
        if !enter(Some(place)) {
            enter(None);
            return Err(methods::refuse("code_away", "no open network"));
        }
        let began = Instant::now();
        let mut looks = 1;
        let found = loop {
            std::thread::sleep(Duration::from_millis(250));
            let wide = self.inner.blocking_lock().wide.clone();
            let seen = wide.map(|w| w.seen()).unwrap_or_default();
            let phones = seen.far.get(&place.number).into_iter().flatten();
            let invite = phones
                .filter_map(|far| code::invite_in(&far.note, &far.member))
                .next();
            if invite.is_some() || began.elapsed() > CODE_PATIENCE {
                break invite;
            }
            if began.elapsed() > CODE_AGAIN * looks {
                looks += 1;
                enter(Some(place));
            }
        };
        enter(None);
        found.ok_or_else(|| methods::refuse("code_unknown", "no phone answers to it"))
    }

    /// Leave a garden, the one opened last where none is named: the chain is
    /// told first, for as long as a block takes, then everything of the garden
    /// leaves this phone.
    async fn leave(&self, named: Option<String>) -> Result<Value, methods::Refusal> {
        let (id, life) = {
            let inner = self.inner.lock().await;
            let id = named
                .or_else(|| inner.device.current.clone())
                .filter(|id| inner.device.gardens.contains_key(id))
                .ok_or_else(|| methods::refuse("no_garden", "no such garden"))?;
            let life = inner.life(&id).cloned();
            (id, life)
        };
        if let Some(life) = life {
            tokio::task::spawn_blocking(move || life.leave())
                .await
                .map_err(lost)?;
        }
        let shared = self
            .me
            .upgrade()
            .ok_or_else(|| methods::refuse("node", "stopping"))?;
        tokio::task::spawn_blocking(move || {
            let mut inner = shared.inner.blocking_lock();
            if let Some(chain_id) = chain_number(&id) {
                inner.close_garden(chain_id);
            }
            let data_dir = inner.data_dir.clone();
            inner
                .device
                .wipe_garden(&data_dir, &id)
                .map_err(|e| methods::refuse("storage", e))?;
            // The next garden this phone is in opens in its place.
            if inner.device.current.is_none() {
                inner.device.current = inner.device.gardens.keys().next().cloned();
            }
            inner
                .device
                .save(&data_dir)
                .map_err(|e| methods::refuse("storage", e))?;
            shared
                .reconcile(&mut inner)
                .map_err(|e| methods::refuse("start", e))?;
            Ok(json!({ "left": id }))
        })
        .await
        .map_err(lost)?
    }
}

/// How long a phone is looked for that answers to a short code, and how soon
/// its place is looked at again.
const CODE_PATIENCE: Duration = Duration::from_secs(100);
const CODE_AGAIN: Duration = Duration::from_secs(25);

/// How often the ways are looked after: while a page is open or somebody is
/// on the way in, and otherwise.
const TEND: Duration = Duration::from_secs(2);
const TEND_IDLE: Duration = Duration::from_secs(8);
/// How often while nothing goes on, but this phone looks for its place in the
/// testnet, and for how long. Whoever finds none in that time rests too.
const TEND_UNSETTLED: Duration = Duration::from_secs(10);
const UNSETTLED: Duration = Duration::from_secs(5 * 60);
/// How long this phone listens for others on its Wi-Fi after it came into it,
/// and after it met somebody from elsewhere who may be on it too. A phone that
/// is new there asks for the others several times within the first minute.
const LISTENS: Duration = Duration::from_secs(3 * 60);

/// What the thread that looks after the ways keeps from one look to the next.
#[derive(Default)]
struct Tending {
    commons: Option<commons::Commons>,
    /// The meeting its last note was given to.
    meeting: Option<u64>,
    /// When the testnet's space was last measured.
    measured: Option<Instant>,
    /// Since when this phone looks for its place in the testnet, or wants to
    /// give it back.
    unsettled: Option<Instant>,
    /// The members it is connected to, but not from phone to phone near by.
    away: BTreeSet<(u64, [u8; 32])>,
    /// Until when it listens for them on its Wi-Fi, and what the app around
    /// was told of that.
    listen_until: Option<Instant>,
    listens: Option<bool>,
}

impl Tending {
    /// Let the app listen for the phones near by for as long as one of them
    /// may be met that way: `anew` this phone is in another network, `alone`
    /// there is no other way to anybody, `open` somebody waits for it.
    fn listen(
        &mut self,
        host: Option<&dyn AppHost>,
        away: BTreeSet<(u64, [u8; 32])>,
        (anew, alone, open): (bool, bool, bool),
    ) {
        if anew || !away.is_subset(&self.away) {
            self.listen_until = Some(Instant::now() + LISTENS);
        }
        self.away = away;
        let lately = self
            .listen_until
            .is_some_and(|until| until > Instant::now());
        let listens = lately || alone || open && !self.away.is_empty();
        if self.listens.replace(listens) != Some(listens) {
            if let Some(host) = host {
                host.near(listens);
            }
        }
    }

    /// Nothing runs that could meet anybody.
    fn listen_no_more(&mut self, host: Option<&dyn AppHost>) {
        if let (Some(true), Some(host)) = (self.listens.take(), host) {
            host.near(false);
        }
    }
}

impl Shared {
    /// Look after the ways of every node for as long as the app is there.
    fn tend_on(shared: &std::sync::Weak<Self>, ring: &ways::Ring) {
        let mut tending = Tending::default();
        let mut looks = rest::Looks::default();
        loop {
            let pace = match shared.upgrade() {
                Some(shared) => shared.tend(&mut tending),
                None => return,
            };
            let since = tending.unsettled;
            let rest = if since.is_some_and(|since| since.elapsed() < UNSETTLED) {
                TEND_UNSETTLED
            } else {
                rest::until_the_minute()
            };
            ring.wait(&mut looks, pace, rest);
        }
    }

    fn tend(&self, tending: &mut Tending) -> Duration {
        // What this look needs, and no longer than it takes to copy it.
        let (wide, gardens, testnet, key, leaving, meeting, data_dir, open, moved, host, out) = {
            let mut inner = self.inner.blocking_lock();
            if !inner.device.switch_on || inner.paused.is_some() {
                let host = inner.host.clone();
                drop(inner);
                tending.listen_no_more(host.as_deref());
                return TEND;
            }
            if inner.beginning {
                return TEND;
            }
            let Ok(keys) = inner.keys() else { return TEND };
            let key = keys.sig_key.clone();
            let chain = inner.testnet_chain();
            (
                inner.wide.clone(),
                inner.lived(),
                chain.zip(
                    inner
                        .testnet
                        .as_ref()
                        .map(|n| (n.rpc.clone(), n.operator.clone())),
                ),
                key,
                !inner.device.testnet && inner.device.testnet_exit_pending,
                chain.and_then(|c| inner.met.get(&c).copied()),
                inner.data_dir.clone(),
                inner.events.receiver_count() > 0,
                inner.moved.take(),
                inner.host.clone(),
                inner.out.clone(),
            )
        };
        let seen = wide.as_ref().map(|w| w.seen()).unwrap_or_default();
        let mut close = open;
        let mut away = BTreeSet::new();
        let far = |ways: &BTreeMap<[u8; 32], ways::Way>, chain_id: u64| {
            let far = ways.iter().filter(|(_, way)| **way != ways::Way::Near);
            let far: Vec<_> = far.map(|(member, _)| (chain_id, *member)).collect();
            far
        };
        let anew = moved.is_some() || tending.listens.is_none();
        for (chain_id, life, operator, shown) in gardens {
            let members = life.member_keys();
            let tended = ways::tend(
                wide.as_deref(),
                &seen,
                &ways::Node {
                    chain_id,
                    operator: &operator,
                    members: &members,
                    me: key.public_key_bytes(),
                    enough: usize::MAX,
                    watched: open && shown,
                    moved,
                },
            );
            close |= members.len() < 2 || tended.connected.len() + 1 < members.len();
            life.set_ways(&tended.ways);
            away.extend(far(&tended.ways, chain_id));
        }
        tending.listen(host.as_deref(), away, (anew, seen.around == 0, open));
        let Some((chain_id, (rpc, operator))) = testnet else {
            tending.commons = None;
            tending.unsettled = None;
            return if close { TEND } else { TEND_IDLE };
        };
        let Some(season) = commons::Season::at(now()).filter(|s| s.chain_id() == chain_id) else {
            // The month is over: the next one's node takes this one's place.
            let mut inner = self.inner.blocking_lock();
            let _ = self.reconcile(&mut inner);
            return TEND;
        };
        let Some((height, members)) = commons::chain(&rpc) else {
            return TEND;
        };
        let tended = ways::tend(
            wide.as_deref(),
            &seen,
            &ways::Node {
                chain_id,
                operator: &operator,
                members: &members,
                me: key.public_key_bytes(),
                enough: commons::LINKS,
                watched: false,
                moved,
            },
        );
        if let (Some(out), Some(wide)) = (&out, &wide) {
            close |= self.tend_out(out, wide, &operator, &key, &tended.connected);
        }
        // Somebody is met whom the node has not taken in yet.
        close |= tended.connected.len() < commons::LINKS
            && tended
                .far
                .iter()
                .any(|f| f.open && !tended.connected.contains(&f.member));
        let part = match &mut tending.commons {
            Some(part) if part.season == season => part,
            other => other.insert(commons::Commons::new(season.clone())),
        };
        let look = commons::Look {
            rpc: &rpc,
            key: &key,
            members: &members,
            connected: &tended.connected,
            height,
            far: &tended.far,
            around: seen.around > 0,
            now: now(),
        };
        if tending.meeting != meeting {
            tending.meeting = meeting;
            part.forget_told();
        }
        if let (Some(note), Some(wide)) = (part.news(&look), &wide) {
            wide.note(chain_id, note);
        }
        let (mut step, act) = part.step(&look, leaving, &data_dir.join("testnet-granted"));
        let measure = tending
            .measured
            .is_none_or(|at| at.elapsed() > Duration::from_secs(300));
        if measure {
            tending.measured = Some(Instant::now());
            if methods::dir_bytes(&season.dir(&data_dir)) > commons::MOST_BYTES {
                step = commons::Step::Full;
            }
        }
        let settled = matches!(step, commons::Step::Validator | commons::Step::Full);
        if settled {
            tending.unsettled = None;
        } else {
            tending.unsettled.get_or_insert_with(Instant::now);
        }
        self.after(step, act, &season, &look, &key);
        if close || step != commons::Step::Validator {
            TEND
        } else {
            TEND_IDLE
        }
    }

    /// Look after the ways out on the land: to whoever is near there, to those
    /// something is to be said to, and to those who have come to this phone's
    /// own door. Whether somebody waits for one of them.
    fn tend_out(
        &self,
        out: &Out,
        wide: &Wide,
        operator: &rpc::Rpc,
        key: &budlum_core::crypto::primitives::KeyPair,
        connected: &BTreeSet<[u8; 32]>,
    ) -> bool {
        let near = &out.open.near;
        self.inner.blocking_lock().meet_out(key);
        let seen = wide.seen();
        let mut waits = near.is_out();
        for want in near.wants(&seen) {
            let whom = &want.whom;
            let here = ways::lead(wide, operator, want.number, whom, want.enough, connected);
            // Where nobody certain is looked for, it is for as many as there
            // may be. At one's own door nobody is.
            let missing = match want.misses {
                Some(who) => !connected.contains(&who),
                None => want.enough > here.len(),
            };
            waits |= want.misses.is_some() && missing;
            wide.here(want.number, here, missing, waits);
        }
        near.set_near(&seen, connected);
        waits
    }

    /// What a look at the testnet has the app do.
    fn after(
        &self,
        step: commons::Step,
        act: commons::Act,
        season: &commons::Season,
        look: &commons::Look<'_>,
        key: &budlum_core::crypto::primitives::KeyPair,
    ) {
        let mut inner = self.inner.blocking_lock();
        let view = commons::View {
            step,
            height: Some(look.height),
            members: commons::phones(look.members),
            // This phone is one of those that are here.
            here: look.connected.len()
                + usize::from(look.members.contains(&key.public_key_bytes())),
            month: season.name(),
        };
        if inner.commons != view {
            inner.commons = view;
            let _ = inner.events.send(json!({ "type": "testnet" }).to_string());
        }
        if step == commons::Step::Full {
            inner.close_testnet();
            return;
        }
        if step == commons::Step::Validator && !inner.device.testnet_joined {
            inner.device.testnet_joined = true;
            let _ = inner.device.save(&inner.data_dir);
        }
        match act {
            commons::Act::Rest => {}
            commons::Act::Left => {
                inner.device.testnet_exit_pending = false;
                inner.device.testnet_joined = false;
                let _ = inner.device.save(&inner.data_dir);
                let _ = self.reconcile(&mut inner);
            }
            commons::Act::Begin => {
                inner.close_testnet();
                inner.beginning = true;
                let (data_dir, secret) = (inner.data_dir.clone(), inner.secret.clone());
                drop(inner);
                let begun = commons::begin(season, &data_dir, &secret, key, now());
                if let Err(e) = begun {
                    tracing::warn!("{e}");
                }
                let mut inner = self.inner.blocking_lock();
                inner.beginning = false;
                let _ = self.reconcile(&mut inner);
            }
        }
    }
}

/// The app's native half.
#[derive(uniffi::Object)]
pub struct GardenApp {
    shared: Arc<Shared>,
    runtime: tokio::runtime::Runtime,
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// Read or make the wallet: 24 words made without a password, sealed under
/// the phone's Keystore-held secret.
fn wallet_words(
    data_dir: &std::path::Path,
    secret: &str,
) -> Result<Zeroizing<String>, GardenError> {
    let path = data_dir.join("wallet.sealed");
    if let Ok(text) = std::fs::read_to_string(&path) {
        let words = key_file::open(&text, secret).map_err(storage)?;
        return String::from_utf8(words.to_vec())
            .map(Zeroizing::new)
            .map_err(storage);
    }
    let wallet = budlum_wallet_core::wallet_v3::WalletV3::generate("")
        .map_err(|e| storage(format!("{e:?}")))?;
    let words = Zeroizing::new(wallet.mnemonic().to_string());
    let sealed = key_file::seal(words.as_bytes(), secret, key_file::SEALED_KEY_ITERATIONS)
        .map_err(storage)?;
    key_file::write_atomic_owner_only(&path, sealed.as_bytes()).map_err(storage)?;
    Ok(words)
}

/// Replace the wallet with one restored from its 24 words. The node key
/// derived from the old words goes; the next start derives this phone's key
/// from the restored account.
fn restore_wallet(inner: &mut Inner, words: &[String]) -> Result<(), GardenError> {
    if words.len() != 24 {
        return Err(storage("a wallet has 24 words"));
    }
    let phrase = Zeroizing::new(words.join(" "));
    let wallet = budlum_wallet_core::wallet_v3::WalletV3::from_mnemonic(&phrase, "")
        .map_err(|e| storage(format!("{e:?}")))?;
    let canonical = Zeroizing::new(wallet.mnemonic().to_string());
    let sealed = key_file::seal(
        canonical.as_bytes(),
        &inner.secret,
        key_file::SEALED_KEY_ITERATIONS,
    )
    .map_err(storage)?;
    key_file::write_atomic_owner_only(&inner.data_dir.join("wallet.sealed"), sealed.as_bytes())
        .map_err(storage)?;
    let _ = std::fs::remove_file(inner.data_dir.join("phone.key"));
    inner.keys = None;
    inner.keys()?;
    Ok(())
}

/// The phone's key file for its nodes, sealed, and the owner-only password
/// file the node opens it with.
fn key_files(
    data_dir: &std::path::Path,
    secret: &str,
    keys: &ValidatorKeys,
) -> Result<PathBuf, GardenError> {
    let key = data_dir.join("phone.key");
    if !key.exists() {
        keys.save_sealed(&key, secret, key_file::SEALED_KEY_ITERATIONS)
            .map_err(|e| storage(format!("{e:?}")))?;
    }
    let password = data_dir.join("phone.key.password");
    // This is asked for every minute, and what is written there wakes the
    // phone's storage.
    if std::fs::read(&password).map_or(true, |there| there != secret.as_bytes()) {
        key_file::write_atomic_owner_only(&password, secret.as_bytes()).map_err(storage)?;
    }
    std::env::set_var(key_file::KEY_PASSWORD_FILE_ENV, &password);
    Ok(key)
}

impl Inner {
    fn keys(&mut self) -> Result<&ValidatorKeys, GardenError> {
        if self.keys.is_none() {
            let words = wallet_words(&self.data_dir, &self.secret)?;
            self.keys = Some(
                budlum_core::garden::identity::phone_keys(&words)
                    .map_err(|e| storage(format!("{e:?}")))?,
            );
        }
        self.keys.as_ref().ok_or_else(|| storage("keys"))
    }

    /// Start or stop nodes so they match the switch and the device file.
    /// Runs off any async runtime: a node's runtime is stopped by blocking.
    fn reconcile(&mut self) -> Result<(), GardenError> {
        if !self.device.switch_on || self.paused.is_some() {
            self.close_gardens();
            self.close_testnet();
            self.leave_wide(true);
            return Ok(());
        }
        let secret = self.secret.clone();
        let data_dir = self.data_dir.clone();
        let keys = self.keys()?.clone_keys();
        let key_file = key_files(&data_dir, &secret, &keys)?;
        self.serve_testnet(&key_file, &keys.sig_key)?;
        let kept = self.keep_gardens(&key_file, &keys);
        self.go_wide(&keys.sig_key);
        kept
    }

    /// Start and stop the nodes of the gardens, so that the open one runs and
    /// those this phone validates. One that does not start leaves the others
    /// as they are.
    fn keep_gardens(
        &mut self,
        key_file: &std::path::Path,
        keys: &ValidatorKeys,
    ) -> Result<(), GardenError> {
        let want: BTreeMap<u64, u16> = self
            .device
            .kept()
            .into_iter()
            .filter_map(|g| Some((chain_number(&g.chain_id)?, g.seat.unwrap_or_default())))
            .collect();
        let gone: Vec<u64> = self
            .gardens
            .iter()
            .filter(|(id, kept)| !want.contains_key(id) || !kept.node.is_running())
            .map(|(id, _)| *id)
            .collect();
        for chain_id in gone {
            self.close_garden(chain_id);
        }
        let mut done = Ok(());
        for (chain_id, seat) in want {
            if self.gardens.contains_key(&chain_id) {
                continue;
            }
            match self.keep_garden(chain_id, seat, key_file, keys) {
                Ok(kept) => {
                    self.gardens.insert(chain_id, kept);
                }
                Err(e) => done = Err(e),
            }
        }
        let open = self.open_id();
        for (chain_id, kept) in &self.gardens {
            if let Some(life) = &kept.life {
                life.set_shown(open == Some(*chain_id));
            }
        }
        done
    }

    /// Start the node of one garden, and live in it.
    fn keep_garden(
        &mut self,
        chain_id: u64,
        seat: u16,
        key_file: &std::path::Path,
        keys: &ValidatorKeys,
    ) -> Result<Kept, GardenError> {
        let dir = nodes::garden_dir(&self.data_dir, chain_id);
        let seen = self.seen();
        let (peers, _) = peers::invited(&dir);
        let spec = Spec {
            network: Network::Garden {
                chain_id,
                genesis_file: dir.join("genesis.json"),
            },
            dir: dir.join("node"),
            first_port: nodes::garden_ports(seat),
            peers,
            key_file: key_file.to_path_buf(),
            key_env: format!("BUDLUM_GARDEN_RPC_KEY_{seat}"),
            deny: self.device.blocked.iter().cloned().collect(),
            open: false,
        };
        let node = nodes::start(spec).map_err(|detail| GardenError::Start { detail })?;
        // Without its key a garden's content cannot be opened or shared; the
        // node still keeps the chain.
        let Some(garden_key) = methods::garden_key(&dir) else {
            return Ok(Kept { node, life: None });
        };
        let soil = soil::Soil::new(
            node.rpc.clone(),
            keys.sig_key.clone(),
            chain_id,
            dir.join("soil"),
            &garden_key,
        )
        .map_err(storage)?;
        let life = Life::begin(
            soil,
            node.rpc.clone(),
            node.operator.clone(),
            Place {
                garden: format!("0x{chain_id:016x}"),
                dir,
                uploads: self.data_dir.join(UPLOADS),
                pages: self.pages.clone(),
                open: None,
                seen: Some(seen),
            },
            self.events.clone(),
            bell(self.host.clone(), self.data_dir.clone()),
        );
        life.set_nicks(&self.device.nicks);
        if let Some(look) = self.wishes().look() {
            life.wear(&look);
        }
        Ok(Kept {
            node,
            life: Some(life),
        })
    }

    /// Start or stop the testnet's node: the public one's once the build names
    /// somebody to ask, the phones' own until then.
    fn serve_testnet(
        &mut self,
        key_file: &std::path::Path,
        key: &budlum_core::crypto::primitives::KeyPair,
    ) -> Result<(), GardenError> {
        let start = |detail| GardenError::Start { detail };
        if !testnet_wanted(&self.device) {
            self.close_testnet();
            self.commons = commons::View::default();
            return Ok(());
        }
        if self.beginning || self.commons.step == commons::Step::Full {
            return Ok(());
        }
        let runs = self.testnet.as_ref().is_some_and(Running::is_running);
        if self.network.open() {
            if !runs {
                self.close_testnet();
                let spec = Spec {
                    network: Network::Testnet,
                    dir: self.data_dir.join("testnet"),
                    first_port: nodes::TESTNET_PORTS,
                    peers: self.network.bootnodes.clone(),
                    key_file: key_file.to_path_buf(),
                    key_env: "BUDLUM_GARDEN_TESTNET_RPC_KEY".into(),
                    deny: Vec::new(),
                    open: false,
                };
                self.testnet = Some(nodes::start(spec).map_err(start)?);
            }
            return Ok(());
        }
        let season = commons::Season::at(now()).ok_or_else(|| start("season".into()))?;
        if runs && self.testnet_chain() == Some(season.chain_id()) {
            return Ok(());
        }
        // Another month, or a node that ended.
        self.close_testnet();
        let deny = self.device.blocked.iter().cloned().collect();
        let spec = season
            .spec(&self.data_dir, key_file.to_path_buf(), deny)
            .map_err(storage)?;
        let node = nodes::start(spec).map_err(start)?;
        self.out = Some(self.go_out(&season, &node, key)?);
        self.testnet = Some(node);
        self.commons.step = commons::Step::Looking;
        self.commons.month = season.name();
        Ok(())
    }

    fn seen(&mut self) -> Arc<Seen> {
        let file = self.data_dir.join("seen.json");
        let seen = self.seen.get_or_insert_with(|| Arc::new(Seen::load(file)));
        seen.clone()
    }

    /// What this user wants to be on the land, as the app keeps it.
    fn wishes(&mut self) -> Arc<Wishes> {
        let file = self.data_dir.join("land.json");
        let wishes = self
            .wishes
            .get_or_insert_with(|| Arc::new(Wishes::load(file)));
        wishes.clone()
    }

    /// The cubes that were taken on budlum.xyz, as far as this phone keeps them,
    /// from any month.
    fn claims(&mut self, me: &[u8; 32]) -> Arc<claim::Claims> {
        let dir = self.data_dir.join("out").join("claims");
        // With another wallet it has others to keep and to bring.
        let had = self.claims.take().filter(|claims| claims.is_of(me));
        let claims = had.unwrap_or_else(|| Arc::new(claim::Claims::load(dir, me)));
        self.claims = Some(claims.clone());
        claims
    }

    /// Live out on the land of this month, whose chain `node` keeps. What was
    /// said there and what was sent stays beside the month, and is there in the
    /// next one as well.
    fn go_out(
        &mut self,
        season: &commons::Season,
        node: &Running,
        key: &budlum_core::crypto::primitives::KeyPair,
    ) -> Result<Out, GardenError> {
        let chain = season.chain_id();
        let dir = self.data_dir.join("out");
        std::fs::create_dir_all(&dir).map_err(storage)?;
        // No garden's key is behind it: what is sent there is sealed for two,
        // and the name of a file is worked out with what everybody has.
        let secret = budlum_core::core::hash::hash_fields_bytes(&[b"BDLM_LAND_KEEP_V1"]);
        let soil = soil::Soil::new(
            node.rpc.clone(),
            key.clone(),
            chain,
            dir.join("soil"),
            &secret,
        )
        .map_err(storage)?;
        let door = commons::door().map(|door| door.sig_key.public_key_bytes());
        let file = season.dir(&self.data_dir).join("land.json");
        let ring = self.ring.clone();
        let near = Near::new(
            season.land(),
            key.public_key_bytes(),
            Box::new(move || ring.ring()),
        );
        let blocked = self
            .device
            .blocked
            .iter()
            .filter_map(|who| soil::parse32(who));
        near.set_blocked(blocked.collect());
        let claims = self.claims(&key.public_key_bytes());
        let open = Open {
            land: Arc::new(Land::new(chain, door, file).keeping(claims)),
            near: Arc::new(near),
            wishes: self.wishes(),
        };
        let life = Life::begin(
            soil,
            node.rpc.clone(),
            node.operator.clone(),
            Place {
                garden: format!("0x{chain:016x}"),
                dir,
                uploads: self.data_dir.join(UPLOADS),
                pages: self.pages.clone(),
                open: Some(open.clone()),
                seen: None,
            },
            self.events.clone(),
            bell(self.host.clone(), self.data_dir.clone()),
        );
        life.set_nicks(&self.device.nicks);
        if let Some(look) = open.wishes.look() {
            life.wear(&look);
        }
        Ok(Out {
            life,
            open,
            rpc: node.rpc.clone(),
            chain,
            month: season.name(),
        })
    }

    /// Be where this phone is to be met out on the land now, and nowhere it was
    /// before.
    fn meet_out(&mut self, key: &budlum_core::crypto::primitives::KeyPair) {
        let (Some(wide), Some(out)) = (self.wide.clone(), &self.out) else {
            return;
        };
        let meets = out
            .open
            .near
            .meets(key, nodes::TESTNET_PORTS, Instant::now());
        let gone: Vec<u64> = self
            .met
            .keys()
            .filter(|n| near::is_place(**n) && meets.iter().all(|m| m.chain_id != **n))
            .copied()
            .collect();
        for number in gone {
            self.unmeet(number);
        }
        for meet in meets {
            match self.met.entry(meet.chain_id) {
                std::collections::btree_map::Entry::Vacant(new) => {
                    self.meetings += 1;
                    new.insert(self.meetings);
                    wide.meet(meet);
                }
                // Whoever is there hears where this user is now.
                std::collections::btree_map::Entry::Occupied(_) => {
                    wide.note(meet.chain_id, meet.note);
                }
            }
        }
    }

    /// The chain the testnet's node keeps, when it is the phones' own.
    fn testnet_chain(&self) -> Option<u64> {
        match &self.testnet.as_ref()?.spec.network {
            Network::Garden { chain_id, .. } => Some(*chain_id),
            Network::Testnet => None,
        }
    }

    /// The garden that was opened last.
    fn open_id(&self) -> Option<u64> {
        self.device.current.as_deref().and_then(chain_number)
    }

    /// A garden as this phone lives in it, while its node runs, or the land of
    /// the testnet under that one's number.
    fn life(&self, id: &str) -> Option<&Arc<Life>> {
        let chain = chain_number(id)?;
        if let Some(out) = self.out.as_ref().filter(|out| out.chain == chain) {
            return Some(&out.life);
        }
        self.gardens.get(&chain)?.life.as_ref()
    }

    /// Which nodes run, and which garden is shown.
    fn runs(&self) -> (Vec<u64>, Option<u64>, Option<u64>) {
        let gardens = self.gardens.keys().copied().collect();
        (gardens, self.open_id(), self.testnet_chain())
    }

    /// Every garden lived in: its number, its life, its node, and whether it
    /// is the open one.
    fn lived(&self) -> Vec<(u64, Arc<Life>, rpc::Rpc, bool)> {
        let open = self.open_id();
        self.gardens
            .iter()
            .filter_map(|(id, kept)| {
                let life = kept.life.clone()?;
                Some((*id, life, kept.node.operator.clone(), open == Some(*id)))
            })
            .collect()
    }

    /// What the page is told of each garden that runs, whichever is open.
    fn kept_now(&self) -> BTreeMap<String, Value> {
        let marks = &self.device.chats;
        let blocked: Vec<String> = self.device.blocked.iter().cloned().collect();
        self.gardens
            .iter()
            .map(|(id, kept)| {
                let runs = kept.node.is_running();
                let life = kept.life.as_ref();
                let now = life.map(|l| l.status()).unwrap_or_default();
                let people: Vec<Value> = life
                    .map(|l| l.people())
                    .unwrap_or_default()
                    .into_iter()
                    .map(|(address, here)| json!({ "address": address, "here": here }))
                    .collect();
                let id = format!("0x{id:016x}");
                let mut one = json!({
                    "runs": runs,
                    "state": now.get("state"),
                    "members": now.get("members"),
                    "here": now.get("here"),
                    "people": people,
                    "news": life.map_or(0, |l| l.news(marks)),
                });
                let line = life.map(|l| l.line(marks, &blocked));
                if let (Some(map), Some(Value::Object(line))) = (one.as_object_mut(), line) {
                    map.extend(line);
                }
                (id, one)
            })
            .collect()
    }

    fn close_testnet(&mut self) {
        if let Some(chain_id) = self.testnet_chain() {
            self.unmeet(chain_id);
        }
        let places = self.met.keys().filter(|n| near::is_place(**n));
        for number in places.copied().collect::<Vec<u64>>() {
            self.unmeet(number);
        }
        if let Some(out) = self.out.take() {
            out.open.land.save();
            out.life.end();
        }
        if let Some(mut node) = self.testnet.take() {
            node.stop();
        }
    }

    /// Stop living in a garden, then stop its node.
    fn close_garden(&mut self, chain_id: u64) {
        self.unmeet(chain_id);
        if let Some(mut kept) = self.gardens.remove(&chain_id) {
            if let Some(life) = kept.life.take() {
                life.end();
            }
            kept.node.stop();
        }
    }

    fn close_gardens(&mut self) {
        let all: Vec<u64> = self.gardens.keys().copied().collect();
        for chain_id in all {
            self.close_garden(chain_id);
        }
    }

    fn unmeet(&mut self, chain_id: u64) {
        if self.met.remove(&chain_id).is_some() {
            if let Some(wide) = &self.wide {
                wide.leave(chain_id);
            }
        }
    }

    fn leave_wide(&mut self, farewell: bool) {
        self.met.clear();
        if let Some(wide) = self.wide.take() {
            wide.stop(farewell);
        }
    }

    /// The short code of `garden`, for the invite that was just made: the one
    /// given before while it has a day left, so whoever has it already comes
    /// in with it and is handed the newest invite. None without an open
    /// network to meet in.
    fn give_code(&mut self, garden: &str, invite: &str) -> Option<code::Given> {
        if self.meeting.first.is_empty() {
            return None;
        }
        let fresh = |given: &&code::Given| given.is_fresh(now());
        let mut given = match self.device.codes.get(garden).filter(fresh) {
            Some(given) => given.clone(),
            None => code::Given {
                code: code::Code::new().ok()?.write(),
                invite: String::new(),
                until: now() + methods::INVITE_SECS,
            },
        };
        given.invite = invite.to_string();
        self.device.codes.insert(garden.to_string(), given.clone());
        self.device.save(&self.data_dir).ok()?;
        let key = self.keys().ok()?.sig_key.clone();
        self.go_wide(&key);
        if let (Some(place), Some(wide)) = (self.places.get(&given.code), &self.wide) {
            wide.note(place.number, given.invite.clone().into_bytes());
        }
        Some(given)
    }

    /// The meetings of the short codes: those this phone answers, and the
    /// one it has come with itself.
    fn code_meets(&mut self, key: &budlum_core::crypto::primitives::KeyPair) -> Vec<Meet> {
        let meet = |place: code::Place, note: Vec<u8>| Meet {
            most: methods::INVITE_USES as usize,
            note,
            tells: false,
            // No node is behind it: what is to be said is said in the note.
            ..Meet::of(place.number, place.secret, key.clone(), 0)
        };
        let gardens = &self.device.gardens;
        let given = self.device.codes.iter();
        let given: Vec<_> = given
            .filter(|(garden, given)| gardens.contains_key(*garden) && given.until > now())
            .map(|(_, given)| given.clone())
            .collect();
        let mut meets = Vec::new();
        for code::Given { code, invite, .. } in given {
            let Some(read) = code::Code::read(&code) else {
                continue;
            };
            let place = *self.places.entry(code).or_insert_with(|| read.place());
            meets.push(meet(place, invite.into_bytes()));
        }
        if let Some(place) = self.looking_for {
            if meets.iter().all(|m| m.chain_id != place.number) {
                meets.push(meet(place, Vec::new()));
            }
        }
        meets
    }

    /// Be met by the phones of every chain this one keeps.
    fn go_wide(&mut self, key: &budlum_core::crypto::primitives::KeyPair) {
        let mut meets = Vec::new();
        for (chain_id, kept) in &self.gardens {
            let dir = nodes::garden_dir(&self.data_dir, *chain_id);
            let Some(secret) = methods::garden_key(&dir) else {
                continue;
            };
            meets.push(Meet {
                known: peers::invited(&dir).1,
                ..Meet::of(*chain_id, secret, key.clone(), kept.node.spec.first_port)
            });
        }
        let season = commons::Season::at(now());
        if let (Some(chain_id), Some(season)) = (self.testnet_chain(), season) {
            if season.chain_id() == chain_id {
                meets.push(Meet {
                    most: commons::LINKS * 2,
                    tells: false,
                    ..Meet::of(chain_id, season.place(), key.clone(), nodes::TESTNET_PORTS)
                });
            }
        }
        meets.extend(self.code_meets(key));
        if meets.is_empty() || self.meeting.first.is_empty() {
            self.leave_wide(true);
            return;
        }
        // A code that is over is answered no more.
        let over: Vec<u64> = self.met.keys().copied().collect();
        for number in over {
            if code::is_meeting(number) && meets.iter().all(|m| m.chain_id != number) {
                self.unmeet(number);
            }
        }
        if self.wide.is_none() {
            let dir = self.data_dir.join("wide");
            // Whoever is met is let in at once, not at the next look.
            let ring = self.ring.clone();
            let bell = Box::new(move || ring.ring());
            match Wide::start(dir, &self.meeting, self.dns.clone(), bell) {
                Ok(wide) => self.wide = Some(Arc::new(wide)),
                Err(e) => tracing::warn!("Not in the open network: {e}"),
            }
        }
        let Some(wide) = &self.wide else { return };
        for meet in meets {
            if let std::collections::btree_map::Entry::Vacant(new) = self.met.entry(meet.chain_id) {
                self.meetings += 1;
                new.insert(self.meetings);
                wide.meet(meet);
            }
        }
        self.meet_out(key);
    }

    /// Where this phone stands in the testnet it serves.
    fn testnet_step(&self) -> &'static str {
        if self.network.open() {
            self.step.code()
        } else if self.paused.is_some() {
            "paused"
        } else {
            self.commons.step.code()
        }
    }

    /// This phone's own choices, as a call about `garden` reads them.
    fn view(&self, garden: &str) -> methods::View {
        let entry = self.device.gardens.get(garden);
        methods::View {
            garden: garden.to_string(),
            blocked: self.device.blocked.iter().cloned().collect(),
            chats: self.device.chats.clone(),
            data_dir: self.data_dir.clone(),
            garden_dir: entry
                .map(|e| self.data_dir.join(&e.dir))
                .unwrap_or_default(),
            seat: entry.and_then(|e| e.seat).unwrap_or_default(),
            quota_bytes: self.device.quota_bytes,
            place: self.wide.as_ref().and_then(|wide| wide.seen().place),
        }
    }
}

/// Where a page's uploads arrive, before it says which garden they are for,
/// and how long one waits there.
const UPLOADS: &str = "uploads";
const UPLOAD_WAITS: Duration = Duration::from_secs(2 * 60 * 60);

/// The uploads nobody came for are gone.
fn sweep_uploads(dir: &std::path::Path) {
    let old = |entry: &std::fs::DirEntry| {
        let came = entry.metadata().and_then(|m| m.modified()).ok();
        came.and_then(|at| at.elapsed().ok())
            .is_some_and(|age| age > UPLOAD_WAITS)
    };
    let entries = std::fs::read_dir(dir).into_iter().flatten().flatten();
    for entry in entries.filter(old) {
        let _ = std::fs::remove_file(entry.path());
    }
}

/// What rings the phone: the app's own notification, unless the user muted
/// that chat here, or that garden when everybody in it was told.
fn bell(host: Option<Arc<dyn AppHost>>, data_dir: PathBuf) -> life::Bell {
    Arc::new(move |notice| {
        let device = Device::load(&data_dir);
        let mut marks = notice.names.iter().filter_map(|n| device.chats.get(n));
        let muted = marks.any(|marks| marks.muted_until > now());
        let from = match device.gardens.get(&notice.session) {
            Some(garden) => format!("{} \u{b7} {}", notice.from, garden.name),
            None => notice.from,
        };
        if let (Some(host), false) = (&host, muted) {
            host.notify(notice.session, notice.who, from, notice.kind, notice.text);
        }
    })
}

trait CloneKeys {
    fn clone_keys(&self) -> ValidatorKeys;
}

impl CloneKeys for ValidatorKeys {
    fn clone_keys(&self) -> ValidatorKeys {
        ValidatorKeys {
            sig_key: self.sig_key.clone(),
            lane_seed: self.lane_seed.clone(),
            bls_key: self.bls_key.clone(),
        }
    }
}

/// The symbols the page asks for, of an object or of a message.
fn film_of(life: &Life, of: &str, which: &str) -> Option<Content> {
    let (total, symbols) = match which.split_once(':') {
        Some((message, from)) => life.message_symbols(of, message, from.parse().ok()?)?,
        None => {
            soil::parse32(of)?;
            let path = life.open_object(of).ok()?;
            let mut file = std::fs::File::open(path).ok()?;
            film::symbols(&mut file, which.parse().ok()?).ok()?
        }
    };
    Some(Content::Bytes(film::strip(total, &symbols)))
}

/// What the page asks for by a path, of one garden.
fn content_of(life: &Life, path: &str) -> Result<Content, String> {
    let gone = || "gone".to_string();
    let mut parts = path.split('/');
    match (parts.next(), parts.next(), parts.next(), parts.next()) {
        (Some("object"), Some(object), None, None)
            if object.len() == 64 && soil::parse32(object).is_some() =>
        {
            life.open_object(object)
                .map(Content::File)
                .map_err(|e| e.code().to_string())
        }
        (Some("chat"), Some(session), Some(message), None) => {
            if let Some(opened) = life.open_attached(session, message) {
                return opened.map(Content::File).map_err(|e| e.code().to_string());
            }
            life.message_body(session, message)
                .map(|(_, body)| Content::Bytes(body))
                .ok_or_else(gone)
        }
        // The QR symbols something travels as: `film/<object>/<from>` and
        // `film/<session>/<message>:<from>`.
        (Some("film"), Some(of), Some(which), None) => film_of(life, of, which).ok_or_else(gone),
        _ => Err(gone()),
    }
}

impl Handler for Shared {
    fn version(&self) -> String {
        self.version.clone()
    }

    fn content(&self, path: &str) -> listener::ContentFuture<'_> {
        let path = path.to_string();
        let lives = self.lives();
        Box::pin(async move {
            // A name says what it is and not where: whichever garden has it
            // answers, and one that has not says so at once.
            tokio::task::spawn_blocking(move || {
                let mut why = "gone".to_string();
                for life in &lives {
                    match content_of(life, &path) {
                        Err(code) if code == "gone" => {}
                        Err(code) => why = code,
                        found => return found,
                    }
                }
                Err(if lives.is_empty() {
                    "no_garden".to_string()
                } else {
                    why
                })
            })
            .await
            .unwrap_or_else(|_| Err("away".to_string()))
        })
    }

    fn now(&self, page: u64, said: &[u8]) {
        let Some(([kind, chain @ ..], body)) = said.split_first_chunk::<9>() else {
            return;
        };
        let garden = format!("0x{}", hex::encode(chain));
        let lives = self.lives();
        if let Some(life) = lives.iter().find(|life| life.garden() == garden) {
            let says = || life.now_said(*kind, body);
            self.player.says(page, &garden, *kind, says);
        }
    }

    fn nows(&self) -> Option<broadcast::Receiver<Arc<Vec<u8>>>> {
        Some(self.pages.subscribe())
    }

    fn public(&self, method: &str, params: Value) -> listener::CallFuture<'_> {
        let method = method.to_string();
        Box::pin(async move {
            if !out::PUBLIC.contains(&method.as_str()) {
                return Err(methods::refuse("unknown_method", method));
            }
            self.answer(method, params, false).await
        })
    }

    fn now_over(&self, page: u64) {
        let lives = self.lives();
        self.player.over(page, |garden| {
            for life in lives.iter().filter(|life| life.garden() == garden) {
                life.now_over();
            }
        });
    }

    fn upload(&self) -> Option<(String, PathBuf)> {
        if self.lives().is_empty() {
            return None;
        }
        let dir = self.data_dir.join(UPLOADS);
        std::fs::create_dir_all(&dir).ok()?;
        sweep_uploads(&dir);
        let name: String = nodes::fresh_key().ok()?.chars().take(32).collect();
        let path = dir.join(&name);
        Some((name, path))
    }

    fn call(&self, method: &str, params: Value) -> listener::CallFuture<'_> {
        let method = method.to_string();
        Box::pin(async move {
            // The page waits for the user no longer.
            if method == "confirm.stop" {
                if self.yes().forget() {
                    self.settled();
                }
                return Ok(json!({}));
            }
            let checked = self.confirmed(&method, &params)?;
            self.answer(method, params, checked).await
        })
    }
}

impl Shared {
    /// Answer what the page asks, or the app itself. `checked` is whether the
    /// phone could check who confirmed it, where that was needed.
    fn answer(&self, method: String, mut params: Value, checked: bool) -> listener::CallFuture<'_> {
        Box::pin(async move {
            // Which garden it is about: the one it names, or the last opened.
            let named = params.get("garden").and_then(Value::as_str);
            let named = named.map(str::to_string);
            if method == "garden.leave" {
                let id = params.get("chain_id").and_then(Value::as_str);
                return self.leave(id.map(str::to_string)).await;
            }
            // A short code first becomes the invite it stands for.
            if method == "garden.join" {
                let said = params.get("invite").and_then(Value::as_str);
                if let Some(code) = said.and_then(code::Code::read) {
                    params["invite"] = json!(self.invite_of(code).await?);
                }
            }
            let invites = method == "garden.invite";
            // The app's own state is held only to read it: a call that waits
            // for a block or for another phone waits without it.
            let (life, key, view, garden) = {
                let mut guard = self.inner.lock().await;
                let inner = &mut *guard;
                if method == "wallet.words" {
                    let words = wallet_words(&inner.data_dir, &inner.secret)
                        .map_err(|e| methods::refuse("storage", e))?;
                    return Ok(
                        json!({ "words": words.split_whitespace().collect::<Vec<_>>(), "checked": checked }),
                    );
                }
                if method == "wallet.restore" {
                    let words: Vec<String> = params
                        .get("words")
                        .and_then(Value::as_array)
                        .map(|w| {
                            w.iter()
                                .filter_map(Value::as_str)
                                .map(str::to_string)
                                .collect()
                        })
                        .unwrap_or_default();
                    restore_wallet(inner, &words).map_err(|e| methods::refuse("bad_words", e))?;
                    inner.wishes().is_another();
                    drop(guard);
                    self.restart_all().await?;
                    return Ok(json!({ "restored": true }));
                }
                let key = inner
                    .keys()
                    .map_err(|e| methods::refuse("storage", e))?
                    .sig_key
                    .clone();
                if method == "wallet" || method == "wallet.send" {
                    let node = inner.testnet.as_ref().map(|n| n.rpc.clone());
                    let chain_id = inner.testnet_chain().unwrap_or(inner.network.chain_id);
                    drop(guard);
                    return methods::wallet_call(node, &key, chain_id, &method, &params).await;
                }
                // What stands on the land, and what this user is there.
                if out::is_about_it(&method) {
                    let asked = out::Asked {
                        method,
                        params,
                        out: inner.out.clone(),
                        wishes: inner.wishes(),
                        seen: inner.seen(),
                        gardens: inner
                            .lived()
                            .into_iter()
                            .map(|(_, life, ..)| life)
                            .collect(),
                        me: key.public_key_bytes(),
                    };
                    drop(guard);
                    return tokio::task::spawn_blocking(move || out::answer(&asked))
                        .await
                        .map_err(lost)?;
                }
                // The testnet is no garden: its blocks are all there is of it.
                if method == "node" && named.as_deref() == Some("budlum") {
                    let node = inner.testnet.as_ref().map(|n| n.rpc.clone());
                    let kept = inner.blocks.clone();
                    drop(guard);
                    return Ok(blocks::of_testnet(node, kept).await);
                }
                if method == "scan" {
                    let node = inner.testnet.as_ref().map(|n| n.rpc.clone());
                    drop(guard);
                    let what = params.get("what").and_then(Value::as_str);
                    let what: String = what.unwrap_or_default().chars().take(80).collect();
                    return Ok(blocks::find_in_testnet(node, what).await);
                }
                // Which garden a chat is in: a notification opens the page at
                // one of any garden, at what everybody in one says, or while
                // somebody calls.
                if method == "chat.where" {
                    let what = params.get("session").and_then(Value::as_str);
                    let what = what.unwrap_or_default();
                    if inner.device.gardens.contains_key(what) {
                        return Ok(json!({ "chain_id": what, "group": true, "ring": null }));
                    }
                    let gardens = inner.lived().into_iter().map(|(_, life, ..)| life);
                    let out = inner.out.iter().map(|out| out.life.clone());
                    let found = gardens.chain(out).find_map(|life| {
                        let (talk, ring) = life.has_chat(what)?;
                        Some((life.garden().to_string(), talk, ring))
                    });
                    let (id, talk, ring) = found.map_or((None, false, None), |(id, talk, ring)| {
                        (Some(id), talk, ring)
                    });
                    return Ok(json!({ "chain_id": id, "group": talk, "ring": ring }));
                }
                let garden = named
                    .or_else(|| inner.device.current.clone())
                    .unwrap_or_default();
                let kept = inner.kept_now();
                let life = inner.life(&garden).cloned();
                let lives: Vec<Arc<Life>> = inner
                    .lived()
                    .into_iter()
                    .map(|(_, life, ..)| life)
                    .collect();
                let ended = inner
                    .open_id()
                    .and_then(|id| inner.gardens.get(&id))
                    .is_some_and(|k| !k.node.is_running());
                let step = inner.testnet_step().to_string();
                let seen = inner.wide.as_ref().map(|w| w.seen());
                let retry_at = match inner.step {
                    TestnetStep::WaitingFaucet { retry_at } => Some(retry_at),
                    _ => None,
                };
                let land = inner.out.as_ref().map_or(Value::Null, |out| {
                    json!({
                        "chain_id": format!("0x{:016x}", out.chain),
                        "month": out.month,
                        "read": out.open.land.height(),
                        "news": out.life.news(&inner.device.chats),
                    })
                });
                // The one it serves, also between two starts of its node.
                let testnet_chain = if inner.network.open() {
                    inner.network.chain_id
                } else {
                    commons::Season::at(now()).map_or(0, |s| s.chain_id())
                };
                let mut ctx = methods::Ctx {
                    data_dir: &inner.data_dir,
                    device: &mut inner.device,
                    key: &key,
                    life: life.as_ref(),
                    lives: &lives,
                    kept: &kept,
                    testnet_runs: inner.testnet.is_some(),
                    testnet_step: &step,
                    testnet_retry_at: retry_at,
                    testnet_seen: (!inner.network.open()).then_some(&inner.commons),
                    version: &inner.version,
                    testnet_chain,
                };
                if let Some(answer) = methods::device_call(&mut ctx, &method, &params) {
                    let (mut answer, effect) = answer?;
                    if method == "status" {
                        if let Some(map) = answer.as_object_mut() {
                            map.insert("paused".into(), json!(inner.paused));
                            map.insert(
                                "trouble".into(),
                                json!(ended.then(trouble::last).flatten()),
                            );
                            // The land all wallets of the testnet share, for
                            // an app that can go out on it. What is said there
                            // is news as in a garden.
                            map.insert("land".into(), land);
                            // How far this phone sees into the open network.
                            map.insert(
                                "wide".into(),
                                json!(seen.map(|s| json!({
                                    "around": s.around,
                                    "relays": s.relays,
                                    "reachable": s.reachable,
                                }))),
                            );
                        }
                    }
                    drop(guard);
                    self.apply(effect, &garden).await?;
                    return Ok(answer);
                }
                let life = life.ok_or_else(|| methods::refuse("no_garden", "it does not run"))?;
                // Out on the land people talk with each other, and there is no
                // garden around them.
                if life.open().is_some() && !methods::is_between_people(&method) {
                    return Err(methods::refuse("no_garden", method));
                }
                life.asked();
                let view = inner.view(&garden);
                (life, key, view, garden)
            };
            let (mut answer, effect) = tokio::task::spawn_blocking(move || {
                methods::garden_call(&life, &key, &view, &method, &params)
            })
            .await
            .map_err(lost)??;
            self.apply(effect, &garden).await?;
            if invites {
                self.with_code(&garden, &mut answer).await?;
            }
            Ok(answer)
        })
    }
}

impl Shared {
    /// Give the invite to `garden` in `answer` its short code.
    async fn with_code(&self, garden: &str, answer: &mut Value) -> Result<(), methods::Refusal> {
        let garden = garden.to_string();
        let invite = answer.get("invite").and_then(Value::as_str);
        let (Some(invite), Some(shared)) = (invite.map(str::to_string), self.me.upgrade()) else {
            return Ok(());
        };
        let given = tokio::task::spawn_blocking(move || {
            let mut inner = shared.inner.blocking_lock();
            inner.give_code(&garden, &invite)
        })
        .await
        .map_err(lost)?;
        // None where no open network is there to meet in.
        answer["code"] = json!(given.as_ref().map(|given| &given.code));
        if let Some(given) = given {
            let until = answer.get("expires_at").and_then(Value::as_u64);
            answer["expires_at"] = json!(until.unwrap_or(u64::MAX).min(given.until));
        }
        Ok(())
    }

    /// The wallet changed: every node starts again with the new key.
    async fn restart_all(&self) -> Result<(), methods::Refusal> {
        let Some(shared) = self.me.upgrade() else {
            return Ok(());
        };
        tokio::task::spawn_blocking(move || {
            let mut inner = shared.inner.blocking_lock();
            inner.close_gardens();
            inner.close_testnet();
            shared.reconcile(&mut inner)
        })
        .await
        .map_err(lost)?
        .map_err(|e| methods::refuse("start", e))
    }
}

fn empty_inner() -> Inner {
    Inner {
        data_dir: PathBuf::new(),
        secret: Zeroizing::new(String::new()),
        version: String::new(),
        device: Device::fresh(),
        keys: None,
        listener: None,
        testnet: None,
        gardens: BTreeMap::new(),
        events: broadcast::channel(256).0,
        pages: broadcast::channel(1024).0,
        duty: testnet::Duty::default(),
        step: TestnetStep::NotOpen,
        network: NetworkDefinition::default(),
        commons: commons::View::default(),
        blocks: Arc::default(),
        out: None,
        wishes: None,
        claims: None,
        seen: None,
        beginning: false,
        meeting: Meeting::default(),
        dns: Vec::new(),
        wide: None,
        met: BTreeMap::new(),
        meetings: 0,
        places: BTreeMap::new(),
        looking_for: None,
        moved: None,
        ring: Arc::default(),
        host: None,
        paused: None,
    }
}

impl GardenApp {
    /// Let in the page that asked for the app and stays where it is: `digest`
    /// is that of the key it will show. For a computer alone, where the link
    /// comes from the user's browser; on a phone any app can send one.
    ///
    /// # Errors
    ///
    /// When the switch is off or it is no digest.
    pub fn let_in(&self, digest: &str) -> Result<(), GardenError> {
        let start = |detail: &str| GardenError::Start {
            detail: detail.into(),
        };
        if !self.is_on() {
            return Err(start("the switch is off"));
        }
        let mut session = self.shared.session.blocking_lock();
        if session.let_in(digest, std::time::Instant::now()) {
            Ok(())
        } else {
            Err(start("not the digest of a page"))
        }
    }

    /// Cubes that were taken on budlum.xyz, for the testnet's chain. The server
    /// of that site hands them to the app beside it (`garden-node`).
    ///
    /// # Errors
    ///
    /// The refusal's code: `testnet_off` while there is no testnet to bring
    /// them to, and then they are worth keeping.
    pub fn pass(&self, places: &[Value]) -> Result<(), String> {
        let out = self.shared.inner.blocking_lock().out.clone();
        let out = out.ok_or_else(|| "testnet_off".to_string())?;
        let handed = out::hand_on(&out, places);
        handed.map(|_| ()).map_err(|(code, _)| code)
    }

    /// The wallet, the listener and the nodes, as far as they are not there.
    fn open(&self, inner: &mut Inner) -> Result<(), GardenError> {
        inner.keys()?;
        if inner.listener.is_none() {
            let handler: Arc<dyn Handler> = self.shared.clone();
            let session = self.shared.session.clone();
            let events = inner.events.clone();
            let listener = self
                .runtime
                .block_on(listener::start(listener::PORT, session, handler, events))
                .map_err(|e| GardenError::Start {
                    detail: e.to_string(),
                })?;
            inner.listener = Some(listener);
        }
        self.shared.reconcile(inner)
    }
}

#[uniffi::export]
impl GardenApp {
    /// The app over its private directory, with the secret its Keystore
    /// wrapper keeps, and two files that ship beside the code: the public
    /// testnet's definition, and whom to ask first in the open network.
    ///
    /// # Errors
    ///
    /// When the directory or the runtime cannot be made.
    #[uniffi::constructor]
    pub fn new(
        data_dir: String,
        device_secret: String,
        version: String,
        network: String,
        meeting: String,
        host: Box<dyn AppHost>,
    ) -> Result<Arc<Self>, GardenError> {
        if device_secret.len() < 32 {
            return Err(storage("the device secret is too short"));
        }
        trouble::listen();
        let data_dir = PathBuf::from(data_dir);
        std::fs::create_dir_all(&data_dir).map_err(storage)?;
        // A node names every file it keeps; whatever still names one without
        // a directory lands here and not in the system's root.
        std::env::set_current_dir(&data_dir).map_err(storage)?;
        sweep_uploads(&data_dir.join(UPLOADS));
        let device = Device::load(&data_dir);
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .map_err(storage)?;
        let mut inner = empty_inner();
        inner.data_dir.clone_from(&data_dir);
        inner.secret = Zeroizing::new(device_secret);
        inner.version.clone_from(&version);
        inner.device = device;
        inner.network = NetworkDefinition::parse(&network).map_err(storage)?;
        inner.meeting = Meeting::parse(&meeting).map_err(storage)?;
        let host: Arc<dyn AppHost> = Arc::from(host);
        inner.host = Some(host.clone());
        let ring = inner.ring.clone();
        let events = inner.events.clone();
        let pages = inner.pages.clone();
        // On one thread, so that the end of a question never comes after the
        // next one and takes that from the screen. It goes with the app.
        let (asks, asked) = std::sync::mpsc::channel::<Option<Deed>>();
        std::thread::Builder::new()
            .name("garden-asks".into())
            .spawn(move || {
                for deed in asked {
                    // What goes wrong in the app ends one question and not all.
                    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| match deed {
                        Some(deed) => host.authenticate(deed),
                        None => host.settled(),
                    }));
                }
            })
            .map_err(storage)?;
        let shared = Arc::new_cyclic(|me| Shared {
            inner: Mutex::new(inner),
            session: Arc::new(Mutex::new(Session::default())),
            version,
            data_dir,
            lives: std::sync::RwLock::default(),
            yes: std::sync::Mutex::default(),
            asks,
            events,
            pages,
            player: life::Player::default(),
            me: me.clone(),
        });
        let tended = Arc::downgrade(&shared);
        std::thread::Builder::new()
            .name("garden-ways".into())
            .spawn(move || Shared::tend_on(&tended, &ring))
            .map_err(storage)?;
        Ok(Arc::new(Self { shared, runtime }))
    }

    /// The phone is on another network now, whose name servers are `dns`:
    /// it goes into the open network anew from there, and its nodes let go of
    /// what they held in the one before.
    pub fn network_changed(&self, dns: Vec<String>) {
        let moved = Instant::now();
        let mut inner = self.shared.inner.blocking_lock();
        inner.dns = dns.iter().filter_map(|a| a.parse().ok()).collect();
        inner.leave_wide(false);
        let _ = self.shared.reconcile(&mut inner);
        inner.moved = Some(moved);
        inner.ring.ring();
        pulse::stir_all();
    }

    /// Turn everything on: the wallet (made on the first switch), the
    /// listener for the page and the nodes.
    ///
    /// # Errors
    ///
    /// When the wallet, the listener or a node cannot start.
    pub fn switch_on(&self) -> Result<(), GardenError> {
        let mut inner = self.shared.inner.blocking_lock();
        inner.device.switch_on = true;
        inner.device.save(&inner.data_dir).map_err(storage)?;
        self.open(&mut inner)
    }

    /// Bring back what the switch says, after a reboot or when Android took
    /// the app away. The switch stays as its user left it: whoever turned it
    /// off in the meantime has turned it off.
    ///
    /// # Errors
    ///
    /// As for `switch_on`.
    pub fn wake(&self) -> Result<(), GardenError> {
        let mut inner = self.shared.inner.blocking_lock();
        if !inner.device.switch_on {
            return Ok(());
        }
        self.open(&mut inner)
    }

    /// Turn everything off: the listener closes, the page's pairing is
    /// forgotten and every node stops.
    pub fn switch_off(&self) {
        let mut inner = self.shared.inner.blocking_lock();
        inner.device.switch_on = false;
        let _ = inner.device.save(&inner.data_dir);
        if let Some(mut l) = inner.listener.take() {
            l.stop();
        }
        self.shared.session.blocking_lock().forget();
        let _ = self.shared.reconcile(&mut inner);
    }

    /// What the user is asked to confirm now, if anything.
    pub fn asked(&self) -> Option<Deed> {
        self.shared.yes().asked(now())
    }

    /// The user confirmed it in Android's own window; `no_lock` when the
    /// phone has no screen lock and nothing could be checked. The page that
    /// waits is told, and has a minute to come back with its call.
    pub fn authenticated(&self, no_lock: bool) {
        let answered = self.shared.yes().give(no_lock, now());
        self.shared.answered(answered);
    }

    /// The user does not want what was asked. The page that waits is told.
    pub fn declined(&self) {
        let answered = self.shared.yes().refuse(now());
        self.shared.answered(answered);
    }

    /// Pause every node for `reason` (`battery`, `heat`, `metered`, `user`),
    /// keeping the data and the page's listener; `None` resumes.
    pub fn set_paused(&self, reason: Option<String>) {
        let mut inner = self.shared.inner.blocking_lock();
        if inner.paused == reason {
            return;
        }
        inner.paused = reason;
        let _ = self.shared.reconcile(&mut inner);
    }

    /// Why the nodes are paused, if they are.
    pub fn paused(&self) -> Option<String> {
        self.shared.inner.blocking_lock().paused.clone()
    }

    /// The garden that is open and whoever is in it, for the app's screen and
    /// its notifications. It waits for no node.
    pub fn shown(&self) -> Shown {
        let people: Vec<(String, bool)> = self
            .shared
            .lives()
            .iter()
            .flat_map(|life| life.people())
            .collect();
        let here: BTreeSet<&String> = people
            .iter()
            .filter_map(|(address, here)| here.then_some(address))
            .collect();
        let device = Device::load(&self.shared.data_dir);
        let budlum = Group {
            id: BUDLUM.to_string(),
            name: "Budlum".to_string(),
            validates: device.testnet,
        };
        Shown {
            look: device.theme.unwrap_or_default(),
            // Each life names its own user first.
            me: people.first().map(|one| one.0.clone()).unwrap_or_default(),
            here: u32::try_from(here.len()).unwrap_or(u32::MAX),
            groups: device
                .gardens
                .into_values()
                .map(|g| Group {
                    id: g.chain_id,
                    name: g.name,
                    validates: g.serve,
                })
                .chain(std::iter::once(budlum))
                .collect(),
        }
    }

    /// Make this phone a validator of a group, or of Budlum itself, or none
    /// of it any longer. Whoever holds the phone says so, and is not asked
    /// again. Blocks while nodes start and stop. Says in a word why it is not
    /// so, when it is not: `too_many`, `exiting`, or what else went wrong.
    pub fn validate(&self, id: String, on: bool) -> Option<String> {
        let (method, params) = match (id == BUDLUM, on) {
            (true, true) => ("testnet.set", json!({ "serve": true })),
            (true, false) => ("testnet.exit", json!({})),
            (false, on) => ("garden.serve", json!({ "chain_id": id, "serve": on })),
        };
        self.runtime
            .block_on(self.shared.answer(method.to_string(), params, true))
            .err()
            .map(|(code, _)| code)
    }

    /// Whether storage should run only on an unmetered network.
    pub fn wifi_only(&self) -> bool {
        self.shared.inner.blocking_lock().device.wifi_only
    }

    /// Whether the switch is on.
    pub fn is_on(&self) -> bool {
        self.shared.inner.blocking_lock().device.switch_on
    }

    /// Whether to start again after a reboot: the switch was on and the
    /// setting allows it.
    pub fn start_on_boot(&self) -> bool {
        let inner = self.shared.inner.blocking_lock();
        inner.device.switch_on && inner.device.start_on_boot
    }

    /// Pair a page: a new secret of its own, returned only inside the
    /// fragment of the page's address. The pages that are in stay in.
    ///
    /// # Errors
    ///
    /// When the switch is off or no secret can be made.
    pub fn pair(&self) -> Result<String, GardenError> {
        if !self.is_on() {
            return Err(GardenError::Start {
                detail: "the switch is off".into(),
            });
        }
        let secret = self
            .shared
            .session
            .blocking_lock()
            .pair()
            .map_err(storage)?;
        Ok(format!("{PAIRED_URL}{secret}"))
    }

    /// One step of the testnet duty; the app's service calls it every minute
    /// while the switch is on. The status code
    /// the notification shows.
    pub fn tick(&self) -> String {
        let shared = self.shared.clone();
        let shared_after = shared.clone();
        // A node that stopped on its own is started again.
        {
            let mut inner = shared.inner.blocking_lock();
            if inner.device.switch_on {
                let _ = shared.reconcile(&mut inner);
            }
        }
        let (status, stop_testnet) = self.runtime.block_on(async move {
            let mut guard = shared.inner.lock().await;
            let inner = &mut *guard;
            if !inner.device.switch_on {
                return ("off".to_string(), false);
            }
            if !inner.network.open() {
                // The phones' own testnet has a thread that looks after it.
                return (inner.testnet_step().to_string(), false);
            }
            let serve = inner.device.testnet;
            let pending_exit = inner.device.testnet_exit_pending;
            let endpoints = inner.network.open();
            let keys = match inner.keys() {
                Ok(k) => k.clone_keys(),
                Err(_) => return ("error".to_string(), false),
            };
            let host = inner.host.clone();
            let mut io = testnet::NodeIo {
                node: inner.testnet.as_ref(),
                keys: &keys,
                chain_id: inner.network.chain_id,
                faucet: inner.network.faucet.as_deref(),
                host: host.as_deref(),
            };
            if !serve && !pending_exit {
                // Exiting was completed previously, or this phone never joined.
                // Keep the proved terminal state instead of polling a stopped node.
                inner.step = TestnetStep::Exited;
            } else {
                inner.step =
                    testnet::advance(&mut io, &mut inner.duty, endpoints, serve, now()).await;
            }
            if serve
                && !inner.device.testnet_joined
                && matches!(
                    inner.step,
                    TestnetStep::Registering
                        | TestnetStep::Validator
                        | TestnetStep::Suspended
                        | TestnetStep::Exiting
                )
            {
                let mut joined = inner.device.clone();
                joined.testnet_joined = true;
                if joined.save(&inner.data_dir).is_ok() {
                    inner.device = joined;
                }
            }
            let mut stop_testnet = false;
            if pending_exit && inner.step == TestnetStep::Exited {
                let mut stopped = inner.device.clone();
                stopped.testnet_joined = false;
                stopped.testnet_exit_pending = false;
                if stopped.save(&inner.data_dir).is_ok() {
                    inner.device = stopped;
                    stop_testnet = true;
                }
            }
            (inner.step.code().to_string(), stop_testnet)
        });
        if stop_testnet {
            // Stopping a node calls its own runtime's block_on. Do this only
            // after the app runtime's block_on has returned.
            let mut inner = shared_after.inner.blocking_lock();
            let _ = shared_after.reconcile(&mut inner);
        }
        status
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "a-device-secret-held-by-the-keystore-0123";
    /// The definition this build ships: the public testnet is not open yet.
    const NO_TESTNET: &str = include_str!("../../android/app/src/main/assets/testnet.json");

    struct TestHost;
    impl AppHost for TestHost {
        fn authenticate(&self, _deed: Deed) {}
        fn settled(&self) {}
        fn get(&self, _url: String) -> host::HttpAnswer {
            host::HttpAnswer {
                status: 0,
                body: String::new(),
            }
        }
        fn notify(&self, _: String, _: String, _: String, _: String, _: String) {}
        fn near(&self, _: bool) {}
        fn post(&self, _url: String, _body: String) -> host::HttpAnswer {
            host::HttpAnswer {
                status: 0,
                body: String::new(),
            }
        }
    }

    /// Writes down what it is told of questions, in the order it comes.
    struct Told(std::sync::mpsc::Sender<&'static str>);
    impl AppHost for Told {
        fn authenticate(&self, _deed: Deed) {
            let _ = self.0.send("asked");
        }
        fn settled(&self) {
            let _ = self.0.send("settled");
        }
        fn get(&self, url: String) -> host::HttpAnswer {
            TestHost.get(url)
        }
        fn notify(&self, _: String, _: String, _: String, _: String, _: String) {}
        fn near(&self, _: bool) {}
        fn post(&self, url: String, body: String) -> host::HttpAnswer {
            TestHost.post(url, body)
        }
    }

    /// The end of a question is told before the next one, however fast they
    /// follow each other: it would take that from the screen.
    #[test]
    fn garden_questions_are_told_in_their_order() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let (tell, told) = std::sync::mpsc::channel();
        let Ok(app) = GardenApp::new(
            dir.display().to_string(),
            SECRET.into(),
            "1.0.0".into(),
            NO_TESTNET.into(),
            "{}".into(),
            Box::new(Told(tell)),
        ) else {
            panic!("app")
        };
        for _ in 0..200 {
            assert!(app.shared.confirmed("wallet.words", &json!({})).is_err());
            app.authenticated(false);
            assert_eq!(
                app.shared.confirmed("wallet.words", &json!({})).ok(),
                Some(true)
            );
        }
        // The one who tells goes with the app.
        drop(app);
        let all: Vec<_> = told.iter().collect();
        assert_eq!(all.len(), 400);
        assert!(all.chunks(2).all(|two| two == ["asked", "settled"]));
    }

    #[test]
    fn garden_exit_pending_survives_reload_and_keeps_the_read_node() {
        let mut device = Device::fresh();
        device.testnet = false;
        device.testnet_joined = true;
        device.testnet_exit_pending = true;
        let encoded = serde_json::to_vec(&device).unwrap();
        let reloaded: Device = serde_json::from_slice(&encoded).unwrap();
        assert!(reloaded.testnet_joined);
        assert!(reloaded.testnet_exit_pending);
        assert!(testnet_wanted(&reloaded));

        // Older device files acquire the new exit flag as false.
        let mut legacy = serde_json::to_value(Device::fresh()).unwrap();
        legacy
            .as_object_mut()
            .unwrap()
            .remove("testnet_exit_pending");
        legacy.as_object_mut().unwrap().remove("testnet_joined");
        let legacy: Device = serde_json::from_value(legacy).unwrap();
        assert!(!legacy.testnet_joined);
        assert!(!legacy.testnet_exit_pending);
    }

    #[test]
    fn garden_wallet_is_created_without_password() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        // No password is asked: the words are made with an empty one and
        // sealed under the phone's own secret.
        let words = wallet_words(&dir, SECRET)
            .ok()
            .map(|w| w.to_string())
            .unwrap_or_default();
        assert_eq!(words.split_whitespace().count(), 24);
        let again = wallet_words(&dir, SECRET)
            .ok()
            .map(|w| w.to_string())
            .unwrap_or_default();
        assert_eq!(words, again, "the same wallet on every start");
        let restored = budlum_wallet_core::wallet_v3::WalletV3::from_mnemonic(&words, "")
            .ok()
            .map(|w| w.mnemonic().to_string());
        assert_eq!(restored.as_deref(), Some(words.as_str()));
        // The file holds no plain words.
        let on_disk = std::fs::read_to_string(dir.join("wallet.sealed")).unwrap_or_default();
        assert!(!on_disk.contains(words.split_whitespace().next().unwrap_or("-")));
        assert!(wallet_words(&dir, "another-secret-that-is-long-enough-000").is_err());
    }

    #[test]
    fn garden_switch_off_serves_nothing() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let Ok(app) = GardenApp::new(
            dir.display().to_string(),
            SECRET.into(),
            "1.0.0".into(),
            NO_TESTNET.into(),
            "{}".into(),
            Box::new(TestHost),
        ) else {
            panic!("app")
        };
        // Off: nothing listens.
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_err());
        assert!(app.pair().is_err(), "no pairing while off");
        let digest = "A".repeat(43);
        assert!(app.let_in(&digest).is_err(), "nobody is let in while off");
        assert!(app.switch_on().is_ok());
        assert!(app.is_on());
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_ok());
        let paired = app.pair().unwrap_or_default();
        assert!(paired.starts_with(PAIRED_URL));
        assert!(app.let_in(&digest).is_ok() && app.let_in("a page").is_err());
        app.switch_off();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(!app.is_on());
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_err());
        let inner = app.shared.inner.blocking_lock();
        assert!(inner.gardens.is_empty() && inner.testnet.is_none() && inner.listener.is_none());
        drop(inner);
        assert!(
            !app.start_on_boot(),
            "a phone switched off stays off after a reboot"
        );
        // A service that Android brings back late turns nothing on again.
        assert!(app.wake().is_ok());
        assert!(!app.is_on());
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_err());
        // Left on, it is there again when the app comes back.
        assert!(app.switch_on().is_ok());
        let held = app.shared.inner.blocking_lock().listener.take();
        assert!(held.is_some_and(|mut l| {
            l.stop();
            true
        }));
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(app.wake().is_ok());
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_ok());
        app.switch_off();
    }

    /// The app shows every group the phone is in, and Budlum behind them, and
    /// whoever holds the phone says there what it validates.
    #[test]
    fn garden_app_shows_every_group_and_switches_each() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let Ok(app) = GardenApp::new(
            dir.display().to_string(),
            SECRET.into(),
            "1.0.0".into(),
            NO_TESTNET.into(),
            "{}".into(),
            Box::new(TestHost),
        ) else {
            panic!("app")
        };
        for name in ["Kiraz Soka\u{11f}\u{131}", "At\u{f6}lye"] {
            let found = app.shared.answer(
                "garden.found".into(),
                json!({ "name": name, "language": "tr" }),
                true,
            );
            assert!(app.runtime.block_on(found).is_ok(), "{name}");
        }
        let names = |app: &GardenApp| -> Vec<(String, bool)> {
            let groups = app.shown().groups.into_iter();
            groups.map(|g| (g.name, g.validates)).collect()
        };
        let all = names(&app);
        assert_eq!(all.len(), 3);
        assert_eq!(all[2].0, "Budlum");
        let first = app.shown().groups[0].clone();
        assert!(first.validates, "a garden of one's own is validated");
        assert_eq!(app.validate(first.id.clone(), false), None);
        assert_eq!(names(&app)[0], (first.name.clone(), false));
        assert_eq!(app.validate(first.id, true), None);
        assert_eq!(names(&app)[0], (first.name, true));
        for on in [false, true] {
            assert_eq!(app.validate(BUDLUM.into(), on), None);
            assert_eq!(names(&app)[2], ("Budlum".to_string(), on));
        }
        let nowhere = app.validate("0x1".into(), true);
        assert_eq!(nowhere.as_deref(), Some("no_garden"));
        assert_eq!(app.shown().here, 0, "nobody is here while it is off");
    }

    #[test]
    fn garden_names_no_fixed_server() {
        // The build carries no testnet endpoint and no faucet until the
        // public testnet opens; gardens find peers from invites and mDNS.
        let def = NetworkDefinition::parse(NO_TESTNET).unwrap_or_default();
        assert_eq!(def.chain_id, 45261);
        assert!(def.bootnodes.is_empty() && def.faucet.is_none() && def.rpc.is_empty());
        for source in [
            include_str!("lib.rs"),
            include_str!("code.rs"),
            include_str!("commons.rs"),
            include_str!("ways.rs"),
            include_str!("wide/mod.rs"),
            include_str!("wide/host.rs"),
            include_str!("wide/session.rs"),
            include_str!("wide/greeting.rs"),
            include_str!("wide/streams.rs"),
            include_str!("methods.rs"),
            include_str!("nodes.rs"),
            include_str!("life.rs"),
            include_str!("soil.rs"),
            include_str!("peers.rs"),
            include_str!("rpc.rs"),
            include_str!("testnet.rs"),
            include_str!("device.rs"),
            include_str!("host.rs"),
            include_str!("yes.rs"),
        ] {
            for (at, _) in source.match_indices("://") {
                let tail = &source[at + 3..];
                let host: String = tail
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
                    .collect();
                assert!(
                    host == "budlum.com" || host == "127.0.0.1" || host.is_empty(),
                    "a fixed server: {host}"
                );
            }
        }
    }
}
