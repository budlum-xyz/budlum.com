//! A cube somebody takes on budlum.xyz with a wallet that was made there.
//!
//! Such a wallet has no app that could say a word on the chain. It signs on
//! the page that it stands on this cube from this moment on, and whoever has an
//! app brings that to the chain in a transfer of their own. Who brings it does
//! not matter: what it says holds by its own two signatures, and is checked by
//! every phone that reads the chain.
//!
//! It is signed for the land and not for one of its chains, for those begin
//! anew every month: so it can be brought again to the next one, by anybody,
//! and says the same there. Every phone that carries the testnet keeps what it
//! has read of them, and when a month begins they bring them over, each its
//! share ([`Claims`]): nobody has to keep a server for a cube to stay whose it
//! is. The proof is the one of `wallet/` in the repository of budlum.xyz, part
//! for part.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use budlum_wallet_core::crypto::auth_policy::{address_v4, key_digest, policy_commitment};
use ed25519_dalek::{Signature, VerifyingKey};
use serde_json::{json, Value};
use sha3::{Digest, Sha3_256};

use crate::land::{Member, Spot};

type Lattice = ml_dsa::MlDsa87;

/// The number of the land, which a place is signed with instead of that of a
/// chain: `GLND`.
pub const LAND: u64 = 0x474C_4E44;
const TAG: &[u8] = b"BDLM_XYZ_PLACE_V1";
const CONTEXT: &[u8] = b"BUDLUM-XYZ-PLACE-V1";
/// How a transfer begins that brings some.
const OPENS: &[u8] = br#"{"budlum":1,"places":"#;
const VERSION: u8 = 1;
const ED_KEY: usize = 32;
const ML_KEY: usize = 2592;
const DIGEST: usize = 32;
const ED_SIGN: usize = 64;
const ML_SIGN: usize = 4627;
const PROOF: usize = 1 + ED_KEY + ML_KEY + 2 * DIGEST + ED_SIGN + ML_SIGN;
/// So many of them go in one transfer, and that is the longest it may be: a
/// block holds three such.
pub const TOGETHER: usize = 8;
const MOST: usize = TOGETHER * 11 * 1024;
/// A clock may go this much before the blocks' own, in milliseconds.
const EARLY: u64 = 10 * 60 * 1000;
/// So many are kept for the next month, those that were signed last.
const KEPT: usize = 2_048;
/// One of the phones brings a claim at once. When the chain still does not show
/// it after this long there are two that do, then four, and so on: most of
/// those who carry the chain are away at any time.
const TURN: Duration = Duration::from_secs(25);

/// That a wallet stands on a cube, signed by its owner.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Claim {
    pub whose: Member,
    pub at: Spot,
    /// When it was signed, in milliseconds.
    pub when: u64,
    proof: Vec<u8>,
}

impl Claim {
    /// What a page sent, when it is one and what it says holds.
    #[must_use]
    pub fn read(said: &Value) -> Option<Self> {
        let whose = said.get("whose")?.as_str().and_then(crate::soil::parse32)?;
        let at = said.get("at")?.as_array()?;
        let at = Spot::new(at.first()?.as_i64()?, at.get(1)?.as_i64()?)?;
        let when = said.get("when")?.as_u64()?;
        let proof = said.get("proof")?.as_str()?;
        let proof = STANDARD.decode(proof).ok().filter(|p| p.len() == PROOF)?;
        let claim = Self {
            whose,
            at,
            when,
            proof,
        };
        claim.holds().then_some(claim)
    }

    /// Whether a transfer with these bytes may bring some: what they say is
    /// only read when its block is.
    #[must_use]
    pub fn may_be(raw: &[u8]) -> bool {
        raw.len() <= MOST && raw.starts_with(OPENS)
    }

    /// Those a transfer brings, each of which holds by itself.
    #[must_use]
    pub fn brought(raw: &[u8]) -> Vec<Self> {
        if !Self::may_be(raw) {
            return Vec::new();
        }
        let said = serde_json::from_slice::<Value>(raw).unwrap_or_default();
        let all = said.get("places").and_then(Value::as_array);
        let all = all.into_iter().flatten().take(TOGETHER);
        all.filter_map(Self::read).collect()
    }

    /// The bytes of a transfer that brings these.
    #[must_use]
    pub fn bring(all: &[Self]) -> Vec<u8> {
        let all: Vec<_> = all.iter().take(TOGETHER).map(Self::said).collect();
        let mut raw = OPENS.to_vec();
        raw.extend(json!(all).to_string().into_bytes());
        raw.push(b'}');
        raw
    }

    fn said(&self) -> Value {
        json!({
            "whose": hex::encode(self.whose),
            "at": [self.at.x, self.at.y],
            "when": self.when,
            "proof": STANDARD.encode(&self.proof),
        })
    }

    /// Whether it is not signed for a time that has not come yet.
    #[must_use]
    pub const fn is_past(&self, now: u64) -> bool {
        self.when <= now.saturating_add(EARLY)
    }

    /// Whether the two signatures are those of this wallet.
    fn holds(&self) -> bool {
        self.signed().is_some()
    }

    fn signed(&self) -> Option<()> {
        let (version, rest) = self.proof.split_first()?;
        let (ed_key, rest) = rest.split_at_checked(ED_KEY)?;
        let (ml_key, rest) = rest.split_at_checked(ML_KEY)?;
        let (root, rest) = rest.split_at_checked(DIGEST)?;
        let (device, rest) = rest.split_at_checked(DIGEST)?;
        let (ed_sign, ml_sign) = rest.split_at_checked(ED_SIGN)?;
        let ed_key: [u8; ED_KEY] = ed_key.try_into().ok()?;
        let whose = policy_commitment(
            &ed_key,
            &key_digest(ml_key),
            &root.try_into().ok()?,
            &device.try_into().ok()?,
        );
        if *version != VERSION || address_v4(&whose) != self.whose {
            return None;
        }
        let said = self.message();
        let key = VerifyingKey::from_bytes(&ed_key).ok()?;
        let sign = Signature::from_bytes(&ed_sign.try_into().ok()?);
        (!key.is_weak()).then_some(())?;
        key.verify_strict(&said, &sign).ok()?;
        let key = ml_dsa::EncodedVerifyingKey::<Lattice>::try_from(ml_key).ok()?;
        let sign = ml_dsa::EncodedSignature::<Lattice>::try_from(ml_sign).ok()?;
        let sign = ml_dsa::Signature::<Lattice>::decode(&sign)?;
        ml_dsa::VerifyingKey::<Lattice>::decode(&key)
            .verify_with_context(&said, CONTEXT, &sign)
            .then_some(())
    }

    /// The 32 bytes both keys have signed.
    fn message(&self) -> [u8; 32] {
        let mut hasher = Sha3_256::new();
        let (chain, x, y, when) = (
            LAND.to_be_bytes(),
            self.at.x.to_be_bytes(),
            self.at.y.to_be_bytes(),
            self.when.to_be_bytes(),
        );
        for part in [TAG, self.whose.as_slice(), &chain, &x, &y, &when] {
            hasher.update(u32::try_from(part.len()).unwrap_or(u32::MAX).to_be_bytes());
            hasher.update(part);
        }
        hasher.finalize().into()
    }
}

/// The cubes that were taken on budlum.xyz, as far as this phone has read of
/// them: each in a file of its own, for they are long and seldom needed.
pub struct Claims {
    dir: PathBuf,
    kept: Mutex<Kept>,
}

#[derive(Default)]
struct Kept {
    /// Whose, where and when, without the proof.
    all: BTreeMap<Member, (Spot, u64)>,
    /// Those a page gave this phone to bring. They wait for nobody's turn.
    given: BTreeSet<Member>,
    /// Since when this phone has all of the chain that goes now.
    since: Option<(u64, Instant)>,
}

impl Claims {
    /// What was kept in `dir`.
    #[must_use]
    pub fn load(dir: PathBuf) -> Self {
        let mut kept = Kept::default();
        let files = std::fs::read_dir(&dir).ok();
        for file in files.into_iter().flatten().flatten() {
            let name = file.file_name();
            let Some(whose) = name.to_str().and_then(crate::soil::parse32) else {
                continue;
            };
            if let Some(claim) = read_file(&file.path()).filter(|claim| claim.whose == whose) {
                kept.all.insert(whose, (claim.at, claim.when));
            }
        }
        Self {
            dir,
            kept: Mutex::new(kept),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn file(&self, whose: &Member) -> PathBuf {
        self.dir.join(hex::encode(whose))
    }

    /// Keep this one, when it is newer than what is known of its wallet.
    pub fn keep(&self, claim: &Claim) {
        let mut kept = self.lock();
        let had = kept.all.get(&claim.whose);
        if had.is_some_and(|(_, when)| *when >= claim.when) {
            return;
        }
        let raw = claim.said().to_string();
        let file = self.file(&claim.whose);
        let begun = file.with_extension("new");
        let _ = std::fs::create_dir_all(&self.dir);
        if std::fs::write(&begun, raw).is_err() || std::fs::rename(&begun, file).is_err() {
            return;
        }
        kept.all.insert(claim.whose, (claim.at, claim.when));
        while kept.all.len() > KEPT {
            let first = kept.all.iter().min_by_key(|(_, (_, when))| *when);
            let Some(first) = first.map(|(whose, _)| *whose) else {
                break;
            };
            kept.all.remove(&first);
            let _ = std::fs::remove_file(self.file(&first));
        }
    }

    /// A page gave this one to this phone to bring.
    pub fn give(&self, claim: &Claim) {
        self.keep(claim);
        self.lock().given.insert(claim.whose);
    }

    /// Those this phone is to bring to the chain now. `waits` says of one of
    /// them whether the chain has room for it and does not know it yet, and
    /// `members` who else carries the chain. Everybody knows whose turn it is:
    /// each claim has an order of its own among them, and whoever comes later
    /// in it waits whether somebody before them has done it ([`TURN`]).
    #[must_use]
    pub fn turn(
        &self,
        chain: u64,
        me: &Member,
        members: &BTreeSet<Member>,
        waits: &dyn Fn(&Member, Spot, u64) -> bool,
    ) -> Vec<Claim> {
        let mut kept = self.lock();
        let since = match kept.since {
            Some((of, since)) if of == chain => since,
            _ => {
                kept.since = Some((chain, Instant::now()));
                Instant::now()
            }
        };
        let turns = u32::try_from(since.elapsed().as_secs() / TURN.as_secs()).unwrap_or(u32::MAX);
        let all = 1u32.checked_shl(turns).unwrap_or(u32::MAX);
        let mut out = Vec::new();
        let mut done = Vec::new();
        for (whose, (at, when)) in &kept.all {
            if !waits(whose, *at, *when) {
                done.push(*whose);
                continue;
            }
            if out.len() < TOGETHER
                && (kept.given.contains(whose) || place_among(whose, me, members) < all)
            {
                out.extend(read_file(&self.file(whose)));
            }
        }
        for whose in done {
            kept.given.remove(&whose);
        }
        out
    }
}

fn read_file(file: &std::path::Path) -> Option<Claim> {
    let raw = std::fs::read(file).ok()?;
    Claim::read(&serde_json::from_slice(&raw).ok()?)
}

/// How many of `members` come before `me` in the order this wallet's claim has
/// among them.
fn place_among(whose: &Member, me: &Member, members: &BTreeSet<Member>) -> u32 {
    let far = |who: &Member| -> [u8; 32] {
        let mut hasher = Sha3_256::new();
        hasher.update(whose);
        hasher.update(who);
        hasher.finalize().into()
    };
    let own = far(me);
    let before = members.iter().filter(|who| far(who) < own).count();
    u32::try_from(before).unwrap_or(u32::MAX)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// Two places one wallet took on budlum.xyz, as its page wrote them down.
    pub fn taken() -> Vec<Value> {
        let all: Value = serde_json::from_str(include_str!("../tests/claims.json")).unwrap();
        all.as_array().unwrap().clone()
    }

    #[test]
    fn garden_a_place_taken_on_budlum_xyz_holds_wherever_it_is_brought() {
        let all: Vec<Claim> = taken().iter().filter_map(Claim::read).collect();
        assert_eq!(all.len(), 2);
        for (claim, said) in all.iter().zip(taken()) {
            assert_eq!(hex::encode(claim.whose), said["whose"].as_str().unwrap());
            assert_eq!(json!([claim.at.x, claim.at.y]), said["at"]);
            assert!(claim.is_past(claim.when) && !claim.is_past(claim.when - EARLY - 1));
        }
        let raw = Claim::bring(&all);
        assert_eq!(Claim::brought(&raw), all);
        // It is no word of whoever brings it, and a word brings nobody.
        assert!(crate::land::Word::read(&raw).is_none());
        assert!(Claim::brought(br#"{"budlum":1,"at":[40,40],"own":true}"#).is_empty());
        // As many as go in one transfer have room in it.
        let many: Vec<Claim> = (0..TOGETHER).map(|_| all[0].clone()).collect();
        assert!(Claim::may_be(&Claim::bring(&many)));
        assert_eq!(Claim::brought(&Claim::bring(&many)).len(), TOGETHER);
    }

    #[test]
    fn garden_each_phone_brings_its_share_of_them_to_the_next_month() {
        let dir = tempfile::tempdir().unwrap();
        let all: Vec<Claim> = taken().iter().filter_map(Claim::read).collect();
        let claims = Claims::load(dir.path().join("claims"));
        claims.keep(&all[1]);
        // An older one of the same wallet says nothing any more.
        claims.keep(&all[0]);
        let claims = Claims::load(dir.path().join("claims"));
        let members: BTreeSet<Member> = (1..=5).map(|n| [n; 32]).collect();
        let waits = |_: &Member, at: Spot, _: u64| at == all[1].at;
        let first = members
            .iter()
            .find(|who| place_among(&all[1].whose, who, &members) == 0)
            .unwrap();
        let other = members.iter().find(|who| *who != first).unwrap();
        assert_eq!(claims.turn(7, first, &members, &waits), [all[1].clone()]);
        assert!(claims.turn(7, other, &members, &waits).is_empty());
        // Whoever was given one brings it at once, until the chain has it.
        claims.give(&all[1]);
        assert_eq!(claims.turn(7, other, &members, &waits), [all[1].clone()]);
        assert!(claims.turn(7, other, &members, &|_, _, _| false).is_empty());
        assert!(claims.turn(7, other, &members, &waits).is_empty());
        // When nobody before them does it, the next one does.
        claims.lock().since = Some((7, Instant::now().checked_sub(TURN * 5).unwrap()));
        assert_eq!(claims.turn(7, other, &members, &waits), [all[1].clone()]);
    }

    #[test]
    fn garden_nobody_says_for_somebody_else_where_they_stand() {
        let [said, other] = taken().try_into().unwrap();
        let with = |name: &str, value: Value| {
            let mut said: Value = said.clone();
            said[name] = value;
            Claim::read(&said)
        };
        assert!(with("at", json!([41, -7])).is_none());
        assert!(with("when", json!(said["when"].as_u64().unwrap() + 1)).is_none());
        assert!(with("whose", json!("11".repeat(32))).is_none());
        assert!(with("proof", other["proof"].clone()).is_none());
        assert!(with("proof", json!("")).is_none());
        let mut raw = STANDARD.decode(said["proof"].as_str().unwrap()).unwrap();
        for at in [0, 1, 40, 2700, 2740, 2760, 7000] {
            raw[at] ^= 1;
            assert!(
                with("proof", json!(STANDARD.encode(&raw))).is_none(),
                "{at}"
            );
            raw[at] ^= 1;
        }
        assert!(with("proof", json!(STANDARD.encode(&raw))).is_some());
    }
}
