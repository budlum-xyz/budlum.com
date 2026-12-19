//! A JSON-RPC client for the node this process runs, on the loopback
//! address only, with the per-start API key the node was given.

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

const MAX_ANSWER: usize = 32 * 1024 * 1024;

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
        let body =
            serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params })
                .to_string();
        let mut stream = TcpStream::connect(("127.0.0.1", self.port))
            .await
            .map_err(|e| format!("node: {e}"))?;
        let head = format!(
            "POST / HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: application/json\r\nx-api-key: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            self.port, self.key.as_str(), body.len()
        );
        stream
            .write_all(head.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        stream
            .write_all(body.as_bytes())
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
