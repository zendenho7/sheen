//! Being let in at Starling: the key of this dock, pairing it once, and a ticket for each connection.
//!
//! The key is made here and never leaves this computer; it lies in a file that only its owner can read. Starling
//! gives every device full rights, so what the dock may do is limited by what `mod.rs` sends, nothing else.
use ed25519_dalek::{Signer, SigningKey, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::Duration;

/// Starling ties each device to the site it was paired from. A dock has none, and no web page can have this one.
pub const ORIGIN: &str = "sheen://dock";
const HERE: &str = "http://127.0.0.1:8787";
const WITHIN: Duration = Duration::from_secs(10);

/// Why it is not in.
#[derive(Debug, PartialEq)]
pub enum No {
    /// It was removed there, or never paired: only pairing again helps.
    Unpaired,
    /// It may work later. The text is for a person.
    Later(String),
}

/// What is kept after pairing.
#[derive(Clone, Serialize, Deserialize)]
pub struct Pass {
    /// Such as `https://workstation.example.ts.net:8443`, without a slash at the end.
    pub address: String,
    pub machine: String,
    node: String,
    zone: String,
    node_key: String,
    device: String,
    key: String,
}

/// Where the pass lies.
pub struct Safe(pub PathBuf);

impl Safe {
    pub fn load(&self) -> Option<Pass> {
        serde_json::from_slice(&std::fs::read(&self.0).ok()?).ok()
    }
    fn save(&self, pass: &Pass) -> std::io::Result<()> {
        use std::io::Write;
        std::fs::create_dir_all(self.0.parent().unwrap_or(&self.0))?;
        let new = self.0.with_extension("new");
        let _ = std::fs::remove_file(&new);
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let mut file = options.open(&new)?;
        file.write_all(&serde_json::to_vec(pass)?)?;
        file.sync_all()?;
        std::fs::rename(new, &self.0)
    }
    pub fn forget(&self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn unhex<const N: usize>(text: &str) -> Option<[u8; N]> {
    let ok = text.len() == N * 2 && text.is_ascii();
    let byte = |i: usize| u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok();
    let bytes: Option<Vec<u8>> = ok.then(|| (0..N).map(byte).collect())?;
    bytes?.try_into().ok()
}
fn fresh() -> Result<[u8; 32], No> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| No::Later("This computer gave no random numbers for a key.".into()))?;
    Ok(bytes)
}

/// The address and the code in what a person pasted: a link of `starlingd pair`, or the code alone for this computer.
pub fn read_link(text: &str) -> Option<(String, String)> {
    let text = text.trim();
    let (address, code) = match text.split_once("/#/pair?") {
        Some((address, rest)) => (address, rest.split('&').find_map(|part| part.strip_prefix("code="))?),
        None => (HERE, text),
    };
    let host = address.strip_prefix("https://").or_else(|| address.strip_prefix("http://").filter(|h| is_here(h)))?;
    let fine = |s: &str, more: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || more.contains(c));
    (fine(host, ".-:[]") && fine(code, "-")).then(|| (address.into(), code.into()))
}
/// Without encryption only on this computer itself, where nobody can listen in.
fn is_here(host: &str) -> bool {
    let name = host.rsplit_once(':').map_or(host, |(name, _)| name);
    ["127.0.0.1", "localhost", "[::1]"].contains(&name)
}

fn post(address: &str, path: &str, body: &Value) -> Result<Value, No> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(WITHIN)).max_redirects(0).http_status_as_error(false).build().into();
    let away = |_| No::Later(format!("Starling doesn't answer at {address}."));
    let mut answer = agent.post(format!("{address}{path}")).header("origin", ORIGIN).send_json(body).map_err(away)?;
    let said: Value = answer.body_mut().read_json().unwrap_or_default();
    if answer.status() == 200 {
        return Ok(said);
    }
    Err(match said["code"].as_str().unwrap_or_default() {
        "auth.device_unknown" | "auth.removed" | "auth.origin_denied" => No::Unpaired,
        "auth.code_invalid" => No::Later("That code is used up or over. Make a new one with “starlingd pair”.".into()),
        "" => No::Later(format!("Starling refused it, with status {}.", answer.status().as_u16())),
        code => No::Later(format!("Starling refused it: {code}.")),
    })
}

/// Pairs this dock at a Starling with a one-time code, and keeps what it needs from then on.
pub fn pair(safe: &Safe, address: &str, code: &str) -> Result<Pass, No> {
    let key = SigningKey::from_bytes(&fresh()?);
    let asks = json!({"code": code, "public_key": hex(key.verifying_key().as_bytes()), "label": "Sheen dock", "kind": "computer"});
    let said = post(address, "/pair/redeem", &asks)?;
    let text = |name: &str| said[name].as_str().map(String::from).ok_or_else(|| No::Later("Starling answered something Sheen can't read.".into()));
    let pass =
        Pass { address: address.into(), machine: text("name")?, node: text("node_id")?, zone: text("zone")?, node_key: text("public_key")?, device: text("device_id")?, key: hex(key.as_bytes()) };
    safe.save(&pass).map_err(|e| No::Later(format!("The key could not be kept: {e}.")))?;
    Ok(pass)
}

impl Pass {
    /// Whether that Starling runs on this computer.
    pub fn is_here(&self) -> bool {
        self.address.split_once("://").is_some_and(|(_, host)| is_here(host))
    }
    /// Where the app shows a session, or its first page for no session. Nothing for what can't be a session's id.
    pub fn place(&self, agent: &str) -> Option<String> {
        if agent.is_empty() {
            return Some("#/now".into());
        }
        unhex::<16>(agent).map(|_| format!("#/session/{}/{agent}", self.node))
    }

    /// A ticket that opens one connection, within half a minute. Starling proves first that it is the one this dock
    /// was paired with, so another program at its address gets nothing.
    pub fn ticket(&self) -> Result<String, No> {
        let broken = || No::Unpaired;
        let key = SigningKey::from_bytes(&unhex(&self.key).ok_or_else(broken)?);
        let mine = fresh()?;
        let said = post(&self.address, "/auth/challenge", &json!({"device_id": self.device, "client_nonce": hex(&mine)}))?;
        let nonce_text = said["nonce"].as_str().unwrap_or_default();
        let other = || No::Later(format!("What answers at {} is not the Starling this dock was paired with.", self.address));
        let nonce: [u8; 32] = unhex(nonce_text).ok_or_else(other)?;
        let host = self.address.split_once("://").map_or("", |(_, host)| host);
        let proof = [b"starling-machine-v1", &mine[..], &nonce, self.node.as_bytes(), self.device.as_bytes(), self.zone.as_bytes(), host.as_bytes()].concat();
        let signed = said["signature"].as_str().and_then(unhex::<64>).map(|s| ed25519_dalek::Signature::from_bytes(&s));
        let node = unhex(&self.node_key).and_then(|k| VerifyingKey::from_bytes(&k).ok());
        let (Some(signed), Some(node)) = (signed, node) else { return Err(other()) };
        node.verify(&proof, &signed).map_err(|_| other())?;

        let message = [b"starling-ticket-v1", &nonce[..], self.node.as_bytes(), ORIGIN.as_bytes()].concat();
        let signature = hex(&key.sign(&message).to_bytes());
        let said = post(&self.address, "/auth/ticket", &json!({"device_id": self.device, "nonce": nonce_text, "signature": signature}))?;
        said["ticket"].as_str().map(String::from).ok_or_else(other)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_says_where_and_a_code_alone_means_this_computer() {
        let read = |text| read_link(text).map(|(address, code)| format!("{address} {code}"));
        assert_eq!(read(" https://box.example.ts.net:8443/#/pair?code=NRE3-X4DE-ET\n").as_deref(), Some("https://box.example.ts.net:8443 NRE3-X4DE-ET"));
        assert_eq!(read("NRE3-X4DE-ET").as_deref(), Some("http://127.0.0.1:8787 NRE3-X4DE-ET"));
        assert_eq!(read("http://127.0.0.1:18787/#/pair?code=A-B").as_deref(), Some("http://127.0.0.1:18787 A-B"));
    }

    #[test]
    fn a_code_is_not_sent_in_the_clear_or_to_an_odd_address() {
        for text in ["http://box.example/#/pair?code=A", "http://127.0.0.1.evil.example/#/pair?code=A", "https://a@b/#/pair?code=A", "ftp://a/#/pair?code=A", "a code", ""] {
            assert_eq!(read_link(text), None, "{text}");
        }
    }
}
