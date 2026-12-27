//! The secret the native half seals the wallet and the node key with. It is
//! made once and stays with the computer's own keeper of secrets; no password
//! is asked, and it is never written to a file. A computer without a keeper
//! does not open a garden: the app says so.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use zeroize::Zeroizing;

const SERVICE: &str = "com.budlum.garden";
const NAME: &str = "device";

/// The secret of this computer's user.
///
/// # Errors
///
/// When there is no keeper, it is locked, or what it holds is not ours.
pub fn device_secret() -> Result<Zeroizing<String>, String> {
    let entry = keyring::Entry::new(SERVICE, NAME).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(kept) => {
            let kept = Zeroizing::new(kept);
            whole(&kept)
                .then_some(kept)
                .ok_or_else(|| "the kept secret is not whole".to_string())
        }
        // Only where there is none: an error of the keeper must not end in a
        // new secret, which could not open the wallet that is there.
        Err(keyring::Error::NoEntry) => {
            let made = make()?;
            entry.set_password(&made).map_err(|e| e.to_string())?;
            Ok(made)
        }
        Err(e) => Err(e.to_string()),
    }
}

fn make() -> Result<Zeroizing<String>, String> {
    let mut bytes = Zeroizing::new([0u8; 32]);
    getrandom::fill(bytes.as_mut()).map_err(|e| e.to_string())?;
    Ok(Zeroizing::new(URL_SAFE_NO_PAD.encode(bytes.as_ref())))
}

fn whole(secret: &str) -> bool {
    URL_SAFE_NO_PAD
        .decode(secret)
        .is_ok_and(|bytes| bytes.len() == 32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_desktop_secret_is_32_random_bytes() {
        let (one, other) = (make(), make());
        assert!(one.as_ref().is_ok_and(|s| whole(s)));
        assert_ne!(one, other);
        assert!(!whole("short"));
    }

    /// Needs the computer's own keeper, so a workflow asks for it by name on
    /// a machine that is thrown away afterwards.
    #[test]
    #[ignore = "writes to the keeper of secrets of whoever runs it"]
    fn garden_desktop_secret_stays_with_the_computer() {
        let first = device_secret();
        assert!(first.is_ok(), "{first:?}");
        assert_eq!(first, device_secret());
    }
}
