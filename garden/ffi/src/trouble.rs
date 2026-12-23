//! What went wrong inside the app, kept where a person can read it.
//!
//! A node runs on a runtime of its own in this process. When it fails it
//! takes nothing else down, and nobody reads an app's output, so its last
//! words are kept here: the page shows them while the garden does not start,
//! and on a phone the system log has them too.

use std::collections::VecDeque;
use std::io::Write;
use std::sync::{Mutex, Once, PoisonError};

use tracing::Level;

/// How many lines are kept.
const KEPT: usize = 24;
/// The longest line kept.
const MAX_LINE: usize = 400;

static LINES: Mutex<VecDeque<String>> = Mutex::new(VecDeque::new());
static FAILURE: Mutex<Option<String>> = Mutex::new(None);

/// Listen from now on. The nodes started later say only what is wrong: at
/// their own level they write every block and every message out in full.
/// `RUST_LOG` names another level.
pub fn listen() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        let level = std::env::var("RUST_LOG")
            .ok()
            .and_then(|name| name.parse::<Level>().ok())
            .unwrap_or(Level::WARN);
        let subscriber = tracing_subscriber::fmt()
            .with_max_level(level)
            .with_ansi(false)
            .with_writer(Line::default)
            .finish();
        let _ = tracing::subscriber::set_global_default(subscriber);
        let before = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |panic| {
            let why = panic
                .payload_as_str()
                .map(str::to_string)
                .or_else(|| {
                    panic
                        .payload()
                        .downcast_ref::<budlum_core::node_entry::NodeExit>()
                        .map(ToString::to_string)
                })
                .unwrap_or_else(|| "a failure without words".into());
            let place = panic
                .location()
                .map(|at| format!(" ({}:{})", at.file(), at.line()))
                .unwrap_or_default();
            let line = cut(&format!("{why}{place}"));
            *lock(&FAILURE) = Some(line.clone());
            note(line);
            before(panic);
        }));
        #[cfg(target_os = "android")]
        system::take_errors();
    });
}

/// Why a node ended last, with what was said just before it.
#[must_use]
pub fn last() -> Option<String> {
    let failure = lock(&FAILURE).clone()?;
    let before: Vec<String> = lock(&LINES)
        .iter()
        .rev()
        .filter(|line| **line != failure)
        .take(2)
        .cloned()
        .collect();
    Some(
        before
            .into_iter()
            .rev()
            .chain([failure])
            .collect::<Vec<_>>()
            .join("\n"),
    )
}

fn lock<T>(what: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

fn cut(line: &str) -> String {
    line.trim().chars().take(MAX_LINE).collect()
}

fn note(line: String) {
    if line.is_empty() {
        return;
    }
    #[cfg(target_os = "android")]
    system::write(&line);
    let mut lines = lock(&LINES);
    if lines.len() == KEPT {
        lines.pop_front();
    }
    lines.push_back(line);
}

/// One line of the log on its way.
#[derive(Default)]
struct Line(Vec<u8>);

impl Write for Line {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.extend_from_slice(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl Drop for Line {
    fn drop(&mut self) {
        let text = String::from_utf8_lossy(&self.0);
        #[cfg(not(target_os = "android"))]
        let _ = std::io::stdout().write_all(&self.0);
        for line in text.lines() {
            note(cut(line));
        }
    }
}

/// Android's own log. An app's error output goes nowhere there, so it is led
/// into a pipe and read line by line. The one place that calls C: the log
/// and the pipe have no other way in.
#[cfg(target_os = "android")]
#[allow(unsafe_code)]
mod system {
    use std::ffi::{c_char, c_int, CString};
    use std::io::{BufRead, BufReader};
    use std::os::fd::FromRawFd;

    const WARN: c_int = 5;
    const STDERR: c_int = 2;

    #[link(name = "log")]
    unsafe extern "C" {
        fn __android_log_write(level: c_int, tag: *const c_char, text: *const c_char) -> c_int;
    }

    unsafe extern "C" {
        fn pipe(ends: *mut c_int) -> c_int;
        fn dup2(from: c_int, to: c_int) -> c_int;
    }

    pub(super) fn write(line: &str) {
        let Ok(text) = CString::new(line.replace('\0', " ")) else {
            return;
        };
        // SAFETY: both strings end in a zero byte and outlive the call.
        unsafe { __android_log_write(WARN, c"BudlumGarden".as_ptr(), text.as_ptr()) };
    }

    pub(super) fn take_errors() {
        let mut ends: [c_int; 2] = [-1; 2];
        // SAFETY: `ends` has room for the two descriptors `pipe` writes.
        if unsafe { pipe(ends.as_mut_ptr()) } != 0 {
            return;
        }
        // SAFETY: both descriptors are open; the error output becomes the
        // writing end, and this process alone owns the reading end.
        let from = unsafe {
            dup2(ends[1], STDERR);
            std::fs::File::from_raw_fd(ends[0])
        };
        let _ = std::thread::Builder::new()
            .name("garden-errors".into())
            .spawn(move || {
                for line in BufReader::new(from).lines().map_while(Result::ok) {
                    super::note(super::cut(&line));
                }
            });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_failure_keeps_its_words() {
        listen();
        note("the last thing before it".into());
        let ended = std::thread::spawn(|| {
            std::panic::panic_any(budlum_core::node_entry::NodeExit { code: 1 });
        })
        .join();
        assert!(ended.is_err());
        let said = last().unwrap_or_default();
        assert!(said.contains("the node stopped with exit code 1"), "{said}");
        assert!(said.contains("trouble.rs"), "{said}");
    }
}
