//! The whole way to Starling over real connections: pairing, following, answering, and when not to trust what answers.
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde_json::{json, Value};
use sheen_helper::{
    feed::{Ask, Folder, Link, News, Reply},
    Helper,
};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tungstenite::Message;

const NODE: &str = "0123456789abcdef0123456789abcdef";
const DEVICE: &str = "d3000000000000000000000000000003";
const CODE: &str = "NRE3-X4DE-ET";

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn unhex(text: &Value) -> Vec<u8> {
    let text = text.as_str().unwrap();
    (0..text.len() / 2).map(|i| u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).unwrap()).collect()
}

/// A Starling with one session that waits for a yes, as its protocol describes it.
struct Fake {
    port: u16,
    key: Mutex<SigningKey>,
    device: Mutex<Option<VerifyingKey>>,
    acts: Sender<Value>,
}

impl Fake {
    fn start() -> (Arc<Self>, Receiver<Value>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let (acts, told) = channel();
        let fake = Arc::new(Self { port: listener.local_addr().unwrap().port(), key: Mutex::new(SigningKey::from_bytes(&[7; 32])), device: Mutex::default(), acts });
        let serves = fake.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().map_while(Result::ok) {
                let fake = serves.clone();
                std::thread::spawn(move || fake.serve(stream));
            }
        });
        (fake, told)
    }

    fn serve(&self, mut stream: TcpStream) {
        let mut first = [0; 4];
        while stream.peek(&mut first).unwrap_or(0) == 4 {
            if &first == b"GET " {
                return self.socket(stream);
            }
            let mut head = vec![];
            while !head.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                if stream.read(&mut byte).unwrap_or(0) == 0 {
                    return;
                }
                head.push(byte[0]);
            }
            let head = String::from_utf8(head).unwrap().to_lowercase();
            assert!(head.contains("origin: sheen://dock"), "{head}");
            let length = head.lines().find_map(|l| l.strip_prefix("content-length: ")).unwrap().parse().unwrap();
            let mut body = vec![0; length];
            stream.read_exact(&mut body).unwrap();
            let (status, said) = self.answer(head.split(' ').nth(1).unwrap(), &serde_json::from_slice(&body).unwrap());
            let said = said.to_string();
            write!(stream, "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n{said}", said.len()).unwrap();
        }
    }

    fn answer(&self, path: &str, asked: &Value) -> (u16, Value) {
        let key = self.key.lock().unwrap();
        let mut device = self.device.lock().unwrap();
        let nonce = [9; 32];
        match path {
            "/pair/redeem" if asked["code"] == CODE => {
                *device = VerifyingKey::from_bytes(&unhex(&asked["public_key"]).try_into().unwrap()).ok();
                let said = json!({"node_id": NODE, "public_key": hex(key.verifying_key().as_bytes()), "zone": "personal", "name": "Box", "protocol": 1, "device_id": DEVICE, "capabilities": ["read", "operate", "admin"]});
                (200, said)
            }
            "/pair/redeem" => (403, json!({"code": "auth.code_invalid", "message": ""})),
            _ if device.is_none() => (403, json!({"code": "auth.device_unknown", "message": ""})),
            "/auth/challenge" => {
                let host = format!("127.0.0.1:{}", self.port);
                let proof = [b"starling-machine-v1", &unhex(&asked["client_nonce"])[..], &nonce, NODE.as_bytes(), DEVICE.as_bytes(), b"personal", host.as_bytes()].concat();
                (200, json!({"nonce": hex(&nonce), "expires_in_ms": 30000, "signature": hex(&key.sign(&proof).to_bytes())}))
            }
            "/auth/ticket" => {
                let message = [b"starling-ticket-v1", &nonce[..], NODE.as_bytes(), b"sheen://dock"].concat();
                let signature = Signature::from_slice(&unhex(&asked["signature"])).unwrap();
                device.unwrap().verify(&message, &signature).unwrap();
                (200, json!({"ticket": "t1", "expires_in_ms": 30000}))
            }
            _ => (404, json!({})),
        }
    }

    fn socket(&self, stream: TcpStream) {
        let mut line = tungstenite::accept(stream).unwrap();
        let send = |line: &mut tungstenite::WebSocket<TcpStream>, frame: Value| line.send(Message::text(frame.to_string()));
        while let Ok(Message::Text(text)) = line.read() {
            let frame: Value = serde_json::from_str(&text).unwrap();
            let (call, id) = (&frame["call"], &frame["id"]);
            if call["topic"]["name"] == "thread" {
                let row = json!({"id": "a1", "title": "Tides", "folder": "~/tidepool", "status": "needs_you", "generation": 4, "unread": false,
                    "ask": {"id": "r2", "ask": {"kind": "approval", "tool": "bash", "detail": {"text": "cargo test"}}}});
                send(&mut line, json!({"type": "event", "seq": 1, "event": {"kind": "thread", "op": "rows", "rows": [row], "more": false, "start": "ready"}})).unwrap();
            }
            if call["op"] == "act" || call["op"] == "create" {
                self.acts.send(call.clone()).unwrap();
                send(&mut line, json!({"type": "reply", "id": id, "reply": {"kind": "thread", "op": "done"}})).unwrap();
            }
        }
    }
}

struct Dock {
    helper: Helper,
    news: Receiver<News>,
    folder: PathBuf,
}

impl Dock {
    fn open(name: &str) -> Self {
        let folder = std::env::temp_dir().join(format!("sheen-helper-{}-{name}", std::process::id()));
        let (tell, news) = channel();
        let tell = Mutex::new(tell);
        let helper = Helper::start(folder.clone(), move |n| drop(tell.lock().unwrap().send(n)));
        Self { helper, news, folder }
    }
    /// The first news that `pick` takes, within ten seconds.
    fn hears<T>(&self, pick: impl Fn(News) -> Option<T>) -> T {
        loop {
            if let Some(found) = pick(self.news.recv_timeout(Duration::from_secs(10)).expect("no such news")) {
                return found;
            }
        }
    }
    fn hears_link(&self, link: Link) {
        self.hears(|n| matches!(n, News::Starling(s) if s.link == link).then_some(()));
    }
    fn pair(&self, fake: &Fake, code: &str) {
        self.helper.ask(Ask::Pair { link: format!("http://127.0.0.1:{}/#/pair?code={code}", fake.port) });
    }
}
impl Drop for Dock {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

#[test]
fn once_paired_it_shows_who_asks_and_brings_the_answer_back() {
    let ((fake, acts), dock) = (Fake::start(), Dock::open("answer"));
    dock.hears_link(Link::Unpaired);
    dock.pair(&fake, CODE);
    let shown = dock.hears(|n| if let News::Starling(s) = n { s.agents.into_iter().next().zip(Some(s.machine)) } else { None });
    let (agent, machine) = shown;
    let question = agent.question.unwrap();
    assert_eq!((machine.as_str(), agent.title.as_str(), question.text.as_str()), ("Box", "Tides", "cargo test"));

    dock.helper.ask(Ask::Answer { agent: agent.id, request: question.request, generation: question.generation, reply: Reply::No { text: String::new() } });
    let act = acts.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!((&act["method"], &act["thread"], &act["command"]["generation"]), (&json!("thread"), &json!("a1"), &json!(4)));
    assert_eq!(act["command"]["action"], json!({"kind": "answer", "request": "r2", "answer": {"kind": "no"}}));
}

#[test]
fn own_words_to_a_question_with_options_follow_once_it_is_gone() {
    let ((fake, acts), dock) = (Fake::start(), Dock::open("instead"));
    dock.pair(&fake, CODE);
    dock.hears_link(Link::Up);
    dock.helper.ask(Ask::Answer { agent: "a1".into(), request: "r2".into(), generation: 4, reply: Reply::Instead { text: "Both".into() } });
    let mut next = || acts.recv_timeout(Duration::from_secs(10)).unwrap()["command"]["action"].take();
    assert_eq!(next(), json!({"kind": "answer", "request": "r2", "answer": {"kind": "dismiss"}}));
    assert_eq!(next(), json!({"kind": "steer", "text": "Both"}));
}

#[test]
fn a_new_session_begins_as_the_last_one_did_and_always_asks_first() {
    let ((fake, calls), dock) = (Fake::start(), Dock::open("begin"));
    dock.pair(&fake, CODE);
    dock.hears_link(Link::Up);
    let folder = Folder { path: "~/tidepool".into(), name: "tidepool".into(), agent: Some("claude".into()), ..Default::default() };
    dock.helper.ask(Ask::Begin { folder, task: " Fix the tests ".into() });
    let mut call = calls.recv_timeout(Duration::from_secs(10)).unwrap();
    for id in ["thread", "command"] {
        assert_eq!(call[id].take().as_str().map(str::len), Some(32));
    }
    assert_eq!(call, json!({"method": "thread", "op": "create", "thread": null, "command": null, "agent": "claude", "folder": "~/tidepool", "message": "Fix the tests", "asking": "ask_first"}));
}

#[test]
fn a_wrong_code_says_so_and_keeps_nothing() {
    let ((fake, _acts), dock) = (Fake::start(), Dock::open("code"));
    dock.pair(&fake, "AAAA-BBBB-CC");
    let (ask, text) = dock.hears(|n| if let News::Failed { ask, text } = n { Some((ask, text)) } else { None });
    assert_eq!((ask, text.as_str()), ("pair", "That code is used up or over. Make a new one with “starlingd pair”."));
    assert!(!dock.folder.exists());
}

#[test]
fn another_program_at_its_address_is_not_trusted_and_the_key_stays() {
    let ((fake, acts), dock) = (Fake::start(), Dock::open("impostor"));
    dock.pair(&fake, CODE);
    dock.hears_link(Link::Up);
    *fake.key.lock().unwrap() = SigningKey::from_bytes(&[8; 32]);
    dock.helper.ask(Ask::Answer { agent: "a1".into(), request: "r2".into(), generation: 4, reply: Reply::Yes });
    let text = dock.hears(|n| if let News::Failed { text, .. } = n { Some(text) } else { None });
    assert!(text.ends_with("is not the Starling this dock was paired with."), "{text}");
    assert!(acts.try_recv().is_err() && dock.folder.join("starling.json").exists());
}

#[test]
fn a_dock_that_was_removed_there_forgets_its_key() {
    let ((fake, _acts), dock) = (Fake::start(), Dock::open("removed"));
    dock.pair(&fake, CODE);
    dock.hears_link(Link::Up);
    *fake.device.lock().unwrap() = None;
    let again = Dock { helper: Helper::start(dock.folder.clone(), |_| {}), news: channel().1, folder: dock.folder.clone() };
    let gone = (0..100).any(|_| {
        std::thread::sleep(Duration::from_millis(50));
        !dock.folder.join("starling.json").exists()
    });
    assert!(gone);
    drop(again);
}

#[test]
fn only_a_session_can_be_opened() {
    let ((fake, _acts), dock) = (Fake::start(), Dock::open("open"));
    dock.pair(&fake, CODE);
    dock.hears_link(Link::Up);
    dock.helper.ask(Ask::Open { agent: "../../evil".into() });
    let text = dock.hears(|n| if let News::Failed { text, .. } = n { Some(text) } else { None });
    assert_eq!(text, "That is no session of Starling.");
}
