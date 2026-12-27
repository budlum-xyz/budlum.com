//! What the machine asks of the lossless JPEG codec: files of several scans,
//! and a copy beside the original it was made from.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_codec::jpeg::copy::{self, Look, Picture};
use bud_codec::jpeg::{decode, encode, encode_once};
use sha2::Digest;

/// Progressive, in colour.
const COLOUR: &[u8] = include_bytes!("data/colour.jpg");
/// Progressive, one component, with restarts.
const GREY: &[u8] = include_bytes!("data/grey.jpg");
/// Sequential, a scan for each component.
const PLANES: &[u8] = include_bytes!("data/planes.jpg");
const ORIGINAL: &[u8] = include_bytes!("data/original.jpg");
/// The original turned, smaller, and sent in several scans by another writer.
const COPY: &[u8] = include_bytes!("data/copy.jpg");

fn there_and_back(jpeg: &[u8]) -> usize {
    let payload = encode_once(jpeg).unwrap();
    assert!(decode(&payload, jpeg.len() as u64).unwrap() == jpeg);
    assert!(encode(jpeg).unwrap() == payload);
    payload.len()
}

fn pinned(payload: &[u8], len: usize, sum: &str) {
    let digest = sha2::Sha256::digest(payload);
    let hex: String = digest[..8].iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!((payload.len(), hex.as_str()), (len, sum));
}

/// Bytes with a few bits of them turned over, the same ones every time.
fn hurt(bytes: &[u8], bits: usize, state: &mut u64) -> Vec<u8> {
    let mut hurt = bytes.to_vec();
    for _ in 0..bits {
        *state = state
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1);
        let at = (*state >> 33) as usize % hurt.len();
        hurt[at] ^= 1 << (*state >> 61);
    }
    hurt
}

#[test]
fn files_of_several_scans_come_back_and_are_smaller() {
    for (jpeg, len, sum) in [
        (COLOUR, 1972, "d5993c2a6537711f"),
        (GREY, 1459, "3cf2ac8043306748"),
        (PLANES, 2054, "71c93712eb9aff11"),
    ] {
        assert!(there_and_back(jpeg) * 10 < jpeg.len() * 9);
        // The payload belongs to the stored form: it does not change.
        pinned(&encode_once(jpeg).unwrap(), len, sum);
    }
    // What stands behind the image stays.
    there_and_back(&[COLOUR, b"more", PLANES].concat());
}

#[test]
fn a_copy_comes_back_from_its_original() {
    let picture = Picture::of(ORIGINAL).unwrap();
    let (far, turn) = Look::of(ORIGINAL)
        .unwrap()
        .far(&Look::of(COPY).unwrap())
        .unwrap();
    assert!(far < 100 && turn & 2 == 2, "{far} {turn}");
    let payload = copy::encode(COPY, &picture, 7, turn).unwrap();
    assert!(payload.len() * 4 < COPY.len(), "{}", payload.len());
    pinned(&payload, 1015, "c49af926b1ab9ad6");
    assert_eq!(copy::original(&payload), Some(7));
    let len = COPY.len() as u64;
    assert!(copy::decode(&payload, &picture, len).unwrap() == COPY);
    // Beside another picture it is refused or something else.
    let other = Picture::of(COPY).unwrap();
    assert!(copy::decode(&payload, &other, len).map_or(true, |b| b != COPY));
}

#[test]
fn hurt_photographs_and_payloads_are_refused_or_read() {
    let picture = Picture::of(ORIGINAL).unwrap();
    let copied = copy::encode(COPY, &picture, 7, 2).unwrap();
    let mut state = 0x9E37_79B9_u64;
    for round in 0..60 {
        let jpeg = [COLOUR, GREY, PLANES][round % 3];
        let mut file = hurt(jpeg, 1 + round % 3, &mut state);
        if round % 5 == 0 {
            file.truncate(jpeg.len() * (round + 1) / 61);
        }
        if let Ok(payload) = encode(&file) {
            assert!(decode(&payload, file.len() as u64).unwrap() == file);
        }
        let payload = hurt(&encode_once(jpeg).unwrap(), 2, &mut state);
        if let Ok(back) = decode(&payload, jpeg.len() as u64) {
            assert_eq!(back.len(), jpeg.len());
        }
        let payload = hurt(&copied, 2, &mut state);
        if let Ok(back) = copy::decode(&payload, &picture, COPY.len() as u64) {
            assert_eq!(back.len(), COPY.len());
        }
    }
}
