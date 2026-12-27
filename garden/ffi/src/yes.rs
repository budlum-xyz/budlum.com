//! What only the user may do waits for the user.
//!
//! The app says on the phone what is asked for, and Android's own window
//! takes the fingerprint or the screen lock. One confirmation is good for one
//! deed: the call it was given for, word for word, and once. The page that
//! asked comes back with the same call until it is answered, and the user is
//! not asked again for that.

use serde_json::Value;

/// Calls that move value, show the words or replace the wallet.
const GUARDED: &[&str] = &[
    "wallet.words",
    "wallet.restore",
    "wallet.send",
    "testnet.exit",
];

/// How long the user is waited for, and how long the answer holds until the
/// page has come back for it, in seconds.
const WAITED: u64 = 300;
const HOLDS: u64 = 60;

/// One BUD in the units the chain counts in.
const UNIT: u64 = 1_000_000;

/// What the user is asked to confirm, for the app to say in its own words.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct Deed {
    /// `words`, `restore`, `send` or `exit`.
    pub kind: String,
    /// How many BUD are sent, when some are.
    pub amount: String,
    /// To whom: the name, when it is a member's, and both ends of the address.
    pub to: String,
    /// The name alone; where it does not say who is meant, as `to`.
    pub name: String,
    /// The whole address, from which their flower follows.
    pub who: String,
}

/// What the user said.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Answer {
    /// Yes; `true` when the phone has no lock to check it with.
    Yes(bool),
    No,
}

#[derive(Debug)]
struct Asked {
    method: String,
    params: Value,
    deed: Deed,
    until: u64,
    answer: Option<Answer>,
}

/// What a call may do now.
#[derive(Debug, PartialEq, Eq)]
pub enum Word {
    /// It waits for nobody.
    Free,
    /// The user has confirmed it; true when the phone could not check who.
    Given(bool),
    /// The user does not want it.
    Refused,
    /// The user is to be asked.
    Ask(Deed),
    /// The user has been asked and has not answered yet.
    Wait,
}

/// The one confirmation there can be at a time.
#[derive(Debug, Default)]
pub struct Yes(Option<Asked>);

impl Yes {
    /// Whether `method` may go on. `named` knows what a member is called, and
    /// whether that is enough to tell who is meant.
    pub fn about(
        &mut self,
        method: &str,
        params: &Value,
        now: u64,
        named: impl FnOnce(&str) -> Option<(String, bool)>,
    ) -> Word {
        if !GUARDED.contains(&method) {
            return Word::Free;
        }
        let same = |a: &Asked| a.method == method && a.params == *params && now < a.until;
        // An answer is given once.
        let answered = self.0.take_if(|a| same(a) && a.answer.is_some());
        match answered.and_then(|a| a.answer) {
            Some(Answer::Yes(no_lock)) => return Word::Given(no_lock),
            Some(Answer::No) => return Word::Refused,
            None if self.0.as_ref().is_some_and(same) => return Word::Wait,
            None => {}
        }
        let deed = deed(method, params, named);
        self.0 = Some(Asked {
            method: method.to_string(),
            params: params.clone(),
            deed: deed.clone(),
            until: now + WAITED,
            answer: None,
        });
        Word::Ask(deed)
    }

    /// What the user is asked now, if anything.
    #[must_use]
    pub fn asked(&self, now: u64) -> Option<Deed> {
        let open = |a: &&Asked| a.answer.is_none() && now < a.until;
        self.0.as_ref().filter(open).map(|a| a.deed.clone())
    }

    /// The user confirms what was asked. Whether there was anything.
    pub fn give(&mut self, no_lock: bool, now: u64) -> bool {
        self.answer(Answer::Yes(no_lock), now)
    }

    /// The user does not want it. Whether there was anything.
    pub fn refuse(&mut self, now: u64) -> bool {
        self.answer(Answer::No, now)
    }

    fn answer(&mut self, answer: Answer, now: u64) -> bool {
        match &mut self.0 {
            Some(a) if a.answer.is_none() && now < a.until => {
                a.answer = Some(answer);
                a.until = now + HOLDS;
                true
            }
            _ => false,
        }
    }

    /// Nobody waits for it any longer. Whether anybody did.
    pub fn forget(&mut self) -> bool {
        self.0.take().is_some()
    }
}

fn deed(method: &str, params: &Value, named: impl FnOnce(&str) -> Option<(String, bool)>) -> Deed {
    let send = method == "wallet.send";
    let to = params.get("to").and_then(Value::as_str).filter(|_| send);
    let amount = params.get("amount").and_then(Value::as_u64);
    let ends = to.map(ends).unwrap_or_default();
    let (to_whom, name) = match to.and_then(named) {
        Some((name, true)) => (format!("{name}, {ends}"), name),
        Some((name, false)) => (format!("{name}, {ends}"), format!("{name}, {ends}")),
        None => (ends.clone(), ends),
    };
    Deed {
        kind: method.rsplit('.').next().unwrap_or_default().to_string(),
        amount: amount.filter(|_| send).map(bud).unwrap_or_default(),
        to: to_whom,
        name,
        who: to.unwrap_or_default().to_ascii_lowercase(),
    }
}

/// Units as BUD.
fn bud(units: u64) -> String {
    let (whole, rest) = (units / UNIT, units % UNIT);
    if rest == 0 {
        return whole.to_string();
    }
    let rest = format!("{rest:06}");
    format!("{whole}.{}", rest.trim_end_matches('0'))
}

/// Both ends of an address: what a person compares.
fn ends(address: &str) -> String {
    let all: Vec<char> = address
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .collect();
    if all.len() <= 16 {
        return all.into_iter().collect();
    }
    let (first, last) = (&all[..8], &all[all.len() - 6..]);
    format!(
        "{}...{}",
        first.iter().collect::<String>(),
        last.iter().collect::<String>()
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn nobody(_: &str) -> Option<(String, bool)> {
        None
    }

    #[test]
    fn garden_one_confirmation_is_good_for_one_deed() {
        let mut yes = Yes::default();
        let send = json!({ "to": format!("0x{}", "ab".repeat(32)), "amount": 5_000_000 });
        // What is no secret and moves nothing waits for nobody.
        assert_eq!(yes.about("wallet", &json!({}), 100, nobody), Word::Free);
        let milo = |sure: bool| move |_: &str| Some(("Milo".to_string(), sure));
        let Word::Ask(deed) = yes.about("wallet.send", &send, 100, milo(true)) else {
            panic!("the user is asked")
        };
        assert_eq!((deed.kind.as_str(), deed.amount.as_str()), ("send", "5"));
        assert_eq!(deed.to, "Milo, 0xababab...ababab");
        assert_eq!(deed.name, "Milo");
        assert_eq!(deed.who, format!("0x{}", "ab".repeat(32)));
        // Where two are called Milo, the address says which of them it is.
        let Word::Ask(two) = Yes::default().about("wallet.send", &send, 100, milo(false)) else {
            panic!("the user is asked")
        };
        assert_eq!((&two.name, &two.to), (&deed.to, &deed.to));
        assert_eq!(yes.asked(101), Some(deed));
        // The page comes back, and the user is not asked twice.
        assert_eq!(yes.about("wallet.send", &send, 101, nobody), Word::Wait);
        assert!(yes.give(false, 102));
        assert_eq!(yes.asked(103), None);
        // More than was confirmed is another deed.
        let more = json!({ "to": send["to"], "amount": 6_000_000 });
        assert_eq!(
            yes.about("wallet.send", &send, 103, nobody),
            Word::Given(false)
        );
        assert!(matches!(
            yes.about("wallet.send", &send, 104, nobody),
            Word::Ask(_)
        ));
        assert!(yes.give(true, 105));
        assert!(matches!(
            yes.about("wallet.send", &more, 106, nobody),
            Word::Ask(_)
        ));
        assert_eq!(yes.about("wallet.send", &more, 107, nobody), Word::Wait);
    }

    #[test]
    fn garden_a_confirmation_does_not_wait_for_ever() {
        let mut yes = Yes::default();
        let none = json!({});
        assert!(!yes.give(false, 5), "nothing was asked");
        assert!(matches!(
            yes.about("wallet.words", &none, 10, nobody),
            Word::Ask(_)
        ));
        // Too late: the next call asks again.
        assert_eq!(yes.asked(10 + WAITED), None);
        assert!(!yes.give(false, 10 + WAITED));
        assert!(matches!(
            yes.about("wallet.words", &none, 10 + WAITED, nobody),
            Word::Ask(_)
        ));
        assert!(yes.give(false, 400));
        assert!(
            matches!(
                yes.about("wallet.words", &none, 400 + HOLDS, nobody),
                Word::Ask(_)
            ),
            "an answer nobody came for is gone"
        );
        // The page may stop waiting, and the user may not want it. The page is
        // told that once and does not ask again by itself.
        assert!(yes.forget() && !yes.forget());
        assert_eq!(yes.asked(401), None);
        yes.about("wallet.words", &none, 500, nobody);
        assert!(yes.refuse(501) && !yes.give(false, 502));
        assert_eq!(yes.about("wallet.words", &none, 503, nobody), Word::Refused);
        assert_eq!(yes.asked(503), None);
    }

    #[test]
    fn garden_amounts_are_said_in_bud() {
        for (units, said) in [
            (1, "0.000001"),
            (500_000, "0.5"),
            (5_000_000, "5"),
            (1_234_500_000, "1234.5"),
        ] {
            assert_eq!(bud(units), said);
        }
        assert_eq!(ends("0x12"), "0x12");
    }
}
