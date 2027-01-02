//! In which order the members of a garden came to it.
//!
//! In the game their lots lie side by side, and everybody sees the same lot at
//! the same place. The chain names its members by their addresses, where whoever
//! is new comes in between two others. So the place somebody has is the how
//! manieth they came: whoever comes later moves nobody, and where somebody has
//! left their place stays free for them.
//!
//! The chain is read for that once, from its first block on, and what was found
//! is kept beside it. Its last blocks may still be taken back, and are read
//! again with every new one.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::rpc::Rpc;
use crate::soil::parse32;

/// How many of the last blocks may still be others.
const SETTLED: u64 = 8;
/// How many are read in one go.
const AT_ONCE: u64 = 300;

#[derive(Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
struct Kept {
    /// The blocks up to here were read, and the name of the last one that no
    /// other takes the place of any more.
    read: Option<u64>,
    settled: Option<(u64, String)>,
    /// Who came, and with which block.
    came: Vec<(u64, String)>,
}

/// The places of a garden.
pub struct Seats {
    file: PathBuf,
    kept: Kept,
    /// The chain was read up to its end.
    whole: bool,
}

impl Seats {
    /// What was found before.
    #[must_use]
    pub fn load(file: &Path) -> Self {
        let raw = std::fs::read(file).ok();
        Self {
            file: file.to_path_buf(),
            kept: raw
                .and_then(|raw| serde_json::from_slice(&raw).ok())
                .unwrap_or_default(),
            whole: false,
        }
    }

    /// Read on up to `height`. Whether somebody has another place now.
    pub fn follow(&mut self, rpc: &Rpc, height: u64) -> bool {
        self.follow_by(height, &|n| {
            rpc.call_sync("bud_getBlockByNumber", json!([n])).ok()
        })
    }

    fn follow_by(&mut self, height: u64, ask: &dyn Fn(u64) -> Option<Value>) -> bool {
        if self.whole && self.kept.read == Some(height) {
            return false;
        }
        let was = (self.whole, self.kept.came.clone());
        let name = |block: &Value| Some(block.get("hash")?.as_str()?.to_string());
        // Another chain than the one that was read: from its first block on.
        if let Some((at, hash)) = &self.kept.settled {
            let there = ask(*at).as_ref().and_then(name);
            if there.is_some_and(|there| there != *hash) {
                self.kept = Kept::default();
            }
        }
        let settled = self.kept.settled.as_ref().map(|(at, _)| *at);
        self.kept
            .came
            .retain(|(at, _)| settled.is_some_and(|s| *at <= s));
        let mut next = settled.map_or(0, |at| at + 1);
        let end = height.min(next + AT_ONCE);
        while next <= end {
            let Some(block) = ask(next).filter(|block| !block.is_null()) else {
                break;
            };
            let all = block.get("transactions").and_then(Value::as_array);
            for one in all.into_iter().flatten() {
                let text = |name: &str| one.get(name).and_then(Value::as_str).unwrap_or_default();
                let Some(who) = parse32(text("from")) else {
                    continue;
                };
                let who = format!("0x{}", hex::encode(who));
                let joins = text("type").starts_with("Validator(GardenJoin");
                if joins && self.kept.came.iter().all(|(_, one)| *one != who) {
                    self.kept.came.push((next, who));
                }
            }
            if next + SETTLED <= height {
                self.kept.settled = name(&block).map(|hash| (next, hash));
            }
            self.kept.read = Some(next);
            next += 1;
        }
        self.whole = self.kept.read == Some(height);
        let begun = self.file.with_extension("new");
        if serde_json::to_vec(&self.kept).is_ok_and(|raw| std::fs::write(&begun, raw).is_ok()) {
            let _ = std::fs::rename(begun, &self.file);
        }
        self.whole && was != (true, self.kept.came.clone())
    }

    /// The place of somebody, from 0 on: whoever founded the garden came with
    /// its first block and no other, and has the first. Nothing until the chain
    /// was read.
    #[must_use]
    pub fn of(&self, address: &str) -> Option<usize> {
        let at = self.kept.came.iter().position(|(_, who)| who == address);
        self.whole.then(|| at.map_or(0, |at| at + 1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn who(n: u8) -> String {
        format!("0x{}", hex::encode([n; 32]))
    }

    fn block(name: &str, joins: &[u8]) -> Value {
        let went = joins.iter().map(|n| {
            json!({ "type": "Validator(GardenJoin { invite: GardenInvite { .. } })", "from": who(*n) })
        });
        let other = [json!({ "type": "Validator(GardenLeave)", "from": who(99) })];
        json!({ "hash": name, "transactions": went.chain(other).collect::<Vec<_>>() })
    }

    #[test]
    fn garden_members_keep_the_place_they_came_to() {
        let file = std::env::temp_dir().join(format!("budlum-seats-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let mut chain = vec![block("0", &[]), block("1", &[7]), block("2", &[3, 5])];
        let mut seats = Seats::load(&file);
        assert_eq!(seats.of(&who(7)), None, "nothing is known yet");
        let ask = |chain: &[Value]| {
            let chain = chain.to_vec();
            move |n: u64| chain.get(n as usize).cloned()
        };
        assert!(seats.follow_by(2, &ask(&chain)));
        // The founder's is the first, and then whoever came when.
        let places = |seats: &Seats, all: &[u8]| -> Vec<Option<usize>> {
            all.iter().map(|n| seats.of(&who(*n))).collect()
        };
        assert_eq!(
            places(&seats, &[1, 7, 3, 5]),
            [Some(0), Some(1), Some(2), Some(3)]
        );
        // Somebody whose address is before all others moves nobody.
        chain.push(block("3", &[2]));
        assert!(seats.follow_by(3, &ask(&chain)));
        assert!(!seats.follow_by(3, &ask(&chain)));
        assert_eq!(
            places(&seats, &[1, 7, 3, 5, 2]),
            [Some(0), Some(1), Some(2), Some(3), Some(4)]
        );
        // The last block went, and with it whoever came in it.
        chain[3] = block("3b", &[4]);
        for n in 4..20 {
            chain.push(block(&n.to_string(), &[]));
        }
        assert!(seats.follow_by(19, &ask(&chain)));
        assert_eq!(places(&seats, &[4]), [Some(4)]);
        // It goes on where it was at the next start, and does not begin anew.
        let asked = std::cell::RefCell::new(0);
        let mut again = Seats::load(&file);
        let count = |n: u64| {
            *asked.borrow_mut() += 1;
            chain.get(n as usize).cloned()
        };
        assert!(again.follow_by(19, &count));
        assert_eq!(places(&again, &[1, 7, 4]), [Some(0), Some(1), Some(4)]);
        assert!(*asked.borrow() <= 10, "{}", asked.borrow());
        // Where another chain stands now its own members count, from its first
        // block on.
        let other: Vec<Value> = (0..14).map(|n| block(&format!("x{n}"), &[9])).collect();
        assert!(again.follow_by(13, &ask(&other)));
        assert_eq!(places(&again, &[9, 7]), [Some(1), Some(0)]);
        let _ = std::fs::remove_file(file);
    }
}
