//! A short code in place of an invite.
//!
//! An invite is some hundreds of letters: the garden's genesis, its key and a
//! signature. That is a picture for a camera, and nothing to say to somebody.
//! Whoever wants to say it gives twelve letters instead,
//! `budlum.com/g#7KQF-3MZX-9TPA`. They say nothing of the garden. Both phones
//! work out one and the same place in the open network from them, meet there
//! the way the phones of a garden do ([`crate::wide`]), and the one that
//! invites hands the invite to whoever has shown that it knows the code.
//!
//! No server keeps the code or the invite: the phone that gave it has to be
//! on when somebody comes with it.

use budlum_core::core::hash::hash_fields_bytes;
use serde::{Deserialize, Serialize};

use crate::link::Bundle;

/// The digits, without the letters that look like others (Crockford).
const LETTERS: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH: usize = 12;
/// How often the place is hashed. Once is nothing for the two who have the
/// code; who tries them all has it before every one of 2^60.
const ROUNDS: u32 = 1 << 17;
const TAG: &[u8] = b"BDLM_GARDEN_CODE_V1";
const TAG_PLACE: &[u8] = b"BDLM_GARDEN_CODE_PLACE_V1";
/// The numbers of these meetings: none of a garden or a testnet.
const NUMBERS: u64 = 0xC0DE << 48;
/// A code that ends so soon is not given to anybody any more, in seconds.
const NEARLY_OVER: u64 = 24 * 60 * 60;

/// Twelve letters.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Code([u8; LENGTH]);

/// Where the two meet: the number of that meeting, and its secret.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Place {
    pub number: u64,
    pub secret: [u8; 32],
}

/// A code this phone has given, and what it stands for.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Given {
    /// Its letters, as they are written.
    pub code: String,
    /// The newest invite.
    pub invite: String,
    /// Until when it is answered, in seconds.
    pub until: u64,
}

impl Given {
    /// Whether it can still be handed to somebody new.
    #[must_use]
    pub const fn is_fresh(&self, now: u64) -> bool {
        self.until > now + NEARLY_OVER
    }
}

impl Code {
    /// A new one.
    ///
    /// # Errors
    ///
    /// When the phone has no randomness.
    pub fn new() -> Result<Self, getrandom::Error> {
        let mut raw = [0u8; LENGTH];
        getrandom::fill(&mut raw)?;
        Ok(Self(raw.map(|b| b % 32)))
    }

    /// Read what somebody typed: in small letters, with or without the
    /// dashes, and with an O for a 0 or an I or L for a 1.
    #[must_use]
    pub fn read(text: &str) -> Option<Self> {
        let text = text.trim();
        if text.len() > 2 * LENGTH {
            return None;
        }
        let digit = |c: char| {
            let c = match c.to_ascii_uppercase() {
                'O' => '0',
                'I' | 'L' => '1',
                c => c,
            };
            LETTERS.iter().position(|l| char::from(*l) == c)
        };
        let mut code = [0u8; LENGTH];
        let mut read = 0;
        for c in text.chars().filter(|c| !matches!(c, '-' | ' ')) {
            *code.get_mut(read)? = u8::try_from(digit(c)?).ok()?;
            read += 1;
        }
        (read == LENGTH).then_some(Self(code))
    }

    /// `XXXX-XXXX-XXXX`.
    #[must_use]
    pub fn write(&self) -> String {
        let mut out = String::with_capacity(LENGTH + 2);
        for (i, digit) in self.0.iter().enumerate() {
            if i > 0 && i % 4 == 0 {
                out.push('-');
            }
            out.push(char::from(LETTERS[usize::from(*digit)]));
        }
        out
    }

    /// Where whoever has it is met.
    #[must_use]
    pub fn place(&self) -> Place {
        let mut hash = hash_fields_bytes(&[TAG, &self.0]);
        for _ in 0..ROUNDS {
            hash = hash_fields_bytes(&[TAG, &hash, &self.0]);
        }
        let name = hash_fields_bytes(&[TAG_PLACE, &hash]);
        let mut number = [0u8; 8];
        number[2..].copy_from_slice(&name[..6]);
        Place {
            number: NUMBERS | u64::from_be_bytes(number),
            secret: hash,
        }
    }
}

/// Whether this is the number of such a meeting and of no chain.
#[must_use]
pub const fn is_meeting(number: u64) -> bool {
    number & (0xFFFF << 48) == NUMBERS
}

/// The invite a phone hands over, when it is its own to give.
#[must_use]
pub fn invite_in(note: &[u8], member: &[u8; 32]) -> Option<String> {
    let text = std::str::from_utf8(note).ok()?;
    let bundle = Bundle::read(text)?;
    (bundle.invite.inviter == *member).then(|| text.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_code_is_read_the_way_people_write_it() {
        let Ok(code) = Code::new() else {
            panic!("randomness")
        };
        let written = code.write();
        assert_eq!(written.len(), LENGTH + 2);
        assert!(written.split('-').all(|part| part.len() == 4));
        assert_eq!(Code::read(&written), Some(code.clone()));
        assert_eq!(Code::read(&written.to_lowercase()), Some(code.clone()));
        assert_eq!(Code::read(&written.replace('-', " ")), Some(code));
        assert_eq!(
            Code::read("oil0-7kqf-3mzx"),
            Code::read("0110-7KQF-3MZX"),
            "letters that look like digits are those"
        );
        for wrong in [
            "",
            "7KQF-3MZX",
            "7KQF-3MZX-9TPA-1",
            "7KQF-3MZX-9TPU",
            "7KQF_3MZX_9TPA",
            "AQAHk2xSZ1RHQQAA",
        ] {
            assert_eq!(Code::read(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn garden_code_leads_two_phones_to_one_place() {
        let code = |text: &str| Code::read(text).map(|c| c.place());
        let place = code("7KQF-3MZX-9TPA");
        assert!(place.is_some());
        assert_eq!(place, code("7kqf 3mzx 9tpa"));
        let other = code("7KQF-3MZX-9TPB");
        assert!(place.map(|p| p.secret) != other.map(|p| p.secret));
        assert!(place.map(|p| p.number) != other.map(|p| p.number));
        assert!(place.is_some_and(|p| is_meeting(p.number)));
        assert!(!is_meeting(0x4741_0000_0000_0001) && !is_meeting(45261));
    }

    #[test]
    fn garden_code_is_given_while_it_has_a_day_left() {
        let given = Given {
            code: "7KQF-3MZX-9TPA".into(),
            invite: String::new(),
            until: 1_000_000,
        };
        assert!(given.is_fresh(1_000_000 - NEARLY_OVER - 1));
        assert!(!given.is_fresh(1_000_000 - NEARLY_OVER));
    }

    #[test]
    fn garden_code_hands_over_an_invite_and_nothing_else() {
        assert_eq!(invite_in(b"", &[1; 32]), None);
        assert_eq!(invite_in(b"AQAHk2xSZ1RHQQAA", &[1; 32]), None);
        assert_eq!(invite_in(&[0xff, 0xfe], &[1; 32]), None);
    }
}
