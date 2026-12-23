//! A JSON-RPC client for the node this process runs, on the loopback
//! address only, with the per-start API key the node was given.

use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

const MAX_ANSWER: usize = 32 * 1024 * 1024;
const RPC_TIMEOUT: Duration = Duration::from_secs(15);
/// A blocking call may wait for another phone to take or give a share.
const SYNC_TIMEOUT: Duration = Duration::from_secs(60);

/// One node's RPC: its loopback port and its key.
#[derive(Clone)]
pub struct Rpc {
    port: u16,
    key: zeroize::Zeroizing<String>,
}

impl Rpc {
    /// A client for the node on 127.0.0.1:`port`.
    #[must_use]
    pub fn new(port: u16, key: String) -> Self {
        Self {
            port,
            key: zeroize::Zeroizing::new(key),
        }
    }

    /// Call `method` with `params`; the node's `result`, or its error.
    pub async fn call(
        &self,
        method: &str,
        params: serde_json::Value,
    ) -> Result<serde_json::Value, String> {
        self.call_with_timeout(method, params, RPC_TIMEOUT).await
    }

    async fn call_with_timeout(
        &self,
        method: &str,
        params: serde_json::Value,
        timeout: Duration,
    ) -> Result<serde_json::Value, String> {
        tokio::time::timeout(timeout, self.call_inner(method, params))
            .await
            .map_err(|_| format!("node call timed out: {method}"))?
    }

    async fn call_inner(
        &self,
        method: &str,
        params: serde_json::Value,
    ) -> Result<serde_json::Value, String> {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port))
            .await
            .map_err(|e| format!("node: {e}"))?;
        stream
            .write_all(&self.request(method, &params))
            .await
            .map_err(|e| e.to_string())?;
        let mut answer = Vec::new();
        let mut chunk = [0u8; 16 * 1024];
        loop {
            let n = stream.read(&mut chunk).await.map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            answer.extend_from_slice(&chunk[..n]);
            if answer.len() > MAX_ANSWER {
                return Err("node answer too long".into());
            }
        }
        result(&answer)
    }

    /// The same call from a thread that may block: the garden's own workers
    /// code, seal and deliver with the protocol's blocking client.
    ///
    /// # Errors
    ///
    /// The node's error, or why it did not answer.
    pub fn call_sync(
        &self,
        method: &str,
        params: serde_json::Value,
    ) -> Result<serde_json::Value, String> {
        use std::io::{Read, Write};
        let address = std::net::SocketAddr::from(([127, 0, 0, 1], self.port));
        let mut stream = std::net::TcpStream::connect_timeout(&address, RPC_TIMEOUT)
            .map_err(|e| format!("node: {e}"))?;
        stream
            .set_read_timeout(Some(SYNC_TIMEOUT))
            .and_then(|()| stream.set_write_timeout(Some(RPC_TIMEOUT)))
            .map_err(|e| e.to_string())?;
        stream
            .write_all(&self.request(method, &params))
            .map_err(|e| e.to_string())?;
        let mut answer = Vec::new();
        stream
            .take(MAX_ANSWER as u64 + 1)
            .read_to_end(&mut answer)
            .map_err(|e| format!("{method}: {e}"))?;
        if answer.len() > MAX_ANSWER {
            return Err("node answer too long".into());
        }
        result(&answer)
    }

    fn request(&self, method: &str, params: &serde_json::Value) -> Vec<u8> {
        let body =
            serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params })
                .to_string();
        format!(
            "POST / HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: application/json\r\nx-api-key: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            self.port, self.key.as_str(), body.len()
        )
        .into_bytes()
    }
}

/// The `result` of one raw HTTP answer, or the node's error.
fn result(answer: &[u8]) -> Result<serde_json::Value, String> {
    let at = answer
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or("node answer has no head")?
        + 4;
    let head = String::from_utf8_lossy(&answer[..at]).to_ascii_lowercase();
    let body = if head.contains("transfer-encoding: chunked") {
        dechunk(&answer[at..])?
    } else {
        answer[at..].to_vec()
    };
    let value: serde_json::Value =
        serde_json::from_slice(&body).map_err(|e| format!("node answer: {e}"))?;
    if let Some(error) = value.get("error") {
        return Err(error
            .get("message")
            .and_then(|m| m.as_str())
            .unwrap_or("node error")
            .to_string());
    }
    Ok(value
        .get("result")
        .cloned()
        .unwrap_or(serde_json::Value::Null))
}

fn dechunk(mut raw: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    loop {
        let line = raw
            .windows(2)
            .position(|w| w == b"\r\n")
            .ok_or("bad chunk")?;
        let size = usize::from_str_radix(
            std::str::from_utf8(&raw[..line])
                .map_err(|e| e.to_string())?
                .trim(),
            16,
        )
        .map_err(|e| e.to_string())?;
        raw = &raw[line + 2..];
        if size == 0 {
            return Ok(out);
        }
        if raw.len() < size + 2 {
            return Err("short chunk".into());
        }
        out.extend_from_slice(&raw[..size]);
        raw = &raw[size + 2..];
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;

    #[tokio::test]
    async fn garden_rpc_times_out_when_the_node_stops_answering() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = tokio::spawn(async move {
            let (_stream, _) = listener.accept().await.unwrap();
            std::future::pending::<()>().await;
        });
        let result = Rpc::new(port, "test-key".into())
            .call_with_timeout("status", serde_json::json!([]), Duration::from_millis(50))
            .await;
        server.abort();
        assert_eq!(result.unwrap_err(), "node call timed out: status");
    }
}
