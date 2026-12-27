//! The object as the text under an NFT.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_qrv2::machine::SCENE_BYTES;
use bud_qrv2::text;

struct Random(u32);

impl Random {
    fn next(&mut self) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0
    }

    fn bytes(&mut self, n: usize) -> Vec<u8> {
        (0..n).map(|_| (self.next() >> 11) as u8).collect()
    }
}

#[test]
fn an_object_reads_back_from_its_text() {
    let mut r = Random(3);
    for n in [
        0,
        1,
        8,
        9,
        10,
        SCENE_BYTES - 1,
        SCENE_BYTES,
        SCENE_BYTES + 1,
        30_000,
    ] {
        let object = r.bytes(n);
        let text = text::write(&object);
        assert_eq!(text::read(&text).unwrap(), object);
        let body: usize = text.lines().skip(1).map(str::len).sum();
        let foot = text.lines().last().unwrap().len();
        assert_eq!(body - foot, text::characters(n));
        assert!(text.is_ascii());
    }
    assert_eq!(text::characters(SCENE_BYTES), 3_558);
}

#[test]
fn one_changed_character_refuses_the_text() {
    let object = Random(11).bytes(7_000);
    let text = text::write(&object);
    let mut r = Random(12);
    for _ in 0..400 {
        let mut hurt = text.clone().into_bytes();
        let at = r.next() as usize % hurt.len();
        let old = hurt[at];
        hurt[at] = 0x21 + (r.next() % 94) as u8;
        if hurt[at] != old && at + 1 < hurt.len() {
            assert!(text::read(std::str::from_utf8(&hurt).unwrap()).is_err());
        }
    }
    // A six-character tail is what no last block writes.
    let short = format!("{}\n!!!!!!\nend commitment=00\n", text::HEAD);
    assert_eq!(text::read(&short), Err(text::TextError::Line(2)));
}
