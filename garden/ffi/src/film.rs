//! Everything a member writes, says or shows travels as QR codes.
//!
//! Before anything is sealed for the others it becomes a B.U.D. QR video
//! ([`bud_qrv`]): it is cut into scenes, each the content of one QR symbol,
//! and kept as the difference of every scene from the ones before it. The
//! phone that receives it plays the video: it draws every symbol, reads it,
//! and what the symbols say is the content. There is no way around them.
//!
//! * A text, a profile, a picture, a voice message or a file is one video. A
//!   long one is several, a mebibyte of it in each, so that no phone has to
//!   hold a film in its memory to pass it on.
//! * A call is a video while it happens ([`Live`]): every piece of sound and
//!   picture is the content of the next symbol.
//!
//! What was kept before there were videos still opens: it does not begin
//! like one.

use std::fs::File;
use std::io::{self, Read, Write};
use std::path::Path;

use bud_qrv::fmd2::{Blind, SCENE_BYTES};
use bud_qrv::qr::{Layouts, Symbol};
use bud_qrv::video::{Object, Writing};

/// How a video begins, and several of them.
const ONE: [u8; 4] = *b"BQV1";
const SEVERAL: [u8; 4] = *b"BQVP";
/// How much of a long content is one video.
const PIECE: usize = 1 << 20;
/// Up to here the machine looks for the differences. Beyond, a phone would be
/// at it for minutes, and what is that long is packed already: a picture, a
/// voice, a film. Its scenes are kept whole.
const MACHINE: usize = 96 * 1024;
/// Lines longer than this are read by the quick machine.
const PATIENCE: usize = 24 * 1024;
/// The most scenes shown at once.
pub const SHOWN: u64 = 48;

/// Why something could not be filmed or played.
pub type Broken = String;

fn broken(e: impl std::fmt::Display) -> Broken {
    e.to_string()
}

fn one(content: &[u8]) -> Result<Object, Broken> {
    let made = if content.len() <= MACHINE {
        Object::make_at(content, PATIENCE, &[], &mut Blind)
    } else {
        Object::write(content, 1, None, &[], &mut Blind)
    };
    made.map_err(broken)
}

/// Whether these bytes are a video, or several.
#[must_use]
pub fn is_film(head: &[u8]) -> bool {
    head.starts_with(&ONE) || head.starts_with(&SEVERAL)
}

/// Film a content.
///
/// # Errors
///
/// When it is longer than a video can be.
pub fn film(content: &[u8]) -> Result<Vec<u8>, Broken> {
    let mut out = Vec::new();
    film_to(
        &mut io::Cursor::new(content),
        content.len() as u64,
        &mut out,
    )?;
    Ok(out)
}

/// Film a file into another.
///
/// # Errors
///
/// When the storage refuses.
pub fn film_file(from: &Path, to: &Path) -> Result<(), Broken> {
    let mut source = File::open(from).map_err(broken)?;
    let length = source.metadata().map_err(broken)?.len();
    let mut out = io::BufWriter::new(File::create(to).map_err(broken)?);
    film_to(&mut source, length, &mut out)?;
    out.flush().map_err(broken)
}

fn film_to(source: &mut impl Read, length: u64, out: &mut impl Write) -> Result<(), Broken> {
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
        return out.write_all(&one(&piece)?.to_bytes()).map_err(broken);
    }
    out.write_all(&SEVERAL).map_err(broken)?;
    while !piece.is_empty() {
        let video = one(&piece)?.to_bytes();
        let size = u32::try_from(video.len()).map_err(broken)?;
        out.write_all(&size.to_be_bytes()).map_err(broken)?;
        out.write_all(&video).map_err(broken)?;
        next(&mut piece)?;
    }
    Ok(())
}

fn play_one(video: &[u8]) -> Result<Vec<u8>, Broken> {
    Object::from_bytes(video)
        .and_then(|mut object| object.open(&[], &mut Blind))
        .map_err(broken)
}

/// Play what was filmed: what its symbols say. Something that is no video is
/// from before there were any, and is given back as it is.
///
/// # Errors
///
/// When a video does not play, or says something else than was filmed.
pub fn play(video: &[u8]) -> Result<Vec<u8>, Broken> {
    if !is_film(video) {
        return Ok(video.to_vec());
    }
    let mut out = Vec::new();
    play_to(&mut io::Cursor::new(video), &mut out)?;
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
    if !is_film(&head) {
        return std::fs::copy(from, to).map(|_| ()).map_err(broken);
    }
    let mut source = File::open(from).map_err(broken)?;
    let mut out = io::BufWriter::new(File::create(to).map_err(broken)?);
    play_to(&mut source, &mut out)?;
    out.flush().map_err(broken)
}

fn play_to(source: &mut impl Read, out: &mut impl Write) -> Result<(), Broken> {
    let mut head = [0u8; 4];
    source.read_exact(&mut head).map_err(broken)?;
    if head == ONE {
        let mut video = head.to_vec();
        source.read_to_end(&mut video).map_err(broken)?;
        return out.write_all(&play_one(&video)?).map_err(broken);
    }
    loop {
        let mut size = [0u8; 4];
        match source.read_exact(&mut size) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
            Err(e) => return Err(broken(e)),
        }
        let size = u64::from(u32::from_be_bytes(size));
        // A piece holds a mebibyte, and its video is never much longer.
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
        out.write_all(&play_one(&video)?).map_err(broken)?;
    }
}

/// The symbols of a content's video as the network keeps it, from the `from`th
/// on: how many there are, and up to [`SHOWN`] of them.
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
    let piece = PIECE as u64;
    let whole = piece.div_ceil(scene);
    let total = match length {
        l if l <= piece => l.div_ceil(scene),
        l => (l / piece) * whole + (l % piece).div_ceil(scene),
    }
    .max(1);
    if from >= total {
        return Ok((total, Vec::new()));
    }
    let nth = if length <= piece { 0 } else { from / whole };
    source
        .seek(io::SeekFrom::Start(nth * piece))
        .map_err(broken)?;
    let mut content = Vec::new();
    source
        .take(piece)
        .read_to_end(&mut content)
        .map_err(broken)?;
    let frames = one(&content)?.frames().map_err(broken)?;
    let skip = usize::try_from(from - nth * whole).map_err(broken)?;
    let mut layouts = Layouts::default();
    let drawn = frames
        .iter()
        .skip(skip)
        .take(SHOWN as usize)
        .map(|frame| layouts.draw(frame).map_err(broken))
        .collect::<Result<Vec<_>, _>>()?;
    Ok((total, drawn))
}

/// The symbols of a video that came, from the `from`th on: how many there are,
/// and up to [`SHOWN`] of them.
///
/// # Errors
///
/// When it does not play.
pub fn symbols_of(video: &[u8], from: u64) -> Result<(u64, Vec<Symbol>), Broken> {
    if video.starts_with(&ONE) {
        let mut object = Object::from_bytes(video).map_err(broken)?;
        object.open(&[], &mut Blind).map_err(broken)?;
        let frames = object.frames().map_err(broken)?;
        let mut layouts = Layouts::default();
        let drawn = frames
            .iter()
            .skip(usize::try_from(from).map_err(broken)?)
            .take(SHOWN as usize)
            .map(|frame| layouts.draw(frame).map_err(broken))
            .collect::<Result<Vec<_>, _>>()?;
        return Ok((frames.len() as u64, drawn));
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
        let parts = media.len().div_ceil(LIVE_BODY);
        if parts == 0 || parts > LIVE_PARTS {
            return Err("a piece of a call is empty or too long".into());
        }
        let number = self.next;
        self.next = self.next.wrapping_add(1);
        let mut said = Vec::with_capacity(parts);
        let mut last = None;
        for (part, body) in media.chunks(LIVE_BODY).enumerate() {
            let mut frame = LIVE.to_vec();
            frame.extend(number.to_be_bytes());
            frame.push(part as u8);
            frame.push(parts as u8);
            frame.extend_from_slice(body);
            let symbol = self.layouts.draw(&frame).map_err(broken)?;
            said.push(self.layouts.read(&symbol).map_err(broken)?.0);
            last = Some(symbol);
        }
        Ok((said, last.ok_or("no symbol")?))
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
        let (Some(head), Some(body)) = (said.get(..8), said.get(8..)) else {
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
            return Ok((None, symbol));
        }
        let whole = self.parts.drain(..).flatten().flatten().collect();
        Ok((Some(whole), symbol))
    }
}

/// Whether bytes of a call are a symbol's.
#[must_use]
pub fn is_live(payload: &[u8]) -> bool {
    payload.starts_with(&LIVE)
}

/// Whether a content's scenes were kept as differences: for the page to say.
#[must_use]
pub fn is_difference(video: &[u8]) -> bool {
    Object::from_bytes(video).is_ok_and(|o| o.writing != Writing::Whole)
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
            let video = film(&content).unwrap_or_default();
            assert!(is_film(&video), "{}", content.len());
            assert_eq!(play(&video).ok(), Some(content));
        }
        // Repeated words are kept as their differences.
        let video = film(words.as_bytes()).unwrap_or_default();
        assert!(is_difference(&video) && video.len() < words.len() / 4);
    }

    #[test]
    fn garden_content_from_before_the_videos_opens_as_it_is() {
        assert_eq!(play(b"{\"doc\":1}").ok(), Some(b"{\"doc\":1}".to_vec()));
        // A video that was changed on its way does not play, or says what it
        // said: a few bits at its end say nothing.
        let video = film(b"what was said").unwrap_or_default();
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
        assert_eq!(film_file(&from, &film), Ok(()));
        assert_eq!(play_file(&film, &to), Ok(()));
        assert_eq!(std::fs::read(&to).ok(), Some(content.clone()));
        // Its symbols are counted, and any of them is shown.
        let mut seen = io::Cursor::new(&content);
        let (total, first) = symbols(&mut seen, 0).unwrap_or_default();
        assert_eq!(total, 2 * 361 + 5);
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
