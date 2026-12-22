//! The testnet duty, run one step at a time over the protocol's own state
//! machine (`budlum_core::garden::duty`). This file only moves data between
//! the faucet, the phone's testnet node and that state machine.

use std::time::Duration;

use budlum_core::garden::duty::{self, FinalizedEntry, Observation, TestnetStep};

const HOLDINGS_TIMEOUT: Duration = Duration::from_secs(60);
const MAX_CUSTODY_PAGES: usize = 64;

/// What the faucet answered.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FaucetAnswer {
    /// The stake is on its way.
    Funded,
    /// Ask again after this many seconds.
    Wait(u64),
    /// Refused for another reason.
    Refused,
}

/// The duty's reach into the world; the tests give a stand-in.
#[allow(async_fn_in_trait)]
pub trait TestnetIo {
    /// The endpoints answer.
    async fn reachable(&mut self) -> bool;
    /// The address holds the stake it needs.
    async fn funded(&mut self) -> bool;
    /// Ask the faucet for the stake.
    async fn faucet(&mut self) -> FaucetAnswer;
    /// This phone in the validator set at the last finalized height.
    async fn finalized(&mut self) -> Option<FinalizedEntry>;
    /// Send the Mobile registration, once.
    async fn register(&mut self) -> Result<(), String>;
    /// Send `Resume` after a suspension.
    async fn resume(&mut self) -> Result<(), String>;
    /// Objects this phone holds shares of, and its declared quota and bond.
    async fn holdings(&mut self) -> Result<(Vec<[u8; 32]>, u64, u64), String>;
    /// Send one transaction of the exit plan.
    async fn send(
        &mut self,
        tx: budlum_core::core::transaction::TransactionType,
        amount: u64,
    ) -> Result<(), String>;
}

/// The duty's memory between steps.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Duty {
    /// Registration sent and not yet final.
    pub registration_sent: bool,
    /// Exit plan sent.
    pub exit_sent: bool,
    /// The faucet's wait.
    pub retry_at: Option<u64>,
}

/// Run one step at `now` (Unix seconds); the step the app shows after it.
pub async fn advance<I: TestnetIo>(
    io: &mut I,
    duty: &mut Duty,
    endpoints: bool,
    serve: bool,
    now: u64,
) -> TestnetStep {
    if !serve {
        let (held, quota, bonded) = match io.holdings().await {
            Ok(holdings) => holdings,
            Err(_) => {
                return duty::step(&Observation {
                    opted_out: true,
                    // Unknown is not empty: do not tell the owner that the
                    // phone has exited while a custody or validator read failed.
                    holds_anything: true,
                    ..Observation::default()
                });
            }
        };
        let mut holds = !held.is_empty() || bonded > 0;
        if holds && !duty.exit_sent {
            for (tx, amount) in duty::exit_plan(&held, quota, bonded) {
                if io.send(tx, amount).await.is_err() {
                    return duty::step(&Observation {
                        opted_out: true,
                        holds_anything: true,
                        ..Observation::default()
                    });
                }
            }
            duty.exit_sent = true;
            // A successful submission is not necessarily finalized yet. Ask
            // the node again; remain Exiting while any share or bond remains.
            match io.holdings().await {
                Ok((remaining, _, remaining_bonded)) => {
                    holds = !remaining.is_empty() || remaining_bonded > 0;
                }
                Err(_) => holds = true,
            }
        }
        return duty::step(&Observation {
            opted_out: true,
            holds_anything: holds,
            ..Observation::default()
        });
    }
    duty.exit_sent = false;
    let mut o = Observation {
        endpoints,
        ..Observation::default()
    };
    if !endpoints {
        return duty::step(&o);
    }
    o.reachable = io.reachable().await;
    if !o.reachable {
        return duty::step(&o);
    }
    o.finalized = io.finalized().await;
    if let Some(entry) = o.finalized {
        if entry.suspended {
            let _ = io.resume().await;
        }
        return duty::step(&o);
    }
    o.funded = io.funded().await;
    if !o.funded {
        if duty.retry_at.is_some_and(|at| now < at) {
            o.faucet_retry_at = duty.retry_at;
            return duty::step(&o);
        }
        match io.faucet().await {
            FaucetAnswer::Wait(secs) => {
                duty.retry_at = Some(duty::faucet_retry_at(now, secs));
                o.faucet_retry_at = duty.retry_at;
                return duty::step(&o);
            }
            FaucetAnswer::Funded => {
                duty.retry_at = None;
                o.funded = io.funded().await;
            }
            FaucetAnswer::Refused => return duty::step(&o),
        }
    }
    if o.funded && !duty.registration_sent && io.register().await.is_ok() {
        duty.registration_sent = true;
    }
    duty::step(&o)
}

/// The duty's reach through the phone's own testnet node.
pub struct NodeIo<'a> {
    /// The testnet node, if it runs.
    pub node: Option<&'a crate::nodes::Running>,
    /// The phone's keys.
    pub keys: &'a budlum_core::crypto::primitives::ValidatorKeys,
    /// The testnet chain id, from the APK's network definition. Every
    /// signature is bound to it; the node's own report is never trusted.
    pub chain_id: u64,
    /// The faucet's base address, from the same definition.
    pub faucet: Option<&'a str>,
    /// The app that carries HTTPS for the faucet.
    pub host: Option<&'a dyn crate::host::AppHost>,
}

impl NodeIo<'_> {
    fn address(&self) -> budlum_core::core::address::Address {
        budlum_core::core::address::Address::from(self.keys.sig_key.public_key_bytes())
    }

    #[allow(clippy::unused_async)]
    async fn chain_id(&self, _node: &crate::nodes::Running) -> Option<u64> {
        (self.chain_id != 0).then_some(self.chain_id)
    }

    async fn submit(
        &self,
        tx_type: budlum_core::core::transaction::TransactionType,
        amount: u64,
    ) -> Result<(), String> {
        let node = self.node.ok_or("no testnet node")?;
        let chain_id = self.chain_id(node).await.ok_or("no chain id")?;
        let me = self.address();
        let nonce = node
            .rpc
            .call("bud_getNonce", serde_json::json!([me.to_hex()]))
            .await?;
        let nonce = nonce
            .as_str()
            .and_then(|s| s.parse().ok())
            .or_else(|| nonce.as_u64())
            .ok_or("nonce")?;
        let mut tx = budlum_core::core::transaction::Transaction::new_with_chain_id(
            me,
            budlum_core::core::address::Address::zero(),
            amount,
            budlum_core::core::account::MIN_TX_FEE,
            nonce,
            Vec::new(),
            chain_id,
            tx_type,
        );
        tx.sign(&self.keys.sig_key);
        node.rpc
            .call("bud_sendRawTransaction", serde_json::json!([tx]))
            .await
            .map(|_| ())
    }
}

impl TestnetIo for NodeIo<'_> {
    async fn reachable(&mut self) -> bool {
        match self.node {
            Some(node) => node
                .rpc
                .call("bud_getStatus", serde_json::json!([]))
                .await
                .is_ok(),
            None => false,
        }
    }

    async fn funded(&mut self) -> bool {
        let Some(node) = self.node else { return false };
        let balance = node
            .rpc
            .call(
                "bud_getBalance",
                serde_json::json!([self.address().to_hex()]),
            )
            .await
            .ok();
        balance
            .and_then(|b| {
                b.as_str()
                    .and_then(|s| s.parse::<u128>().ok())
                    .or_else(|| b.as_u64().map(u128::from))
            })
            .is_some_and(|b| b > 0)
    }

    async fn faucet(&mut self) -> FaucetAnswer {
        // The faucet's own protocol: a work challenge for this address, the
        // nonce that answers it, then the request.
        let (Some(base), Some(host)) = (self.faucet, self.host) else {
            return FaucetAnswer::Refused;
        };
        let me = self.address();
        let challenge = host.get(format!("{base}/challenge?address={}", me.to_hex()));
        if let Some(wait) = crate::host::faucet_wait(&challenge) {
            return FaucetAnswer::Wait(wait);
        }
        let Ok(value) = serde_json::from_str::<serde_json::Value>(&challenge.body) else {
            return FaucetAnswer::Refused;
        };
        let token_hex = value
            .get("challenge")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default();
        let bits = value
            .get("difficulty_bits")
            .and_then(serde_json::Value::as_u64)
            .and_then(|b| u8::try_from(b).ok())
            .unwrap_or(32);
        let chain = value
            .get("chain_id")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(0);
        if chain != self.chain_id {
            return FaucetAnswer::Refused;
        }
        let Some(token) = hex16(token_hex) else {
            return FaucetAnswer::Refused;
        };
        let Some(nonce) = duty::solve_faucet(chain, &token, &me, bits, 1 << 28) else {
            return FaucetAnswer::Refused;
        };
        let body =
            serde_json::json!({ "address": me.to_hex(), "challenge": token_hex, "nonce": nonce })
                .to_string();
        let answer = host.post(format!("{base}/request"), body);
        if let Some(wait) = crate::host::faucet_wait(&answer) {
            return FaucetAnswer::Wait(wait);
        }
        if (200..300).contains(&answer.status) {
            FaucetAnswer::Funded
        } else {
            FaucetAnswer::Refused
        }
    }

    async fn finalized(&mut self) -> Option<FinalizedEntry> {
        let node = self.node?;
        let record = node
            .rpc
            .call(
                "bud_getValidator",
                serde_json::json!([self.address().to_hex()]),
            )
            .await
            .ok()?;
        let class = match record.get("class").and_then(serde_json::Value::as_str)? {
            "mobile" => budlum_core::validators::ValidatorClass::Mobile,
            "mobile_opportunistic" => budlum_core::validators::ValidatorClass::MobileOpportunistic,
            _ => budlum_core::validators::ValidatorClass::Full,
        };
        let suspended = record
            .get("suspended")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(false);
        Some(FinalizedEntry { class, suspended })
    }

    async fn register(&mut self) -> Result<(), String> {
        let node = self.node.ok_or("no testnet node")?;
        let chain_id = self.chain_id(node).await.ok_or("no chain id")?;
        let me = self.address();
        let bls = self.keys.bls_key.as_ref().ok_or("no bls key")?;
        let registration = duty::mobile_registration(
            me,
            self.keys.sig_key.public_key_bytes().to_vec(),
            bls.public_key.clone(),
            bls.generate_pop(chain_id, &me),
            512 << 20,
            self.keys.sig_key.public_key_bytes(),
        );
        self.submit(
            budlum_core::core::transaction::TransactionType::Validator(
                budlum_core::validators::ValidatorTx::Register(Box::new(registration)),
            ),
            0,
        )
        .await
    }

    async fn resume(&mut self) -> Result<(), String> {
        self.submit(
            budlum_core::core::transaction::TransactionType::Validator(
                budlum_core::validators::ValidatorTx::Resume,
            ),
            0,
        )
        .await
    }

    async fn holdings(&mut self) -> Result<(Vec<[u8; 32]>, u64, u64), String> {
        let node = self.node.ok_or("testnet node is unavailable")?;
        let address = self.address().to_hex();
        let record = node
            .rpc
            .call("bud_getValidator", serde_json::json!([address]))
            .await?;
        let (quota, bonded) = if record.is_null() {
            (0, 0)
        } else {
            let quota = record
                .get("custodyQuotaBytes")
                .and_then(serde_json::Value::as_u64)
                .ok_or_else(|| "validator record has no custody quota".to_string())?;
            let bonded = record
                .get("heldStake")
                .and_then(serde_json::Value::as_u64)
                .ok_or_else(|| "validator record has no held stake".to_string())?;
            (quota, bonded)
        };
        tokio::time::timeout(HOLDINGS_TIMEOUT, async {
            let mut held = Vec::new();
            let mut cursor: Option<[u8; 32]> = None;
            let mut cursors = std::collections::HashSet::new();
            for _ in 0..MAX_CUSTODY_PAGES {
                let mut request = serde_json::json!({ "validator": address, "limit": 128 });
                if let Some(current) = cursor {
                    let cursor_hex = current
                        .iter()
                        .map(|byte| format!("{byte:02x}"))
                        .collect::<String>();
                    request["cursor"] = serde_json::Value::String(format!("0x{cursor_hex}"));
                }
                let custody = node
                    .rpc
                    .call("bud_storageGetCustody", serde_json::json!([request]))
                    .await?;
                let (page, next) = custody_page(&custody)?;
                held.extend(page);
                cursor = next;
                match cursor {
                    None => return Ok((held, quota, bonded)),
                    Some(next) if !cursors.insert(next) => {
                        return Err("custody response cursor repeated".into());
                    }
                    Some(_) => {}
                }
            }
            Err("custody response exceeded pagination limit".into())
        })
        .await
        .map_err(|_| "custody holdings read timed out".to_string())?
    }

    async fn send(
        &mut self,
        tx: budlum_core::core::transaction::TransactionType,
        amount: u64,
    ) -> Result<(), String> {
        self.submit(tx, amount).await
    }
}

fn hex16(s: &str) -> Option<[u8; 16]> {
    let s = s.trim_start_matches("0x");
    if s.len() != 32 {
        return None;
    }
    let mut out = [0u8; 16];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(s.get(2 * i..2 * i + 2)?, 16).ok()?;
    }
    Some(out)
}

fn hex32(s: &str) -> Option<[u8; 32]> {
    let s = s.trim_start_matches("0x");
    if s.len() != 64 {
        return None;
    }
    let mut out = [0u8; 32];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(s.get(2 * i..2 * i + 2)?, 16).ok()?;
    }
    Some(out)
}

type CustodyPage = (Vec<[u8; 32]>, Option<[u8; 32]>);

fn custody_page(page: &serde_json::Value) -> Result<CustodyPage, String> {
    let objects = page
        .get("objects")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| "custody response has no object list".to_string())?;
    let held = objects
        .iter()
        .map(|object| {
            object
                .as_str()
                .or_else(|| object.get("commitment").and_then(serde_json::Value::as_str))
                .or_else(|| object.get("object").and_then(serde_json::Value::as_str))
                .and_then(hex32)
                .ok_or_else(|| "custody response has a malformed commitment".to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    let next = match page.get("next_cursor") {
        None | Some(serde_json::Value::Null) => None,
        Some(serde_json::Value::String(value)) => Some(
            hex32(value).ok_or_else(|| "custody response has a malformed cursor".to_string())?,
        ),
        Some(_) => return Err("custody response has a malformed cursor".into()),
    };
    Ok((held, next))
}

/// Send the join a pending invite asks for, once the garden's node runs.
///
/// # Errors
///
/// When the invite cannot be read or the node refuses the join.
pub async fn send_join(
    node: &crate::nodes::Running,
    keys: &budlum_core::crypto::primitives::ValidatorKeys,
    chain_id: u64,
    record: &str,
) -> Result<(), String> {
    let invite = budlum_core::garden::invite::GardenInvite::from_record(record.trim())
        .map_err(|r| r.code().to_string())?;
    let me = budlum_core::core::address::Address::from(keys.sig_key.public_key_bytes());
    let nonce = node
        .rpc
        .call("bud_getNonce", serde_json::json!([me.to_hex()]))
        .await?;
    let nonce = nonce
        .as_str()
        .and_then(|s| s.parse().ok())
        .or_else(|| nonce.as_u64())
        .unwrap_or(0);
    let tx_type = budlum_core::core::transaction::TransactionType::Validator(
        budlum_core::validators::ValidatorTx::GardenJoin {
            invite: Box::new(invite),
        },
    );
    let mut tx = budlum_core::core::transaction::Transaction::new_with_chain_id(
        me,
        budlum_core::core::address::Address::zero(),
        0,
        0,
        nonce,
        Vec::new(),
        chain_id,
        tx_type,
    );
    tx.sign(&keys.sig_key);
    node.rpc
        .call("bud_sendRawTransaction", serde_json::json!([tx]))
        .await
        .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use budlum_core::core::transaction::TransactionType;
    use budlum_core::validators::ValidatorClass;

    #[test]
    fn garden_custody_pages_read_commitments_and_cursors() {
        let (held, cursor) = custody_page(&serde_json::json!({
            "objects": [{ "commitment": format!("0x{}", "01".repeat(32)) }],
            "next_cursor": "02".repeat(32),
        }))
        .unwrap();
        assert_eq!(held, vec![[1; 32]]);
        assert_eq!(cursor, Some([2; 32]));
        assert!(custody_page(&serde_json::json!({
            "objects": [{ "commitment": "not-hex" }],
            "next_cursor": null,
        }))
        .is_err());
    }

    #[derive(Default)]
    struct Chain {
        reachable: bool,
        faucet_wait: Option<u64>,
        faucet_asks: u32,
        balance: bool,
        registered_class: Option<ValidatorClass>,
        final_after_register: bool,
        finalized: Option<FinalizedEntry>,
        held: Vec<[u8; 32]>,
        bonded: u64,
        fail_holdings: bool,
        fail_recheck: bool,
        sent: Vec<(TransactionType, u64)>,
    }

    impl TestnetIo for Chain {
        async fn reachable(&mut self) -> bool {
            self.reachable
        }
        async fn funded(&mut self) -> bool {
            self.balance
        }
        async fn faucet(&mut self) -> FaucetAnswer {
            self.faucet_asks += 1;
            match self.faucet_wait.take() {
                Some(secs) => FaucetAnswer::Wait(secs),
                None => {
                    self.balance = true;
                    FaucetAnswer::Funded
                }
            }
        }
        async fn finalized(&mut self) -> Option<FinalizedEntry> {
            self.finalized
        }
        async fn register(&mut self) -> Result<(), String> {
            let registration = duty::mobile_registration(
                budlum_core::core::address::Address::from([7u8; 32]),
                vec![1; 64],
                vec![2; 48],
                vec![3; 96],
                512 << 20,
                [4; 32],
            );
            self.registered_class = Some(registration.class);
            if self.final_after_register {
                self.finalized = Some(FinalizedEntry {
                    class: registration.class,
                    suspended: false,
                });
            }
            Ok(())
        }
        async fn resume(&mut self) -> Result<(), String> {
            Ok(())
        }
        async fn holdings(&mut self) -> Result<(Vec<[u8; 32]>, u64, u64), String> {
            if self.fail_holdings || (self.fail_recheck && !self.sent.is_empty()) {
                return Err("node read failed".into());
            }
            Ok((self.held.clone(), 512 << 20, self.bonded))
        }
        async fn send(&mut self, tx: TransactionType, amount: u64) -> Result<(), String> {
            if tx == TransactionType::Unstake {
                self.bonded = 0;
            }
            if matches!(tx, TransactionType::Bud(_)) {
                self.held.pop();
            }
            self.sent.push((tx, amount));
            Ok(())
        }
    }

    #[tokio::test]
    async fn garden_first_switch_joins_testnet_as_mobile() {
        let mut chain = Chain {
            reachable: true,
            ..Chain::default()
        };
        let mut d = Duty::default();
        // The first step funds and registers; the registration is not final yet.
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 1_000).await,
            TestnetStep::Registering
        );
        assert_eq!(chain.faucet_asks, 1);
        assert_eq!(chain.registered_class, Some(ValidatorClass::Mobile));
        // The chain finalizes it: the phone is a Mobile validator.
        chain.finalized = Some(FinalizedEntry {
            class: ValidatorClass::Mobile,
            suspended: false,
        });
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 1_010).await,
            TestnetStep::Validator
        );
        // Registered once, not again.
        assert!(d.registration_sent);
    }

    #[tokio::test]
    async fn garden_faucet_limit_becomes_a_wait() {
        let mut chain = Chain {
            reachable: true,
            faucet_wait: Some(600),
            ..Chain::default()
        };
        let mut d = Duty::default();
        let step = advance(&mut chain, &mut d, true, true, 1_000).await;
        assert_eq!(step, TestnetStep::WaitingFaucet { retry_at: 1_600 });
        assert_eq!(step.code(), "waiting_faucet");
        // Before the time, the faucet is not asked again.
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 1_300).await,
            TestnetStep::WaitingFaucet { retry_at: 1_600 }
        );
        assert_eq!(chain.faucet_asks, 1);
        // At the time it is asked by itself, funds, and registration follows.
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 1_600).await,
            TestnetStep::Registering
        );
        assert_eq!(chain.faucet_asks, 2);
        assert_eq!(chain.registered_class, Some(ValidatorClass::Mobile));
    }

    #[tokio::test]
    async fn garden_testnet_exit_releases_and_unbonds() {
        let mut chain = Chain {
            reachable: true,
            held: vec![[1; 32], [2; 32]],
            bonded: 1_000,
            finalized: Some(FinalizedEntry {
                class: ValidatorClass::Mobile,
                suspended: false,
            }),
            ..Chain::default()
        };
        let mut d = Duty::default();
        let step = advance(&mut chain, &mut d, true, false, 5_000).await;
        assert_eq!(step, TestnetStep::Exited);
        assert_eq!(chain.sent.len(), 3);
        assert!(
            matches!(&chain.sent[0].0, TransactionType::Bud(tx) if matches!(**tx, budlum_core::bud::tx::BudTx::ReleaseShares { segment: None, .. }))
        );
        assert!(matches!(&chain.sent[1].0, TransactionType::Bud(_)));
        assert_eq!(chain.sent[2], (TransactionType::Unstake, 1_000));
        // Leaving touches no garden: the step is about the testnet alone.
        assert_eq!(
            advance(&mut chain, &mut d, true, false, 5_010).await,
            TestnetStep::Exited
        );
    }

    #[tokio::test]
    async fn garden_exit_keeps_holds_when_a_custody_read_fails() {
        let mut chain = Chain {
            reachable: true,
            held: vec![[1; 32]],
            bonded: 0,
            fail_recheck: true,
            ..Chain::default()
        };
        let mut d = Duty::default();
        assert_eq!(
            advance(&mut chain, &mut d, true, false, 5_000).await,
            TestnetStep::Exiting
        );
        assert_eq!(chain.sent.len(), 1);
    }

    #[tokio::test]
    async fn garden_exit_does_not_claim_empty_on_an_initial_read_failure() {
        let mut chain = Chain {
            reachable: true,
            fail_holdings: true,
            ..Chain::default()
        };
        let mut d = Duty::default();
        assert_eq!(
            advance(&mut chain, &mut d, true, false, 5_000).await,
            TestnetStep::Exiting
        );
        assert!(chain.sent.is_empty());
    }

    #[tokio::test]
    async fn garden_status_never_claims_unproven_state() {
        // No endpoints: not open, whatever else holds.
        let mut chain = Chain {
            reachable: true,
            balance: true,
            ..Chain::default()
        };
        let mut d = Duty::default();
        assert_eq!(
            advance(&mut chain, &mut d, false, true, 0).await,
            TestnetStep::NotOpen
        );
        // Unreachable: waiting, not validator.
        chain.reachable = false;
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 0).await,
            TestnetStep::Unreachable
        );
        // Registration sent, not final: registering.
        chain.reachable = true;
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 0).await,
            TestnetStep::Registering
        );
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 1).await,
            TestnetStep::Registering
        );
        // Final under another class: still not what this phone is.
        chain.finalized = Some(FinalizedEntry {
            class: ValidatorClass::Full,
            suspended: false,
        });
        assert_ne!(
            advance(&mut chain, &mut d, true, true, 2).await,
            TestnetStep::Validator
        );
        // Final as Mobile but suspended: suspended, and it resumes itself.
        chain.finalized = Some(FinalizedEntry {
            class: ValidatorClass::Mobile,
            suspended: true,
        });
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 3).await,
            TestnetStep::Suspended
        );
        // The one way to "validator".
        chain.finalized = Some(FinalizedEntry {
            class: ValidatorClass::Mobile,
            suspended: false,
        });
        assert_eq!(
            advance(&mut chain, &mut d, true, true, 4).await.code(),
            "validator"
        );
    }
}
