//! `bud-qrv`: a file becomes its QR video, and the video the file.

use bud_qrv::fmd2::Blind;
use bud_qrv::qr::Layouts;
use bud_qrv::video::{content_frames, draw, Object, Writing};
use bud_qrv::{gif, plane, unpack};
use std::io::Write as _;
use std::path::Path;
use std::process::ExitCode;

const USAGE: &str = "\
bud-qrv make <file> <object>            write the file's QR video as differences
bud-qrv show <object> <video.gif>       draw the difference video, one symbol a scene
bud-qrv film <file> <video.gif>         draw the content video, every scene whole
bud-qrv open <object or video.gif> <file>   play the video and read the file from it
bud-qrv info <object>                   the cover and the size of every scene
  --with <file>   a nearest content both sides have; repeat for more
  --plane <p>     the bytes' layout when no header tells it: line:<separator>,
                  record:<step>:<band>, number:<row>:<channels>:<width>:<offset>,
                  code
  --quick         three times as fast, a little larger
  --as-is         film the file itself, not what is inside it
  --scale <n>     pixels a module, 1 to 32 (4)";

fn read(path: &str) -> Result<Vec<u8>, String> {
    std::fs::read(path).map_err(|e| format!("{path}: {e}"))
}

fn write(path: &str, bytes: &[u8]) -> Result<(), String> {
    std::fs::write(Path::new(path), bytes).map_err(|e| format!("{path}: {e}"))
}

fn object_of(bytes: &[u8]) -> Result<Object, String> {
    let Some(pictures) = gif::read(bytes) else {
        return Object::from_bytes(bytes).map_err(|e| e.to_string());
    };
    // A film sent on its way may open on black or hold a torn picture. The
    // frames say how many there are, so a missing one is named below.
    let mut layouts = Layouts::default();
    let payloads: Vec<Vec<u8>> = pictures
        .iter()
        .filter_map(gif::sample)
        .filter_map(|symbol| layouts.read(&symbol).ok())
        .map(|(payload, _)| payload)
        .collect();
    if payloads.is_empty() {
        return Err("no picture shows a symbol of a QR video".to_owned());
    }
    Object::from_frames(payloads.iter().map(Vec::as_slice)).map_err(|e| e.to_string())
}

fn run() -> Result<(), String> {
    let mut words = Vec::new();
    let mut known = Vec::new();
    let mut scale = 4usize;
    let mut told = None;
    let mut as_is = false;
    let mut patience = usize::MAX;
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--with" => {
                let file = read(&args.next().ok_or("--with needs a file")?)?;
                known.push(unpack::open(&file).map_or(file, |o| o.video));
            }
            "--as-is" => as_is = true,
            "--quick" => patience = 0,
            "--plane" => {
                let p = args.next().ok_or("--plane needs a layout")?;
                told = Some(plane::parse(&p).ok_or("--plane: not a layout")?);
            }
            "--scale" => {
                let n = args.next().ok_or("--scale needs a number")?;
                scale = n.parse().map_err(|_| "--scale needs a number")?;
            }
            _ => words.push(a),
        }
    }
    let known: Vec<&[u8]> = known.iter().map(Vec::as_slice).collect();
    let words: Vec<&str> = words.iter().map(String::as_str).collect();
    let text = |e: bud_qrv::video::VideoError| e.to_string();
    match words.as_slice() {
        ["make", from, to] => {
            let content = read(from)?;
            let o = match told {
                Some(p) => {
                    let level = plane::level_for(content.len());
                    Object::write(&content, level, Some(p), &known, &mut Blind)
                }
                None => Object::make_at(&content, patience, &known, &mut Blind),
            }
            .map_err(text)?;
            let bytes = o.to_bytes();
            write(to, &bytes)?;
            println!(
                "{} bytes, {:?}, {} scenes -> {} bytes",
                content.len(),
                o.form,
                o.count(),
                bytes.len(),
            );
        }
        ["show", from, to] => {
            let mut o = object_of(&read(from)?)?;
            o.open(&known, &mut Blind).map_err(text)?;
            let symbols = draw(&o.frames().map_err(text)?, &mut Layouts::default())
                .map_err(|e| e.to_string())?;
            write(to, &gif::write(&symbols, scale, 12))?;
            println!("{} symbols", symbols.len());
        }
        ["film", from, to] => {
            let content = read(from)?;
            let opened = if as_is { None } else { unpack::open(&content) };
            let video = opened.map_or(content, |o| o.video);
            let symbols = draw(&content_frames(&video), &mut Layouts::default())
                .map_err(|e| e.to_string())?;
            write(to, &gif::write(&symbols, scale, 12))?;
            println!("{} symbols", symbols.len());
        }
        ["open", from, to] => {
            let content = object_of(&read(from)?)?
                .open(&known, &mut Blind)
                .map_err(text)?;
            write(to, &content)?;
            println!("{} bytes, the same video root", content.len());
        }
        ["info", from] => {
            let mut o = object_of(&read(from)?)?;
            let mut out = format!(
                "{} bytes, shown as {:?} {} in {} scenes\n",
                o.len,
                o.form,
                o.shown,
                o.count()
            );
            out += &match &o.writing {
                Writing::Whole => "whole: no difference is smaller\n".to_owned(),
                w => format!("{w:?}, {} references\n", o.references.len()),
            };
            o.open(&known, &mut Blind).map_err(text)?;
            let mut before = 0;
            for (i, end) in o.ends.iter().enumerate() {
                out += &format!("scene {:>5} {:>6}\n", i + 1, end - before);
                before = *end;
            }
            // A reader that stops early, such as `head`, is no error.
            let _ = std::io::stdout().write_all(out.as_bytes());
        }
        _ => return Err(USAGE.into()),
    }
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
