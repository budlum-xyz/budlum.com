//! The app rests with its nodes.
//!
//! What the app does by itself it does again and again: it looks who is here,
//! what was said, and what is left to bring into the garden. While somebody
//! looks, or something goes on, that is every few seconds. While nothing does
//! it waits for the next thing that happens in one of its nodes
//! ([`budlum_core::garden::pulse`]), and comes once a minute with them.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use budlum_core::garden::pulse;

/// How much later than its nodes the app looks when a minute is full: they
/// have asked the others by then.
const AFTER: Duration = Duration::from_millis(1500);

/// How many pages are open.
static PAGES: Mutex<usize> = Mutex::new(0);

/// Somebody looks at the gardens of this phone, for as long as this is kept.
pub struct Somebody(());

impl Somebody {
    #[must_use]
    pub fn looks() -> Self {
        let mut pages = PAGES.lock().unwrap_or_else(PoisonError::into_inner);
        *pages += 1;
        pulse::attend(true);
        Self(())
    }
}

impl Drop for Somebody {
    fn drop(&mut self) {
        let mut pages = PAGES.lock().unwrap_or_else(PoisonError::into_inner);
        *pages = pages.saturating_sub(1);
        pulse::attend(*pages > 0);
    }
}

/// How many of the open pages nobody looks at.
static UNSEEN: AtomicUsize = AtomicUsize::new(0);

/// A page is open and nobody looks at it, for as long as this is kept: a call
/// goes on in it, and its user is somewhere else.
pub struct Unseen(());

impl Unseen {
    #[must_use]
    pub fn begins() -> Self {
        UNSEEN.fetch_add(1, Ordering::SeqCst);
        Self(())
    }

    /// How many pages that are.
    #[must_use]
    pub fn pages() -> usize {
        UNSEEN.load(Ordering::SeqCst)
    }
}

impl Drop for Unseen {
    fn drop(&mut self) {
        UNSEEN.fetch_sub(1, Ordering::SeqCst);
    }
}

/// How long it is until everything that rests is done once more.
#[must_use]
pub fn until_the_minute() -> Duration {
    pulse::until_the_minute() + AFTER
}

/// When one thread of the app looks at its nodes the next time.
pub struct Looks {
    /// What had happened when it began to look last.
    seen: u64,
}

impl Default for Looks {
    fn default() -> Self {
        Self {
            seen: pulse::happened(),
        }
    }
}

impl Looks {
    /// Wait for the next look: it comes every `pace` while something goes on,
    /// `least` after the last one when something happened since that began,
    /// and at once when `now` says so. That is asked again whenever something
    /// happens ([`pulse::tell`]). While nothing goes on it comes after `rest`.
    pub fn wait(
        &mut self,
        least: Duration,
        pace: Duration,
        rest: Duration,
        now: &dyn Fn() -> bool,
    ) {
        let from = Instant::now();
        while !now() {
            let happened = pulse::happened();
            let long = if happened != self.seen {
                least.min(pace)
            } else if pulse::goes_on() {
                pace
            } else {
                rest.max(pace)
            };
            let left = long.saturating_sub(from.elapsed());
            if left.is_zero() {
                break;
            }
            let _ = pulse::wait(happened, left);
        }
        self.seen = pulse::happened();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_look_comes_with_what_happens() {
        let long = Duration::from_secs(20);
        let mut looks = Looks::default();
        let rings = std::thread::spawn(|| {
            std::thread::sleep(Duration::from_millis(60));
            pulse::tell();
        });
        let from = Instant::now();
        looks.wait(Duration::from_millis(10), long, long, &|| false);
        assert!(from.elapsed() < Duration::from_secs(10));
        assert!(rings.join().is_ok());
        // What happened while it looked is looked at once more, and not
        // before the least is over.
        pulse::tell();
        let from = Instant::now();
        let least = Duration::from_millis(80);
        looks.wait(least, long, long, &|| false);
        assert!(from.elapsed() >= least && from.elapsed() < Duration::from_secs(10));
        // Whoever has to go on now does not wait at all.
        let from = Instant::now();
        looks.wait(long, long, long, &|| true);
        assert!(from.elapsed() < Duration::from_secs(1));
    }

    #[test]
    fn garden_page_that_is_open_keeps_the_nodes_awake() {
        let one = Somebody::looks();
        let other = Somebody::looks();
        drop(one);
        assert!(pulse::attended());
        drop(other);
        // Another test may have a page open too.
        let open = *PAGES.lock().unwrap_or_else(PoisonError::into_inner) > 0;
        assert!(open || !pulse::attended());
    }
}
