//! The testnet the phones carry themselves.
//!
//! Nobody keeps a server for it and nobody opens it. It is a chain with a
//! garden's rules whose door stands open: its genesis is the same on every
//! phone, and the one member it names is a key everybody has ([`door`]).
//! The phone meets the others in the open network ([`crate::wide`]), copies
//! their chain, signs itself an invite with that key, and from the next block
//! on it is one of the chain's validators.
//!
//! * **The first one.** A phone that finds nobody begins the chain: for two
//!   blocks it is the door itself, gives the phone something to try things
//!   with and lets it in. No node is the door after that.
//! * **Two first ones.** Phones that began apart hold two chains. When they
//!   meet, the nodes keep the longer one, and whoever is not in it signs
//!   itself in there. Of two that are as long, one of the phones makes its
//!   own a block longer.
//! * **A month.** Phones are lost and sold, and a validator that is never
//!   there again still has its turn. Every month begins with a new genesis
//!   and with the phones that are there.
//! * **What it is worth.** Nothing. Its BUD is there to try things with, and
//!   every phone is given some from an account anybody can open.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use budlum_core::core::address::Address;
use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::core::transaction::{Transaction, TransactionType};
use budlum_core::crypto::primitives::{KeyPair, ValidatorKeys};
use budlum_core::garden::invite::GardenInvite;
use budlum_core::garden::GardenGenesis;
use budlum_core::tokenomics::BUD_UNIT;
use budlum_core::validators::ValidatorTx;
use serde_json::{json, Value};

use crate::nodes::{self, Network, Spec};
use crate::rpc::Rpc;
use crate::soil::number;
use crate::wide::Far;

/// How many phones this one holds a way to: a chain needs a few neighbours
/// and not everybody.
pub const LINKS: usize = 6;
/// How long a phone looks for the others before it begins by itself, once it
/// is in the open network, and when it cannot get there.
const LOOK: Duration = Duration::from_secs(45);
const LOOK_OFFLINE: Duration = Duration::from_secs(25);
/// How long a chain somebody told of may take to come.
const COPY: Duration = Duration::from_secs(150);
/// How often one thing is asked of the chain again.
const AGAIN: Duration = Duration::from_secs(12);
/// What a phone is given to try things with, and what there is to give.
const GRANT: u64 = 1_000 * BUD_UNIT;
const PURSE: u64 = 50_000_000 * BUD_UNIT;
/// How long a phone waits before it is given more.
const GRANT_AGAIN: u64 = 24 * 60 * 60;
/// The most the testnet may take of a phone's storage. Everybody can write
/// into it, and nobody's phone is to be filled by it.
pub const MOST_BYTES: u64 = 192 << 20;
/// How long the invite stands a phone signs itself.
const INVITE_SECS: u64 = 60 * 60;
/// How long two chains may stand beside each other before one is made longer,
/// and how long a phone that nobody hears waits to be let go.
const APART: Duration = Duration::from_secs(30);

/// Where this phone stands in the testnet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Step {
    /// It does not serve it.
    #[default]
    Off,
    /// It looks for the other phones.
    Looking,
    /// It copies the chain, or its entry waits for a block.
    Joining,
    /// It is one of the validators.
    Validator,
    /// Its leaving waits for a block.
    Leaving,
    /// The testnet has taken what space it may until the month is over.
    Full,
}

impl Step {
    /// The code the page and the notification have words for.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::Looking => "looking",
            Self::Joining => "joining",
            Self::Validator => "validator",
            Self::Leaving => "exiting",
            Self::Full => "full",
        }
    }
}

/// What the page is shown of it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct View {
    pub step: Step,
    pub height: Option<u64>,
    /// The phones among its validators, and how many of them are here.
    pub members: usize,
    pub here: usize,
    /// The month, as `2026-12`.
    pub month: String,
}

/// The key in the genesis. It is written here for everybody to read, and
/// opens nothing but the door.
///
/// # Panics
///
/// Never: the derivation is refused for no input.
#[must_use]
pub fn door() -> Option<ValidatorKeys> {
    budlum_core::garden::identity::phone_keys("the door of the phones' testnet stands open").ok()
}

/// How many of `members` are phones: all but the door.
#[must_use]
pub fn phones(members: &[[u8; 32]]) -> usize {
    let gate = door().map(|d| d.sig_key.public_key_bytes());
    members.iter().filter(|m| Some(**m) != gate).count()
}

/// One month of the testnet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Season {
    /// Months since January 1970.
    pub month: u64,
    genesis: GardenGenesis,
}

/// The first second of a month, and the month a second is in.
fn month_start(month: u64) -> u64 {
    let (year, m) = (1970 + month / 12, month % 12);
    let leap = |y: u64| y.is_multiple_of(4) && (!y.is_multiple_of(100) || y.is_multiple_of(400));
    let mut days: u64 = (1970..year).map(|y| if leap(y) { 366 } else { 365 }).sum();
    let lengths = [
        31,
        if leap(year) { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    days += lengths.iter().take(m as usize).sum::<u64>();
    days * 24 * 60 * 60
}

fn month_of(unix: u64) -> u64 {
    // An average month is never more than one off.
    let mut month = unix / (2_629_746);
    while month_start(month + 1) <= unix {
        month += 1;
    }
    while month > 0 && month_start(month) > unix {
        month -= 1;
    }
    month
}

impl Season {
    /// The one `unix` is in.
    #[must_use]
    pub fn at(unix: u64) -> Option<Self> {
        let month = month_of(unix);
        let door = door()?.sig_key.public_key_bytes();
        let name = format!("Budlum testnet {}", Self::name_of(month));
        GardenGenesis::new(door, &name, month, month_start(month))
            .ok()
            .map(|genesis| Self { month, genesis })
    }

    fn name_of(month: u64) -> String {
        format!("{:04}-{:02}", 1970 + month / 12, month % 12 + 1)
    }

    /// The month, as `2026-12`.
    #[must_use]
    pub fn name(&self) -> String {
        Self::name_of(self.month)
    }

    #[must_use]
    pub fn chain_id(&self) -> u64 {
        self.genesis.chain_id
    }

    /// What the phones meet under. Everybody can work it out.
    #[must_use]
    pub fn place(&self) -> [u8; 32] {
        hash_fields_bytes(&[b"BDLM_PHONES_TESTNET_V1", &self.genesis.digest()])
    }

    /// What the places on its land are called after: where the phones of one
    /// part of it meet, and where somebody is found.
    #[must_use]
    pub fn land(&self) -> [u8; 32] {
        hash_fields_bytes(&[b"BDLM_PHONES_LAND_V1", &self.genesis.digest()])
    }

    /// Its directory under the app's own.
    #[must_use]
    pub fn dir(&self, data_dir: &Path) -> PathBuf {
        data_dir.join("testnet").join(self.name())
    }

    /// The genesis file of every phone, byte for byte the same.
    fn genesis_file(&self) -> Option<Vec<u8>> {
        let mut config = self.genesis.to_genesis_config();
        config.allocations = vec![(Address::from(self.genesis.founder), PURSE)];
        serde_json::to_vec(&config).ok()
    }

    /// How this phone's node of it starts, with the key file `key_file`, and
    /// takes no word of those in `deny`. Writes the genesis, and removes the
    /// months before.
    ///
    /// # Errors
    ///
    /// When the phone's storage refuses.
    pub fn spec(
        &self,
        data_dir: &Path,
        key_file: PathBuf,
        deny: Vec<String>,
    ) -> Result<Spec, String> {
        let dir = self.dir(data_dir);
        if let Ok(months) = std::fs::read_dir(data_dir.join("testnet")) {
            for old in months.flatten().map(|e| e.path()).filter(|p| *p != dir) {
                let _ = std::fs::remove_dir_all(&old).or_else(|_| std::fs::remove_file(&old));
            }
        }
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let genesis_file = dir.join("genesis.json");
        std::fs::write(&genesis_file, self.genesis_file().ok_or("genesis")?)
            .map_err(|e| e.to_string())?;
        Ok(Spec {
            network: Network::Garden {
                chain_id: self.chain_id(),
                genesis_file,
            },
            dir: dir.join("node"),
            first_port: nodes::TESTNET_PORTS,
            peers: Vec::new(),
            key_file,
            key_env: "BUDLUM_GARDEN_TESTNET_RPC_KEY".into(),
            deny,
            open: true,
        })
    }

    /// The invite a phone signs itself with the door's key.
    fn invite(&self, now: u64) -> Option<GardenInvite> {
        let mut nonce = [0u8; 16];
        getrandom::fill(&mut nonce).ok()?;
        Some(GardenInvite::sign(
            &door()?.sig_key,
            self.chain_id(),
            self.genesis.digest(),
            now + INVITE_SECS,
            1,
            nonce,
            Vec::new(),
        ))
    }

    /// Ask the chain to let the phone with `key` in.
    fn enter(&self, rpc: &Rpc, key: &KeyPair, now: u64) -> Result<(), String> {
        let invite = Box::new(self.invite(now).ok_or("the door's invite")?);
        let join = TransactionType::Validator(ValidatorTx::GardenJoin { invite });
        send(rpc, key, self.chain_id(), join, Address::zero(), 0)
    }
}

/// Whether a phone has a chain at all: what it tells the others of itself.
fn has_chain(note: &[u8]) -> bool {
    serde_json::from_slice(note)
        .ok()
        .and_then(|v: Value| v.get("has")?.as_bool())
        .unwrap_or(false)
}

/// What the app does next for the testnet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Act {
    /// Nothing.
    Rest,
    /// Begin the chain ([`begin`]).
    Begin,
    /// Its member left: the node is not needed any more.
    Left,
}

/// The node of the testnet, as one look finds it.
pub struct Look<'a> {
    pub rpc: &'a Rpc,
    pub key: &'a KeyPair,
    /// The members, as the node has them, and those it is connected to.
    pub members: &'a [[u8; 32]],
    pub connected: &'a BTreeSet<[u8; 32]>,
    pub height: u64,
    /// The phones this one met.
    pub far: &'a [Far],
    /// Whether this phone is in the open network.
    pub around: bool,
    pub now: u64,
}

/// This phone's part in the testnet, from one look to the next.
pub struct Commons {
    pub season: Season,
    /// Since when nobody is there.
    alone: Instant,
    /// Since when a chain somebody told of is awaited, and how far it came.
    copying: Option<(Instant, u64)>,
    asked: Option<Instant>,
    given: Option<Instant>,
    /// Since when somebody is there whose chain is another one.
    apart: Option<Instant>,
    /// Since when this phone wants to leave and nobody hears it.
    unheard: Option<Instant>,
    told: Option<bool>,
}

impl Commons {
    #[must_use]
    pub fn new(season: Season) -> Self {
        Self {
            season,
            alone: Instant::now(),
            copying: None,
            asked: None,
            given: None,
            apart: None,
            unheard: None,
            told: None,
        }
    }

    /// The others are to be told again, whatever they were told.
    pub fn forget_told(&mut self) {
        self.told = None;
    }

    /// What the others are told now, when it is not what they were told.
    pub fn news(&mut self, look: &Look<'_>) -> Option<Vec<u8>> {
        let has = look.height > 0;
        (self.told != Some(has)).then(|| {
            self.told = Some(has);
            json!({ "has": has }).to_string().into_bytes()
        })
    }

    /// One look: what is asked of the chain, and what the app does next.
    pub fn step(&mut self, look: &Look<'_>, leaving: bool, granted: &Path) -> (Step, Act) {
        let me = look.key.public_key_bytes();
        let mine = look.members.contains(&me);
        let now = Instant::now();
        if leaving {
            return self.leave(look, mine, now);
        }
        self.unheard = None;
        let there: Vec<&Far> = look.far.iter().filter(|f| f.open).collect();
        if mine {
            self.alone = now;
            self.copying = None;
            self.grant(look, granted, now);
            self.lead(look, &there, now);
            return (Step::Validator, Act::Rest);
        }
        self.apart = None;
        if look.height > 0 && !look.connected.is_empty() {
            self.alone = now;
            self.copying = None;
            if self.due(now) {
                let _ = self.season.enter(look.rpc, look.key, look.now);
            }
            return (Step::Joining, Act::Rest);
        }
        if there.iter().any(|f| has_chain(&f.note)) {
            // Their chain is on its way here, for as long as it moves.
            let (since, height) = self.copying.get_or_insert((now, look.height));
            if look.height > *height {
                (*since, *height) = (now, look.height);
            }
            if now.duration_since(*since) < COPY {
                return (Step::Joining, Act::Rest);
            }
        }
        // Nobody has a chain. Of several, the one whose address is the lowest
        // begins, and the others give it twice the time.
        let first = !there.iter().any(|f| f.member < me);
        let wait = match (look.around, first) {
            (false, _) => LOOK_OFFLINE,
            (true, true) => LOOK,
            (true, false) => LOOK * 2,
        };
        if now.duration_since(self.alone) > wait {
            self.alone = now;
            self.copying = None;
            return (Step::Joining, Act::Begin);
        }
        (Step::Looking, Act::Rest)
    }

    /// Give the place back. Where nobody is, no block can take that: the phone
    /// stops all the same, and its place is gone with the month.
    fn leave(&mut self, look: &Look<'_>, mine: bool, now: Instant) -> (Step, Act) {
        let unheard = look.connected.is_empty()
            && now.duration_since(*self.unheard.get_or_insert(now)) > APART;
        if !mine || unheard {
            return (Step::Off, Act::Left);
        }
        if !look.connected.is_empty() {
            self.unheard = None;
            if self.due(now) {
                let leave = TransactionType::Validator(ValidatorTx::GardenLeave);
                let chain = self.season.chain_id();
                let _ = send(look.rpc, look.key, chain, leave, Address::zero(), 0);
            }
        }
        (Step::Leaving, Act::Rest)
    }

    /// Somebody who has a chain and is not in this one is in another. The
    /// longer of the two stays; when neither is, nothing would ever move. The
    /// phone with the lowest address then says something in its own.
    fn lead(&mut self, look: &Look<'_>, there: &[&Far], now: Instant) {
        let me = look.key.public_key_bytes();
        let mut others = there
            .iter()
            .filter(|f| has_chain(&f.note) && !look.members.contains(&f.member))
            .peekable();
        if others.peek().is_none() {
            self.apart = None;
            return;
        }
        let since = *self.apart.get_or_insert(now);
        if now.duration_since(since) > APART && !others.any(|f| f.member < me) {
            self.apart = Some(now);
            let (chain, to) = (self.season.chain_id(), Address::from(me));
            let _ = send(look.rpc, look.key, chain, TransactionType::Transfer, to, 1);
        }
    }

    fn due(&mut self, now: Instant) -> bool {
        let due = self.asked.is_none_or(|at| now.duration_since(at) > AGAIN);
        if due {
            self.asked = Some(now);
        }
        due
    }

    /// Some BUD to try things with, for a phone that has none.
    fn grant(&mut self, look: &Look<'_>, granted: &Path, now: Instant) {
        if self
            .given
            .is_some_and(|at| now.duration_since(at) < AGAIN * 2)
        {
            return;
        }
        self.given = Some(now);
        let last: u64 = std::fs::read_to_string(granted)
            .ok()
            .and_then(|t| t.trim().parse().ok())
            .unwrap_or(0);
        if look.now.saturating_sub(last) < GRANT_AGAIN {
            return;
        }
        let me = Address::from(look.key.public_key_bytes());
        if balance(look.rpc, &me) != Some(0) {
            return;
        }
        let Some(door) = door() else { return };
        let sent = send(
            look.rpc,
            &door.sig_key,
            self.season.chain_id(),
            TransactionType::Transfer,
            me,
            GRANT,
        );
        if sent.is_ok() {
            let _ = std::fs::write(granted, look.now.to_string());
        }
    }
}

fn balance(rpc: &Rpc, who: &Address) -> Option<u64> {
    rpc.call_sync("bud_getBalance", json!([who.to_hex()]))
        .ok()
        .as_ref()
        .and_then(number)
}

/// Sign one transaction of this chain and hand it to the node.
fn send(
    rpc: &Rpc,
    key: &KeyPair,
    chain_id: u64,
    what: TransactionType,
    to: Address,
    amount: u64,
) -> Result<(), String> {
    let from = Address::from(key.public_key_bytes());
    let nonce = rpc.call_sync("bud_getNonce", json!([from.to_hex()]))?;
    let nonce = number(&nonce).ok_or("nonce")?;
    let mut tx =
        Transaction::new_with_chain_id(from, to, amount, 0, nonce, Vec::new(), chain_id, what);
    tx.sign(key);
    rpc.call_sync("bud_sendRawTransaction", json!([tx]))
        .map(|_| ())
}

/// The height and the members a node has.
pub fn chain(rpc: &Rpc) -> Option<(u64, Vec<[u8; 32]>)> {
    let status = rpc.call_sync("bud_getStatus", json!([])).ok()?;
    let height = status.get("blockNumber").and_then(number)?;
    let members: Vec<String> =
        serde_json::from_value(rpc.call_sync("bud_gardenMembers", json!([])).ok()?).ok()?;
    Some((
        height,
        members
            .iter()
            .filter_map(|m| crate::soil::parse32(m))
            .collect(),
    ))
}

fn wait_for(what: &str, is: impl Fn() -> bool) -> Result<(), String> {
    let end = Instant::now() + Duration::from_secs(40);
    while Instant::now() < end {
        if is() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    Err(format!("the testnet did not begin: {what}"))
}

/// Begin the chain: a node with the door's key gives this phone something to
/// try things with and lets it in, in that order, since the door makes a block
/// by itself only while it is alone. The phone's own node goes on from there.
/// Blocks for as long as a node takes to start and two blocks to be made; no
/// other node of the testnet runs meanwhile.
///
/// # Errors
///
/// When the storage or the node refuses.
pub fn begin(
    season: &Season,
    data_dir: &Path,
    secret: &str,
    key: &KeyPair,
    now: u64,
) -> Result<(), String> {
    let door = door().ok_or("door")?;
    let me = key.public_key_bytes();
    let dir = season.dir(data_dir);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let door_file = dir.join("door.key");
    // Nothing is gained by making a key slow to open that everybody has.
    door.save_sealed(&door_file, secret, 1)
        .map_err(|e| format!("door: {e:?}"))?;
    let gate = door.sig_key.public_key_bytes();
    let mut node = nodes::start(season.spec(data_dir, door_file.clone(), Vec::new())?)?;
    let has = |who: &[u8; 32]| chain(&node.rpc).is_some_and(|(_, all)| all.contains(who));
    let done = (|| {
        wait_for("a node", || has(&gate))?;
        let to = Address::from(me);
        let (what, chain) = (TransactionType::Transfer, season.chain_id());
        send(&node.rpc, &door.sig_key, chain, what, to, GRANT)?;
        wait_for("its gift", || balance(&node.rpc, &to) == Some(GRANT))?;
        season.enter(&node.rpc, key, now)?;
        wait_for("this phone", || has(&me))
    })();
    node.stop();
    let _ = std::fs::remove_file(door_file);
    if done.is_err() {
        let _ = std::fs::remove_dir_all(&dir);
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_testnet_begins_anew_with_every_month() {
        // date -u -d '2026-12-01' +%s, and the seconds around it.
        let december = 1_796_083_200;
        let at = |unix| Season::at(unix).map(|s| (s.name(), s.chain_id()));
        let (name, id) = at(december).unwrap_or_default();
        assert_eq!(name, "2026-12");
        assert_eq!(at(december + 86_400 * 31 - 1), Some((name, id)));
        assert_eq!(at(december - 1).map(|s| s.0).as_deref(), Some("2026-11"));
        assert_ne!(at(december - 1).map(|s| s.1), Some(id));
        assert_eq!(
            at(december + 86_400 * 31).map(|s| s.0).as_deref(),
            Some("2027-01")
        );
        // A leap day: 2028-02-29 is in February, 2028-03-01 in March.
        assert_eq!(at(1_835_395_200).map(|s| s.0).as_deref(), Some("2028-02"));
        assert_eq!(at(1_835_481_600).map(|s| s.0).as_deref(), Some("2028-03"));
        assert!(budlum_core::garden::is_garden_chain_id(id));
    }

    #[test]
    fn garden_testnet_is_the_same_on_every_phone() {
        let (Some(a), Some(b)) = (Season::at(1_796_083_200), Season::at(1_797_000_000)) else {
            panic!("season")
        };
        assert_eq!(a, b);
        assert_eq!(a.genesis_file(), b.genesis_file());
        assert_eq!(a.place(), b.place());
        let config: Value =
            serde_json::from_slice(&a.genesis_file().unwrap_or_default()).unwrap_or_default();
        assert_eq!(config["allocations"].as_array().map(Vec::len), Some(1));
        assert_eq!(config["chain_id"].as_u64(), Some(a.chain_id()));
    }

    #[test]
    fn garden_testnet_door_lets_everybody_in() {
        let Some(season) = Season::at(1_796_083_200) else {
            panic!("season")
        };
        let gate = door().map(|d| d.sig_key.public_key_bytes());
        let invite = season.invite(1_796_083_200);
        // It is signed with the key the genesis names as its member, and no
        // two phones use the same one.
        assert_eq!(invite.as_ref().map(|i| i.inviter), gate);
        assert_eq!(gate, Some(season.genesis.founder));
        assert_ne!(
            invite.map(|i| i.nonce),
            season.invite(1_796_083_200).map(|i| i.nonce)
        );
        // The door is none of the phones.
        assert_eq!(phones(&[season.genesis.founder, [1; 32], [2; 32]]), 2);
        assert!(has_chain(b"{\"has\":true}"));
        for none in [&b"{\"has\":false}"[..], b"", b"not json", b"{}"] {
            assert!(!has_chain(none));
        }
    }
}
