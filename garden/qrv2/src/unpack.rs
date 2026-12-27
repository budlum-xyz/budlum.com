//! Opening what is already packed.
//!
//! A ZIP, a DOCX, a PDF, a PNG or a JPEG hides its content behind a code of
//! its own, and a coded byte tells the machine nothing about the next one.
//! So the QR video is taken of the opened content: the text inside the
//! document, the pixels of its pictures, the photographs in a tighter code.
//! What is needed to pack it again, byte for byte, travels in the same video.
//!
//! Finding the packed places is quick; opening one is the work, and needs
//! nothing of the others ([`Spot::open`]), so every processor takes its own.
//! A place that does not pack again to the same bytes stays closed.

use crate::font;
use crate::machine::{Geometry, Number};
use crate::map::ALL;
use crate::plane::Plane;
use crate::straight;
use crate::video::{put_varint, take_varint};
pub use bud_codec::jpeg::copy::Look;
use bud_codec::jpeg::copy::{self, Picture};
use preflate_rs::{recreate_whole_deflate_stream, PreflateConfig, PreflateStreamProcessor};

/// What a packed place holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// Bytes.
    Bytes,
    /// A JPEG photograph, shown in codec 5.
    Photo,
    /// A PNG picture, shown as its pixels.
    Picture,
    /// Another package.
    Package,
    /// One picture of a GIF, shown as its pixels.
    Frame,
    /// A Type 1 font, shown without its ciphers. Its place reads as a
    /// photograph's; its first byte tells them apart.
    Font,
}

impl Kind {
    /// What a place holds and whether deflate packs it, in three bits. A
    /// package always lies in a deflate stream, and a frame never does.
    pub(crate) const fn mark(self, packed: bool) -> u64 {
        let kind = match self {
            Self::Bytes => 0,
            Self::Photo | Self::Font => 1,
            Self::Picture => 2,
            Self::Package | Self::Frame => 3,
        };
        kind << 1 | packed as u64
    }

    pub(crate) const fn read(mark: u64) -> (Self, bool) {
        let kind = match mark & 7 {
            0 | 1 => Self::Bytes,
            2 | 3 => Self::Photo,
            4 | 5 => Self::Picture,
            6 => Self::Frame,
            _ => Self::Package,
        };
        (kind, mark & 1 == 1)
    }
}

/// A packed place of a content.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Spot {
    /// Where it starts.
    pub from: usize,
    /// Its bytes in the content.
    pub used: usize,
    /// It is a deflate stream.
    pub packed: bool,
    /// What it holds.
    pub kind: Kind,
    /// The packed places of the package it holds.
    pub inner: Vec<Spot>,
    /// The plane of its pixels, where the format tells it here.
    pub plane: Option<Plane>,
    /// The content the photograph in it is a copy of.
    pub original: Option<Original>,
}

/// A photograph's original among the references.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Original {
    /// Its place among them.
    pub place: usize,
    /// How the object calls it: the first four bytes of its video root.
    pub name: u32,
    /// How the copy is turned, as [`Look::far`] says.
    pub turn: u8,
}

/// The originals of photographs by their names.
pub type Originals<'a> = [(u32, &'a [u8])];

/// A stretch of a video that has a plane of its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Section {
    /// Where it starts.
    pub from: usize,
    /// How long it is.
    pub len: usize,
    /// The plane, where the format tells it: its places count from the start
    /// of the section.
    pub plane: Option<Plane>,
}

/// What the video shows in place of a packed one.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Shown {
    /// The bytes.
    pub bytes: Vec<u8>,
    /// What deflate needs to pack them again.
    pub corrections: Vec<u8>,
    /// Bytes of what a photograph or a package was before it was opened.
    pub held: u64,
    /// Sections with a plane of their own.
    pub sections: Vec<Section>,
}

/// An opened content.
#[derive(Debug, Clone, Default)]
pub struct Opened {
    /// What the video shows.
    pub video: Vec<u8>,
    /// Sections with a plane of their own, in order.
    pub sections: Vec<Section>,
}

/// How much of some bytes stands in B.U.D. already, of [`ALL`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Stands {
    /// In a content as it is.
    pub whole: u32,
    /// In an opened one.
    pub inside: u32,
}

impl Stands {
    const fn of(self, inside: bool) -> u32 {
        if inside {
            self.inside
        } else {
            self.whole
        }
    }
}

/// Says where bytes stand in B.U.D. already.
pub type Where<'a> = &'a dyn Fn(&[u8]) -> Stands;

/// Says what content a photograph is a copy of.
pub type Whose<'a> = &'a dyn Fn(&[u8]) -> Option<Original>;

/// What a writer wants opened.
#[derive(Clone, Copy)]
pub struct Wish<'a> {
    /// Photographs together, in bytes.
    pub photos: usize,
    /// Where bytes stand in B.U.D. already, when there is anything to ask.
    pub stands: Option<Where<'a>>,
    /// The content a photograph is a copy of, when there is anything to ask.
    pub original: Option<Whose<'a>>,
}

/// The packed places of a content that are worth opening.
#[derive(Debug, Clone, Default)]
pub struct Found {
    /// They, in order.
    pub spots: Vec<Spot>,
    /// They lean on opened contents rather than on whole ones.
    pub inside: bool,
}

/// The most one stream may open to: a small file must not fill the phone.
const MOST_PLAIN: usize = 256 << 20;
/// A GIF of more pixels than these whose codes hold so many times their
/// length is left as it is: it is long to read and has little to gain.
const MANY_PIXELS: usize = 8 << 20;
const MANY_TIMES: usize = 24;
/// A frame of fewer bytes stays as it is.
const LEAST_FRAME: usize = 512;
/// Packages in packages are opened so deep.
const DEEPEST: u8 = 3;
/// The most packed places of one content.
const MOST_SPOTS: usize = 1 << 16;
/// A photograph or a picture smaller than this stays as it is.
const LEAST_PHOTO: usize = 4_096;
/// A section shorter than this is read with what stands around it, unless
/// its format tells its plane.
const LEAST_SECTION: usize = 32_768;
/// And one shorter than this always.
const LEAST_PICTURE: usize = 8_192;
/// Pictures farther apart than this, in sixteenths of a grey step, are not
/// asked for each other.
const STRANGER: u32 = 320;
/// A copy written from its original takes at most so many hundredths of its
/// file; else it is written by itself.
const WORTH: usize = 70;

/// Whether the content starts like a format that hides nothing a machine
/// could read: films, sound recordings, tighter archives.
fn sealed(b: &[u8]) -> bool {
    let head = b.get(..12).unwrap_or(b);
    head.get(4..8) == Some(b"ftyp")
        || (head.starts_with(b"RIFF") && head.ends_with(b"WEBP"))
        || [
            b"OggS".as_slice(),
            b"ID3",
            b"fLaC",
            b"\x1A\x45\xDF\xA3",
            b"\x28\xB5\x2F\xFD",
            b"\xFD7zXZ",
            b"7z\xBC\xAF\x27",
            b"Rar!",
            b"BZh",
        ]
        .iter()
        .any(|m| head.starts_with(m))
}

// --- finding ------------------------------------------------------------

/// The bytes a packed place can start with.
const STARTS: [bool; 256] = {
    let mut out = [false; 256];
    let starts = [0x50, 0x1F, 0x47, 0x48, 0x58, 0x68, 0x78, 0xFF, 0x89];
    let mut i = 0;
    while i < starts.len() {
        out[starts[i]] = true;
        i += 1;
    }
    out
};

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

/// Where the photograph that starts at `at` ends.
fn photo_end(b: &[u8], at: usize) -> Option<usize> {
    let mut i = at + 2;
    loop {
        if *b.get(i)? != 0xFF {
            return None;
        }
        match *b.get(i + 1)? {
            0xFF => i += 1,
            0xD9 => return Some(i + 2),
            0xD8 | 0x00 => return None,
            0x01 | 0xD0..=0xD7 => i += 2,
            marker => {
                let n = usize::from(*b.get(i + 2)?) << 8 | usize::from(*b.get(i + 3)?);
                i = i.checked_add(2 + n).filter(|&e| n >= 2 && e <= b.len())?;
                if marker == 0xDA {
                    // A scan ends at the first marker that is neither a
                    // stuffed byte nor a restart.
                    while *b.get(i)? != 0xFF || matches!(*b.get(i + 1)?, 0x00 | 0xD0..=0xD7) {
                        i += 1;
                    }
                }
            }
        }
    }
}

/// Where the PNG that starts at `at` ends.
fn picture_end(b: &[u8], at: usize) -> Option<usize> {
    let mut i = at + PNG.len();
    loop {
        let end = i.checked_add(be32(b, i)?)?.checked_add(12)?;
        if b.get(i + 4..i + 8)? == b"IEND" {
            return (end <= b.len()).then_some(end);
        }
        i = end;
    }
}

/// One picture of a GIF: where its LZW block lies, and its sides.
struct Frame {
    from: usize,
    used: usize,
    sides: (usize, usize),
    /// Bytes between the block before and this one.
    gap: usize,
}

/// The pictures of the GIF that starts at `at`, and where it ends.
fn frames(b: &[u8], at: usize) -> Option<(Vec<Frame>, usize)> {
    let blocks = |mut i: usize| {
        while *b.get(i)? > 0 {
            i += 1 + usize::from(b[i]);
        }
        Some(i + 1)
    };
    let palette = |flags: u8| {
        if flags & 128 == 0 {
            0
        } else {
            6usize << (flags & 7)
        }
    };
    let mut out: Vec<Frame> = Vec::new();
    let mut i = at + 13 + palette(*b.get(at + 10)?);
    loop {
        match *b.get(i)? {
            0x3B => return Some((out, i + 1)),
            0x21 => i = blocks(i + 2)?,
            0x2C => {
                let sides = (u16_at(b, i + 5)?, u16_at(b, i + 7)?);
                let from = i + 10 + palette(*b.get(i + 9)?);
                i = blocks(from + 1)?;
                let before = out.last().map_or(from, |f| f.from + f.used);
                out.push(Frame {
                    from,
                    used: i - from,
                    sides,
                    gap: from - before,
                });
            }
            _ => return None,
        }
    }
}

/// The planes of a GIF's pictures. The same pixel of the picture before is
/// one picture and the bytes between them back.
fn rows(all: &[Frame]) -> Vec<Plane> {
    let index = |f: &Frame, back: usize| Plane {
        geometry: Geometry::Index {
            row: f.sides.0 as u32,
            back: back as u32,
        },
    };
    let back = |k: usize| {
        let (f, near) = (
            &all[k],
            all.get(k + 1).filter(|_| k == 0).unwrap_or(&all[k]),
        );
        let same = all.get(k.max(1) - 1).is_some_and(|b| b.sides == near.sides);
        let len = f.sides.0 * f.sides.1 + near.gap;
        if same && all.len() > 1 && len < 1 << 28 {
            len
        } else {
            0
        }
    };
    (0..all.len()).map(|k| index(&all[k], back(k))).collect()
}

/// Read a deflate stream quickly: its bytes, and how many it took.
fn glance(packed: &[u8]) -> Option<(Vec<u8>, usize)> {
    use miniz_oxide::inflate::core::{decompress, inflate_flags, DecompressorOxide};
    use miniz_oxide::inflate::TINFLStatus;
    let flags = inflate_flags::TINFL_FLAG_USING_NON_WRAPPING_OUTPUT_BUF;
    let mut state = Box::<DecompressorOxide>::default();
    let mut out = vec![0u8; packed.len().saturating_mul(2).clamp(4_096, 1 << 20)];
    let (mut taken, mut given) = (0, 0);
    loop {
        let (status, i, o) = decompress(&mut state, &packed[taken..], &mut out, given, flags);
        taken += i;
        given += o;
        match status {
            TINFLStatus::Done => {
                out.truncate(given);
                return Some((out, taken));
            }
            TINFLStatus::HasMoreOutput if out.len() < MOST_PLAIN => {
                out.resize((out.len() * 4).min(MOST_PLAIN), 0);
            }
            _ => return None,
        }
    }
}

/// Whether no machine shortens these bytes, by a look at sixteen places.
fn dense(b: &[u8]) -> bool {
    let step = (b.len() / crate::machine::SCENE_BYTES / 16).max(1);
    let scenes = b.chunks(crate::machine::SCENE_BYTES).step_by(step);
    let (mut all, mut even) = (0, 0);
    for s in scenes {
        all += 1;
        even += usize::from(straight::even(s));
    }
    even * 10 >= all * 9
}

fn kind_of(b: &[u8], deep: u8) -> Kind {
    if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Kind::Photo
    } else if b.starts_with(PNG) {
        Kind::Picture
    } else if deep < DEEPEST
        && [&b"PK\x03\x04"[..], b"%PDF", b"GIF8"]
            .iter()
            .any(|m| b.starts_with(m))
    {
        Kind::Package
    } else if font::is(b) {
        Kind::Font
    } else {
        Kind::Bytes
    }
}

/// A packed place as it is found, before it is known what it leans on.
struct Place0 {
    spot: Spot,
    /// Bytes it holds.
    held: usize,
    stands: Stands,
    dense: bool,
    inner: Vec<Place0>,
}

/// The packed places of `content` that are worth opening. A package that
/// stands in B.U.D. as it is stays whole; of a new version of one the parts
/// lean on the parts of the old.
#[must_use]
pub fn spots(content: &[u8], wish: Wish<'_>) -> Found {
    if sealed(content) {
        return Found::default();
    }
    let mut finder = Finder {
        stands: wish.stands,
        original: wish.original,
        room: MOST_PLAIN,
    };
    let found = finder.find(content, 0);
    let inside = leaning(&found, false) <= leaning(&found, true);
    let mut photos = wish.photos;
    Found {
        spots: settle(found, inside, &mut photos),
        inside,
    }
}

/// How many bytes of a content its places find in others, in opened ones or
/// in whole ones. Bytes inside a package count by the room they take in it.
fn leaning(found: &[Place0], inside: bool) -> u64 {
    let one = |p: &Place0| {
        let used = p.spot.used as u64;
        let own = used * u64::from(p.stands.of(inside)) / u64::from(ALL);
        own.max(leaning(&p.inner, inside) * used / (p.held as u64).max(1))
    };
    found.iter().map(one).sum()
}

fn settle(found: Vec<Place0>, inside: bool, photos: &mut usize) -> Vec<Spot> {
    let mut out = Vec::new();
    for p in found {
        let mut spot = p.spot;
        // What stands there already is found by its own bytes; the pixels of
        // a picture stand in opened contents.
        let there = match (inside, spot.kind) {
            (true, Kind::Picture | Kind::Frame | Kind::Font) => false,
            _ => p.stands.of(inside) * 2 > ALL,
        };
        let kind = match spot.kind {
            _ if there => spot.packed.then_some(Kind::Bytes),
            Kind::Photo if p.held <= *photos => {
                *photos -= p.held;
                Some(Kind::Photo)
            }
            Kind::Photo => None,
            Kind::Picture | Kind::Frame | Kind::Font => Some(spot.kind),
            Kind::Package => {
                spot.inner = settle(p.inner, inside, photos);
                if spot.inner.is_empty() {
                    (!p.dense).then_some(Kind::Bytes)
                } else {
                    Some(Kind::Package)
                }
            }
            Kind::Bytes => (!p.dense).then_some(Kind::Bytes),
        };
        if let Some(kind) = kind {
            spot.kind = kind;
            out.push(spot);
        }
    }
    out
}

struct Finder<'a> {
    stands: Option<Where<'a>>,
    original: Option<Whose<'a>>,
    /// Bytes that may still be opened.
    room: usize,
}

impl Finder<'_> {
    fn find(&mut self, content: &[u8], deep: u8) -> Vec<Place0> {
        let mut found = Vec::new();
        let mut i = 0;
        while i + 32 < content.len() && found.len() < MOST_SPOTS {
            let Some(step) = content[i..].iter().position(|b| STARTS[usize::from(*b)]) else {
                break;
            };
            i += step;
            let head = &content[i..];
            let photo = head.starts_with(&[0xFF, 0xD8, 0xFF]);
            let end = if photo {
                photo_end(content, i)
            } else if head.starts_with(PNG) {
                picture_end(content, i)
            } else {
                None
            };
            if let Some(end) = end {
                let kind = if photo { Kind::Photo } else { Kind::Picture };
                found.extend(self.place((i, end - i, false), &content[i..end], kind, deep));
                // Its own streams are not looked for one by one.
                i = end;
                continue;
            }
            if head.starts_with(b"GIF8") {
                if let Some((all, end)) = frames(content, i) {
                    found.extend(self.frames(content, &all));
                    i = end;
                    continue;
                }
            }
            let stream = announced(content, i).and_then(|from| {
                let (plain, used) = glance(content.get(from..)?)?;
                Some((from, plain, used))
            });
            if let Some((from, plain, used)) = stream.filter(|s| s.2 >= 48) {
                if plain.len() <= self.room {
                    self.room -= plain.len();
                    let kind = kind_of(&plain, deep);
                    found.extend(self.place((from, used, true), &plain, kind, deep));
                }
                i = from + used;
                continue;
            }
            i += 1;
        }
        found
    }

    /// The pictures of a GIF that are worth opening.
    fn frames(&mut self, content: &[u8], all: &[Frame]) -> Vec<Place0> {
        let shown: usize = all.iter().map(|f| f.sides.0 * f.sides.1).sum();
        let used: usize = all.iter().map(|f| f.used).sum();
        if shown > self.room || (shown > MANY_PIXELS && shown > used * MANY_TIMES) {
            return Vec::new();
        }
        self.room -= shown;
        let mut out = Vec::new();
        for (f, plane) in all.iter().zip(rows(all)) {
            if f.used < LEAST_FRAME {
                continue;
            }
            let held = &content[f.from..f.from + f.used];
            let stands = self.stands.map_or_else(Stands::default, |there| Stands {
                whole: there(held).whole,
                inside: crate::lzw::open(held).map_or(0, |p| there(&p.0).inside),
            });
            out.push(Place0 {
                spot: Spot {
                    from: f.from,
                    used: f.used,
                    packed: false,
                    kind: Kind::Frame,
                    inner: Vec::new(),
                    plane: Some(plane),
                    original: None,
                },
                held: f.used,
                stands,
                dense: false,
                inner: Vec::new(),
            });
        }
        out
    }

    /// The place that starts at `at.0`, takes `at.1` bytes, is packed when
    /// `at.2` says so, and holds `held`. `None` when nothing is gained there.
    fn place(
        &mut self,
        at: (usize, usize, bool),
        held: &[u8],
        kind: Kind,
        deep: u8,
    ) -> Option<Place0> {
        if kind == Kind::Photo && held.len() < LEAST_PHOTO {
            return None;
        }
        let mut stands = Stands::default();
        if let Some(there) = self.stands {
            stands = there(held);
            if kind == Kind::Picture {
                stands.inside = pixels(held).map_or(0, |p| there(&p.0).inside);
            } else if kind == Kind::Font {
                stands.inside = font::open(held).map_or(0, |f| there(&f).inside);
            }
        }
        let dense = matches!(kind, Kind::Bytes | Kind::Package) && dense(held);
        if kind == Kind::Bytes && dense && stands == Stands::default() {
            return None;
        }
        let inner = if kind == Kind::Package {
            self.find(held, deep + 1)
        } else {
            Vec::new()
        };
        let asks = kind == Kind::Photo && stands.whole.max(stands.inside) * 2 <= ALL;
        let original = self.original.filter(|_| asks).and_then(|whose| whose(held));
        let (from, used, packed) = at;
        Some(Place0 {
            spot: Spot {
                from,
                used,
                packed,
                kind,
                inner: Vec::new(),
                plane: None,
                original,
            },
            held: held.len(),
            stands,
            dense,
            inner,
        })
    }
}

// --- opening and closing ------------------------------------------------

/// Open the deflate stream `packed`: its bytes and the corrections.
fn inflate(packed: &[u8]) -> Option<(Vec<u8>, Vec<u8>, usize)> {
    let mut opener = PreflateStreamProcessor::new(&PreflateConfig {
        max_chain_length: 4096,
        plain_text_limit: MOST_PLAIN,
        verify_compression: false,
    });
    let r = opener.decompress(packed).ok()?;
    if !opener.is_done() {
        return None;
    }
    let plain = opener.detach_plain_text().text().to_vec();
    Some((plain, r.corrections, r.compressed_size))
}

fn deflate(plain: &[u8], corrections: &[u8]) -> Option<Vec<u8>> {
    recreate_whole_deflate_stream(plain, corrections).ok()
}

impl Spot {
    /// Its bytes in `content`.
    #[must_use]
    pub fn held<'a>(&self, content: &'a [u8]) -> Option<&'a [u8]> {
        content.get(self.from..self.from.checked_add(self.used)?)
    }

    /// Open the place whose bytes in the content are `held`. `None` when it
    /// does not come back or opening it gains nothing.
    #[must_use]
    pub fn open(&self, held: &[u8], originals: &Originals<'_>) -> Option<Shown> {
        let comes_back = |s: &Shown| {
            let place = Place {
                packed: self.packed,
                kind: self.kind,
                shown: &s.bytes,
                fix: &s.corrections,
                held: s.held,
                originals,
            };
            place.close().as_deref() == Some(held)
        };
        // Of a package that does not, only the places that do are opened.
        let once = self.look(held, false, originals).filter(&comes_back);
        match self.kind {
            Kind::Package => once.or_else(|| self.look(held, true, originals).filter(&comes_back)),
            _ => once,
        }
    }

    /// Open the place for a writer that opens the whole object before it lets
    /// go of the content: there the bytes are compared, once.
    #[must_use]
    pub fn show(&self, held: &[u8], originals: &Originals<'_>) -> Option<Shown> {
        self.look(held, false, originals)
    }

    /// The originals it leans on: their names, and their places among the
    /// references.
    pub(crate) fn leans(&self, out: &mut Vec<(u32, usize)>) {
        let own = self.original.map(|o| (o.name, o.place));
        out.extend(own.filter(|o| !out.contains(o)));
        self.inner.iter().for_each(|s| s.leans(out));
    }

    /// The photograph `held` as a copy of its original, when that is worth it.
    fn copied(&self, held: &[u8], originals: &Originals<'_>) -> Option<Vec<u8>> {
        let o = self.original?;
        let of = picture(originals.iter().find(|w| w.0 == o.name)?.1)?;
        let coded = copy::encode(held, &of, o.name, o.turn).ok()?;
        (coded.len() * 100 < held.len() * WORTH).then_some(coded)
    }

    fn look(&self, held: &[u8], sure: bool, originals: &Originals<'_>) -> Option<Shown> {
        let (plain, mut corrections);
        let inner = if self.packed {
            let used;
            (plain, corrections, used) = inflate(held)?;
            if used != held.len() || corrections.len() * 3 > used {
                return None;
            }
            plain.as_slice()
        } else {
            corrections = Vec::new();
            held
        };
        let whole = |plane: Option<Plane>, len: usize| {
            vec![Section {
                from: 0,
                len,
                plane,
            }]
        };
        let (bytes, sections) = match self.kind {
            Kind::Bytes => (inner.to_vec(), whole(None, inner.len())),
            Kind::Photo | Kind::Font if font::is(inner) => {
                let font = font::open(inner)?;
                let len = font.len();
                (font, whole(None, len))
            }
            Kind::Photo | Kind::Font => {
                let coded = self.copied(inner, originals).or_else(|| {
                    let coded = bud_codec::jpeg::encode_once(inner).ok();
                    coded.filter(|c| c.len() * 100 < inner.len() * 97)
                })?;
                let len = coded.len();
                (coded, whole(None, len))
            }
            Kind::Picture => {
                let (video, plane) = pixels(inner)?;
                let len = video.len();
                (video, whole(plane, len))
            }
            Kind::Frame => {
                let pixels;
                (pixels, corrections) = crate::lzw::open(inner)?;
                let len = pixels.len();
                (pixels, whole(self.plane, len))
            }
            Kind::Package => {
                let one = |s: &Spot| {
                    let held = s.held(inner)?;
                    if sure {
                        s.open(held, originals)
                    } else {
                        s.show(held, originals)
                    }
                };
                let all = self.inner.iter().map(one).collect();
                let o = assemble(inner, &self.inner, all)?;
                (o.video, o.sections)
            }
        };
        Some(Shown {
            bytes,
            corrections,
            held: inner.len() as u64,
            sections,
        })
    }
}

/// The video of a content whose packed places are open: their count; of every
/// one the gap before it, its shown length, its kind and its corrections'
/// length, and what it held when that is something else; the corrections; the
/// content with the shown bytes in their places. `None` when nothing opened.
#[must_use]
pub fn assemble(content: &[u8], spots: &[Spot], shown: Vec<Option<Shown>>) -> Option<Opened> {
    let open: Vec<(&Spot, Shown)> = spots
        .iter()
        .zip(shown)
        .filter_map(|(s, o)| Some((s, o?)))
        .collect();
    if open.is_empty() {
        return None;
    }
    let mut video = Vec::new();
    put_varint(&mut video, open.len() as u64);
    let mut end = 0;
    for (s, o) in &open {
        put_varint(&mut video, (s.from - end) as u64);
        put_varint(
            &mut video,
            (o.bytes.len() as u64) << 3 | s.kind.mark(s.packed),
        );
        if s.packed || s.kind == Kind::Frame {
            put_varint(&mut video, o.corrections.len() as u64);
        }
        if !matches!(s.kind, Kind::Bytes | Kind::Frame) {
            put_varint(&mut video, o.held);
        }
        end = s.from + s.used;
    }
    for (_, o) in &open {
        video.extend_from_slice(&o.corrections);
    }
    let mut sections = Vec::new();
    end = 0;
    for (s, o) in &open {
        video.extend_from_slice(&content[end..s.from]);
        let at = video.len();
        let own = o.sections.iter().filter(|p| {
            let least = if p.plane.is_some() {
                LEAST_PICTURE
            } else {
                LEAST_SECTION
            };
            p.len >= least
        });
        sections.extend(own.map(|p| Section {
            from: at + p.from,
            ..*p
        }));
        video.extend_from_slice(&o.bytes);
        end = s.from + s.used;
    }
    video.extend_from_slice(&content[end..]);
    Some(Opened { video, sections })
}

/// Open every place of `content` that `wish` names, on up to `threads`
/// processors.
#[must_use]
pub fn open(
    content: &[u8],
    wish: Wish<'_>,
    originals: &Originals<'_>,
    threads: usize,
) -> Option<Opened> {
    let spots = spots(content, wish).spots;
    let shown = crate::wide(spots.len(), threads, |k| {
        spots[k].open(spots[k].held(content)?, originals)
    });
    assemble(content, &spots, shown)
}

/// A content as another one sees it that leans on it: every deflate stream
/// read, nothing kept to pack it again.
#[must_use]
pub fn shelf(content: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(content.len());
    if !sealed(content) {
        lay_out(content, 0, &mut out);
    } else {
        out.extend_from_slice(content);
    }
    out
}

fn lay_out(content: &[u8], deep: u8, out: &mut Vec<u8>) {
    let (mut i, mut end) = (0, 0);
    while i + 32 < content.len() {
        let Some(step) = content[i..].iter().position(|b| STARTS[usize::from(*b)]) else {
            break;
        };
        i += step;
        let head = &content[i..];
        let closed = if head.starts_with(&[0xFF, 0xD8, 0xFF]) {
            photo_end(content, i)
        } else {
            None
        };
        if let Some(end) = closed {
            i = end;
            continue;
        }
        if head.starts_with(PNG) {
            if let Some(to) = picture_end(content, i) {
                if let Some((video, _)) = pixels(&content[i..to]) {
                    out.extend_from_slice(&content[end..i]);
                    out.extend_from_slice(&video);
                    end = to;
                }
                i = to;
                continue;
            }
        }
        if head.starts_with(b"GIF8") {
            if let Some((all, to)) = frames(content, i) {
                for f in all {
                    let next = f.from + f.used;
                    if let Some((pixels, _)) = crate::lzw::open(&content[f.from..next]) {
                        if out.len() + pixels.len() <= MOST_PLAIN {
                            out.extend_from_slice(&content[end..f.from]);
                            out.extend_from_slice(&pixels);
                            end = next;
                        }
                    }
                }
                i = to;
                continue;
            }
        }
        let stream = announced(content, i).and_then(|from| {
            let (plain, used) = glance(content.get(from..)?)?;
            Some((from, plain, used))
        });
        if let Some((from, plain, used)) = stream.filter(|s| s.2 >= 48) {
            if out.len() + plain.len() <= MOST_PLAIN {
                out.extend_from_slice(&content[end..from]);
                match kind_of(&plain, deep) {
                    Kind::Package => lay_out(&plain, deep + 1, out),
                    Kind::Picture => match pixels(&plain) {
                        Some((video, _)) => out.extend_from_slice(&video),
                        None => out.extend_from_slice(&plain),
                    },
                    Kind::Font => out.extend_from_slice(&font::open(&plain).unwrap_or(plain)),
                    _ => out.extend_from_slice(&plain),
                }
                end = from + used;
            }
            i = from + used;
            continue;
        }
        i += 1;
    }
    out.extend_from_slice(&content[end..]);
}

fn take<'a>(b: &mut &'a [u8], n: u64) -> Option<&'a [u8]> {
    let (head, rest) = b.split_at_checked(usize::try_from(n).ok()?)?;
    *b = rest;
    Some(head)
}

/// An opened content on its way back: every place packs on its own.
#[derive(Debug)]
pub struct Closing<'a> {
    /// The gap before each place, and the place.
    places: Vec<(&'a [u8], Place<'a>)>,
    rest: &'a [u8],
}

/// One place to pack again.
#[derive(Debug, Clone, Copy)]
pub struct Place<'a> {
    /// It goes into a deflate stream.
    pub packed: bool,
    /// What it holds.
    pub kind: Kind,
    /// What the video shows of it.
    pub shown: &'a [u8],
    /// The corrections of the deflate stream, or a frame's notes.
    pub fix: &'a [u8],
    /// Bytes it holds.
    pub held: u64,
    /// What photographs in it may be copies of.
    pub originals: &'a Originals<'a>,
}

impl Place<'_> {
    /// Pack it. `None` when the video does not hold it.
    #[must_use]
    pub fn close(&self) -> Option<Vec<u8>> {
        let shown = self.shown;
        let inner = match self.kind {
            Kind::Bytes => std::borrow::Cow::Borrowed(shown),
            Kind::Photo | Kind::Font if shown.first() == Some(&font::FIRST) => {
                font::close(shown)?.into()
            }
            Kind::Photo | Kind::Font => self.photo()?.into(),
            Kind::Picture => close_pixels(shown)?.into(),
            Kind::Package => close(shown, self.originals, 1)?.into(),
            Kind::Frame => return crate::lzw::close(shown, self.fix),
        };
        if inner.len() as u64 != self.held {
            return None;
        }
        if self.packed {
            deflate(&inner, self.fix)
        } else {
            Some(inner.into_owned())
        }
    }

    fn photo(&self) -> Option<Vec<u8>> {
        match copy::original(self.shown) {
            Some(name) => {
                let of = picture(self.originals.iter().find(|w| w.0 == name)?.1)?;
                copy::decode(self.shown, &of, self.held).ok()
            }
            None => bud_codec::jpeg::decode(self.shown, self.held).ok(),
        }
    }

    /// The names of the originals it needs.
    pub fn names(&self, out: &mut Vec<u32>) {
        match self.kind {
            Kind::Photo => out.extend(copy::original(self.shown).filter(|n| !out.contains(n))),
            Kind::Package => {
                let inner = Closing::new(self.shown, self.originals);
                let places = inner.iter().flat_map(|c| &c.places);
                places.for_each(|p| p.1.names(out));
            }
            _ => {}
        }
    }

    /// The originals it needs: a worker gets no others.
    #[must_use]
    pub fn needs(&self) -> Vec<(u32, &'_ [u8])> {
        let mut names = Vec::new();
        self.names(&mut names);
        let needed = self.originals.iter().filter(|w| names.contains(&w.0));
        needed.copied().collect()
    }
}

impl<'a> Closing<'a> {
    /// Read the places of an opened content. `None` when the video holds none.
    #[must_use]
    pub fn new(video: &'a [u8], originals: &'a Originals<'a>) -> Option<Self> {
        let mut rest = video;
        let count = take_varint(&mut rest).filter(|n| (1..=MOST_SPOTS as u64).contains(n))?;
        // Gap, shown length and kind, corrections, held.
        let mut table = Vec::new();
        for _ in 0..count {
            let gap = take_varint(&mut rest)?;
            let shown = take_varint(&mut rest)?;
            let (kind, packed) = Kind::read(shown);
            let noted = packed || kind == Kind::Frame;
            let fix = if noted { take_varint(&mut rest)? } else { 0 };
            let held = match kind {
                Kind::Bytes | Kind::Frame => shown >> 3,
                _ => take_varint(&mut rest).filter(|h| *h <= MOST_PLAIN as u64)?,
            };
            table.push((gap, shown, fix, held));
        }
        let mut fixes = Vec::new();
        for t in &table {
            fixes.push(take(&mut rest, t.2)?);
        }
        let mut places = Vec::new();
        for (&(gap, shown, _, held), fix) in table.iter().zip(fixes) {
            let gap = take(&mut rest, gap)?;
            let (kind, packed) = Kind::read(shown);
            let place = Place {
                packed,
                kind,
                shown: take(&mut rest, shown >> 3)?,
                fix,
                held,
                originals,
            };
            places.push((gap, place));
        }
        Some(Self { places, rest })
    }

    /// How many places there are.
    #[must_use]
    pub fn count(&self) -> usize {
        self.places.len()
    }

    /// Place `k`.
    #[must_use]
    pub fn place(&self, k: usize) -> Option<Place<'a>> {
        self.places.get(k).map(|p| p.1)
    }

    /// The content, its places packed.
    #[must_use]
    pub fn finish(&self, packed: &[Option<Vec<u8>>]) -> Option<Vec<u8>> {
        let mut out = Vec::new();
        for (p, packed) in self.places.iter().zip(packed) {
            out.extend_from_slice(p.0);
            out.extend_from_slice(packed.as_ref()?);
        }
        out.extend_from_slice(self.rest);
        (packed.len() == self.places.len()).then_some(out)
    }
}

/// Pack an opened content again, on up to `threads` processors. `None` when
/// the video does not hold one.
#[must_use]
pub fn close(video: &[u8], originals: &Originals<'_>, threads: usize) -> Option<Vec<u8>> {
    let closing = Closing::new(video, originals)?;
    let packed = crate::wide(closing.count(), threads, |k| closing.places[k].1.close());
    closing.finish(&packed)
}

// --- PNG ----------------------------------------------------------------

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";

/// Whether `content` is a photograph or a picture copies are made of.
#[must_use]
pub fn is_picture(content: &[u8]) -> bool {
    content.starts_with(&[0xFF, 0xD8, 0xFF]) || content.starts_with(PNG)
}

/// The picture of a content that is one: a JPEG, or a PNG of eight bits.
#[must_use]
pub fn picture(content: &[u8]) -> Option<Picture> {
    if !content.starts_with(PNG) {
        return Picture::of(content).ok();
    }
    let (row, height, channels, depth, kind) = shape(content)?;
    let (video, _) = pixels(content)?;
    let rows = video.get(video.len().checked_sub(row * height)?..)?;
    let eight = depth == 8 && kind != 3;
    eight.then(|| Picture::flat(row / channels, height, channels, rows))?
}

/// What a content that is a picture looks like from far away.
#[must_use]
pub fn look(content: &[u8]) -> Option<Look> {
    if content.starts_with(PNG) {
        return picture(content).map(|p| p.look());
    }
    is_picture(content).then(|| Look::of(content))?
}

/// The nearest of `looks` a photograph that looks like `copy` may have been
/// made from, and how it was turned. Of those equally near the largest.
#[must_use]
pub fn nearest_look(copy: &Look, looks: &[Option<Look>]) -> Option<(usize, u8)> {
    let far = |(k, l): (usize, &Option<Look>)| {
        let l = l.as_ref()?;
        let (far, turn) = l.far(copy).filter(|f| f.0 <= STRANGER)?;
        Some((far, u64::from(l.w) * u64::from(l.h), k, turn))
    };
    let all: Vec<_> = looks.iter().enumerate().filter_map(far).collect();
    let least = all.iter().map(|a| a.0).min()?;
    let near = all.into_iter().filter(|a| a.0 <= least + 24);
    near.max_by_key(|a| (a.1, std::cmp::Reverse(a.0)))
        .map(|a| (a.2, a.3))
}

/// What the photographs in `content` look like, at most `most` of them.
#[must_use]
pub fn looks(content: &[u8], most: usize) -> Vec<Look> {
    let found = std::cell::RefCell::new(Vec::new());
    let see = |held: &[u8]| {
        if found.borrow().len() < most {
            found.borrow_mut().extend(Look::of(held));
        }
        None
    };
    let wish = Wish {
        photos: MOST_PLAIN,
        stands: None,
        original: Some(&see),
    };
    let _ = spots(content, wish);
    found.into_inner()
}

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
fn pixels(content: &[u8]) -> Option<(Vec<u8>, Option<Plane>)> {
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
    let (plain, corrections, used) = inflate(packed.get(2..)?)?;
    let tail = packed.get(2 + used..)?;
    if plain.len() != (row + 1).checked_mul(height)? || tail != adler(&plain).to_be_bytes() {
        return None;
    }
    let mut filters = Vec::with_capacity(height);
    let mut picture = vec![0u8; row * height];
    for (y, line) in plain.chunks_exact(row + 1).enumerate() {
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
    for n in [before.len(), after.len(), corrections.len(), lengths.len()] {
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
    head.extend_from_slice(&corrections);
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
    let geometry = if kind == 3 && depth == 8 {
        Geometry::Index { row, back: 0 }
    } else if depth < 8 || number.check().is_err() {
        Geometry::Record { step: row, band: 0 }
    } else {
        number
    };
    let plane = geometry.check().is_ok().then_some(Plane { geometry });
    Some((video, plane))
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
