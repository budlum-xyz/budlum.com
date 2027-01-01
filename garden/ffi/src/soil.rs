//! The soil of a garden: B.U.D. objects, sealed under the garden's own key.
//!
//! Everything a member shares becomes an object of the garden's chain. It is
//! coded and sealed on this phone by the protocol's own client code, its
//! record is registered in a block, and every member's phone is handed the
//! share of it the chain drew for that member. The chain sees a commitment
//! and never a byte of the content; whoever is not in the garden has neither
//! the key nor a share.
//!
//! What is sealed is never the content but its QR video ([`crate::film`]), and
//! a phone that reads an object plays it.
//!
//! What this phone has read or shared it keeps opened in its private
//! directory, so a garden reads the same with every other member away. Calls
//! here block: they run on the garden's own threads, never on the page's.
//!
//! Pictures, films and files are no objects of the chain where every member's
//! phone knows better: they stay with whoever shared them ([`crate::keep`]).
//! What is below carries them for the others.

use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, PoisonError, TryLockError};
use std::time::{Duration, Instant};

use budlum_core::bud::client;
use budlum_core::bud::content_id::ContentKey;
use budlum_core::bud::custody::prove_segment_root;
use budlum_core::bud::fountain::FountainError;
use budlum_core::bud::limits::{BudLimits, Profile};
use budlum_core::bud::pipeline::{fresh_sealed_salt, ObjectRecord, PipelineError};
use budlum_core::bud::segment::Segmentation;
use budlum_core::bud::stream::{FileSource, Reopen, StreamUpload};
use budlum_core::bud::tx::BudTx;
use budlum_core::core::address::Address;
use budlum_core::core::hash::hash_fields_bytes;
use budlum_core::core::transaction::{Transaction, TransactionType};
use budlum_core::crypto::primitives::KeyPair;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::film::Hand;
use crate::keep::Keep;
use crate::methods::{refuse, Refusal};
use crate::rpc::Rpc;

/// The key every object of a garden is sealed under, from the garden's key.
const TAG_CONTENT_KEY: &[u8] = b"BDLM_GARDEN_CONTENT_KEY_V1";
/// How long an object is registered for, in epochs. A garden's epochs pass
/// only while its members share something, so this is no date: an object
/// stays until its owner removes it.
const LIFETIME_EPOCHS: u64 = 1 << 40;
/// How long a transaction may take to be in a block before the page hears
/// that the garden is slow. Members who are away make a block wait a turn.
const BLOCK_WAIT: Duration = Duration::from_secs(90);
/// How often the node is asked while something is awaited.
const POLL: Duration = Duration::from_millis(300);
/// How many polls pass before a transaction that waits is offered again.
const ASK_AGAIN: u32 = 10;
/// The largest object of the chain. Longer content has no place on every
/// member's phone, and stays on its owner's ([`crate::keep`]).
pub const MAX_OBJECT_BYTES: u64 = 256 << 20;

/// Why an object cannot be read now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Unread {
    /// The holders that have it are away; it is there when they are back.
    Away,
    /// The chain has no such object, or it was removed.
    Gone,
    /// It does not open: not sealed for this garden, or damaged.
    Closed,
    /// It was written with a machine that came after this app.
    Later,
}

impl Unread {
    /// The code the page translates.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        match self {
            Self::Away => "away",
            Self::Gone => "gone",
            Self::Closed => "closed",
            Self::Later => "later",
        }
    }
}

/// An object this phone made and still owes to some of its holders.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Owed {
    /// The salt it was sealed with: with the content and the garden's key it
    /// makes the same object again.
    salt: String,
    /// The repair space it was coded with.
    symbols_per_segment: u32,
    /// What the chain is to record of it.
    #[serde(default)]
    record: Option<ObjectRecord>,
    /// The holders that took their share, by segment.
    #[serde(default)]
    taken: BTreeMap<u64, BTreeSet<String>>,
}

/// The objects of one garden on this phone.
pub struct Soil {
    /// What stays with whoever shared it.
    pub keep: Arc<Keep>,
    /// Whether every member's phone has the machine of today.
    renewed: AtomicBool,
    rpc: Rpc,
    key: KeyPair,
    chain_id: u64,
    dir: PathBuf,
    content_key: ContentKey,
    /// Held from a transaction's nonce to its block: this phone sends one
    /// transaction at a time.
    turn: Mutex<()>,
    /// The objects that are being read now.
    reading: Mutex<BTreeSet<String>>,
    /// One of them is read.
    read: Condvar,
    /// What the holders took of a share they do not have whole yet.
    given: Mutex<BTreeSet<Batch>>,
}

/// A part of a holder's share: the object, the segment, the holder, where the
/// share begins and which part of it this is.
type Batch = (String, u64, String, u32, usize);

/// Symbols fetched beyond a segment's own, as the client has it.
const SLACK: u64 = 4;

/// An object being read by one thread. The others that want it wait.
pub(crate) struct Reading<'a> {
    soil: &'a Soil,
    object: &'a str,
}

impl Drop for Reading<'_> {
    fn drop(&mut self) {
        let reading = self.soil.reading.lock();
        let mut reading = reading.unwrap_or_else(PoisonError::into_inner);
        reading.remove(self.object);
        self.soil.read.notify_all();
    }
}

impl Soil {
    /// The soil of the garden `chain_id`, kept under `dir`.
    ///
    /// # Errors
    ///
    /// When its directories cannot be made.
    pub fn new(
        rpc: Rpc,
        key: KeyPair,
        chain_id: u64,
        dir: PathBuf,
        garden_key: &[u8; 32],
    ) -> std::io::Result<Self> {
        for name in ["content", "owed", "spool", "film"] {
            std::fs::create_dir_all(dir.join(name))?;
        }
        let soil = Self {
            keep: Keep::new(chain_id, &dir, garden_key)?,
            renewed: AtomicBool::new(false),
            rpc,
            key,
            chain_id,
            dir,
            content_key: ContentKey(hash_fields_bytes(&[TAG_CONTENT_KEY, garden_key])),
            turn: Mutex::new(()),
            reading: Mutex::default(),
            read: Condvar::new(),
            given: Mutex::default(),
        };
        // What was being opened when the phone went off is half a copy that
        // nothing would ever take away.
        for entry in std::fs::read_dir(soil.dir.join("content"))?.flatten() {
            if entry.path().extension().is_some() {
                std::fs::remove_file(entry.path())?;
            }
        }
        soil.play_again()?;
        Ok(soil)
    }

    /// Until 1.1 the app took a video it could not play for the content
    /// itself, and kept it as that: what somebody with a newer app shared
    /// stayed closed here for good, after an update as well. Those are played
    /// now, once.
    fn play_again(&self) -> std::io::Result<()> {
        let done = self.dir.join("played-again");
        if done.exists() {
            return Ok(());
        }
        for object in self.copies() {
            let path = self.content_path(&object);
            let mut head = [0u8; 4];
            let read = std::fs::File::open(&path)
                .and_then(|mut file| std::io::Read::read_exact(&mut file, &mut head));
            if read.is_err() || !crate::film::is_film(&head) || self.keep.has(&object) {
                continue;
            }
            let played = path.with_extension("played");
            if crate::film::play_file(&path, &played).is_ok() {
                std::fs::rename(&played, &path)?;
            } else {
                let _ = std::fs::remove_file(&played);
            }
        }
        std::fs::write(done, b"")
    }

    /// Whether every member's phone has the machine of today: with one that
    /// has not, what everybody reads is written with the one before.
    pub fn set_renewed(&self, renewed: bool) {
        self.renewed.store(renewed, Ordering::SeqCst);
    }

    fn hand(&self) -> Hand {
        if self.renewed.load(Ordering::SeqCst) {
            Hand::New
        } else {
            Hand::Before
        }
    }

    /// This phone's address.
    #[must_use]
    pub fn me(&self) -> Address {
        Address::from(self.key.public_key_bytes())
    }

    /// Where the opened content of `object` is kept.
    #[must_use]
    pub fn content_path(&self, object: &str) -> PathBuf {
        self.dir.join("content").join(object)
    }

    fn owed_path(&self, object: &str) -> PathBuf {
        self.dir.join("owed").join(object)
    }

    /// The video of an object this phone still owes to somebody. One from
    /// before the videos was sealed as it was.
    fn film_path(&self, object: &str) -> PathBuf {
        let film = self.dir.join("film").join(object);
        if film.exists() {
            film
        } else {
            self.content_path(object)
        }
    }

    fn storage(&self, method: &str, request: Value) -> Result<Value, String> {
        self.rpc.call_sync(method, json!([request]))
    }

    fn nonce(&self) -> Result<u64, String> {
        let answer = self
            .rpc
            .call_sync("bud_getNonce", json!([self.me().to_hex()]))?;
        number(&answer).ok_or_else(|| "nonce".to_string())
    }

    /// Sign and send one transaction and wait until it is in a block, for as
    /// long as a page waits for an answer.
    ///
    /// # Errors
    ///
    /// `refused` with the node's reason, or `slow` when no block took it in
    /// time.
    pub fn send(&self, tx_type: &TransactionType, data: &[u8]) -> Result<(), Refusal> {
        let end = Instant::now() + BLOCK_WAIT;
        self.carry(tx_type, data, &|| false, &|| Instant::now() >= end)
    }

    /// The same for a share, which waits as long as it takes: a phone that is
    /// alone in a garden of several makes no block until another one comes.
    /// `done` says whether the garden has what this would bring: a phone that
    /// was stopped while it waited finds its transaction still in the node's
    /// pool, and does not send the same again behind it.
    ///
    /// # Errors
    ///
    /// `refused` with the node's reason, or `slow` once `ended` says that the
    /// garden is being closed.
    pub fn send_patiently(
        &self,
        tx_type: &TransactionType,
        data: &[u8],
        done: &dyn Fn() -> bool,
        ended: &dyn Fn() -> bool,
    ) -> Result<(), Refusal> {
        self.carry(tx_type, data, done, ended)
    }

    fn carry(
        &self,
        tx_type: &TransactionType,
        data: &[u8],
        done: &dyn Fn() -> bool,
        over: &dyn Fn() -> bool,
    ) -> Result<(), Refusal> {
        let late = || refuse("slow", "no block took it yet");
        // A share may hold the turn for hours, and a page does not wait that
        // long.
        let _turn = loop {
            match self.turn.try_lock() {
                Ok(turn) => break turn,
                Err(TryLockError::Poisoned(turn)) => break turn.into_inner(),
                Err(TryLockError::WouldBlock) if over() => return Err(late()),
                Err(TryLockError::WouldBlock) => std::thread::sleep(POLL / 3),
            }
        };
        while !done() {
            let nonce = self.nonce().map_err(|e| refuse("node", e))?;
            // A transfer goes to somebody, and one that only carries a word of
            // this wallet's own goes to itself.
            let to = match tx_type {
                TransactionType::Transfer => self.me(),
                _ => Address::zero(),
            };
            let mut tx = Transaction::new_with_chain_id(
                self.me(),
                to,
                0,
                0,
                nonce,
                data.to_vec(),
                self.chain_id,
                tx_type.clone(),
            );
            tx.sign(&self.key);
            match self.offer(&tx) {
                // Not in a block and never in one: its place went to another
                // of this account's transactions, and it is made anew.
                Offer::Taken(hash) => {
                    if self.included(&tx, &hash, over)? {
                        return Ok(());
                    }
                }
                // The node's own custody duty signs with the same account: its
                // transaction holds this nonce until the next block.
                Offer::Later if over() => return Err(late()),
                Offer::Later => rest(POLL, over),
                Offer::Refused(_) if done() => return Ok(()),
                Offer::Refused(why) => return Err(refuse("refused", why)),
            }
        }
        Ok(())
    }

    /// Hand `tx` to the node.
    fn offer(&self, tx: &Transaction) -> Offer {
        match self.rpc.call_sync("bud_sendRawTransaction", json!([tx])) {
            Ok(hash) => Offer::Taken(hash.as_str().unwrap_or_default().to_string()),
            Err(why) => Offer::of(why),
        }
    }

    /// Whether a block carries the transaction with this hash.
    fn carried(&self, hash: &str) -> bool {
        self.rpc
            .call_sync("bud_getTransactionReceipt", json!([hash]))
            .is_ok_and(|receipt| !receipt.is_null())
    }

    /// Wait for `tx`, known as `hash`: true once a block carries it, false
    /// when none can any more because its nonce was used by another.
    fn included(
        &self,
        tx: &Transaction,
        hash: &str,
        over: &dyn Fn() -> bool,
    ) -> Result<bool, Refusal> {
        for looked in 1u32.. {
            if self.carried(hash) {
                return Ok(true);
            }
            if self.nonce().is_ok_and(|now| now > tx.nonce) {
                return Ok(self.carried(hash));
            }
            if over() {
                break;
            }
            // Another member's block can have made it impossible, and the
            // node has let go of it then: offered again, it says why.
            if looked % ASK_AGAIN == 0 {
                if let Offer::Refused(why) = self.offer(tx) {
                    return if self.carried(hash) {
                        Ok(true)
                    } else {
                        Err(refuse("refused", why))
                    };
                }
            }
            // Whoever is alone may wait for a day, and looks seldom then.
            rest(if looked < 100 { POLL } else { POLL * 10 }, over);
        }
        Err(refuse("slow", "no block took it yet"))
    }

    fn limits_and_space(&self, len: u64) -> Result<(BudLimits, u32), Refusal> {
        let plan = self
            .storage(
                "bud_storagePlan",
                json!({ "object_len": len.max(1), "lifetime_epochs": LIFETIME_EPOCHS }),
            )
            .map_err(|e| refuse("node", e))?;
        let limits = plan
            .get("limits")
            .cloned()
            .and_then(|l| serde_json::from_value(l).ok())
            .ok_or_else(|| refuse("node", "limits"))?;
        let space = plan
            .get("symbols_per_segment")
            .and_then(Value::as_u64)
            .and_then(|s| u32::try_from(s).ok())
            .ok_or_else(|| refuse("node", "symbols_per_segment"))?;
        Ok((limits, space))
    }

    fn code<'a>(
        &self,
        source: &'a dyn Reopen,
        salt: [u8; 32],
        limits: &BudLimits,
        space: u32,
    ) -> Result<StreamUpload<'a>, Refusal> {
        StreamUpload::sealed(
            source,
            &self.content_key,
            salt,
            &Profile::P0,
            limits,
            space,
            &self.dir.join("spool"),
        )
        .map_err(|e| refuse("coding", format!("{e:?}")))
    }

    /// Seal the file at `source` into an object. The content moves into this
    /// phone's own copy, and what it owes is on disk before the chain hears of
    /// the object, so a stop at any point loses nothing and makes nothing
    /// twice. Returns the object's commitment.
    ///
    /// # Errors
    ///
    /// `too_large`, `coding` or `storage`.
    pub fn seal(&self, source: &Path) -> Result<String, Refusal> {
        let len = std::fs::metadata(source)
            .map_err(|e| refuse("storage", e))?
            .len();
        if len > MAX_OBJECT_BYTES {
            return Err(refuse("too_large", MAX_OBJECT_BYTES));
        }
        let name = crate::nodes::fresh_key().map_err(|e| refuse("storage", e))?;
        let film = self.dir.join("spool").join(name);
        let sealed = crate::film::film_file(source, &film, self.hand())
            .map_err(|e| refuse("coding", e))
            .and_then(|()| self.seal_film(source, &film));
        let _ = std::fs::remove_file(film);
        sealed
    }

    /// The same, once `source` is the video at `film`.
    fn seal_film(&self, source: &Path, film: &Path) -> Result<String, Refusal> {
        let file = FileSource::open(film).map_err(|e| refuse("storage", e))?;
        let len = file.content_len();
        let (limits, space) = self.limits_and_space(len)?;
        if len > limits.max_object_bytes {
            return Err(refuse("too_large", limits.max_object_bytes));
        }
        let salt = fresh_sealed_salt();
        let stream = self.code(&file, salt, &limits, space)?;
        let (record, _) = stream
            .record()
            .map_err(|e| refuse("coding", format!("{e:?}")))?;
        let object = hex::encode(record.commitment);
        std::fs::copy(source, self.content_path(&object)).map_err(|e| refuse("storage", e))?;
        std::fs::rename(film, self.dir.join("film").join(&object))
            .map_err(|e| refuse("storage", e))?;
        self.save_owed(
            &object,
            &Owed {
                salt: hex::encode(salt),
                symbols_per_segment: space,
                record: Some(record),
                taken: BTreeMap::new(),
            },
        )
        .map_err(|e| refuse("storage", e))?;
        Ok(object)
    }

    /// Register a sealed `object` and hand every holder that is here its
    /// share.
    ///
    /// # Errors
    ///
    /// The node's refusal, after which nothing of the object is left here, or
    /// `slow` once `over`.
    pub fn plant(&self, object: &str, over: &dyn Fn() -> bool) -> Result<(), Refusal> {
        let lives = || self.lives(object);
        if !lives() {
            let owed: Owed = std::fs::read(self.owed_path(object))
                .ok()
                .and_then(|raw| serde_json::from_slice(&raw).ok())
                .ok_or_else(|| refuse("storage", "a sealed object"))?;
            let record = owed.record.ok_or_else(|| refuse("storage", "record"))?;
            let registered = self.send_patiently(
                &TransactionType::Bud(Box::new(BudTx::RegisterObject {
                    record,
                    lifetime_epochs: LIFETIME_EPOCHS,
                    gateway: None,
                })),
                &[],
                &lives,
                over,
            );
            if let Err((code, why)) = registered {
                if code == "refused" {
                    self.forget(object);
                }
                return Err((code, why));
            }
        }
        let _ = self.deliver(object);
        Ok(())
    }

    /// Whether the garden has `object` now.
    #[must_use]
    pub fn lives(&self, object: &str) -> bool {
        self.storage("bud_storageGetObject", json!({ "object": object }))
            .is_ok_and(|answer| answer.get("status").and_then(Value::as_str) == Some("live"))
    }

    fn save_owed(&self, object: &str, owed: &Owed) -> std::io::Result<()> {
        let path = self.owed_path(object);
        let tmp = path.with_extension("tmp");
        std::fs::write(
            &tmp,
            serde_json::to_vec(owed).map_err(std::io::Error::other)?,
        )?;
        std::fs::rename(tmp, path)
    }

    /// The objects this phone still owes to a holder.
    #[must_use]
    pub fn owed(&self) -> Vec<String> {
        std::fs::read_dir(self.dir.join("owed"))
            .map(|entries| {
                entries
                    .flatten()
                    .filter_map(|e| e.file_name().into_string().ok())
                    .filter(|name| name.len() == 64)
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Hand the holders of `object` that have not taken their shares yet what
    /// is theirs. True once every holder has its share.
    ///
    /// # Errors
    ///
    /// When the content or the object is gone, or the node refuses.
    pub fn deliver(&self, object: &str) -> Result<bool, Refusal> {
        let path = self.owed_path(object);
        let mut owed: Owed = std::fs::read(&path)
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .ok_or_else(|| refuse("storage", "nothing owed"))?;
        let salt = parse32(&owed.salt).ok_or_else(|| refuse("storage", "salt"))?;
        let key = parse32(object).ok_or_else(|| refuse("bad_request", "object"))?;
        let file = FileSource::open(&self.film_path(object)).map_err(|e| refuse("storage", e))?;
        let (limits, _) = self.limits_and_space(file.content_len())?;
        let stream = self.code(&file, salt, &limits, owed.symbols_per_segment)?;
        let (_, roots) = stream
            .record()
            .map_err(|e| refuse("coding", format!("{e:?}")))?;
        let mut whole = true;
        let coded = stream.for_each_segment(|segment, symbols, root| {
            let index = usize::try_from(segment).map_err(|_| PipelineError::TooLarge)?;
            let path = (roots.get(index) == Some(root))
                .then(|| prove_segment_root(&roots, index))
                .flatten()
                .ok_or(PipelineError::CommitmentMismatch)?;
            let shares = self
                .storage(
                    "bud_storageGetPlacement",
                    json!({ "object": object, "segment": segment }),
                )
                .map(|answer| client::shares_from_answer(segment, &answer))
                .unwrap_or_default();
            if shares.is_empty() {
                whole = false;
            }
            for share in &shares {
                let holder = hex::encode(share.holder);
                if owed
                    .taken
                    .get(&segment)
                    .is_some_and(|t| t.contains(&holder))
                {
                    continue;
                }
                // Over a relay a share takes a while. What the holder has of
                // it already is not sent again.
                let took = client::cut_share(&key, symbols, &path, share)
                    .ok()
                    .is_some_and(|batches| {
                        batches.iter().enumerate().all(|(n, items)| {
                            let batch: Batch =
                                (object.into(), segment, holder.clone(), share.first_esi, n);
                            let given =
                                || self.given.lock().unwrap_or_else(PoisonError::into_inner);
                            if given().contains(&batch) {
                                return true;
                            }
                            let took = self.hand_over(object, &holder, segment, items);
                            if took {
                                given().insert(batch);
                            }
                            took
                        })
                    });
                if took {
                    owed.taken.entry(segment).or_default().insert(holder);
                } else {
                    whole = false;
                }
            }
            Ok(())
        });
        if let Err(e) = coded {
            return Err(refuse("coding", format!("{e:?}")));
        }
        if whole {
            self.settled(object);
            let _ = std::fs::remove_file(&path);
            let _ = std::fs::remove_file(self.dir.join("film").join(object));
        } else {
            self.save_owed(object, &owed)
                .map_err(|e| refuse("storage", e))?;
        }
        Ok(whole)
    }

    /// Nothing of `object` is owed to anybody any more.
    fn settled(&self, object: &str) {
        let given = self.given.lock();
        let mut given = given.unwrap_or_else(PoisonError::into_inner);
        given.retain(|batch| batch.0 != object);
    }

    fn hand_over<T: Serialize>(&self, object: &str, holder: &str, segment: u64, items: &T) -> bool {
        self.storage(
            "bud_storagePutSymbols",
            json!({ "holder": holder, "object": object, "segment": segment, "items": items }),
        )
        .is_ok_and(|answer| {
            answer
                .get("relay_error")
                .is_none_or(serde_json::Value::is_null)
        })
    }

    /// The opened content of `object`: this phone's copy, or read from the
    /// holders that are here and kept from now on.
    ///
    /// # Errors
    ///
    /// Why it cannot be read now.
    pub fn read(&self, object: &str) -> Result<PathBuf, Unread> {
        let path = self.content_path(object);
        if path.exists() {
            return Ok(path);
        }
        // The page and the phone itself may ask for it at once. It comes from
        // the other phones once.
        let _reading = self.alone(object);
        if path.exists() {
            return Ok(path);
        }
        let key = parse32(object).ok_or(Unread::Gone)?;
        let answer = self
            .storage("bud_storageGetObject", json!({ "object": object }))
            .map_err(|_| Unread::Away)?;
        if answer.is_null() || answer.get("status").and_then(Value::as_str) != Some("live") {
            return Err(Unread::Gone);
        }
        let record = client::record_from_answer(&answer).map_err(|_| Unread::Gone)?;
        if record.object_len > MAX_OBJECT_BYTES.saturating_mul(2) {
            return Err(Unread::Closed);
        }
        let seg = Segmentation::new(record.object_len, &record.profile).ok_or(Unread::Closed)?;
        let part = path.with_extension("part");
        let opened = (|| -> Result<(), Unread> {
            let file = std::fs::File::create(&part).map_err(|_| Unread::Away)?;
            let mut out = std::io::BufWriter::new(file);
            let mut fetched = true;
            let opened =
                client::open_view_stream(&record, Some(&self.content_key), &mut out, |segment| {
                    let need = seg.source_symbols(segment).unwrap_or(0) + SLACK;
                    let have = Cell::new(0);
                    client::fetch_segment_via(
                        &|method, request| self.fetch(method, request, need, &have),
                        &key,
                        &seg,
                        segment,
                    )
                    .inspect(|f| {
                        fetched &= f.symbols.len() as u64
                            >= seg.source_symbols(segment).unwrap_or(u64::MAX);
                    })
                    .map_err(|e| PipelineError::Fountain(FountainError::Io(e)))
                });
            match opened {
                Ok(_) => out.flush().map_err(|_| Unread::Away),
                // Too few symbols came: the holders are away. With enough of
                // them, it is the content that does not open.
                Err(_) if !fetched => Err(Unread::Away),
                Err(_) => Err(Unread::Closed),
            }
        })();
        // What was read is the video; the content is what it shows.
        let played = path.with_extension("played");
        let opened = opened.and_then(|()| {
            crate::film::play_file(&part, &played).map_err(|why| {
                if why == crate::film::LATER {
                    Unread::Later
                } else {
                    Unread::Closed
                }
            })
        });
        let _ = std::fs::remove_file(&part);
        if let Err(e) = opened {
            let _ = std::fs::remove_file(&played);
            return Err(e);
        }
        std::fs::rename(&played, &path).map_err(|_| Unread::Away)?;
        Ok(path)
    }

    /// Wait until nobody else reads `object`.
    pub(crate) fn alone<'a>(&'a self, object: &'a str) -> Reading<'a> {
        let reading = self.reading.lock();
        let mut reading = reading.unwrap_or_else(PoisonError::into_inner);
        while !reading.insert(object.to_string()) {
            let woken = self.read.wait(reading);
            reading = woken.unwrap_or_else(PoisonError::into_inner);
        }
        Reading { soil: self, object }
    }

    /// Ask the storage on behalf of a reader that needs `need` symbols and has
    /// `have`: of this phone's own share first, and of the others' no more
    /// than are missing. By itself the client asks whoever holds the first
    /// ones, and for whole batches.
    fn fetch(
        &self,
        method: &str,
        mut request: Value,
        need: u64,
        have: &Cell<u64>,
    ) -> Result<Value, String> {
        if let Some(count) = request.get("count").and_then(Value::as_u64) {
            let missing = need.saturating_sub(have.get()).max(1);
            request["count"] = json!(count.min(missing));
        }
        let mut answer = self.storage(method, request)?;
        if let Some(symbols) = answer.get("symbols").and_then(Value::as_array) {
            have.set(have.get() + symbols.len() as u64);
        }
        if let Some(shares) = answer.get_mut("shares").and_then(Value::as_array_mut) {
            own_first(shares, &self.key.public_key_bytes());
        }
        Ok(answer)
    }

    /// Who holds `object` and has said so, and how many hold it in all.
    #[must_use]
    pub fn holders(&self, object: &str) -> (u64, u64) {
        let Ok(answer) = self.storage("bud_storageGetPlacement", json!({ "object": object }))
        else {
            return (0, 0);
        };
        let all = answer
            .get("holders")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let here = all
            .iter()
            .filter(|h| {
                h.get("health")
                    .and_then(Value::as_str)
                    .is_some_and(|s| s.eq_ignore_ascii_case("healthy"))
            })
            .count();
        (here as u64, all.len() as u64)
    }

    /// Drop this phone's copy of `object` and what it owes of it. True when
    /// there was one.
    pub fn forget(&self, object: &str) -> bool {
        self.settled(object);
        self.keep.forget(object);
        let _ = std::fs::remove_file(self.owed_path(object));
        let _ = std::fs::remove_file(self.dir.join("film").join(object));
        std::fs::remove_file(self.content_path(object)).is_ok()
    }

    /// The objects this phone has a copy of.
    #[must_use]
    pub fn copies(&self) -> Vec<String> {
        std::fs::read_dir(self.dir.join("content"))
            .map(|entries| {
                entries
                    .flatten()
                    .filter_map(|e| e.file_name().into_string().ok())
                    .filter(|name| name.len() == 64)
                    .collect()
            })
            .unwrap_or_default()
    }
}

/// A number the node writes as a JSON number, a decimal or `0x` text.
#[must_use]
pub fn number(value: &Value) -> Option<u64> {
    value.as_u64().or_else(|| {
        let text = value.as_str()?;
        match text.strip_prefix("0x") {
            Some(digits) => u64::from_str_radix(digits, 16).ok(),
            None => text.parse().ok(),
        }
    })
}

/// 32 bytes written as hex, with or without `0x`.
#[must_use]
pub fn parse32(text: &str) -> Option<[u8; 32]> {
    hex::decode(text.strip_prefix("0x").unwrap_or(text))
        .ok()?
        .try_into()
        .ok()
}

/// Sleep for `long`, or until it is `over`.
fn rest(long: Duration, over: &dyn Fn() -> bool) {
    let end = Instant::now() + long;
    while Instant::now() < end && !over() {
        std::thread::sleep(Duration::from_millis(100).min(long));
    }
}

/// What the node said to a transaction.
#[derive(Debug, PartialEq, Eq)]
enum Offer {
    /// It waits for a block, by this hash.
    Taken(String),
    /// Not now: its nonce is not free, or it waits already.
    Later,
    /// Never, and why.
    Refused(String),
}

impl Offer {
    fn of(why: String) -> Self {
        // The words of a refusal can be any, so the chain's own are read off
        // by what stands before them.
        if let Some((_, rule)) = why.split_once("no block can carry it: ") {
            return Self::Refused(rule.to_string());
        }
        let said = why.to_ascii_lowercase();
        if ["rbffeetoolow", "nonce", "duplicate"]
            .iter()
            .any(|word| said.contains(word))
        {
            Self::Later
        } else {
            Self::Refused(why)
        }
    }
}

/// The client asks the holders of the class "Full" before the others.
fn own_first(shares: &mut [Value], me: &[u8; 32]) {
    let me = hex::encode(me);
    for share in shares {
        let holder = share.get("validator").and_then(Value::as_str);
        let own = holder.is_some_and(|h| h.trim_start_matches("0x") == me);
        share["class"] = json!(if own { "Full" } else { "Other" });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_reader_begins_with_what_is_on_this_phone() {
        let share = |validator: String, first_esi: u32| json!({ "class": "Full", "validator": validator, "first_esi": first_esi, "symbols": 64 });
        for prefix in ["", "0x"] {
            let name = |n: u8| format!("{prefix}{}", hex::encode([n; 32]));
            let mut answer =
                json!({ "shares": [share(name(1), 0), share(name(2), 64), share(name(3), 128)] });
            if let Some(shares) = answer["shares"].as_array_mut() {
                own_first(shares, &[3; 32]);
            }
            let asked = client::shares_from_answer(0, &answer);
            let first: Vec<u32> = asked.iter().map(|share| share.first_esi).collect();
            assert_eq!(first, [128, 0, 64]);
        }
    }

    #[test]
    fn garden_reads_the_numbers_the_node_writes() {
        assert_eq!(number(&json!("0x0")), Some(0));
        assert_eq!(number(&json!("0x1f")), Some(31));
        assert_eq!(number(&json!("12")), Some(12));
        assert_eq!(number(&json!(7)), Some(7));
        assert_eq!(number(&json!(null)), None);
    }

    #[test]
    fn garden_waits_for_a_nonce_and_not_for_a_refusal() {
        for later in [
            "Invalid params: Mempool error: RbfFeeTooLow",
            "Invalid params: Invalid transaction: nonce 3 is used",
            "Mempool error: DuplicateTransaction",
        ] {
            assert_eq!(Offer::of(later.into()), Offer::Later, "{later}");
        }
        assert_eq!(
            Offer::of("Invalid transaction: no block can carry it: vault_tx_failed: a duplicate nonce of a rule".into()),
            Offer::Refused("vault_tx_failed: a duplicate nonce of a rule".into())
        );
        let other = "Invalid params: bud_refused: NotEnoughHolders".to_string();
        assert_eq!(Offer::of(other.clone()), Offer::Refused(other));
    }

    #[test]
    fn garden_content_key_is_the_gardens_own() {
        let a = hash_fields_bytes(&[TAG_CONTENT_KEY, &[1; 32]]);
        let b = hash_fields_bytes(&[TAG_CONTENT_KEY, &[2; 32]]);
        assert_ne!(a, b);
        assert_ne!(a, [1; 32]);
    }
}
