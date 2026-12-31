//! What this phone keeps for itself: choices, the gardens it belongs to, the
//! members it blocked, what it calls them and its marks on chats. One JSON
//! file in the app's private directory; nothing of it goes to a chain.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::code::Given;

/// How many gardens a phone validates at once.
pub const MOST_KEPT: usize = 4;

/// A garden this phone belongs to.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GardenEntry {
    /// The chain id, as `0x` and 16 hex digits.
    pub chain_id: String,
    /// The name its genesis carries.
    pub name: String,
    /// Its own directory under the data directory.
    pub dir: String,
    /// Whether this phone validates it, whichever garden the page has open.
    #[serde(default)]
    pub serve: bool,
    /// Which block of ports its node has. It keeps that one, so the others
    /// find it again where it was.
    #[serde(default)]
    pub seat: Option<u16>,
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
    /// Rest while the phone is on a metered network.
    #[serde(default)]
    pub wifi_only: bool,
    /// The garden works on every network since 1.1. Until then a phone rested
    /// on mobile data without its user having chosen that.
    #[serde(default)]
    pub everywhere: bool,
    /// This phone's own marks on chats, by session.
    #[serde(default)]
    pub chats: BTreeMap<String, ChatMarks>,
    /// What this user calls the others, by address. Local only.
    #[serde(default)]
    pub nicks: BTreeMap<String, String>,
    /// The short code of each garden's newest invite, by chain id.
    #[serde(default)]
    pub codes: BTreeMap<String, Given>,
    /// How the page looks and speaks: it keeps nothing of its own.
    #[serde(default)]
    pub theme: Option<String>,
    /// See `theme`.
    #[serde(default)]
    pub language: Option<String>,
}

/// What this phone notes about one chat.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct ChatMarks {
    /// Muted until this time, in seconds; 0 when not muted, `u64::MAX` until unmuted.
    pub muted_until: u64,
    /// Marked unread by the user.
    pub unread: bool,
    /// Kept above the others by the user.
    #[serde(default)]
    pub pinned: bool,
    /// How many of the others' messages were read here, as versions before
    /// noted it: `seen` says it once the chat was looked at with this one.
    #[serde(default)]
    pub read: u64,
    /// How far what each of the others said was seen here.
    #[serde(default)]
    pub seen: Seen,
}

/// The first place that was not seen yet in the chain of each of the others,
/// by the session and whose chain it is. Unlike a number of messages it stays
/// right when some of them are taken back or the chat is emptied.
pub type Seen = BTreeMap<String, u64>;

impl ChatMarks {
    /// Whether all of `seen` was seen here, and nobody marked it unread.
    #[must_use]
    pub fn covers(&self, seen: &Seen) -> bool {
        let covered = |(chain, upto): (&String, &u64)| self.seen.get(chain) >= Some(upto);
        !self.unread && seen.iter().all(covered)
    }

    /// It was looked at, up to there.
    pub fn look(&mut self, seen: &Seen) {
        for (chain, upto) in seen {
            let known = self.seen.entry(chain.clone()).or_default();
            *known = (*known).max(*upto);
        }
        self.unread = false;
    }
}

impl Device {
    /// The names of the chat called `name`, as far as they were noted when it
    /// was looked at: its garden rests, and nobody else can say them.
    #[must_use]
    pub fn chat_names(&self, name: &str) -> Vec<String> {
        let mut names = vec![name.to_string()];
        if let Some(mine) = self.chats.get(name) {
            let one = |m: &ChatMarks| m.seen.keys().any(|chain| mine.seen.contains_key(chain));
            // What is said to a whole garden is noted under a shorter name.
            let chats = self.chats.iter().filter(|(id, _)| id.len() == name.len());
            let others = chats.filter(|(id, m)| *id != name && one(m));
            names.extend(others.map(|(id, _)| id.clone()));
        }
        names
    }

    /// A new phone: switch off, start on boot, serve the testnet, 512 MiB.
    #[must_use]
    pub fn fresh() -> Self {
        Self {
            start_on_boot: true,
            testnet: true,
            quota_bytes: 512 << 20,
            everywhere: true,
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
        let mut device: Self = std::fs::read(Self::path(data_dir))
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_else(Self::fresh);
        if !device.everywhere {
            device.everywhere = true;
            device.wifi_only = false;
        }
        device.take_seats();
        device
    }

    /// Until 1.2 one garden ran at a time, the open one, and every garden had
    /// the same ports: the open one keeps them and is validated as before.
    fn take_seats(&mut self) {
        let mut waiting: Vec<String> = self.gardens.keys().cloned().collect();
        waiting.sort_by_key(|id| Some(id) != self.current.as_ref());
        for id in waiting {
            let seat = self.free_seat();
            let open = self.current.as_ref() == Some(&id);
            if let Some(garden) = self.gardens.get_mut(&id).filter(|g| g.seat.is_none()) {
                garden.seat = Some(seat);
                garden.serve |= open;
            }
        }
    }

    /// The first block of ports no garden has.
    #[must_use]
    pub fn free_seat(&self) -> u16 {
        (0..u16::MAX)
            .find(|seat| self.gardens.values().all(|g| g.seat != Some(*seat)))
            .unwrap_or_default()
    }

    /// Whether one more garden can be validated here.
    #[must_use]
    pub fn has_room(&self) -> bool {
        self.gardens.values().filter(|g| g.serve).count() < MOST_KEPT
    }

    /// The gardens whose nodes run here: the open one, and those this phone
    /// validates beside it.
    #[must_use]
    pub fn kept(&self) -> Vec<&GardenEntry> {
        let open = self.current.as_ref().and_then(|id| self.gardens.get(id));
        let others = self
            .gardens
            .values()
            .filter(|g| g.serve && self.current.as_ref() != Some(&g.chain_id));
        open.into_iter().chain(others.take(MOST_KEPT)).collect()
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
        self.codes.remove(chain_id);
        self.chats.remove(chain_id);
        if self.current.as_deref() == Some(chain_id) {
            self.current = None;
        }
        self.save(data_dir)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn garden(id: &str) -> GardenEntry {
        GardenEntry {
            chain_id: id.into(),
            name: id.into(),
            dir: format!("gardens/{id}"),
            serve: false,
            seat: None,
        }
    }

    #[test]
    fn garden_a_chat_is_known_by_all_its_names_while_its_garden_rests() {
        let mut device = Device::fresh();
        let (one, other, alone) = ("0x11111", "0x22222", "0x33333");
        let seen: Seen = [(format!("{one}/0xbb"), 3)].into();
        for name in [one, other, "0x9"] {
            device.chats.entry(name.into()).or_default().look(&seen);
        }
        device.chats.entry(alone.into()).or_default().pinned = true;
        assert_eq!(device.chat_names(one), [one, other]);
        assert_eq!(device.chat_names(other), [other, one]);
        assert_eq!(device.chat_names(alone), [alone]);
        assert_eq!(device.chat_names("0x44444"), ["0x44444"]);
    }

    #[test]
    fn garden_the_open_one_keeps_the_ports_every_garden_had() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let mut before = Device::fresh();
        for id in ["0xa", "0xb", "0xc"] {
            before.gardens.insert(id.into(), garden(id));
        }
        before.current = Some("0xb".into());
        assert!(before.save(&dir).is_ok());
        let now = Device::load(&dir);
        let seat = |id: &str| now.gardens.get(id).and_then(|g| g.seat);
        assert_eq!(seat("0xb"), Some(0));
        assert_eq!((seat("0xa"), seat("0xc")), (Some(1), Some(2)));
        // Only the one that ran goes on running.
        let kept: Vec<&str> = now.kept().iter().map(|g| g.chain_id.as_str()).collect();
        assert_eq!(kept, ["0xb"]);
        assert_eq!(now.free_seat(), 3);
    }

    #[test]
    fn garden_validates_as_many_as_a_phone_carries() {
        let mut device = Device::fresh();
        for id in ["0xa", "0xb", "0xc", "0xd", "0xe", "0xf"] {
            device.gardens.insert(
                id.into(),
                GardenEntry {
                    serve: device.has_room(),
                    seat: Some(device.free_seat()),
                    ..garden(id)
                },
            );
        }
        assert!(!device.has_room());
        assert_eq!(device.kept().len(), MOST_KEPT);
        // One that is only looked at runs as long as it is open.
        device.current = Some("0xf".into());
        let kept: Vec<&str> = device.kept().iter().map(|g| g.chain_id.as_str()).collect();
        assert_eq!(kept, ["0xf", "0xa", "0xb", "0xc", "0xd"]);
    }
}
