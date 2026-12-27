//! Opening what is already packed.
//!
//! A ZIP, a DOCX, a PDF, a PNG or a JPEG hides its content behind a code of
//! its own, and a coded byte tells the machine nothing about the next one.
//! So the QR video is taken of the opened content: the text inside the
//! document, the pixels of the picture. What is needed to pack it again,
//! byte for byte, travels in the same video. [`open`] proves the way back
//! before it says yes; content it cannot rebuild stays as it is.

use crate::fmd2::{Geometry, Number};
use crate::plane::Plane;
use crate::video::{put_varint, take_varint};
use preflate_rs::{recreate_whole_deflate_stream, PreflateConfig, PreflateStreamProcessor};

/// What a QR video shows of its content.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Form {
    /// The content itself.
    #[default]
    Plain,
    /// The content with its deflate streams opened: ZIP, office files, PDF,
    /// GZIP.
    Streams,
    /// The pixels of a PNG.
    Pixels,
    /// The coefficients of a JPEG, already coded by codec 5.
    Photo,
}

impl Form {
    pub(crate) const fn id(self) -> u8 {
        match self {
            Self::Plain => 0,
            Self::Streams => 1,
            Self::Pixels => 2,
            Self::Photo => 3,
        }
    }

    pub(crate) const fn from_id(id: u8) -> Option<Self> {
        Some(match id {
            0 => Self::Plain,
            1 => Self::Streams,
            2 => Self::Pixels,
            3 => Self::Photo,
            _ => return None,
        })
    }
}

/// An opened content.
///
/// WIRING: what [`open`] hands over; callers read its fields and never have
/// to write its name.
#[derive(Debug, Clone)]
pub struct Opened {
    /// How it was opened.
    pub form: Form,
    /// What the video shows.
    pub video: Vec<u8>,
    /// The plane, where the format tells it.
    pub plane: Option<Plane>,
}

/// The most one stream may open to: a small file must not fill the phone.
const MOST_PLAIN: usize = 256 << 20;

/// Open `content` when it is packed and packs again to the same bytes.
#[must_use]
pub fn open(content: &[u8]) -> Option<Opened> {
    let opened = if bud_codec::jpeg::looks_like_jpeg(content) {
        photo(content)
    } else if content.starts_with(PNG) {
        pixels(content)
    } else {
        streams(content)
    }?;
    let same =
        close(opened.form, &opened.video, content.len() as u64).is_some_and(|back| back == content);
    same.then_some(opened)
}

/// Pack a video's bytes again: the content, `len` bytes. `None` when the
/// video does not rebuild one.
#[must_use]
pub fn close(form: Form, video: &[u8], len: u64) -> Option<Vec<u8>> {
    let content = match form {
        Form::Plain => video.to_vec(),
        Form::Streams => close_streams(video)?,
        Form::Pixels => close_pixels(video)?,
        Form::Photo => bud_codec::jpeg::decode(video, len).ok()?,
    };
    (content.len() as u64 == len).then_some(content)
}

fn photo(content: &[u8]) -> Option<Opened> {
    Some(Opened {
        form: Form::Photo,
        video: bud_codec::jpeg::encode(content).ok()?,
        plane: None,
    })
}

// --- deflate ------------------------------------------------------------

struct Stream {
    plain: Vec<u8>,
    corrections: Vec<u8>,
    used: usize,
}

/// Open the deflate stream at the start of `packed`.
fn inflate(packed: &[u8]) -> Option<Stream> {
    let mut opener = PreflateStreamProcessor::new(&PreflateConfig {
        max_chain_length: 4096,
        plain_text_limit: MOST_PLAIN,
        verify_compression: false,
    });
    let r = opener.decompress(packed).ok()?;
    if !opener.is_done() {
        return None;
    }
    Some(Stream {
        plain: opener.detach_plain_text().text().to_vec(),
        corrections: r.corrections,
        used: r.compressed_size,
    })
}

fn deflate(plain: &[u8], corrections: &[u8]) -> Option<Vec<u8>> {
    recreate_whole_deflate_stream(plain, corrections).ok()
}

fn u16_at(b: &[u8], at: usize) -> Option<usize> {
    Some(usize::from(*b.get(at)?) | usize::from(*b.get(at + 1)?) << 8)
}

/// Where the deflate stream starts that a header at `i` announces.
fn announced(b: &[u8], i: usize) -> Option<usize> {
    match b.get(i..i + 4)? {
        b"PK\x03\x04" => {
            (u16_at(b, i + 8)? == 8).then_some(i + 30 + u16_at(b, i + 26)? + u16_at(b, i + 28)?)
        }
        [0x1F, 0x8B, 8, flags] => {
            let mut at = i + 10;
            if flags & 4 != 0 {
                at += 2 + u16_at(b, at)?;
            }
            for text in [8, 16] {
                if flags & text != 0 {
                    at += b.get(at..)?.iter().position(|&c| c == 0)? + 1;
                }
            }
            Some(at + if flags & 2 != 0 { 2 } else { 0 })
        }
        &[method @ (0x48 | 0x58 | 0x68 | 0x78), flags, ..]
            if (u32::from(method) << 8 | u32::from(flags)) % 31 == 0 && flags & 32 == 0 =>
        {
            Some(i + 2)
        }
        _ => None,
    }
}

/// `count`, then gap, plain length and corrections length of every stream,
/// the corrections, and the content with each stream's plain bytes in its place.
fn streams(content: &[u8]) -> Option<Opened> {
    let mut found: Vec<(usize, Stream)> = Vec::new();
    let mut room = MOST_PLAIN;
    let mut i = 0;
    while i + 32 < content.len() {
        let stream = announced(content, i)
            .and_then(|from| Some((from, inflate(content.get(from..)?)?)))
            .filter(|(_, s)| {
                s.used >= 48 && s.corrections.len() * 3 < s.used && s.plain.len() <= room
            });
        if let Some((from, s)) = stream {
            i = from + s.used;
            room -= s.plain.len();
            found.push((from, s));
        } else {
            i += 1;
        }
    }
    if found.is_empty() {
        return None;
    }
    let mut video = Vec::new();
    put_varint(&mut video, found.len() as u64);
    let mut end = 0;
    for (from, s) in &found {
        put_varint(&mut video, (from - end) as u64);
        put_varint(&mut video, s.plain.len() as u64);
        put_varint(&mut video, s.corrections.len() as u64);
        end = from + s.used;
    }
    for (_, s) in &found {
        video.extend_from_slice(&s.corrections);
    }
    end = 0;
    for (from, s) in &found {
        video.extend_from_slice(&content[end..*from]);
        video.extend_from_slice(&s.plain);
        end = from + s.used;
    }
    video.extend_from_slice(&content[end..]);
    Some(Opened {
        form: Form::Streams,
        video,
        plane: None,
    })
}

fn take<'a>(b: &mut &'a [u8], n: u64) -> Option<&'a [u8]> {
    let (head, rest) = b.split_at_checked(usize::try_from(n).ok()?)?;
    *b = rest;
    Some(head)
}

fn close_streams(video: &[u8]) -> Option<Vec<u8>> {
    let mut rest = video;
    let count = take_varint(&mut rest)?;
    if count > video.len() as u64 {
        return None;
    }
    let mut table = Vec::new();
    for _ in 0..count {
        let gap = take_varint(&mut rest)?;
        let plain = take_varint(&mut rest)?;
        table.push((gap, plain, take_varint(&mut rest)?));
    }
    let mut corrections = Vec::new();
    for &(_, _, n) in &table {
        corrections.push(take(&mut rest, n)?);
    }
    let mut out = Vec::new();
    for (&(gap, plain, _), fix) in table.iter().zip(corrections) {
        out.extend_from_slice(take(&mut rest, gap)?);
        out.extend_from_slice(&deflate(take(&mut rest, plain)?, fix)?);
    }
    out.extend_from_slice(rest);
    Some(out)
}

// --- PNG ----------------------------------------------------------------

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";

fn crc(bytes: &[u8]) -> u32 {
    let mut table = [0u32; 256];
    for (slot, i) in table.iter_mut().zip(0u32..) {
        *slot = (0..8).fold(i, |c, _| (c >> 1) ^ (0xEDB8_8320 & (c & 1).wrapping_neg()));
    }
    !bytes.iter().fold(u32::MAX, |c, &b| {
        table[((c ^ u32::from(b)) & 255) as usize] ^ (c >> 8)
    })
}

fn adler(bytes: &[u8]) -> u32 {
    let (mut a, mut b) = (1u32, 0u32);
    for part in bytes.chunks(5_552) {
        for &x in part {
            a += u32::from(x);
            b += a;
        }
        a %= 65_521;
        b %= 65_521;
    }
    b << 16 | a
}

fn be32(b: &[u8], at: usize) -> Option<usize> {
    let v: [u8; 4] = b.get(at..at + 4)?.try_into().ok()?;
    usize::try_from(u32::from_be_bytes(v)).ok()
}

/// Bytes in a pixel row and between a byte and the one it is filtered
/// against.
fn shape(head: &[u8]) -> Option<(usize, usize, usize, u8, u8)> {
    let (width, height) = (be32(head, 16)?, be32(head, 20)?);
    let (depth, kind, laced) = (*head.get(24)?, *head.get(25)?, *head.get(28)?);
    let channels = match kind {
        0 | 3 => 1,
        2 => 3,
        4 => 2,
        6 => 4,
        _ => return None,
    };
    if laced != 0 || width == 0 || !matches!(depth, 1 | 2 | 4 | 8 | 16) {
        return None;
    }
    let bits = channels * usize::from(depth);
    let row = width.checked_mul(bits)?.div_ceil(8);
    Some((row, height, bits.div_ceil(8), depth, kind))
}

fn paeth(a: u8, b: u8, c: u8) -> u8 {
    let (x, y, z) = (i32::from(a), i32::from(b), i32::from(c));
    let p = x + y - z;
    let (da, db, dc) = ((p - x).abs(), (p - y).abs(), (p - z).abs());
    if da <= db && da <= dc {
        a
    } else if db <= dc {
        b
    } else {
        c
    }
}

/// What filter `kind` expects at byte `i` of a row, from the bytes before
/// it in this row and the row above.
fn expected(kind: u8, row: &[u8], above: &[u8], i: usize, step: usize) -> u8 {
    let a = i.checked_sub(step).map_or(0, |j| row[j]);
    let b = above.get(i).copied().unwrap_or(0);
    let c = i
        .checked_sub(step)
        .and_then(|j| above.get(j))
        .copied()
        .unwrap_or(0);
    match kind {
        1 => a,
        2 => b,
        3 => ((u16::from(a) + u16::from(b)) / 2) as u8,
        4 => paeth(a, b, c),
        _ => 0,
    }
}

/// Length of the head, the head, the pixels. The head: lengths of the bytes
/// before and after the data chunks and of the corrections, the chunk lengths,
/// those bytes, the corrections, one filter a row.
fn pixels(content: &[u8]) -> Option<Opened> {
    let (mut first, mut last) = (None, 0);
    let mut lengths = Vec::new();
    let mut packed = Vec::new();
    let mut at = PNG.len();
    while let Some(n) = be32(content, at) {
        let end = at.checked_add(12)?.checked_add(n)?;
        let kind = content.get(at + 4..at + 8)?;
        if kind == b"IDAT" {
            let body = content.get(at + 8..at + 8 + n)?;
            if be32(content, at + 8 + n)? != crc(&content[at + 4..at + 8 + n]) as usize {
                return None;
            }
            first.get_or_insert(at);
            lengths.push(n);
            packed.extend_from_slice(body);
            last = end;
        } else if first.is_some() {
            break;
        }
        at = end;
    }
    let first = first?;
    let (row, height, step, depth, kind) = shape(content)?;
    let s = inflate(packed.get(2..)?)?;
    let tail = packed.get(2 + s.used..)?;
    if s.plain.len() != (row + 1).checked_mul(height)? || tail != adler(&s.plain).to_be_bytes() {
        return None;
    }
    let mut filters = Vec::with_capacity(height);
    let mut picture = vec![0u8; row * height];
    for (y, line) in s.plain.chunks_exact(row + 1).enumerate() {
        let (above, here) = picture.split_at_mut(y * row);
        let above = above
            .get(above.len().saturating_sub(row)..)
            .unwrap_or_default();
        let here = &mut here[..row];
        for i in 0..row {
            here[i] = line[i + 1].wrapping_add(expected(line[0], here, above, i, step));
        }
        filters.push(line[0]);
    }
    let (before, after) = (&content[..first], &content[last..]);
    let mut head = Vec::new();
    for n in [
        before.len(),
        after.len(),
        s.corrections.len(),
        lengths.len(),
    ] {
        put_varint(&mut head, n as u64);
    }
    // Writers cut the stream into equal chunks: only changes are written.
    let mut same = 0;
    for &n in &lengths {
        put_varint(&mut head, (n as u64) ^ same);
        same = n as u64;
    }
    head.extend_from_slice(before);
    head.extend_from_slice(after);
    head.extend_from_slice(&packed[..2]);
    head.extend_from_slice(&s.corrections);
    head.extend_from_slice(&filters);
    let mut video = Vec::with_capacity(head.len() + picture.len() + 4);
    put_varint(&mut video, head.len() as u64);
    video.extend_from_slice(&head);
    let offset = video.len() as u32;
    video.extend_from_slice(&picture);
    let row = row as u32;
    let number = Geometry::Number(Number {
        row,
        width: depth.div_ceil(8),
        channels: (step as u8) / depth.div_ceil(8),
        swap: false,
        signed: false,
        offset,
    });
    let geometry = if kind == 3 || depth < 8 || number.check().is_err() {
        Geometry::Record { step: row, band: 0 }
    } else {
        number
    };
    Some(Opened {
        form: Form::Pixels,
        video,
        plane: geometry.check().is_ok().then_some(Plane {
            geometry,
            branches: false,
        }),
    })
}

fn close_pixels(video: &[u8]) -> Option<Vec<u8>> {
    let mut picture = video;
    let n = take_varint(&mut picture)?;
    let mut head = take(&mut picture, n)?;
    let mut n = [0u64; 4];
    for slot in &mut n {
        *slot = take_varint(&mut head)?;
    }
    let mut lengths = Vec::new();
    let mut same = 0;
    if n[3] > video.len() as u64 {
        return None;
    }
    for _ in 0..n[3] {
        same ^= take_varint(&mut head)?;
        lengths.push(same);
    }
    let before = take(&mut head, n[0])?;
    let after = take(&mut head, n[1])?;
    let mut packed = take(&mut head, 2)?.to_vec();
    let corrections = take(&mut head, n[2])?;
    let (row, height, step, ..) = shape(before)?;
    if head.len() != height || picture.len() != row.checked_mul(height)? {
        return None;
    }
    let mut plain = Vec::with_capacity((row + 1) * height);
    let mut above: &[u8] = &[];
    for (line, &filter) in picture.chunks_exact(row).zip(head) {
        plain.push(filter);
        for i in 0..row {
            plain.push(line[i].wrapping_sub(expected(filter, line, above, i, step)));
        }
        above = line;
    }
    packed.extend_from_slice(&deflate(&plain, corrections)?);
    packed.extend_from_slice(&adler(&plain).to_be_bytes());
    let mut out = before.to_vec();
    let mut rest = packed.as_slice();
    for n in lengths {
        let from = out.len() + 4;
        out.extend_from_slice(&u32::try_from(n).ok()?.to_be_bytes());
        out.extend_from_slice(b"IDAT");
        out.extend_from_slice(take(&mut rest, n)?);
        let sum = crc(&out[from..]);
        out.extend_from_slice(&sum.to_be_bytes());
    }
    if !rest.is_empty() {
        return None;
    }
    out.extend_from_slice(after);
    Some(out)
}
