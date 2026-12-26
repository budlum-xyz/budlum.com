//! Content to QR video to content, for every kind of content and every way
//! the video can be hurt.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use bud_qrv1::fmd2::{Blind, Geometry, Number, Scene, Watch, SCENE_BYTES};
use bud_qrv1::qr::{difference, Layouts, Symbol};
use bud_qrv1::video::{content_frames, draw, Object, VideoError, Writing};
use bud_qrv1::{branch, gif, plane};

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

fn text(n: usize) -> Vec<u8> {
    let mut r = Random(77);
    let words = [
        "scene",
        "difference",
        "machine",
        "nearest",
        "symbol",
        "video",
        "the",
        "of",
        "reads",
    ];
    let mut out = Vec::new();
    while out.len() < n {
        out.extend_from_slice(words[r.next() as usize % words.len()].as_bytes());
        out.push(if r.next().is_multiple_of(9) {
            b'\n'
        } else {
            b' '
        });
    }
    out.truncate(n);
    out
}

fn table(n: usize) -> Vec<u8> {
    let mut out = Vec::new();
    let mut i = 0u32;
    while out.len() < n {
        out.extend_from_slice(format!("{i},{},{:.2}\n", i % 7, f64::from(i) * 1.5).as_bytes());
        i += 1;
    }
    out.truncate(n);
    out
}

fn tone(n: usize) -> Vec<u8> {
    let mut out = Vec::new();
    let (mut a, mut b) = (0i32, 9000i32);
    while out.len() < n {
        a += b / 16;
        b -= a / 16;
        out.extend_from_slice(&(a as i16).to_le_bytes());
    }
    out.truncate(n);
    out
}

fn contents() -> Vec<(&'static str, Vec<u8>)> {
    let mut r = Random(2_026);
    let mut mixed = r.bytes(SCENE_BYTES);
    mixed.extend(text(9_000));
    vec![
        ("empty", Vec::new()),
        ("one byte", vec![7]),
        ("one scene", text(SCENE_BYTES)),
        ("a scene and a byte", text(SCENE_BYTES + 1)),
        ("text", text(20_000)),
        ("table", table(20_000)),
        ("sound", tone(20_000)),
        ("zeros", vec![0; 30_000]),
        ("random", r.bytes(10_000)),
        ("random, then text", mixed),
    ]
}

fn write(content: &[u8], known: &[&[u8]]) -> Result<Object, VideoError> {
    Object::write(content, 2, plane::find(content), known, &mut Blind)
}

#[test]
fn a_content_comes_back_from_the_symbols_alone() {
    let mut layouts = Layouts::default();
    for (name, content) in contents() {
        let written = write(&content, &[]).unwrap();
        let symbols = draw(&written.frames().unwrap(), &mut layouts).unwrap();
        // Only the pictures cross over; everything else is forgotten.
        let film = gif::write(&symbols, 2, 10);
        let seen: Vec<Vec<u8>> = gif::read(&film)
            .unwrap()
            .iter()
            .map(|p| layouts.read(&gif::sample(p).unwrap()).unwrap().0)
            .collect();
        let mut read = Object::from_frames(seen.iter().map(Vec::as_slice)).unwrap();
        assert!(read == written, "{name}");
        assert!(read.open(&[], &mut Blind).unwrap() == content, "{name}");
        // The stored object is the same bytes without the symbols.
        let joined: usize = written.to_bytes().len();
        let mut stored = Object::from_bytes(&written.to_bytes()).unwrap();
        assert!(stored.open(&[], &mut Blind).unwrap() == content, "{name}");
        assert!(stored == written, "{name}");
        assert!(joined <= content.len() + 18, "{name}: {joined}");
    }
}

#[test]
fn a_smaller_softer_film_in_black_bars_still_reads() {
    let mut layouts = Layouts::default();
    let content = text(9_000);
    let written = write(&content, &[]).unwrap();
    let symbols = draw(&written.frames().unwrap(), &mut layouts).unwrap();
    let mut seen = Vec::new();
    for p in gif::read(&gif::write(&symbols, 5, 10)).unwrap() {
        // Three pixels of five are kept, each from the four around it.
        let (width, height) = (p.width * 3 / 5, p.height * 3 / 5);
        let bar = 40;
        let mut grey = vec![20u8; (width + 2 * bar) * height];
        for y in 0..height {
            for x in 0..width {
                let (sx, sy) = (x * 5 / 3, y * 5 / 3);
                let around = [(0, 0), (0, 1), (1, 0), (1, 1)].map(|(dx, dy)| {
                    let at = (sy + dy).min(p.height - 1) * p.width + (sx + dx).min(p.width - 1);
                    u32::from(p.grey[at])
                });
                grey[y * (width + 2 * bar) + bar + x] = (around.iter().sum::<u32>() / 4) as u8;
            }
        }
        // A speck of the scene before beside the symbol, and one in the bar.
        for (x, y, g) in [(bar + 4, height / 2, 60), (10, 20, 230)] {
            for row in grey.chunks_mut(width + 2 * bar).skip(y).take(3) {
                row[x..x + 3].fill(g);
            }
        }
        let small = gif::Picture {
            width: width + 2 * bar,
            height,
            grey,
        };
        let symbol = gif::sample(&small).unwrap();
        seen.push(layouts.read(&symbol).unwrap().0);
    }
    let mut read = Object::from_frames(seen.iter().map(Vec::as_slice)).unwrap();
    assert!(read.open(&[], &mut Blind).unwrap() == content);
}

#[test]
fn the_first_symbol_is_the_reference_and_the_rest_are_differences() {
    let content = text(20_000);
    let o = write(&content, &[]).unwrap();
    let frames = o.frames().unwrap();
    assert_eq!(frames.len() as u64, o.count());
    assert_eq!(frames.len(), content_frames(&content).len());
    assert_eq!(&frames[0][..2], b"\xBDR");
    assert!(frames[1..].iter().all(|f| &f[..2] == b"\xBDF"));
    let first = frames[0].len();
    assert!(frames[1..].iter().all(|f| f.len() < first));
}

#[test]
fn a_reference_shrinks_the_first_scene_too() {
    let old = text(12_000);
    let mut new = old.clone();
    new.splice(5_000..5_004, *b"QR!");
    let alone = write(&new, &[]).unwrap();
    let beside = write(&new, &[&old]).unwrap();
    assert!(beside.bytes.len() * 10 < alone.bytes.len());
    let bytes = beside.to_bytes();
    let mut read = Object::from_bytes(&bytes).unwrap();
    assert!(read.open(&[&old], &mut Blind).unwrap() == new);
    let mut read = Object::from_bytes(&bytes).unwrap();
    assert!(matches!(
        read.open(&[&new], &mut Blind),
        Err(VideoError::Reference(_))
    ));
}

#[test]
fn a_hurt_symbol_still_reads_and_a_hurt_object_is_refused() {
    let mut r = Random(5);
    let mut layouts = Layouts::default();
    let content = text(9_000);
    let o = write(&content, &[]).unwrap();
    for payload in o.frames().unwrap() {
        let mut symbol = layouts.draw(&payload).unwrap();
        // A blot over a hundredth of the symbol.
        let blot = symbol.side / 10;
        let (y, x) = (symbol.side / 2, symbol.side / 2);
        for r in y..y + blot {
            for c in x..x + blot {
                symbol.modules[r * symbol.side + c] = 1;
            }
        }
        let (seen, repaired) = layouts.read(&symbol).unwrap();
        assert_eq!(seen, payload);
        assert!(repaired > 0);
    }
    let bytes = o.to_bytes();
    for _ in 0..24 {
        let mut hurt = bytes.clone();
        let at = r.next() as usize % hurt.len();
        hurt[at] ^= 1 << (r.next() % 8);
        let same = Object::from_bytes(&hurt)
            .and_then(|mut o| o.open(&[], &mut Blind))
            .is_ok_and(|c| c != content);
        assert!(!same, "byte {at}");
    }
    for cut in (0..bytes.len()).step_by(bytes.len() / 24) {
        assert!(Object::from_bytes(&bytes[..cut])
            .and_then(|mut o| o.open(&[], &mut Blind))
            .is_err());
    }
}

#[test]
fn frames_come_in_any_order_and_a_missing_one_is_named() {
    let content = text(12_000);
    let o = write(&content, &[]).unwrap();
    let mut frames = o.frames().unwrap();
    frames.reverse();
    let twice = frames.iter().chain(&frames).map(Vec::as_slice);
    assert_eq!(Object::from_frames(twice).unwrap(), o);
    let gone = frames.remove(1);
    let count = o.count();
    assert_eq!(
        Object::from_frames(frames.iter().map(Vec::as_slice)),
        Err(VideoError::Missing(count - 2, count))
    );
    let mut other = gone.clone();
    if let Some(b) = other.last_mut() {
        *b ^= 1;
    }
    frames.push(gone);
    frames.push(other);
    assert!(matches!(
        Object::from_frames(frames.iter().map(Vec::as_slice)),
        Err(VideoError::Conflict(_))
    ));
}

#[test]
fn the_difference_of_two_symbols_is_the_symbol_of_the_difference() {
    let mut layouts = Layouts::default();
    let mut r = Random(9);
    for n in [1, 40, 300, 1_200, 2_911] {
        let (a, b) = (r.bytes(n), r.bytes(n));
        let d: Vec<u8> = a.iter().zip(&b).map(|(a, b)| a ^ b).collect();
        let mut draw = |p: &[u8]| -> Symbol { layouts.draw(p).unwrap() };
        let (sa, sb, zero, sd) = (draw(&a), draw(&b), draw(&vec![0; n]), draw(&d));
        assert_eq!(difference(&sa, &sb, &zero).unwrap(), sd);
    }
}

#[test]
fn the_watcher_sees_every_scene_in_order() {
    #[derive(Default, PartialEq)]
    struct Seen {
        content: Vec<u8>,
        difference: Vec<u8>,
        missed: Vec<u8>,
        places: Vec<usize>,
    }
    impl Watch for Seen {
        fn scene(&mut self, s: Scene<'_>) {
            assert_eq!(s.content.len(), s.missed.len());
            self.places.push(s.index);
            self.content.extend_from_slice(s.content);
            self.difference.extend_from_slice(s.difference);
            self.missed.extend_from_slice(s.missed);
        }
    }
    let content = text(8_000);
    let mut made = Seen::default();
    let o = Object::write(&content, 2, plane::find(&content), &[], &mut made).unwrap();
    assert_eq!(made.places, [0, 1, 2]);
    assert!(made.content == content && made.difference == o.bytes);
    let wrong: u32 = made.missed.iter().map(|m| m.count_ones()).sum();
    assert!(wrong > 0 && wrong < 8_000);
    let mut opened = Seen::default();
    let mut read = Object::from_bytes(&o.to_bytes()).unwrap();
    read.open(&[], &mut opened).unwrap();
    assert!(made == opened);
    let mut long = o.to_bytes();
    long.extend([0; 5]);
    let mut read = Object::from_bytes(&long).unwrap();
    assert!(read.open(&[], &mut Blind).is_err());
}

#[test]
fn branches_turn_there_and_back_for_every_input() {
    let mut r = Random(4);
    for n in [0, 1, 4, 5, 6, 200, 5_000] {
        for (dense, _) in [(false, 0), (true, 0), (true, 1), (true, 2)] {
            let mut code = r.bytes(n);
            if dense {
                for b in &mut code {
                    *b = [0xE8, 0x0F, 0x84, 0, 0xFF, 1][usize::from(*b) % 6];
                }
            }
            let before = code.clone();
            branch::to_places(&mut code);
            branch::to_distances(&mut code);
            assert!(code == before, "{n} {dense}");
        }
    }
}

#[test]
fn the_plane_is_found() {
    assert_eq!(plane::find(&Random(3).bytes(40_000)), None);
    assert_eq!(
        plane::find(&table(20_000)).unwrap().geometry,
        Geometry::Line { sep: b',' }
    );
    let mut wave =
        b"RIFF\0\0\0\0WAVEfmt \x10\0\0\0\x01\0\x02\0\x44\xAC\0\0\0\0\0\0\x04\0\x10\0data".to_vec();
    wave.extend(40_000u32.to_le_bytes());
    wave.extend(tone(40_000));
    let p = plane::find(&wave).unwrap();
    assert_eq!(
        p.geometry,
        Geometry::Number(Number {
            row: 0,
            width: 2,
            channels: 2,
            swap: true,
            signed: true,
            offset: 44
        })
    );
    let mut picture = b"P6\n# x\n40 30\n255\n".to_vec();
    picture.extend((0..3_600u32).map(|i| (i / 50) as u8));
    let Writing::Difference { geometry, .. } = write(&picture, &[]).unwrap().writing else {
        panic!("a smooth picture shrinks");
    };
    assert_eq!(
        geometry,
        Geometry::Number(Number {
            row: 120,
            width: 1,
            channels: 3,
            swap: false,
            signed: false,
            offset: 17
        })
    );
}
