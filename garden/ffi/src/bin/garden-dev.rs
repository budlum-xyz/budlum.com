//! The Garden app's native half on a computer, for development and for the
//! end-to-end tests: the same object the Android app drives, with a stand-in
//! for the phone around it. Built only with the `dev-origins` feature.
//!
//!   garden-dev --dir <dir>
//!
//! It turns the switch on, prints one JSON line with the pairing address and
//! steps the duty every two seconds until its input closes. The ports are the
//! phone's own, so two of them on one computer each need a network namespace,
//! as two phones each have an address.
use std::io::Read;
use std::sync::{Arc, Mutex, Weak};

use budlum_garden_ffi::host::{AppHost, HttpAnswer};
use budlum_garden_ffi::GardenApp;

/// The phone around the native half: every confirmation is given at once,
/// and no HTTPS leaves the computer.
struct Desk(Arc<Mutex<Weak<GardenApp>>>);

impl AppHost for Desk {
    fn authenticate(&self) {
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
    fn notify(&self, session: String, from: String, kind: String, text: String) {
        println!(
            "{}",
            serde_json::json!({ "notice": { "session": session, "from": from, "kind": kind, "text": text } })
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
    let app = match GardenApp::new(
        dir,
        "a-development-device-secret-0123456789".into(),
        "1.0.0".into(),
        network.into(),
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
    let mut end = Vec::new();
    let _ = std::io::stdin().read_to_end(&mut end);
    app.switch_off();
}
