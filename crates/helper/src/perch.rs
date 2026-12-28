//! Perch Studios: the models on this computer, how fast they write, and the graphics cards.
//!
//! Perch gives programs of its owner a key in a file, and sends its live state over a WebSocket: one picture, then what
//! changed, each time it is asked for more. So it sends no faster than [`EVERY`]. While the dock is hidden there is only a
//! glance at it now and then, which stays for as long as a model is downloaded: the island tells of that.
use crate::feed::{Card, Download, Link, News, Perch, Served, Serving};
use crate::sight::Sight;
use crate::{socket, Tell};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{Duration, Instant};
use tungstenite::Message;

/// The version of Perch's contract that this reads.
const CONTRACT: &str = "2.0";
const EVERY: Duration = Duration::from_secs(1);
const RETRY: Duration = Duration::from_secs(4);
/// How often it looks for downloads while the dock is hidden, and how often it asks how one goes.
const GLANCE: Duration = Duration::from_secs(45);
const UNSEEN: Duration = Duration::from_secs(3);
/// Perch pings every 5 seconds.
const SILENT: Duration = Duration::from_secs(15);
/// What the dock reads of all that Perch sends.
const KINDS: [&str; 8] = ["service", "machine", "readings", "model", "deployment", "instance", "open_call", "model_download"];

struct Access {
    address: String,
    key: String,
}

fn access() -> Option<Access> {
    let folder = match std::env::var_os("XDG_RUNTIME_DIR") {
        Some(run) => PathBuf::from(run).join("perch-studios"),
        None => PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("perch-studios"),
    };
    let said: Value = serde_json::from_slice(&std::fs::read(folder.join("service.json")).ok()?).ok()?;
    let text = |key: &str| said[key].as_str().map(String::from);
    let address = text("address").filter(|a| a.starts_with("127.0.0.1:"))?;
    Some(Access { address, key: text("key")? })
}

pub(crate) fn follow(sight: &Sight, tell: &Tell) {
    while sight.wait_for(GLANCE) {
        let mut view = View::default();
        if stay(sight, tell, &mut view).is_err() && sight.rest(Duration::ZERO) {
            tell(News::Perch(Perch { link: Link::Away, ..Default::default() }));
            sight.rest(RETRY);
        }
    }
}

/// Stays connected while the dock is seen, or while something is downloaded.
fn stay(sight: &Sight, tell: &Tell, view: &mut View) -> Result<(), tungstenite::Error> {
    let access = access().ok_or(tungstenite::Error::ConnectionClosed)?;
    let bearer = format!("Bearer {}", access.key);
    let headers = [("authorization", bearer.as_str()), ("perch-studios-contract", CONTRACT)];
    let mut line = socket::open(&format!("ws://{}/live", access.address), &headers, SILENT)?;
    let (mut last, mut busy, start) = (None, false, Instant::now());
    line.send(Message::text(json!({"seen": null}).to_string()))?;
    loop {
        let frame = match line.read()? {
            Message::Text(text) => serde_json::from_str::<Value>(&text).unwrap_or_default(),
            Message::Close(_) => return Err(tungstenite::Error::ConnectionClosed),
            _ if !busy && !sight.rest(Duration::ZERO) => return Ok(()),
            _ => continue,
        };
        if frame["frame"] == "failed" {
            return Err(tungstenite::Error::ConnectionClosed);
        }
        view.take(&frame, start.elapsed().as_secs_f64());
        let shown = view.show();
        busy = !shown.downloads.is_empty();
        if last.as_ref() != Some(&shown) {
            tell(News::Perch(shown.clone()));
            last = Some(shown);
        }
        if !sight.rest(EVERY) && !(busy && sight.wait_for(UNSEEN)) {
            return Ok(());
        }
        line.send(Message::text(json!({"seen": {"run": frame["run"], "number": frame["number"]}}).to_string()))?;
    }
}

/// Starts or stops a model. It never makes another one leave: that is asked about in Perch.
pub(crate) fn serve(model: &str, on: bool) -> Result<(), String> {
    let access = access().ok_or("Perch isn't running.")?;
    let (command, body) = if on { ("serving.start", json!({"deployment": model, "agreed": []})) } else { ("serving.stop", json!({"deployment": model})) };
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(12))).max_redirects(0).http_status_as_error(false).build().into();
    let asked = agent.post(format!("http://{}/command/{command}", access.address));
    let asked = asked.header("authorization", format!("Bearer {}", access.key)).header("perch-studios-contract", CONTRACT);
    let mut answer = asked.send_json(body).map_err(|_| "Perch doesn't answer.")?;
    let said: Value = answer.body_mut().read_json().unwrap_or_default();
    match said["start"].as_str() {
        _ if answer.status() != 200 => Err(said["message"].as_str().unwrap_or("Perch could not do it.").into()),
        Some("must_agree") => Err("Another model would have to make room. Start it in Perch, which shows which one.".into()),
        Some("does_not_fit") => Err("It doesn't fit into memory now. Perch says what would help.".into()),
        _ => Ok(()),
    }
}

/// Perch's live state, as far as the dock shows it.
#[derive(Default)]
struct View {
    pieces: BTreeMap<(String, String), Value>,
    /// What each call had written, and when that was, in seconds.
    written: (f64, BTreeMap<String, u64>),
    speed: f64,
}

/// The field that tells pieces of a kind apart, in the piece itself and in the word that it is gone.
fn key_of(piece: &Value, gone: bool) -> Option<(String, String)> {
    let kind = piece["kind"].as_str().filter(|k| KINDS.contains(k))?;
    let field = match (kind, gone) {
        ("service", _) => return Some((kind.into(), String::new())),
        ("readings", _) => "machine",
        ("model_download", _) => "build",
        ("open_call", _) => "number",
        (_, true) => kind,
        (_, false) => "id",
    };
    let id = &piece[field];
    Some((kind.into(), id.as_str().map_or_else(|| id.to_string(), String::from)))
}

impl View {
    /// Takes in a frame that came at `at` seconds.
    fn take(&mut self, frame: &Value, at: f64) {
        let list = |key: &str| frame[key].as_array().cloned().unwrap_or_default();
        if frame["frame"] == "picture" {
            self.pieces.clear();
        }
        for gone in list("removed") {
            key_of(&gone, true).map(|key| self.pieces.remove(&key));
        }
        for piece in list("entries").into_iter().chain(list("set")) {
            if let Some(key) = key_of(&piece, false) {
                self.pieces.insert(key, piece);
            }
        }
        let calls: BTreeMap<String, u64> = self.of("open_call").map(|c| (c["number"].to_string(), c["written"].as_u64().unwrap_or(0))).collect();
        let (before, old) = &self.written;
        let new: u64 = calls.iter().filter_map(|(call, now)| Some(now.saturating_sub(*old.get(call)?))).sum();
        // Frames that come together would make a wild number of it.
        if at - before >= 0.5 {
            self.speed = new as f64 / (at - before);
            self.written = (at, calls);
        } else if calls.is_empty() {
            self.speed = 0.0;
        }
    }

    fn of<'a>(&'a self, kind: &'a str) -> impl Iterator<Item = &'a Value> {
        self.pieces.iter().filter(move |((k, _), _)| k == kind).map(|(_, piece)| piece)
    }

    fn show(&self) -> Perch {
        Perch { link: Link::Up, models: self.of("deployment").map(|d| self.served(d)).collect(), speed: self.speed.round(), cards: self.cards(), downloads: self.downloads() }
    }

    /// Those that go on. One that was stopped or failed is Perch's to tell.
    fn downloads(&self) -> Vec<Download> {
        let goes = |d: &&Value| matches!(d["state"]["is"].as_str(), Some("getting" | "reconnecting" | "checking"));
        let number = |v: &Value| v.as_u64().unwrap_or(0);
        self.of("model_download")
            .filter(goes)
            .map(|d| Download {
                id: d["build"].as_str().unwrap_or_default().into(),
                name: d["name"].as_str().unwrap_or("A model").into(),
                got: number(&d["got"]),
                size: number(&d["size"]),
                left: d["left"].as_f64().map(|ms| (ms / 1000.0).round() as u64),
                checking: d["state"]["is"] == "checking",
            })
            .collect()
    }

    fn served(&self, deployment: &Value) -> Served {
        let id = deployment["id"].as_str().unwrap_or_default();
        let model = self.of("model").find(|m| m["id"] == deployment["model"]);
        let name = [model.map(|m| &m["name"]), Some(&deployment["main"]), Some(&deployment["model"])].into_iter().flatten().find_map(Value::as_str);
        let states: Vec<&str> = self.of("instance").filter(|i| i["deployment"] == id).filter_map(|i| i["state"].as_str()).collect();
        let state = |any: &[&str]| states.iter().any(|s| any.contains(s));
        let state = match () {
            () if state(&["ready"]) => Serving::Ready,
            () if state(&["starting", "waiting"]) => Serving::Starting,
            () if state(&["draining"]) => Serving::Stopping,
            () if state(&["failed"]) || !deployment["failure"].is_null() => Serving::Failed,
            () => Serving::Off,
        };
        let answering = self.of("open_call").any(|c| c["deployment"]["id"] == id || c["deployment"] == id);
        Served { id: id.into(), name: name.unwrap_or("A model").into(), state, answering }
    }

    /// The cards with memory of their own, on the computer Perch runs on.
    fn cards(&self) -> Vec<Card> {
        let own = self.of("service").next().map(|s| &s["machine"]);
        let machine = self.of("machine").find(|m| Some(&m["id"]) == own).or(self.of("machine").next());
        let Some(machine) = machine else { return vec![] };
        let readings = self.of("readings").find(|r| r["machine"] == machine["id"]).unwrap_or(&Value::Null);
        let find = |list: &Value, key: &str, id: &Value| list.as_array().into_iter().flatten().find(|x| x[key] == *id).cloned().unwrap_or_default();
        let card = |device: &Value| {
            let (pool, reading) = (find(&machine["pools"], "id", &device["pool"]), find(&readings["devices"], "device", &device["id"]));
            (device["kind"] == "graphics" && pool["kind"] == "own").then(|| Card {
                name: device["name"].as_str().unwrap_or("Graphics card").into(),
                used: find(&readings["pools"], "pool", &device["pool"])["used"].as_u64().unwrap_or(0),
                total: pool["size"].as_u64().unwrap_or(0),
                celsius: reading["heat"].as_f64(),
                watts: reading["power"].as_f64().map(|milli| (milli / 1000.0).round()),
            })
        };
        machine["devices"].as_array().into_iter().flatten().filter_map(card).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picture() -> Value {
        json!({"frame": "picture", "run": "r", "number": 4, "entries": [
            {"kind": "service", "version": "0.1.0", "machine": "m1"},
            {"kind": "machine", "id": "m1", "name": "PC",
                "devices": [{"id": "g0", "kind": "graphics", "name": "RTX 5070 Ti", "pool": "v"}, {"id": "g1", "kind": "graphics", "name": "Radeon", "pool": "ram"}, {"id": "c", "kind": "processor", "name": "Ryzen", "pool": "ram"}],
                "pools": [{"id": "v", "kind": "own", "size": 17094934528u64}, {"id": "ram", "kind": "shared", "size": 8}]},
            {"kind": "readings", "machine": "m1", "devices": [{"device": "g0", "heat": 64, "power": 182500, "load": 5}], "pools": [{"pool": "v", "used": 435159040}]},
            {"kind": "model", "id": "qwen", "name": "Qwen4 35B"},
            {"kind": "deployment", "id": "d1", "main": "qwen4-long", "model": "qwen", "failure": null},
            {"kind": "chats", "list": ["never read"]}]})
    }

    #[test]
    fn a_picture_shows_the_models_and_the_real_card() {
        let mut view = View::default();
        view.take(&picture(), 0.0);
        let card = Card { name: "RTX 5070 Ti".into(), used: 435_159_040, total: 17_094_934_528, celsius: Some(64.0), watts: Some(183.0) };
        let model = Served { id: "d1".into(), name: "Qwen4 35B".into(), state: Serving::Off, answering: false };
        assert_eq!(view.show(), Perch { link: Link::Up, models: vec![model], speed: 0.0, cards: vec![card], downloads: vec![] });
    }

    #[test]
    fn a_model_on_its_way_is_told_until_it_is_here() {
        let mut view = View::default();
        view.take(&picture(), 0.0);
        let on_its_way = |is: &str| json!({"kind": "model_download", "build": "b1", "model": "m", "name": "Qwen4 35B", "got": 7, "size": 28, "left": 90_000, "state": {"is": is}});
        view.take(&json!({"frame": "changes", "set": [on_its_way("getting")], "removed": []}), 1.0);
        assert_eq!(view.show().downloads, [Download { id: "b1".into(), name: "Qwen4 35B".into(), got: 7, size: 28, left: Some(90), checking: false }]);
        view.take(&json!({"frame": "changes", "set": [on_its_way("stopped")], "removed": []}), 2.0);
        assert_eq!(view.show().downloads, []);
        view.take(&json!({"frame": "changes", "set": [on_its_way("getting")], "removed": []}), 3.0);
        view.take(&json!({"frame": "changes", "set": [], "removed": [{"kind": "model_download", "build": "b1"}]}), 4.0);
        assert_eq!(view.show().downloads, []);
    }

    #[test]
    fn changes_say_how_a_model_comes_and_goes_and_how_fast_it_writes() {
        let mut view = View::default();
        view.take(&picture(), 0.0);
        let changes = |set: Value, removed: Value| json!({"frame": "changes", "run": "r", "number": 5, "set": set, "removed": removed});
        let instance = |state: &str| json!({"kind": "instance", "id": "i1", "deployment": "d1", "state": state});
        let call = |written: u64| json!({"kind": "open_call", "number": 7, "deployment": {"id": "d1"}, "written": written});
        view.take(&changes(json!([instance("starting")]), json!([])), 1.0);
        assert_eq!(view.show().models[0].state, Serving::Starting);
        view.take(&changes(json!([instance("ready"), call(100)]), json!([])), 2.0);
        view.take(&changes(json!([call(222)]), json!([])), 4.0);
        let shown = view.show();
        assert_eq!((shown.models[0].state, shown.models[0].answering, shown.speed), (Serving::Ready, true, 61.0));
        view.take(&changes(json!([]), json!([{"kind": "open_call", "number": 7}, {"kind": "instance", "instance": "i1"}])), 5.0);
        let shown = view.show();
        assert_eq!((shown.models[0].state, shown.models[0].answering, shown.speed), (Serving::Off, false, 0.0));
    }
}
