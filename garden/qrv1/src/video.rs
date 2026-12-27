//! The QR video of a content, and the video of its differences.
//!
//! ```text
//! content            the person's bytes
//!   | a packed format is opened first, so the video shows what is inside
//!   | cut into scenes of 2 911 bytes, each drawn as one QR symbol
//! content video      N symbols, version 40-L
//!   | the machine expects each scene from the ones before it
//! difference video   N symbols: the first scene, then what each next scene
//!   |                has that the machine did not expect
//! object             the same bytes without the symbols' patterns: what the
//!                    network stores
//! ```
//!
//! Every arrow turns back exactly. [`Object::open`] plays the differences,
//! draws every scene of the content video and takes the content from the
//! symbols it reads: there is no way to the content that is not the video.

use crate::fmd2::{self, Geometry, MachineError, Number, Scene, Watch, SCENE_BYTES};
use crate::plane::{self, Plane};
use crate::qr::{Layouts, QrError, Symbol};
use crate::unpack::{self, Form};
use sha2::{Digest, Sha256};

/// The first byte of every frame.
const FRAME: u8 = 0xBD;
/// A scene of the content video.
const WHOLE: u8 = b'V';
/// The reference scene of a difference video: the cover and scene 1.
const REFERENCE: u8 = b'R';
/// A later scene of a difference video.
const DIFFERENCE: u8 = b'F';
/// The first bytes of an object.
const MAGIC: [u8; 4] = *b"BQV1";
/// Most bytes of one scene's difference that still fit a frame.
const MOST: usize = 2_940;
/// The longest content one object carries.
const MAX_CONTENT: u64 = 1 << 30;

/// Why a video or an object was refused.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VideoError {
    /// Not a frame of a B.U.D. video.
    NotAFrame,
    /// Frame `0` of the pair is missing; the other is the count.
    Missing(u64, u64),
    /// Two frames of one place disagree.
    Conflict(u64),
    /// The object ends early or its cover does not read.
    Cover,
    /// The content is longer than a gibibyte.
    TooLong(u64),
    /// A reference named by the cover was not given.
    Reference([u8; 32]),
    /// What was read is not what was written.
    Mismatch,
    /// A symbol did not read.
    Qr(QrError),
    /// The machine refused the stream.
    Machine(MachineError),
}

impl std::fmt::Display for VideoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotAFrame => write!(f, "not a frame of a B.U.D. video"),
            Self::Missing(i, n) => write!(f, "frame {i} of {n} is missing"),
            Self::Conflict(i) => write!(f, "two frames claim place {i}"),
            Self::Cover => write!(f, "the cover does not read"),
            Self::TooLong(n) => write!(f, "{n} bytes are more than one object carries"),
            Self::Reference(id) => write!(f, "a nearest scene is not here: {:02x?}", &id[..4]),
            Self::Mismatch => write!(f, "the video read back is not the one written"),
            Self::Qr(e) => write!(f, "{e}"),
            Self::Machine(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for VideoError {}

impl From<QrError> for VideoError {
    fn from(e: QrError) -> Self {
        Self::Qr(e)
    }
}

impl From<MachineError> for VideoError {
    fn from(e: MachineError) -> Self {
        Self::Machine(e)
    }
}

pub(crate) fn put_varint(out: &mut Vec<u8>, mut v: u64) {
    while v >= 128 {
        out.push((v & 127) as u8 | 128);
        v >>= 7;
    }
    out.push(v as u8);
}

pub(crate) fn take_varint(bytes: &mut &[u8]) -> Option<u64> {
    let mut v = 0u64;
    for i in 0..10 {
        let (&b, rest) = bytes.split_first()?;
        *bytes = rest;
        if i == 9 && b > 1 {
            return None;
        }
        v |= u64::from(b & 127) << (7 * i);
        if b < 128 {
            return if b == 0 && i > 0 { None } else { Some(v) };
        }
    }
    None
}

fn take<'a>(bytes: &mut &'a [u8], n: usize) -> Option<&'a [u8]> {
    let (head, rest) = bytes.split_at_checked(n)?;
    *bytes = rest;
    Some(head)
}

/// The payload of one symbol.
fn frame(kind: u8, index: u64, count: u64, body: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(body.len() + 12);
    out.extend([FRAME, kind]);
    put_varint(&mut out, index);
    put_varint(&mut out, count);
    out.extend_from_slice(body);
    out
}

struct Frame<'a> {
    kind: u8,
    index: u64,
    count: u64,
    body: &'a [u8],
}

fn parse_frame(payload: &[u8]) -> Result<Frame<'_>, VideoError> {
    let mut rest = payload;
    let parsed = (|| {
        let head = take(&mut rest, 2)?;
        if head[0] != FRAME || !matches!(head[1], WHOLE | REFERENCE | DIFFERENCE) {
            return None;
        }
        let index = take_varint(&mut rest)?;
        let count = take_varint(&mut rest)?;
        (index < count).then_some((head[1], index, count))
    })();
    let (kind, index, count) = parsed.ok_or(VideoError::NotAFrame)?;
    Ok(Frame {
        kind,
        index,
        count,
        body: rest,
    })
}

/// The payload of one symbol of the content video.
///
/// WIRING: a page that plays a video draws single scenes with it.
#[must_use]
pub fn scene_frame(scene: &[u8], index: u64, count: u64) -> Vec<u8> {
    frame(WHOLE, index, count, scene)
}

/// The scenes of a content.
pub fn scenes(content: &[u8]) -> impl Iterator<Item = &[u8]> {
    content.chunks(SCENE_BYTES)
}

/// The symbols' payloads of the content video.
#[must_use]
pub fn content_frames(content: &[u8]) -> Vec<Vec<u8>> {
    let count = content.len().div_ceil(SCENE_BYTES) as u64;
    scenes(content)
        .enumerate()
        .map(|(i, s)| scene_frame(s, i as u64, count))
        .collect()
}

/// The root of a content's QR video: a Merkle root over its scenes. A path
/// from one scene to it proves that the symbol in hand belongs to that video.
///
/// WIRING: the storage path keeps it beside the content id, which it does not
/// replace.
#[must_use]
pub fn video_root(content: &[u8]) -> [u8; 32] {
    let mut row: Vec<[u8; 32]> = scenes(content)
        .enumerate()
        .map(|(i, s)| {
            let mut h = Sha256::new();
            h.update(b"BDLM_QR_SCENE_V1");
            h.update((i as u64).to_le_bytes());
            h.update(s);
            h.finalize().into()
        })
        .collect();
    while row.len() > 1 {
        row = row
            .chunks(2)
            .map(|pair| match pair {
                [a, b] => {
                    let mut h = Sha256::new();
                    h.update(b"BDLM_QR_NODE_V1");
                    h.update(a);
                    h.update(b);
                    h.finalize().into()
                }
                other => other.first().copied().unwrap_or([0; 32]),
            })
            .collect();
    }
    let mut h = Sha256::new();
    h.update(b"BDLM_QR_VIDEO_V1");
    h.update((content.len() as u64).to_le_bytes());
    h.update(row.first().copied().unwrap_or([0; 32]));
    h.finalize().into()
}

/// How a content's scenes are written.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Writing {
    /// Whole: no difference is smaller.
    Whole,
    /// As differences.
    Difference {
        /// The machine's table size.
        level: u8,
        /// The plane of the bytes.
        geometry: Geometry,
        /// Branch distances were turned into places first.
        branches: bool,
    },
}

/// A content's QR video, stored as its differences.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Object {
    /// The content's length.
    pub len: u64,
    /// What the video shows of the content.
    pub form: Form,
    /// The bytes the video shows: `len`, unless it was opened.
    pub shown: u64,
    /// How the scenes are written.
    pub writing: Writing,
    /// The roots of the videos the machine reads first: the nearest scenes.
    pub references: Vec<[u8; 32]>,
    /// The first eight bytes of the content's [`video_root`].
    pub check: [u8; 8],
    /// Every scene's difference, one after another.
    pub bytes: Vec<u8>,
    /// Where each scene's difference ends. Known to the writer; a reader
    /// finds it by opening the object.
    pub ends: Vec<usize>,
}

impl Object {
    /// Take the QR video of `content` and write it as differences: open it
    /// when it is packed, find its plane, and keep whatever is smallest.
    /// `references` are videos the reader also has, nearest last.
    ///
    /// # Errors
    ///
    /// [`VideoError::TooLong`] and what the machine refuses.
    pub fn make(
        content: &[u8],
        references: &[&[u8]],
        watch: &mut dyn Watch,
    ) -> Result<Self, VideoError> {
        Self::make_at(content, usize::MAX, references, watch)
    }

    /// [`Self::make`], with a [`fmd2::QUICK`] machine for the lines of a
    /// video longer than `patience` bytes.
    ///
    /// # Errors
    ///
    /// As [`Self::make`].
    pub fn make_at(
        content: &[u8],
        patience: usize,
        references: &[&[u8]],
        watch: &mut dyn Watch,
    ) -> Result<Self, VideoError> {
        let known: usize = references.iter().map(|r| r.len()).sum();
        let level = |video: &[u8], plane: Option<Plane>| {
            let lines = plane.is_some_and(|p| matches!(p.geometry, Geometry::Line { .. }));
            let quick = lines && video.len() > patience;
            plane::level_for(video.len() + known) | if quick { fmd2::QUICK } else { 0 }
        };
        let beside = |p: Plane| if known > 0 { p.beside() } else { p };
        if let Some(o) = unpack::open(content) {
            // Codec 5 leaves a second machine only the photo's header.
            let find = || match o.form {
                Form::Photo if o.video.len() > 65_536 => None,
                _ => plane::find(&o.video),
            };
            let plane = o.plane.or_else(find).map(beside);
            let made = Self::film(
                content,
                o.form,
                &o.video,
                level(&o.video, plane),
                plane,
                references,
                watch,
            )?;
            if made.bytes.len() < content.len() {
                return Ok(made);
            }
        }
        let plane = plane::find(content).map(beside);
        Self::write(content, level(content, plane), plane, references, watch)
    }

    /// Write `content` as it is, as the differences of its QR video on
    /// `plane`, or whole without one.
    ///
    /// # Errors
    ///
    /// As [`Self::make`].
    pub fn write(
        content: &[u8],
        level: u8,
        plane: Option<Plane>,
        references: &[&[u8]],
        watch: &mut dyn Watch,
    ) -> Result<Self, VideoError> {
        Self::film(
            content,
            Form::Plain,
            content,
            level,
            plane,
            references,
            watch,
        )
    }

    fn film(
        content: &[u8],
        form: Form,
        video: &[u8],
        level: u8,
        plane: Option<Plane>,
        references: &[&[u8]],
        watch: &mut dyn Watch,
    ) -> Result<Self, VideoError> {
        let len = content.len() as u64;
        let shown = video.len() as u64;
        if len.max(shown) > MAX_CONTENT {
            return Err(VideoError::TooLong(len.max(shown)));
        }
        let root = video_root(content);
        let mut check = [0u8; 8];
        check.copy_from_slice(&root[..8]);
        let whole = Self {
            len,
            form,
            shown,
            writing: Writing::Whole,
            references: Vec::new(),
            check,
            bytes: Vec::new(),
            ends: Self::whole_ends(video.len()),
        };
        if let Some(Plane { geometry, branches }) = plane {
            let mut placed;
            let read = if branches {
                placed = video.to_vec();
                crate::branch::to_places(&mut placed);
                placed.as_slice()
            } else {
                video
            };
            let d = fmd2::encode(read, level, geometry, references, watch)?;
            let mut from = 0;
            let fits = d.ends.iter().all(|&end| {
                let ok = end - from <= MOST;
                from = end;
                ok
            });
            if d.bytes.len() < video.len() && fits {
                return Ok(Self {
                    writing: Writing::Difference {
                        level,
                        geometry,
                        branches,
                    },
                    references: references.iter().map(|r| video_root(r)).collect(),
                    bytes: d.bytes,
                    ends: d.ends,
                    ..whole
                });
            }
        } else {
            show_whole(video, watch);
        }
        Ok(Self {
            bytes: video.to_vec(),
            ..whole
        })
    }

    fn whole_ends(len: usize) -> Vec<usize> {
        (1..=len.div_ceil(SCENE_BYTES))
            .map(|i| (i * SCENE_BYTES).min(len))
            .collect()
    }

    /// Scenes of the video.
    #[must_use]
    pub const fn count(&self) -> u64 {
        self.shown.div_ceil(SCENE_BYTES as u64)
    }

    /// The head of the reference scene: which machine, which plane, which
    /// nearest contents, and what must come out.
    fn cover(&self) -> Vec<u8> {
        let mut out = MAGIC.to_vec();
        let form = self.form.id() << 2;
        match &self.writing {
            Writing::Whole => out.push(form),
            Writing::Difference {
                level,
                geometry,
                branches,
            } => {
                out.push(form | 2 | u8::from(*branches));
                out.push(*level);
                match *geometry {
                    Geometry::Line { sep } => out.extend([0, sep]),
                    Geometry::Record { step, band } => {
                        out.push(1);
                        put_varint(&mut out, u64::from(step));
                        put_varint(&mut out, u64::from(band));
                    }
                    Geometry::Number(n) => {
                        out.push(2);
                        put_varint(&mut out, u64::from(n.row));
                        out.push(
                            n.width
                                | (n.channels << 3)
                                | (u8::from(n.swap) << 6)
                                | (u8::from(n.signed) << 7),
                        );
                        put_varint(&mut out, u64::from(n.offset));
                    }
                    Geometry::Code => out.push(3),
                }
                put_varint(&mut out, self.references.len() as u64);
                for r in &self.references {
                    out.extend_from_slice(r);
                }
            }
        }
        put_varint(&mut out, self.shown);
        if self.form != Form::Plain {
            put_varint(&mut out, self.len);
        }
        out.extend_from_slice(&self.check);
        out
    }

    /// The bytes the network stores: the cover, then the differences.
    #[must_use]
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = self.cover();
        out.extend_from_slice(&self.bytes);
        out
    }

    /// Read a stored object. Nothing in it is trusted yet; [`Self::open`]
    /// holds the content to the video's root.
    ///
    /// # Errors
    ///
    /// [`VideoError::Cover`] and [`VideoError::TooLong`].
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, VideoError> {
        let mut rest = bytes;
        let mut object = Self::read_cover(&mut rest).ok_or(VideoError::Cover)?;
        if object.len.max(object.shown) > MAX_CONTENT {
            return Err(VideoError::TooLong(object.len.max(object.shown)));
        }
        match object.writing {
            Writing::Whole if rest.len() as u64 != object.shown => return Err(VideoError::Cover),
            Writing::Whole => object.ends = Self::whole_ends(rest.len()),
            Writing::Difference { geometry, .. } => geometry.check()?,
        }
        object.bytes = rest.to_vec();
        Ok(object)
    }

    /// The cover at the start of `rest`, as an object without its scenes.
    fn read_cover(rest: &mut &[u8]) -> Option<Self> {
        if take(rest, 4)? != MAGIC {
            return None;
        }
        let kind = take(rest, 1)?[0];
        let form = Form::from_id(kind >> 2)?;
        let mut references = Vec::new();
        let writing = match kind & 3 {
            0 => Writing::Whole,
            branches @ (2 | 3) => {
                let level = take(rest, 1)?[0];
                let geometry = Self::read_geometry(rest)?;
                let n = take_varint(rest)?;
                if n > 8 {
                    return None;
                }
                for _ in 0..n {
                    references.push(take(rest, 32)?.try_into().ok()?);
                }
                Writing::Difference {
                    level,
                    geometry,
                    branches: branches == 3,
                }
            }
            _ => return None,
        };
        let shown = take_varint(rest)?;
        let len = match form {
            Form::Plain => shown,
            _ => take_varint(rest)?,
        };
        Some(Self {
            len,
            form,
            shown,
            writing,
            references,
            check: take(rest, 8)?.try_into().ok()?,
            bytes: Vec::new(),
            ends: Vec::new(),
        })
    }

    fn read_geometry(rest: &mut &[u8]) -> Option<Geometry> {
        let small = |v: u64| u32::try_from(v).ok();
        Some(match take(rest, 1)?[0] {
            0 => Geometry::Line {
                sep: take(rest, 1)?[0],
            },
            1 => Geometry::Record {
                step: small(take_varint(rest)?)?,
                band: small(take_varint(rest)?)?,
            },
            2 => {
                let row = small(take_varint(rest)?)?;
                let shape = take(rest, 1)?[0];
                Geometry::Number(Number {
                    row,
                    width: shape & 7,
                    channels: (shape >> 3) & 7,
                    swap: shape & 64 != 0,
                    signed: shape & 128 != 0,
                    offset: small(take_varint(rest)?)?,
                })
            }
            3 => Geometry::Code,
            _ => return None,
        })
    }

    /// The symbols' payloads of the difference video. The first is the
    /// reference: the cover and the first scene, which has nothing before
    /// it. Every other one is a scene's difference. Together the payloads
    /// carry exactly [`Self::to_bytes`].
    ///
    /// A first scene no machine shortens leaves no room for a long cover;
    /// the cover then stands alone in front.
    ///
    /// # Errors
    ///
    /// [`VideoError::Cover`] when the object was read from bytes and not
    /// opened yet, so the scenes' ends are not known.
    pub fn frames(&self) -> Result<Vec<Vec<u8>>, VideoError> {
        if self.ends.len() as u64 != self.count() {
            return Err(VideoError::Cover);
        }
        let mut reference = self.cover();
        let mut ends = self.ends.iter();
        let mut from = 0;
        if let Some(&first) = self.ends.first().filter(|&&n| reference.len() + n <= MOST) {
            reference.extend_from_slice(self.bytes.get(..first).ok_or(VideoError::Cover)?);
            ends.next();
            from = first;
        }
        let count = ends.len() as u64 + 1;
        let mut out = vec![frame(REFERENCE, 0, count, &reference)];
        for (&end, i) in ends.zip(1..) {
            let body = self.bytes.get(from..end).ok_or(VideoError::Cover)?;
            out.push(frame(DIFFERENCE, i, count, body));
            from = end;
        }
        Ok(out)
    }

    /// Put an object together from the frames of a difference video, in any
    /// order, repeated or not.
    ///
    /// # Errors
    ///
    /// [`VideoError`] for a missing frame, two frames that disagree, or a
    /// cover that does not read.
    pub fn from_frames<'a>(
        payloads: impl IntoIterator<Item = &'a [u8]>,
    ) -> Result<Self, VideoError> {
        let mut found = std::collections::BTreeMap::new();
        let mut count = 0;
        for p in payloads {
            let f = parse_frame(p)?;
            if f.kind == WHOLE || (f.index == 0) != (f.kind == REFERENCE) {
                return Err(VideoError::NotAFrame);
            }
            if count == 0 {
                count = f.count;
            }
            if f.count != count || *found.entry(f.index).or_insert(f.body) != f.body {
                return Err(VideoError::Conflict(f.index));
            }
        }
        let mut bytes = Vec::new();
        let mut ends = Vec::new();
        for i in 0..count.max(1) {
            let body = found.get(&i).ok_or(VideoError::Missing(i, count))?;
            bytes.extend_from_slice(body);
            ends.push(bytes.len());
        }
        let mut object = Self::from_bytes(&bytes)?;
        if count == object.count() + 1 {
            ends.remove(0);
        } else if count != object.count() {
            return Err(VideoError::Missing(count, object.count()));
        }
        let cover = bytes.len() - object.bytes.len();
        for end in &mut ends {
            *end = end.saturating_sub(cover);
        }
        object.ends = ends;
        Ok(object)
    }

    /// Play the video and read the content from it: [`Self::play`], then
    /// [`Self::finish`].
    ///
    /// # Errors
    ///
    /// As those two.
    pub fn open(
        &mut self,
        references: &[&[u8]],
        watch: &mut dyn Watch,
    ) -> Result<Vec<u8>, VideoError> {
        let video = self.play(references, watch)?;
        self.finish(&video)
    }

    /// Play the video.
    ///
    /// The machine gives scene after scene; each is drawn as the symbol of
    /// the content video and read back, and only what was read is returned.
    ///
    /// # Errors
    ///
    /// [`VideoError::Reference`] when `references` lacks one the cover
    /// names, and what the machine refuses.
    pub fn play(
        &mut self,
        references: &[&[u8]],
        watch: &mut dyn Watch,
    ) -> Result<Vec<u8>, VideoError> {
        let shown = usize::try_from(self.shown).map_err(|_| VideoError::TooLong(self.shown))?;
        let video = match &self.writing {
            Writing::Whole => {
                show_whole(&self.bytes, watch);
                self.bytes.clone()
            }
            Writing::Difference {
                level,
                geometry,
                branches,
            } => {
                let mut known = Vec::new();
                for id in &self.references {
                    let found = references.iter().find(|r| video_root(r) == *id);
                    known.push(*found.ok_or(VideoError::Reference(*id))?);
                }
                let mut ends = Ends {
                    watch,
                    ends: Vec::new(),
                };
                let mut read =
                    fmd2::decode(&self.bytes, shown, *level, *geometry, &known, &mut ends)?;
                self.ends = ends.ends;
                if *branches {
                    crate::branch::to_distances(&mut read);
                }
                read
            }
        };
        read_content_video(&video, &mut Layouts::default())
    }

    /// The content of a played video, held to the root in the cover.
    ///
    /// # Errors
    ///
    /// [`VideoError::Mismatch`] when the video is not the one that was
    /// written.
    pub fn finish(&self, video: &[u8]) -> Result<Vec<u8>, VideoError> {
        unpack::close(self.form, video, self.len)
            .filter(|content| video_root(content)[..8] == self.check)
            .ok_or(VideoError::Mismatch)
    }
}

/// A video no machine shortened: every scene is its own difference.
fn show_whole(content: &[u8], watch: &mut dyn Watch) {
    for (index, s) in scenes(content).enumerate() {
        watch.scene(Scene {
            index,
            content: s,
            difference: s,
            missed: s,
        });
    }
}

/// Notes where every scene's difference ends.
struct Ends<'a> {
    watch: &'a mut dyn Watch,
    ends: Vec<usize>,
}

impl Watch for Ends<'_> {
    fn scene(&mut self, scene: Scene<'_>) {
        let before = self.ends.last().copied().unwrap_or(0);
        self.ends.push(before + scene.difference.len());
        self.watch.scene(scene);
    }
}

/// Draw the content video symbol by symbol and return what the symbols say.
fn read_content_video(video: &[u8], layouts: &mut Layouts) -> Result<Vec<u8>, VideoError> {
    let count = video.len().div_ceil(SCENE_BYTES) as u64;
    let mut content = Vec::with_capacity(video.len());
    for (scene, i) in scenes(video).zip(0..) {
        let symbol = layouts.draw(&scene_frame(scene, i, count))?;
        let (seen, _) = layouts.read(&symbol)?;
        let f = parse_frame(&seen)?;
        if f.kind != WHOLE || f.index != i || f.count != count {
            return Err(VideoError::Missing(i, count));
        }
        content.extend_from_slice(f.body);
    }
    Ok(content)
}

/// Draw the symbols of a video's payloads.
///
/// # Errors
///
/// [`QrError::TooLong`] for a payload no symbol holds.
pub fn draw(payloads: &[Vec<u8>], layouts: &mut Layouts) -> Result<Vec<Symbol>, QrError> {
    payloads.iter().map(|p| layouts.draw(p)).collect()
}
