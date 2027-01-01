//! Who is near on the land of the testnet, and how somebody is found there by
//! the address of their wallet.
//!
//! The testnet lets everybody in, and no phone holds a way to all of them: six
//! neighbours are enough for its chain. Somebody who walks over the land, or
//! has something to say to one certain person, needs others than those. The
//! phones find each other as those of a garden do ([`crate::wide`]), at places
//! whose names everybody can work out:
//!
//! * **A part of the land** is eight lots wide. Whoever is in the game leaves
//!   word at the parts around them and looks who else has: those alone hear
//!   where they are. Whoever is further away than that hears nothing of them,
//!   and nobody keeps a list. A phone is there for the part its own lot is in
//!   as well, so that whoever comes by that lot knows that its owner is out.
//! * **A person** is at home under their address. Every phone of the testnet
//!   leaves word at its own, and whoever wants to talk to somebody looks there
//!   and leaves none. So it is known to nobody else who looks for whom.
//!
//! In a crowd a phone holds a way to the nearest of them and lets the others
//! find each other.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::crypto::primitives::KeyPair;
use serde_json::{json, Value};

use crate::land::{Member, Spot};
use crate::wide::{Far, Meet, Part, Seen};

const TAG_PART: &[u8] = b"BDLM_LAND_PART_V1";
const TAG_PERSON: &[u8] = b"BDLM_LAND_PERSON_V1";
const TAG_NUMBER: &[u8] = b"BDLM_LAND_NUMBER_V1";
/// The numbers of these places. No chain and no short code has one of them.
const NUMBERS: u64 = 0x4C41 << 48;

/// A part of the land is so many lots wide, and somebody is heard over so many.
const WIDE: i32 = 8;
const HEARD: i32 = 3;
/// A part one has left is let go a little later, and a little further away:
/// whoever walks along its edge does not go in and out.
const LEAVES: i32 = 5;
/// Nobody further away is told where this user is, only that they are out: that
/// is for whoever comes by their lot, and finds it empty.
const SEEN: i32 = 12;
const STAYS: Duration = Duration::from_secs(20);
/// How long a part has one name. People come and go there.
const WATCH: u64 = 10 * 60;
/// So many phones this one holds a way to there, and so many it lets in.
pub const AROUND: usize = 20;
const ROOM: usize = 48;
/// The same for those who come to one's own door.
pub const VISITORS: usize = 10;
const DOOR: usize = 40;
/// How long a page that says nothing of where its user is still has them in the
/// game.
const QUIET: Duration = Duration::from_secs(30);
/// How long somebody is looked for after the last time there was a reason to,
/// and at most how many at once.
pub const SOUGHT: Duration = Duration::from_secs(3 * 60);
const MOST_SOUGHT: usize = 12;
/// How often those hear where this user is who are close by, those who are
/// close by and reached over other people's computers, and all the others
/// there.
const CLOSE: Duration = Duration::ZERO;
const PASSED: Duration = Duration::from_millis(280);
const AWAY: Duration = Duration::from_millis(900);

/// Whether this is the number of such a place and of no chain.
#[must_use]
pub const fn is_place(number: u64) -> bool {
    number & (0xFFFF << 48) == NUMBERS
}

fn number_of(secret: &[u8; 32]) -> u64 {
    let hash = hash_fields_bytes(&[TAG_NUMBER, secret]);
    let mut number = [0u8; 8];
    number[2..].copy_from_slice(&hash[..6]);
    NUMBERS | u64::from_be_bytes(number)
}

/// Where the phones of one place meet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Place {
    number: u64,
    secret: [u8; 32],
}

impl Place {
    fn of(secret: [u8; 32]) -> Self {
        Self {
            number: number_of(&secret),
            secret,
        }
    }
}

/// A part of the land this phone is at.
struct Around {
    place: Place,
    /// Since when it is no longer wanted.
    left: Option<Instant>,
}

struct Seeks {
    place: Place,
    until: Instant,
}

#[derive(Default)]
struct Kept {
    /// The lot this user is at, and when their page last said so.
    at: Option<(Spot, Instant)>,
    /// Their own lot.
    home: Option<Spot>,
    parts: BTreeMap<(i32, i32), Around>,
    sought: BTreeMap<Member, Seeks>,
    /// Who is not let near.
    blocked: BTreeSet<Member>,
    /// Whoever of them this phone's node is connected to, how far away they
    /// are, and whether by way of others.
    near: BTreeMap<Member, (i32, bool)>,
}

/// Rings when this phone is to be met somewhere else than before.
pub type Bell = Box<dyn Fn() + Send + Sync>;

/// The places of one month's land this phone is at.
pub struct Near {
    season: [u8; 32],
    me: Member,
    own: Place,
    kept: Mutex<Kept>,
    bell: Bell,
}

/// What the node is to do for one of those places.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wants {
    pub number: u64,
    /// Whom it is to be connected to, the nearest first.
    pub whom: Vec<Far>,
    /// Whoever is missing there, when somebody certain is.
    pub misses: Option<Member>,
    /// How many of them are enough.
    pub enough: usize,
}

fn part_of(spot: Spot) -> (i32, i32) {
    (spot.x.div_euclid(WIDE), spot.y.div_euclid(WIDE))
}

/// The parts a square of `far` lots round `spot` lies in.
fn parts_round(spot: Spot, far: i32) -> BTreeSet<(i32, i32)> {
    let of = |x: i32, y: i32| {
        part_of(Spot {
            x: spot.x + x,
            y: spot.y + y,
        })
    };
    let (low, high) = (of(-far, -far), of(far, far));
    (low.0..=high.0)
        .flat_map(|x| (low.1..=high.1).map(move |y| (x, y)))
        .collect()
}

/// Where somebody said they are, in the note they greet with.
fn said_at(note: &[u8]) -> Option<Spot> {
    let said: Value = serde_json::from_slice(note).ok()?;
    let at = said.get("at")?.as_array()?;
    Spot::new(at.first()?.as_i64()?, at.get(1)?.as_i64()?)
}

impl Near {
    /// The places of the month whose own is `season`, for the wallet `me`.
    #[must_use]
    pub fn new(season: [u8; 32], me: Member, bell: Bell) -> Self {
        let own = Place::of(hash_fields_bytes(&[TAG_PERSON, &season, &me]));
        Self {
            season,
            me,
            own,
            kept: Mutex::default(),
            bell,
        }
    }

    fn lock(&self) -> MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Nobody of these is met any more, whoever looks for whom.
    pub fn set_blocked(&self, blocked: BTreeSet<Member>) {
        let mut kept = self.lock();
        kept.near.retain(|who, _| !blocked.contains(who));
        kept.sought.retain(|who, _| !blocked.contains(who));
        kept.blocked = blocked;
    }

    /// This user is at the lot `at` now, or not in the game any more, and their
    /// own is `home`. Whether that is news for the places.
    pub fn walks(&self, at: Option<Spot>, home: Option<Spot>, now: Instant) -> bool {
        let mut kept = self.lock();
        let before = (kept.at.map(|(spot, _)| spot), kept.home);
        kept.at = at.map(|spot| (spot, now));
        kept.home = home;
        drop(kept);
        let news = before != (at, home);
        if news {
            (self.bell)();
        }
        news
    }

    /// Whether this user is in the game out there.
    #[must_use]
    pub fn is_out(&self) -> bool {
        self.lock().at.is_some()
    }

    /// There is something to say to `who`: they are looked for, and no longer
    /// than `long` after the last time. Whether they were not until now.
    pub fn seek(&self, who: Member, long: Duration, now: Instant) -> bool {
        let mut kept = self.lock();
        if who == self.me || kept.blocked.contains(&who) {
            return false;
        }
        let until = now + long;
        if let Some(seeks) = kept.sought.get_mut(&who) {
            seeks.until = seeks.until.max(until);
            return false;
        }
        if kept.sought.len() >= MOST_SOUGHT {
            // Whoever was wanted longest ago waits for the next time.
            let oldest = kept.sought.iter().min_by_key(|(_, s)| s.until);
            let Some((oldest, _)) = oldest.filter(|(_, s)| s.until <= until) else {
                return false;
            };
            let oldest = *oldest;
            kept.sought.remove(&oldest);
        }
        let secret = hash_fields_bytes(&[TAG_PERSON, &self.season, &who]);
        kept.sought.insert(
            who,
            Seeks {
                place: Place::of(secret),
                until,
            },
        );
        drop(kept);
        (self.bell)();
        true
    }

    /// Everybody who is looked for.
    #[must_use]
    pub fn sought(&self) -> BTreeSet<Member> {
        self.lock().sought.keys().copied().collect()
    }

    fn part(&self, (x, y): (i32, i32)) -> Place {
        Place::of(hash_fields_bytes(&[
            TAG_PART,
            &self.season,
            &x.to_le_bytes(),
            &y.to_le_bytes(),
        ]))
    }

    /// The places this phone is at now: its own door, the parts of the land
    /// around its user, and those of whoever is looked for.
    pub fn meets(&self, key: &KeyPair, port: u16, now: Instant) -> Vec<Meet> {
        let mut kept = self.lock();
        let kept = &mut *kept;
        if kept.at.is_some_and(|(_, said)| now > said + QUIET) {
            kept.at = None;
        }
        kept.sought.retain(|_, seeks| seeks.until > now);
        let (mut wanted, mut stays) = (BTreeSet::new(), BTreeSet::new());
        if let Some((at, _)) = kept.at {
            wanted = parts_round(at, HEARD);
            stays = parts_round(at, LEAVES);
            wanted.extend(kept.home.map(part_of));
        }
        for part in &wanted {
            let place = self.part(*part);
            let around = kept.parts.entry(*part);
            around.or_insert(Around { place, left: None }).left = None;
        }
        let out = kept.at.is_some();
        kept.parts.retain(|part, around| {
            if wanted.contains(part) || stays.contains(part) {
                around.left = None;
                return true;
            }
            out && now < *around.left.get_or_insert(now) + STAYS
        });
        let note = kept.at.map(|(at, _)| json!({ "at": [at.x, at.y] }));
        let note = note.map_or_else(Vec::new, |note| note.to_string().into_bytes());
        let meet = |place: Place| Meet::of(place.number, place.secret, key.clone(), port);
        let parts = kept.parts.values().map(|around| Meet {
            most: AROUND,
            note: note.clone(),
            watch: WATCH,
            room: ROOM,
            ..meet(around.place)
        });
        let sought = kept.sought.values().map(|seeks| Meet {
            most: 8,
            part: Part::Guest,
            tells: false,
            ..meet(seeks.place)
        });
        let own = Meet {
            most: VISITORS,
            part: Part::Host,
            tells: false,
            room: DOOR,
            ..meet(self.own)
        };
        parts.chain(sought).chain([own]).collect()
    }

    /// Whom the node is to be connected to for each of these places, of those
    /// this phone has `seen`.
    #[must_use]
    pub fn wants(&self, seen: &Seen) -> Vec<Wants> {
        let kept = self.lock();
        let here = |number: u64| {
            let far = seen.far.get(&number).into_iter().flatten();
            far.filter(|f| f.open && !kept.blocked.contains(&f.member))
                .cloned()
        };
        let mut all: Vec<Wants> = Vec::new();
        for (who, seeks) in &kept.sought {
            all.push(Wants {
                number: seeks.place.number,
                whom: here(seeks.place.number)
                    .filter(|f| f.member == *who)
                    .collect(),
                misses: Some(*who),
                enough: 1,
            });
        }
        all.push(Wants {
            number: self.own.number,
            whom: here(self.own.number).collect(),
            misses: None,
            enough: VISITORS,
        });
        let at = kept.at.map(|(at, _)| at);
        for around in kept.parts.values() {
            let mut whom: Vec<Far> = here(around.place.number).collect();
            whom.sort_by_cached_key(|f| (far_from(at, &f.note), f.member));
            all.push(Wants {
                number: around.place.number,
                whom,
                misses: None,
                enough: AROUND,
            });
        }
        all
    }

    /// The node is connected to these now: whoever of them is around is near.
    pub fn set_near(&self, seen: &Seen, connected: &BTreeSet<Member>) {
        let mut kept = self.lock();
        let at = kept.at.map(|(at, _)| at);
        let mut near: BTreeMap<Member, (i32, bool)> = BTreeMap::new();
        for around in kept.parts.values() {
            for f in seen.far.get(&around.place.number).into_iter().flatten() {
                if connected.contains(&f.member) && !kept.blocked.contains(&f.member) {
                    let far = far_from(at, &f.note);
                    let one = near.entry(f.member).or_insert((far, !f.direct));
                    one.0 = one.0.min(far);
                    one.1 &= !f.direct;
                }
            }
        }
        // Who stands beside somebody on one Wi-Fi is met there, and the node is
        // connected without a door of this phone's.
        kept.near = near;
    }

    /// Those who hear where this user is, and how often each of them does.
    #[must_use]
    pub fn hears(&self) -> Vec<(Member, Duration)> {
        let kept = self.lock();
        if kept.at.is_none() {
            return Vec::new();
        }
        let often = |far: i32, passed: bool| match (far <= HEARD, passed) {
            (true, false) => CLOSE,
            (true, true) => PASSED,
            (false, _) => AWAY,
        };
        let near = kept.near.iter();
        near.map(|(who, (far, passed))| (*who, often(*far, *passed)))
            .collect()
    }

    /// Whether somebody is near enough to be told where this user is.
    #[must_use]
    pub fn sees(&self, who: &Member) -> bool {
        let kept = self.lock();
        kept.near.get(who).is_some_and(|(far, _)| *far <= SEEN)
    }

    /// Whether somebody is one of those who are around.
    #[must_use]
    pub fn is_near(&self, who: &Member) -> bool {
        self.lock().near.contains_key(who)
    }

    /// Whether this user wants nothing to do with somebody.
    #[must_use]
    pub fn is_blocked(&self, who: &Member) -> bool {
        self.lock().blocked.contains(who)
    }
}

/// How many lots away somebody is who greets with this note.
fn far_from(at: Option<Spot>, note: &[u8]) -> i32 {
    at.zip(said_at(note))
        .map_or(i32::MAX, |(at, there)| at.from(there))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key() -> KeyPair {
        match KeyPair::from_seed(&[7; 32]) {
            Ok(key) => key,
            Err(_) => panic!("key"),
        }
    }

    fn at_home(season: [u8; 32], me: Member) -> Near {
        Near::new(season, me, Box::new(|| ()))
    }

    fn spot(x: i32, y: i32) -> Spot {
        Spot { x, y }
    }

    fn numbers(near: &Near, now: Instant) -> BTreeMap<u64, Meet> {
        let all = near.meets(&key(), 1, now).into_iter();
        all.map(|meet| (meet.chain_id, meet)).collect()
    }

    fn far(n: u8, at: Spot, direct: bool) -> Far {
        Far {
            member: [n; 32],
            door: Some(u16::from(n)),
            direct,
            passed: false,
            open: true,
            carries: false,
            note: json!({ "at": [at.x, at.y] }).to_string().into_bytes(),
        }
    }

    #[test]
    fn garden_two_who_hear_each_other_meet_somewhere() {
        let now = Instant::now();
        for (at, other) in [
            (spot(0, 0), spot(3, -3)),
            (spot(-1, 7), spot(-4, 8)),
            (spot(15, 15), spot(16, 16)),
            (spot(-999_999, 999_999), spot(-999_996, 999_996)),
        ] {
            let (a, b) = (at_home([1; 32], [1; 32]), at_home([1; 32], [2; 32]));
            a.walks(Some(at), None, now);
            b.walks(Some(other), None, now);
            let (ours, theirs) = (numbers(&a, now), numbers(&b, now));
            let both = ours.iter().filter(|(n, m)| {
                m.part == Part::Both && theirs.get(n).is_some_and(|t| t.secret == m.secret)
            });
            assert!(both.count() > 0, "{at:?} {other:?}");
            assert!(ours.keys().all(|n| is_place(*n)));
            // At the parts around one, and not at half the land.
            assert!(ours.values().filter(|m| m.part == Part::Both).count() <= 4);
        }
        // Another month is somewhere else.
        let (a, next) = (at_home([1; 32], [1; 32]), at_home([2; 32], [1; 32]));
        next.walks(Some(spot(0, 0)), None, now);
        a.walks(Some(spot(0, 0)), None, now);
        let (this, that) = (numbers(&a, now), numbers(&next, now));
        assert!(this.keys().all(|n| !that.contains_key(n)));
    }

    #[test]
    fn garden_somebody_who_walks_leaves_what_is_behind() {
        let now = Instant::now();
        let near = at_home([1; 32], [1; 32]);
        assert_eq!(numbers(&near, now).len(), 1, "only one's own door");
        assert!(near.walks(Some(spot(4, 4)), Some(spot(80, 80)), now));
        assert!(!near.walks(Some(spot(4, 4)), Some(spot(80, 80)), now));
        // The part one is in, one's own lot's, and the door.
        let first = numbers(&near, now);
        assert_eq!(first.len(), 3);
        near.walks(Some(spot(6, 4)), Some(spot(80, 80)), now);
        assert_eq!(numbers(&near, now).len(), 4, "the next one begins near");
        near.walks(Some(spot(20, 4)), Some(spot(80, 80)), now);
        let later = now + STAYS / 2;
        assert_eq!(numbers(&near, later).len(), 5);
        near.walks(Some(spot(20, 4)), Some(spot(80, 80)), later + STAYS);
        let _ = numbers(&near, later + STAYS);
        let end = later + STAYS * 2 + Duration::from_secs(1);
        near.walks(Some(spot(20, 4)), Some(spot(80, 80)), end);
        // Of the two behind, the one right beside is kept: they may turn back.
        assert_eq!(numbers(&near, end).len(), 4);
        // A page that has gone says so, and one that broke says nothing.
        assert_eq!(numbers(&near, end + QUIET * 2).len(), 1);
        assert!(!near.is_out());
    }

    #[test]
    fn garden_somebody_is_looked_for_under_their_address() {
        let now = Instant::now();
        let (a, b) = (at_home([1; 32], [1; 32]), at_home([1; 32], [2; 32]));
        assert!(a.seek([2; 32], SOUGHT, now));
        assert!(!a.seek([2; 32], SOUGHT, now));
        assert!(!a.seek([1; 32], SOUGHT, now), "nobody looks for oneself");
        let door = |near: &Near, part| {
            let all = numbers(near, now).into_values();
            let mut all = all.filter(|m| m.part == part).map(|m| m.secret);
            all.next()
        };
        assert_eq!(door(&a, Part::Guest), door(&b, Part::Host));
        // So many at once, and the newest before those wanted longest ago.
        for n in 3..3 + MOST_SOUGHT as u8 {
            assert!(a.seek([n; 32], SOUGHT * 2, now));
        }
        assert_eq!(a.sought().len(), MOST_SOUGHT);
        assert!(!a.sought().contains(&[2; 32]));
        let _ = numbers(&a, now + SOUGHT * 3);
        assert!(a.sought().is_empty());
        b.set_blocked([[1; 32]].into());
        assert!(!b.seek([1; 32], SOUGHT, now));
    }

    #[test]
    fn garden_the_nearest_hear_it_most_often() {
        let now = Instant::now();
        let near = at_home([1; 32], [1; 32]);
        near.walks(Some(spot(4, 4)), None, now);
        let part = numbers(&near, now).into_values();
        let part = part.filter(|m| m.part == Part::Both).map(|m| m.chain_id);
        let Some(part) = part.min() else {
            panic!("a part")
        };
        let mut seen = Seen::default();
        let mut all: Vec<Far> = (10..60u8)
            .map(|n| far(n, spot(4 + i32::from(n) % 7, 4), true))
            .collect();
        all.push(far(2, spot(5, 4), false));
        all.push(far(3, spot(5, 4), true));
        seen.far.insert(part, all);
        near.set_blocked([[3; 32]].into());
        let wants = near.wants(&seen);
        let wants = wants.iter().find(|w| w.number == part);
        let whom = wants.map(|w| (w.whom.clone(), w.enough));
        let Some((whom, enough)) = whom else {
            panic!("wants")
        };
        assert_eq!(enough, AROUND);
        assert!(whom.iter().all(|f| f.member != [3; 32]));
        let away: Vec<i32> = whom
            .iter()
            .map(|f| far_from(Some(spot(4, 4)), &f.note))
            .collect();
        assert!(away.windows(2).all(|two| two[0] <= two[1]), "{away:?}");
        // Whoever the node has no connection to hears nothing.
        near.set_near(&seen, &[[2; 32], [3; 32], [14; 32], [18; 32]].into());
        let hears: BTreeMap<Member, Duration> = near.hears().into_iter().collect();
        assert_eq!(hears.get(&[2; 32]), Some(&PASSED));
        assert_eq!(hears.get(&[3; 32]), None);
        assert_eq!(hears.get(&[14; 32]), Some(&CLOSE));
        assert_eq!(hears.get(&[18; 32]), Some(&AWAY));
        assert!(near.is_near(&[2; 32]) && !near.is_near(&[20; 32]));
        assert!(near.sees(&[14; 32]) && near.sees(&[18; 32]) && !near.sees(&[20; 32]));
        near.walks(None, None, now);
        assert!(near.hears().is_empty());
    }
}
