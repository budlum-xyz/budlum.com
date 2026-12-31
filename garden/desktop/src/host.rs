//! What the native half asks of the computer: the user's yes, a notification
//! and HTTPS.

use std::io::Read as _;
use std::time::Duration;

use budlum_garden_ffi::host::{AppHost, HttpAnswer};
use budlum_garden_ffi::yes::Deed;
use tauri::{AppHandle, Emitter as _, Manager as _};
use tauri_plugin_notification::NotificationExt as _;

use crate::Desk;

const TIMEOUT: Duration = Duration::from_secs(15);
const MOST: u64 = 64 * 1024;

/// The computer around the native half.
pub struct Host(pub AppHandle);

impl AppHost for Host {
    /// Something waits for the user: they pressed for it on the page a moment
    /// ago, and the window that asks comes over it.
    fn authenticate(&self, _deed: Deed) {
        let _ = self.0.emit("changed", ());
        crate::show(&self.0);
    }

    fn settled(&self) {
        let _ = self.0.emit("changed", ());
    }

    fn notify(&self, _session: String, _who: String, from: String, kind: String, text: String) {
        let words = &self.0.state::<Desk>().words;
        let body = match kind.as_str() {
            "text" => text,
            "voice" | "image" | "call" | "later" => {
                words.say(&format!("message.{kind}")).to_string()
            }
            _ => words.say("message.file").to_string(),
        };
        let _ = self
            .0
            .notification()
            .builder()
            .title(from)
            .body(body)
            .show();
    }

    /// A computer hears what is said to everybody in any case.
    fn near(&self, _listens: bool) {}

    fn get(&self, url: String) -> HttpAnswer {
        ask(&url, None)
    }

    fn post(&self, url: String, body: String) -> HttpAnswer {
        ask(&url, Some(&body))
    }
}

/// HTTPS only: the testnet's faucet and nothing else, never in clear text.
fn ask(url: &str, body: Option<&str>) -> HttpAnswer {
    let nothing = HttpAnswer {
        status: 0,
        body: String::new(),
    };
    if !url.starts_with("https://") {
        return nothing;
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(TIMEOUT))
        .https_only(true)
        .max_redirects(0)
        .http_status_as_error(false)
        .build()
        .into();
    let answer = match body {
        Some(body) => agent
            .post(url)
            .header("Content-Type", "application/json")
            .send(body),
        None => agent.get(url).call(),
    };
    let Ok(answer) = answer else { return nothing };
    let status = answer.status().as_u16();
    let mut text = Vec::new();
    let _ = answer
        .into_body()
        .into_reader()
        .take(MOST)
        .read_to_end(&mut text);
    HttpAnswer {
        status,
        body: String::from_utf8_lossy(&text).into_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_desktop_asks_nobody_in_clear_text() {
        assert_eq!(ask("http://127.0.0.1:1/", None).status, 0);
        assert_eq!(ask("file:///etc/hostname", None).status, 0);
    }
}
