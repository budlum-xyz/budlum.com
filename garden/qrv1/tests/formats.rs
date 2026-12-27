//! Packed files: the video shows what is inside, and the file comes back
//! byte for byte.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_qrv1::fmd2::{Blind, Geometry};
use bud_qrv1::unpack::{self, Form};
use bud_qrv1::video::{Object, VideoError, Writing};

const ZIP: &[u8] = include_bytes!("data/archive.zip");
const GZIP: &[u8] = include_bytes!("data/note.gz");
const PDF: &[u8] = include_bytes!("data/document.pdf");
const COLOUR: &[u8] = include_bytes!("data/colour.png");
const INDEXED: &[u8] = include_bytes!("data/indexed.png");
const PHOTO: &[u8] = include_bytes!("data/photo.jpg");

fn there_and_back(content: &[u8]) -> Result<Object, VideoError> {
    let made = Object::make(content, &[], &mut Blind)?;
    let mut read = Object::from_bytes(&made.to_bytes())?;
    assert!(read.open(&[], &mut Blind)? == content);
    Ok(made)
}

#[test]
fn every_packed_file_comes_back_and_is_smaller() {
    for (content, form, most) in [
        (ZIP, Form::Streams, 85),
        (GZIP, Form::Streams, 90),
        (PDF, Form::Streams, 85),
        (COLOUR, Form::Pixels, 80),
        (INDEXED, Form::Pixels, 95),
        (PHOTO, Form::Photo, 95),
    ] {
        let o = there_and_back(content).unwrap();
        assert_eq!(o.form, form);
        let bytes = o.to_bytes().len();
        assert!(
            bytes * 100 < content.len() * most,
            "{form:?} {bytes} of {}",
            content.len()
        );
    }
}

#[test]
fn the_plane_of_a_picture_comes_from_its_header() {
    let o = there_and_back(COLOUR).unwrap();
    let Writing::Difference {
        geometry: Geometry::Number(n),
        ..
    } = o.writing
    else {
        panic!("pixels are numbers");
    };
    assert_eq!((n.row, n.width, n.channels), (96 * 3, 1, 3));
    let o = there_and_back(INDEXED).unwrap();
    assert!(matches!(
        o.writing,
        Writing::Difference {
            geometry: Geometry::Record { step: 48, .. },
            ..
        }
    ));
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
    for content in [ZIP, COLOUR, PHOTO] {
        let o = unpack::open(content).unwrap();
        for _ in 0..200 {
            let mut hurt = o.video.clone();
            let n = hurt.len();
            for _ in 0..1 + random() % 3 {
                let at = random() as usize % n;
                hurt[at] = random() as u8;
            }
            // Whatever comes back has the length the cover promised; the
            // root in the cover then decides.
            if let Some(back) = unpack::close(o.form, &hurt, content.len() as u64) {
                assert_eq!(back.len(), content.len());
            }
        }
        for cut in [0, 1, 2, 7, o.video.len() / 2] {
            let _ = unpack::close(o.form, &o.video[..cut], content.len() as u64);
        }
    }
}
