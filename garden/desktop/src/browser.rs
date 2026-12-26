//! Opening the user's page, in a browser that can reach the app.
//!
//! The page is served over HTTPS and talks to `http://127.0.0.1`. Chrome,
//! Edge, Firefox and their kin allow that; Safari does not, whatever the page
//! or the app say. So where Safari is the default on a Mac, the page opens in
//! another browser that is installed, and where there is none the app says
//! what is missing.

/// What a page may be opened with: a chat of the user's, or an invite. Both
/// are only names to the page, and nothing else goes into the address.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum With {
    /// An invite somebody pressed on.
    Invite(String),
}

impl With {
    /// The invite of `budlum-garden://pair?invite=...`, if it is one.
    pub fn invite(text: &str) -> Option<Self> {
        let plain = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
        let fits = (14..=16384).contains(&text.len()) && text.chars().all(plain);
        fits.then(|| Self::Invite(text.to_string()))
    }

    fn part(&self) -> String {
        match self {
            Self::Invite(invite) => format!("&invite={invite}"),
        }
    }
}

/// Why the page did not open, as the window's words call it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wrong {
    /// Only Safari is there. No other system has one.
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    Safari,
    /// No browser took it.
    None,
}

impl Wrong {
    /// Its name among the words.
    pub fn key(self) -> &'static str {
        match self {
            Self::Safari => "browser",
            Self::None => "browser.none",
        }
    }
}

/// Open the paired page.
///
/// # Errors
///
/// When no browser that can reach the app took it.
pub fn open(paired: &str, with: Option<&With>) -> Result<(), Wrong> {
    let url = format!("{paired}{}", with.map(With::part).unwrap_or_default());
    #[cfg(target_os = "macos")]
    return mac::open(&url);
    #[cfg(not(target_os = "macos"))]
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|_| Wrong::None)
}

/// Browsers that let the page reach the app, by what macOS calls them.
#[cfg(any(target_os = "macos", test))]
const REACH: &[&str] = &[
    "com.google.Chrome",
    "org.mozilla.firefox",
    "com.microsoft.edgemac",
    "com.brave.Browser",
    "company.thebrowser.Browser",
    "com.vivaldi.Vivaldi",
    "com.operasoftware.Opera",
    "org.chromium.Chromium",
];

/// The default browser in what macOS keeps of who opens what. Where nobody
/// chose one it is Safari, and then there is no entry.
#[cfg(any(target_os = "macos", test))]
fn default_in(handlers: &serde_json::Value) -> Option<String> {
    handlers
        .as_array()?
        .iter()
        .find(|one| one["LSHandlerURLScheme"] == "https")
        .and_then(|one| one["LSHandlerRoleAll"].as_str())
        .map(str::to_string)
}

/// In which order browsers are tried: the user's own first, never Safari.
#[cfg(any(target_os = "macos", test))]
fn order(default: Option<&str>) -> Vec<String> {
    let safari = |id: &str| id.to_ascii_lowercase().starts_with("com.apple.safari");
    let mut all: Vec<String> = default
        .filter(|id| !safari(id))
        .map(str::to_string)
        .into_iter()
        .collect();
    for id in REACH {
        if !all.iter().any(|one| one.eq_ignore_ascii_case(id)) {
            all.push((*id).to_string());
        }
    }
    all
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{default_in, order, Wrong};
    use std::process::{Command, Stdio};

    fn default() -> Option<String> {
        let home = std::env::var_os("HOME")?;
        let kept = std::path::Path::new(&home).join(
            "Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist",
        );
        let said = Command::new("/usr/bin/plutil")
            .args(["-extract", "LSHandlers", "json", "-o", "-"])
            .arg(kept)
            .output()
            .ok()?;
        default_in(&serde_json::from_slice(&said.stdout).ok()?)
    }

    pub fn open(url: &str) -> Result<(), Wrong> {
        for id in order(default().as_deref()) {
            let took = Command::new("/usr/bin/open")
                .args(["-b", &id, url])
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|status| status.success());
            if took {
                return Ok(());
            }
        }
        Err(Wrong::Safari)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_desktop_never_opens_the_page_in_safari() {
        assert!(!order(Some("com.apple.Safari")).contains(&"com.apple.Safari".to_string()));
        assert!(!order(Some("com.apple.safaritechnologypreview"))
            .iter()
            .any(|id| id.contains("safari")));
        // The user's own comes first, and once.
        let own = order(Some("org.mozilla.Firefox"));
        assert_eq!(own.first().map(String::as_str), Some("org.mozilla.Firefox"));
        assert_eq!(own.len(), REACH.len());
        assert_eq!(order(None).len(), REACH.len());
    }

    #[test]
    fn garden_desktop_finds_the_default_browser_of_a_mac() {
        let kept = serde_json::json!([
            { "LSHandlerContentType": "public.html", "LSHandlerRoleAll": "com.apple.safari" },
            { "LSHandlerURLScheme": "https", "LSHandlerRoleAll": "org.mozilla.firefox" },
        ]);
        assert_eq!(default_in(&kept).as_deref(), Some("org.mozilla.firefox"));
        assert_eq!(default_in(&serde_json::json!([])), None);
        assert_eq!(default_in(&serde_json::json!({})), None);
    }

    #[test]
    fn garden_desktop_takes_only_an_invite_from_a_link() {
        assert_eq!(
            With::invite("7KQ2-M9XF-3TPA").map(|w| w.part()),
            Some("&invite=7KQ2-M9XF-3TPA".to_string())
        );
        assert_eq!(With::invite("7KQ2-M9XF-3TPA&paired=x"), None);
        assert_eq!(With::invite("short"), None);
        assert_eq!(With::invite(&"a".repeat(16385)), None);
    }
}
