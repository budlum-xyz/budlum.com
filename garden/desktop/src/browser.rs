//! Opening the user's page, in a browser that can reach the app.
//!
//! The page is served over HTTPS and talks to `http://127.0.0.1`. Chrome,
//! Edge, Firefox and their kin allow that; Safari does not, whatever the page
//! or the app say. So where Safari is the default on a Mac, the page opens in
//! another browser that is installed, and where there is none the app says
//! what is missing.

/// What a link asks for: an invite the page is to open with, and the digest of
/// the page that pressed it, which stays where it is. Both are only names, and
/// nothing else goes into the address.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct With {
    /// An invite somebody pressed on.
    pub invite: Option<String>,
    /// The page that waits in its own tab, in whichever browser it is.
    pub page: Option<String>,
}

impl With {
    /// What `budlum-garden://pair?invite=...&page=...` says, as far as it is
    /// whole.
    pub fn of(link: &url::Url) -> Self {
        let plain = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
        let said = |of: &str| {
            let found = link.query_pairs().find(|(name, _)| name == of);
            found.map(|(_, text)| text.into_owned())
        };
        Self {
            invite: said("invite")
                .filter(|text| (14..=16384).contains(&text.len()) && text.chars().all(plain)),
            page: said("page").filter(|text| text.len() == 43 && text.chars().all(plain)),
        }
    }

    fn part(&self) -> String {
        self.invite
            .as_ref()
            .map(|invite| format!("&invite={invite}"))
            .unwrap_or_default()
    }
}

/// Why the page did not open, as the window's words call it. A Mac always has
/// Safari, and no other system does.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wrong {
    /// Only Safari is there.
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
    fn garden_desktop_takes_only_names_from_a_link() {
        let of = |query: &str| {
            let link = url::Url::parse(&format!("budlum-garden://pair{query}"));
            link.map(|link| With::of(&link)).unwrap_or_default()
        };
        assert_eq!(
            of("?invite=7KQ2-M9XF-3TPA").part(),
            "&invite=7KQ2-M9XF-3TPA"
        );
        assert_eq!(of("?invite=7KQ2-M9XF-3TPA%26paired=x"), With::default());
        assert_eq!(of("?invite=short"), With::default());
        assert_eq!(
            of(&format!("?invite={}", "a".repeat(16385))),
            With::default()
        );
        assert_eq!(of(""), With::default());
        // The page that waits is a digest, and stands in no address.
        let digest = "Zm9v".repeat(10) + "Zm8";
        let both = of(&format!("?invite=7KQ2-M9XF-3TPA&page={digest}"));
        assert_eq!(both.page.as_deref(), Some(&*digest));
        assert_eq!(both.part(), "&invite=7KQ2-M9XF-3TPA");
        assert_eq!(of("?page=another").page, None);
    }
}
