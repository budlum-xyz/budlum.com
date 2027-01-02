//! The land the wallets of the testnet stand on.
//!
//! On budlum.xyz a wallet is a cube. In the game the same cube is a lot one
//! walks on, and both read it from the chain and from nowhere else: nobody has
//! to be asked, and everybody comes to the same.
//!
//! * **Who is there.** Whoever makes a block or stands in a transaction, in
//!   the order the chain names them.
//! * **Where.** Somebody who has said nothing stands where the address says
//!   ([`place_for`]), on the nearest cube that is free at that moment.
//! * **A word of one's own.** A transfer to oneself carries it, signed by the
//!   wallet like every other: the cube one stands on, and what one looks like
//!   there ([`Word`]). Of two who say the same cube the first has it, and
//!   whoever stands there without a word gives way to one.
//! * **A cube taken on budlum.xyz.** Its wallet has no app that could say a
//!   word. It signs there where it stands, and somebody else's transfer brings
//!   that ([`crate::claim`]).
//! * **What is ours.** The first screen is Budlum's own, and the chain's open
//!   door is no wallet of anybody.
//!
//! The chain begins anew every month. What somebody has said is kept beside it
//! and said again there: [`Wish`].

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use budlum_core::core::hash::hash_fields_bytes;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::claim::{Claim, Claims};
use crate::rpc::Rpc;
use crate::soil::{number, parse32};

/// A wallet's key, which is its address.
pub type Member = [u8; 32];

/// How far the land goes from its middle, in every direction.
pub const FAR: i32 = 999_999;
/// The first screen, 64 by 36: left, right, low, high. Nobody takes a cube
/// there.
const HOME: [i32; 4] = [-32, 31, -18, 17];
/// Neighbourhoods lie round the first screen like the seeds of a flower.
const AROUND: f64 = 72.0;
/// How long one stands on a cube one has chosen before one chooses another,
/// by the time of the blocks.
const STAYS: u64 = 60 * 60 * 1000;
/// The longest word, and the longest look in one.
const MOST_WORD: usize = 8 * 1024;
const MOST_LOOK: usize = 6 * 1024;
/// The longest name somebody has there, in characters.
const MOST_NAME: usize = 24;
/// How many blocks are read in one go, and how often what was read is laid by,
/// so that blocks that are taken back are not read from the first one on.
const AT_ONCE: u64 = 400;
const LAID_BY: u64 = 32;
const LAID: usize = 4;
/// The most blocks a page is given at once, and the most wallets.
const MOST_BLOCKS: u64 = 256;
pub const MOST_LOTS: usize = 4_096;
const TAG_LOOK: &[u8] = b"BDLM_LAND_LOOK_V1";

/// A cube of the land. They are counted on without a gap; what one is called
/// has no 0, and that is the pages' matter.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct Spot {
    pub x: i32,
    pub y: i32,
}

impl Spot {
    /// The cube at `x` and `y`, when that is one of the land.
    #[must_use]
    pub fn new(x: i64, y: i64) -> Option<Self> {
        let on = |n: i64| i32::try_from(n).ok().filter(|n| n.abs() <= FAR);
        Some(Self {
            x: on(x)?,
            y: on(y)?,
        })
    }

    /// Whether anybody may take it.
    #[must_use]
    pub const fn can_be_taken(self) -> bool {
        let [left, right, low, high] = HOME;
        self.x.abs() <= FAR
            && self.y.abs() <= FAR
            && !(self.x >= left && self.x <= right && self.y >= low && self.y <= high)
    }

    /// How many lots away another one is, the longer way of the two.
    #[must_use]
    pub fn from(self, other: Self) -> i32 {
        (self.x - other.x).abs().max((self.y - other.y).abs())
    }
}

fn rounded(n: f64) -> i32 {
    // As the pages round: a half goes up.
    (n + 0.5).floor() as i32
}

fn middle_of(n: f64) -> (i32, i32) {
    let turn = n * 2.399_963_229_728_653;
    let far = 21.0 + 10.5 * (n + 1.0).sqrt();
    (
        rounded(turn.cos() * far * 1.28),
        rounded(turn.sin() * far * 0.86),
    )
}

/// The cubes at a distance, going round, the nearest of them first.
fn around(ring: i32) -> Vec<(i32, i32)> {
    if ring == 0 {
        return vec![(0, 0)];
    }
    let mut out: Vec<(i32, i32)> = (-ring..ring)
        .flat_map(|i| [(i, -ring), (ring, i), (-i, ring), (-ring, -i)])
        .collect();
    out.sort_by_key(|(x, y)| x * x + y * y);
    out
}

/// Where a wallet stands whose owner has said nothing. Its address says it,
/// and where somebody is there already the nearest cube that is free. The same
/// as `placeFor` on budlum.xyz, number for number.
pub fn place_for(address: &Member, free: impl Fn(Spot) -> bool) -> Spot {
    let word = |i: usize| f64::from(u16::from_be_bytes([address[i], address[i + 1]]));
    let spread = f64::from(address[0]) + f64::from(address[5]);
    let near = middle_of(((spread / 511.0).powf(1.6) * AROUND).floor());
    let turn = word(1) / 65_536.0 * std::f64::consts::TAU;
    let far = (-2.0 * (1.0 - word(3) / 65_537.0).ln()).sqrt() * 3.4;
    let from = Spot {
        x: near.0 + rounded(turn.cos() * far * 1.3),
        y: near.1 + rounded(turn.sin() * far * 0.8),
    };
    for ring in 0..400 {
        for (dx, dy) in around(ring) {
            let spot = Spot {
                x: from.x + dx,
                y: from.y + dy,
            };
            if spot.can_be_taken() && free(spot) {
                return spot;
            }
        }
    }
    from
}

/// What somebody looks like: one of the four the game has, or one of their
/// own, as the page that made it wrote it down.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Look {
    One(u8),
    Own { id: [u8; 8], text: Arc<str> },
}

impl Look {
    /// Read one. What it says is read by whoever draws it; here it only has to
    /// be something, and not too much of it.
    #[must_use]
    pub fn read(said: &Value) -> Option<Self> {
        if let Some(one) = said.as_u64() {
            return u8::try_from(one).ok().filter(|n| *n < 4).map(Self::One);
        }
        let text = said.as_object().and(serde_json::to_string(said).ok())?;
        if text.len() > MOST_LOOK {
            return None;
        }
        let mut id = [0u8; 8];
        id.copy_from_slice(&hash_fields_bytes(&[TAG_LOOK, text.as_bytes()])[..8]);
        Some(Self::Own {
            id,
            text: text.into(),
        })
    }

    /// How a page is told which it is: the number of one of the four, or the
    /// name of somebody's own.
    #[must_use]
    pub fn named(&self) -> Value {
        match self {
            Self::One(one) => json!(one),
            Self::Own { id, .. } => json!(hex::encode(id)),
        }
    }

    /// The eight bytes that name it, and what it says: one of the four has no
    /// name, and says which it is.
    #[must_use]
    pub fn told(&self) -> ([u8; 8], String) {
        match self {
            Self::One(one) => ([0; 8], one.to_string()),
            Self::Own { id, text } => (*id, text.to_string()),
        }
    }

    fn said(&self) -> Value {
        match self {
            Self::One(one) => json!(one),
            Self::Own { text, .. } => serde_json::from_str(text).unwrap_or(Value::Null),
        }
    }

    /// What somebody is called who looks like this, where that has a name.
    #[must_use]
    pub fn name(&self) -> Option<String> {
        let said = self.said();
        let name = said.get("name")?.as_str()?;
        let name: String = name
            .chars()
            .filter(|c| !c.is_control())
            .take(MOST_NAME)
            .collect();
        let name = name.trim();
        (!name.is_empty()).then(|| name.to_string())
    }
}

/// What a wallet says of itself on the chain, in a transfer to itself.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Word {
    /// The cube it stands on.
    pub at: Option<Spot>,
    /// Its owner chose that cube, and it was not only given to them.
    pub own: bool,
    pub look: Option<Look>,
}

impl Word {
    /// The bytes the transfer carries.
    #[must_use]
    pub fn write(&self) -> Vec<u8> {
        let mut said = json!({ "budlum": 1 });
        if let Some(at) = self.at {
            said["at"] = json!([at.x, at.y]);
            if self.own {
                said["own"] = json!(true);
            }
        }
        if let Some(look) = &self.look {
            said["look"] = look.said();
        }
        said.to_string().into_bytes()
    }

    /// Read one. Whatever else a transfer may carry is none.
    #[must_use]
    pub fn read(raw: &[u8]) -> Option<Self> {
        if raw.len() > MOST_WORD {
            return None;
        }
        let said: Value = serde_json::from_slice(raw).ok()?;
        let ours = said.get("budlum").and_then(Value::as_u64) == Some(1);
        if !ours || said.get("places").is_some() {
            return None;
        }
        let at = said.get("at").and_then(Value::as_array);
        let at = at.and_then(|at| Spot::new(at.first()?.as_i64()?, at.get(1)?.as_i64()?));
        let word = Self {
            at,
            own: at.is_some() && said.get("own").and_then(Value::as_bool) == Some(true),
            look: said.get("look").and_then(Look::read),
        };
        (word.at.is_some() || word.look.is_some()).then_some(word)
    }
}

/// A wallet on the land.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Wallet {
    spot: Spot,
    /// The how manieth it was.
    number: u32,
    /// Whether it has said where it stands, and whether its owner chose that.
    said: bool,
    own: bool,
    /// When its owner last chose a cube, by the time of the block.
    since: u64,
    look: Option<Look>,
    /// What came to it and what went from it, in the smallest unit.
    got: u64,
    gave: u64,
    /// In how many transactions it stood that moved something: a page that
    /// reads them from the newest on knows when it has all of them.
    many: u32,
}

/// Everybody on the land after one block.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct Held {
    wallets: BTreeMap<Member, Wallet>,
    cubes: BTreeMap<Spot, Member>,
}

/// One transaction, as far as it says something about the land.
struct Went {
    from: Member,
    to: Member,
    amount: u64,
    transfer: bool,
    word: Option<Word>,
    /// What others have signed and this one only brings.
    brings: Option<Vec<u8>>,
}

/// One block of the chain, as it is read here.
struct Block {
    hash: String,
    before: String,
    at: u64,
    producer: Option<Member>,
    went: Vec<Went>,
}

impl Block {
    fn read(raw: &Value) -> Option<Self> {
        let text = |name: &str| raw.get(name)?.as_str().map(str::to_string);
        let who = |one: &Value, name: &str| one.get(name)?.as_str().and_then(parse32);
        let all = raw.get("transactions")?.as_array()?;
        let went = all.iter().filter_map(|one| {
            let (from, to) = (who(one, "from")?, who(one, "to")?);
            let transfer = one.get("type")?.as_str()? == "Transfer";
            let data = one.get("data").and_then(Value::as_str);
            let data = data
                .filter(|_| transfer && from == to)
                .and_then(|data| hex::decode(data.trim_start_matches("0x")).ok());
            Some(Went {
                from,
                to,
                amount: one.get("amount").and_then(number).unwrap_or(0),
                transfer,
                word: data.as_deref().and_then(Word::read),
                brings: data.filter(|raw| Claim::may_be(raw)),
            })
        });
        Some(Self {
            hash: text("hash")?,
            before: text("parentHash").unwrap_or_default(),
            at: raw.get("timestamp").and_then(number).unwrap_or(0),
            producer: who(raw, "producer"),
            went: went.collect(),
        })
    }
}

impl Held {
    fn is_free(&self, spot: Spot) -> bool {
        !self.cubes.contains_key(&spot)
    }

    /// Somebody is named: if they were not there yet, they are from now on.
    fn meet(&mut self, who: &Member, nobody: &BTreeSet<Member>) {
        if nobody.contains(who) || self.wallets.contains_key(who) {
            return;
        }
        let spot = place_for(who, |spot| self.is_free(spot));
        self.cubes.insert(spot, *who);
        self.wallets.insert(
            *who,
            Wallet {
                spot,
                number: u32::try_from(self.wallets.len()).unwrap_or(u32::MAX),
                said: false,
                own: false,
                since: 0,
                look: None,
                got: 0,
                gave: 0,
                many: 0,
            },
        );
    }

    /// Somebody says where they stand. Whether it is so now.
    fn stand(&mut self, who: &Member, spot: Spot, own: bool, at: u64) -> bool {
        let Some(wallet) = self.wallets.get(who) else {
            return false;
        };
        if !spot.can_be_taken() {
            return false;
        }
        let moves = wallet.spot != spot;
        if moves && wallet.own && at.saturating_sub(wallet.since) < STAYS {
            return false;
        }
        let there = self.cubes.get(&spot).copied().filter(|there| there != who);
        if let Some(there) = there {
            if self.wallets.get(&there).is_some_and(|one| one.said) {
                return false;
            }
        }
        let from = wallet.spot;
        if moves {
            self.cubes.remove(&from);
            self.cubes.insert(spot, *who);
            if let Some(there) = there {
                let next = place_for(&there, |spot| self.is_free(spot));
                self.cubes.insert(next, there);
                if let Some(one) = self.wallets.get_mut(&there) {
                    one.spot = next;
                }
            }
        }
        if let Some(wallet) = self.wallets.get_mut(who) {
            wallet.spot = spot;
            wallet.said = true;
            if own && (moves || !wallet.own) {
                wallet.since = at;
            }
            wallet.own |= own;
        }
        true
    }

    /// Whether a block says nothing that is not known here.
    fn is_old(&self, block: &Block, nobody: &BTreeSet<Member>) -> bool {
        let known = |who: &Member| nobody.contains(who) || self.wallets.contains_key(who);
        block.went.is_empty() && block.producer.as_ref().is_none_or(known)
    }

    /// What one block does. Those of budlum.xyz whose place it brought.
    fn take(&mut self, block: &Block, nobody: &BTreeSet<Member>) -> Vec<Claim> {
        let mut brought = Vec::new();
        if let Some(producer) = &block.producer {
            self.meet(producer, nobody);
        }
        for went in &block.went {
            self.meet(&went.from, nobody);
            self.meet(&went.to, nobody);
            if went.amount > 0 || went.from != went.to && went.to != [0; 32] {
                for who in BTreeSet::from([went.from, went.to]) {
                    if let Some(one) = self.wallets.get_mut(&who) {
                        one.many = one.many.saturating_add(1);
                    }
                }
            }
            if went.transfer && went.from != went.to {
                if let Some(one) = self.wallets.get_mut(&went.from) {
                    one.gave = one.gave.saturating_add(went.amount);
                }
                if let Some(one) = self.wallets.get_mut(&went.to) {
                    one.got = one.got.saturating_add(went.amount);
                }
            }
            for claim in went.brings.as_deref().map(Claim::brought).iter().flatten() {
                // When it was signed counts, whenever it is brought: an older
                // one changes nothing any more.
                if claim.is_past(block.at) && !nobody.contains(&claim.whose) {
                    self.meet(&claim.whose, nobody);
                    self.stand(&claim.whose, claim.at, true, claim.when);
                    brought.push(claim.clone());
                }
            }
            let Some(word) = &went.word else { continue };
            if let Some(at) = word.at {
                self.stand(&went.from, at, word.own, block.at);
            }
            if let (Some(look), Some(one)) = (&word.look, self.wallets.get_mut(&went.from)) {
                one.look = Some(look.clone());
            }
        }
        brought
    }
}

/// How far the chain was read, and everybody who was there then.
#[derive(Debug, Clone)]
struct Mark {
    height: u64,
    hash: String,
    /// What was laid by and what stands now are mostly the same, and are one
    /// thing as long as they are.
    held: Arc<Held>,
}

#[derive(Default)]
struct Kept {
    chain: u64,
    /// As of the last block that was read.
    now: Option<Mark>,
    /// What was laid by on the way, the newest last.
    before: Vec<Mark>,
    /// Who is a validator, and who has made something that stands on the chain.
    members: BTreeSet<Member>,
    makers: BTreeSet<Member>,
    /// How often any of it was another than before.
    changes: u64,
}

/// What came of reading on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Read {
    /// Something on the land is another than before.
    pub changed: bool,
    /// There is more to read.
    pub more: bool,
}

/// Everybody on the land, as this phone's own node has it.
pub struct Land {
    kept: Mutex<Kept>,
    /// Who stands in transactions and is no wallet: nobody at all, and the
    /// door of the chain.
    nobody: BTreeSet<Member>,
    file: PathBuf,
    /// The places that were taken on budlum.xyz, for the months to come.
    claims: Option<Arc<Claims>>,
}

/// One wallet, as it is written beside the chain.
#[derive(Serialize, Deserialize)]
struct Line(
    String,
    i32,
    i32,
    u32,
    u8,
    u64,
    u64,
    u64,
    u32,
    #[serde(default, skip_serializing_if = "Value::is_null")] Value,
);

#[derive(Serialize, Deserialize)]
struct File {
    chain: u64,
    height: u64,
    hash: String,
    lines: Vec<Line>,
}

impl Land {
    /// The land of the testnet `chain`, whose open door has the key `door`.
    /// What was read of it before stands in `file`.
    #[must_use]
    pub fn new(chain: u64, door: Option<Member>, file: PathBuf) -> Self {
        let before = std::fs::read(&file).ok();
        let before = before.and_then(|raw| serde_json::from_slice::<File>(&raw).ok());
        let now = before.filter(|file| file.chain == chain).and_then(mark_of);
        Self {
            nobody: door.into_iter().chain([[0; 32]]).collect(),
            kept: Mutex::new(Kept {
                chain,
                before: now.iter().cloned().collect(),
                now,
                ..Kept::default()
            }),
            file,
            claims: None,
        }
    }

    /// Keep what it reads of budlum.xyz in `claims`.
    #[must_use]
    pub fn keeping(mut self, claims: Arc<Claims>) -> Self {
        self.claims = Some(claims);
        self
    }

    /// A page gave this phone a place to bring to the chain.
    pub fn give(&self, claim: &Claim) {
        if let Some(claims) = &self.claims {
            claims.give(claim);
        }
    }

    /// The places taken on budlum.xyz that the chain does not show yet and that
    /// this phone is to bring to it now, all of which it has read.
    #[must_use]
    pub fn to_bring(&self, me: &Member) -> Vec<Claim> {
        let Some(claims) = &self.claims else {
            return Vec::new();
        };
        let (chain, members) = {
            let kept = self.lock();
            (kept.chain, kept.members.clone())
        };
        claims.turn(chain, me, &members, &|whose, at, when| {
            !self.shows(whose, at, when) && self.may_take(whose, at, when).is_ok()
        })
    }

    /// Whether somebody is known to stand there by their own choice, or to have
    /// chosen another cube at that time or later.
    #[must_use]
    pub fn shows(&self, who: &Member, at: Spot, when: u64) -> bool {
        let kept = self.lock();
        let held = kept.now.as_ref().map(|mark| &mark.held);
        let one = held.and_then(|held| held.wallets.get(who));
        one.is_some_and(|one| one.own && (one.spot == at || one.since >= when))
    }

    fn lock(&self) -> MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Read on in the chain, which `rpc` has up to `height`.
    pub fn follow(&self, rpc: &Rpc, height: u64) -> Read {
        self.follow_by(height, &|n| {
            rpc.call_sync("bud_getBlockByNumber", json!([n])).ok()
        })
    }

    fn follow_by(&self, height: u64, ask: &dyn Fn(u64) -> Option<Value>) -> Read {
        let block = |n: u64| ask(n).as_ref().and_then(Block::read);
        let (mut now, mut before, changes) = {
            let kept = self.lock();
            (kept.now.clone(), kept.before.clone(), kept.changes)
        };
        let began = now.as_ref().map(|mark| (mark.height, mark.hash.clone()));
        let was = now.as_ref().map(|mark| mark.held.clone());
        // What was read last may have gone, and something else stands there.
        let gone = |mark: &Mark| {
            mark.height > height || block(mark.height).is_some_and(|b| b.hash != mark.hash)
        };
        if now.as_ref().is_some_and(gone) {
            while before.last().is_some_and(gone) {
                before.pop();
            }
            now = before.last().cloned();
        }
        let mut laid = false;
        for _ in 0..AT_ONCE {
            let next = now.as_ref().map_or(0, |mark| mark.height + 1);
            if next > height {
                break;
            }
            let Some(one) = block(next) else { break };
            let fits = now.as_ref().is_none_or(|mark| mark.hash == one.before);
            if !fits {
                // It was taken back while it was read. The next look finds it.
                break;
            }
            let mark = now.get_or_insert_with(|| Mark {
                height: 0,
                hash: String::new(),
                held: Arc::default(),
            });
            // Most blocks bring nobody and nothing.
            if !mark.held.is_old(&one, &self.nobody) {
                let brought = Arc::make_mut(&mut mark.held).take(&one, &self.nobody);
                if let Some(claims) = &self.claims {
                    brought.iter().for_each(|claim| claims.keep(claim));
                }
            }
            (mark.height, mark.hash) = (next, one.hash);
            if next.is_multiple_of(LAID_BY) {
                before.push(mark.clone());
                if before.len() > LAID {
                    before.remove(0);
                }
                laid = true;
            }
        }
        let more = now.as_ref().map_or(0, |mark| mark.height + 1) <= height;
        let moved = now.as_ref().map(|mark| (mark.height, mark.hash.clone())) != began;
        let changed = moved && now.as_ref().map(|mark| &mark.held) != was.as_ref();
        if moved {
            let mut kept = self.lock();
            kept.now = now;
            kept.before = before;
            kept.changes = changes + u64::from(changed);
        }
        if laid && !more {
            self.save();
        }
        Read {
            changed,
            more: more && moved,
        }
    }

    /// Write down what was laid by last, for the next start.
    pub fn save(&self) {
        let (chain, mark) = {
            let kept = self.lock();
            let Some(mark) = kept.before.last().cloned() else {
                return;
            };
            (kept.chain, mark)
        };
        let lines = mark.held.wallets.iter().map(|(who, one)| {
            Line(
                hex::encode(who),
                one.spot.x,
                one.spot.y,
                one.number,
                u8::from(one.said) | u8::from(one.own) << 1,
                one.since,
                one.got,
                one.gave,
                one.many,
                one.look.as_ref().map_or(Value::Null, Look::said),
            )
        });
        let file = File {
            chain,
            height: mark.height,
            hash: mark.hash,
            lines: lines.collect(),
        };
        let begun = self.file.with_extension("new");
        if serde_json::to_vec(&file).is_ok_and(|raw| std::fs::write(&begun, raw).is_ok()) {
            let _ = std::fs::rename(begun, &self.file);
        }
    }

    /// Who the chain's validators are now, and who has made something of it.
    /// Whether that is news.
    pub fn set_roles(&self, members: BTreeSet<Member>, makers: Option<BTreeSet<Member>>) -> bool {
        let mut kept = self.lock();
        let makers = makers.unwrap_or_else(|| kept.makers.clone());
        let news = kept.members != members || kept.makers != makers;
        if news {
            (kept.members, kept.makers) = (members, makers);
            kept.changes += 1;
        }
        news
    }

    /// The last block that was read.
    #[must_use]
    pub fn height(&self) -> Option<u64> {
        self.lock().now.as_ref().map(|mark| mark.height)
    }

    /// Everybody on the cubes between two corners, the nearest to their middle
    /// first when there are more than anybody can be shown.
    #[must_use]
    pub fn lots(&self, from: Spot, to: Spot) -> Vec<Value> {
        let kept = self.lock();
        let Some(mark) = &kept.now else {
            return Vec::new();
        };
        let first = Spot {
            x: from.x,
            y: from.y.min(to.y),
        };
        let last = Spot {
            x: to.x,
            y: to.y.max(from.y),
        };
        if first > last {
            return Vec::new();
        }
        let there = mark.held.cubes.range(first..=last);
        let mut there: Vec<(&Spot, &Member)> = there
            .filter(|(spot, _)| spot.y >= first.y && spot.y <= last.y)
            .collect();
        if there.len() > MOST_LOTS {
            let middle = Spot {
                x: first.x.midpoint(last.x),
                y: first.y.midpoint(last.y),
            };
            there.sort_by_key(|(spot, _)| spot.from(middle));
            there.truncate(MOST_LOTS);
        }
        there
            .into_iter()
            .filter_map(|(_, who)| kept.lot(who, &mark.held))
            .collect()
    }

    /// One wallet, when it is on the land.
    #[must_use]
    pub fn find(&self, who: &Member) -> Option<Value> {
        let kept = self.lock();
        let mark = kept.now.as_ref()?;
        kept.lot(who, &mark.held)
    }

    /// The wallet whose address begins like this: in the game somebody is named
    /// by eight bytes of it.
    #[must_use]
    pub fn find_short(&self, short: [u8; 8]) -> Option<Value> {
        let (mut from, mut to) = ([0u8; 32], [0xff; 32]);
        from[..8].copy_from_slice(&short);
        to[..8].copy_from_slice(&short);
        let kept = self.lock();
        let mark = kept.now.as_ref()?;
        let who = *mark.held.wallets.range(from..=to).next()?.0;
        kept.lot(&who, &mark.held)
    }

    /// Where somebody stands.
    #[must_use]
    pub fn spot_of(&self, who: &Member) -> Option<Spot> {
        let kept = self.lock();
        let held = &kept.now.as_ref()?.held;
        held.wallets.get(who).map(|one| one.spot)
    }

    /// Who stands there.
    #[must_use]
    pub fn on(&self, spot: Spot) -> Option<Member> {
        let kept = self.lock();
        kept.now.as_ref()?.held.cubes.get(&spot).copied()
    }

    /// Whether somebody may stand there now, or why not, by what the chain
    /// would say at the time `now`, in milliseconds.
    ///
    /// # Errors
    ///
    /// `land_ours`, `land_taken`, or `land_often` for whoever has only just
    /// chosen another one.
    pub fn may_take(&self, who: &Member, spot: Spot, now: u64) -> Result<(), &'static str> {
        if !spot.can_be_taken() {
            return Err("land_ours");
        }
        let kept = self.lock();
        let Some(mark) = &kept.now else {
            return Ok(());
        };
        let there = mark.held.cubes.get(&spot).filter(|there| *there != who);
        if there.is_some_and(|there| mark.held.wallets.get(there).is_some_and(|one| one.said)) {
            return Err("land_taken");
        }
        let own = mark.held.wallets.get(who);
        let stays = own.is_some_and(|one| one.own && now.saturating_sub(one.since) < STAYS);
        if stays && own.is_some_and(|one| one.spot != spot) {
            return Err("land_often");
        }
        Ok(())
    }

    /// What somebody looks like there.
    #[must_use]
    pub fn look_of(&self, who: &Member) -> Option<Look> {
        let kept = self.lock();
        kept.now.as_ref()?.held.wallets.get(who)?.look.clone()
    }

    /// What somebody is called there.
    #[must_use]
    pub fn name_of(&self, who: &Member) -> Option<String> {
        let kept = self.lock();
        let held = &kept.now.as_ref()?.held;
        held.wallets.get(who)?.look.as_ref()?.name()
    }

    /// What the looks of these names say.
    #[must_use]
    pub fn looks(&self, names: &BTreeSet<String>) -> BTreeMap<String, Value> {
        let kept = self.lock();
        let Some(mark) = &kept.now else {
            return BTreeMap::new();
        };
        let looks = mark
            .held
            .wallets
            .values()
            .filter_map(|one| match &one.look {
                Some(look @ Look::Own { id, .. }) => Some((hex::encode(id), look)),
                _ => None,
            });
        looks
            .filter(|(name, _)| names.contains(name))
            .map(|(name, look)| (name, look.said()))
            .collect()
    }

    /// Everybody there is, `count` of them from the `from`th on, in the order
    /// they came, with what is in their wallets by what came and went.
    #[must_use]
    pub fn wallets(&self, from: usize, count: usize) -> Value {
        let kept = self.lock();
        let mut all: Vec<(&Member, &Wallet)> = kept
            .now
            .iter()
            .flat_map(|mark| mark.held.wallets.iter())
            .collect();
        all.sort_by_key(|(_, one)| one.number);
        let total = all.len();
        let some = all.into_iter().skip(from).take(count.min(MOST_LOTS));
        let some = some.map(|(who, one)| {
            json!([
                hex::encode(who),
                one.spot.x,
                one.spot.y,
                kept.role(who),
                one.look.as_ref().and_then(Look::name),
                u8::from(one.own),
                one.got.saturating_sub(one.gave).to_string(),
                one.many,
            ])
        });
        json!({
            "total": total,
            "height": kept.now.as_ref().map(|mark| mark.height),
            "wallets": some.collect::<Vec<_>>(),
        })
    }
}

impl Kept {
    fn role(&self, who: &Member) -> &'static str {
        if self.makers.contains(who) {
            "d"
        } else if self.members.contains(who) {
            "v"
        } else {
            "p"
        }
    }

    /// One lot as the game reads it: whose it is, where, the sign on it, what
    /// they are called, what they look like, and whether they chose it.
    fn lot(&self, who: &Member, held: &Held) -> Option<Value> {
        let one = held.wallets.get(who)?;
        Some(json!([
            hex::encode(who),
            one.spot.x,
            one.spot.y,
            self.role(who),
            one.look.as_ref().and_then(Look::name),
            one.look.as_ref().map(Look::named),
            u8::from(one.own),
        ]))
    }
}

fn mark_of(file: File) -> Option<Mark> {
    let mut held = Held::default();
    for Line(who, x, y, number, flags, since, got, gave, many, look) in file.lines {
        let (who, spot) = (parse32(&who)?, Spot { x, y });
        held.cubes.insert(spot, who);
        held.wallets.insert(
            who,
            Wallet {
                spot,
                number,
                said: flags & 1 != 0,
                own: flags & 2 != 0,
                since,
                look: Look::read(&look),
                got,
                gave,
                many,
            },
        );
    }
    // Two on one cube were never written.
    (held.cubes.len() == held.wallets.len()).then_some(Mark {
        height: file.height,
        hash: file.hash,
        held: Arc::new(held),
    })
}

/// Blocks of the chain as budlum.xyz reads them: a few words for each, and of
/// what a transfer carries only whether it was a word about the land.
#[must_use]
pub fn blocks(rpc: &Rpc, from: u64, count: u64) -> Vec<Value> {
    let mut out = Vec::new();
    for n in from..from.saturating_add(count.min(MOST_BLOCKS)) {
        let raw = rpc.call_sync("bud_getBlockByNumber", json!([n]));
        let Some(raw) = raw.ok().filter(|raw| !raw.is_null()) else {
            break;
        };
        out.push(block_row(n, &raw));
    }
    out
}

fn block_row(n: u64, raw: &Value) -> Value {
    let bare = |one: &Value, name: &str| {
        let text = one.get(name).and_then(Value::as_str);
        text.map(|t| t.trim_start_matches("0x").to_lowercase())
    };
    let all = raw.get("transactions").and_then(Value::as_array);
    let went = all.into_iter().flatten().map(|one| {
        let kind = one.get("type").and_then(Value::as_str).unwrap_or_default();
        let end = kind.find(|c: char| !c.is_ascii_alphanumeric());
        let mut kind = &kind[..end.unwrap_or(kind.len())];
        let (from, to) = (bare(one, "from"), bare(one, "to"));
        if kind == "Transfer" && from == to {
            let data = bare(one, "data").and_then(|data| hex::decode(data).ok());
            if data.is_some_and(|raw| Claim::may_be(&raw) || Word::read(&raw).is_some()) {
                kind = "Place";
            }
        }
        let said = |name: &str| one.get(name).and_then(number).unwrap_or(0);
        json!([
            bare(one, "hash"),
            kind,
            from,
            to,
            said("amount").to_string(),
            said("fee").to_string(),
            said("timestamp"),
        ])
    });
    json!([
        n,
        bare(raw, "hash"),
        raw.get("timestamp").and_then(number),
        bare(raw, "producer").filter(|who| !who.is_empty()),
        went.collect::<Vec<_>>(),
    ])
}

/// What this user wants to be on the land. The app keeps it, and every month's
/// chain is told it anew.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Wish {
    /// The cube they stand on, as it was last seen on the chain or chosen.
    #[serde(default)]
    pub at: Option<Spot>,
    /// They chose it themselves.
    #[serde(default)]
    pub own: bool,
    /// Which one they are: one of the four, or the name of one of their own.
    #[serde(default)]
    pub worn: Value,
    /// Those they made, in the order they made them, each with its name.
    #[serde(default)]
    pub made: Vec<(String, Value)>,
}

/// So many of one's own are kept.
pub const MOST_MADE: usize = 24;

impl Wish {
    /// What was kept in `file`.
    #[must_use]
    pub fn load(file: &std::path::Path) -> Self {
        let raw = std::fs::read(file).ok();
        raw.and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_default()
    }

    /// Keep it there.
    ///
    /// # Errors
    ///
    /// When the phone's storage refuses.
    pub fn save(&self, file: &std::path::Path) -> std::io::Result<()> {
        let begun = file.with_extension("new");
        std::fs::write(&begun, serde_json::to_vec(self)?)?;
        std::fs::rename(begun, file)
    }

    /// What they look like.
    #[must_use]
    pub fn look(&self) -> Option<Look> {
        match &self.worn {
            Value::String(name) => {
                let own = self.made.iter().find(|(one, _)| one == name);
                own.and_then(|(_, said)| Look::read(said))
            }
            one => Look::read(one),
        }
    }

    /// Keep one of their own: a new one, or one that was `before` and has
    /// another look now. Its name.
    pub fn keep(&mut self, before: Option<&str>, said: &Value) -> Option<String> {
        let Look::Own { id, .. } = Look::read(said)? else {
            return None;
        };
        let id = hex::encode(id);
        // Whoever becomes another is still worn. Somebody new is not before
        // this user says so.
        if before.is_some_and(|name| self.worn == name) {
            self.worn = json!(id);
        }
        let old = before.and_then(|name| self.made.iter().position(|(one, _)| one == name));
        let same = self.made.iter().position(|(one, _)| *one == id);
        match (old, same) {
            (_, Some(at)) if old.is_none_or(|old| old == at) => {}
            (Some(at), None) => self.made[at] = (id.clone(), said.clone()),
            (Some(at), Some(_)) => {
                self.made.remove(at);
            }
            (None, None) if self.made.len() < MOST_MADE => {
                self.made.push((id.clone(), said.clone()));
            }
            _ => return None,
        }
        Some(id)
    }

    /// What the chain shows of them now is what they are from now on. Whether
    /// that was another.
    pub fn settle(&mut self, land: &Land, me: &Member) -> bool {
        let kept = land.lock();
        let held = kept.now.as_ref().map(|mark| &mark.held);
        let Some(one) = held.and_then(|held| held.wallets.get(me)) else {
            return false;
        };
        let now = (Some(one.spot), one.own);
        let news = one.said && (self.at, self.own) != now;
        if news {
            (self.at, self.own) = now;
        }
        news
    }

    /// The word that is still to be said for the chain to show them as they
    /// want to be: what the last month's chain knew and this one does not, and
    /// what they have chosen since.
    #[must_use]
    pub fn to_say(&self, land: &Land, me: &Member) -> Option<Word> {
        let (spot, said, own, look) = {
            let kept = land.lock();
            let one = kept.now.as_ref()?.held.wallets.get(me)?;
            (one.spot, one.said, one.own, one.look.clone())
        };
        let mut word = Word::default();
        let at = self.at.unwrap_or(spot);
        let free = |at: Spot| {
            let kept = land.lock();
            let held = kept.now.as_ref().map(|mark| &mark.held);
            let there = held.and_then(|held| held.wallets.get(held.cubes.get(&at)?));
            at == spot || there.is_none_or(|one| !one.said)
        };
        if at != spot && at.can_be_taken() && free(at) {
            (word.at, word.own) = (Some(at), self.own);
        } else if !said || self.own && !own && at == spot {
            // Whoever stands somewhere stays there from now on.
            (word.at, word.own) = (Some(spot), self.own && at == spot);
        }
        let wanted = self.look();
        if wanted.is_some() && wanted != look {
            word.look = wanted;
        }
        (word.at.is_some() || word.look.is_some()).then_some(word)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    fn of(n: u32) -> Member {
        Sha256::digest(format!("budlum land {n}")).into()
    }

    fn hash_of(n: u64, fork: u8) -> String {
        format!("0x{}", hex::encode(Sha256::digest([n as u8, fork])))
    }

    /// A chain somebody can take blocks back from.
    struct Chain(Vec<Value>);

    impl Chain {
        fn add(
            &mut self,
            fork: u8,
            at: u64,
            producer: u32,
            went: &[(u32, u32, u64, Option<Word>)],
        ) {
            let n = self.0.len() as u64;
            let before = self.0.last().map(|b| b["hash"].clone());
            let went = went.iter().map(|(from, to, amount, word)| {
                json!({
                    "hash": hash_of(n, 9), "type": "Transfer",
                    "from": format!("0x{}", hex::encode(of(*from))),
                    "to": format!("0x{}", hex::encode(of(*to))),
                    "amount": format!("0x{amount:x}"),
                    "data": word.as_ref().map(|w| format!("0x{}", hex::encode(w.write()))),
                })
            });
            let block = json!({
                "hash": hash_of(n, fork),
                "parentHash": before.unwrap_or(json!("0x00")),
                "timestamp": format!("0x{at:x}"),
                "producer": hex::encode(of(producer)),
                "transactions": went.collect::<Vec<_>>(),
            });
            self.0.push(block);
        }

        /// Somebody brings what others have signed on budlum.xyz.
        fn bring(&mut self, at: u64, who: u32, all: &[Claim]) {
            self.add(0, at, who, &[(who, who, 0, None)]);
            let last = self.0.last_mut().unwrap();
            last["transactions"][0]["data"] =
                json!(format!("0x{}", hex::encode(Claim::bring(all))));
        }

        fn read(&self, land: &Land) -> Read {
            let height = self.0.len() as u64 - 1;
            land.follow_by(height, &|n| self.0.get(n as usize).cloned())
        }
    }

    fn land(name: &str) -> (Land, PathBuf) {
        let dir = std::env::temp_dir().join(format!("budlum-land-{name}-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let file = dir.join("land.json");
        let _ = std::fs::remove_file(&file);
        (Land::new(7, Some(of(999)), file.clone()), file)
    }

    fn stands(x: i32, y: i32) -> Word {
        Word {
            at: Some(Spot { x, y }),
            own: true,
            look: None,
        }
    }

    /// The same wallets stand on the same cubes on budlum.xyz: these numbers
    /// are what its own `placeFor` says.
    #[test]
    fn garden_land_stands_where_budlum_xyz_has_it() {
        let alone = [
            (-62, -24),
            (67, -42),
            (57, 14),
            (-59, -6),
            (-59, -1),
            (-85, -17),
            (-58, -50),
            (-94, 13),
        ];
        for (n, (x, y)) in (0u32..).zip(alone) {
            assert_eq!(place_for(&of(n), |_| true), Spot { x, y }, "{n}");
        }
        let mut taken = BTreeSet::new();
        let mut all = Vec::new();
        for n in 0..3000 {
            let spot = place_for(&of(n), |spot| !taken.contains(&spot));
            taken.insert(spot);
            all.push(format!("{},{}", spot.x, spot.y));
        }
        assert_eq!(
            hex::encode(Sha256::digest(all.join(" "))),
            "42ea9bfd6fd43b913e0acec0681a8b213757dad197fef34873cf1cb802e0bca4"
        );
    }

    #[test]
    fn garden_land_is_taken_by_whoever_says_so_first() {
        let (land, _) = land("first");
        let mut chain = Chain(Vec::new());
        let hour = STAYS;
        chain.add(0, 1, 1, &[(999, 2, 1_000, None)]);
        // Two want the same cube, and the first of them has it.
        chain.add(
            0,
            2,
            1,
            &[
                (1, 1, 0, Some(stands(40, 3))),
                (2, 2, 0, Some(stands(40, 3))),
            ],
        );
        assert_eq!(
            chain.read(&land),
            Read {
                changed: true,
                more: false
            }
        );
        assert_eq!(land.on(Spot { x: 40, y: 3 }), Some(of(1)));
        let two = land.spot_of(&of(2)).unwrap();
        assert_eq!(two, place_for(&of(2), |_| true));
        // The door is nobody's wallet, and the first screen nobody's cube.
        assert!(land.find(&of(999)).is_none());
        chain.add(0, 3, 1, &[(2, 2, 0, Some(stands(0, 0)))]);
        chain.read(&land);
        assert_eq!(land.spot_of(&of(2)), Some(two));
        // Whoever has said nothing gives way to somebody who does.
        let three = place_for(&of(3), |_| true);
        chain.add(0, 4, 3, &[(2, 2, 0, Some(stands(three.x, three.y)))]);
        chain.read(&land);
        assert_eq!(land.spot_of(&of(2)), Some(three));
        let moved = land.spot_of(&of(3)).unwrap();
        assert!(moved != three && moved.from(three) == 1, "{moved:?}");
        // One stays where one chose to be for an hour.
        chain.add(0, 5, 1, &[(1, 1, 0, Some(stands(41, 3)))]);
        chain.read(&land);
        assert_eq!(land.on(Spot { x: 41, y: 3 }), None);
        chain.add(0, 2 + hour, 1, &[(1, 1, 0, Some(stands(41, 3)))]);
        chain.read(&land);
        assert_eq!(land.on(Spot { x: 41, y: 3 }), Some(of(1)));
        assert_eq!(land.on(Spot { x: 40, y: 3 }), None);
    }

    #[test]
    fn garden_land_has_a_lot_for_a_cube_that_was_taken_on_budlum_xyz() {
        let said = crate::claim::tests::taken();
        let all: Vec<Claim> = said.iter().filter_map(Claim::read).collect();
        let [one, later] = <[Claim; 2]>::try_from(all).unwrap();
        let who = one.whose;
        let dir = tempfile::tempdir().unwrap();
        let claims = Arc::new(Claims::load(dir.path().join("claims"), &of(1)));
        let (empty, _) = land("taken");
        let land = empty.keeping(claims.clone());
        let mut chain = Chain(Vec::new());
        chain.add(0, one.when - 9_000, 1, &[(999, 2, 1_000, None)]);
        // Signed for a time that has not come: nobody has to believe that.
        chain.bring(one.when - 3_600_000, 2, std::slice::from_ref(&one));
        chain.read(&land);
        assert!(land.find(&who).is_none());
        chain.bring(one.when + 5_000, 2, std::slice::from_ref(&one));
        assert!(chain.read(&land).changed);
        assert_eq!(land.on(one.at), Some(who));
        assert_eq!(land.find(&who).unwrap()[6], 1);
        // Whoever brought it stands where they stood.
        assert_eq!(land.spot_of(&of(2)), Some(place_for(&of(2), |_| true)));
        // The newer one counts, and the older changes nothing behind it.
        chain.bring(later.when + 5_000, 3, std::slice::from_ref(&later));
        chain.bring(later.when + 6_000, 4, std::slice::from_ref(&one));
        chain.read(&land);
        assert_eq!(land.spot_of(&who), Some(later.at));
        assert_eq!(land.on(one.at), None);
        assert!(land.shows(&who, one.at, one.when) && land.shows(&who, later.at, later.when));

        // The next month's chain knows nothing of it, and one of those who
        // carry it brings it over.
        let members: BTreeSet<Member> = (1..=4).map(of).collect();
        let next = Land::new(8, None, dir.path().join("next.json")).keeping(claims);
        let mut chain = Chain(Vec::new());
        chain.add(0, later.when + 90_000_000, 1, &[(1, 1, 0, None)]);
        chain.read(&next);
        next.set_roles(members.clone(), None);
        let bring: Vec<_> = members.iter().map(|one| next.to_bring(one)).collect();
        assert_eq!(bring.iter().flatten().collect::<Vec<_>>(), [&later]);
        chain.bring(later.when + 90_001_000, 1, std::slice::from_ref(&later));
        chain.read(&next);
        assert_eq!(next.on(later.at), Some(who));
        assert!(members.iter().all(|one| next.to_bring(one).is_empty()));
    }

    #[test]
    fn garden_land_forgets_what_the_chain_takes_back() {
        let (land, file) = land("back");
        let mut chain = Chain(Vec::new());
        for n in 0..70 {
            chain.add(0, n, n as u32 % 5, &[]);
        }
        chain.read(&land);
        chain.add(0, 70, 1, &[(1, 1, 0, Some(stands(50, 50)))]);
        chain.read(&land);
        assert_eq!(land.on(Spot { x: 50, y: 50 }), Some(of(1)));
        // Another block stands there now, and somebody else was first in it.
        chain.0.truncate(68);
        for n in 68..73 {
            chain.add(1, n, 2, &[(2, 2, 0, Some(stands(50, 50)))]);
        }
        assert!(chain.read(&land).changed);
        assert_eq!(land.on(Spot { x: 50, y: 50 }), Some(of(2)));
        assert_eq!(land.height(), Some(72));
        // Read from the first block on it is the same.
        let (other, _) = self::land("anew");
        chain.read(&other);
        let all = (Spot { x: -FAR, y: -FAR }, Spot { x: FAR, y: FAR });
        assert_eq!(land.lots(all.0, all.1), other.lots(all.0, all.1));
        // And so it is at the next start, which begins where this one was.
        let again = Land::new(7, Some(of(999)), file.clone());
        assert_eq!(again.height(), Some(64));
        chain.read(&again);
        assert_eq!(land.lots(all.0, all.1), again.lots(all.0, all.1));
        // Another month is another land.
        assert_eq!(Land::new(8, None, file).height(), None);
    }

    #[test]
    fn garden_land_shows_whose_lot_it_is() {
        let (land, _) = land("whose");
        let mut chain = Chain(Vec::new());
        let own = json!({ "v": 1, "name": " Y\u{131}ld\u{131}z\u{7} ", "hair": [1, 2, 3] });
        let look = Look::read(&own).unwrap();
        let word = Word {
            look: Some(look.clone()),
            ..stands(-40, 20)
        };
        chain.add(
            0,
            1,
            1,
            &[
                (999, 1, 1_000, None),
                (1, 2, 30, None),
                (1, 1, 0, Some(word)),
            ],
        );
        chain.read(&land);
        assert!(land.set_roles([of(1)].into(), Some([of(2)].into())));
        assert!(!land.set_roles([of(1)].into(), None));
        let name = look.named();
        assert_eq!(
            land.find(&of(1)).unwrap(),
            json!([
                hex::encode(of(1)),
                -40,
                20,
                "v",
                "Y\u{131}ld\u{131}z",
                name,
                1
            ])
        );
        assert_eq!(land.find(&of(2)).unwrap()[3], "d");
        let mut short = [0; 8];
        short.copy_from_slice(&of(2)[..8]);
        assert_eq!(land.find_short(short), land.find(&of(2)));
        assert_eq!(land.find_short([0; 8]), None);
        let near = land.lots(Spot { x: -41, y: 20 }, Spot { x: -39, y: 20 });
        assert_eq!(near.len(), 1);
        assert!(land
            .lots(Spot { x: -41, y: 21 }, Spot { x: -39, y: 30 })
            .is_empty());
        let id = name.as_str().unwrap().to_string();
        assert_eq!(land.looks(&[id.clone()].into())[&id], own);
        let all = land.wallets(0, 10);
        assert_eq!(all["total"], 2);
        assert_eq!(all["wallets"][0][6], "970");
        assert_eq!(all["wallets"][1][6], "30");
        // What moves nothing is not counted.
        assert_eq!(
            (&all["wallets"][0][7], &all["wallets"][1][7]),
            (&json!(2), &json!(1))
        );
        assert_eq!(
            land.wallets(1, 10)["wallets"].as_array().map(Vec::len),
            Some(1)
        );
    }

    #[test]
    fn garden_land_word_is_one_or_none() {
        let word = Word {
            look: Some(Look::One(2)),
            ..stands(-FAR, FAR)
        };
        assert_eq!(Word::read(&word.write()), Some(word));
        for no in [
            r#"{"at":[40,3]}"#,
            r#"{"budlum":1}"#,
            r#"{"budlum":1,"at":[1000000,3]}"#,
            r#"{"budlum":1,"at":[4.5,3]}"#,
            r#"{"budlum":1,"look":4}"#,
            r#"{"budlum":1,"look":"a name"}"#,
            "hello",
        ] {
            assert_eq!(Word::read(no.as_bytes()), None, "{no}");
        }
        let long = json!({ "budlum": 1, "look": { "hair": "x".repeat(MOST_LOOK) } });
        assert_eq!(Word::read(long.to_string().as_bytes()), None);
    }

    #[test]
    fn garden_land_is_said_again_in_every_month() {
        let (land, _) = land("month");
        let me = of(1);
        let mut chain = Chain(Vec::new());
        chain.add(0, 1, 1, &[]);
        chain.read(&land);
        let given = land.spot_of(&me).unwrap();
        // Whoever has said nothing says where they stand, and keeps it.
        let mut wish = Wish::default();
        let word = wish.to_say(&land, &me).unwrap();
        assert_eq!((word.at, word.own), (Some(given), false));
        chain.add(0, 2, 1, &[(1, 1, 0, Some(word))]);
        chain.read(&land);
        assert_eq!(wish.to_say(&land, &me), None);
        // A cube of one's own, and one of one's own on it.
        let made = json!({ "v": 1, "name": "Ayaz" });
        let id = wish.keep(None, &made).unwrap();
        (wish.at, wish.own, wish.worn) = (Some(Spot { x: 90, y: -7 }), true, json!(id));
        let word = wish.to_say(&land, &me).unwrap();
        assert_eq!((word.at, word.own), (wish.at, true));
        assert_eq!(
            word.look.as_ref().and_then(Look::name).as_deref(),
            Some("Ayaz")
        );
        chain.add(0, 3, 1, &[(1, 1, 0, Some(word))]);
        chain.read(&land);
        assert_eq!(wish.to_say(&land, &me), None);
        // The next month's chain knows nothing of it.
        let (next, _) = self::land("next-month");
        let mut chain = Chain(Vec::new());
        chain.add(0, 1, 1, &[]);
        chain.read(&next);
        let word = wish.to_say(&next, &me).unwrap();
        assert_eq!((word.at, word.own), (wish.at, true));
        // Somebody else was there first: then nothing is said of it again.
        chain.add(0, 2, 2, &[(2, 2, 0, Some(stands(90, -7)))]);
        chain.read(&next);
        let word = wish.to_say(&next, &me).unwrap();
        assert_eq!((word.at, word.own), (next.spot_of(&me), false));
        assert_eq!(
            next.may_take(&me, Spot { x: 90, y: -7 }, 9),
            Err("land_taken")
        );
        assert_eq!(next.may_take(&me, Spot { x: 3, y: 3 }, 9), Err("land_ours"));
        assert!(!wish.settle(&next, &me), "nothing was said yet");
        chain.add(0, 3, 1, &[(1, 1, 0, Some(word))]);
        chain.read(&next);
        assert!(wish.settle(&next, &me) && !wish.settle(&next, &me));
        assert_eq!((wish.at, wish.own), (next.spot_of(&me), false));
        // One chooses, and not twice within the hour.
        assert_eq!(next.may_take(&me, Spot { x: 91, y: -7 }, 9), Ok(()));
        chain.add(0, 4, 1, &[(1, 1, 0, Some(stands(91, -7)))]);
        chain.read(&next);
        assert_eq!(
            next.may_take(&me, Spot { x: 92, y: -7 }, 9),
            Err("land_often")
        );
        assert_eq!(next.may_take(&me, Spot { x: 92, y: -7 }, 9 + STAYS), Ok(()));
        // One that is changed stays the one that is worn.
        let other = json!({ "v": 1, "name": "Ayaz", "eye": 2 });
        let new = wish.keep(Some(&id), &other).unwrap();
        assert!(new != id && wish.worn == json!(new) && wish.made.len() == 1);
        assert_eq!(wish.keep(Some(&new), &other).as_deref(), Some(new.as_str()));
        assert_eq!(wish.keep(None, &json!(3)), None);
    }

    #[test]
    fn garden_land_blocks_are_told_in_a_few_words() {
        let word = Word::read(&stands(40, 3).write()).unwrap();
        let raw = json!({
            "hash": "0xAB", "timestamp": "0x10", "producer": "",
            "transactions": [
                { "hash": "0x01", "type": "Validator(GardenLeave)", "from": "0x02", "to": "0x00", "amount": "0x0", "fee": "0x0", "timestamp": "0x9" },
                { "hash": "0x03", "type": "Transfer", "from": "0x02", "to": "0x02", "amount": "0x0", "data": format!("0x{}", hex::encode(word.write())) },
                { "hash": "0x04", "type": "Transfer", "from": "0x02", "to": "0x05", "amount": "0xff", "data": "0x00" },
            ]
        });
        let row = block_row(4, &raw);
        assert_eq!(row[0], 4);
        assert_eq!(row[1], "ab");
        assert_eq!(row[3], Value::Null);
        assert_eq!(
            row[4][0],
            json!(["01", "Validator", "02", "00", "0", "0", 9])
        );
        assert_eq!(row[4][1][1], "Place");
        assert_eq!(
            row[4][2],
            json!(["04", "Transfer", "02", "05", "255", "0", 0])
        );
    }
}
