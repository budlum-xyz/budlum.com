//! The door between the web page and the node: an HTTP and WebSocket
//! listener on 127.0.0.1 alone.
//!
//! A request passes only when every one of these holds:
//!
//! * it arrived on the loopback interface (the socket is bound there);
//! * its `Host` header names the loopback address and this port;
//! * its `Origin` is `https://budlum.com` (development origins only in a
//!   build with the `dev-origins` feature);
//! * for a call, it carries the pairing secret of a page that is let in.
//!
//! Wrong secrets are counted: after [`MAX_BAD_SECRETS`] in a minute every
//! further wrong secret is answered 429 until the minute is over. The live
//! secret always passes, so another app on the phone cannot lock the page
//! out by guessing. Every page has a secret of its own, at most [`MAX_PAGES`]
//! of them at a time: with one more the page that was quiet longest is out, and
//! the switch ends them all.
//!
//! A page of a computer's browser that asked for the app stays where it is. It
//! makes a key, and the link that opens the app carries the key's digest alone.
//! Once the app has let that digest in, the page that shows the key gets its
//! secret here, once: whichever browser it is in, and in the tab it is in.
//!
//! One more site has a door, and it is another one. `https://budlum.xyz` shows
//! what stands on the testnet's chain, which is there for everybody to read,
//! and may ask this phone for that ([`LAND_ORIGIN`]): a handful of questions
//! that are let in by nobody and change nothing. It gets no secret, no socket,
//! no file and no other answer, and is held to [`MAX_READS`] of them a minute.
//!
//! Nothing a request carries past its head is read before the door has let it
//! through, and at most [`MAX_CONNECTIONS`] connections are served at once.
//!
//! The page keeps nothing. Its secret is in its memory alone, and a page that
//! was closed comes in again the way it came in first: the app opens it.

use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::{Arc, PoisonError};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, watch, Mutex};
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::Message;

/// The listener's port; the page's content security policy names it too.
pub const PORT: u16 = 47613;
/// The one origin a release build accepts.
pub const SITE_ORIGIN: &str = "https://budlum.com";
/// The site that may read what stands on the testnet's chain, and nothing else.
pub const LAND_ORIGIN: &str = "https://budlum.xyz";
/// What it asks at the most in a minute, and how long one question may be.
pub const MAX_READS: u32 = 900;
const MAX_QUESTION: usize = 16 * 1024;
/// Wrong secrets tolerated in a minute.
pub const MAX_BAD_SECRETS: u32 = 5;
/// Pages that are let in at the same time.
pub const MAX_PAGES: usize = 8;
/// Digests that are let in and whose pages have not come yet, and how long one waits.
const MAX_COMING: usize = 8;
const COMES: Duration = Duration::from_secs(300);
/// Connections served at the same time.
pub const MAX_CONNECTIONS: usize = 48;
/// The longest request head and body read.
const MAX_HEAD: usize = 8 * 1024;
const MAX_BODY: usize = 4 * 1024 * 1024;
/// How long a request may take to come, and an upload to go on: it is as long
/// as the file is, and is written to one as it comes.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// Passes given out and not yet forgotten.
const PASSES: usize = 512;
/// Said to a page that was told less than what happened.
const ANEW: &str = r#"{"type":"anew"}"#;

/// Whether `origin` may talk to the listener.
#[must_use]
pub fn origin_allowed(origin: &str) -> bool {
    if origin == SITE_ORIGIN {
        return true;
    }
    cfg!(feature = "dev-origins")
        && matches!(
            origin,
            "http://127.0.0.1:8787"
                | "http://localhost:8787"
                | "http://127.0.0.1:5173"
                | "http://localhost:5173"
        )
}

/// Whether `origin` may read what stands on the testnet's chain.
#[must_use]
pub fn reads_allowed(origin: &str) -> bool {
    origin == LAND_ORIGIN
        || cfg!(feature = "dev-origins")
            && matches!(
                origin,
                "http://127.0.0.1:4173" | "http://127.0.0.1:5174" | "http://127.0.0.1:8790"
            )
}

/// Whether `host` names this listener on the loopback address.
#[must_use]
pub fn host_allowed(host: &str, port: u16) -> bool {
    host == format!("127.0.0.1:{port}") || host == format!("localhost:{port}")
}

/// Compare two secrets in time that does not depend on where they differ.
#[must_use]
pub fn same_secret(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// A page that is let in: its secret, and a number no other page has had.
struct Page {
    secret: zeroize::Zeroizing<String>,
    number: u64,
}

/// The pairing state: the pages that are let in and the wrong-secret counter.
pub struct Session {
    /// Whoever was heard last stands last.
    pages: VecDeque<Page>,
    numbers: u64,
    changes: watch::Sender<u64>,
    /// Digests of the keys whose pages may come for their secret, and since when.
    coming: VecDeque<(String, Instant)>,
    bad: u32,
    window: Option<Instant>,
    /// What was asked by the site that only reads, in the minute since then.
    reads: u32,
    reading: Option<Instant>,
    /// What a film's own element may read without the secret: it can show
    /// none. Each names one path and nothing else, and goes with its page.
    passes: VecDeque<(String, String, u64)>,
}

impl Default for Session {
    fn default() -> Self {
        let (changes, _) = watch::channel(0);
        Self {
            pages: VecDeque::new(),
            numbers: 0,
            changes,
            coming: VecDeque::new(),
            bad: 0,
            window: None,
            reads: 0,
            reading: None,
            passes: VecDeque::new(),
        }
    }
}

/// 32 random bytes, base64url.
fn random_text() -> Result<String, String> {
    let mut bytes = zeroize::Zeroizing::new([0u8; 32]);
    getrandom::fill(bytes.as_mut()).map_err(|e| e.to_string())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes.as_ref()))
}

/// Whether `text` is 32 bytes in base64url, as every key, digest and secret is.
fn is_word(text: &str) -> bool {
    text.len() == 43
        && URL_SAFE_NO_PAD
            .decode(text)
            .is_ok_and(|bytes| bytes.len() == 32)
}

impl Session {
    /// Let a page in: a fresh 32-byte secret, base64url. The others stay,
    /// unless there are too many.
    pub fn pair(&mut self) -> Result<String, String> {
        let secret = random_text()?;
        self.numbers = self.numbers.wrapping_add(1);
        self.pages.push_back(Page {
            secret: zeroize::Zeroizing::new(secret.clone()),
            number: self.numbers,
        });
        if self.pages.len() > MAX_PAGES {
            self.pages.pop_front();
        }
        let Self { pages, passes, .. } = self;
        passes.retain(|(_, _, of)| pages.iter().any(|page| page.number == *of));
        self.changes.send_modify(|n| *n = n.wrapping_add(1));
        self.bad = 0;
        Ok(secret)
    }

    /// The page whose key has this digest may come for a secret of its own.
    /// False when it is no digest.
    pub fn let_in(&mut self, digest: &str, now: Instant) -> bool {
        if !is_word(digest) {
            return false;
        }
        self.coming.retain(|(one, _)| one != digest);
        self.coming.push_back((digest.to_string(), now));
        if self.coming.len() > MAX_COMING {
            self.coming.pop_front();
        }
        true
    }

    /// The secret for the page that shows `key`, if the app has let it in. A
    /// key is good for that once.
    fn come(&mut self, key: &str, now: Instant) -> Option<Result<String, String>> {
        self.coming
            .retain(|(_, since)| now.duration_since(*since) < COMES);
        if !is_word(key) {
            return None;
        }
        let digest = URL_SAFE_NO_PAD.encode(Sha256::digest(key.as_bytes()));
        let at = self
            .coming
            .iter()
            .position(|(one, _)| same_secret(one, &digest))?;
        self.coming.remove(at);
        Some(self.pair())
    }

    /// End every session.
    pub fn forget(&mut self) {
        self.pages.clear();
        self.coming.clear();
        self.passes.clear();
        self.changes.send_modify(|n| *n = n.wrapping_add(1));
    }

    /// Whether the page with this number is still let in.
    /// Whether one more question about the chain is answered now.
    fn reads(&mut self, now: Instant) -> bool {
        let over = |since: Instant| now.duration_since(since) >= Duration::from_secs(60);
        if self.reading.is_none_or(over) {
            (self.reading, self.reads) = (Some(now), 0);
        }
        self.reads = self.reads.saturating_add(1);
        self.reads <= MAX_READS
    }

    fn knows(&self, number: u64) -> bool {
        self.pages.iter().any(|page| page.number == number)
    }

    /// A pass for `path`, for as long as the page `of` is let in.
    fn give_pass(&mut self, path: &str, of: u64) -> Result<String, String> {
        let pass = random_text()?;
        self.passes.push_back((pass.clone(), path.to_string(), of));
        if self.passes.len() > PASSES {
            self.passes.pop_front();
        }
        Ok(pass)
    }

    /// Whether `pass` was given for `path`.
    fn lets_in(&self, pass: &str, path: &str) -> bool {
        let given = self.passes.iter();
        let given = given.filter(|(_, of, _)| of == path);
        given.fold(false, |found, (one, _, _)| found | same_secret(one, pass))
    }

    /// Whether `presented` is the secret of a page that is let in, and of
    /// which; counts a wrong one.
    pub fn check(&mut self, presented: Option<&str>, now: Instant) -> Verdict {
        if self
            .window
            .is_some_and(|start| now.duration_since(start) > Duration::from_secs(60))
        {
            self.window = None;
            self.bad = 0;
        }
        let given = presented.unwrap_or("");
        let found = self
            .pages
            .iter()
            .enumerate()
            .fold(None, |found, (at, page)| {
                if same_secret(&page.secret, given) {
                    Some(at)
                } else {
                    found
                }
            });
        // A live secret passes even while wrong ones are limited: a guesser
        // must not be able to shut the page out.
        if let Some(page) = found.and_then(|at| self.pages.remove(at)) {
            let number = page.number;
            self.pages.push_back(page);
            return Verdict::Ok(number);
        }
        if self.bad >= MAX_BAD_SECRETS {
            return Verdict::Limited;
        }
        self.window.get_or_insert(now);
        self.bad += 1;
        Verdict::Refused
    }
}

/// The answer to a presented secret.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    /// The secret of the page with this number.
    Ok(u64),
    /// Of no page that is let in, or none.
    Refused,
    /// Too many wrong secrets this minute.
    Limited,
}

/// The answer to one call, as the app computes it.
pub type CallFuture<'a> = std::pin::Pin<
    Box<dyn std::future::Future<Output = Result<serde_json::Value, (String, String)>> + Send + 'a>,
>;

/// Bytes the page may show: a file of the garden, or a message's.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Content {
    /// A file on this phone.
    File(PathBuf),
    /// Bytes in memory.
    Bytes(Vec<u8>),
}

/// The answer to a request for bytes: they, or the code of why not.
pub type ContentFuture<'a> =
    std::pin::Pin<Box<dyn std::future::Future<Output = Result<Content, String>> + Send + 'a>>;

/// What the listener asks of the app for each call.
pub trait Handler: Send + Sync + 'static {
    /// The app's version, for `/v1/hello`.
    fn version(&self) -> String;
    /// Answer `method` with `params`.
    fn call(&self, method: &str, params: serde_json::Value) -> CallFuture<'_>;
    /// Answer what a site that was let in by nobody asks about the testnet's
    /// chain. Whatever is not that is refused.
    fn public(&self, method: &str, _params: serde_json::Value) -> CallFuture<'_> {
        let why = (String::from("unknown_method"), method.to_string());
        Box::pin(async move { Err(why) })
    }
    /// The bytes at `path`, a path under `/v1/` that [`call`](Self::call)
    /// named: `object/<commitment>`, `chat/<session>/<message>`, or the QR
    /// symbols of one of them under `film/`.
    fn content(&self, path: &str) -> ContentFuture<'_>;
    /// A new file of the open garden for an upload: its name and its path.
    fn upload(&self) -> Option<(String, PathBuf)>;

    /// What a page says on the way for what is worth something only now: the
    /// first byte says what it is, and `page` which of them it was. It may
    /// wait, so it is asked where that holds up nobody.
    fn now(&self, _page: u64, _said: &[u8]) {}

    /// What comes back to the pages on that way.
    fn nows(&self) -> Option<broadcast::Receiver<Arc<Vec<u8>>>> {
        None
    }

    /// `page` is gone from that way, and says nothing more.
    fn now_over(&self, _page: u64) {}
}

/// A running listener; dropping the handle's stop sender ends it.
pub struct Listener {
    stop: Option<tokio::sync::oneshot::Sender<()>>,
}

impl Listener {
    /// Stop accepting and close every connection.
    pub fn stop(&mut self) {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Bind 127.0.0.1:`port` and serve until stopped.
pub async fn start(
    port: u16,
    session: Arc<Mutex<Session>>,
    handler: Arc<dyn Handler>,
    events: broadcast::Sender<String>,
) -> std::io::Result<Listener> {
    start_with_limits(
        port,
        session,
        handler,
        events,
        REQUEST_TIMEOUT,
        MAX_CONNECTIONS,
    )
    .await
}

async fn start_with_limits(
    port: u16,
    session: Arc<Mutex<Session>>,
    handler: Arc<dyn Handler>,
    events: broadcast::Sender<String>,
    request_timeout: Duration,
    max_connections: usize,
) -> std::io::Result<Listener> {
    let socket = TcpListener::bind(("127.0.0.1", port)).await?;
    let slots = Arc::new(tokio::sync::Semaphore::new(max_connections));
    let (stop, mut stopped) = tokio::sync::oneshot::channel();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut stopped => break,
                accepted = socket.accept() => {
                    let Ok((stream, peer)) = accepted else { continue };
                    if !peer.ip().is_loopback() { continue; }
                    // A full house closes the newcomer rather than queueing work.
                    let Ok(slot) = slots.clone().try_acquire_owned() else { continue };
                    let (session, handler, events) = (session.clone(), handler.clone(), events.clone());
                    tokio::spawn(async move {
                        let _ = serve(stream, port, session, handler, events, request_timeout).await;
                        drop(slot);
                    });
                }
            }
        }
    });
    Ok(Listener { stop: Some(stop) })
}

struct Head {
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    length: usize,
}

impl Head {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
}

fn parse_head(raw: &[u8]) -> Option<(Head, usize)> {
    let end = raw.windows(4).position(|w| w == b"\r\n\r\n")?;
    let text = std::str::from_utf8(&raw[..end]).ok()?;
    let mut lines = text.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let method = first.next()?.to_string();
    let path = first.next()?.to_string();
    let mut headers = Vec::new();
    for line in lines {
        let (k, v) = line.split_once(':')?;
        headers.push((k.trim().to_string(), v.trim().to_string()));
    }
    let length = headers
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case("content-length"))
        .and_then(|(_, v)| v.parse().ok())
        .unwrap_or(0);
    Some((
        Head {
            method,
            path,
            headers,
            length,
        },
        end + 4,
    ))
}

async fn serve(
    mut stream: TcpStream,
    port: u16,
    session: Arc<Mutex<Session>>,
    handler: Arc<dyn Handler>,
    events: broadcast::Sender<String>,
    request_timeout: Duration,
) -> std::io::Result<()> {
    let deadline = tokio::time::Instant::now() + request_timeout;
    let mut peek = vec![0u8; MAX_HEAD];
    let (head, body_at) = loop {
        // Tokio's timeout polls a ready inner future before the timer. A peer
        // that has already sent one byte can therefore keep peek ready past
        // the deadline; check the absolute deadline on every iteration too.
        if tokio::time::Instant::now() >= deadline {
            return Ok(());
        }
        let n = match tokio::time::timeout_at(deadline, stream.peek(&mut peek)).await {
            Ok(Ok(n)) => n,
            Ok(Err(error)) => return Err(error),
            Err(_) => return Ok(()),
        };
        if tokio::time::Instant::now() >= deadline {
            return Ok(());
        }
        if n == 0 {
            return Ok(());
        }
        if let Some(parsed) = parse_head(&peek[..n]) {
            break parsed;
        }
        if n >= MAX_HEAD {
            return respond(stream, 431, "", "", "").await;
        }
        // A partial head remains in the socket. Wait briefly before peeking
        // again so a client cannot spin this task while holding a slot.
        tokio::time::sleep(Duration::from_millis(5)).await;
    };
    let host_ok = head.header("host").is_some_and(|h| host_allowed(h, port));
    let origin = head.header("origin").unwrap_or("").to_string();
    if host_ok && reads_allowed(&origin) {
        return read_only(stream, &head, body_at, &origin, session, handler, deadline).await;
    }
    if !host_ok || !origin_allowed(&origin) {
        return respond(stream, 403, "", "", "").await;
    }
    if head
        .header("upgrade")
        .is_some_and(|u| u.eq_ignore_ascii_case("websocket"))
    {
        return match head.path.as_str() {
            "/v1/events" => websocket(stream, port, session, events, deadline).await,
            "/v1/live" => lively(stream, port, session, handler, deadline).await,
            _ => respond(stream, 403, "", &origin, "").await,
        };
    }
    // Only the head was looked at so far. It is taken off the socket now, and
    // it alone: what follows it waits until the door has let it through.
    let mut taken = vec![0u8; body_at];
    match tokio::time::timeout_at(deadline, stream.read_exact(&mut taken)).await {
        Ok(Ok(_)) => {}
        Ok(Err(error)) => return Err(error),
        Err(_) => return Ok(()),
    }
    if head.method == "OPTIONS" {
        return respond(stream, 204, "", &origin, "").await;
    }
    if head.method == "GET" && head.path == "/v1/hello" {
        let body =
            serde_json::json!({ "app": "budlum-garden", "version": handler.version() }).to_string();
        return respond(stream, 200, "application/json", &origin, &body).await;
    }
    // A page that asked for the app, and stayed where it was, comes for its
    // secret. Until the app has let it in there is nothing for it.
    if head.method == "GET" && head.path == "/v1/come" {
        let key = head
            .header("authorization")
            .and_then(|v| v.strip_prefix("Page "))
            .unwrap_or("");
        let came = session.lock().await.come(key, Instant::now());
        return match came {
            Some(secret) => {
                let secret = secret.map_err(std::io::Error::other)?;
                let body = serde_json::json!({ "secret": secret }).to_string();
                respond(stream, 200, "application/json", &origin, &body).await
            }
            None => respond(stream, 204, "", &origin, "").await,
        };
    }
    // No other route is open to an unpaired page, and none but these consumes
    // a request body, so unknown paths cannot occupy all listener slots by
    // advertising bytes they never send.
    let known = match head.method.as_str() {
        "POST" => matches!(head.path.as_str(), "/v1/call" | "/v1/upload" | "/v1/pass"),
        "GET" => ["/v1/object/", "/v1/chat/", "/v1/film/"]
            .iter()
            .any(|route| head.path.starts_with(route)),
        _ => false,
    };
    if !known {
        return respond(stream, 404, "", &origin, "").await;
    }
    let uploading = head.path == "/v1/upload";
    if !uploading && head.length > MAX_BODY {
        return respond(stream, 413, "", &origin, "").await;
    }
    let range = head.header("range").and_then(Range::read);
    // A film is read by its element, a part at a time, with its pass.
    if let Some((path, pass)) = head.path.split_once("?pass=") {
        if head.method != "GET" || !session.lock().await.lets_in(pass, path) {
            return respond(stream, 401, "", &origin, "").await;
        }
        let path = path.trim_start_matches("/v1/").to_string();
        return match handler.content(&path).await {
            Ok(content) => respond_content(stream, &origin, content, range).await,
            Err(_) => respond(stream, 404, "", &origin, "").await,
        };
    }
    let secret = head
        .header("authorization")
        .and_then(|v| v.strip_prefix("Bearer "));
    let verdict = session.lock().await.check(secret, Instant::now());
    let page = match verdict {
        Verdict::Limited => return respond(stream, 429, "", &origin, "").await,
        Verdict::Refused => return respond(stream, 401, "", &origin, "").await,
        Verdict::Ok(page) => page,
    };
    if head.method == "GET" {
        let path = head.path.trim_start_matches("/v1/").to_string();
        return match handler.content(&path).await {
            Ok(content) => respond_content(stream, &origin, content, range).await,
            Err(code) => {
                let body = serde_json::json!({ "error": { "code": code } }).to_string();
                respond(stream, 404, "application/json", &origin, &body).await
            }
        };
    }
    if uploading {
        let Some((name, path)) = handler.upload() else {
            return respond(stream, 409, "", &origin, "").await;
        };
        let taken = take_upload(&mut stream, head.length, &path, request_timeout).await;
        if let Err(why) = &taken {
            if why.kind() == std::io::ErrorKind::StorageFull {
                let _ = tokio::fs::remove_file(&path).await;
                let body = serde_json::json!({ "error": { "code": "no_room" } }).to_string();
                return respond(stream, 507, "application/json", &origin, &body).await;
            }
        }
        if !matches!(taken, Ok(true)) || !session.lock().await.knows(page) {
            let _ = tokio::fs::remove_file(&path).await;
            return Ok(());
        }
        let body = serde_json::json!({ "result": { "upload": name, "bytes": head.length } });
        return respond(stream, 200, "application/json", &origin, &body.to_string()).await;
    }
    let Some(body) = read_body(&mut stream, head.length, MAX_BODY, deadline).await? else {
        return Ok(());
    };
    // The page may be out by now: its sender was delivering its body. Never
    // dispatch a call authorized by a retired secret.
    if !session.lock().await.knows(page) {
        return respond(stream, 401, "", &origin, "").await;
    }
    let Ok(request) = serde_json::from_slice::<serde_json::Value>(&body) else {
        return respond(stream, 400, "", &origin, "").await;
    };
    if head.path == "/v1/pass" {
        let path = request.get("path").and_then(|p| p.as_str()).unwrap_or("");
        let shown = ["/v1/object/", "/v1/chat/"];
        if !shown.iter().any(|route| path.starts_with(route)) || path.contains('?') {
            return respond(stream, 400, "", &origin, "").await;
        }
        let pass = session.lock().await.give_pass(path, page);
        let pass = pass.map_err(std::io::Error::other)?;
        let body = serde_json::json!({ "result": { "pass": pass } }).to_string();
        return respond(stream, 200, "application/json", &origin, &body).await;
    }
    let method = request
        .get("method")
        .and_then(|m| m.as_str())
        .unwrap_or("")
        .to_string();
    let params = request
        .get("params")
        .cloned()
        .unwrap_or(serde_json::Value::Null);
    let body = match handler.call(&method, params).await {
        Ok(result) => serde_json::json!({ "result": result }),
        Err((code, message)) => {
            serde_json::json!({ "error": { "code": code, "message": message } })
        }
    };
    let status = if body.get("error").is_some() {
        422
    } else {
        200
    };
    respond(
        stream,
        status,
        "application/json",
        &origin,
        &body.to_string(),
    )
    .await
}

/// The door of the site that reads the chain: one route, for a question and its
/// answer, and the one that says that this app is here.
async fn read_only(
    mut stream: TcpStream,
    head: &Head,
    body_at: usize,
    origin: &str,
    session: Arc<Mutex<Session>>,
    handler: Arc<dyn Handler>,
    deadline: tokio::time::Instant,
) -> std::io::Result<()> {
    let mut taken = vec![0u8; body_at];
    match tokio::time::timeout_at(deadline, stream.read_exact(&mut taken)).await {
        Ok(Ok(_)) => {}
        Ok(Err(error)) => return Err(error),
        Err(_) => return Ok(()),
    }
    match (head.method.as_str(), head.path.as_str()) {
        ("OPTIONS", _) => return respond(stream, 204, "", origin, "").await,
        ("GET", "/v1/hello") => {
            let body = serde_json::json!({ "app": "budlum-garden", "version": handler.version() });
            return respond(stream, 200, "application/json", origin, &body.to_string()).await;
        }
        ("POST", "/v1/net") => {}
        _ => return respond(stream, 403, "", origin, "").await,
    }
    if head.length > MAX_QUESTION {
        return respond(stream, 413, "", origin, "").await;
    }
    if !session.lock().await.reads(Instant::now()) {
        return respond(stream, 429, "", origin, "").await;
    }
    let Some(body) = read_body(&mut stream, head.length, MAX_QUESTION, deadline).await? else {
        return Ok(());
    };
    let Ok(request) = serde_json::from_slice::<serde_json::Value>(&body) else {
        return respond(stream, 400, "", origin, "").await;
    };
    let method = request.get("method").and_then(|m| m.as_str());
    let params = request.get("params").cloned().unwrap_or_default();
    let (status, body) = match handler.public(method.unwrap_or_default(), params).await {
        Ok(result) => (200, serde_json::json!({ "result": result })),
        Err((code, message)) => {
            let error = serde_json::json!({ "code": code, "message": message });
            (422, serde_json::json!({ "error": error }))
        }
    };
    respond(
        stream,
        status,
        "application/json",
        origin,
        &body.to_string(),
    )
    .await
}

/// Read `length` bytes of body: nothing of it was read before the door let
/// the request through. `None` when the body is longer than `max` or did not
/// come before `deadline`.
async fn read_body(
    stream: &mut TcpStream,
    length: usize,
    max: usize,
    deadline: tokio::time::Instant,
) -> std::io::Result<Option<Vec<u8>>> {
    if length > max {
        return Ok(None);
    }
    let mut buffer = vec![0u8; length];
    let mut have = 0;
    while have < buffer.len() {
        // A sender whose bytes keep the socket ready must not outrun the
        // timer: the absolute deadline is checked on every turn too.
        if tokio::time::Instant::now() >= deadline {
            return Ok(None);
        }
        let Some(part) = buffer.get_mut(have..) else {
            return Ok(None);
        };
        match tokio::time::timeout_at(deadline, stream.read(part)).await {
            Ok(Ok(0)) | Err(_) => return Ok(None),
            Ok(Ok(n)) => have += n,
            Ok(Err(error)) => return Err(error),
        }
    }
    Ok((tokio::time::Instant::now() < deadline).then_some(buffer))
}

/// Stream an upload into the new file at `path`. True once all of it is there.
async fn take_upload(
    stream: &mut TcpStream,
    length: usize,
    path: &std::path::Path,
    part_timeout: Duration,
) -> std::io::Result<bool> {
    let mut file = tokio::fs::File::create(path).await?;
    let mut left = length;
    let mut chunk = vec![0u8; 64 * 1024];
    while left > 0 {
        let want = left.min(chunk.len());
        let Some(part) = chunk.get_mut(..want) else {
            return Ok(false);
        };
        let read = match tokio::time::timeout(part_timeout, stream.read(part)).await {
            Ok(Ok(0)) | Err(_) => return Ok(false),
            Ok(Ok(n)) => n,
            Ok(Err(error)) => return Err(error),
        };
        file.write_all(chunk.get(..read).unwrap_or_default())
            .await?;
        left -= read;
    }
    file.flush().await?;
    Ok(true)
}

/// The media type of `head`, the first bytes of a file, told from the bytes
/// alone: what an author calls a file decides nothing here.
#[must_use]
pub fn sniff(head: &[u8]) -> &'static str {
    let at = |from: usize, mark: &[u8]| head.get(from..from + mark.len()) == Some(mark);
    if at(0, b"\xFF\xD8\xFF") {
        "image/jpeg"
    } else if at(0, b"\x89PNG\r\n\x1A\n") {
        "image/png"
    } else if at(0, b"GIF87a") || at(0, b"GIF89a") {
        "image/gif"
    } else if at(0, b"RIFF") && at(8, b"WEBP") {
        "image/webp"
    } else if at(4, b"ftypavif") {
        "image/avif"
    } else if at(4, b"ftyp") {
        "video/mp4"
    } else if at(0, b"\x1A\x45\xDF\xA3") {
        "video/webm"
    } else if at(0, b"OggS") {
        "audio/ogg"
    } else if at(0, b"ID3") || at(0, b"\xFF\xFB") {
        "audio/mpeg"
    } else {
        "application/octet-stream"
    }
}

/// The most of a part that is asked for without an end. A film that rests
/// takes nothing off its way and does not let go of it either: a page has six
/// of them, and with six films that rest it would ask for nothing any more.
/// With a part of this size a way is free again, and the film asks for the
/// next when it comes to it.
const PART: u64 = 2 << 20;

/// The part of something that is asked for: from a byte on, and up to one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Range(u64, Option<u64>);

impl Range {
    /// `bytes=0-` and `bytes=100-199`; any other kind asks for all of it.
    fn read(header: &str) -> Option<Self> {
        let (from, to) = header.trim().strip_prefix("bytes=")?.split_once('-')?;
        let to = if to.is_empty() {
            None
        } else {
            Some(to.parse().ok()?)
        };
        Some(Self(from.parse().ok()?, to))
    }

    /// Where it begins in something of this length, and how long it is.
    fn of(self, length: u64) -> Option<(u64, u64)> {
        let open = self.0.saturating_add(PART);
        let end = self.1.map_or(open, |to| to.saturating_add(1)).min(length);
        (self.0 < end).then(|| (self.0, end - self.0))
    }
}

async fn respond_content(
    mut stream: TcpStream,
    origin: &str,
    content: Content,
    range: Option<Range>,
) -> std::io::Result<()> {
    match content {
        Content::Bytes(bytes) => {
            stream
                .write_all(answer_head(200, sniff(&bytes), origin, bytes.len()).as_bytes())
                .await?;
            stream.write_all(&bytes).await?;
        }
        Content::File(path) => {
            let mut file = tokio::fs::File::open(&path).await?;
            let length = file.metadata().await?.len();
            let mut chunk = vec![0u8; 256 * 1024];
            let read = file.read(&mut chunk[..64]).await?;
            let kind = sniff(chunk.get(..read).unwrap_or_default());
            let part = range.map(|range| range.of(length));
            let (from, long) = match part {
                Some(None) => {
                    let head = format!("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\nContent-Range: bytes */{length}\r\nConnection: close\r\n\r\n");
                    stream.write_all(head.as_bytes()).await?;
                    return close(stream).await;
                }
                Some(Some(part)) => part,
                None => (0, length),
            };
            let size = usize::try_from(long).unwrap_or(usize::MAX);
            let head = answer_head(if part.is_some() { 206 } else { 200 }, kind, origin, size);
            let mut head = head.trim_end_matches("\r\n").to_string();
            head.push_str("\r\nAccept-Ranges: bytes\r\n");
            if part.is_some() {
                let last = from + long - 1;
                head.push_str(&format!("Content-Range: bytes {from}-{last}/{length}\r\n"));
            }
            head.push_str("\r\n");
            stream.write_all(head.as_bytes()).await?;
            file.seek(std::io::SeekFrom::Start(from)).await?;
            let mut left = long;
            while left > 0 {
                let most = usize::try_from(left).map_or(chunk.len(), |left| left.min(chunk.len()));
                let read = file.read(&mut chunk[..most]).await?;
                if read == 0 {
                    break;
                }
                stream
                    .write_all(chunk.get(..read).unwrap_or_default())
                    .await?;
                left -= read as u64;
            }
        }
    }
    close(stream).await
}

/// Close after the answer: whatever the page still sends is read for a moment
/// and dropped. A socket closed with unread bytes resets, and a reset takes
/// the answer with it: the page would hear of a dead app instead of a refusal.
async fn close(mut stream: TcpStream) -> std::io::Result<()> {
    stream.shutdown().await?;
    let mut chunk = [0u8; 4096];
    let mut left = 64 * 1024usize;
    let end = tokio::time::Instant::now() + Duration::from_millis(400);
    while left > 0 {
        match tokio::time::timeout_at(end, stream.read(&mut chunk)).await {
            Ok(Ok(n)) if n > 0 => left = left.saturating_sub(n),
            _ => break,
        }
    }
    Ok(())
}

async fn respond(
    mut stream: TcpStream,
    status: u16,
    kind: &str,
    origin: &str,
    body: &str,
) -> std::io::Result<()> {
    stream
        .write_all(answer_head(status, kind, origin, body.len()).as_bytes())
        .await?;
    stream.write_all(body.as_bytes()).await?;
    close(stream).await
}

fn answer_head(status: u16, kind: &str, origin: &str, length: usize) -> String {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        206 => "Partial Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        413 => "Payload Too Large",
        422 => "Unprocessable Content",
        429 => "Too Many Requests",
        431 => "Request Header Fields Too Large",
        503 => "Service Unavailable",
        507 => "Insufficient Storage",
        _ => "Error",
    };
    let mut head = format!("HTTP/1.1 {status} {reason}\r\nContent-Length: {length}\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n");
    if !kind.is_empty() {
        head.push_str(&format!("Content-Type: {kind}\r\n"));
    }
    // CORS and private network access are granted to the allowed origin only.
    if origin_allowed(origin) || reads_allowed(origin) {
        head.push_str(&format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: Authorization, Content-Type, Range\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n"));
    }
    head.push_str("\r\n");
    head
}

/// A page that was let in: its socket, its number, and word of whoever comes
/// or goes.
type Entered = (
    tokio_tungstenite::WebSocketStream<TcpStream>,
    u64,
    watch::Receiver<u64>,
);

/// Let a page in on a socket. `None` when it was not.
async fn enter(
    stream: TcpStream,
    port: u16,
    session: &Arc<Mutex<Session>>,
    deadline: tokio::time::Instant,
) -> Option<Entered> {
    // The handshake checks the origin and the host again, on the request the
    // WebSocket library itself parsed.
    let check = |request: &Request, response: Response| -> Result<Response, ErrorResponse> {
        let header = |name: &str| {
            request
                .headers()
                .get(name)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
        };
        if origin_allowed(header("origin")) && host_allowed(header("host"), port) {
            Ok(response)
        } else {
            let mut refused = ErrorResponse::new(None);
            *refused.status_mut() = tokio_tungstenite::tungstenite::http::StatusCode::FORBIDDEN;
            Err(refused)
        }
    };
    if tokio::time::Instant::now() >= deadline {
        return None;
    }
    let Ok(Ok(mut socket)) =
        tokio::time::timeout_at(deadline, tokio_tungstenite::accept_hdr_async(stream, check)).await
    else {
        return None;
    };
    if tokio::time::Instant::now() >= deadline {
        return None;
    }
    // The first frame carries the secret; nothing is sent before it passes.
    let first = tokio::time::timeout_at(deadline, socket.next()).await;
    if tokio::time::Instant::now() >= deadline {
        return None;
    }
    let secret = match first {
        Ok(Some(Ok(Message::Text(text)))) => serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("secret").and_then(|s| s.as_str()).map(str::to_string)),
        _ => None,
    };
    let (verdict, changes) = {
        let mut paired = session.lock().await;
        let verdict = paired.check(secret.as_deref(), Instant::now());
        (verdict, paired.changes.subscribe())
    };
    let Verdict::Ok(number) = verdict else {
        let _ = socket.close(None).await;
        return None;
    };
    Some((socket, number, changes))
}

/// The page was too slow, and something of everybody is missing: said of no
/// garden, which is eight noughts.
const MISSED: [u8; 9] = [7, 0, 0, 0, 0, 0, 0, 0, 0];
/// Each page that comes on this way has a number of its own.
static PAGES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
/// How long a page may take for what is sent, and for a word of farewell.
const TAKES: Duration = Duration::from_secs(20);
const CLOSES: Duration = Duration::from_secs(1);

/// The way for what is worth something only now: bytes both ways, for the page
/// that is paired.
async fn lively(
    stream: TcpStream,
    port: u16,
    session: Arc<Mutex<Session>>,
    handler: Arc<dyn Handler>,
    deadline: tokio::time::Instant,
) -> std::io::Result<()> {
    // Small and often: nothing of it waits to be sent with something else.
    stream.set_nodelay(true)?;
    let Some(mut feed) = handler.nows() else {
        return Ok(());
    };
    let Some((socket, number, mut changes)) = enter(stream, port, &session, deadline).await else {
        return Ok(());
    };
    let (mut out, mut said) = socket.split();
    let page = PAGES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    // What is said is taken one after the other, and what comes back does not
    // wait for it. Once the page is out, nothing it said is taken any more.
    let open = Arc::new(std::sync::Mutex::new(true));
    let (ear, door) = (handler.clone(), open.clone());
    let mut listens = tokio::spawn(async move {
        while let Some(Ok(message)) = said.next().await {
            match message {
                Message::Binary(bytes) if bytes.len() <= MAX_BODY => {
                    let (ear, door) = (ear.clone(), door.clone());
                    let takes = move || {
                        let open = door.lock().unwrap_or_else(PoisonError::into_inner);
                        if *open {
                            ear.now(page, &bytes);
                        }
                    };
                    if tokio::task::spawn_blocking(takes).await.is_err() {
                        break;
                    }
                }
                Message::Close(_) => break,
                _ => {}
            }
        }
    });
    let out_again =
        async { while changes.changed().await.is_ok() && session.lock().await.knows(number) {} };
    let speaks = async {
        loop {
            let said = match feed.recv().await {
                Ok(bytes) => bytes.as_slice().to_vec(),
                Err(broadcast::error::RecvError::Lagged(_)) => MISSED.to_vec(),
                Err(_) => break,
            };
            // A page that takes nothing any more is none.
            let sent = tokio::time::timeout(TAKES, out.send(Message::binary(said)));
            if !matches!(sent.await, Ok(Ok(()))) {
                break;
            }
        }
    };
    // Whichever ends first ends all of it, a page that does not listen too.
    tokio::select! {
        _ = &mut listens => {},
        () = out_again => {},
        () = speaks => {},
    }
    listens.abort();
    let over = move || {
        *open.lock().unwrap_or_else(PoisonError::into_inner) = false;
        handler.now_over(page);
    };
    let _ = tokio::task::spawn_blocking(over).await;
    let _ = tokio::time::timeout(CLOSES, out.close()).await;
    Ok(())
}

async fn websocket(
    stream: TcpStream,
    port: u16,
    session: Arc<Mutex<Session>>,
    events: broadcast::Sender<String>,
    deadline: tokio::time::Instant,
) -> std::io::Result<()> {
    let Some((mut socket, number, mut session_changes)) =
        enter(stream, port, &session, deadline).await
    else {
        return Ok(());
    };
    let mut feed = events.subscribe();
    // The nodes keep their own pace for as long as this page listens.
    let _looks = crate::rest::Somebody::looks();
    let mut unseen = None;
    loop {
        tokio::select! {
            changed = session_changes.changed() => {
                if changed.is_err() || !session.lock().await.knows(number) {
                    let _ = socket.close(None).await;
                    break;
                }
            },
            event = feed.recv() => {
                if !session.lock().await.knows(number) {
                    let _ = socket.close(None).await;
                    break;
                }
                match event {
                    Ok(text) => if socket.send(Message::text(text)).await.is_err() { break },
                    // More happened than it could be told: it asks for everything anew.
                    Err(broadcast::error::RecvError::Lagged(_)) => if socket.send(Message::text(ANEW)).await.is_err() { break },
                    Err(_) => break,
                }
            },
            incoming = socket.next() => {
                if !session.lock().await.knows(number) {
                    let _ = socket.close(None).await;
                    break;
                }
                match incoming {
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    // Its user looks at it, or at something else.
                    Some(Ok(Message::Text(text))) => {
                        let said = serde_json::from_str::<serde_json::Value>(&text).ok();
                        match said.and_then(|said| said.get("seen")?.as_bool()) {
                            Some(true) => unseen = None,
                            Some(false) => {
                                unseen.get_or_insert_with(crate::rest::Unseen::begins);
                            }
                            None => {}
                        }
                    }
                    _ => {}
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;

    /// Answers with what it was asked, over an upload directory.
    struct Echo(PathBuf);
    impl Handler for Echo {
        fn version(&self) -> String {
            "1.0.0".into()
        }
        fn public(&self, method: &str, _: serde_json::Value) -> CallFuture<'_> {
            let known = (method == "net.status").then(|| serde_json::json!(method));
            Box::pin(async move { known.ok_or_else(|| ("unknown_method".into(), String::new())) })
        }
        fn call(&self, method: &str, _: serde_json::Value) -> CallFuture<'_> {
            let method = method.to_string();
            Box::pin(async move { Ok(serde_json::json!({ "method": method })) })
        }
        fn content(&self, path: &str) -> ContentFuture<'_> {
            let found = match path {
                "object/seed" => Ok(Content::Bytes(b"\x89PNG\r\n\x1A\nseed".to_vec())),
                "object/film" => Ok(Content::File(self.0.join("film"))),
                _ => Err("gone".to_string()),
            };
            Box::pin(async move { found })
        }
        fn upload(&self) -> Option<(String, PathBuf)> {
            Some(("ab12".into(), self.0.join("ab12")))
        }
    }

    #[tokio::test]
    async fn garden_a_site_that_only_reads_gets_nothing_else() {
        let port = 47_713;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let handler: Arc<dyn Handler> = echo();
        let _running = start(port, session, handler, quiet()).await.unwrap();
        let host = format!("127.0.0.1:{port}");
        let ask = |path: &str, origin: &str, auth: &str, body: &str| {
            format!("POST {path} HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\n{auth}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len())
        };
        let question = r#"{"method":"net.status"}"#;
        let answer = raw(port, ask("/v1/net", LAND_ORIGIN, "", question)).await;
        assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
        assert!(answer.contains("Access-Control-Allow-Origin: https://budlum.xyz\r\n"));
        assert!(answer.ends_with(r#"{"result":"net.status"}"#), "{answer}");
        // No other question, and not with the page's own secret either.
        let other = raw(
            port,
            ask("/v1/net", LAND_ORIGIN, "", r#"{"method":"chats"}"#),
        )
        .await;
        assert!(other.starts_with("HTTP/1.1 422"), "{other}");
        let auth = format!("Authorization: Bearer {secret}\r\n");
        for path in ["/v1/call", "/v1/upload", "/v1/pass", "/v1/events"] {
            let answer = raw(port, ask(path, LAND_ORIGIN, &auth, question)).await;
            assert!(answer.starts_with("HTTP/1.1 403"), "{path}: {answer}");
        }
        for path in ["/v1/object/00", "/v1/come"] {
            let get = format!(
                "GET {path} HTTP/1.1\r\nHost: {host}\r\nOrigin: {LAND_ORIGIN}\r\n{auth}\r\n"
            );
            let answer = raw(port, get).await;
            assert!(answer.starts_with("HTTP/1.1 403"), "{path}: {answer}");
        }
        // The page's own site has no use for that door, and others have none.
        let own = raw(port, ask("/v1/net", SITE_ORIGIN, "", question)).await;
        assert!(own.starts_with("HTTP/1.1 404"), "{own}");
        for origin in [
            "http://budlum.xyz",
            "https://budlum.xyz.evil.example",
            &format!("https://www.{}", "budlum.xyz"),
        ] {
            let answer = raw(port, ask("/v1/net", origin, "", question)).await;
            assert!(answer.starts_with("HTTP/1.1 403"), "{origin}: {answer}");
            assert!(!answer.contains("Access-Control"));
        }
        let long = "x".repeat(MAX_QUESTION + 1);
        let answer = raw(port, ask("/v1/net", LAND_ORIGIN, "", &long)).await;
        assert!(answer.starts_with("HTTP/1.1 413"), "{answer}");
        // Every minute so many questions, and no more.
        let mut session = Session::default();
        let now = Instant::now();
        assert!((0..MAX_READS).all(|_| session.reads(now)));
        assert!(!session.reads(now));
        assert!(session.reads(now + Duration::from_secs(61)));
    }

    fn echo() -> Arc<Echo> {
        let dir = tempfile::tempdir().map(|d| d.keep()).unwrap_or_default();
        std::fs::write(dir.join("film"), b"\x89PNG\r\n\x1A\nseed").unwrap();
        Arc::new(Echo(dir))
    }

    fn quiet() -> broadcast::Sender<String> {
        broadcast::channel(8).0
    }

    async fn raw(port: u16, request: String) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut out = Vec::new();
        stream.read_to_end(&mut out).await.unwrap();
        String::from_utf8_lossy(&out).into_owned()
    }

    fn call(_port: u16, origin: &str, host: &str, secret: Option<&str>) -> String {
        let body = r#"{"method":"status","params":{}}"#;
        let auth = secret
            .map(|s| format!("Authorization: Bearer {s}\r\n"))
            .unwrap_or_default();
        format!("POST /v1/call HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\n{auth}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len())
    }

    #[tokio::test]
    async fn garden_body_timeout_releases_the_slot_and_read_routes_skip_bodies() {
        let port = 47_714;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let _listener = start_with_limits(
            port,
            session,
            echo(),
            quiet(),
            Duration::from_millis(150),
            1,
        )
        .await
        .unwrap();
        let host = format!("127.0.0.1:{port}");
        let body = r#"{"method":"status","params":{}}"#;
        let mut slow = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let head = format!(
            "POST /v1/call HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nAuthorization: Bearer {secret}\r\nContent-Length: {}\r\n\r\n",
            body.len()
        );
        slow.write_all(head.as_bytes()).await.unwrap();
        let mut closed = Vec::new();
        tokio::time::timeout(Duration::from_secs(1), slow.read_to_end(&mut closed))
            .await
            .unwrap()
            .unwrap();
        assert!(closed.is_empty(), "a partial call gets no response");

        // A GET does not wait for the claimed body, and proves the timed-out
        // call returned the sole connection slot.
        let hello = raw(
            port,
            format!("GET /v1/hello HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nContent-Length: 1\r\n\r\n"),
        )
        .await;
        assert!(hello.starts_with("HTTP/1.1 200"), "{hello}");
        let unknown = raw(
            port,
            format!("GET /unknown HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nContent-Length: 1\r\n\r\n"),
        )
        .await;
        assert!(unknown.starts_with("HTTP/1.1 404"), "{unknown}");
    }

    #[tokio::test]
    async fn garden_partial_ready_head_cannot_hold_a_connection_slot_past_its_deadline() {
        let port = 47_716;
        let session = Arc::new(Mutex::new(Session::default()));
        let _listener = start_with_limits(
            port,
            session,
            echo(),
            quiet(),
            Duration::from_millis(100),
            1,
        )
        .await
        .unwrap();
        let mut partial = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        partial.write_all(b"G").await.unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;

        let host = format!("127.0.0.1:{port}");
        let hello = raw(
            port,
            format!("GET /v1/hello HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\n\r\n"),
        )
        .await;
        assert!(hello.starts_with("HTTP/1.1 200"), "{hello}");
    }

    #[tokio::test]
    async fn garden_switch_off_revokes_a_call_waiting_for_its_body() {
        let port = 47_715;
        let session = Arc::new(Mutex::new(Session::default()));
        let old_secret = session.lock().await.pair().unwrap();
        let _listener = start(port, session.clone(), echo(), quiet()).await.unwrap();
        let host = format!("127.0.0.1:{port}");
        let body = r#"{"method":"status","params":{}}"#;
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let head = format!(
            "POST /v1/call HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nAuthorization: Bearer {old_secret}\r\nContent-Length: {}\r\n\r\n",
            body.len()
        );
        stream.write_all(head.as_bytes()).await.unwrap();
        tokio::time::sleep(Duration::from_millis(50)).await;
        session.lock().await.forget();
        stream.write_all(body.as_bytes()).await.unwrap();
        let mut response = String::new();
        tokio::time::timeout(Duration::from_secs(2), stream.read_to_string(&mut response))
            .await
            .unwrap()
            .unwrap();
        assert!(response.starts_with("HTTP/1.1 401"), "{response}");
    }

    #[tokio::test]
    async fn garden_switch_off_closes_a_quiet_websocket_and_releases_its_slot() {
        let port = 47_717;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let _listener =
            start_with_limits(port, session.clone(), echo(), quiet(), REQUEST_TIMEOUT, 1)
                .await
                .unwrap();

        let mut request = format!("ws://127.0.0.1:{port}/v1/events")
            .into_client_request()
            .unwrap();
        request
            .headers_mut()
            .insert("origin", SITE_ORIGIN.parse().unwrap());
        let stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let (mut socket, _) = tokio_tungstenite::client_async(request, stream)
            .await
            .unwrap();
        socket
            .send(Message::Text(
                serde_json::json!({ "secret": secret }).to_string().into(),
            ))
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(50)).await;
        session.lock().await.forget();
        let closed = tokio::time::timeout(Duration::from_secs(1), socket.next())
            .await
            .unwrap();
        assert!(matches!(closed, Some(Ok(Message::Close(_))) | None));

        let host = format!("127.0.0.1:{port}");
        let hello = raw(
            port,
            format!("GET /v1/hello HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\n\r\n"),
        )
        .await;
        assert!(hello.starts_with("HTTP/1.1 200"), "{hello}");
    }

    /// A page that is slower than what happens is told that it missed some
    /// of it, and hears what comes after.
    #[tokio::test]
    async fn garden_a_page_that_missed_something_is_told_so() {
        let port = 47_724;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let events = quiet();
        let _listener = start_with_limits(
            port,
            session.clone(),
            echo(),
            events.clone(),
            REQUEST_TIMEOUT,
            1,
        )
        .await
        .unwrap();
        let mut request = format!("ws://127.0.0.1:{port}/v1/events")
            .into_client_request()
            .unwrap();
        request
            .headers_mut()
            .insert("origin", SITE_ORIGIN.parse().unwrap());
        let stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let (mut socket, _) = tokio_tungstenite::client_async(request, stream)
            .await
            .unwrap();
        let hello = serde_json::json!({ "secret": secret }).to_string();
        socket.send(Message::text(hello)).await.unwrap();
        tokio::time::sleep(Duration::from_millis(50)).await;
        // More at once than what waits for a page is kept for.
        for number in 0..20 {
            events.send(format!("event {number}")).unwrap();
        }
        let mut heard = Vec::new();
        for _ in 0..9 {
            let next = tokio::time::timeout(Duration::from_secs(1), socket.next()).await;
            let Ok(Some(Ok(Message::Text(text)))) = next else {
                panic!("{next:?} after {heard:?}");
            };
            heard.push(text.to_string());
        }
        assert_eq!(heard.first().map(String::as_str), Some(ANEW));
        assert_eq!(heard.last().map(String::as_str), Some("event 19"));
    }

    /// A page in which a call goes on stays open where nobody sees it. The app
    /// knows that, and tells of messages itself meanwhile.
    #[tokio::test]
    async fn garden_a_page_says_whether_somebody_looks_at_it() {
        use crate::rest::Unseen;
        let port = 47_727;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let (_listener, events) = (
            start_with_limits(port, session.clone(), echo(), quiet(), REQUEST_TIMEOUT, 1)
                .await
                .unwrap(),
            format!("ws://127.0.0.1:{port}/v1/events"),
        );
        let mut request = events.into_client_request().unwrap();
        let headers = request.headers_mut();
        headers.insert("origin", SITE_ORIGIN.parse().unwrap());
        let stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let entered = tokio_tungstenite::client_async(request, stream).await;
        let (mut socket, _) = entered.unwrap();
        let hello = serde_json::json!({ "secret": secret }).to_string();
        socket.send(Message::text(hello)).await.unwrap();
        for (said, pages) in [
            (r#"{"seen":false}"#, 1),
            (r#"{"seen":false}"#, 1),
            ("what", 1),
            (r#"{"seen":true}"#, 0),
            (r#"{"seen":false}"#, 1),
        ] {
            socket.send(Message::text(said)).await.unwrap();
            tokio::time::sleep(Duration::from_millis(50)).await;
            assert_eq!(Unseen::pages(), pages, "after {said}");
        }
        drop(socket);
        tokio::time::sleep(Duration::from_millis(50)).await;
        assert_eq!(Unseen::pages(), 0, "a page that is gone");
    }

    /// Says back what it hears, and counts who has gone.
    struct Now(
        broadcast::Sender<Arc<Vec<u8>>>,
        std::sync::atomic::AtomicUsize,
    );
    impl Handler for Now {
        fn version(&self) -> String {
            "1.2.2".into()
        }
        fn call(&self, _: &str, _: serde_json::Value) -> CallFuture<'_> {
            Box::pin(async { Ok(serde_json::json!({})) })
        }
        fn content(&self, _: &str) -> ContentFuture<'_> {
            Box::pin(async { Err("gone".to_string()) })
        }
        fn upload(&self) -> Option<(String, PathBuf)> {
            None
        }
        fn now(&self, _: u64, said: &[u8]) {
            let _ = self.0.send(Arc::new(said.to_vec()));
        }
        fn nows(&self) -> Option<broadcast::Receiver<Arc<Vec<u8>>>> {
            Some(self.0.subscribe())
        }
        fn now_over(&self, _: u64) {
            self.1.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        }
    }

    #[tokio::test]
    async fn garden_the_way_for_now_is_for_the_paired_page_alone() {
        let port = 47_719;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let handler = Arc::new(Now(broadcast::channel(16).0, 0.into()));
        let limits = (REQUEST_TIMEOUT, 8);
        let _listener = start_with_limits(
            port,
            session.clone(),
            handler.clone(),
            quiet(),
            limits.0,
            limits.1,
        )
        .await
        .unwrap();
        let knock = |origin: &'static str, secret: String| async move {
            let mut request = format!("ws://127.0.0.1:{port}/v1/live")
                .into_client_request()
                .unwrap();
            let headers = request.headers_mut();
            headers.insert("origin", origin.parse().unwrap());
            let stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
            let (mut socket, _) = tokio_tungstenite::client_async(request, stream)
                .await
                .ok()?;
            let first = serde_json::json!({ "secret": secret }).to_string();
            socket.send(Message::Text(first.into())).await.ok()?;
            let said = Message::binary(vec![1, 2, 3]);
            socket.send(said).await.ok()?;
            Some(socket)
        };
        // Another site does not come in, and this one not without its secret.
        assert!(knock("https://evil.example", secret.clone())
            .await
            .is_none());
        let mut stranger = knock(SITE_ORIGIN, "a guess".into()).await.unwrap();
        let heard = stranger.next().await;
        assert!(!matches!(heard, Some(Ok(Message::Binary(_)))), "{heard:?}");
        // The page that is paired says something, and hears what comes.
        let mut page = knock(SITE_ORIGIN, secret.clone()).await.unwrap();
        let Some(Ok(Message::Binary(back))) = page.next().await else {
            panic!("nothing came back")
        };
        assert_eq!(back.as_ref(), [1, 2, 3]);
        // Another page that is let in takes nothing from this one.
        session.lock().await.pair().unwrap();
        page.send(Message::binary(vec![4])).await.unwrap();
        let Some(Ok(Message::Binary(back))) = page.next().await else {
            panic!("nothing came back")
        };
        assert_eq!(back.as_ref(), [4]);
        // When the switch goes off it is out, and is not in the game.
        session.lock().await.forget();
        let closed = tokio::time::timeout(Duration::from_secs(1), page.next())
            .await
            .unwrap();
        assert!(
            !matches!(closed, Some(Ok(Message::Binary(_)))),
            "{closed:?}"
        );
        let gone = || handler.1.load(std::sync::atomic::Ordering::SeqCst);
        let until = |n: usize| async move {
            for _ in 0..100 {
                if gone() == n {
                    return;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
            panic!("{} pages have gone, and not {n}", gone());
        };
        until(1).await;
        // A page that takes nothing any more holds nothing up: the switch ends
        // it all the same.
        let secret = session.lock().await.pair().unwrap();
        let deaf = knock(SITE_ORIGIN, secret).await.unwrap();
        for _ in 0..40 {
            let _ = handler.0.send(Arc::new(vec![0; 1 << 20]));
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        assert_eq!(gone(), 1);
        session.lock().await.forget();
        until(2).await;
        drop(deaf);
    }

    #[tokio::test]
    async fn garden_node_refuses_unpaired_origin() {
        let port = 47_713;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        assert_eq!(secret.len(), 43);
        let _listener = start(port, session.clone(), echo(), quiet()).await.unwrap();
        let host = format!("127.0.0.1:{port}");
        // The site, the loopback Host and the secret: answered.
        let ok = raw(port, call(port, SITE_ORIGIN, &host, Some(&secret))).await;
        assert!(ok.starts_with("HTTP/1.1 200"), "{ok}");
        assert!(ok.contains("Access-Control-Allow-Origin: https://budlum.com"));
        // Another origin, with the right secret: refused, and no CORS grant.
        let foreign = raw(
            port,
            call(port, "https://evil.example", &host, Some(&secret)),
        )
        .await;
        assert!(foreign.starts_with("HTTP/1.1 403"), "{foreign}");
        assert!(!foreign.contains("Access-Control-Allow-Origin"));
        // No origin at all (a script outside a browser): refused.
        let none = raw(port, call(port, "", &host, Some(&secret))).await;
        assert!(none.starts_with("HTTP/1.1 403"), "{none}");
        // A Host that is not the loopback address (DNS rebinding): refused.
        let rebound = raw(
            port,
            call(
                port,
                SITE_ORIGIN,
                &format!("garden.example:{port}"),
                Some(&secret),
            ),
        )
        .await;
        assert!(rebound.starts_with("HTTP/1.1 403"), "{rebound}");
        // The site without the secret: refused.
        let unpaired = raw(port, call(port, SITE_ORIGIN, &host, None)).await;
        assert!(unpaired.starts_with("HTTP/1.1 401"), "{unpaired}");
        // Wrong secrets are rate limited, and the live secret still passes:
        // a guesser cannot shut the page out.
        for _ in 0..MAX_BAD_SECRETS {
            let _ = raw(port, call(port, SITE_ORIGIN, &host, Some("wrong"))).await;
        }
        let limited = raw(port, call(port, SITE_ORIGIN, &host, Some("wrong"))).await;
        assert!(limited.starts_with("HTTP/1.1 429"), "{limited}");
        let still = raw(port, call(port, SITE_ORIGIN, &host, Some(&secret))).await;
        assert!(still.starts_with("HTTP/1.1 200"), "{still}");
        // A foreign origin announcing a huge body is refused before any of it
        // is read.
        let huge = raw(port, format!("POST /v1/call HTTP/1.1\r\nHost: {host}\r\nOrigin: https://evil.example\r\nContent-Length: {}\r\n\r\n", MAX_BODY)).await;
        assert!(huge.starts_with("HTTP/1.1 403"), "{huge}");
        // So is a call without the secret, however long its body claims to be.
        let blind = raw(port, format!("POST /v1/call HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nContent-Length: {}\r\n\r\n", MAX_BODY)).await;
        assert!(blind.starts_with("HTTP/1.1 429"), "{blind}");
        // A WebSocket from another origin is refused at the handshake.
        let ws = raw(port, format!("GET /v1/events HTTP/1.1\r\nHost: {host}\r\nOrigin: https://evil.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n")).await;
        assert!(ws.starts_with("HTTP/1.1 403"), "{ws}");
        // The listener is bound to the loopback address alone.
        assert!(
            origin_allowed(SITE_ORIGIN)
                && !origin_allowed("http://budlum.com")
                && !origin_allowed("https://budlum.com.evil.example")
        );
    }

    #[test]
    fn garden_several_pages_are_in_at_once_and_the_quiet_ones_leave_first() {
        let mut session = Session::default();
        let now = Instant::now();
        let first = session.pair().unwrap();
        let second = session.pair().unwrap();
        assert_ne!(first, second);
        assert_eq!(session.check(Some(&second), now), Verdict::Ok(2));
        assert_eq!(session.check(Some(&first), now), Verdict::Ok(1));
        // The first was heard last, so with one too many the second is out.
        for _ in 2..=MAX_PAGES {
            session.pair().unwrap();
        }
        assert_eq!(session.check(Some(&second), now), Verdict::Refused);
        assert_eq!(session.check(Some(&first), now), Verdict::Ok(1));
        assert!(session.knows(1) && !session.knows(2));
        session.forget();
        assert_eq!(session.check(Some(&first), now), Verdict::Refused);
    }

    #[tokio::test]
    async fn garden_a_page_that_stayed_where_it_was_comes_for_its_secret_once() {
        let port = 47_725;
        let session = Arc::new(Mutex::new(Session::default()));
        let _listener = start(port, session.clone(), echo(), quiet()).await.unwrap();
        let host = format!("127.0.0.1:{port}");
        let come = |origin: &str, key: &str| {
            format!("GET /v1/come HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\nAuthorization: Page {key}\r\n\r\n")
        };
        let key = random_text().unwrap();
        let digest = URL_SAFE_NO_PAD.encode(Sha256::digest(key.as_bytes()));
        // Before the app lets it in there is nothing for it.
        let early = raw(port, come(SITE_ORIGIN, &key)).await;
        assert!(early.starts_with("HTTP/1.1 204"), "{early}");
        assert!(!session.lock().await.let_in("no digest", Instant::now()));
        assert!(session.lock().await.let_in(&digest, Instant::now()));
        // Another site does not get it, and whoever saw the link has the
        // digest and not the key.
        let foreign = raw(port, come("https://evil.example", &key)).await;
        assert!(foreign.starts_with("HTTP/1.1 403"), "{foreign}");
        let seen = raw(port, come(SITE_ORIGIN, &digest)).await;
        assert!(seen.starts_with("HTTP/1.1 204"), "{seen}");
        let came = raw(port, come(SITE_ORIGIN, &key)).await;
        assert!(came.starts_with("HTTP/1.1 200"), "{came}");
        let secret = came.split("\"secret\":\"").nth(1).unwrap_or_default();
        let secret: String = secret.chars().take(43).collect();
        let ok = raw(port, call(port, SITE_ORIGIN, &host, Some(&secret))).await;
        assert!(ok.starts_with("HTTP/1.1 200"), "{ok}");
        // A key is good for one secret, and does not wait for ever.
        let again = raw(port, come(SITE_ORIGIN, &key)).await;
        assert!(again.starts_with("HTTP/1.1 204"), "{again}");
        let mut late = Session::default();
        let now = Instant::now();
        assert!(late.let_in(&digest, now) && late.come(&key, now + COMES).is_none());
    }

    #[tokio::test]
    async fn garden_bytes_pass_the_same_door() {
        let port = 47_718;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        let handler = echo();
        let _listener = start(port, session.clone(), handler.clone(), quiet())
            .await
            .unwrap();
        let host = format!("127.0.0.1:{port}");
        let get = |path: &str, auth: &str| {
            format!("GET {path} HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nAuthorization: Bearer {auth}\r\n\r\n")
        };
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        stream
            .write_all(get("/v1/object/seed", &secret).as_bytes())
            .await
            .unwrap();
        let mut found = Vec::new();
        stream.read_to_end(&mut found).await.unwrap();
        let head = String::from_utf8_lossy(&found).to_string();
        assert!(head.starts_with("HTTP/1.1 200"), "{head}");
        assert!(head.contains("Content-Type: image/png") && head.contains("nosniff"));
        assert!(found.ends_with(b"seed"));
        let shut = raw(port, get("/v1/object/seed", "wrong")).await;
        assert!(shut.starts_with("HTTP/1.1 401"), "{shut}");
        let gone = raw(port, get("/v1/object/other", &secret)).await;
        assert!(
            gone.starts_with("HTTP/1.1 404") && gone.contains("gone"),
            "{gone}"
        );

        // An upload goes to the file the app named, whole.
        let body = "x".repeat(200_000);
        let sent = raw(port, format!("POST /v1/upload HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nAuthorization: Bearer {secret}\r\nContent-Length: {}\r\n\r\n{body}", body.len())).await;
        assert!(sent.contains("\"upload\":\"ab12\""), "{sent}");
        assert_eq!(
            std::fs::read(handler.0.join("ab12")).unwrap(),
            body.as_bytes()
        );
        // A film's element shows no secret. It has a pass for the one path, and
        // reads a part of it at a time.
        let ask = |path: &str, auth: &str| {
            format!("POST /v1/pass HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nAuthorization: Bearer {auth}\r\nContent-Length: {}\r\n\r\n{{\"path\":\"{path}\"}}", path.len() + 11)
        };
        assert!(raw(port, ask("/v1/object/film", "wrong"))
            .await
            .contains(" 401 "));
        assert!(raw(port, ask("/v1/call", &secret)).await.contains(" 400 "));
        let given = raw(port, ask("/v1/object/film", &secret)).await;
        let given = given.split("\"pass\":\"").nth(1).unwrap_or_default();
        let pass: String = given.chars().take(43).collect();
        let part = |path: &str, pass: &str, range: &str| {
            format!("GET {path}?pass={pass} HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nRange: {range}\r\n\r\n")
        };
        let last = raw(port, part("/v1/object/film", &pass, "bytes=8-10")).await;
        assert!(
            last.starts_with("HTTP/1.1 206") && last.contains("Content-Range: bytes 8-10/12"),
            "{last}"
        );
        assert!(last.ends_with("\r\n\r\nsee"), "{last}");
        let past = raw(port, part("/v1/object/film", &pass, "bytes=99-")).await;
        assert!(past.starts_with("HTTP/1.1 416"), "{past}");
        // As much as it likes, a film gets it in parts.
        assert_eq!(Range(8, None).of(12), Some((8, 4)));
        assert_eq!(Range(8, None).of(PART * 9), Some((8, PART)));
        assert_eq!(
            Range(8, Some(PART * 4)).of(PART * 9),
            Some((8, PART * 4 - 7))
        );
        for (path, pass) in [("/v1/object/other", &*pass), ("/v1/object/film", "wrong")] {
            let shut = raw(port, part(path, pass, "bytes=0-")).await;
            assert!(shut.starts_with("HTTP/1.1 401"), "{shut}");
        }
        session.lock().await.forget();
        let over = raw(port, part("/v1/object/film", &pass, "bytes=0-")).await;
        assert!(over.starts_with("HTTP/1.1 401"), "{over}");
        let secret = session.lock().await.pair().unwrap();
        assert!(raw(port, get("/v1/object/film", &secret))
            .await
            .contains(" 200 "));

        // One without the secret is refused before a byte of it is read.
        let blind = raw(port, format!("POST /v1/upload HTTP/1.1\r\nHost: {host}\r\nOrigin: {SITE_ORIGIN}\r\nContent-Length: 9000000000000\r\n\r\n")).await;
        assert!(blind.starts_with("HTTP/1.1 401"), "{blind}");
    }

    #[test]
    fn garden_content_types_are_told_from_the_bytes() {
        assert_eq!(sniff(b"\xFF\xD8\xFF\xE0"), "image/jpeg");
        assert_eq!(sniff(b"RIFF\x00\x00\x00\x00WEBPVP8 "), "image/webp");
        assert_eq!(sniff(b"\x00\x00\x00\x20ftypisom"), "video/mp4");
        assert_eq!(sniff(b"<html><script>"), "application/octet-stream");
        assert_eq!(sniff(b"<svg onload=x>"), "application/octet-stream");
        assert_eq!(sniff(b""), "application/octet-stream");
    }
}
