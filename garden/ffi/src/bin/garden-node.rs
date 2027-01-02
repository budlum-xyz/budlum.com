//! The Garden app without a window and without a user, for a machine that is on
//! all the time: a validator of the testnet like every phone, and beside it the
//! server of budlum.xyz, for those who have no app of their own.
//!
//!   garden-node --dir <dir> [--places <dir>] [--meeting <file>]
//!
//! The server asks it on the loopback address what every page of budlum.xyz may
//! ask an app there, and nothing else: no page is ever let in, and whatever
//! would have to be confirmed is declined. What somebody took on the page comes
//! the other way, as files in `--places`, each of them one place with its
//! proof. This machine brings them to the chain and takes the file away.
//!
//! It goes over to each new month by itself, as every app does. It ends when it
//! is told to (SIGTERM, or Ctrl-C). Whom to ask first in the open network is
//! built in; a network of one's own says it in `--meeting`.
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use budlum_garden_ffi::claim::TOGETHER;
use budlum_garden_ffi::host::{AppHost, HttpAnswer};
use budlum_garden_ffi::rest::Somebody;
use budlum_garden_ffi::yes::Deed;
use budlum_garden_ffi::GardenApp;

/// How often the app's own duty is stepped, and how often one looks for places.
const TICK: Duration = Duration::from_secs(2);
const LOOK: Duration = Duration::from_millis(400);
/// A file that is longer than this is no place.
const LONGEST: u64 = 16 * 1024;

/// Nobody is there: nothing is confirmed, and nothing is shown.
struct Nobody(Arc<Mutex<Weak<GardenApp>>>);

const NOTHING: HttpAnswer = HttpAnswer {
    status: 0,
    body: String::new(),
};

impl AppHost for Nobody {
    fn settled(&self) {}
    fn near(&self, _listens: bool) {}
    fn authenticate(&self, _deed: Deed) {
        let app = self.0.lock().ok().and_then(|slot| slot.upgrade());
        std::thread::spawn(move || {
            if let Some(app) = app {
                app.declined();
            }
        });
    }
    fn get(&self, _url: String) -> HttpAnswer {
        NOTHING
    }
    fn notify(&self, _session: String, _who: String, _from: String, _kind: String, _text: String) {}
    fn post(&self, _url: String, _body: String) -> HttpAnswer {
        NOTHING
    }
}

/// What seals the wallet of this machine: made once, and read by nobody but the
/// user it runs as.
fn secret_of(dir: &Path) -> std::io::Result<String> {
    let file = dir.join("secret");
    if let Ok(had) = fs::read_to_string(&file) {
        return Ok(had.trim().to_string());
    }
    let mut raw = [0u8; 32];
    getrandom::fill(&mut raw).map_err(std::io::Error::other)?;
    let secret = hex::encode(raw);
    let mut open = fs::OpenOptions::new();
    open.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut open, 0o600);
    open.open(&file)?.write_all(secret.as_bytes())?;
    Ok(secret)
}

/// The places that wait in `dir`, as many as go together, whoever came first
/// before the others. What is none goes away at once.
fn waiting(dir: &Path) -> Vec<(PathBuf, serde_json::Value)> {
    let files = fs::read_dir(dir).into_iter().flatten().flatten();
    let mut files: Vec<_> = files
        .filter(|file| file.path().extension().is_some_and(|end| end == "json"))
        .filter_map(|file| Some((file.metadata().ok()?.modified().ok()?, file.path())))
        .collect();
    files.sort();
    let read = files.into_iter().filter_map(|(_, file)| {
        let long = fs::metadata(&file).map_or(u64::MAX, |is| is.len());
        let raw = (long <= LONGEST).then(|| fs::read(&file).ok()).flatten();
        let said = raw.and_then(|raw| serde_json::from_slice(&raw).ok());
        if said.is_none() {
            let _ = fs::remove_file(&file);
        }
        said.map(|said| (file, said))
    });
    read.take(TOGETHER).collect()
}

/// Hand on what waits in `dir`. Each of them alone, for one that does not hold
/// is no reason not to bring the others; the app brings them together.
fn hand_on(app: &GardenApp, dir: &Path) {
    for (file, said) in waiting(dir) {
        match app.pass(std::slice::from_ref(&said)) {
            // There is no testnet to bring it to, and there will be one.
            Err(code) if code == "testnet_off" => return,
            Err(code) => eprintln!("garden-node: a place was not taken: {code}"),
            Ok(()) => {}
        }
        let _ = fs::remove_file(file);
    }
}

/// Until this machine is told to end.
fn told_to_end() -> std::sync::mpsc::Receiver<()> {
    let (tell, told) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build();
        let Ok(runtime) = runtime else { return };
        runtime.block_on(async {
            #[cfg(unix)]
            {
                let kind = tokio::signal::unix::SignalKind::terminate();
                let Ok(mut ends) = tokio::signal::unix::signal(kind) else {
                    return;
                };
                tokio::select! {
                    _ = ends.recv() => {}
                    _ = tokio::signal::ctrl_c() => {}
                }
            }
            #[cfg(not(unix))]
            let _ = tokio::signal::ctrl_c().await;
        });
        let _ = tell.send(());
    });
    told
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let value = |name: &str| args.windows(2).find(|w| w[0] == name).map(|w| w[1].clone());
    let dir = value("--dir").ok_or("garden-node --dir <dir> [--places <dir>]")?;
    let dir = PathBuf::from(dir);
    let places = value("--places").map(PathBuf::from);
    let meeting = match value("--meeting") {
        Some(file) => fs::read_to_string(&file).map_err(|e| format!("{file}: {e}"))?,
        None => include_str!("../../../android/app/src/main/assets/meeting.json").into(),
    };
    for one in places.iter().chain([&dir]) {
        fs::create_dir_all(one).map_err(|e| format!("{}: {e}", one.display()))?;
    }
    let slot = Arc::new(Mutex::new(Weak::new()));
    let app = GardenApp::new(
        dir.join("garden").to_string_lossy().into_owned(),
        secret_of(&dir).map_err(|e| e.to_string())?,
        env!("CARGO_PKG_VERSION").into(),
        include_str!("../../../android/app/src/main/assets/testnet.json").into(),
        meeting,
        Box::new(Nobody(slot.clone())),
    )
    .map_err(|e| e.to_string())?;
    if let Ok(mut slot) = slot.lock() {
        *slot = Arc::downgrade(&app);
    }
    let ends = told_to_end();
    app.switch_on().map_err(|e| e.to_string())?;
    // Somebody always looks: the server asks for those who do.
    let _looks = Somebody::looks();
    println!("garden-node {} is on", env!("CARGO_PKG_VERSION"));
    let ticking = Arc::downgrade(&app);
    std::thread::spawn(move || {
        while let Some(app) = ticking.upgrade() {
            let _ = app.tick();
            drop(app);
            std::thread::sleep(TICK);
        }
    });
    while ends.recv_timeout(LOOK) == Err(std::sync::mpsc::RecvTimeoutError::Timeout) {
        if let Some(places) = &places {
            hand_on(&app, places);
        }
    }
    println!("garden-node ends");
    app.switch_off();
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("garden-node: {why}");
            ExitCode::FAILURE
        }
    }
}
