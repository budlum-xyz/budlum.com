//! Finding the plane a content's bytes lie on.
//!
//! Only the writer does this. The header of a known format names the plane;
//! for everything else the machine tries a few on a sample and keeps the one
//! that costs least. A wrong choice costs bytes and nothing else.

use crate::fmd2::{encode, Blind, Geometry, Number};

/// What the machine is told about a content.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Plane {
    /// The plane.
    pub geometry: Geometry,
    /// Branch distances become places first.
    pub branches: bool,
}

impl Plane {
    /// The plane for reading beside a reference. Numbers are read by
    /// arithmetic on their neighbours, which no reference joins; a copy
    /// needs its bytes compared, so they become records.
    #[must_use]
    pub fn beside(self) -> Self {
        let Geometry::Number(n) = self.geometry else {
            return self;
        };
        let pixel = u32::from(n.width) * u32::from(n.channels);
        let step = if n.row > 0 { n.row.min(65_535) } else { pixel };
        Self {
            geometry: Geometry::Record { step, band: pixel },
            branches: false,
        }
    }
}

const fn line(sep: u8) -> Plane {
    Plane {
        geometry: Geometry::Line { sep },
        branches: false,
    }
}

/// The table size for `len` content bytes.
#[must_use]
pub const fn level_for(len: usize) -> u8 {
    match len {
        0..=32_768 => 2,
        32_769..=65_536 => 3,
        65_537..=1_048_576 => 4,
        1_048_577..=4_194_304 => 5,
        _ => 6,
    }
}

fn le(b: &[u8], at: usize, n: usize) -> Option<u32> {
    let bytes = b.get(at..at + n)?;
    Some(bytes.iter().rev().fold(0, |v, &x| (v << 8) | u32::from(x)))
}

/// PCM samples of a WAV file.
fn wave(b: &[u8]) -> Option<Geometry> {
    if !b.starts_with(b"RIFF") || b.get(8..12)? != b"WAVE" {
        return None;
    }
    let mut at = 12;
    let mut shape = None;
    while at + 8 <= b.len() && at < 1 << 16 {
        let (id, size) = (b.get(at..at + 4)?, le(b, at + 4, 4)? as usize);
        if id == b"fmt " {
            let kind = le(b, at + 8, 2)?;
            let pcm = kind == 1 || (kind == 0xFFFE && le(b, at + 32, 2) == Some(1));
            shape = pcm.then_some((le(b, at + 10, 2)?, le(b, at + 22, 2)? / 8));
        }
        if id == b"data" {
            let (channels, width) = shape?;
            return ((1..=4).contains(&channels) && (1..=4).contains(&width)).then_some(
                Geometry::Number(Number {
                    row: 0,
                    width: width as u8,
                    channels: channels as u8,
                    swap: width > 1,
                    signed: width > 1,
                    offset: (at + 8) as u32,
                }),
            );
        }
        at += 8 + size + (size & 1);
    }
    None
}

/// Pixels of a BMP, PPM or PGM file.
fn pixels(b: &[u8]) -> Option<Geometry> {
    let number = |row: u32, channels: u32, offset: u32| {
        let g = Geometry::Number(Number {
            row,
            width: 1,
            channels: channels as u8,
            swap: false,
            signed: false,
            offset,
        });
        g.check().is_ok().then_some(g)
    };
    if b.starts_with(b"BM") {
        let (offset, width) = (le(b, 10, 4)?, le(b, 18, 4)?);
        let (depth, packed) = (le(b, 28, 2)?, le(b, 30, 4)?);
        if packed != 0 && packed != 3 || !matches!(depth, 8 | 24 | 32) || width > 65_536 {
            return None;
        }
        let row = (width * depth / 8).div_ceil(4) * 4;
        return number(row, depth / 8, offset).or(Some(Geometry::Record {
            step: row.min(65_535),
            band: depth / 8,
        }));
    }
    let channels = match b.get(..2)? {
        b"P5" => 1,
        b"P6" => 3,
        _ => return None,
    };
    let mut at = 2;
    let mut read = || {
        loop {
            match b.get(at)? {
                b'#' => {
                    while *b.get(at)? != b'\n' {
                        at += 1;
                    }
                }
                b' ' | b'\t' | b'\r' | b'\n' => at += 1,
                _ => break,
            }
        }
        let mut v = 0u32;
        while let Some(d) = b.get(at).filter(|d| d.is_ascii_digit()) {
            v = v.checked_mul(10)?.checked_add(u32::from(d - b'0'))?;
            at += 1;
        }
        Some((v, at))
    };
    let (width, _) = read()?;
    let _ = read()?;
    let (most, end) = read()?;
    if most > 255 {
        return None;
    }
    number(width.checked_mul(channels)?, channels, end as u32 + 1)
}

/// Whether the file is x86 machine code: ELF or PE for that processor.
fn is_x86(b: &[u8]) -> bool {
    if b.starts_with(b"\x7FELF") {
        return matches!(le(b, 18, 2), Some(0x3E | 3));
    }
    if b.starts_with(b"MZ") {
        let at = le(b, 60, 4).unwrap_or(0) as usize;
        return b.get(at..at + 4) == Some(b"PE\0\0")
            && matches!(le(b, at + 4, 2), Some(0x8664 | 0x14C));
    }
    false
}

fn is_text(sample: &[u8]) -> bool {
    let odd = sample
        .iter()
        .filter(|&&b| b < 9 || (14..32).contains(&b) || b == 127)
        .count();
    odd * 200 <= sample.len()
}

/// Record lengths at which the sample repeats itself best.
fn steps(sample: &[u8]) -> Vec<u32> {
    let mut scored: Vec<(u32, u32)> = (1..=512usize)
        .filter(|&s| s * 8 < sample.len())
        .map(|s| {
            let same = sample
                .iter()
                .zip(&sample[s..])
                .filter(|(a, b)| a == b)
                .count();
            let near = sample
                .iter()
                .zip(&sample[s..])
                .filter(|(&a, &b)| a.abs_diff(b) < 4)
                .count();
            let of = sample.len() - s;
            (((2 * same + near) * 1000 / of) as u32, s as u32)
        })
        .collect();
    scored.sort_by_key(|&(score, s)| (std::cmp::Reverse(score), s));
    let mut out: Vec<u32> = Vec::new();
    for (_, s) in scored.into_iter().take(12) {
        if !out.iter().any(|&o| s % o == 0 && o > 1) && out.len() < 3 {
            out.push(s);
        }
    }
    out
}

/// Read a plane written as `line:SEPARATOR`, `record:STEP:BAND`,
/// `number:ROW:CHANNELS:WIDTH:OFFSET` or `code`, for a file without a header
/// whose layout is known.
#[must_use]
pub fn parse(text: &str) -> Option<Plane> {
    let (name, rest) = text.split_once(':').unwrap_or((text, ""));
    let mut numbers = rest.split(':').map(str::parse::<u32>);
    let mut next = || numbers.next()?.ok();
    let geometry = match name {
        "line" => Geometry::Line {
            sep: rest.bytes().next().unwrap_or(0),
        },
        "record" => Geometry::Record {
            step: next()?,
            band: next()?,
        },
        "number" => {
            let row = next()?;
            let channels = u8::try_from(next()?).ok()?;
            let width = u8::try_from(next()?).ok()?;
            Geometry::Number(Number {
                row,
                width,
                channels,
                swap: width > 1,
                signed: width > 1,
                offset: next()?,
            })
        }
        "code" => Geometry::Code,
        _ => return None,
    };
    geometry.check().is_ok().then_some(Plane {
        geometry,
        branches: geometry == Geometry::Code,
    })
}

/// The planes worth trying, the likeliest first. One plane: the header
/// settles it.
#[must_use]
pub fn candidates(content: &[u8]) -> Vec<Plane> {
    if let Some(geometry) = wave(content).or_else(|| pixels(content)) {
        return vec![Plane {
            geometry,
            branches: false,
        }];
    }
    if is_x86(content) {
        return vec![Plane {
            geometry: Geometry::Code,
            branches: true,
        }];
    }
    let from = (content.len() / 3).min(content.len().saturating_sub(65_536));
    let sample = &content[from..content.len().min(from + 65_536)];
    if is_text(sample) {
        let mut out = vec![line(b' ')];
        let lines: Vec<&[u8]> = sample.split(|&b| b == b'\n').take(400).collect();
        let mut best = (0usize, 0u8);
        for &sep in b",\t;|" {
            let n = lines
                .iter()
                .filter(|l| l.iter().filter(|&&b| b == sep).count() >= 2)
                .count();
            if n > best.0 {
                best = (n, sep);
            }
        }
        if best.0 * 5 > lines.len() || (best.0 > 0 && lines.len() < 5) {
            out.insert(0, line(best.1));
        }
        out.push(line(0));
        return out;
    }
    let mut out = vec![line(0)];
    for step in steps(sample) {
        for band in if step % 4 == 0 {
            vec![4, 0]
        } else if step % 2 == 0 {
            vec![2]
        } else {
            vec![0]
        } {
            out.push(Plane {
                geometry: Geometry::Record { step, band },
                branches: false,
            });
        }
    }
    out.truncate(5);
    out
}

/// The plane that writes samples of `content` smallest, or none when no
/// plane shortens them by a hundredth: compressed and encrypted bytes go
/// whole.
#[must_use]
pub fn find(content: &[u8]) -> Option<Plane> {
    let taken = (content.len() / 16)
        .clamp(8_192, 32_768)
        .min(content.len().div_ceil(2));
    let last = content.len() - taken;
    let cost = |p: &Plane, from: usize| {
        let sample = content.get(from..from + taken).unwrap_or_default();
        encode(sample, 1, p.geometry, &[], &mut Blind).map_or(taken, |d| d.bytes.len())
    };
    let all = candidates(content);
    let costs = all.iter().map(|p| cost(p, last / 2));
    let (best, middle) = all.iter().zip(costs).min_by_key(|&(_, c)| c)?;
    // The middle may be a picture inside a document: ask four more places
    // before giving up.
    let shrinks = middle + taken / 16 < taken || {
        let others = [0, last / 4, last - last / 4, last].map(|from| cost(best, from));
        (middle + others.iter().sum::<usize>()) * 100 < taken * 5 * 99
    };
    shrinks.then_some(*best)
}
