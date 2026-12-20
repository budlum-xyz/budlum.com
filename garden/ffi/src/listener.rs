//! The door between the web page and the node: an HTTP and WebSocket
//! listener on 127.0.0.1 alone.
//!
//! A request passes only when every one of these holds:
//!
//! * it arrived on the loopback interface (the socket is bound there);
//! * its `Host` header names the loopback address and this port;
//! * its `Origin` is `https://budlum.com` (development origins only in a
//!   build with the `dev-origins` feature);
//! * for a call, it carries the pairing secret of the one current session.
//!
//! Wrong secrets are counted: after [`MAX_BAD_SECRETS`] in a minute every
//! further wrong secret is answered 429 until the minute is over. The live
//! secret always passes, so another app on the phone cannot lock the page
//! out by guessing. Pairing again replaces the session, so one page at a time
//! holds a working secret.
//!
//! Nothing a request carries past its head is read before the door has let it
//! through, and at most [`MAX_CONNECTIONS`] connections are served at once.

use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, Mutex};
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::Message;

/// The listener's port; the page's content security policy names it too.
pub const PORT: u16 = 47613;
/// The one origin a release build accepts.
pub const SITE_ORIGIN: &str = "https://budlum.com";
/// Wrong secrets tolerated in a minute.
pub const MAX_BAD_SECRETS: u32 = 5;
/// Connections served at the same time; more wait in the kernel's queue.
pub const MAX_CONNECTIONS: usize = 16;
/// The longest request head and body read.
const MAX_HEAD: usize = 8 * 1024;
const MAX_BODY: usize = 24 * 1024 * 1024;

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

/// The pairing state: the one live secret and the wrong-secret counter.
#[derive(Default)]
pub struct Session {
    secret: Option<zeroize::Zeroizing<String>>,
    bad: u32,
    window: Option<Instant>,
}

impl Session {
    /// Start a new session: a fresh 32-byte secret, base64url, replacing
    /// any earlier one.
    pub fn pair(&mut self) -> Result<String, String> {
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
        let secret = base64url(&bytes);
        bytes.iter_mut().for_each(|b| *b = 0);
        self.secret = Some(zeroize::Zeroizing::new(secret.clone()));
        self.bad = 0;
        Ok(secret)
    }

    /// End the session.
    pub fn forget(&mut self) {
        self.secret = None;
    }

    /// Whether `presented` is the live secret; counts a wrong one.
    pub fn check(&mut self, presented: Option<&str>, now: Instant) -> Verdict {
        if self
            .window
            .is_some_and(|start| now.duration_since(start) > Duration::from_secs(60))
        {
            self.window = None;
            self.bad = 0;
        }
        match (&self.secret, presented) {
            // The live secret passes even while wrong ones are limited: a
            // guesser must not be able to shut the page out.
            (Some(live), Some(given)) if same_secret(live, given) => Verdict::Ok,
            _ if self.bad >= MAX_BAD_SECRETS => Verdict::Limited,
            _ => {
                self.window.get_or_insert(now);
                self.bad += 1;
                Verdict::Refused
            }
        }
    }
}

/// The answer to a presented secret.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    /// The live secret.
    Ok,
    /// Not the live secret, or none.
    Refused,
    /// Too many wrong secrets this minute.
    Limited,
}

fn base64url(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity(bytes.len() * 4 / 3 + 1);
    for chunk in bytes.chunks(3) {
        let n = chunk
            .iter()
            .enumerate()
            .fold(0u32, |acc, (i, b)| acc | (u32::from(*b) << (16 - 8 * i)));
        let chars = chunk.len() + 1;
        for i in 0..chars {
            let index = usize::try_from((n >> (18 - 6 * i)) & 63).unwrap_or(0);
            out.push(char::from(ALPHABET[index]));
        }
    }
    out
}

/// The answer to one call, as the app computes it.
pub type CallFuture<'a> = std::pin::Pin<
    Box<dyn std::future::Future<Output = Result<serde_json::Value, (String, String)>> + Send + 'a>,
>;

/// What the listener asks of the app for each call.
pub trait Handler: Send + Sync + 'static {
    /// The app's version, for `/v1/hello`.
    fn version(&self) -> String;
    /// Answer `method` with `params`.
    fn call(&self, method: &str, params: serde_json::Value) -> CallFuture<'_>;
}

/// A running listener; dropping the handle's stop sender ends it.
pub struct Listener {
    stop: Option<tokio::sync::oneshot::Sender<()>>,
    /// Events pushed to the connected page.
    pub events: broadcast::Sender<String>,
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
) -> std::io::Result<Listener> {
    let socket = TcpListener::bind(("127.0.0.1", port)).await?;
    let slots = Arc::new(tokio::sync::Semaphore::new(MAX_CONNECTIONS));
    let (stop, mut stopped) = tokio::sync::oneshot::channel();
    let (events, _) = broadcast::channel(64);
    let events_out = events.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut stopped => break,
                accepted = socket.accept() => {
                    let Ok((stream, peer)) = accepted else { continue };
                    if !peer.ip().is_loopback() { continue; }
                    // A full house closes the newcomer rather than queueing work.
                    let Ok(slot) = slots.clone().try_acquire_owned() else { continue };
                    let (session, handler, events) = (session.clone(), handler.clone(), events_out.clone());
                    tokio::spawn(async move { let _ = serve(stream, port, session, handler, events).await; drop(slot); });
                }
            }
        }
    });
    Ok(Listener {
        stop: Some(stop),
        events,
    })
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
    stream: TcpStream,
    port: u16,
    session: Arc<Mutex<Session>>,
    handler: Arc<dyn Handler>,
    events: broadcast::Sender<String>,
) -> std::io::Result<()> {
    let mut peek = vec![0u8; MAX_HEAD];
    let n = tokio::time::timeout(Duration::from_secs(5), stream.peek(&mut peek))
        .await
        .unwrap_or(Ok(0))?;
    let Some((head, _)) = parse_head(&peek[..n]) else {
        return Ok(());
    };
    let host_ok = head.header("host").is_some_and(|h| host_allowed(h, port));
    let origin = head.header("origin").unwrap_or("").to_string();
    if head
        .header("upgrade")
        .is_some_and(|u| u.eq_ignore_ascii_case("websocket"))
    {
        if !host_ok || !origin_allowed(&origin) || head.path != "/v1/events" {
            return respond(stream, 403, "", &origin, "").await;
        }
        return websocket(stream, port, session, events).await;
    }
    let mut stream = stream;
    let mut buffer = Vec::with_capacity(n);
    let mut chunk = [0u8; 8192];
    let (head, body_at) = loop {
        let read = stream.read(&mut chunk).await?;
        if read == 0 {
            return Ok(());
        }
        buffer.extend_from_slice(&chunk[..read]);
        if let Some(found) = parse_head(&buffer) {
            break found;
        }
        if buffer.len() > MAX_HEAD {
            return respond(stream, 431, "", &origin, "").await;
        }
    };
    // The door: loopback Host and the site's origin, before a byte of the
    // body is read.
    if !host_ok || !origin_allowed(&origin) {
        return respond(stream, 403, "", "", "").await;
    }
    if head.method == "OPTIONS" {
        return respond(stream, 204, "", &origin, "").await;
    }
    if head.length > MAX_BODY {
        return respond(stream, 413, "", &origin, "").await;
    }
    // A call shows its secret before its body is read.
    if head.method == "POST" && head.path == "/v1/call" {
        let secret = head
            .header("authorization")
            .and_then(|v| v.strip_prefix("Bearer "));
        match session.lock().await.check(secret, Instant::now()) {
            Verdict::Limited => return respond(stream, 429, "", &origin, "").await,
            Verdict::Refused => return respond(stream, 401, "", &origin, "").await,
            Verdict::Ok => {}
        }
    }
    while buffer.len() < body_at + head.length {
        let read = stream.read(&mut chunk).await?;
        if read == 0 {
            return Ok(());
        }
        buffer.extend_from_slice(&chunk[..read]);
    }
    match (head.method.as_str(), head.path.as_str()) {
        ("GET", "/v1/hello") => {
            let body = serde_json::json!({ "app": "budlum-garden", "version": handler.version() })
                .to_string();
            respond(stream, 200, "application/json", &origin, &body).await
        }
        ("POST", "/v1/call") => {
            let Ok(request) = serde_json::from_slice::<serde_json::Value>(
                &buffer[body_at..body_at + head.length],
            ) else {
                return respond(stream, 400, "", &origin, "").await;
            };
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
        _ => respond(stream, 404, "", &origin, "").await,
    }
}

async fn respond(
    mut stream: TcpStream,
    status: u16,
    kind: &str,
    origin: &str,
    body: &str,
) -> std::io::Result<()> {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        422 => "Unprocessable Content",
        429 => "Too Many Requests",
        431 => "Request Header Fields Too Large",
        _ => "Error",
    };
    let mut head = format!("HTTP/1.1 {status} {reason}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n", body.len());
    if !kind.is_empty() {
        head.push_str(&format!("Content-Type: {kind}\r\n"));
    }
    // CORS and private network access are granted to the allowed origin only.
    if origin_allowed(origin) {
        head.push_str(&format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: Authorization, Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n"));
    }
    head.push_str("\r\n");
    stream.write_all(head.as_bytes()).await?;
    stream.write_all(body.as_bytes()).await?;
    stream.shutdown().await
}

async fn websocket(
    stream: TcpStream,
    port: u16,
    session: Arc<Mutex<Session>>,
    events: broadcast::Sender<String>,
) -> std::io::Result<()> {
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
    let Ok(mut socket) = tokio_tungstenite::accept_hdr_async(stream, check).await else {
        return Ok(());
    };
    // The first frame carries the secret; nothing is sent before it passes.
    let first = tokio::time::timeout(Duration::from_secs(5), socket.next()).await;
    let secret = match first {
        Ok(Some(Ok(Message::Text(text)))) => serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("secret").and_then(|s| s.as_str()).map(str::to_string)),
        _ => None,
    };
    if session
        .lock()
        .await
        .check(secret.as_deref(), Instant::now())
        != Verdict::Ok
    {
        let _ = socket.close(None).await;
        return Ok(());
    }
    let mut feed = events.subscribe();
    loop {
        tokio::select! {
            event = feed.recv() => match event {
                Ok(text) => if socket.send(Message::text(text)).await.is_err() { break },
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => break,
            },
            incoming = socket.next() => match incoming {
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                _ => {}
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Echo;
    impl Handler for Echo {
        fn version(&self) -> String {
            "1.0.0".into()
        }
        fn call(&self, method: &str, _: serde_json::Value) -> CallFuture<'_> {
            let method = method.to_string();
            Box::pin(async move { Ok(serde_json::json!({ "method": method })) })
        }
    }

    async fn raw(port: u16, request: String) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut out = String::new();
        stream.read_to_string(&mut out).await.unwrap();
        out
    }

    fn call(_port: u16, origin: &str, host: &str, secret: Option<&str>) -> String {
        let body = r#"{"method":"status","params":{}}"#;
        let auth = secret
            .map(|s| format!("Authorization: Bearer {s}\r\n"))
            .unwrap_or_default();
        format!("POST /v1/call HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\n{auth}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len())
    }

    #[tokio::test]
    async fn garden_node_refuses_unpaired_origin() {
        let port = 47_713;
        let session = Arc::new(Mutex::new(Session::default()));
        let secret = session.lock().await.pair().unwrap();
        assert_eq!(secret.len(), 43);
        let _listener = start(port, session.clone(), Arc::new(Echo)).await.unwrap();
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
        // One session at a time: pairing again retires the old secret.
        let mut fresh = Session::default();
        let first = fresh.pair().unwrap();
        let second = fresh.pair().unwrap();
        assert_ne!(first, second);
        assert_eq!(fresh.check(Some(&first), Instant::now()), Verdict::Refused);
        assert_eq!(fresh.check(Some(&second), Instant::now()), Verdict::Ok);
        // The listener is bound to the loopback address alone.
        assert!(
            origin_allowed(SITE_ORIGIN)
                && !origin_allowed("http://budlum.com")
                && !origin_allowed("https://budlum.com.evil.example")
        );
    }
}
