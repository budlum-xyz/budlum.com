//! Golden vectors: the same content gives the same object on every target.
//!
//! `print` writes the table again, and the inputs into `QV_DIR`:
//! `cargo test --release print -- --ignored --nocapture`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_qrv1::fmd2::Blind;
use bud_qrv1::video::{Object, VideoError};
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
        "55a0e36b5476f38c3b4f629ca586111e7a9703b65414b4ba0171002e4113458c",
    ),
    (
        "QV2 one byte",
        1,
        15,
        "0ca22bde3ef80c8d4a380673f8f777bf99e3a8dac6cfb899522ca697fc7a43ea",
    ),
    (
        "QV3 repeated",
        25000,
        44,
        "0ad8233191243da76cc51e772e552f3b22140e2581e89d63b6ef78f1448c96c4",
    ),
    (
        "QV4 noise",
        20000,
        20016,
        "699892c4d6f5ba969c390aac403904316e06a877d73eb217e295d2e93465072f",
    ),
    (
        "QV5 table",
        28306,
        3268,
        "13c9164cccf253292b0b635d87f17dd6f81f5f49f616291f739d60dee123e25b",
    ),
    (
        "QV6 records",
        48000,
        4036,
        "209d5b59eb77a12de8a7fc9b7d51a23f9a933c9904f1ae3b28c7f15b9f9612de",
    ),
    (
        "QV7 sound",
        32044,
        10483,
        "92ba9354424e9b222bd9ec0c0fd75d47562f5c703098ac4f7fd2e534a910feb0",
    ),
    (
        "QV8 picture",
        12301,
        4501,
        "01f59c11f3528ebb2e9918b139c3a86c3f80fe3e6d930673b5c16a49420b2e0f",
    ),
    (
        "QV9 code",
        20004,
        4755,
        "cd729583eb84a5099c0d9469ee937516f3c5212bf6c1ee73f0ca19db6fc69cc3",
    ),
    (
        "QV10 text",
        40007,
        3083,
        "1187434f37eafdd35360d20496fd72d07854d78dadf8612b99d6b3e1b60d0c08",
    ),
    (
        "QV11 later text",
        40015,
        98,
        "618e789ad332a4baf8cf5e038acd4a2ff44cd49230fc09909da2c629d1643590",
    ),
    (
        "QV12 later records",
        47988,
        81,
        "1d61d4556a7330237ffedba0afbf2a64e2f351aa2ffd99d10fc047e617e73822",
    ),
    (
        "QV13 zip",
        2656,
        1047,
        "87bbe645b6d4fcacb9a8a152394950d21d966de39b2b7ec3c8b282525e22030f",
    ),
    (
        "QV14 pdf",
        2647,
        1066,
        "b5b4fbc73b5ae4c61cdbc965dd120a68d9dd432b58e1d27253a3fc652304c740",
    ),
    (
        "QV15 png",
        7175,
        4902,
        "46ed0b5e74289b810213c29dbdb7a76ab305321cb3a26a966cf78148aca9d092",
    ),
    (
        "QV16 jpeg",
        1170,
        460,
        "dac731d640d36655e15c79bf864e6572b07597a8aa0bab1fdad78833bb53042f",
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
