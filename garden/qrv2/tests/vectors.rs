//! Golden vectors: the same content gives the same object on every target.
//!
//! `print` writes the table again, and the inputs into `QV_DIR`:
//! `cargo test --release print -- --ignored --nocapture`.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_qrv2::machine::Blind;
use bud_qrv2::video::{Object, VideoError};
use sha2::{Digest, Sha256};

fn xorshift(x: &mut u32) -> u32 {
    *x ^= *x << 13;
    *x ^= *x >> 17;
    *x ^= *x << 5;
    *x
}

fn noise(n: usize) -> Vec<u8> {
    let mut x = 2_463_534_242;
    (0..n).map(|_| (xorshift(&mut x) >> 24) as u8).collect()
}

fn table() -> Vec<u8> {
    let mut x = 7;
    let mut out = String::from("no,city,degrees,damp\n");
    for i in 0..1_500 {
        let r = xorshift(&mut x);
        let city = ["Istanbul", "Ankara", "Izmir", "Bursa", "Konya"][r as usize % 5];
        out += &format!(
            "{i},{city},{}.{},{}\n",
            5 + r / 7 % 30,
            r / 77 % 10,
            30 + r / 99 % 60
        );
    }
    out.into_bytes()
}

/// 4 000 records of 12 bytes: a counter, two walks and a flag.
fn records(changed: bool) -> Vec<u8> {
    let mut x = 99;
    let (mut a, mut b) = (1_000i32, -500i32);
    let mut out = Vec::new();
    for i in 0..4_000u32 {
        a += (xorshift(&mut x) % 7) as i32 - 3;
        b += (xorshift(&mut x) % 5) as i32 - 2;
        let flag = xorshift(&mut x) % 3;
        if !(changed && i == 1_700) {
            out.extend_from_slice(&i.to_le_bytes());
            out.extend_from_slice(&(a as i16).to_le_bytes());
            out.extend_from_slice(&(b as i16).to_le_bytes());
            out.extend_from_slice(&flag.to_le_bytes());
        }
    }
    out
}

fn sound() -> Vec<u8> {
    let mut out = b"RIFF\x24\x7D\0\0WAVEfmt \x10\0\0\0\x01\0\x02\0\x44\xAC\0\0\x10\xB1\x02\0\x04\0\x10\0data\x00\x7D\0\0".to_vec();
    let mut x = 5;
    let (mut a, mut b) = (0i32, 12_000i32);
    for _ in 0..8_000 {
        a += b / 19;
        b -= a / 19;
        let hiss = (xorshift(&mut x) % 33) as i32 - 16;
        out.extend_from_slice(&((a + hiss) as i16).to_le_bytes());
        out.extend_from_slice(&((a / 2 - hiss) as i16).to_le_bytes());
    }
    out
}

fn picture() -> Vec<u8> {
    let mut out = b"P6\n64 64\n255\n".to_vec();
    let mut x = 3;
    for i in 0..4_096u32 {
        let (row, col) = (i / 64, i % 64);
        for c in 0..3 {
            out.push((row * 2 + col * (c + 1) + xorshift(&mut x) % 4) as u8);
        }
    }
    out
}

fn code() -> Vec<u8> {
    let mut out = b"\x7FELF\x02\x01\x01\0\0\0\0\0\0\0\0\0\x03\0\x3E\0".to_vec();
    let mut x = 11;
    while out.len() < 20_000 {
        let r = xorshift(&mut x);
        match r % 5 {
            0 => out.extend_from_slice(&[0x48, 0x89, 0xC0 | (r >> 9) as u8]),
            1 => out.extend_from_slice(&[0x48, 0x8B, 0x45, (r >> 11) as u8 & 0xF8]),
            2 => {
                let to = (r >> 8) % 40 * 480;
                let from = out.len() as u32 + 5;
                out.push(0xE8);
                out.extend_from_slice(&to.wrapping_sub(from).to_le_bytes());
            }
            3 => out.extend_from_slice(&[0x0F, 0x84, (r >> 12) as u8, 0, 0, 0]),
            _ => out.extend_from_slice(&[0x55, 0x48, 0x83, 0xEC, (r >> 13) as u8 & 0x78, 0xC3]),
        }
    }
    out
}

fn text() -> Vec<u8> {
    let words = "the first scene is the reference every later scene the difference machine expects"
        .split(' ')
        .collect::<Vec<_>>();
    let mut x = 21;
    let mut out = String::new();
    while out.len() < 40_000 {
        out += words[xorshift(&mut x) as usize % words.len()];
        out.push(if xorshift(&mut x).is_multiple_of(8) {
            '\n'
        } else {
            ' '
        });
    }
    out.into_bytes()
}

/// A table longer than one lane, and noise in the middle of it.
fn two_lanes() -> Vec<u8> {
    let mut x = 3;
    let mut out = Vec::new();
    for i in 0..230_000u32 {
        let r = xorshift(&mut x);
        out.extend_from_slice(format!("{i};{};{}\n", r % 997, r / 997 % 89).as_bytes());
        if i == 100_000 {
            out.extend(noise(30_000));
        }
    }
    out
}

type Vector = (&'static str, Vec<u8>, Option<Vec<u8>>);

fn inputs() -> Vec<Vector> {
    let mut later = text();
    later.splice(20_000..20_007, *b"a line is new.\n");
    vec![
        ("QV1 empty", Vec::new(), None),
        ("QV2 one byte", b"a".to_vec(), None),
        (
            "QV3 repeated",
            b"Broad Universal Database\n".repeat(1_000),
            None,
        ),
        ("QV4 noise", noise(20_000), None),
        ("QV5 table", table(), None),
        ("QV6 records", records(false), None),
        ("QV7 sound", sound(), None),
        ("QV8 picture", picture(), None),
        ("QV9 code", code(), None),
        ("QV10 text", text(), None),
        ("QV11 later text", later, Some(text())),
        ("QV12 later records", records(true), Some(records(false))),
        (
            "QV13 zip",
            include_bytes!("data/archive.zip").to_vec(),
            None,
        ),
        (
            "QV14 pdf",
            include_bytes!("data/document.pdf").to_vec(),
            None,
        ),
        ("QV15 png", include_bytes!("data/colour.png").to_vec(), None),
        ("QV16 jpeg", include_bytes!("data/photo.jpg").to_vec(), None),
        (
            "QV17 photograph",
            include_bytes!("data/larger.jpg").to_vec(),
            None,
        ),
        (
            "QV18 second report",
            include_bytes!("data/report2.zip").to_vec(),
            Some(include_bytes!("data/report.zip").to_vec()),
        ),
        (
            "QV19 trimmed film",
            noise(90_000)[31_000..77_000].to_vec(),
            Some(noise(90_000)),
        ),
        ("QV20 two lanes", two_lanes(), None),
    ]
}

fn seal(v: &Vector) -> Result<(usize, String), VideoError> {
    let known: Vec<&[u8]> = v.2.iter().map(Vec::as_slice).collect();
    let bytes = Object::make(&v.1, &known, &mut Blind)?.to_bytes();
    let mut read = Object::from_bytes(&bytes)?;
    assert!(read.open(&known, &mut Blind)? == v.1, "{}", v.0);
    let hash = Sha256::digest(&bytes);
    Ok((
        bytes.len(),
        hash.iter().map(|b| format!("{b:02x}")).collect(),
    ))
}

#[test]
#[ignore = "writes the table"]
fn print() {
    for v in inputs() {
        if let Ok(dir) = std::env::var("QV_DIR") {
            let name = v.0.split(' ').next().unwrap_or("qv");
            std::fs::write(format!("{dir}/{name}"), &v.1).unwrap();
        }
        let (n, h) = seal(&v).unwrap();
        println!("    (\"{}\", {}, {n}, \"{h}\"),", v.0, v.1.len());
    }
}

const GOLDEN: &[(&str, usize, usize, &str)] = &[
    (
        "QV1 empty",
        0,
        14,
        "4f979591b81b69715388bc855d074876af595728b4db4debab123ef690cffe05",
    ),
    (
        "QV2 one byte",
        1,
        15,
        "864d62c1f21fafd1c05d0af58ade283675cd35b83d1762674dc1a4246b3b6224",
    ),
    (
        "QV3 repeated",
        25000,
        56,
        "e2f6762c0106f1fdea6603b2ce75fed0ef97b09a1f02c08656779db65c7611e9",
    ),
    (
        "QV4 noise",
        20000,
        20016,
        "60f9fe36b400e4bd4c8daaefe971d01f6bbc554f24f720f1df58665bf8899edb",
    ),
    (
        "QV5 table",
        28306,
        3605,
        "411786a0725c72db3bf3d7f8f4f5dfc1d78c8ba785a0da6c0f3005bfa68c6e38",
    ),
    (
        "QV6 records",
        48000,
        5390,
        "9651a18808a6d836c577e946d4210d643d6fc776d68ececdb51eee650d7a71e2",
    ),
    (
        "QV7 sound",
        32044,
        12381,
        "f574b7d069b1ae87bf17a642db6018647e34bb95e02336294003e057729ae16f",
    ),
    (
        "QV8 picture",
        12301,
        6061,
        "ecb76e47f650bd9826960f2316436eb4c259ad854ab568de008f24bd6055bb66",
    ),
    (
        "QV9 code",
        20004,
        5190,
        "c33773b7e31c47267523d925fe352bddc38cbaf72d0a6ad99127b5ee5e2b9c7a",
    ),
    (
        "QV10 text",
        40007,
        3160,
        "bc361dc3b1aff99eea4a2baac960e16f18b44e84f1b76b7e847d024263b6a1b8",
    ),
    (
        "QV11 later text",
        40015,
        78,
        "ed62a38f13a56df67c791551c3697aa345c56eca888f4f0d4a98e8b29851b4cd",
    ),
    (
        "QV12 later records",
        47988,
        63,
        "7f3584778ad6ccbc8c58e89fda3afcf0cc4cf8eee347499eff3187537f3d96b6",
    ),
    (
        "QV13 zip",
        2656,
        1407,
        "49d5c65671a8aae4fd048bd6ec1ad4035e9687b5f2cd01a3409dfe5640208052",
    ),
    (
        "QV14 pdf",
        2647,
        1437,
        "c629fb20d3009c06784a1a0abfbbd86be97575090cba9246a62ab88431e9a0d0",
    ),
    (
        "QV15 png",
        7175,
        6558,
        "54455c4b32d26013abf0399f55acaef9bd59dc5b35487810cabe31459a1a072e",
    ),
    (
        "QV16 jpeg",
        1170,
        670,
        "65708288d4246ee65f364498ed7718e6642aad72fd44ee1a224db98d4d89de4c",
    ),
    (
        "QV17 photograph",
        8893,
        7370,
        "352b63dc6664641312bff47dcbfe934451f7c34931a97e8a5435cb71f4f96280",
    ),
    (
        "QV18 second report",
        3370,
        263,
        "d04d48e076aa2c3e3ead390a50a6dd3a96289095832e43dd6292f943406ae38f",
    ),
    (
        "QV19 trimmed film",
        46000,
        59,
        "f13425ee59ae6edd24964124b2e2de1584ffce598438b4a520e9b1ebd638b120",
    ),
    (
        "QV20 two lanes",
        3087828,
        513256,
        "c45d35dcd21a42d8cada7796cbd5114a2703d7b348405cb53d963935d7b111d4",
    ),
];

#[test]
fn the_golden_vectors_hold() {
    let inputs = inputs();
    assert_eq!(inputs.len(), GOLDEN.len());
    for (v, &(name, len, size, hash)) in inputs.iter().zip(GOLDEN) {
        assert_eq!((v.0, v.1.len()), (name, len));
        assert_eq!(seal(v), Ok((size, hash.to_owned())), "{name}");
    }
}
