//! The newest blocks of a chain this phone keeps, as the page shows them: a
//! garden's, and those of the testnet beside it.

use std::collections::{btree_map::Entry, BTreeMap};
use std::sync::{Mutex, PoisonError};

use serde_json::{json, Value};

use crate::rpc::Rpc;
use crate::soil::number;

/// How many of the last blocks the page is shown, and how many of them may
/// still be replaced.
const SHOWN: u64 = 32;
const SETTLED: u64 = 4;

/// What was read of them, so that a block is asked for once.
#[derive(Default)]
pub struct Blocks(Mutex<BTreeMap<u64, Value>>);

impl Blocks {
    /// The last blocks up to `height`, the newest first. `producer` is the
    /// address of whoever made one, or nothing where the chain says nothing.
    pub fn read(&self, rpc: &Rpc, height: u64) -> Vec<Value> {
        self.last(height, |block_number| {
            rpc.call_sync("bud_getBlockByNumber", json!([block_number]))
                .ok()
        })
    }

    fn last(&self, height: u64, ask: impl Fn(u64) -> Option<Value>) -> Vec<Value> {
        let mut kept = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        // The newest are read again: others may stand in their place now.
        kept.retain(|n, _| n + SETTLED < height && n + 2 * SHOWN > height);
        let mut blocks = Vec::new();
        for block_number in (height.saturating_sub(SHOWN - 1)..=height).rev() {
            if let Entry::Vacant(place) = kept.entry(block_number) {
                let Some(block) = ask(block_number).filter(|block| !block.is_null()) else {
                    continue;
                };
                let transactions = block.get("transactions").and_then(Value::as_array);
                let producer = block.get("producer").and_then(Value::as_str);
                place.insert(json!({
                    "number": block_number,
                    "hash": block.get("hash"),
                    "producer": producer.filter(|p| !p.is_empty()).map(prefixed),
                    "at": block.get("timestamp").and_then(number),
                    "transactions": transactions.map_or(0, Vec::len),
                }));
            }
            blocks.extend(kept.get(&block_number).cloned());
        }
        blocks
    }
}

fn prefixed(address: &str) -> String {
    if address.starts_with("0x") {
        address.to_string()
    } else {
        format!("0x{address}")
    }
}

/// What the page is shown of the testnet's own chain. Nobody of it has a
/// name: whoever made a block is an address.
pub async fn of_testnet(node: Option<Rpc>, kept: std::sync::Arc<Blocks>) -> Value {
    let read = tokio::task::spawn_blocking(move || {
        let node = node?;
        let status = node.call_sync("bud_getStatus", json!([])).ok()?;
        let height = status.get("blockNumber").and_then(number)?;
        let mut blocks = kept.read(&node, height);
        for block in &mut blocks {
            block["producer"] = match &block["producer"] {
                Value::Null => Value::Null,
                address => json!({ "address": address, "name": null, "nick": null }),
            };
        }
        Some((height, blocks))
    });
    let (height, blocks) = read.await.ok().flatten().unzip();
    json!({
        "height": height,
        "here": 0,
        "members": 0,
        "records": 0,
        "blocks": blocks.unwrap_or_default(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn garden_last_blocks_are_asked_for_once_and_the_newest_again() {
        let asked = RefCell::new(Vec::new());
        let ask = |n: u64| {
            asked.borrow_mut().push(n);
            Some(
                json!({ "hash": format!("{n}"), "producer": if n.is_multiple_of(2) { "ab" } else { "" }, "timestamp": 7, "transactions": [1, 2] }),
            )
        };
        let blocks = Blocks::default();
        let shown = blocks.last(100, ask);
        assert_eq!(shown.len(), 32);
        assert_eq!(shown[0]["number"], 100);
        assert_eq!(shown[0]["producer"], "0xab");
        assert_eq!(shown[1]["producer"], Value::Null);
        assert_eq!(shown[0]["transactions"], 2);
        asked.borrow_mut().clear();
        // One more came: it is read, and those that may have changed with it.
        assert_eq!(blocks.last(101, ask)[0]["number"], 101);
        assert_eq!(*asked.borrow(), [101, 100, 99, 98, 97]);
        // A chain that has just begun has as many as it has.
        assert_eq!(Blocks::default().last(2, ask).len(), 3);
        // What the node does not say is left out, and asked for again.
        assert!(Blocks::default().last(5, |_| None).is_empty());
    }
}
