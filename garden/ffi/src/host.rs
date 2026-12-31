//! What the native half asks of the Android app around it: the system
//! confirmation (fingerprint or screen lock), HTTPS to the faucet, and the
//! testnet's network definition, which ships as a file inside the APK.

use serde::Deserialize;

use crate::yes::Deed;

/// One HTTPS answer.
#[derive(Debug, Clone, uniffi::Record)]
pub struct HttpAnswer {
    /// The status code; 0 when no answer came.
    pub status: u16,
    /// The body, as text.
    pub body: String,
}

/// The app around the native half.
#[uniffi::export(callback_interface)]
pub trait AppHost: Send + Sync {
    /// Say on the phone that `deed` waits for the user, whatever is on its
    /// screen now. From there the way leads to Android's own confirmation
    /// window (fingerprint or screen lock), and the app calls
    /// `GardenApp::authenticated` when the user has confirmed.
    fn authenticate(&self, deed: Deed);
    /// Nothing waits for the user any longer.
    fn settled(&self);
    /// An HTTPS GET. The app refuses any address that is not `https://`.
    fn get(&self, url: String) -> HttpAnswer;
    /// An HTTPS POST of a JSON body.
    fn post(&self, url: String, body: String) -> HttpAnswer;
    /// Tell the user of a message or a call while no page is open. `who` is
    /// the address of whoever it is from, `from` what they are called, `kind`
    /// is `text`, `voice`, `image`, `file`, `call` or, where this app cannot
    /// open it, `later`, and `text` is the start of a text message.
    fn notify(&self, session: String, who: String, from: String, kind: String, text: String);
    /// Listen for the phones on the same Wi-Fi from now on, or stop. A phone
    /// that listens hears whatever anybody there says to everybody, and wakes
    /// for all of it: it does so only while somebody may be met that way.
    fn near(&self, listens: bool);
}

/// What the app shows of itself.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct Shown {
    /// The look the user chose on the page, `light-96`; empty when none is.
    pub look: String,
    /// The user's own address, from which their flower follows; empty while
    /// no garden runs.
    pub me: String,
    /// How many people are here now, the user among them and each once.
    pub here: u32,
    /// The groups this phone is in, and Budlum itself behind them.
    pub groups: Vec<Group>,
}

/// One of the groups the app shows.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct Group {
    /// Its chain id, or [`BUDLUM`].
    pub id: String,
    /// What it is called.
    pub name: String,
    /// Whether this phone is one of its validators.
    pub validates: bool,
}

/// What the app calls Budlum's own network among the groups.
pub const BUDLUM: &str = "budlum";

/// The testnet as the APK describes it. No value is written in code: an
/// empty list of peers means the public testnet has not opened, and the app
/// then says so.
#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
pub struct NetworkDefinition {
    /// The testnet's chain id.
    pub chain_id: u64,
    /// The genesis hash, hex.
    #[serde(default)]
    pub genesis_hash: String,
    /// The trusted checkpoint the light client starts from, hex.
    #[serde(default)]
    pub checkpoint: String,
    /// Bootnode multiaddrs.
    #[serde(default)]
    pub bootnodes: Vec<String>,
    /// The faucet's base address, `https://` only.
    #[serde(default)]
    pub faucet: Option<String>,
    /// Public RPC addresses, `https://` only.
    #[serde(default)]
    pub rpc: Vec<String>,
}

impl NetworkDefinition {
    /// Read the definition, refusing anything but HTTPS addresses.
    ///
    /// # Errors
    ///
    /// When the text is not a definition, or names a plain HTTP address.
    pub fn parse(text: &str) -> Result<Self, String> {
        let def: Self =
            serde_json::from_str(text).map_err(|e| format!("network definition: {e}"))?;
        for url in def.faucet.iter().chain(def.rpc.iter()) {
            if !url.starts_with("https://") {
                return Err(format!("network definition: {url} is not https"));
            }
        }
        Ok(def)
    }

    /// Whether the public testnet is open to this build.
    #[must_use]
    pub fn open(&self) -> bool {
        !self.bootnodes.is_empty()
    }
}

/// What a faucet answer means for the duty.
#[must_use]
pub fn faucet_wait(answer: &HttpAnswer) -> Option<u64> {
    if answer.status != 429 {
        return None;
    }
    // The faucet names the wait in seconds when it knows it; a day otherwise.
    let digits: String = answer
        .body
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(char::is_ascii_digit)
        .collect();
    Some(digits.parse().unwrap_or(24 * 60 * 60))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_network_definition_names_only_https() {
        assert!(
            NetworkDefinition::parse(r#"{"chain_id":45261,"faucet":"http://127.0.0.1"}"#).is_err()
        );
        let def = NetworkDefinition::parse(r#"{"chain_id":45261}"#).unwrap_or_default();
        assert_eq!(def.chain_id, 45261);
        assert!(!def.open(), "no peers: the testnet has not opened");
    }

    #[test]
    fn garden_faucet_answer_limit_is_a_wait() {
        assert_eq!(
            faucet_wait(&HttpAnswer {
                status: 429,
                body: "retry in 3600 seconds".into()
            }),
            Some(3600)
        );
        assert_eq!(
            faucet_wait(&HttpAnswer {
                status: 429,
                body: "busy".into()
            }),
            Some(86400)
        );
        assert_eq!(
            faucet_wait(&HttpAnswer {
                status: 200,
                body: String::new()
            }),
            None
        );
    }
}
