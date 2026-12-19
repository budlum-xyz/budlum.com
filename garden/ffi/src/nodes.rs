//! The nodes this phone runs: the testnet node, and one node per garden.
//! Each runs in this process on its own runtime, with its RPC on the
//! loopback address behind a key made fresh at every start, so no other app
//! on the phone can use it.

use std::path::{Path, PathBuf};
use std::time::Duration;

use budlum_core::node_entry::NodeHandle;

use crate::rpc::Rpc;

/// The first port of the testnet node; a garden's block follows.
pub const TESTNET_PORTS: u16 = 47620;
/// The first port of the first garden's block.
pub const GARDEN_PORTS: u16 = 47630;
/// Ports per node: p2p, rpc, operator rpc, metrics.
pub const PORTS_PER_NODE: u16 = 4;
/// How long a node has to flush its storage when it stops.
pub const STOP_GRACE: Duration = Duration::from_secs(10);

/// Which network a node serves.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Network {
    /// The public testnet.
    Testnet,
    /// A garden, by chain id, from its genesis file.
    Garden {
        chain_id: u64,
        genesis_file: PathBuf,
    },
}

/// Everything a node is started with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Spec {
    /// The network.
    pub network: Network,
    /// The node's own directory.
    pub dir: PathBuf,
    /// The first of its four ports.
    pub first_port: u16,
    /// Peers to dial first: bootnodes, or the peers an invite named.
    pub peers: Vec<String>,
    /// The sealed key file of this phone.
    pub key_file: PathBuf,
    /// The name of the environment variable holding this start's RPC key.
    pub key_env: String,
    /// Addresses whose party sessions this node refuses: the members this
    /// phone blocked. Nobody else is affected.
    pub deny: Vec<String>,
}

impl Spec {
    /// The p2p port.
    #[must_use]
    pub fn p2p_port(&self) -> u16 {
        self.first_port
    }
    /// The public RPC port (loopback, key required).
    #[must_use]
    pub fn rpc_port(&self) -> u16 {
        self.first_port + 1
    }
    /// The operator RPC port (loopback, key required).
    #[must_use]
    pub fn operator_port(&self) -> u16 {
        self.first_port + 2
    }
    /// The metrics port (loopback).
    #[must_use]
    pub fn metrics_port(&self) -> u16 {
        self.first_port + 3
    }

    /// The command line the node starts with. The first item is the
    /// program name, as the node expects.
    #[must_use]
    pub fn args(&self) -> Vec<String> {
        let dir = self.dir.display().to_string();
        let mut args = vec![
            "budlum-core".to_string(),
            "--config".into(),
            self.dir.join("node.toml").display().to_string(),
            "--data-dir".into(),
            dir,
            "--port".into(),
            self.p2p_port().to_string(),
            "--rpc-host".into(),
            "127.0.0.1".into(),
            "--rpc-port".into(),
            self.rpc_port().to_string(),
            "--metrics-port".into(),
            self.metrics_port().to_string(),
            "--validator-key-file".into(),
            self.key_file.display().to_string(),
            "--role".into(),
            "validator".into(),
            "--mobile-mode".into(),
        ];
        match &self.network {
            Network::Testnet => {
                args.extend(["--network".into(), "testnet".into()]);
            }
            Network::Garden {
                chain_id,
                genesis_file,
            } => {
                args.extend([
                    "--network".into(),
                    "devnet".into(),
                    "--consensus".into(),
                    "poa".into(),
                    "--chain-id".into(),
                    chain_id.to_string(),
                    "--genesis-file".into(),
                    genesis_file.display().to_string(),
                    // Gardens find each other on one Wi-Fi without a server.
                    "--mdns-enabled".into(),
                    "true".into(),
                ]);
            }
        }
        // The node takes one bootstrap address and one address to dial;
        // the rest are found through them.
        if let Some(first) = self.peers.first() {
            args.extend(["--bootstrap".into(), first.clone()]);
        }
        if let Some(second) = self.peers.get(1) {
            args.extend(["--dial".into(), second.clone()]);
        }
        args
    }

    /// The config file: both RPC listeners on loopback, both behind the key.
    #[must_use]
    pub fn config(&self) -> String {
        format!(
            "[rpc]\nenabled = true\npublic_listener = \"127.0.0.1:{rpc}\"\noperator_listener = \"127.0.0.1:{op}\"\nauth_required = true\noperator_auth_required = true\napi_key_env = \"{env}\"\n\n[metrics]\nlistener = \"127.0.0.1:{metrics}\"\n",
            rpc = self.rpc_port(),
            op = self.operator_port(),
            env = self.key_env,
            metrics = self.metrics_port(),
        ) + &self.party_section()
    }

    /// The `[party]` section: the node's own deny list.
    fn party_section(&self) -> String {
        if self.deny.is_empty() {
            return String::new();
        }
        let list: Vec<String> = self
            .deny
            .iter()
            .filter(|a| {
                a.trim_start_matches("0x")
                    .chars()
                    .all(|c| c.is_ascii_hexdigit())
            })
            .map(|a| format!("\"{a}\""))
            .collect();
        format!("\n[party]\ndeny = [{}]\n", list.join(", "))
    }
}

/// A random key, as 64 hex digits.
///
/// # Errors
///
/// When the system has no randomness to give.
pub fn fresh_key() -> Result<String, String> {
    let mut bytes = zeroize::Zeroizing::new([0u8; 32]);
    getrandom::fill(bytes.as_mut()).map_err(|e| format!("randomness: {e}"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// A running node and its two RPC clients.
pub struct Running {
    handle: Option<NodeHandle>,
    /// The public RPC.
    pub rpc: Rpc,
    /// The operator RPC (party sessions and the node's own state).
    pub operator: Rpc,
    /// The spec it started from.
    pub spec: Spec,
}

impl Running {
    /// Whether the node still runs.
    #[must_use]
    pub fn is_running(&self) -> bool {
        self.handle.as_ref().is_some_and(NodeHandle::is_running)
    }

    /// Stop it and wait for its storage to flush.
    pub fn stop(&mut self) {
        if let Some(handle) = self.handle.take() {
            let _ = handle.stop(STOP_GRACE);
        }
        std::env::remove_var(&self.spec.key_env);
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Write the config, set the key and start the node.
///
/// # Errors
///
/// When the directory or config cannot be written or the runtime cannot be
/// built.
pub fn start(spec: Spec) -> Result<Running, String> {
    std::fs::create_dir_all(&spec.dir).map_err(|e| format!("{}: {e}", spec.dir.display()))?;
    std::fs::write(spec.dir.join("node.toml"), spec.config())
        .map_err(|e| format!("config: {e}"))?;
    let key = fresh_key()?;
    std::env::set_var(&spec.key_env, &key);
    let handle = NodeHandle::start(spec.args()).map_err(|e| format!("start: {e}"))?;
    Ok(Running {
        handle: Some(handle),
        rpc: Rpc::new(spec.rpc_port(), key.clone()),
        operator: Rpc::new(spec.operator_port(), key),
        spec,
    })
}

/// The directory of the garden `chain_id` under `data_dir`.
#[must_use]
pub fn garden_dir(data_dir: &Path, chain_id: u64) -> PathBuf {
    data_dir.join("gardens").join(format!("{chain_id:016x}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(network: Network, first_port: u16) -> Spec {
        Spec {
            network,
            dir: PathBuf::from("/data/n"),
            first_port,
            peers: Vec::new(),
            key_file: PathBuf::from("/data/key"),
            key_env: "K".into(),
            deny: Vec::new(),
        }
    }

    #[test]
    fn garden_and_testnet_run_together() {
        let testnet = spec(Network::Testnet, TESTNET_PORTS);
        let garden = spec(
            Network::Garden {
                chain_id: 0x4741_0000_0000_0001,
                genesis_file: PathBuf::from("/data/g.json"),
            },
            GARDEN_PORTS,
        );
        // No port is shared: the two nodes run side by side in one process.
        let a = [
            testnet.p2p_port(),
            testnet.rpc_port(),
            testnet.operator_port(),
            testnet.metrics_port(),
        ];
        let b = [
            garden.p2p_port(),
            garden.rpc_port(),
            garden.operator_port(),
            garden.metrics_port(),
        ];
        assert!(a.iter().all(|p| !b.contains(p)));
        // Each serves its own chain: the testnet node is on testnet, the
        // garden node on the garden chain with the PoA engine.
        let ta = testnet.args();
        let ga = garden.args();
        assert!(ta
            .windows(2)
            .any(|w| w[0] == "--network" && w[1] == "testnet"));
        assert!(!ta.iter().any(|a| a == "--chain-id"));
        assert!(ga
            .windows(2)
            .any(|w| w[0] == "--chain-id" && w[1] == (0x4741_0000_0000_0001u64).to_string()));
        assert!(ga
            .windows(2)
            .any(|w| w[0] == "--consensus" && w[1] == "poa"));
        // Same phone key on both: one wallet, two networks.
        let key = |args: &[String]| {
            args.windows(2)
                .find(|w| w[0] == "--validator-key-file")
                .map(|w| w[1].clone())
        };
        assert_eq!(key(&ta), key(&ga));
    }

    #[test]
    fn garden_node_rpc_is_loopback_and_keyed() {
        let s = spec(Network::Testnet, TESTNET_PORTS);
        let config = s.config();
        assert!(config.contains("auth_required = true"));
        assert!(config.contains("operator_auth_required = true"));
        for line in config.lines().filter(|l| l.contains("listener")) {
            assert!(line.contains("\"127.0.0.1:"), "{line}");
        }
        assert_eq!(fresh_key().map(|k| k.len()).ok(), Some(64));
    }
}
