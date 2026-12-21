//! The calls the page makes, answered from the nodes this phone runs. Every
//! answer is read from a node or from the device file; nothing here keeps
//! chain state of its own, and every chain rule is the node's.

use std::path::PathBuf;

use budlum_core::core::address::Address;
use budlum_core::core::transaction::{Transaction, TransactionType};
use budlum_core::crypto::primitives::KeyPair;
use budlum_core::garden::invite::GardenInvite;
use budlum_core::garden::GardenGenesis;
use budlum_core::socialfi::VaultTx;
use budlum_core::validators::ValidatorTx;
use serde_json::{json, Value};

use crate::device::{Device, GardenEntry};
use crate::nodes::Running;

/// The largest file the page may hand over in one share.
pub const MAX_SHARE_BYTES: usize = 16 * 1024 * 1024;
/// How long a new invite lasts.
pub const INVITE_SECS: u64 = 7 * 24 * 60 * 60;
/// How many joins a new invite admits.
pub const INVITE_USES: u32 = 8;
/// Seconds a new folder waits for its token to be in a block.
pub const FOLDER_WAIT_TRIES: u32 = 20;

/// A refused call: a code the page translates, and a detail.
pub type Refusal = (String, String);

fn refuse(code: &str, detail: impl std::fmt::Display) -> Refusal {
    (code.to_string(), detail.to_string())
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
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

/// A share invite as the page passes it on: the signed invite and the
/// genesis it names, so the joiner can start the garden's node.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct Bundle {
    /// The invite record.
    pub invite: String,
    /// The garden's genesis.
    pub genesis: GardenGenesis,
}

/// What the calls read and change.
pub struct Ctx<'a> {
    /// The app's private directory.
    pub data_dir: &'a PathBuf,
    /// The device file.
    pub device: &'a mut Device,
    /// The phone's key.
    pub key: &'a KeyPair,
    /// The node of the garden open on the page, if it runs.
    pub garden: Option<&'a Running>,
    /// The testnet node, if it runs.
    pub testnet: Option<&'a Running>,
    /// The testnet step code, as the duty last saw it.
    pub testnet_step: &'a str,
    /// When the faucet said to ask again.
    pub testnet_retry_at: Option<u64>,
    /// The app version.
    pub version: &'a str,
    /// The testnet chain id, from the APK's network definition.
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
}

impl Ctx<'_> {
    fn address(&self) -> Address {
        Address::from(self.key.public_key_bytes())
    }

    fn garden(&self) -> Result<&Running, Refusal> {
        self.garden
            .ok_or_else(|| refuse("no_garden", "no garden is open"))
    }

    fn current(&self) -> Result<(u64, &GardenEntry), Refusal> {
        let id = self
            .device
            .current
            .as_deref()
            .ok_or_else(|| refuse("no_garden", "no garden is open"))?;
        let entry = self
            .device
            .gardens
            .get(id)
            .ok_or_else(|| refuse("no_garden", id))?;
        let chain_id = u64::from_str_radix(id.trim_start_matches("0x"), 16)
            .map_err(|e| refuse("no_garden", e))?;
        Ok((chain_id, entry))
    }

    async fn nonce(&self, node: &Running) -> Result<u64, Refusal> {
        let answer = node
            .rpc
            .call("bud_getNonce", json!([self.address().to_hex()]))
            .await
            .map_err(|e| refuse("node", e))?;
        answer
            .as_str()
            .and_then(|s| s.parse().ok())
            .or_else(|| answer.as_u64())
            .ok_or_else(|| refuse("node", "nonce"))
    }

    async fn send(
        &self,
        node: &Running,
        chain_id: u64,
        tx_type: TransactionType,
        amount: u64,
    ) -> Result<Value, Refusal> {
        let nonce = self.nonce(node).await?;
        let fee = budlum_core::garden::profile_for(chain_id).map_or(0, |p| p.base_fee);
        let mut tx = Transaction::new_with_chain_id(
            self.address(),
            Address::zero(),
            amount,
            fee,
            nonce,
            Vec::new(),
            chain_id,
            tx_type,
        );
        tx.sign(self.key);
        node.rpc
            .call("bud_sendRawTransaction", json!([tx]))
            .await
            .map_err(|e| refuse("refused", e))
    }

    async fn send_prepared(&self, node: &Running, prepared: Value) -> Result<Value, Refusal> {
        let mut tx: Transaction =
            serde_json::from_value(prepared).map_err(|e| refuse("node", e))?;
        if budlum_core::garden::is_garden_chain_id(tx.chain_id) {
            let fee = budlum_core::garden::profile_for(tx.chain_id).map_or(0, |p| p.base_fee);
            tx.fee = fee;
            tx.max_fee = fee;
        }
        tx.sign(self.key);
        node.rpc
            .call("bud_sendRawTransaction", json!([tx]))
            .await
            .map_err(|e| refuse("refused", e))
    }

    /// Store `content_hex` as a B.U.D. object and mint the post NFT over it.
    async fn share(
        &self,
        node: &Running,
        content_hex: &str,
        media: &str,
    ) -> Result<(String, Value), Refusal> {
        if content_hex.len() / 2 > MAX_SHARE_BYTES {
            return Err(refuse("too_large", MAX_SHARE_BYTES));
        }
        let open = node
            .rpc
            .call(
                "bud_storageUploadOpen",
                json!([{ "owner": self.address().to_hex(), "media_type": media }]),
            )
            .await
            .map_err(|e| refuse("node", e))?;
        let session = open
            .get("session_id")
            .cloned()
            .ok_or_else(|| refuse("node", "upload session"))?;
        for chunk in content_hex.as_bytes().chunks(1 << 20) {
            let chunk = std::str::from_utf8(chunk).map_err(|e| refuse("bad_request", e))?;
            node.rpc
                .call(
                    "bud_storageUploadAppend",
                    json!([{ "session_id": session, "chunk_hex": chunk }]),
                )
                .await
                .map_err(|e| refuse("node", e))?;
        }
        let finished = node
            .rpc
            .call(
                "bud_storageUploadFinish",
                json!([{ "session_id": session }]),
            )
            .await
            .map_err(|e| refuse("node", e))?;
        if let Some(register) = finished.get("transaction").cloned() {
            self.send_prepared(node, register).await?;
        }
        let object = finished
            .get("object")
            .and_then(Value::as_str)
            .ok_or_else(|| refuse("node", "object"))?
            .to_string();
        let mint = node
            .rpc
            .call(
                "bud_socialPreparePost",
                json!([self.address().to_hex(), object, Value::Null, Value::Null]),
            )
            .await
            .map_err(|e| refuse("node", e))?;
        let sent = self.send_prepared(node, mint).await?;
        Ok((object, sent))
    }

    /// A new folder: a small object naming it, its NFT, then the folder
    /// registration once the NFT is in a block.
    async fn new_folder(&self, name: &str) -> Result<u64, Refusal> {
        let (chain_id, _) = self.current()?;
        let node = self.garden()?;
        let (object, _) = self
            .share(node, &hex(name.as_bytes()), "text/plain")
            .await?;
        let me = self.address().to_hex();
        for _ in 0..FOLDER_WAIT_TRIES {
            let posts = node
                .rpc
                .call("bud_socialGetProfile", json!([me, 0, 100]))
                .await
                .unwrap_or(Value::Null);
            let found = posts
                .get("items")
                .or(Some(&posts))
                .and_then(Value::as_array)
                .and_then(|items| {
                    items
                        .iter()
                        .find(|p| p.to_string().contains(&object))
                        .and_then(|p| p.get("id"))
                        .and_then(Value::as_u64)
                });
            if let Some(folder) = found {
                self.send(
                    node,
                    chain_id,
                    TransactionType::Vault(VaultTx::RegisterFolder { folder }),
                    0,
                )
                .await?;
                return Ok(folder);
            }
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        }
        Err(refuse("not_yet", "the folder token is not in a block yet"))
    }

    /// The NFT id of this phone's post over `object`, once it is in a block.
    async fn nft_of(&self, node: &Running, object: &str) -> Option<u64> {
        let me = self.address().to_hex();
        for _ in 0..FOLDER_WAIT_TRIES {
            let posts = node
                .rpc
                .call("bud_socialGetProfile", json!([me, 0, 100]))
                .await
                .unwrap_or(Value::Null);
            let found = posts
                .get("items")
                .or(Some(&posts))
                .and_then(Value::as_array)
                .and_then(|items| {
                    items
                        .iter()
                        .find(|p| p.to_string().contains(object))
                        .and_then(|p| p.get("id"))
                        .and_then(Value::as_u64)
                });
            if found.is_some() {
                return found;
            }
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        }
        None
    }

    async fn name_of(&self, node: &Running, address: &str) -> Option<String> {
        node.rpc
            .call("bud_bnsReverse", json!([address]))
            .await
            .ok()
            .and_then(|v| v.as_str().map(str::to_string))
    }
}

/// Answer one call.
///
/// # Errors
///
/// A refusal the page shows: its code is a key the page translates.
#[allow(clippy::too_many_lines)]
pub async fn call(
    ctx: &mut Ctx<'_>,
    method: &str,
    params: &Value,
) -> Result<(Value, Effect), Refusal> {
    let text = |name: &str| params.get(name).and_then(Value::as_str).map(str::to_string);
    let none = Effect::None;
    match method {
        "status" => {
            let address = ctx.address().to_hex();
            let name = match ctx.garden {
                Some(node) => ctx.name_of(node, &address).await,
                None => None,
            };
            Ok((
                json!({
                    "version": ctx.version,
                    "address": address,
                    "name": name,
                    "testnet": { "state": ctx.testnet_step, "retry_at": ctx.testnet_retry_at },
                    "gardens": ctx.device.gardens.values().map(|g| json!({"chain_id": g.chain_id, "name": g.name})).collect::<Vec<_>>(),
                    "current": ctx.device.current,
                    "garden_running": ctx.garden.is_some_and(Running::is_running),
                }),
                none,
            ))
        }
        "wallet" => {
            let balance = match ctx.testnet {
                Some(node) => node
                    .rpc
                    .call("bud_getBalance", json!([ctx.address().to_hex()]))
                    .await
                    .ok(),
                None => None,
            };
            Ok((
                json!({ "address": ctx.address().to_hex(), "balance": balance }),
                none,
            ))
        }
        "wallet.send" => {
            // Value moves on the testnet only: a garden carries none.
            let node = ctx
                .testnet
                .ok_or_else(|| refuse("testnet_not_open", "the testnet node does not run"))?;
            let to = text("to").ok_or_else(|| refuse("bad_request", "to"))?;
            let to = parse_address(&to).ok_or_else(|| refuse("bad_request", "to"))?;
            let amount = params
                .get("amount")
                .and_then(Value::as_u64)
                .filter(|a| *a > 0)
                .ok_or_else(|| refuse("bad_request", "amount"))?;
            let nonce = ctx.nonce(node).await?;
            let mut tx = Transaction::new_with_chain_id(
                ctx.address(),
                to,
                amount,
                budlum_core::core::account::MIN_TX_FEE,
                nonce,
                Vec::new(),
                ctx.testnet_chain,
                TransactionType::Transfer,
            );
            tx.sign(ctx.key);
            let sent = node
                .rpc
                .call("bud_sendRawTransaction", json!([tx]))
                .await
                .map_err(|e| refuse("refused", e))?;
            Ok((json!({ "tx": sent }), none))
        }
        "testnet.exit" => {
            // The duty releases the shares and unbonds once the phone no
            // longer serves; the gardens keep running.
            let joined = ctx.device.testnet_joined
                || ctx.testnet.is_some()
                || matches!(
                    ctx.testnet_step,
                    "registering" | "validator" | "suspended" | "exiting"
                );
            ctx.device.testnet = false;
            ctx.device.testnet_joined = joined;
            ctx.device.testnet_exit_pending = joined;
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((json!({ "serve": false }), none))
        }
        "testnet" => {
            let balance = match ctx.testnet {
                Some(node) => node
                    .rpc
                    .call("bud_getBalance", json!([ctx.address().to_hex()]))
                    .await
                    .ok(),
                None => None,
            };
            Ok((
                json!({ "state": ctx.testnet_step, "retry_at": ctx.testnet_retry_at, "serve": ctx.device.testnet, "balance": balance, "chain_id": ctx.testnet_chain }),
                none,
            ))
        }
        "testnet.set" => {
            let serve = params
                .get("serve")
                .and_then(Value::as_bool)
                .ok_or_else(|| refuse("bad_request", "serve"))?;
            if serve && ctx.device.testnet_exit_pending {
                return Err(refuse("exiting", "wait for the testnet exit to finish"));
            }
            ctx.device.testnet = serve;
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((json!({ "serve": ctx.device.testnet }), Effect::Reconcile))
        }
        "gardens" => Ok((
            json!({
                "gardens": ctx.device.gardens.values().map(|g| json!({"chain_id": g.chain_id, "name": g.name})).collect::<Vec<_>>(),
                "current": ctx.device.current,
            }),
            none,
        )),
        "garden.found" => {
            let name = text("name").ok_or_else(|| refuse("bad_request", "name"))?;
            let mut nonce = [0u8; 8];
            getrandom::fill(&mut nonce).map_err(|e| refuse("storage", e))?;
            let genesis = GardenGenesis::new(
                ctx.key.public_key_bytes(),
                name.trim(),
                u64::from_le_bytes(nonce),
                now(),
            )
            .map_err(|e| refuse("bad_name", format!("{e:?}")))?;
            add_garden(ctx, &genesis)?;
            Ok((
                json!({ "chain_id": format!("0x{:016x}", genesis.chain_id), "name": genesis.name }),
                Effect::Reconcile,
            ))
        }
        "garden.join" => {
            let raw = text("invite").ok_or_else(|| refuse("bad_request", "invite"))?;
            let bundle: Bundle = serde_json::from_str(raw.trim())
                .map_err(|_| refuse("malformed", "the invite cannot be read"))?;
            let invite = GardenInvite::from_record(&bundle.invite)
                .map_err(|r| refuse(r.code(), r.reason()))?;
            invite
                .check_genesis(&bundle.genesis)
                .map_err(|r| refuse(r.code(), r.reason()))?;
            if now() > invite.expires_unix_secs {
                return Err(refuse("expired", "the invite has expired"));
            }
            let chain_id = bundle.genesis.chain_id;
            add_garden(ctx, &bundle.genesis)?;
            let entry = format!("0x{chain_id:016x}");
            let peers = invite.peers.clone();
            std::fs::write(
                crate::nodes::garden_dir(ctx.data_dir, chain_id).join("peers.json"),
                serde_json::to_vec(&peers).map_err(|e| refuse("storage", e))?,
            )
            .map_err(|e| refuse("storage", e))?;
            std::fs::write(
                crate::nodes::garden_dir(ctx.data_dir, chain_id).join("pending-join.txt"),
                &bundle.invite,
            )
            .map_err(|e| refuse("storage", e))?;
            Ok((
                json!({ "chain_id": entry, "name": bundle.genesis.name, "joining": true }),
                Effect::Reconcile,
            ))
        }
        "garden.open" => {
            let id = text("chain_id").ok_or_else(|| refuse("bad_request", "chain_id"))?;
            if !ctx.device.gardens.contains_key(&id) {
                return Err(refuse("no_garden", id));
            }
            ctx.device.current = Some(id.clone());
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((json!({ "current": id }), Effect::Reconcile))
        }
        "garden.invite" => {
            let (chain_id, _) = ctx.current()?;
            let genesis = read_genesis(ctx, chain_id)?;
            let node = ctx.garden()?;
            let info = node
                .rpc
                .call("bud_nodeInfo", json!([]))
                .await
                .unwrap_or(Value::Null);
            let peers: Vec<String> = info
                .get("listen_addrs")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .take(budlum_core::garden::invite::MAX_PEERS)
                        .collect()
                })
                .unwrap_or_default();
            let mut nonce = [0u8; 16];
            getrandom::fill(&mut nonce).map_err(|e| refuse("storage", e))?;
            let invite = GardenInvite::sign(
                ctx.key,
                chain_id,
                genesis.digest(),
                now() + INVITE_SECS,
                INVITE_USES,
                nonce,
                peers,
            );
            let record = invite
                .to_record()
                .map_err(|r| refuse(r.code(), r.reason()))?;
            let bundle = serde_json::to_string(&Bundle {
                invite: record,
                genesis,
            })
            .map_err(|e| refuse("storage", e))?;
            Ok((
                json!({ "invite": bundle, "expires_at": invite.expires_unix_secs, "uses": INVITE_USES }),
                none,
            ))
        }
        "garden.leave" => {
            let (chain_id, _) = ctx.current()?;
            if let Some(node) = ctx.garden {
                // The sender leaves; nobody else can be named.
                let _ = ctx
                    .send(
                        node,
                        chain_id,
                        TransactionType::Validator(ValidatorTx::GardenLeave),
                        0,
                    )
                    .await;
            }
            let id = format!("0x{chain_id:016x}");
            ctx.device
                .wipe_garden(ctx.data_dir, &id)
                .map_err(|e| refuse("storage", e))?;
            Ok((json!({ "left": id }), Effect::Reconcile))
        }
        "members" => {
            let node = ctx.garden()?;
            let set = node
                .rpc
                .call("bud_gardenMembers", json!([]))
                .await
                .map_err(|e| refuse("node", e))?;
            let me = format!("0x{}", ctx.address().to_hex());
            let mut members = Vec::new();
            for address in set
                .as_array()
                .cloned()
                .unwrap_or_default()
                .iter()
                .filter_map(Value::as_str)
            {
                let name = ctx.name_of(node, address).await;
                members.push(json!({ "address": address, "name": name, "blocked": ctx.device.blocked.contains(address), "you": address == me }));
            }
            Ok((json!({ "members": members }), none))
        }
        "block" | "unblock" => {
            let address = text("address").ok_or_else(|| refuse("bad_request", "address"))?;
            if address.trim_start_matches("0x").len() != 64
                || !address
                    .trim_start_matches("0x")
                    .chars()
                    .all(|c| c.is_ascii_hexdigit())
            {
                return Err(refuse("bad_request", "address"));
            }
            if method == "block" {
                ctx.device.blocked.insert(address.clone());
            } else {
                ctx.device.blocked.remove(&address);
            }
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            // The node's own `[party] deny` list: only this phone refuses
            // the member's sessions. The garden node starts again with it.
            Ok((
                json!({ "address": address, "blocked": method == "block" }),
                Effect::Restart,
            ))
        }
        "feed" => {
            let node = ctx.garden()?;
            let feed = node
                .rpc
                .call("bud_socialGetFeed", json!([50]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((
                json!({ "posts": without_blocked(feed, &ctx.device.blocked) }),
                none,
            ))
        }
        "profile" => {
            let node = ctx.garden()?;
            let address = text("address").unwrap_or_else(|| ctx.address().to_hex());
            let posts = node
                .rpc
                .call("bud_socialGetProfile", json!([address, 0, 100]))
                .await
                .map_err(|e| refuse("node", e))?;
            let name = ctx.name_of(node, &address).await;
            Ok((
                json!({ "address": address, "name": name, "posts": posts }),
                none,
            ))
        }
        "post" => {
            let node = ctx.garden()?;
            let body = text("text").unwrap_or_default();
            let file = text("file_hex").unwrap_or_default();
            if !(file.len() % 2 == 0 && file.chars().all(|c| c.is_ascii_hexdigit())) {
                return Err(refuse("bad_request", "file_hex"));
            }
            if body.is_empty() && file.is_empty() {
                return Err(refuse("bad_request", "nothing to share"));
            }
            let content = if file.is_empty() {
                hex(body.as_bytes())
            } else {
                file
            };
            let media = text("media_type").unwrap_or_else(|| "text/plain".into());
            // A media type is exactly two nonempty MIME tokens such as
            // image/jpeg; parameters and malformed slash pairs never reach the node.
            if !valid_media_type(&media) {
                return Err(refuse("bad_request", "media_type"));
            }
            let tags: Vec<String> = params
                .get("tags")
                .and_then(Value::as_array)
                .map(|t| {
                    t.iter()
                        .filter_map(Value::as_str)
                        .map(|t| t.trim().to_string())
                        .filter(|t| !t.is_empty())
                        .collect()
                })
                .unwrap_or_default();
            if tags.len() > budlum_core::socialfi::MAX_TAGS_PER_NFT {
                return Err(refuse(
                    "too_many_tags",
                    budlum_core::socialfi::MAX_TAGS_PER_NFT,
                ));
            }
            let (object, sent) = ctx.share(node, &content, &media).await?;
            // Tags are open metadata of the post's NFT record, sent once the
            // record is in a block.
            let mut tagged = Vec::new();
            if !tags.is_empty() {
                let (chain_id, _) = ctx.current()?;
                if let Some(nft_id) = ctx.nft_of(node, &object).await {
                    for tag in tags {
                        ctx.send(
                            node,
                            chain_id,
                            TransactionType::NftTag {
                                nft_id,
                                tag: tag.clone(),
                            },
                            0,
                        )
                        .await?;
                        tagged.push(tag);
                    }
                }
            }
            Ok((
                json!({ "object": object, "tx": sent, "tags": tagged }),
                none,
            ))
        }
        "chats" => {
            let node = ctx.garden()?;
            let list = node
                .operator
                .call("bud_partyList", json!([]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((json!({ "chats": list }), none))
        }
        "chat.open" => {
            let node = ctx.garden()?;
            let with: Vec<String> = params
                .get("with")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default();
            if with.iter().any(|a| ctx.device.blocked.contains(a)) {
                return Err(refuse("blocked", "a party is blocked on this phone"));
            }
            // A message session, or a call: the node's own two kinds.
            let kind = if text("kind").as_deref() == Some("call") {
                "call"
            } else {
                "message"
            };
            let session = node
                .operator
                .call("bud_partyOpen", json!([with, kind]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((session, none))
        }
        "chat.send" => {
            let node = ctx.garden()?;
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let body = text("text").ok_or_else(|| refuse("bad_request", "text"))?;
            let sent = node
                .operator
                .call(
                    "bud_partySend",
                    json!([session, hex(body.as_bytes()), false]),
                )
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((sent, none))
        }
        "chat.next" => {
            let node = ctx.garden()?;
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let next = node
                .operator
                .call("bud_partyNext", json!([session]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((next, none))
        }
        "chat.delete" => {
            // Only this phone's copy goes; the other parties keep theirs.
            let node = ctx.garden()?;
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let deleted = node
                .operator
                .call("bud_partyDelete", json!([session]))
                .await
                .map_err(|e| refuse("node", e))?;
            ctx.device.chats.remove(&session);
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((deleted, none))
        }
        "chat.prefs" => {
            // Muted and unread are this phone's own choices.
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let entry = ctx.device.chats.entry(session.clone()).or_default();
            if let Some(until) = params.get("muted_until").and_then(Value::as_u64) {
                entry.muted_until = until;
            }
            if let Some(unread) = params.get("unread").and_then(Value::as_bool) {
                entry.unread = unread;
            }
            let answer = json!({ "session": session, "muted_until": entry.muted_until, "unread": entry.unread });
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((answer, none))
        }
        "chat.voice" => {
            // A voice message is one more message of the session: its bytes
            // go to the parties and nowhere else.
            let node = ctx.garden()?;
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let audio = text("audio_hex")
                .filter(|h| h.len() % 2 == 0 && h.chars().all(|c| c.is_ascii_hexdigit()))
                .ok_or_else(|| refuse("bad_request", "audio_hex"))?;
            let framed = format!("{}{audio}", hex(b"voice:"));
            let sent = node
                .operator
                .call("bud_partySend", json!([session, framed, false]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((sent, none))
        }
        "call.push" => {
            let node = ctx.garden()?;
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let segment = text("segment_hex")
                .filter(|h| h.len() % 2 == 0 && h.chars().all(|c| c.is_ascii_hexdigit()))
                .ok_or_else(|| refuse("bad_request", "segment_hex"))?;
            let pushed = node
                .operator
                .call("bud_partyCallPush", json!([session, segment]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((pushed, none))
        }
        "call.next" => {
            let node = ctx.garden()?;
            let session = text("session").ok_or_else(|| refuse("bad_request", "session"))?;
            let next = node
                .operator
                .call("bud_partyCallNext", json!([session, 16]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((next, none))
        }
        "object" => {
            // One B.U.D. object as the node holds it: its record, who holds
            // its shares, and whether this phone may read it.
            let node = ctx.garden()?;
            let object = text("object").ok_or_else(|| refuse("bad_request", "object"))?;
            let record = node
                .rpc
                .call("bud_storageGetObject", json!([{ "object": object }]))
                .await
                .map_err(|e| refuse("node", e))?;
            let placement = node
                .rpc
                .call("bud_storageGetPlacement", json!([{ "object": object }]))
                .await
                .unwrap_or(Value::Null);
            let may_view = node
                .rpc
                .call(
                    "bud_storageMayView",
                    json!([{ "object": object, "viewer": ctx.address().to_hex() }]),
                )
                .await
                .unwrap_or(Value::Null);
            Ok((
                json!({ "object": object, "record": record, "placement": placement, "may_view": may_view }),
                none,
            ))
        }
        "object.text" => {
            let node = ctx.garden()?;
            let object = text("object").ok_or_else(|| refuse("bad_request", "object"))?;
            let text = node
                .rpc
                .call("bud_storageGetText", json!([{ "object": object }]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((text, none))
        }
        "search" => {
            // On the device: the open garden's feed and names, matched here.
            let node = ctx.garden()?;
            let query = text("q").unwrap_or_default().to_lowercase();
            let feed = node
                .rpc
                .call("bud_socialGetFeed", json!([500]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((
                json!({ "q": query, "posts": search_posts(feed, &query, &ctx.device.blocked) }),
                none,
            ))
        }
        "lists" => {
            let node = ctx.garden()?;
            let folders = node
                .rpc
                .call("bud_vaultFolders", json!([ctx.address().to_hex()]))
                .await
                .map_err(|e| refuse("node", e))?;
            Ok((json!({ "folders": folders }), none))
        }
        "pinned" => {
            // Pins are this phone's own choice: the members it keeps on top,
            // and their posts read from the node.
            let node = ctx.garden()?;
            let (_, entry) = ctx.current()?;
            let members: Vec<String> = entry.pinned.iter().cloned().collect();
            let mut posts = Vec::new();
            for address in &members {
                let theirs = node
                    .rpc
                    .call("bud_socialGetProfile", json!([address, 0, 20]))
                    .await
                    .unwrap_or(Value::Null);
                if let Some(items) = theirs
                    .get("items")
                    .or(Some(&theirs))
                    .and_then(Value::as_array)
                {
                    posts.extend(items.iter().cloned());
                }
            }
            Ok((json!({ "members": members, "posts": posts }), none))
        }
        "pin" | "unpin" => {
            let address = text("address")
                .filter(|a| parse_address(a).is_some())
                .ok_or_else(|| refuse("bad_request", "address"))?;
            let (chain_id, _) = ctx.current()?;
            let id = format!("0x{chain_id:016x}");
            if let Some(e) = ctx.device.gardens.get_mut(&id) {
                if method == "pin" {
                    e.pinned.insert(address.clone());
                } else {
                    e.pinned.remove(&address);
                }
            }
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((
                json!({ "address": address, "pinned": method == "pin" }),
                none,
            ))
        }
        "list.create" => {
            let name = text("name").ok_or_else(|| refuse("bad_request", "name"))?;
            let folder = ctx.new_folder(&name).await?;
            Ok((json!({ "folder": folder }), none))
        }
        "list.add" | "list.remove" => {
            let (chain_id, _) = ctx.current()?;
            let member = params
                .get("post")
                .and_then(Value::as_u64)
                .ok_or_else(|| refuse("bad_request", "post"))?;
            let folder = params
                .get("folder")
                .and_then(Value::as_u64)
                .ok_or_else(|| refuse("bad_request", "folder"))?;
            let body = if method == "list.add" {
                VaultTx::AddMember { folder, member }
            } else {
                VaultTx::ExtractMember { folder, member }
            };
            let node = ctx.garden()?;
            let sent = ctx
                .send(node, chain_id, TransactionType::Vault(body), 0)
                .await?;
            Ok((
                json!({ "folder": folder, "post": member, "tx": sent }),
                none,
            ))
        }
        "data" => {
            let used = dir_bytes(ctx.data_dir);
            Ok((
                json!({ "quota_bytes": ctx.device.quota_bytes, "used_bytes": used }),
                none,
            ))
        }
        "data.quota" => {
            let quota = params
                .get("bytes")
                .and_then(Value::as_u64)
                .ok_or_else(|| refuse("bad_request", "bytes"))?;
            ctx.device.quota_bytes = quota.clamp(64 << 20, 64 << 30);
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((
                json!({ "quota_bytes": ctx.device.quota_bytes }),
                Effect::Reconcile,
            ))
        }
        "settings" => Ok((
            json!({ "start_on_boot": ctx.device.start_on_boot, "testnet": ctx.device.testnet, "quota_bytes": ctx.device.quota_bytes, "wifi_only": ctx.device.wifi_only }),
            none,
        )),
        "settings.set" => {
            if let Some(b) = params.get("start_on_boot").and_then(Value::as_bool) {
                ctx.device.start_on_boot = b;
            }
            if let Some(b) = params.get("wifi_only").and_then(Value::as_bool) {
                ctx.device.wifi_only = b;
            }
            ctx.device
                .save(ctx.data_dir)
                .map_err(|e| refuse("storage", e))?;
            Ok((
                json!({ "start_on_boot": ctx.device.start_on_boot, "wifi_only": ctx.device.wifi_only }),
                none,
            ))
        }
        "node" => {
            let garden = match ctx.garden {
                Some(n) => n.rpc.call("bud_getStatus", json!([])).await.ok(),
                None => None,
            };
            let testnet = match ctx.testnet {
                Some(n) => n.rpc.call("bud_getStatus", json!([])).await.ok(),
                None => None,
            };
            // The last blocks of the open garden and the one validator that
            // signed each.
            let mut blocks = Vec::new();
            if let (Some(node), Some(height)) = (
                ctx.garden,
                garden
                    .as_ref()
                    .and_then(|g| g.get("blockNumber"))
                    .and_then(|h| {
                        h.as_u64()
                            .or_else(|| h.as_str().and_then(|s| s.parse().ok()))
                    }),
            ) {
                for number in (height.saturating_sub(7)..=height).rev() {
                    if let Ok(block) = node.rpc.call("bud_getBlockByNumber", json!([number])).await
                    {
                        blocks.push(json!({ "number": number, "hash": block.get("hash"), "producer": block.get("producer"), "timestamp": block.get("timestamp") }));
                    }
                }
            }
            let peers = match ctx.garden {
                Some(n) => n.rpc.call("bud_netPeerCount", json!([])).await.ok(),
                None => None,
            };
            Ok((
                json!({ "garden": garden, "testnet": testnet, "blocks": blocks, "peers": peers }),
                none,
            ))
        }
        _ => Err(refuse("unknown_method", method)),
    }
}

fn add_garden(ctx: &mut Ctx<'_>, genesis: &GardenGenesis) -> Result<(), Refusal> {
    let dir = crate::nodes::garden_dir(ctx.data_dir, genesis.chain_id);
    std::fs::create_dir_all(&dir).map_err(|e| refuse("storage", e))?;
    std::fs::write(
        dir.join("garden.json"),
        serde_json::to_vec(genesis).map_err(|e| refuse("storage", e))?,
    )
    .map_err(|e| refuse("storage", e))?;
    std::fs::write(
        dir.join("genesis.json"),
        serde_json::to_vec(&genesis.to_genesis_config()).map_err(|e| refuse("storage", e))?,
    )
    .map_err(|e| refuse("storage", e))?;
    let id = format!("0x{:016x}", genesis.chain_id);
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
            pinned_folder: None,
            pinned: std::collections::BTreeSet::new(),
        },
    );
    ctx.device.current = Some(id);
    ctx.device
        .save(ctx.data_dir)
        .map_err(|e| refuse("storage", e))
}

fn read_genesis(ctx: &Ctx<'_>, chain_id: u64) -> Result<GardenGenesis, Refusal> {
    let raw = std::fs::read(crate::nodes::garden_dir(ctx.data_dir, chain_id).join("garden.json"))
        .map_err(|e| refuse("storage", e))?;
    serde_json::from_slice(&raw).map_err(|e| refuse("storage", e))
}

fn author(post: &Value) -> String {
    post.get("author")
        .or_else(|| post.get("owner"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

/// Posts without those of blocked members.
#[must_use]
pub fn without_blocked(feed: Value, blocked: &std::collections::BTreeSet<String>) -> Value {
    match feed {
        Value::Array(posts) => Value::Array(
            posts
                .into_iter()
                .filter(|p| !blocked.contains(&author(p)))
                .collect(),
        ),
        other => other,
    }
}

/// Posts whose text, author or name holds `query`, on this phone.
#[must_use]
pub fn search_posts(
    feed: Value,
    query: &str,
    blocked: &std::collections::BTreeSet<String>,
) -> Vec<Value> {
    let Value::Array(posts) = without_blocked(feed, blocked) else {
        return Vec::new();
    };
    if query.is_empty() {
        return Vec::new();
    }
    posts
        .into_iter()
        .filter(|p| p.to_string().to_lowercase().contains(query))
        .collect()
}

/// A 32-byte address written as hex, with or without `0x`.
fn parse_address(s: &str) -> Option<Address> {
    let s = s.trim_start_matches("0x");
    if s.len() != 64 {
        return None;
    }
    let mut out = [0u8; 32];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(s.get(2 * i..2 * i + 2)?, 16).ok()?;
    }
    Some(Address::from(out))
}

fn dir_bytes(dir: &std::path::Path) -> u64 {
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
    use std::collections::BTreeSet;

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

    fn words() -> String {
        "abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual".into()
    }

    #[test]
    fn garden_search_runs_on_the_device() {
        let feed = json!([
            {"id": 1, "author": "aa", "text": "Tomatoes are ripe"},
            {"id": 2, "author": "bb", "text": "Seeds for spring"},
            {"id": 3, "author": "cc", "text": "Ripe figs"},
        ]);
        let mut blocked = BTreeSet::new();
        let hits = search_posts(feed.clone(), "ripe", &blocked);
        assert_eq!(hits.len(), 2);
        blocked.insert("cc".to_string());
        assert_eq!(search_posts(feed.clone(), "ripe", &blocked).len(), 1);
        assert!(search_posts(feed, "", &blocked).is_empty());
        // The search is plain local code: this file names no service.
        let source = include_str!("methods.rs");
        assert!(!source.contains(concat!("http", "s://")));
    }

    #[test]
    fn garden_block_is_local() {
        let feed = json!([{"id": 1, "author": "aa"}, {"id": 2, "author": "bb"}]);
        let blocked: BTreeSet<String> = ["bb".to_string()].into();
        assert_eq!(
            without_blocked(feed, &blocked),
            json!([{"id": 1, "author": "aa"}])
        );
        // Blocking is written to the device file and to no transaction.
        let source = include_str!("methods.rs");
        let block_arm = source
            .split("\"block\" | \"unblock\" =>")
            .nth(1)
            .and_then(|s| s.split("\"feed\" =>").next())
            .unwrap_or_default();
        let executable = block_arm
            .lines()
            .filter(|line| !line.trim_start().starts_with("//"))
            .collect::<String>();
        let compact = executable.split_whitespace().collect::<String>();
        assert!(compact.contains("ctx.device.save(ctx.data_dir).map_err"));
        assert!(!block_arm.contains("send("));
        // The node of this phone, and no other, refuses the member's sessions.
        assert!(block_arm.contains("Effect::Restart"));
        let spec = crate::nodes::Spec {
            network: crate::nodes::Network::Testnet,
            dir: "/d".into(),
            first_port: 1,
            peers: Vec::new(),
            key_file: "/k".into(),
            key_env: "K".into(),
            deny: vec!["bb".repeat(32)],
        };
        assert!(spec
            .config()
            .contains(&format!("[party]\ndeny = [\"{}\"]", "bb".repeat(32))));
    }

    #[tokio::test]
    async fn garden_testnet_exit_keeps_the_node_until_holdings_are_proven_empty() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let Ok(keys) = budlum_core::garden::identity::phone_keys(&words()) else {
            panic!("keys")
        };
        let mut device = Device::fresh();
        let mut ctx = Ctx {
            data_dir: &dir,
            device: &mut device,
            key: &keys.sig_key,
            garden: None,
            testnet: None,
            testnet_step: "validator",
            testnet_retry_at: None,
            version: "1",
            testnet_chain: 45261,
        };
        call(&mut ctx, "testnet.exit", &json!({}))
            .await
            .unwrap_or_default();
        assert!(!ctx.device.testnet);
        assert!(ctx.device.testnet_exit_pending);
        let on_disk = Device::load(&dir);
        assert!(on_disk.testnet_exit_pending);

        let refused = call(&mut ctx, "testnet.set", &json!({ "serve": true })).await;
        assert_eq!(refused.err().map(|error| error.0), Some("exiting".into()));
        assert!(ctx.device.testnet_exit_pending);
    }

    #[tokio::test]
    async fn garden_never_opened_testnet_can_be_reenabled_after_exit() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let Ok(keys) = budlum_core::garden::identity::phone_keys(&words()) else {
            panic!("keys")
        };
        let mut device = Device::fresh();
        let mut ctx = Ctx {
            data_dir: &dir,
            device: &mut device,
            key: &keys.sig_key,
            garden: None,
            testnet: None,
            testnet_step: "not_open",
            testnet_retry_at: None,
            version: "1",
            testnet_chain: 45261,
        };
        call(&mut ctx, "testnet.exit", &json!({}))
            .await
            .unwrap_or_default();
        assert!(!ctx.device.testnet_joined);
        assert!(!ctx.device.testnet_exit_pending);
        assert!(!ctx.device.testnet);

        call(&mut ctx, "testnet.set", &json!({ "serve": true }))
            .await
            .unwrap_or_default();
        assert!(ctx.device.testnet);
    }

    #[tokio::test]
    async fn garden_leaving_wipes_the_device() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let keys = budlum_core::garden::identity::phone_keys(&words());
        let Ok(keys) = keys else { panic!("keys") };
        let mut device = Device::fresh();
        let mut ctx = Ctx {
            data_dir: &dir,
            device: &mut device,
            key: &keys.sig_key,
            garden: None,
            testnet: None,
            testnet_step: "not_open",
            testnet_retry_at: None,
            version: "1",
            testnet_chain: 45261,
        };
        let (found, _) = call(&mut ctx, "garden.found", &json!({"name": "Allotment"}))
            .await
            .unwrap_or_default();
        let id = found
            .get("chain_id")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        assert!(id.starts_with("0x4741"));
        let chain_id = u64::from_str_radix(id.trim_start_matches("0x"), 16).unwrap_or(0);
        let garden_dir = crate::nodes::garden_dir(&dir, chain_id);
        std::fs::write(garden_dir.join("chain.db"), b"blocks").unwrap_or(());
        assert!(garden_dir.exists());
        call(&mut ctx, "garden.leave", &json!({}))
            .await
            .unwrap_or_default();
        assert!(!garden_dir.exists());
        assert!(ctx.device.gardens.is_empty());
        assert_eq!(ctx.device.current, None);
        let on_disk = Device::load(&dir);
        assert!(on_disk.gardens.is_empty());
    }

    #[tokio::test]
    async fn garden_invalid_invite_is_refused_with_its_reason() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let Ok(keys) = budlum_core::garden::identity::phone_keys(&words()) else {
            panic!("keys")
        };
        let mut device = Device::fresh();
        let mut ctx = Ctx {
            data_dir: &dir,
            device: &mut device,
            key: &keys.sig_key,
            garden: None,
            testnet: None,
            testnet_step: "not_open",
            testnet_retry_at: None,
            version: "1",
            testnet_chain: 45261,
        };
        let refused = call(&mut ctx, "garden.join", &json!({"invite": "not an invite"})).await;
        assert_eq!(refused.err().map(|r| r.0), Some("malformed".to_string()));
        assert!(ctx.device.gardens.is_empty());
    }
}
