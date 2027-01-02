//! What the pages ask about the land: who stands where on it, what this user
//! wants to be there, and, for budlum.xyz, what the testnet's chain says.
//!
//! Nothing of it comes from a server. This phone is a validator of the testnet
//! and has the chain itself; a page is told what stands in it. What a user is
//! on the land is theirs to say: the app keeps it, their wallet signs it, and
//! a page keeps nothing of it.

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::claim::{self, Claim};
use crate::land::{self, Land, Look, Member, Spot, Wish, Word, MOST_LOTS};
use crate::life::{now_ms, Life, Open};
use crate::methods::{refuse, Refusal};
use crate::rpc::Rpc;
use crate::soil::{number, parse32};

/// What a page of budlum.xyz may ask, which is let in by nobody: what stands
/// on the chain for everybody to read. Nothing of a garden, a chat or a call is
/// among it, and nothing that signs or changes anything.
pub const PUBLIC: [&str; 6] = [
    "net.status",
    "net.blocks",
    "net.wallets",
    "net.looks",
    "net.balances",
    "net.ask",
];
/// What the node itself is asked there ([`ask`]): each of these only reads what
/// every node of the testnet tells everybody.
pub const READS: [&str; 11] = [
    "bud_getStatus",
    "bud_getBlockByNumber",
    "bud_getTransactionReceipt",
    "bud_getBalance",
    "bud_validatorList",
    "bud_hubGetApps",
    "bud_socialGetFeed",
    "bud_socialGetPost",
    "bud_bnsReverseResolve",
    "bud_bnsListNamesByOwner",
    "bud_bnsResolveFull",
];
/// So many questions to the node come at once.
const MOST_ASKS: usize = 64;
/// How many lots a page may ask for along one side.
const MOST_WIDE: i32 = 400;
/// How many accounts are asked about at once.
const MOST_ASKED: usize = 64;
/// How long a page waits for the chain to say that somebody stands somewhere.
const STANDS: Duration = Duration::from_secs(40);

/// Somebody who makes a character keeps it again and again while they do. Only
/// when they wear it, or have left it alone for so long, does the chain hear of
/// it: one word for all of their work.
const WORKS: Duration = Duration::from_secs(45);

/// What this user wants to be on the land, and where that is kept.
pub struct Wishes {
    file: PathBuf,
    kept: Mutex<Wish>,
    /// When somebody they made was kept last, while it is still being made.
    works: Mutex<Option<Instant>>,
}

impl Wishes {
    #[must_use]
    pub fn load(file: PathBuf) -> Self {
        Self {
            kept: Mutex::new(Wish::load(&file)),
            works: Mutex::new(None),
            file,
        }
    }

    fn lock(&self) -> MutexGuard<'_, Wish> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn works(&self, since: Option<Instant>) {
        *self.works.lock().unwrap_or_else(PoisonError::into_inner) = since;
    }

    fn is_at_work(&self) -> bool {
        let since = *self.works.lock().unwrap_or_else(PoisonError::into_inner);
        since.is_some_and(|since| since.elapsed() < WORKS)
    }

    /// Another wallet is another person, and stands somewhere else. Those this
    /// user made stay theirs.
    pub fn is_another(&self) {
        let mut kept = self.lock();
        (kept.at, kept.own) = (None, false);
        let _ = kept.save(&self.file);
    }

    /// What they look like, when they have said.
    #[must_use]
    pub fn look(&self) -> Option<Look> {
        self.lock().look()
    }

    /// See [`Wish::to_say`].
    #[must_use]
    pub fn to_say(&self, land: &Land, me: &Member) -> Option<Word> {
        let mut word = self.lock().to_say(land, me)?;
        if self.is_at_work() {
            word.look = None;
        }
        (word.at.is_some() || word.look.is_some()).then_some(word)
    }

    /// See [`Wish::settle`].
    pub fn settle(&self, land: &Land, me: &Member) {
        let mut kept = self.lock();
        if kept.settle(land, me) {
            let _ = kept.save(&self.file);
        }
    }

    /// Change what is wished, and keep it.
    fn change<T>(&self, with: impl FnOnce(&mut Wish) -> Result<T, Refusal>) -> Result<T, Refusal> {
        let mut kept = self.lock();
        let mut next = kept.clone();
        let done = with(&mut next)?;
        next.save(&self.file).map_err(|e| refuse("storage", e))?;
        *kept = next;
        Ok(done)
    }

    /// Those this user made, and which one they are.
    fn told(&self) -> Value {
        let kept = self.lock();
        let made = kept.made.iter().map(|(name, look)| json!([name, look]));
        json!({
            "made": made.collect::<Vec<_>>(),
            "worn": kept.worn,
            "at": kept.at.map(|at| [at.x, at.y]),
            "own": kept.own,
        })
    }
}

/// What the others of this user's gardens were last seen to look like. Whoever
/// is on the testnet says it on its chain; whoever is not says it only while
/// they are here, and their character lives on their lot afterwards as well.
pub struct Seen {
    file: PathBuf,
    kept: Mutex<Vec<(String, Value)>>,
}

/// So many of them are kept, whoever was seen last.
const MOST_SEEN: usize = 400;

impl Seen {
    #[must_use]
    pub fn load(file: PathBuf) -> Self {
        let raw = std::fs::read(&file).ok();
        let kept = raw.and_then(|raw| serde_json::from_slice(&raw).ok());
        Self {
            kept: Mutex::new(kept.unwrap_or_default()),
            file,
        }
    }

    fn lock(&self) -> MutexGuard<'_, Vec<(String, Value)>> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Somebody looks like this.
    pub fn keep(&self, who: &Member, look: &Look) {
        let Ok(said) = serde_json::from_str::<Value>(&look.told().1) else {
            return;
        };
        let who = hex::encode(who);
        let mut kept = self.lock();
        let last = kept.iter().find(|(one, _)| *one == who);
        if last.is_some_and(|(_, one)| *one == said) {
            return;
        }
        kept.retain(|(one, _)| *one != who);
        kept.push((who, said));
        if kept.len() > MOST_SEEN {
            kept.remove(0);
        }
        let begun = self.file.with_extension("new");
        if serde_json::to_vec(&*kept).is_ok_and(|raw| std::fs::write(&begun, raw).is_ok()) {
            let _ = std::fs::rename(begun, &self.file);
        }
    }

    fn of(&self, who: &Member) -> Option<Look> {
        let who = hex::encode(who);
        let kept = self.lock();
        let (_, said) = kept.iter().find(|(one, _)| *one == who)?;
        Look::read(said)
    }
}

/// This phone out on the land of this month's testnet.
#[derive(Clone)]
pub struct Out {
    pub life: Arc<Life>,
    pub open: Open,
    pub rpc: Rpc,
    /// The testnet's chain, and the month it is of.
    pub chain: u64,
    pub month: String,
}

/// A call about the land, as it is answered off the app's own state.
pub struct Asked {
    pub method: String,
    pub params: Value,
    pub out: Option<Out>,
    pub wishes: Arc<Wishes>,
    pub seen: Arc<Seen>,
    /// The gardens this phone lives in: whoever is there sees what this user
    /// looks like at once.
    pub gardens: Vec<Arc<Life>>,
    pub me: Member,
}

/// Whether a call is about the land and answered by [`answer`].
#[must_use]
pub fn is_about_it(method: &str) -> bool {
    let of = |name: &str| {
        method
            .strip_prefix(name)
            .is_some_and(|m| m.starts_with('.'))
    };
    method == "made" || of("land") && method != "land.who" || of("made") || of("net")
}

fn spot(said: Option<&Value>, name: &str) -> Result<Spot, Refusal> {
    let at = said.and_then(Value::as_array);
    at.and_then(|at| Spot::new(at.first()?.as_i64()?, at.get(1)?.as_i64()?))
        .ok_or_else(|| refuse("bad_request", name))
}

fn count(params: &Value, name: &str) -> u64 {
    params.get(name).and_then(number).unwrap_or(0)
}

fn names(params: &Value, name: &str, most: usize) -> BTreeSet<String> {
    let all = params.get(name).and_then(Value::as_array);
    let all = all.into_iter().flatten().filter_map(Value::as_str);
    all.take(most).map(str::to_string).collect()
}

/// Answer a call about the land. It may wait for a block.
///
/// # Errors
///
/// A refusal the page shows. `testnet_off` when this phone does not carry the
/// testnet, and so knows nothing of the land.
pub fn answer(asked: &Asked) -> Result<Value, Refusal> {
    let Asked {
        params, wishes, me, ..
    } = asked;
    let changed = || {
        if let Some(look) = wishes.look() {
            for life in &asked.gardens {
                life.wear(&look);
            }
            if let Some(out) = &asked.out {
                out.life.wear(&look);
            }
        }
        if let Some(out) = &asked.out {
            out.life.stand();
        }
    };
    match asked.method.as_str() {
        "made" => return Ok(wishes.told()),
        "made.keep" => {
            let before = params.get("before").and_then(Value::as_str);
            let look = params.get("look").unwrap_or(&Value::Null);
            let kept = wishes.change(|wish| {
                let kept = wish.keep(before, look);
                kept.ok_or_else(|| refuse("bad_request", "look"))
            })?;
            wishes.works(Some(Instant::now()));
            changed();
            return Ok(json!({ "name": kept }));
        }
        "made.wear" => {
            let worn = params.get("worn").cloned().unwrap_or(Value::Null);
            wishes.change(|wish| {
                wish.worn = worn;
                let known = wish.look().is_some();
                known
                    .then_some(())
                    .ok_or_else(|| refuse("bad_request", "worn"))
            })?;
            wishes.works(None);
            changed();
            return Ok(json!({}));
        }
        "made.of" => {
            // What the chain says of somebody counts, and where it says nothing
            // what they were seen in.
            let land = asked.out.as_ref().map(|out| &out.open.land);
            let all = names(params, "addresses", MOST_LOTS).into_iter();
            let looks = all.filter_map(|who| {
                let one = parse32(&who)?;
                let said = land.and_then(|land| land.look_of(&one));
                let look = said.or_else(|| asked.seen.of(&one))?;
                let says = serde_json::from_str::<Value>(&look.told().1).ok()?;
                Some((who, json!([look.named(), says])))
            });
            return Ok(json!({ "looks": looks.collect::<serde_json::Map<_, _>>() }));
        }
        _ => {}
    }
    let off = || refuse("testnet_off", "this phone does not carry the testnet");
    let out = asked.out.as_ref().ok_or_else(off)?;
    let land = &out.open.land;
    match asked.method.as_str() {
        "land.lots" => {
            let from = spot(params.get("from"), "from")?;
            let to = spot(params.get("to"), "to")?;
            if (to.x - from.x).max(to.y - from.y) > MOST_WIDE {
                return Err(refuse("bad_request", "to"));
            }
            let mut lots = land.lots(from, to);
            hide(out, &mut lots);
            Ok(json!({ "lots": lots, "height": land.height() }))
        }
        "land.find" => {
            let all = if let Some(short) = params.get("short").and_then(Value::as_str) {
                let short = hex::decode(short).ok().and_then(|raw| raw.try_into().ok());
                let short = short.ok_or_else(|| refuse("bad_request", "short"))?;
                vec![land.find_short(short)]
            } else if params.get("addresses").is_some() {
                // All those of a garden at once: where they stand out there.
                let all = names(params, "addresses", MOST_LOTS).into_iter();
                all.map(|who| land.find(&parse32(&who)?)).collect()
            } else {
                let who = params.get("address").and_then(Value::as_str);
                let who = who.and_then(parse32);
                let who = who.ok_or_else(|| refuse("bad_request", "address"))?;
                vec![land.find(&who)]
            };
            let mut lots: Vec<_> = all.into_iter().flatten().collect();
            hide(out, &mut lots);
            Ok(json!({ "lot": lots.first(), "lots": lots }))
        }
        "land.looks" | "net.looks" => {
            Ok(json!({ "looks": land.looks(&names(params, "names", 256)) }))
        }
        "land.take" => take(out, wishes, me, spot(params.get("at"), "at")?),
        "land.pass" => pass(out, params),
        "net.ask" => ask(&out.rpc, params),
        "net.status" => Ok(status(out)),
        "net.blocks" => {
            let blocks = land::blocks(&out.rpc, count(params, "from"), count(params, "count"));
            Ok(json!({ "blocks": blocks }))
        }
        "net.wallets" => {
            let from = usize::try_from(count(params, "from")).unwrap_or(usize::MAX);
            Ok(land.wallets(from, MOST_LOTS))
        }
        "net.balances" => {
            let who = names(params, "addresses", MOST_ASKED).into_iter();
            let has = who.filter(|who| parse32(who).is_some()).filter_map(|who| {
                let has = out.rpc.call_sync("bud_getBalance", json!([who])).ok()?;
                Some((who, json!(number(&has)?.to_string())))
            });
            Ok(json!({ "balances": has.collect::<serde_json::Map<_, _>>() }))
        }
        _ => Err(refuse("unknown_method", &asked.method)),
    }
}

/// Somebody this user wants nothing to do with has a lot, and is not to be
/// seen on it.
fn hide(out: &Out, lots: &mut [Value]) {
    for lot in lots {
        let who = lot[0].as_str().and_then(parse32);
        if who.is_some_and(|who| out.open.near.is_blocked(&who)) {
            (lot[4], lot[5]) = (Value::Null, Value::Null);
            if let Some(lot) = lot.as_array_mut() {
                lot.push(json!(true));
            }
        }
    }
}

/// How the chain of the testnet stands.
fn status(out: &Out) -> Value {
    let status = out.rpc.call_sync("bud_getStatus", json!([])).ok();
    let of = |name: &str| status.as_ref().and_then(|s| s.get(name).and_then(number));
    let height = of("blockNumber");
    let last = height.map(|n| out.rpc.call_sync("bud_getBlockByNumber", json!([n])));
    let last = last.and_then(Result::ok);
    let now = out.life.status();
    json!({
        "chain_id": format!("0x{:016x}", out.chain),
        "month": out.month,
        "height": height,
        "final": of("finalizedHeight"),
        "at": last.and_then(|block| block.get("timestamp").and_then(number)),
        "state": now.get("state"),
        "members": now.get("members"),
        "here": now.get("here"),
        "read": out.open.land.height(),
        // Whoever joins has their first coins from here. It is nobody's wallet.
        "door": crate::commons::door().map(|door| hex::encode(door.sig_key.public_key_bytes())),
    })
}

/// Ask the node what it tells everybody: several questions at once, each with
/// its own answer, for whoever follows the chain from beside this app.
fn ask(rpc: &Rpc, params: &Value) -> Result<Value, Refusal> {
    let asks = params.get("asks").and_then(Value::as_array);
    let asks = asks.filter(|asks| asks.len() <= MOST_ASKS);
    let asks = asks.ok_or_else(|| refuse("bad_request", "asks"))?;
    let answers = asks.iter().map(|one| {
        let method = one.get(0).and_then(Value::as_str).unwrap_or_default();
        if !READS.contains(&method) {
            return json!({ "error": "not a question for here" });
        }
        let with = one.get(1).filter(|with| with.is_array()).cloned();
        match rpc.call_sync(method, with.unwrap_or_else(|| json!([]))) {
            Ok(said) => json!({ "result": said }),
            Err(why) => json!({ "error": why }),
        }
    });
    Ok(json!({ "answers": answers.collect::<Vec<_>>() }))
}

/// Take cubes that were taken on budlum.xyz, to bring them to the chain. Whoever
/// hands them on does not matter: each holds by what its own wallet signed.
///
/// # Errors
///
/// `bad_request` where one of them does not hold, and why the chain would not
/// have it.
pub fn hand_on(out: &Out, places: &[Value]) -> Result<Vec<Claim>, Refusal> {
    let all: Vec<Claim> = places.iter().filter_map(Claim::read).collect();
    let now = now_ms();
    let most = claim::TOGETHER;
    if all.is_empty() || all.len() != places.len() || all.len() > most {
        return Err(refuse("bad_request", "places"));
    }
    if !all.iter().all(|one| one.is_past(now)) {
        return Err(refuse("bad_request", "when"));
    }
    may_stand(&out.open.land, &all)?;
    all.iter().for_each(|one| out.open.land.give(one));
    out.life.stand();
    Ok(all)
}

/// Whether the chain would have these where they say, or shows them there.
fn may_stand(land: &Land, all: &[Claim]) -> Result<(), Refusal> {
    for one in all {
        if !land.shows(&one.whose, one.at, one.when) {
            let may = land.may_take(&one.whose, one.at, one.when);
            may.map_err(|why| refuse(why, "somebody else stands there, or stays"))?;
        }
    }
    Ok(())
}

/// The same for a page that is let in, which waits until the chain shows them.
fn pass(out: &Out, params: &Value) -> Result<Value, Refusal> {
    let land = &out.open.land;
    let places = params.get("places").and_then(Value::as_array);
    let all = hand_on(out, places.map_or(&[], Vec::as_slice))?;
    let began = Instant::now();
    loop {
        let there = |one: &Claim| land.spot_of(&one.whose) == Some(one.at);
        if all.iter().all(there) {
            let lots = all.iter().filter_map(|one| land.find(&one.whose));
            return Ok(json!({ "lots": lots.collect::<Vec<_>>() }));
        }
        may_stand(land, &all)?;
        if began.elapsed() > STANDS {
            return Err(refuse("slow", "no block took it yet"));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// Stand on that cube from now on: the wallet says so, and the chain shows it
/// before the page is told.
fn take(out: &Out, wishes: &Wishes, me: &Member, at: Spot) -> Result<Value, Refusal> {
    let land = &out.open.land;
    let may = || {
        let may = land.may_take(me, at, now_ms());
        may.map_err(|why| refuse(why, "somebody else stands there, or stays"))
    };
    may()?;
    wishes.change(|wish| {
        (wish.at, wish.own) = (Some(at), true);
        Ok(())
    })?;
    out.life.stand();
    let began = Instant::now();
    loop {
        let lot = land.find(me);
        let own = lot.as_ref().is_some_and(|lot| lot[6] == 1);
        if own && land.spot_of(me) == Some(at) {
            return Ok(json!({ "lot": lot }));
        }
        // Somebody was there a block earlier.
        may()?;
        if began.elapsed() > STANDS {
            return Err(refuse("slow", "no block took it yet"));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(method: &str, params: Value, wishes: &Arc<Wishes>) -> Asked {
        Asked {
            method: method.into(),
            params,
            out: None,
            wishes: wishes.clone(),
            seen: Arc::new(Seen::load(
                std::env::temp_dir().join("budlum-seen-none.json"),
            )),
            gardens: Vec::new(),
            me: [1; 32],
        }
    }

    #[test]
    fn garden_whoever_was_seen_looks_like_that_when_they_are_away() {
        let file = std::env::temp_dir().join(format!("budlum-seen-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let seen = Seen::load(file.clone());
        let made = Look::read(&json!({ "v": 1, "name": "Ayaz" })).unwrap();
        seen.keep(&[2; 32], &Look::One(1));
        seen.keep(&[3; 32], &made);
        seen.keep(&[2; 32], &made);
        let again = Seen::load(file.clone());
        assert_eq!(again.of(&[2; 32]), Some(made.clone()));
        assert_eq!(again.of(&[4; 32]), None);
        for n in 0..MOST_SEEN {
            let mut who = [9; 32];
            who[..8].copy_from_slice(&n.to_le_bytes());
            again.keep(&who, &Look::One(0));
        }
        assert_eq!(again.lock().len(), MOST_SEEN);
        assert_eq!(
            again.of(&[2; 32]),
            None,
            "whoever was seen longest ago goes"
        );
        let _ = std::fs::remove_file(file);
    }

    #[test]
    fn garden_what_somebody_made_is_kept_by_the_app() {
        let file = std::env::temp_dir().join(format!("budlum-wish-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let wishes = Arc::new(Wishes::load(file.clone()));
        let call = |method: &str, params: Value| answer(&asked(method, params, &wishes));
        assert_eq!(call("made", json!({})).unwrap()["worn"], Value::Null);
        let look = json!({ "v": 1, "name": "Ayaz" });
        let kept = call("made.keep", json!({ "look": look })).unwrap()["name"].clone();
        assert_eq!(kept.as_str().map(str::len), Some(16));
        // It is there, and nobody wears it yet; and while it is still being
        // made the chain hears nothing of it.
        assert_eq!(call("made", json!({})).unwrap()["worn"], Value::Null);
        assert!(wishes.is_at_work());
        call("made.wear", json!({ "worn": kept })).unwrap();
        assert!(!wishes.is_at_work());
        let more = json!({ "v": 1, "name": "Ayaz", "eye": 2 });
        let params = json!({ "before": kept, "look": more });
        let other = call("made.keep", params).unwrap()["name"].clone();
        assert_eq!(call("made", json!({})).unwrap()["worn"], other);
        assert!(wishes.is_at_work());
        let back = json!({ "before": other, "look": look });
        assert_eq!(call("made.keep", back).unwrap()["name"], kept);
        for no in [json!(4), json!("0011223344556677"), Value::Null] {
            assert!(call("made.wear", json!({ "worn": no })).is_err());
        }
        assert!(call("made.keep", json!({ "look": 2 })).is_err());
        // It is there at the next start, and nothing of it needs the testnet.
        let again = Wishes::load(file.clone()).told();
        assert_eq!(again["worn"], kept);
        assert_eq!(again["made"], json!([[kept, look]]));
        let _ = std::fs::remove_file(file);
        // The land is known to whoever carries the testnet.
        for method in PUBLIC {
            assert_eq!(call(method, json!({})).unwrap_err().0, "testnet_off");
        }
    }

    #[test]
    fn garden_the_public_door_opens_to_the_chain_alone() {
        for method in PUBLIC {
            assert!(
                method.starts_with("net.") && is_about_it(method),
                "{method}"
            );
        }
        // Whatever the node is asked there only reads.
        for method in READS {
            let word = method.trim_start_matches("bud_");
            let reads = ["get", "validatorList", "hubGet", "socialGet", "bns"];
            assert!(reads.iter().any(|one| word.starts_with(one)), "{method}");
        }
        let nowhere = Rpc::new(9, "-".into());
        let asks = json!({ "asks": [["bud_sendRawTransaction", []], ["bud_stop"]] });
        let answers = ask(&nowhere, &asks).unwrap()["answers"].clone();
        let no = json!({ "error": "not a question for here" });
        assert_eq!(answers, json!([no, no]));
        let many = json!({ "asks": vec![json!(["bud_getStatus"]); MOST_ASKS + 1] });
        assert!(ask(&nowhere, &many).is_err() && ask(&nowhere, &json!({})).is_err());
        for method in [
            "land.who",
            "chats",
            "wallet.send",
            "node",
            "landing",
            "network",
        ] {
            assert!(!is_about_it(method), "{method}");
        }
    }
}
