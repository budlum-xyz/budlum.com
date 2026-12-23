//! What the native half asks of the Android app around it: the system
//! confirmation (fingerprint or screen lock), HTTPS to the faucet, and the
//! testnet's network definition, which ships as a file inside the APK.

use serde::Deserialize;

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
    /// Ask Android's own confirmation window (fingerprint or screen lock).
    /// The app later calls `GardenApp::authenticated` when the user confirms.
    fn authenticate(&self);
    /// An HTTPS GET. The app refuses any address that is not `https://`.
    fn get(&self, url: String) -> HttpAnswer;
    /// An HTTPS POST of a JSON body.
    fn post(&self, url: String, body: String) -> HttpAnswer;
    /// Tell the user of a message or a call while no page is open. `kind` is
    /// `text`, `voice`, `image`, `file` or `call`; `text` is the start of a
    /// text message.
    fn notify(&self, session: String, from: String, kind: String, text: String);
}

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
