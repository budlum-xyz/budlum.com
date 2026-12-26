//! What the app says, in the language of the computer. The window reads the
//! same two files.

use std::collections::BTreeMap;

/// The words of one language.
pub struct Words {
    /// Its short name, for the window.
    pub language: &'static str,
    all: BTreeMap<String, String>,
}

impl Words {
    /// Turkish where the computer speaks it, English everywhere else.
    pub fn of(locale: &str) -> Self {
        let (language, text) = if locale.to_ascii_lowercase().starts_with("tr") {
            ("tr", include_str!("../l10n/tr-TR/strings.json"))
        } else {
            ("en", include_str!("../l10n/en/strings.json"))
        };
        Self {
            language,
            all: serde_json::from_str(text).unwrap_or_default(),
        }
    }

    /// The word called `key`, or the key itself where there is none.
    pub fn say<'a>(&'a self, key: &'a str) -> &'a str {
        self.all.get(key).map_or(key, String::as_str)
    }

    /// How many are here.
    pub fn here(&self, count: u32) -> String {
        if count == 1 {
            return self.say("here.one").to_string();
        }
        self.say("here").replace("{count}", &count.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_desktop_says_the_same_in_both_languages() {
        let (en, tr) = (Words::of("en-GB"), Words::of("tr-TR"));
        assert_eq!((en.language, tr.language), ("en", "tr"));
        assert!(!en.all.is_empty());
        assert!(en.all.keys().eq(tr.all.keys()));
        assert_eq!(en.here(1), "1 person here");
        assert_eq!(en.here(4), "4 people here");
        assert_eq!(Words::of("").language, "en");
    }
}
