//! The Garden app's native half on a computer, for development and for the
//! end-to-end tests: the same object the Android app drives, with a stand-in
//! for the phone around it. Built only with the `dev-origins` feature.
//!
//!   garden-dev --dir <dir> [--meeting <file>] [--orders <file>]
//!
//! The meeting file names whom to ask first in the open network; without one
//! the phone stays on its own. It turns the switch on, prints one JSON line
//! with the pairing address and steps the duty every two seconds until its
//! input closes; a line `network <name server> ...` there moves it to another
//! network. The nodes read their console from the same input, and stopping one
//! waits for it. A phone has none: with `--orders` the lines come from that
//! file, and the input can be empty as it is there. The ports are the phone's
//! own, so two of them on one computer each need a network namespace, as two
//! phones each have an address.
use std::io::BufRead;
use std::sync::{Arc, Mutex, Weak};

use budlum_garden_ffi::host::{AppHost, HttpAnswer};
use budlum_garden_ffi::yes::Deed;
use budlum_garden_ffi::GardenApp;

/// The phone around the native half: every confirmation is given at once,
/// and no HTTPS leaves the computer.
struct Desk(Arc<Mutex<Weak<GardenApp>>>);

impl AppHost for Desk {
    fn settled(&self) {}
    fn near(&self, listens: bool) {
        println!("{}", serde_json::json!({ "listens": listens }));
    }
    fn authenticate(&self, _deed: Deed) {
        let app = self.0.lock().ok().and_then(|slot| slot.upgrade());
        std::thread::spawn(move || {
            if let Some(app) = app {
                app.authenticated(false);
            }
        });
    }
    fn get(&self, _url: String) -> HttpAnswer {
        HttpAnswer {
            status: 0,
            body: String::new(),
        }
    }
    fn notify(&self, session: String, who: String, from: String, kind: String, text: String) {
        println!(
            "{}",
            serde_json::json!({ "notice": { "session": session, "who": who, "from": from, "kind": kind, "text": text } })
        );
    }
    fn post(&self, _url: String, _body: String) -> HttpAnswer {
        HttpAnswer {
            status: 0,
            body: String::new(),
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let value = |name: &str| args.windows(2).find(|w| w[0] == name).map(|w| w[1].clone());
    let dir = value("--dir").unwrap_or_else(|| "/tmp/garden-dev".into());
    let slot = Arc::new(Mutex::new(Weak::new()));
    let network = include_str!("../../../android/app/src/main/assets/testnet.json");
    let meeting = value("--meeting")
        .and_then(|file| std::fs::read_to_string(file).ok())
        .unwrap_or_else(|| "{}".into());
    let orders: Box<dyn BufRead> = match value("--orders").map(std::fs::File::open) {
        Some(Ok(file)) => Box::new(std::io::BufReader::new(file)),
        Some(Err(e)) => {
            eprintln!("--orders: {e}");
            std::process::exit(1)
        }
        None => Box::new(std::io::stdin().lock()),
    };
    let app = match GardenApp::new(
        dir,
        "a-development-device-secret-0123456789".into(),
        env!("CARGO_PKG_VERSION").into(),
        network.into(),
        meeting,
        Box::new(Desk(slot.clone())),
    ) {
        Ok(app) => app,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1)
        }
    };
    if let Ok(mut s) = slot.lock() {
        *s = Arc::downgrade(&app);
    }
    if let Err(e) = app.switch_on() {
        eprintln!("{e}");
        std::process::exit(1)
    }
    println!(
        "{}",
        serde_json::json!({ "paired": app.pair().unwrap_or_default() })
    );
    let ticking = app.clone();
    std::thread::spawn(move || loop {
        let _ = ticking.tick();
        std::thread::sleep(std::time::Duration::from_secs(2));
    });
    // `network <name server> ...`: the phone is on another network now.
    for line in orders.lines().map_while(Result::ok) {
        let mut words = line.split_whitespace().map(str::to_string);
        if words.next().as_deref() == Some("network") {
            app.network_changed(words.collect());
        }
    }
    app.switch_off();
}
