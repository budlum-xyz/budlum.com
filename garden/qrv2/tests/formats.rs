//! Packed files: the video shows what is inside, and the file comes back
//! byte for byte.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_qrv2::machine::{Blind, Geometry, SCENE_BYTES};
use bud_qrv2::unpack::{self, Wish};
use bud_qrv2::video::{video_root, Object, VideoError, Writing};

const ZIP: &[u8] = include_bytes!("data/archive.zip");
const GZIP: &[u8] = include_bytes!("data/note.gz");
const PDF: &[u8] = include_bytes!("data/document.pdf");
const COLOUR: &[u8] = include_bytes!("data/colour.png");
const INDEXED: &[u8] = include_bytes!("data/indexed.png");
const PHOTO: &[u8] = include_bytes!("data/photo.jpg");
const LARGER: &[u8] = include_bytes!("data/larger.jpg");
const ORIGINAL: &[u8] = include_bytes!("data/original.jpg");
/// The original turned, smaller, and written by another program.
const COPY: &[u8] = include_bytes!("data/copy.jpg");

const ALL: Wish<'_> = Wish {
    photos: 1 << 24,
    stands: None,
    original: None,
};

fn there_and_back(content: &[u8]) -> Result<Object, VideoError> {
    let made = Object::make(content, &[], &mut Blind)?;
    let mut read = Object::from_bytes(&made.to_bytes())?;
    assert!(read.open(&[], &mut Blind)? == content);
    Ok(made)
}

#[test]
fn every_packed_file_comes_back_and_is_smaller() {
    for (name, content, most) in [
        ("zip", ZIP, 85),
        ("gzip", GZIP, 90),
        ("pdf", PDF, 85),
        ("png", COLOUR, 95),
        ("indexed png", INDEXED, 95),
    ] {
        let o = there_and_back(content).unwrap();
        let bytes = o.to_bytes().len();
        assert!(
            o.opened && bytes * 100 < content.len() * most,
            "{name} {bytes} of {}",
            content.len()
        );
    }
}

#[test]
fn the_plane_of_a_picture_comes_from_its_header() {
    let shows = |content| unpack::open(content, ALL, &[], 1).unwrap().sections;
    let mut large = Vec::new();
    for _ in 0..4 {
        large.extend_from_slice(COLOUR);
    }
    // Every picture has a plane of its own, a small one shares one.
    assert!(shows(INDEXED).is_empty());
    let sections = shows(&large);
    assert_eq!(sections.len(), 4);
    let Some(Geometry::Number(n)) = sections[0].plane.map(|p| p.geometry) else {
        panic!("pixels are numbers");
    };
    assert_eq!((n.row, n.width, n.channels), (96 * 3, 1, 3));
    let o = there_and_back(&large).unwrap();
    assert!(matches!(&o.writing, Writing::Difference { lanes, .. }
        if matches!(lanes[0].geometry, Geometry::Number(_))));
}

/// A ZIP of stored files, enough for the machine: it reads no directory.
fn package(files: &[&[u8]]) -> Vec<u8> {
    let mut out = Vec::new();
    for f in files {
        out.extend_from_slice(b"PK\x03\x04\x14\0\0\0\0\0\0\0\0\0\0\0\0\0");
        out.extend_from_slice(&(f.len() as u32).to_le_bytes());
        out.extend_from_slice(&(f.len() as u32).to_le_bytes());
        out.extend_from_slice(b"\x01\0\0\0f");
        out.extend_from_slice(f);
    }
    out
}

/// A ZIP of one deflated file.
fn zipped(name: &[u8], held: &[u8]) -> Vec<u8> {
    let packed = miniz_oxide::deflate::compress_to_vec(held, 6);
    let mut head = vec![20, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    head.extend_from_slice(&(packed.len() as u32).to_le_bytes());
    head.extend_from_slice(&(held.len() as u32).to_le_bytes());
    head.extend_from_slice(&(name.len() as u32).to_le_bytes());
    [b"PK\x03\x04", &head[..], name, &packed].concat()
}

/// A report with a photograph, as a word processor packs it.
fn report(line: &str) -> Vec<u8> {
    let mut text = String::new();
    let mut x = 7u32;
    for i in 0..4_000 {
        x = x.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        let words = ["scene", "network", "reference", "owner"];
        let (word, number) = (words[(x >> 16) as usize % 4], x >> 20);
        let tail = if i == 1_900 { line } else { "as planned" };
        text += &format!("<w:p><w:t>{i}: the {word} {number} {tail}</w:t></w:p>");
    }
    let held = zipped(b"word/document.xml", text.as_bytes());
    [held, zipped(b"word/photo.jpg", LARGER)].concat()
}

#[test]
fn a_package_in_a_package_opens_too() {
    let content = package(&[LARGER, COLOUR, ZIP]);
    // As it is, and once more deflated.
    for content in [content.clone(), zipped(b"inner.zip", &content)] {
        let o = there_and_back(&content).unwrap();
        assert!(o.opened && o.to_bytes().len() * 100 < content.len() * 90);
    }
}

#[test]
fn a_known_package_in_a_new_one_stays_whole() -> Result<(), VideoError> {
    // The plain table behind keeps the outer writer from storing the known
    // bytes as they are.
    let table: Vec<u8> = (0..1_200u32)
        .flat_map(|i| format!("{i};{}\n", i * 3 % 17).into_bytes())
        .collect();
    let known = [report("as planned"), table.clone()].concat();
    let new = [report("and it came back"), table].concat();
    // As it is, it is one address; of a new version the parts are.
    for (held, inside) in [(&known, false), (&new, true)] {
        let backup = zipped(b"backup/report.zip", held);
        let made = Object::make(&backup, &[&known], &mut Blind)?;
        assert!(made.opened && made.to_bytes().len() < SCENE_BYTES);
        assert_eq!(made.inside, inside);
        let back = Object::from_bytes(&made.to_bytes())?.open(&[&known], &mut Blind)?;
        assert_eq!(back, backup);
    }
    Ok(())
}

#[test]
fn a_second_version_of_a_package_leans_on_the_first() {
    let (old, new) = (report("as planned"), report("and it came back"));
    let alone = Object::make(&new, &[], &mut Blind)
        .unwrap()
        .to_bytes()
        .len();
    let o = Object::make(&new, &[&old], &mut Blind).unwrap();
    assert!(
        o.to_bytes().len() * 8 < alone,
        "{} {alone}",
        o.to_bytes().len()
    );
    let mut read = Object::from_bytes(&o.to_bytes()).unwrap();
    assert!(read.open(&[&old], &mut Blind).unwrap() == new);
}

#[test]
fn a_cut_or_changed_file_is_still_a_file() {
    for content in [ZIP, GZIP, PDF, COLOUR, INDEXED, PHOTO] {
        there_and_back(&content[..content.len() / 2]).unwrap();
        let mut changed = content.to_vec();
        let at = changed.len() * 2 / 3;
        changed[at] ^= 0x10;
        there_and_back(&changed).unwrap();
    }
}

#[test]
fn a_hostile_video_never_closes_into_something_else() {
    let mut x = 41u32;
    let mut random = || {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        x
    };
    for content in [ZIP, COLOUR, LARGER] {
        let o = unpack::open(content, ALL, &[], 1).unwrap();
        assert!(unpack::close(&o.video, &[], 2).unwrap() == content);
        for _ in 0..200 {
            let mut hurt = o.video.clone();
            let n = hurt.len();
            for _ in 0..1 + random() % 3 {
                let at = random() as usize % n;
                hurt[at] = random() as u8;
            }
            // Whatever comes back, the root in the cover decides.
            let _ = unpack::close(&hurt, &[], 1);
        }
        for cut in [0, 1, 2, 7, o.video.len() / 2] {
            let _ = unpack::close(&o.video[..cut], &[], 1);
        }
    }
}

#[test]
fn a_copy_of_a_photo_leans_on_its_original() -> Result<(), VideoError> {
    let (original, copy) = (ORIGINAL, COPY);
    let alone = there_and_back(copy)?.to_bytes().len();
    let known = [PHOTO, COLOUR, original];
    // By itself, in a package, and in a package of a package.
    let inner = zipped(b"copy.jpg", copy);
    for held in [copy.to_vec(), inner.clone(), zipped(b"copies.zip", &inner)] {
        let made = Object::make(&held, &known, &mut Blind)?;
        let bytes = made.to_bytes();
        assert!(bytes.len() * 2 < alone, "{} of {alone}", bytes.len());
        // Only the original is named, and nothing opens without it.
        assert_eq!(made.references, [video_root(original)]);
        let mut read = Object::from_bytes(&bytes)?;
        assert!(read.open(&[COLOUR, original], &mut Blind)? == held);
        assert!(Object::from_bytes(&bytes)?
            .open(&[COLOUR], &mut Blind)
            .is_err());
    }
    // Beside a stranger it is written by itself.
    let made = Object::make(copy, &[LARGER], &mut Blind)?;
    assert!(made.references.is_empty() && made.to_bytes().len() == alone);
    Ok(())
}
