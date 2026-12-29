//! Everything a member writes, says or shows travels as QR codes.
//!
//! Before anything is sealed for the others it becomes a B.U.D. QR video
//! ([`bud_qrv`]): it is cut into scenes, each the content of one QR symbol,
//! and goes through the difference machine, which keeps of every scene only
//! what the ones before it do not say already. What is packed inside a
//! content, a picture or a document, is opened first, so the machine sees
//! what is in it. The phone that receives the video plays it: it draws every
//! symbol, reads it, and what the symbols say is the content. There is no way
//! around them.
//!
//! * A text, a profile, a picture, a voice message or a file is one video. A
//!   long one is several, four mebibytes of it in each, so that no phone has
//!   to hold a film in its memory to pass it on.
//! * A call is a video while it happens ([`Live`]): every piece of sound and
//!   picture is the content of the next symbol.
//!
//! There were two machines before this one ([`bud_qrv1`], until 1.1, and
//! [`bud_qrv2`], which 1.2 began with). What they wrote still plays, and a
//! phone that has no newer one is written to with the second ([`Hand`]). What
//! was kept before there were videos opens as well: it does not begin like
//! one.

use std::fs::File;
use std::io::{self, Read, Write};
use std::path::Path;

use bud_qrv::machine::{Blind, SCENE_BYTES};
use bud_qrv::qr::{Layouts, Symbol};
use bud_qrv::video::{scene_frame, Care, Object};

/// How a video begins, those of the machines before, and several of them.
const ONE: [u8; 4] = *b"BQV3";
const SECOND: [u8; 4] = *b"BQV2";
const FIRST: [u8; 4] = *b"BQV1";
const SEVERAL: [u8; 4] = *b"BQVP";
/// How every one of them begins, whichever comes after these.
const ANY: &[u8] = b"BQV";
/// How much of a long content is one video.
const PIECE: usize = 4 << 20;
/// The most a message says: what one carried before large files stayed with
/// whoever sent them, and its head.
const MESSAGE: u64 = 68 << 20;
/// A short video that says more than this, or than so many times its own
/// length, is none anybody's app wrote. A few hundred bytes can say a million
/// times as much, and a phone that plays them stands still or ends: what it
/// takes to play a message is bound to what it took to send it.
const LITTLE: u64 = 1 << 20;
const TIMES: u64 = 64;
/// What is packed in a content opens to so much when it is written, and to
/// twice as much when it is played: the apps before had no such bound.
const OPENED: u64 = 64 << 20;
/// The processors that write and play a long video.
const HANDS: usize = 2;
/// Up to here the symbols shown are those of the differences. Of what is
/// longer the scenes themselves are shown, a few at a time.
const SHORT: u64 = 96 * 1024;
/// The most scenes shown at once.
pub const SHOWN: u64 = 48;

/// Why something could not be filmed or played.
pub type Broken = String;
/// It was written with a machine that came after this app.
pub const LATER: &str = "later";

fn broken(e: impl std::fmt::Display) -> Broken {
    e.to_string()
}

/// The machine a video is written with.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Hand {
    /// The one of today.
    #[default]
    New,
    /// The one before, for whoever has no newer.
    Before,
}

fn care() -> Care {
    Care {
        threads: HANDS,
        // The whole video is played before the content is let go of.
        checked: false,
        ..Care::default()
    }
}

/// Film `content` beside `known`, which whoever plays it has too.
fn made(content: &[u8], known: &[&[u8]]) -> Result<Object, Broken> {
    let made = Object::make_wide(content, known, care()).map_err(broken)?;
    let played = |object: &Object| object.clone().open_wide(known, HANDS).map_err(broken);
    if made.shown <= OPENED && played(&made).is_ok_and(|said| said == content) {
        return Ok(made);
    }
    // Something in it was packed by nobody the machine knows: it stays
    // packed.
    let closed = Care {
        closed: true,
        ..care()
    };
    let made = Object::make_wide(content, known, closed).map_err(broken)?;
    let same = played(&made)? == content;
    same.then_some(made)
        .ok_or_else(|| "a video that says something else".into())
}

fn made_before(content: &[u8]) -> Result<Vec<u8>, Broken> {
    use bud_qrv2::video::{Care, Object};
    for closed in [false, true] {
        let care = Care {
            threads: HANDS,
            checked: false,
            closed,
            ..Care::default()
        };
        let made = Object::make_wide(content, &[], care).map_err(broken)?;
        if made.shown > OPENED {
            continue;
        }
        let said = made.clone().open_wide(&[], HANDS);
        if said.is_ok_and(|said| said == content) {
            return Ok(made.to_bytes());
        }
    }
    Err("a video that says something else".into())
}

fn one(content: &[u8], hand: Hand) -> Result<Vec<u8>, Broken> {
    match hand {
        Hand::New => Ok(made(content, &[])?.to_bytes()),
        Hand::Before => made_before(content),
    }
}

/// Film a piece of something large for somebody who has `known`: what stands
/// there already is an address and nothing else.
///
/// # Errors
///
/// When it cannot be filmed.
pub fn film_beside(content: &[u8], known: &[&[u8]]) -> Result<Vec<u8>, Broken> {
    Ok(made(content, known)?.to_bytes())
}

/// Play what [`film_beside`] made, beside the same contents: a piece of `long`
/// bytes.
///
/// # Errors
///
/// When it does not play, or is of another length.
pub fn play_beside(video: &[u8], known: &[&[u8]], long: usize) -> Result<Vec<u8>, Broken> {
    let mut object = Object::from_bytes(video).map_err(broken)?;
    fits(object.len, object.shown, long as u64)?;
    object.open_wide(known, HANDS).map_err(broken)
}

/// Whether a video that says `len` bytes, and shows `shown` to do it, may be
/// played where `most` are expected. Its cover tells both before it takes any
/// memory.
fn fits(len: u64, shown: u64, most: u64) -> Result<(), Broken> {
    if len > most.min(PIECE as u64) || shown > len.max(2 * OPENED) {
        return Err("a video that says too much".into());
    }
    Ok(())
}

/// The most a message may say that came as so many bytes.
fn said_by(video: &[u8]) -> u64 {
    (video.len() as u64)
        .saturating_mul(TIMES)
        .clamp(LITTLE, MESSAGE)
}

/// Whether these bytes are a video, or several.
#[must_use]
pub fn is_film(head: &[u8]) -> bool {
    [ONE, SECOND, FIRST, SEVERAL]
        .iter()
        .any(|m| head.starts_with(m))
}

/// Whether these bytes are a video of a machine this phone does not have yet.
/// They are no content: kept as one they would still be none when it has.
#[must_use]
pub fn is_later(head: &[u8]) -> bool {
    head.starts_with(ANY) && head.get(3).is_some_and(u8::is_ascii_digit) && !is_film(head)
}

/// Film a message. One that is long and says next to nothing makes a video no
/// phone would play ([`play`]): it goes as it is, and every app takes it so.
///
/// # Errors
///
/// When it is longer than a video can be.
pub fn film(content: &[u8], hand: Hand) -> Result<Vec<u8>, Broken> {
    let mut out = Vec::new();
    film_to(
        &mut io::Cursor::new(content),
        content.len() as u64,
        &mut out,
        hand,
    )?;
    if content.len() as u64 > said_by(&out) && !content.starts_with(ANY) {
        return Ok(content.to_vec());
    }
    Ok(out)
}

/// Film a file into another.
///
/// # Errors
///
/// When the storage refuses.
pub fn film_file(from: &Path, to: &Path, hand: Hand) -> Result<(), Broken> {
    let mut source = File::open(from).map_err(broken)?;
    let length = source.metadata().map_err(broken)?.len();
    let mut out = io::BufWriter::new(File::create(to).map_err(broken)?);
    film_to(&mut source, length, &mut out, hand)?;
    out.flush().map_err(broken)
}

fn film_to(
    source: &mut impl Read,
    length: u64,
    out: &mut impl Write,
    hand: Hand,
) -> Result<(), Broken> {
    let mut piece = Vec::new();
    let mut next = |piece: &mut Vec<u8>| {
        piece.clear();
        source
            .by_ref()
            .take(PIECE as u64)
            .read_to_end(piece)
            .map_err(broken)
    };
    next(&mut piece)?;
    if length <= PIECE as u64 {
        return out.write_all(&one(&piece, hand)?).map_err(broken);
    }
    out.write_all(&SEVERAL).map_err(broken)?;
    while !piece.is_empty() {
        let video = one(&piece, hand)?;
        let size = u32::try_from(video.len()).map_err(broken)?;
        out.write_all(&size.to_be_bytes()).map_err(broken)?;
        out.write_all(&video).map_err(broken)?;
        next(&mut piece)?;
    }
    Ok(())
}

fn play_one(video: &[u8], most: u64) -> Result<Vec<u8>, Broken> {
    if video.starts_with(&FIRST) {
        let mut object = bud_qrv1::video::Object::from_bytes(video).map_err(broken)?;
        fits(object.len, object.shown, most)?;
        return object.open(&[], &mut bud_qrv1::fmd2::Blind).map_err(broken);
    }
    if video.starts_with(&SECOND) {
        let mut object = bud_qrv2::video::Object::from_bytes(video).map_err(broken)?;
        fits(object.len, object.shown, most)?;
        return object.open_wide(&[], HANDS).map_err(broken);
    }
    play_beside(video, &[], most.min(PIECE as u64) as usize)
}

/// Play a message: what its symbols say. Something that is no video is from
/// before there were any, and is given back as it is.
///
/// # Errors
///
/// When a video does not play, or says something else than was filmed.
pub fn play(video: &[u8]) -> Result<Vec<u8>, Broken> {
    play_within(video, 0)
}

/// As [`play`], and one that says more than its length allows may take up to
/// `room` bytes: an app from before wrote it.
///
/// # Errors
///
/// As [`play`].
pub fn play_within(video: &[u8], room: u64) -> Result<Vec<u8>, Broken> {
    if is_later(video) {
        return Err(LATER.into());
    }
    if !is_film(video) {
        return Ok(video.to_vec());
    }
    let mut out = Vec::new();
    let most = said_by(video).max(room.min(MESSAGE));
    play_to(&mut io::Cursor::new(video), &mut out, most)?;
    Ok(out)
}

/// Play one file into another.
///
/// # Errors
///
/// As [`play`], and when the storage refuses.
pub fn play_file(from: &Path, to: &Path) -> Result<(), Broken> {
    let mut source = File::open(from).map_err(broken)?;
    let mut head = Vec::new();
    Read::by_ref(&mut source)
        .take(4)
        .read_to_end(&mut head)
        .map_err(broken)?;
    if is_later(&head) {
        return Err(LATER.into());
    }
    if !is_film(&head) {
        return std::fs::copy(from, to).map(|_| ()).map_err(broken);
    }
    let mut source = File::open(from).map_err(broken)?;
    let mut out = io::BufWriter::new(File::create(to).map_err(broken)?);
    play_to(&mut source, &mut out, crate::soil::MAX_OBJECT_BYTES)?;
    out.flush().map_err(broken)
}

/// Play all of `source`, which says `most` bytes and no more.
fn play_to(source: &mut impl Read, out: &mut impl Write, most: u64) -> Result<(), Broken> {
    let mut head = [0u8; 4];
    source.read_exact(&mut head).map_err(broken)?;
    if head != SEVERAL {
        let mut video = head.to_vec();
        source.read_to_end(&mut video).map_err(broken)?;
        return out.write_all(&play_one(&video, most)?).map_err(broken);
    }
    let mut left = most;
    loop {
        let mut size = [0u8; 4];
        match source.read_exact(&mut size) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
            Err(e) => return Err(broken(e)),
        }
        let size = u64::from(u32::from_be_bytes(size));
        // A piece holds four mebibytes, and its video is never much longer.
        if size > 2 * PIECE as u64 {
            return Err("a piece too long".into());
        }
        let mut video = Vec::new();
        source
            .by_ref()
            .take(size)
            .read_to_end(&mut video)
            .map_err(broken)?;
        if video.len() as u64 != size {
            return Err("a piece is cut".into());
        }
        let said = play_one(&video, left)?;
        left -= said.len() as u64;
        out.write_all(&said).map_err(broken)?;
    }
}

/// The symbols of a content's video, from the `from`th on: how many there are,
/// and up to [`SHOWN`] of them. Of something short they are those the network
/// keeps, the differences; of what is long those of its scenes.
///
/// # Errors
///
/// When the content cannot be read or filmed.
pub fn symbols(
    source: &mut (impl Read + io::Seek),
    from: u64,
) -> Result<(u64, Vec<Symbol>), Broken> {
    let length = source.seek(io::SeekFrom::End(0)).map_err(broken)?;
    let scene = SCENE_BYTES as u64;
    if length <= SHORT {
        source.seek(io::SeekFrom::Start(0)).map_err(broken)?;
        let mut content = Vec::new();
        source.read_to_end(&mut content).map_err(broken)?;
        return drawn(&made(&content, &[])?.frames(), from);
    }
    let total = length.div_ceil(scene);
    if from >= total {
        return Ok((total, Vec::new()));
    }
    source
        .seek(io::SeekFrom::Start(from * scene))
        .map_err(broken)?;
    let mut some = Vec::new();
    source
        .take(SHOWN * scene)
        .read_to_end(&mut some)
        .map_err(broken)?;
    let mut layouts = Layouts::default();
    let symbols = (from..)
        .zip(some.chunks(SCENE_BYTES))
        .map(|(i, scene)| layouts.draw(&scene_frame(scene, i, total)).map_err(broken))
        .collect::<Result<Vec<_>, _>>()?;
    Ok((total, symbols))
}

/// The symbols of the differences.
fn drawn(frames: &[Vec<u8>], from: u64) -> Result<(u64, Vec<Symbol>), Broken> {
    let mut layouts = Layouts::default();
    let symbols = frames
        .iter()
        .skip(usize::try_from(from).map_err(broken)?)
        .take(SHOWN as usize)
        .map(|frame| layouts.draw(frame).map_err(broken))
        .collect::<Result<Vec<_>, _>>()?;
    Ok((frames.len() as u64, symbols))
}

/// The symbols of a video that came, from the `from`th on: how many there are,
/// and up to [`SHOWN`] of them.
///
/// # Errors
///
/// When it does not play.
pub fn symbols_of(video: &[u8], from: u64) -> Result<(u64, Vec<Symbol>), Broken> {
    if video.starts_with(&ONE) && video.len() as u64 <= SHORT {
        let mut object = Object::from_bytes(video).map_err(broken)?;
        fits(object.len, object.shown, said_by(video))?;
        // Where each scene ends is found by playing it.
        object.open(&[], &mut Blind).map_err(broken)?;
        return drawn(&object.frames(), from);
    }
    if video.starts_with(&SECOND) && video.len() as u64 <= SHORT {
        use bud_qrv2::{machine::Blind, video::Object};
        let mut object = Object::from_bytes(video).map_err(broken)?;
        fits(object.len, object.shown, said_by(video))?;
        object.open(&[], &mut Blind).map_err(broken)?;
        return drawn(&object.frames(), from);
    }
    symbols(&mut io::Cursor::new(play(video)?), from)
}

/// Symbols as the page takes them: how many there are in all, then each
/// ([`packed`]).
#[must_use]
pub fn strip(total: u64, symbols: &[Symbol]) -> Vec<u8> {
    let mut out = total.to_be_bytes().to_vec();
    for symbol in symbols {
        out.extend(packed(symbol));
    }
    out
}

/// A symbol as the page takes it: its side, then a bit for each module, row by
/// row.
#[must_use]
pub fn packed(symbol: &Symbol) -> Vec<u8> {
    let mut out = vec![0u8; 1 + symbol.modules.len().div_ceil(8)];
    out[0] = u8::try_from(symbol.side).unwrap_or(0);
    for (i, module) in symbol.modules.iter().enumerate() {
        if *module != 0 {
            out[1 + i / 8] |= 0x80 >> (i % 8);
        }
    }
    out
}

/// How a piece of a call begins: the video's own first byte, and `L`.
const LIVE: [u8; 2] = [0xBD, b'L'];
/// The most of a call's sound and picture one symbol carries, and the most
/// symbols one piece may come in.
const LIVE_BODY: usize = 2_900;
const LIVE_PARTS: usize = 96;

/// One direction of a call.
#[derive(Default)]
pub struct Live {
    layouts: Layouts,
    next: u32,
    /// The parts of the piece that is still coming in.
    piece: u32,
    parts: Vec<Option<Vec<u8>>>,
}

impl Live {
    /// Show a piece of a call: the payloads of its symbols, as read from
    /// them, and the last symbol.
    ///
    /// # Errors
    ///
    /// When there is nothing in it or too much.
    pub fn show(&mut self, media: &[u8]) -> Result<(Vec<Vec<u8>>, Symbol), Broken> {
        let frames = self.say(media)?;
        let mut said = Vec::with_capacity(frames.len());
        let mut last = None;
        for frame in frames {
            let symbol = self.layouts.draw(&frame).map_err(broken)?;
            said.push(self.layouts.read(&symbol).map_err(broken)?.0);
            last = Some(symbol);
        }
        Ok((said, last.ok_or("no symbol")?))
    }

    /// The payloads of a piece's symbols, without drawing them: what a symbol
    /// says is known before it is drawn, and the way it goes takes the bytes.
    ///
    /// # Errors
    ///
    /// When there is nothing in it or too much.
    pub fn say(&mut self, media: &[u8]) -> Result<Vec<Vec<u8>>, Broken> {
        let parts = media.len().div_ceil(LIVE_BODY);
        if parts == 0 || parts > LIVE_PARTS {
            return Err("a piece of a call is empty or too long".into());
        }
        let number = self.next;
        self.next = self.next.wrapping_add(1);
        let whole = media.chunks(LIVE_BODY).enumerate();
        Ok(whole
            .map(|(part, body)| {
                let mut frame = LIVE.to_vec();
                frame.extend(number.to_be_bytes());
                frame.push(part as u8);
                frame.push(parts as u8);
                frame.extend_from_slice(body);
                frame
            })
            .collect())
    }

    /// Hear what a symbol of the other side says: the piece, once it is whole.
    ///
    /// # Errors
    ///
    /// When it is of no symbol of a call.
    pub fn hear(&mut self, payload: &[u8]) -> Result<Option<Vec<u8>>, Broken> {
        let Some((head, body)) = payload.split_first_chunk::<8>() else {
            return Err("a symbol is cut".into());
        };
        if head[..2] != LIVE {
            return Err("not a symbol of a call".into());
        }
        let number = u32::from_be_bytes([head[2], head[3], head[4], head[5]]);
        let (part, parts) = (usize::from(head[6]), usize::from(head[7]));
        if part >= parts || parts > LIVE_PARTS {
            return Err("a symbol out of place".into());
        }
        if self.piece != number || self.parts.len() != parts {
            // What was not whole by now never is: a call does not wait.
            self.piece = number;
            self.parts = vec![None; parts];
        }
        self.parts[part] = Some(body.to_vec());
        if self.parts.iter().any(Option::is_none) {
            return Ok(None);
        }
        Ok(Some(self.parts.drain(..).flatten().flatten().collect()))
    }

    /// The symbol that says `payload`, for whoever looks at it.
    ///
    /// # Errors
    ///
    /// When it says too much for one.
    pub fn draw(&mut self, payload: &[u8]) -> Result<Symbol, Broken> {
        self.layouts.draw(payload).map_err(broken)
    }

    /// See a symbol of the other side, which says `payload`: the piece, once
    /// it is whole, and the symbol.
    ///
    /// # Errors
    ///
    /// When it is no symbol of a call.
    pub fn see(&mut self, payload: &[u8]) -> Result<(Option<Vec<u8>>, Symbol), Broken> {
        let symbol = self.layouts.draw(payload).map_err(broken)?;
        let (said, _) = self.layouts.read(&symbol).map_err(broken)?;
        Ok((self.hear(&said)?, symbol))
    }
}

/// Whether bytes of a call are a symbol's.
#[must_use]
pub fn is_live(payload: &[u8]) -> bool {
    payload.starts_with(&LIVE)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn noise(length: usize) -> Vec<u8> {
        let mut n = 0x9E37_79B9_7F4A_7C15u64;
        (0..length)
            .map(|_| {
                n ^= n << 13;
                n ^= n >> 7;
                n ^= n << 17;
                n as u8
            })
            .collect()
    }

    #[test]
    fn garden_content_comes_back_out_of_its_symbols() {
        let words = "The first tomatoes are ripe. ".repeat(40);
        for content in [
            b"".to_vec(),
            "Merhaba, bah\u{e7}eye ho\u{15f} geldin".as_bytes().to_vec(),
            words.clone().into_bytes(),
            noise(100_000),
            noise(PIECE),
            noise(PIECE + 1),
        ] {
            let video = film(&content, Hand::New).unwrap_or_default();
            assert!(is_film(&video), "{}", content.len());
            assert_eq!(play(&video).ok(), Some(content));
        }
        // Repeated words are kept as their differences.
        let video = film(words.as_bytes(), Hand::New).unwrap_or_default();
        assert!(video.len() < words.len() / 8, "{}", video.len());
        // And what nothing shortens passes as it is.
        let video = film(&noise(100_000), Hand::New).unwrap_or_default();
        assert!(video.len() < 100_100, "{}", video.len());
    }

    #[test]
    fn garden_what_the_first_machine_wrote_still_plays() {
        let words = "Come and take some before Saturday. ".repeat(30);
        for content in [b"hello".to_vec(), words.into_bytes(), noise(9_000)] {
            let first = bud_qrv1::video::Object::make_at(
                &content,
                24 * 1024,
                &[],
                &mut bud_qrv1::fmd2::Blind,
            )
            .map(|object| object.to_bytes())
            .unwrap_or_default();
            assert!(first.starts_with(b"BQV1") && is_film(&first));
            assert_eq!(play(&first).as_ref(), Ok(&content));
            // Its symbols are shown as the machine of today draws them.
            assert!(symbols_of(&first, 0).is_ok_and(|(total, some)| total == some.len() as u64));
            // A long one, as 1.1 kept it: a mebibyte in each video.
            let mut several = SEVERAL.to_vec();
            for _ in 0..2 {
                several.extend((first.len() as u32).to_be_bytes());
                several.extend(&first);
            }
            assert_eq!(play(&several).ok(), Some(content.repeat(2)));
        }
    }

    /// A few hundred bytes can say a gibibyte of nothing. Whoever sends them
    /// must not take the memory of everybody they are sent to.
    #[test]
    fn garden_a_small_video_cannot_fill_a_phone() {
        let nothing = |long: usize| {
            Object::make_wide(&vec![0; long], &[], care())
                .map(|object| object.to_bytes())
                .unwrap_or_default()
        };
        let whole = nothing(PIECE);
        assert!(whole.len() < 1024, "{}", whole.len());
        let much = nothing(PIECE + 1);
        for video in [&whole, &much] {
            assert!(play(video).is_err());
            assert!(symbols_of(video, 0).is_err());
        }
        // A file may be nothing but zeros, a piece at a time, and never more
        // than a file is.
        let dir = match tempfile::tempdir() {
            Ok(dir) => dir,
            Err(e) => panic!("{e}"),
        };
        let (from, to) = (dir.path().join("from"), dir.path().join("to"));
        let file = |video: &[u8]| {
            assert!(std::fs::write(&from, video).is_ok());
            play_file(&from, &to).map(|()| std::fs::metadata(&to).map_or(0, |m| m.len()))
        };
        assert_eq!(file(&whole), Ok(PIECE as u64));
        assert!(file(&much).is_err());
        let several = |times: u64| {
            let mut video = SEVERAL.to_vec();
            for _ in 0..times {
                video.extend((whole.len() as u32).to_be_bytes());
                video.extend(&whole);
            }
            video
        };
        assert_eq!(file(&several(3)), Ok(3 * PIECE as u64));
        assert!(play(&several(3)).is_err());
        assert_eq!(
            play_to(
                &mut io::Cursor::new(several(3)),
                &mut io::sink(),
                2 * PIECE as u64
            ),
            Err("a video that says too much".into())
        );
        // An app before let such a message go, and it stands in the chat as
        // long as there is room for it.
        assert_eq!(play_within(&whole, PIECE as u64), Ok(vec![0; PIECE]));
        assert!(play_within(&whole, PIECE as u64 - 1).is_err());
        assert!(play_within(&several(18), u64::MAX).is_err());
        // What people do send is played, however often it says the same.
        for hand in [Hand::New, Hand::Before] {
            for long in [LITTLE as usize, PIECE, PIECE + 1] {
                let content = [&b"{}\n"[..], &vec![0; long]].concat();
                let video = film(&content, hand).unwrap_or_default();
                assert_eq!(play(&video).ok(), Some(content));
            }
        }
        let content = noise(200_000);
        let video = film(&content, Hand::New).unwrap_or_default();
        assert_eq!(play(&video).ok(), Some(content));
    }

    /// Somebody in the group still has the machine before: they are written to
    /// with that one, and it plays here like any other.
    #[test]
    fn garden_the_machine_before_is_written_and_played() {
        let words = "The gate is open until eight. ".repeat(40);
        for content in [words.clone().into_bytes(), noise(9_000), noise(PIECE + 9)] {
            let video = film(&content, Hand::Before).unwrap_or_default();
            assert!(video.starts_with(b"BQV2") || video.starts_with(b"BQVP"));
            assert_eq!(play(&video).ok(), Some(content));
        }
        let video = film(words.as_bytes(), Hand::Before).unwrap_or_default();
        assert!(symbols_of(&video, 0).is_ok_and(|(total, some)| total == some.len() as u64));
    }

    /// What stands on both phones is not sent again.
    #[test]
    fn garden_a_later_version_is_filmed_beside_the_one_before() {
        let before = noise(200_000);
        let mut after = before.clone();
        after.splice(90_000..90_010, *b"a new line of it");
        let video = film_beside(&after, &[&before]).unwrap_or_default();
        assert!(!video.is_empty() && video.len() < 400, "{}", video.len());
        assert!(play_beside(&video, &[], after.len()).is_err());
        assert!(play_beside(&video, &[&before], after.len() - 1).is_err());
        let said = play_beside(&video, &[&before], after.len());
        assert_eq!(said.ok(), Some(after));
    }

    #[test]
    fn garden_a_video_of_a_later_machine_is_no_content() {
        assert!(is_later(b"BQV4 and more") && !is_later(b"BQV3") && !is_later(b"BQVP"));
        assert_eq!(play(b"BQV4 and more"), Err(LATER.to_string()));
    }

    #[test]
    fn garden_words_are_quick_to_play() {
        // A chat is entered with all of its messages.
        let said = br#"{"k":"text","at":1766650000000,"n":"","t":"","r":null}
Then two hours are enough. I bring the cart, and Milo the gloves."#;
        let video = film(said, Hand::New).unwrap_or_default();
        let began = std::time::Instant::now();
        for _ in 0..40 {
            assert_eq!(play(&video).ok().as_deref(), Some(&said[..]));
        }
        let each = began.elapsed() / 40;
        assert!(each < std::time::Duration::from_millis(25), "{each:?}");
    }

    #[test]
    fn garden_content_from_before_the_videos_opens_as_it_is() {
        assert_eq!(play(b"{\"doc\":1}").ok(), Some(b"{\"doc\":1}".to_vec()));
        // A video that was changed on its way does not play, or says what it
        // said: a few bits at its end say nothing.
        let video = film(b"what was said", Hand::New).unwrap_or_default();
        for at in ONE.len()..video.len() {
            let mut changed = video.clone();
            changed[at] ^= 1;
            assert!(
                play(&changed).map_or(true, |said| said == b"what was said"),
                "{at}"
            );
        }
        assert!(play(&video[..video.len() / 2]).is_err());
    }

    #[test]
    fn garden_file_is_filmed_a_piece_at_a_time() {
        let Ok(dir) = tempfile::tempdir() else {
            panic!("dir")
        };
        let (from, film, to) = (
            dir.path().join("a"),
            dir.path().join("b"),
            dir.path().join("c"),
        );
        let content = noise(2 * PIECE + 12_345);
        assert!(std::fs::write(&from, &content).is_ok());
        assert_eq!(film_file(&from, &film, Hand::New), Ok(()));
        assert_eq!(play_file(&film, &to), Ok(()));
        assert_eq!(std::fs::read(&to).ok(), Some(content.clone()));
        // Its symbols are counted, and any of them is shown.
        let mut seen = io::Cursor::new(&content);
        let (total, first) = symbols(&mut seen, 0).unwrap_or_default();
        assert_eq!(total, content.len().div_ceil(SCENE_BYTES) as u64);
        assert_eq!(first.len() as u64, SHOWN);
        assert_eq!(first.first().map(|s| s.side), Some(177));
        let (_, last) = symbols(&mut seen, total - 2).unwrap_or_default();
        assert_eq!(last.len(), 2);
        assert_eq!(symbols(&mut seen, total).map(|s| s.1.len()), Ok(0));
        let one = first.first().map(packed).unwrap_or_default();
        assert_eq!(one.len(), 1 + (177 * 177usize).div_ceil(8));
    }

    #[test]
    fn garden_call_is_a_video_while_it_happens() {
        let (mut mine, mut theirs) = (Live::default(), Live::default());
        for media in [noise(300), noise(LIVE_BODY), noise(3 * LIVE_BODY + 7)] {
            let (said, shown) = mine.show(&media).unwrap_or_else(|e| panic!("{e}"));
            assert!(shown.side >= 21);
            let mut heard = None;
            for payload in &said {
                assert!(is_live(payload));
                let (whole, _) = theirs.see(payload).unwrap_or_else(|e| panic!("{e}"));
                heard = whole;
            }
            assert_eq!(heard, Some(media));
        }
        // A symbol that is lost takes its piece with it and nothing else.
        let (lost, _) = mine
            .show(&noise(LIVE_BODY + 1))
            .unwrap_or_else(|e| panic!("{e}"));
        assert!(theirs.see(&lost[0]).is_ok_and(|s| s.0.is_none()));
        let (next, _) = mine.show(b"next").unwrap_or_else(|e| panic!("{e}"));
        assert_eq!(
            theirs.see(&next[0]).ok().and_then(|s| s.0),
            Some(b"next".to_vec())
        );
        assert!(mine.show(b"").is_err());
        assert!(theirs.see(b"no symbol of a call").is_err());
    }
}
