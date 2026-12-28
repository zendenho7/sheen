//! Opening a WebSocket with limits on how long it may take and how much may come.
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;
use tungstenite::client::IntoClientRequest;
use tungstenite::http::{HeaderName, HeaderValue};
use tungstenite::protocol::WebSocketConfig;
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Error, WebSocket};

pub type Line = WebSocket<MaybeTlsStream<TcpStream>>;

const CONNECT: Duration = Duration::from_secs(8);
const WRITE: Duration = Duration::from_secs(10);
/// The largest message: Perch's full picture may have 16 MB.
const MOST: usize = 16 << 20;

/// Opens `address` with these headers. A read fails once nothing came for as long as `silent`.
pub fn open(address: &str, headers: &[(&'static str, &str)], silent: Duration) -> Result<Line, Error> {
    let mut request = address.into_client_request()?;
    for (name, value) in headers {
        request.headers_mut().insert(HeaderName::from_static(name), HeaderValue::from_str(value)?);
    }
    let uri = request.uri();
    let host = uri.host().unwrap_or_default().trim_matches(['[', ']']);
    let port = uri.port_u16().unwrap_or(if uri.scheme_str() == Some("wss") { 443 } else { 80 });
    let mut failure = std::io::Error::from(std::io::ErrorKind::NotFound);
    let mut stream = None;
    for at in (host, port).to_socket_addrs()? {
        match TcpStream::connect_timeout(&at, CONNECT) {
            Ok(open) => {
                stream = Some(open);
                break;
            }
            Err(e) => failure = e,
        }
    }
    let stream = stream.ok_or(failure)?;
    stream.set_read_timeout(Some(silent))?;
    stream.set_write_timeout(Some(WRITE))?;
    stream.set_nodelay(true)?;
    let config = WebSocketConfig::default().max_message_size(Some(MOST)).max_frame_size(Some(MOST));
    let opened = tungstenite::client_tls_with_config(request, stream, Some(config), None);
    opened.map(|(line, _)| line).map_err(|e| match e {
        tungstenite::HandshakeError::Failure(e) => e,
        tungstenite::HandshakeError::Interrupted(_) => std::io::Error::from(std::io::ErrorKind::TimedOut).into(),
    })
}
