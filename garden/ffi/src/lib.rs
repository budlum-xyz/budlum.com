//! The Garden app's native half: one object the Android app drives.
//!
//! The switch turns the whole phone service on or off: the listener for the
//! page on 127.0.0.1, the testnet node and the open garden's node. When it is
//! off nothing listens and no node runs. Every chain rule, encoding and key
//! derivation is the protocol's own code, called from here.

#![deny(unsafe_code)]

pub mod device;
pub mod host;
pub mod listener;
pub mod methods;
pub mod nodes;
pub mod rpc;
pub mod testnet;

use std::path::PathBuf;
use std::sync::Arc;

use budlum_core::crypto::key_file;
use budlum_core::crypto::primitives::ValidatorKeys;
use budlum_core::garden::duty::TestnetStep;
use serde_json::{json, Value};
use tokio::sync::Mutex;
use zeroize::Zeroizing;

use crate::device::Device;
use crate::host::{AppHost, NetworkDefinition};
use crate::listener::{Handler, Listener, Session};
use crate::nodes::{Network, Running, Spec};

uniffi::setup_scaffolding!();

/// Where the page is paired back to.
pub const PAIRED_URL: &str = "https://budlum.com/garden/#paired=";

/// An error the app shows.
#[derive(Debug, uniffi::Error)]
pub enum GardenError {
    /// The phone's storage refused.
    Storage { detail: String },
    /// A node or the listener could not start.
    Start { detail: String },
}

impl std::fmt::Display for GardenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Storage { detail } => write!(f, "storage: {detail}"),
            Self::Start { detail } => write!(f, "start: {detail}"),
        }
    }
}

impl std::error::Error for GardenError {}

fn storage(e: impl std::fmt::Display) -> GardenError {
    GardenError::Storage {
        detail: e.to_string(),
    }
}

fn testnet_wanted(device: &Device, network_open: bool) -> bool {
    (device.testnet || device.testnet_exit_pending) && network_open
}

struct Inner {
    data_dir: PathBuf,
    secret: Zeroizing<String>,
    version: String,
    device: Device,
    keys: Option<ValidatorKeys>,
    listener: Option<Listener>,
    testnet: Option<Running>,
    garden: Option<Running>,
    duty: testnet::Duty,
    step: TestnetStep,
    /// The testnet as the APK describes it.
    network: NetworkDefinition,
    /// The app around this half: confirmation and HTTPS.
    host: Option<Arc<dyn AppHost>>,
    /// Until when the user's last system confirmation holds, in seconds.
    auth_until: u64,
    /// Whether that confirmation was given without a screen lock to check.
    no_lock: bool,
    /// Why the nodes are paused, when they are: `battery`, `heat`,
    /// `metered` or `user`. The listener stays so the page can say so.
    paused: Option<String>,
}

/// How long one system confirmation opens the guarded calls, in seconds.
const AUTH_WINDOW_SECS: u64 = 60;

/// Calls that move value, show the words or replace the wallet: each waits
/// for Android's own confirmation window first.
const GUARDED: &[&str] = &[
    "wallet.words",
    "wallet.restore",
    "wallet.send",
    "testnet.exit",
];

struct Shared {
    inner: Mutex<Inner>,
    session: Arc<Mutex<Session>>,
    me: std::sync::Weak<Shared>,
}

/// The app's native half.
#[derive(uniffi::Object)]
pub struct GardenApp {
    shared: Arc<Shared>,
    runtime: tokio::runtime::Runtime,
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// Read or make the wallet: 24 words made without a password, sealed under
/// the phone's Keystore-held secret.
fn wallet_words(
    data_dir: &std::path::Path,
    secret: &str,
) -> Result<Zeroizing<String>, GardenError> {
    let path = data_dir.join("wallet.sealed");
    if let Ok(text) = std::fs::read_to_string(&path) {
        let words = key_file::open(&text, secret).map_err(storage)?;
        return String::from_utf8(words.to_vec())
            .map(Zeroizing::new)
            .map_err(storage);
    }
    let wallet = budlum_wallet_core::wallet_v3::WalletV3::generate("")
        .map_err(|e| storage(format!("{e:?}")))?;
    let words = Zeroizing::new(wallet.mnemonic().to_string());
    let sealed = key_file::seal(words.as_bytes(), secret, key_file::SEALED_KEY_ITERATIONS)
        .map_err(storage)?;
    key_file::write_atomic_owner_only(&path, sealed.as_bytes()).map_err(storage)?;
    Ok(words)
}

/// Replace the wallet with one restored from its 24 words. The node key
/// derived from the old words goes; the next start derives this phone's key
/// from the restored account.
fn restore_wallet(inner: &mut Inner, words: &[String]) -> Result<(), GardenError> {
    if words.len() != 24 {
        return Err(storage("a wallet has 24 words"));
    }
    let phrase = Zeroizing::new(words.join(" "));
    let wallet = budlum_wallet_core::wallet_v3::WalletV3::from_mnemonic(&phrase, "")
        .map_err(|e| storage(format!("{e:?}")))?;
    let canonical = Zeroizing::new(wallet.mnemonic().to_string());
    let sealed = key_file::seal(
        canonical.as_bytes(),
        &inner.secret,
        key_file::SEALED_KEY_ITERATIONS,
    )
    .map_err(storage)?;
    key_file::write_atomic_owner_only(&inner.data_dir.join("wallet.sealed"), sealed.as_bytes())
        .map_err(storage)?;
    let _ = std::fs::remove_file(inner.data_dir.join("phone.key"));
    inner.keys = None;
    inner.keys()?;
    Ok(())
}

/// The phone's key file for its nodes, sealed, and the owner-only password
/// file the node opens it with.
fn key_files(
    data_dir: &std::path::Path,
    secret: &str,
    keys: &ValidatorKeys,
) -> Result<PathBuf, GardenError> {
    let key = data_dir.join("phone.key");
    if !key.exists() {
        keys.save_sealed(&key, secret, key_file::SEALED_KEY_ITERATIONS)
            .map_err(|e| storage(format!("{e:?}")))?;
    }
    let password = data_dir.join("phone.key.password");
    key_file::write_atomic_owner_only(&password, secret.as_bytes()).map_err(storage)?;
    std::env::set_var(key_file::KEY_PASSWORD_FILE_ENV, &password);
    Ok(key)
}

impl Inner {
    fn keys(&mut self) -> Result<&ValidatorKeys, GardenError> {
        if self.keys.is_none() {
            let words = wallet_words(&self.data_dir, &self.secret)?;
            self.keys = Some(
                budlum_core::garden::identity::phone_keys(&words)
                    .map_err(|e| storage(format!("{e:?}")))?,
            );
        }
        self.keys.as_ref().ok_or_else(|| storage("keys"))
    }

    /// Start or stop nodes so they match the switch and the device file.
    /// Runs off any async runtime: a node's runtime is stopped by blocking.
    fn reconcile(&mut self) -> Result<(), GardenError> {
        if !self.device.switch_on || self.paused.is_some() {
            if let Some(mut n) = self.garden.take() {
                n.stop();
            }
            if let Some(mut n) = self.testnet.take() {
                n.stop();
            }
            return Ok(());
        }
        let secret = self.secret.clone();
        let data_dir = self.data_dir.clone();
        let keys = self.keys()?.clone_keys();
        let key_file = key_files(&data_dir, &secret, &keys)?;
        // The testnet node runs only while the testnet is open to this build
        // and the phone serves it.
        let want_testnet = testnet_wanted(&self.device, self.network.open());
        if want_testnet && self.testnet.as_ref().is_none_or(|n| !n.is_running()) {
            let spec = Spec {
                network: Network::Testnet,
                dir: data_dir.join("testnet"),
                first_port: nodes::TESTNET_PORTS,
                peers: self.network.bootnodes.clone(),
                key_file: key_file.clone(),
                key_env: "BUDLUM_GARDEN_TESTNET_RPC_KEY".into(),
                deny: Vec::new(),
            };
            self.testnet =
                Some(nodes::start(spec).map_err(|detail| GardenError::Start { detail })?);
        } else if !want_testnet {
            if let Some(mut n) = self.testnet.take() {
                n.stop();
            }
        }
        // The open garden's node.
        let want = self
            .device
            .current
            .clone()
            .and_then(|id| u64::from_str_radix(id.trim_start_matches("0x"), 16).ok());
        let running = self.garden.as_ref().and_then(|n| match &n.spec.network {
            Network::Garden { chain_id, .. } => Some(*chain_id),
            Network::Testnet => None,
        });
        if running != want || self.garden.as_ref().is_some_and(|n| !n.is_running()) {
            if let Some(mut n) = self.garden.take() {
                n.stop();
            }
            if let Some(chain_id) = want {
                let dir = nodes::garden_dir(&data_dir, chain_id);
                let peers: Vec<String> = std::fs::read(dir.join("peers.json"))
                    .ok()
                    .and_then(|raw| serde_json::from_slice(&raw).ok())
                    .unwrap_or_default();
                let spec = Spec {
                    network: Network::Garden {
                        chain_id,
                        genesis_file: dir.join("genesis.json"),
                    },
                    dir: dir.join("node"),
                    first_port: nodes::GARDEN_PORTS,
                    peers,
                    key_file,
                    key_env: "BUDLUM_GARDEN_RPC_KEY".into(),
                    deny: self.device.blocked.iter().cloned().collect(),
                };
                self.garden =
                    Some(nodes::start(spec).map_err(|detail| GardenError::Start { detail })?);
            }
        }
        Ok(())
    }
}

trait CloneKeys {
    fn clone_keys(&self) -> ValidatorKeys;
}

impl CloneKeys for ValidatorKeys {
    fn clone_keys(&self) -> ValidatorKeys {
        ValidatorKeys {
            sig_key: self.sig_key.clone(),
            lane_seed: self.lane_seed.clone(),
            bls_key: self.bls_key.clone(),
        }
    }
}

impl Handler for Shared {
    fn version(&self) -> String {
        self.inner
            .try_lock()
            .map(|i| i.version.clone())
            .unwrap_or_default()
    }

    fn call(&self, method: &str, params: Value) -> listener::CallFuture<'_> {
        let method = method.to_string();
        Box::pin(async move {
            let mut guard = self.inner.lock().await;
            let inner = &mut *guard;
            if GUARDED.contains(&method.as_str()) && now() >= inner.auth_until {
                // Android's own window asks for the fingerprint or the screen
                // lock; the page asks again once the user has answered.
                if let Some(host) = inner.host.clone() {
                    std::thread::spawn(move || host.authenticate());
                }
                return Err((
                    "auth_required".to_string(),
                    "confirm on your phone".to_string(),
                ));
            }
            if method == "wallet.words" {
                let words = wallet_words(&inner.data_dir, &inner.secret)
                    .map_err(|e| ("storage".to_string(), e.to_string()))?;
                inner.auth_until = 0;
                return Ok(
                    json!({ "words": words.split_whitespace().collect::<Vec<_>>(), "checked": !inner.no_lock }),
                );
            }
            if method == "wallet.restore" {
                let words: Vec<String> = params
                    .get("words")
                    .and_then(Value::as_array)
                    .map(|w| {
                        w.iter()
                            .filter_map(Value::as_str)
                            .map(str::to_string)
                            .collect()
                    })
                    .unwrap_or_default();
                inner.auth_until = 0;
                restore_wallet(inner, &words)
                    .map_err(|e| ("bad_words".to_string(), e.to_string()))?;
                drop(guard);
                if let Some(shared) = self.me.upgrade() {
                    let _ = tokio::task::spawn_blocking(move || {
                        let mut inner = shared.inner.blocking_lock();
                        if let Some(mut n) = inner.garden.take() {
                            n.stop();
                        }
                        if let Some(mut n) = inner.testnet.take() {
                            n.stop();
                        }
                        inner.reconcile()
                    })
                    .await;
                }
                return Ok(json!({ "restored": true }));
            }
            let key = inner
                .keys()
                .map_err(|e| ("storage".to_string(), e.to_string()))?
                .sig_key
                .clone();
            let step = inner.step.code().to_string();
            let retry_at = match inner.step {
                TestnetStep::WaitingFaucet { retry_at } => Some(retry_at),
                _ => None,
            };
            let testnet_chain = inner.network.chain_id;
            let paused = inner.paused.clone();
            let mut ctx = methods::Ctx {
                data_dir: &inner.data_dir,
                device: &mut inner.device,
                key: &key,
                garden: inner.garden.as_ref(),
                testnet: inner.testnet.as_ref(),
                testnet_step: &step,
                testnet_retry_at: retry_at,
                version: &inner.version,
                testnet_chain,
            };
            let (mut answer, effect) = methods::call(&mut ctx, &method, &params).await?;
            if method == "status" {
                if let Some(map) = answer.as_object_mut() {
                    map.insert("paused".into(), json!(paused));
                }
            }
            if effect == methods::Effect::Restart {
                if let Some(mut n) = inner.garden.take() {
                    n.stop();
                }
            }
            if matches!(
                effect,
                methods::Effect::Reconcile | methods::Effect::Restart
            ) {
                drop(guard);
                if let Some(shared) = self.me.upgrade() {
                    let outcome = tokio::task::spawn_blocking(move || {
                        shared.inner.blocking_lock().reconcile()
                    })
                    .await;
                    if let Ok(Err(e)) = outcome {
                        return Err(("start".to_string(), e.to_string()));
                    }
                }
            }
            Ok(answer)
        })
    }
}

fn empty_inner() -> Inner {
    Inner {
        data_dir: PathBuf::new(),
        secret: Zeroizing::new(String::new()),
        version: String::new(),
        device: Device::fresh(),
        keys: None,
        listener: None,
        testnet: None,
        garden: None,
        duty: testnet::Duty::default(),
        step: TestnetStep::NotOpen,
        network: NetworkDefinition::default(),
        host: None,
        auth_until: 0,
        no_lock: false,
        paused: None,
    }
}

#[uniffi::export]
impl GardenApp {
    /// The app over its private directory, with the secret its Keystore
    /// wrapper keeps.
    ///
    /// # Errors
    ///
    /// When the directory or the runtime cannot be made.
    #[uniffi::constructor]
    pub fn new(
        data_dir: String,
        device_secret: String,
        version: String,
        network: String,
        host: Box<dyn AppHost>,
    ) -> Result<Arc<Self>, GardenError> {
        if device_secret.len() < 32 {
            return Err(storage("the device secret is too short"));
        }
        let data_dir = PathBuf::from(data_dir);
        std::fs::create_dir_all(&data_dir).map_err(storage)?;
        let device = Device::load(&data_dir);
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .map_err(storage)?;
        let mut inner = empty_inner();
        inner.data_dir = data_dir;
        inner.secret = Zeroizing::new(device_secret);
        inner.version = version;
        inner.device = device;
        inner.network = NetworkDefinition::parse(&network).map_err(storage)?;
        inner.host = Some(Arc::from(host));
        let shared = Arc::new_cyclic(|me| Shared {
            inner: Mutex::new(inner),
            session: Arc::new(Mutex::new(Session::default())),
            me: me.clone(),
        });
        Ok(Arc::new(Self { shared, runtime }))
    }

    /// Turn everything on: the wallet (made on the first switch), the
    /// listener for the page and the nodes.
    ///
    /// # Errors
    ///
    /// When the wallet, the listener or a node cannot start.
    pub fn switch_on(&self) -> Result<(), GardenError> {
        let shared = self.shared.clone();
        let mut inner = shared.inner.blocking_lock();
        inner.device.switch_on = true;
        inner.device.save(&inner.data_dir).map_err(storage)?;
        inner.keys()?;
        if inner.listener.is_none() {
            let handler: Arc<dyn Handler> = shared.clone();
            let session = shared.session.clone();
            let listener = self
                .runtime
                .block_on(listener::start(listener::PORT, session, handler))
                .map_err(|e| GardenError::Start {
                    detail: e.to_string(),
                })?;
            inner.listener = Some(listener);
        }
        inner.reconcile()
    }

    /// Turn everything off: the listener closes, the page's pairing is
    /// forgotten and every node stops.
    pub fn switch_off(&self) {
        let mut inner = self.shared.inner.blocking_lock();
        inner.device.switch_on = false;
        let _ = inner.device.save(&inner.data_dir);
        if let Some(mut l) = inner.listener.take() {
            l.stop();
        }
        self.shared.session.blocking_lock().forget();
        let _ = inner.reconcile();
    }

    /// The user confirmed in Android's own window; `no_lock` when the phone
    /// has no screen lock and nothing could be checked. The guarded calls
    /// open for a minute.
    pub fn authenticated(&self, no_lock: bool) {
        let mut inner = self.shared.inner.blocking_lock();
        inner.auth_until = now() + AUTH_WINDOW_SECS;
        inner.no_lock = no_lock;
    }

    /// Pause every node for `reason` (`battery`, `heat`, `metered`, `user`),
    /// keeping the data and the page's listener; `None` resumes.
    pub fn set_paused(&self, reason: Option<String>) {
        let mut inner = self.shared.inner.blocking_lock();
        if inner.paused == reason {
            return;
        }
        inner.paused = reason;
        let _ = inner.reconcile();
    }

    /// Why the nodes are paused, if they are.
    pub fn paused(&self) -> Option<String> {
        self.shared.inner.blocking_lock().paused.clone()
    }

    /// Whether storage should run only on an unmetered network.
    pub fn wifi_only(&self) -> bool {
        self.shared.inner.blocking_lock().device.wifi_only
    }

    /// Whether the switch is on.
    pub fn is_on(&self) -> bool {
        self.shared.inner.blocking_lock().device.switch_on
    }

    /// Whether to start again after a reboot: the switch was on and the
    /// setting allows it.
    pub fn start_on_boot(&self) -> bool {
        let inner = self.shared.inner.blocking_lock();
        inner.device.switch_on && inner.device.start_on_boot
    }

    /// Pair the page: a new one-time secret, returned only inside the
    /// fragment of the page's address. A new pairing ends the old one.
    ///
    /// # Errors
    ///
    /// When the switch is off or no secret can be made.
    pub fn pair(&self) -> Result<String, GardenError> {
        if !self.is_on() {
            return Err(GardenError::Start {
                detail: "the switch is off".into(),
            });
        }
        let secret = self
            .shared
            .session
            .blocking_lock()
            .pair()
            .map_err(storage)?;
        Ok(format!("{PAIRED_URL}{secret}"))
    }

    /// One step of the testnet duty and of a pending garden join; the app's
    /// service calls it every minute while the switch is on. The status code
    /// the notification shows.
    pub fn tick(&self) -> String {
        let shared = self.shared.clone();
        let shared_after = shared.clone();
        // A node that stopped on its own is started again.
        {
            let mut inner = shared.inner.blocking_lock();
            if inner.device.switch_on {
                let _ = inner.reconcile();
            }
        }
        let (status, stop_testnet) = self.runtime.block_on(async move {
            let mut guard = shared.inner.lock().await;
            let inner = &mut *guard;
            if !inner.device.switch_on {
                return ("off".to_string(), false);
            }
            let serve = inner.device.testnet;
            let pending_exit = inner.device.testnet_exit_pending;
            let endpoints = inner.network.open();
            let keys = match inner.keys() {
                Ok(k) => k.clone_keys(),
                Err(_) => return ("error".to_string(), false),
            };
            let host = inner.host.clone();
            let mut io = testnet::NodeIo {
                node: inner.testnet.as_ref(),
                keys: &keys,
                chain_id: inner.network.chain_id,
                faucet: inner.network.faucet.as_deref(),
                host: host.as_deref(),
            };
            if !serve && !pending_exit {
                // Exiting was completed previously, or this phone never joined.
                // Keep the proved terminal state instead of polling a stopped node.
                inner.step = TestnetStep::Exited;
            } else {
                inner.step =
                    testnet::advance(&mut io, &mut inner.duty, endpoints, serve, now()).await;
            }
            if serve
                && !inner.device.testnet_joined
                && matches!(
                    inner.step,
                    TestnetStep::Registering
                        | TestnetStep::Validator
                        | TestnetStep::Suspended
                        | TestnetStep::Exiting
                )
            {
                let mut joined = inner.device.clone();
                joined.testnet_joined = true;
                if joined.save(&inner.data_dir).is_ok() {
                    inner.device = joined;
                }
            }
            let mut stop_testnet = false;
            if pending_exit && inner.step == TestnetStep::Exited {
                let mut stopped = inner.device.clone();
                stopped.testnet_joined = false;
                stopped.testnet_exit_pending = false;
                if stopped.save(&inner.data_dir).is_ok() {
                    inner.device = stopped;
                    stop_testnet = true;
                }
            }
            if let (Some(garden), Some(id)) = (inner.garden.as_ref(), inner.device.current.clone())
            {
                if let Ok(chain_id) = u64::from_str_radix(id.trim_start_matches("0x"), 16) {
                    let pending =
                        nodes::garden_dir(&inner.data_dir, chain_id).join("pending-join.txt");
                    if let Ok(record) = std::fs::read_to_string(&pending) {
                        if testnet::send_join(garden, &keys, chain_id, &record)
                            .await
                            .is_ok()
                        {
                            let _ = std::fs::remove_file(pending);
                        }
                    }
                }
            }
            (inner.step.code().to_string(), stop_testnet)
        });
        if stop_testnet {
            // Stopping a node calls its own runtime's block_on. Do this only
            // after the app runtime's block_on has returned.
            let mut inner = shared_after.inner.blocking_lock();
            let _ = inner.reconcile();
        }
        status
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "a-device-secret-held-by-the-keystore-0123";
    /// The definition this build ships: the public testnet is not open yet.
    const NO_TESTNET: &str = include_str!("../../android/app/src/main/assets/testnet.json");

    struct TestHost;
    impl AppHost for TestHost {
        fn authenticate(&self) {}
        fn get(&self, _url: String) -> host::HttpAnswer {
            host::HttpAnswer {
                status: 0,
                body: String::new(),
            }
        }
        fn post(&self, _url: String, _body: String) -> host::HttpAnswer {
            host::HttpAnswer {
                status: 0,
                body: String::new(),
            }
        }
    }

    #[test]
    fn garden_exit_pending_survives_reload_and_keeps_the_read_node() {
        let mut device = Device::fresh();
        device.testnet = false;
        device.testnet_joined = true;
        device.testnet_exit_pending = true;
        let encoded = serde_json::to_vec(&device).unwrap();
        let reloaded: Device = serde_json::from_slice(&encoded).unwrap();
        assert!(reloaded.testnet_joined);
        assert!(reloaded.testnet_exit_pending);
        assert!(testnet_wanted(&reloaded, true));
        assert!(!testnet_wanted(&reloaded, false));

        // Older device files acquire the new exit flag as false.
        let mut legacy = serde_json::to_value(Device::fresh()).unwrap();
        legacy
            .as_object_mut()
            .unwrap()
            .remove("testnet_exit_pending");
        legacy.as_object_mut().unwrap().remove("testnet_joined");
        let legacy: Device = serde_json::from_value(legacy).unwrap();
        assert!(!legacy.testnet_joined);
        assert!(!legacy.testnet_exit_pending);
    }

    #[test]
    fn garden_wallet_is_created_without_password() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        // No password is asked: the words are made with an empty one and
        // sealed under the phone's own secret.
        let words = wallet_words(&dir, SECRET)
            .ok()
            .map(|w| w.to_string())
            .unwrap_or_default();
        assert_eq!(words.split_whitespace().count(), 24);
        let again = wallet_words(&dir, SECRET)
            .ok()
            .map(|w| w.to_string())
            .unwrap_or_default();
        assert_eq!(words, again, "the same wallet on every start");
        let restored = budlum_wallet_core::wallet_v3::WalletV3::from_mnemonic(&words, "")
            .ok()
            .map(|w| w.mnemonic().to_string());
        assert_eq!(restored.as_deref(), Some(words.as_str()));
        // The file holds no plain words.
        let on_disk = std::fs::read_to_string(dir.join("wallet.sealed")).unwrap_or_default();
        assert!(!on_disk.contains(words.split_whitespace().next().unwrap_or("-")));
        assert!(wallet_words(&dir, "another-secret-that-is-long-enough-000").is_err());
    }

    #[test]
    fn garden_switch_off_serves_nothing() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let Ok(app) = GardenApp::new(
            dir.display().to_string(),
            SECRET.into(),
            "1.0.0".into(),
            NO_TESTNET.into(),
            Box::new(TestHost),
        ) else {
            panic!("app")
        };
        // Off: nothing listens.
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_err());
        assert!(app.pair().is_err(), "no pairing while off");
        assert!(app.switch_on().is_ok());
        assert!(app.is_on());
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_ok());
        let paired = app.pair().unwrap_or_default();
        assert!(paired.starts_with(PAIRED_URL));
        app.switch_off();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(!app.is_on());
        assert!(std::net::TcpStream::connect(("127.0.0.1", listener::PORT)).is_err());
        let inner = app.shared.inner.blocking_lock();
        assert!(inner.garden.is_none() && inner.testnet.is_none() && inner.listener.is_none());
        drop(inner);
        assert!(
            !app.start_on_boot(),
            "a phone switched off stays off after a reboot"
        );
    }

    #[test]
    fn garden_names_no_fixed_server() {
        // The build carries no testnet endpoint and no faucet until the
        // public testnet opens; gardens find peers from invites and mDNS.
        let def = NetworkDefinition::parse(NO_TESTNET).unwrap_or_default();
        assert_eq!(def.chain_id, 45261);
        assert!(def.bootnodes.is_empty() && def.faucet.is_none() && def.rpc.is_empty());
        for source in [
            include_str!("lib.rs"),
            include_str!("methods.rs"),
            include_str!("nodes.rs"),
            include_str!("rpc.rs"),
            include_str!("testnet.rs"),
            include_str!("device.rs"),
            include_str!("host.rs"),
        ] {
            for (at, _) in source.match_indices("://") {
                let tail = &source[at + 3..];
                let host: String = tail
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
                    .collect();
                assert!(
                    host == "budlum.com" || host == "127.0.0.1" || host.is_empty(),
                    "a fixed server: {host}"
                );
            }
        }
    }
}
