//! Budlum Garden on Windows, macOS and Linux.
//!
//! It is the phone's app for a computer: one window with one switch, around
//! the same native half (`garden/ffi`). The switch turns this computer into a
//! member and a validator of the groups it is in; everything else is on the
//! page at budlum.com/garden, in the user's browser. The window can be closed
//! and the garden stays on, with a sign beside the clock; closed while the
//! switch is off, the app ends.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod browser;
mod host;
mod network;
mod secret;
mod words;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use budlum_garden_ffi::yes::Deed;
use budlum_garden_ffi::GardenApp;
use serde::Serialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter as _, Manager as _, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_deep_link::DeepLinkExt as _;
use tauri_plugin_notification::NotificationExt as _;

use crate::browser::With;
use crate::words::Words;

/// The window, in points: eighteen cubes wide, as on a phone.
const SIDE: (f64, f64) = (360.0, 600.0);

/// Started by the computer and not by its user: no window comes.
const QUIET: &str = "--quiet";

/// How often the network is looked at, and how often the native half does its
/// share of the testnet's duty.
const LOOK: Duration = Duration::from_secs(5);
const TICK: Duration = Duration::from_secs(60);

/// What the app keeps while it runs.
pub struct Desk {
    /// What it says, in the computer's language.
    pub words: Words,
    /// The native half, made when it is first needed.
    garden: Mutex<Option<Arc<GardenApp>>>,
    /// From the press until the nodes run.
    opening: AtomicBool,
    /// The user paused it.
    paused: AtomicBool,
    /// What the page is to open with once the switch is on: whoever came from
    /// there goes back by themselves.
    back: Mutex<Option<Option<With>>>,
    /// What the sign beside the clock can be asked for.
    tray: Mutex<Option<Tray>>,
}

struct Tray {
    state: MenuItem<tauri::Wry>,
    page: MenuItem<tauri::Wry>,
    pause: MenuItem<tauri::Wry>,
    on: Option<bool>,
}

fn held<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Desk {
    /// The native half. The first call opens the keeper of secrets, which may
    /// ask its user; an error is a word the window has.
    fn garden(&self, app: &AppHandle) -> Result<Arc<GardenApp>, String> {
        let mut made = held(&self.garden);
        if let Some(garden) = made.as_ref() {
            return Ok(garden.clone());
        }
        let secret = secret::device_secret().map_err(|e| {
            eprintln!("budlum-garden: the keeper of secrets: {e}");
            "failed.keys".to_string()
        })?;
        let dir = app
            .path()
            .app_local_data_dir()
            .map_err(|_| "failed".to_string())?;
        let garden = GardenApp::new(
            dir.join("garden").to_string_lossy().into_owned(),
            secret.as_str().to_string(),
            env!("CARGO_PKG_VERSION").into(),
            include_str!("../../android/app/src/main/assets/testnet.json").into(),
            include_str!("../../android/app/src/main/assets/meeting.json").into(),
            Box::new(host::Host(app.clone())),
        )
        .map_err(|e| {
            eprintln!("budlum-garden: {e}");
            "failed".to_string()
        })?;
        *made = Some(garden.clone());
        Ok(garden)
    }

    /// The native half, if it is there already.
    fn there(&self) -> Option<Arc<GardenApp>> {
        held(&self.garden).clone()
    }

    fn is_on(&self) -> bool {
        self.there().is_some_and(|garden| garden.is_on())
    }
}

/// One group, for the window.
#[derive(Serialize)]
struct Line {
    id: String,
    name: String,
    validates: bool,
}

/// What waits for the user's yes.
#[derive(Serialize)]
struct Asks {
    kind: String,
    amount: String,
    to: String,
    name: String,
    who: String,
}

impl From<Deed> for Asks {
    fn from(deed: Deed) -> Self {
        Self {
            kind: deed.kind,
            amount: deed.amount,
            to: deed.to,
            name: deed.name,
            who: deed.who,
        }
    }
}

/// How things stand.
#[derive(Serialize)]
struct Now {
    system: &'static str,
    language: &'static str,
    on: bool,
    opening: bool,
    paused: bool,
    look: String,
    me: String,
    here: u32,
    groups: Vec<Line>,
    asks: Option<Asks>,
}

/// The native half waits for its nodes and holds its own threads: it is
/// called where waiting stops nobody.
async fn aside<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppHandle, &Desk) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || work(&app, &app.state::<Desk>()))
        .await
        .map_err(|_| "failed".to_string())?
}

#[tauri::command]
async fn now(app: AppHandle) -> Result<Now, String> {
    aside(app, |app, desk| {
        let opening = desk.opening.load(Ordering::SeqCst);
        let mut now = Now {
            system: std::env::consts::OS,
            language: desk.words.language,
            on: false,
            opening,
            paused: desk.paused.load(Ordering::SeqCst),
            look: String::new(),
            me: String::new(),
            here: 0,
            groups: Vec::new(),
            asks: None,
        };
        // While the nodes start the native half answers nobody.
        if opening {
            return Ok(now);
        }
        let garden = desk.garden(app)?;
        let shown = garden.shown();
        now.on = garden.is_on();
        now.look = shown.look;
        now.me = shown.me;
        now.here = shown.here;
        now.groups = shown
            .groups
            .into_iter()
            .map(|g| Line {
                id: g.id,
                name: g.name,
                validates: g.validates,
            })
            .collect();
        now.asks = garden.asked().map(Asks::from);
        Ok(now)
    })
    .await
}

#[tauri::command]
async fn switch(app: AppHandle, on: bool) -> Result<(), String> {
    aside(app, move |app, desk| {
        if on {
            return turn_on(app, desk);
        }
        desk.paused.store(false, Ordering::SeqCst);
        *held(&desk.back) = None;
        if let Some(garden) = desk.there() {
            garden.switch_off();
        }
        told(app);
        Ok(())
    })
    .await
}

fn turn_on(app: &AppHandle, desk: &Desk) -> Result<(), String> {
    if desk.opening.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let done = desk.garden(app).and_then(|garden| {
        garden.switch_on().map_err(|e| {
            eprintln!("budlum-garden: {e}");
            garden.switch_off();
            // Another user of this computer has the door: there is one of it.
            let taken = e.to_string().contains("in use") || e.to_string().contains("10048");
            if taken { "failed.busy" } else { "failed" }.to_string()
        })
    });
    desk.opening.store(false, Ordering::SeqCst);
    told(app);
    done?;
    // It comes back by itself after a restart. The page's own switch for that
    // is asked when it does.
    let _ = app.autolaunch().enable();
    if let Some(with) = held(&desk.back).take() {
        let _ = open(app, desk, with.as_ref());
    }
    Ok(())
}

/// Validate a group, or no longer. The answer is a word when it did not work.
#[tauri::command]
async fn validate(app: AppHandle, id: String, on: bool) -> Result<(), String> {
    aside(app, move |_, desk| {
        let garden = desk.there().ok_or("group.failed")?;
        match garden.validate(id, on).as_deref() {
            None => Ok(()),
            Some("too_many") => Err("group.full".into()),
            Some("exiting") => Err("group.leaves".into()),
            Some(_) => Err("group.failed".into()),
        }
    })
    .await
}

#[tauri::command]
async fn page(app: AppHandle) -> Result<(), String> {
    aside(app, |app, desk| open(app, desk, None)).await
}

/// Open the user's page. While the switch is off the window shows where it
/// is, and the way leads on from there. A page that asked for the app itself
/// is let in where it is: no browser opens another one for it.
fn open(app: &AppHandle, desk: &Desk, with: Option<&With>) -> Result<(), String> {
    if desk.opening.load(Ordering::SeqCst) || !desk.is_on() {
        *held(&desk.back) = Some(with.cloned());
        show(app);
        return Ok(());
    }
    let garden = desk.there().ok_or("failed")?;
    if let Some(page) = with.and_then(|with| with.page.as_deref()) {
        return garden.let_in(page).map_err(|_| "failed".to_string());
    }
    let paired = garden.pair().map_err(|_| "failed".to_string())?;
    browser::open(&paired, with).map_err(|wrong| {
        let _ = app.emit("wrong", wrong.key());
        show(app);
        wrong.key().to_string()
    })
}

/// The user has said yes or no in the window. No fingerprint or password was
/// asked, and the page is told so.
#[tauri::command]
async fn answer(app: AppHandle, yes: bool) -> Result<(), String> {
    aside(app, move |_, desk| {
        if let Some(garden) = desk.there() {
            if yes {
                garden.authenticated(true);
            } else {
                garden.declined();
            }
        }
        Ok(())
    })
    .await
}

/// The window goes; the garden stays where it is on.
#[tauri::command]
fn away(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.close();
    }
}

fn pause(app: &AppHandle, desk: &Desk) {
    let paused = !desk.paused.load(Ordering::SeqCst);
    desk.paused.store(paused, Ordering::SeqCst);
    if let Some(garden) = desk.there() {
        garden.set_paused(paused.then(|| "user".to_string()));
    }
    told(app);
}

/// Something changed: the window looks again, and so does the sign.
fn told(app: &AppHandle) {
    let _ = app.emit("changed", ());
    sign(app);
}

/// The window, over everything else.
pub fn show(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        #[cfg(target_os = "macos")]
        let _ = handle.set_activation_policy(tauri::ActivationPolicy::Regular);
        if let Some(window) = handle.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        } else if let Err(e) = window(&handle) {
            eprintln!("budlum-garden: the window: {e}");
        }
    });
}

fn window(app: &AppHandle) -> tauri::Result<()> {
    let made = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Garden")
        .inner_size(SIDE.0, SIDE.1)
        .resizable(false)
        .maximizable(false)
        .center();
    // On a Mac its own three buttons lie over the ground. Elsewhere the
    // window has the cross of the design and nothing of the system's.
    #[cfg(target_os = "macos")]
    let made = made
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    #[cfg(not(target_os = "macos"))]
    let made = made.decorations(false).shadow(true);
    made.build()?;
    Ok(())
}

/// Closed while it is on, the app goes on beside the clock, and says so once.
fn closed(app: &AppHandle) {
    let desk = app.state::<Desk>();
    if !desk.opening.load(Ordering::SeqCst) && !desk.is_on() {
        app.exit(0);
        return;
    }
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    let Ok(dir) = app.path().app_local_data_dir() else {
        return;
    };
    let said = dir.join("stays");
    if !said.exists() && std::fs::write(&said, b"").is_ok() {
        let words = &desk.words;
        let _ = app
            .notification()
            .builder()
            .title(words.say("stays"))
            .body(words.say("staysHow"))
            .show();
    }
}

/// `budlum-garden://pair` opens the page, with the invite it carries, or lets
/// in the one that names itself, and `budlum-garden://yes` shows what waits for
/// the user. Any site can press these: neither gives anything away or says yes.
/// Whoever is let in still has to come from budlum.com, with the key.
fn link(app: &AppHandle, link: &url::Url) {
    if link.scheme() != "budlum-garden" {
        return;
    }
    if link.host_str() != Some("pair") {
        show(app);
        return;
    }
    let with = With::of(link);
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = open(&app, &app.state::<Desk>(), Some(&with));
    });
}

/// The sign beside the clock: its lines while the garden is off, full while
/// it is on.
fn tray(app: &AppHandle) -> tauri::Result<()> {
    let desk = app.state::<Desk>();
    let words = &desk.words;
    let item = |id: &str, word: &str, on: bool| {
        MenuItem::with_id(app, id, words.say(word), on, None::<&str>)
    };
    let state = item("state", "off", false)?;
    let show_it = item("show", "show", true)?;
    let page = item("page", "page", false)?;
    let pause_it = item("pause", "pause", false)?;
    let quit = item("quit", "quit", true)?;
    let line = || PredefinedMenuItem::separator(app);
    let menu = Menu::with_items(
        app,
        &[
            &state,
            &line()?,
            &show_it,
            &page,
            &pause_it,
            &line()?,
            &quit,
        ],
    )?;
    let made = TrayIconBuilder::with_id("garden");
    #[cfg(target_os = "macos")]
    let made = made.icon_templated(picture(false)?);
    #[cfg(not(target_os = "macos"))]
    let made = made.icon(picture(false)?);
    made.tooltip("Garden")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| {
            let app = app.clone();
            match event.id().as_ref() {
                "show" => show(&app),
                "page" => {
                    std::thread::spawn(move || {
                        let _ = open(&app, &app.state::<Desk>(), None);
                    });
                }
                "pause" => {
                    std::thread::spawn(move || pause(&app, &app.state::<Desk>()));
                }
                "quit" => app.exit(0),
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if !cfg!(target_os = "macos") {
                    show(tray.app_handle());
                }
            }
        })
        .build(app)?;
    *held(&desk.tray) = Some(Tray {
        state,
        page,
        pause: pause_it,
        on: None,
    });
    Ok(())
}

fn picture(on: bool) -> tauri::Result<Image<'static>> {
    // A Mac colours the sign itself; elsewhere it has the brand's green.
    #[cfg(target_os = "macos")]
    let bytes: &[u8] = if on {
        include_bytes!("../icons/tray-mac-on.png")
    } else {
        include_bytes!("../icons/tray-mac-off.png")
    };
    #[cfg(not(target_os = "macos"))]
    let bytes: &[u8] = if on {
        include_bytes!("../icons/tray-on.png")
    } else {
        include_bytes!("../icons/tray-off.png")
    };
    Image::from_bytes(bytes)
}

/// Bring the sign in line with how things stand.
fn sign(app: &AppHandle) {
    let desk = app.state::<Desk>();
    let garden = desk.there();
    let on = garden.as_ref().is_some_and(|garden| garden.is_on());
    let paused = desk.paused.load(Ordering::SeqCst);
    let words = &desk.words;
    let said = match garden {
        Some(garden) if on && !paused => match garden.shown().here {
            0 => words.say("on").to_string(),
            here => words.here(here),
        },
        _ => words.say(if on { "paused" } else { "off" }).to_string(),
    };
    let mut held = held(&desk.tray);
    let Some(tray) = held.as_mut() else { return };
    let _ = tray.state.set_text(&said);
    let _ = tray.page.set_enabled(on);
    let _ = tray.pause.set_enabled(on);
    let _ = tray
        .pause
        .set_text(words.say(if paused { "resume" } else { "pause" }));
    let full = on && !paused;
    if tray.on != Some(full) {
        tray.on = Some(full);
        if let (Some(icon), Ok(picture)) = (app.tray_by_id("garden"), picture(full)) {
            #[cfg(target_os = "macos")]
            let _ = icon.set_icon_templated(Some(picture));
            #[cfg(not(target_os = "macos"))]
            let _ = icon.set_icon(Some(picture));
        }
    }
}

/// What the phone's service does: the network, the duty, and the sign.
fn serve(app: &AppHandle) {
    let desk = app.state::<Desk>();
    let mut watch = network::Watch::new();
    let mut ticked: Option<Instant> = None;
    loop {
        std::thread::sleep(LOOK);
        let on = !desk.opening.load(Ordering::SeqCst) && desk.is_on();
        let Some(garden) = desk.there().filter(|_| on) else {
            ticked = None;
            continue;
        };
        if let Some(names) = watch.moved() {
            garden.network_changed(names);
        }
        if ticked.is_none_or(|at| at.elapsed() >= TICK) {
            ticked = Some(Instant::now());
            let _ = garden.tick();
        }
        sign(app);
    }
}

/// After a start: the switch is brought back to what its user left it at.
/// Started by the computer itself, only where the user wants that.
fn wake(app: &AppHandle, quiet: bool) {
    let desk = app.state::<Desk>();
    desk.opening.store(true, Ordering::SeqCst);
    let garden = desk.garden(app).ok();
    let on = garden
        .filter(|garden| !quiet || garden.start_on_boot())
        .is_some_and(|garden| garden.wake().is_ok() && garden.is_on());
    desk.opening.store(false, Ordering::SeqCst);
    if quiet && !on && app.get_webview_window("main").is_none() {
        app.exit(0);
        return;
    }
    told(app);
    if on {
        if let Some(with) = held(&desk.back).take() {
            let _ = open(app, &desk, with.as_ref());
        }
    }
}

fn main() {
    let quiet = std::env::args().any(|word| word == QUIET);
    let locale = sys_locale::get_locale().unwrap_or_default();
    let built = tauri::Builder::default()
        // The first of them: a second start only shows the one that runs.
        .plugin(tauri_plugin_single_instance::init(|app, words, _| {
            // A link is told of by the plugin for links.
            if !words
                .iter()
                .any(|word| word.starts_with("budlum-garden://"))
            {
                show(app);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![QUIET]),
        ))
        .manage(Desk {
            words: Words::of(&locale),
            garden: Mutex::new(None),
            opening: AtomicBool::new(false),
            paused: AtomicBool::new(false),
            back: Mutex::new(None),
            tray: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            now, switch, validate, page, answer, away
        ])
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Destroyed) {
                closed(window.app_handle());
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            // A desktop without a place for signs still has the app: started
            // again it shows its window.
            if let Err(e) = tray(&handle) {
                eprintln!("budlum-garden: no sign beside the clock: {e}");
            }
            // An installer names the app for its links; an AppImage has none.
            #[cfg(any(target_os = "linux", windows))]
            let _ = app.deep_link().register_all();
            let opened = handle.clone();
            app.deep_link().on_open_url(move |event| {
                for one in event.urls() {
                    link(&opened, &one);
                }
            });
            if quiet {
                #[cfg(target_os = "macos")]
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            } else {
                window(&handle)?;
            }
            for one in app.deep_link().get_current()?.unwrap_or_default() {
                link(&handle, &one);
            }
            let woken = handle.clone();
            std::thread::spawn(move || {
                wake(&woken, quiet);
                serve(&woken);
            });
            Ok(())
        })
        .build(tauri::generate_context!());
    let app = match built {
        Ok(app) => app,
        Err(e) => {
            eprintln!("budlum-garden: {e}");
            std::process::exit(1)
        }
    };
    app.run(|app, event| match event {
        // The last window is gone, and the garden goes on.
        tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } => api.prevent_exit(),
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => show(app),
        _ => {
            let _ = app;
        }
    });
}

#[cfg(test)]
mod tests {
    use std::io::{Read as _, Write as _};
    use std::net::TcpStream;
    use std::time::Duration;

    use budlum_garden_ffi::host::{AppHost, HttpAnswer};
    use budlum_garden_ffi::yes::Deed;
    use budlum_garden_ffi::GardenApp;

    struct Nobody;
    impl AppHost for Nobody {
        fn authenticate(&self, _: Deed) {}
        fn settled(&self) {}
        fn notify(&self, _: String, _: String, _: String, _: String, _: String) {}
        fn near(&self, _: bool) {}
        fn get(&self, _: String) -> HttpAnswer {
            self.post(String::new(), String::new())
        }
        fn post(&self, _: String, _: String) -> HttpAnswer {
            HttpAnswer {
                status: 0,
                body: String::new(),
            }
        }
    }

    /// What the page asks first: who is there.
    fn hello() -> Option<String> {
        let mut door = TcpStream::connect(("127.0.0.1", 47613)).ok()?;
        door.set_read_timeout(Some(Duration::from_secs(10))).ok()?;
        door.write_all(
            b"GET /v1/hello HTTP/1.1\r\nHost: 127.0.0.1:47613\r\nOrigin: https://budlum.com\r\nConnection: close\r\n\r\n",
        )
        .ok()?;
        let mut said = String::new();
        door.read_to_string(&mut said).ok()?;
        Some(said)
    }

    /// The whole native half on this system: the wallet, the nodes and the
    /// door open with the switch, and nothing listens once it is off.
    #[test]
    fn garden_desktop_opens_and_closes_on_this_system() {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        let open = || {
            GardenApp::new(
                dir.to_string_lossy().into_owned(),
                "a-test-device-secret-0123456789-abcdefghijk".into(),
                env!("CARGO_PKG_VERSION").into(),
                include_str!("../../android/app/src/main/assets/testnet.json").into(),
                "{}".into(),
                Box::new(Nobody),
            )
        };
        let app = open();
        assert!(app.is_ok(), "{:?}", app.err());
        let Ok(app) = app else { return };
        let on = app.switch_on();
        assert!(on.is_ok(), "{on:?}");
        let said = hello().unwrap_or_default();
        assert!(said.contains("budlum-garden"), "{said}");
        assert!(said.contains(env!("CARGO_PKG_VERSION")), "{said}");
        assert!(app
            .pair()
            .is_ok_and(|url| url.starts_with("https://budlum.com/garden/#paired=")));
        let me = app.shown().me;
        assert!(app.start_on_boot());
        app.switch_off();
        assert_eq!(hello(), None, "the door is closed");
        assert!(!app.is_on() && !app.start_on_boot());
        // Opened again it is the same wallet.
        drop(app);
        let again = open();
        assert!(again.as_ref().is_ok_and(|app| app.switch_on().is_ok()));
        if let Ok(app) = again {
            assert_eq!(app.shown().me, me);
            app.switch_off();
        }
    }
}
