//! What this phone keeps for itself: choices, the gardens it belongs to,
//! the members it blocked and the folders it uses as lists and pins. One
//! JSON file in the app's private directory; nothing of it goes to a chain.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// A garden this phone belongs to.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GardenEntry {
    /// The chain id, as `0x` and 16 hex digits.
    pub chain_id: String,
    /// The name its genesis carries.
    pub name: String,
    /// Its own directory under the data directory.
    pub dir: String,
    /// The folder NFT id an older build used as this phone's pins.
    #[serde(default)]
    pub pinned_folder: Option<u64>,
    /// Members this phone keeps on top, by address. Local only.
    #[serde(default)]
    pub pinned: BTreeSet<String>,
}

/// The device file.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct Device {
    /// Whether the switch is on; read by the boot receiver too.
    pub switch_on: bool,
    /// Start again after a reboot.
    pub start_on_boot: bool,
    /// Serve the testnet.
    pub testnet: bool,
    /// A finalized registration or pending registration was seen on this phone.
    /// It distinguishes a never-opened testnet from a real exit to reconcile.
    #[serde(default)]
    pub testnet_joined: bool,
    /// Keep the testnet node available until the guarded exit has proved all
    /// shares and bond are released; survives service/process restarts.
    #[serde(default)]
    pub testnet_exit_pending: bool,
    /// The space given to storage, in bytes.
    pub quota_bytes: u64,
    /// Gardens, by chain id.
    pub gardens: BTreeMap<String, GardenEntry>,
    /// The garden the page opened last.
    pub current: Option<String>,
    /// Members this phone blocked, by address. Local only.
    pub blocked: BTreeSet<String>,
    /// When to ask the faucet again, if it asked to wait.
    pub faucet_retry_at: Option<u64>,
    /// Serve storage only on an unmetered network.
    #[serde(default = "yes")]
    pub wifi_only: bool,
    /// This phone's own marks on chats, by session.
    #[serde(default)]
    pub chats: BTreeMap<String, ChatMarks>,
    /// The browsers paired with this phone, by the short name of their key.
    #[serde(default)]
    pub browsers: BTreeMap<String, Browser>,
}

fn yes() -> bool {
    true
}

/// What this phone notes about one chat.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct ChatMarks {
    /// Muted until this time, in seconds; 0 when not muted, `u64::MAX` until unmuted.
    pub muted_until: u64,
    /// Marked unread by the user.
    pub unread: bool,
    /// How many of the others' messages were read here.
    #[serde(default)]
    pub read: u64,
}

/// A browser this phone knows again: its own key signs a challenge, so the
/// page opens the garden without pairing a second time.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct Browser {
    /// Its P-256 public key, uncompressed, as hex.
    pub key: String,
    /// What it calls itself.
    pub name: String,
    /// When it was paired, in seconds.
    pub since: u64,
}

impl Device {
    /// A new phone: switch off, start on boot, serve the testnet, 512 MiB.
    #[must_use]
    pub fn fresh() -> Self {
        Self {
            start_on_boot: true,
            testnet: true,
            quota_bytes: 512 << 20,
            wifi_only: true,
            ..Self::default()
        }
    }

    /// The file under `data_dir`.
    #[must_use]
    pub fn path(data_dir: &Path) -> PathBuf {
        data_dir.join("device.json")
    }

    /// Read the file, or a fresh device when there is none.
    #[must_use]
    pub fn load(data_dir: &Path) -> Self {
        std::fs::read(Self::path(data_dir))
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_else(Self::fresh)
    }

    /// Write the file atomically: a temporary file, then a rename.
    pub fn save(&self, data_dir: &Path) -> std::io::Result<()> {
        let path = Self::path(data_dir);
        let tmp = path.with_extension("json.tmp");
        std::fs::write(
            &tmp,
            serde_json::to_vec_pretty(self).map_err(std::io::Error::other)?,
        )?;
        std::fs::rename(tmp, path)
    }

    /// Forget a garden this phone left and remove its directory: chain,
    /// shares, sessions and keys of that garden go with it.
    pub fn wipe_garden(&mut self, data_dir: &Path, chain_id: &str) -> std::io::Result<()> {
        if let Some(entry) = self.gardens.remove(chain_id) {
            let dir = data_dir.join(&entry.dir);
            // Only a directory under the data directory is removed.
            if dir.starts_with(data_dir) && dir != data_dir && dir.exists() {
                std::fs::remove_dir_all(dir)?;
            }
        }
        if self.current.as_deref() == Some(chain_id) {
            self.current = None;
        }
        self.save(data_dir)
    }
}
