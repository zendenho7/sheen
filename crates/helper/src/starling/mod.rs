//! Starling: the agents, what is left of the accounts and what went through its proxy.
//!
//! One thread holds a lasting connection and only reads on it. An answer to an agent goes over a connection of its
//! own, so it leaves at once and nothing has to be woken up; so does a new session. Of all that Starling lets a device do,
//! the dock does three things: look, answer what an agent asked, and begin a session that asks before it acts.
//! Start at [`follow`].
mod pass;
mod view;

use crate::feed::{Folder, Link, News, Reply, Starling};
use crate::{now, socket, Tell};
use pass::{No, Pass, Safe};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tungstenite::Message;
use view::View;

/// Starling says something at least every 15 seconds, so this long without a word means it is gone.
const SILENT: Duration = Duration::from_secs(40);
/// How often the tokens of today are asked for at most, while requests go through.
const COUNT_EVERY: Duration = Duration::from_secs(20);
const RETRY: [u64; 5] = [1, 2, 5, 15, 30];

/// The line on which today's hours are asked for. The subscriptions have the numbers before it.
const HOURS: u64 = 10;

pub(crate) struct Home {
    safe: Safe,
}

impl Home {
    /// `folder` is where the key lies.
    pub fn new(folder: PathBuf) -> Self {
        Self { safe: Safe(folder.join("starling.json")) }
    }

    /// Pairs with the link or code a person gave, or with the Starling on this computer when it is empty.
    pub fn pair(&self, link: &str) -> Result<(), String> {
        let link = if link.trim().is_empty() { code_here()? } else { link.into() };
        let (address, code) = pass::read_link(&link).ok_or("That is not a link or code from “starlingd pair”.")?;
        match pass::pair(&self.safe, &address, &code) {
            Ok(_) => Ok(()),
            Err(No::Later(why)) => Err(why),
            Err(No::Unpaired) => Err("Starling refused this dock. Look for it under Devices there.".into()),
        }
    }

    /// Opens Starling in a window, at this session if one is named.
    pub fn show(&self, agent: &str) -> Result<(), String> {
        let pass = self.safe.load().ok_or("This dock isn't paired with Starling.")?;
        let place = pass.place(agent).ok_or("That is no session of Starling.")?;
        if pass.is_here() {
            if let Some(program) = crate::program("starlingd") {
                return crate::launch(program, &["open", &place]);
            }
        }
        // Both take an address as it is, without a shell in between.
        let opener = if cfg!(windows) { "explorer" } else { "xdg-open" };
        crate::launch(opener.into(), &[&format!("{}/{place}", pass.address)])
    }

    /// Answers an agent. Starling refuses it when the question was answered or withdrawn meanwhile.
    pub fn answer(&self, agent: &str, request: &str, generation: u64, reply: &Reply) -> Result<(), String> {
        let act = |action: Value| self.call("your answer", json!({"op": "act", "thread": agent, "command": {"id": fresh_id()?, "generation": generation, "action": action}}));
        act(json!({"kind": "answer", "request": request, "answer": answer(reply)}))?;
        // The question is gone, so the agent works again and can be told. Not every agent listens in the middle of its work.
        let Reply::Instead { text } = reply else { return Ok(()) };
        act(json!({"kind": "steer", "text": text})).or_else(|_| act(json!({"kind": "queue", "text": text})))
    }

    /// Begins a session with `task` as its first message.
    pub fn begin(&self, folder: &Folder, task: &str) -> Result<(), String> {
        let task = task.trim();
        if task.is_empty() {
            return Err("Say what the agent should do.".into());
        }
        let mut call = json!({"op": "create", "thread": fresh_id()?, "command": fresh_id()?, "folder": folder.path, "message": task, "asking": "ask_first"});
        for (name, value) in [("agent", &folder.agent), ("model", &folder.model), ("thinking", &folder.thinking)] {
            if let Some(value) = value {
                call[name] = json!(value);
            }
        }
        self.call("the new session", call)
    }

    /// Sends one thing about sessions and waits until Starling took it. `what` names it in what a person reads.
    fn call(&self, what: &str, mut call: Value) -> Result<(), String> {
        let pass = self.safe.load().ok_or("This dock isn't paired with Starling.")?;
        let said = |no| match no {
            No::Later(why) => why,
            No::Unpaired => "This dock isn't paired with Starling any more.".into(),
        };
        let mut line = open(&pass, Duration::from_secs(10)).map_err(said)?;
        call["method"] = json!("thread");
        let lost = || format!("The connection to Starling broke off. Look there whether {what} arrived.");
        line.send(rpc(1, call)).map_err(|_| lost())?;
        let until = Instant::now() + Duration::from_secs(10);
        while Instant::now() < until {
            let frame = read(&mut line).map_err(|_| lost())?;
            match frame["type"].as_str() {
                Some("reply") if frame["id"] == 1 => {
                    let _ = line.close(None);
                    return Ok(());
                }
                Some("error") => {
                    let code = frame["error"]["code"].as_str().unwrap_or("no reason given");
                    return Err(format!("Starling didn't take {what}: {code}."));
                }
                _ => {}
            }
        }
        Err(lost())
    }
}

/// An answer in Starling's words.
fn answer(reply: &Reply) -> Value {
    match reply {
        Reply::Yes => json!({"kind": "yes"}),
        Reply::No { text } if text.is_empty() => json!({"kind": "no"}),
        Reply::No { text } => json!({"kind": "no", "reason": text}),
        Reply::Choice { option } => json!({"kind": "choice", "option": option}),
        Reply::Text { text } => json!({"kind": "text", "text": text}),
        Reply::Instead { .. } => json!({"kind": "dismiss"}),
    }
}

/// A new id for something Starling keeps.
fn fresh_id() -> Result<String, String> {
    let mut id = [0; 16];
    getrandom::fill(&mut id).map_err(|_| "This computer gave no random numbers.")?;
    Ok(id.iter().map(|b| format!("{b:02x}")).collect())
}

/// Asks the Starling on this computer for a one-time code. The person who pressed Pair is at this computer, which is
/// what Starling asks of whoever makes a code.
fn code_here() -> Result<String, String> {
    let program = crate::program("starlingd").ok_or("Starling isn't on this computer. Paste a link from “starlingd pair”.")?;
    let said = crate::run(program, &["pair"], Duration::from_secs(15))?;
    let link = said.split_whitespace().find(|word| word.contains("/#/pair?code=") && word.starts_with("http://"));
    link.map(String::from).ok_or_else(|| "Starling gave no code. Is it running?".into())
}

fn rpc(id: u64, call: Value) -> Message {
    Message::text(json!({"type": "rpc", "id": id, "call": call}).to_string())
}

fn open(pass: &Pass, silent: Duration) -> Result<socket::Line, No> {
    let ticket = pass.ticket()?;
    let address = format!("{}/ws?ticket={ticket}", pass.address.replacen("http", "ws", 1));
    // The error could name the address, which holds the ticket.
    let mut line = socket::open(&address, &[("origin", pass::ORIGIN)], silent).map_err(|_| No::Later("Starling closed the connection.".into()))?;
    let hello = json!({"type": "hello", "protocol": 1});
    line.send(Message::text(hello.to_string())).map_err(|e| No::Later(e.to_string()))?;
    Ok(line)
}

/// The next frame, or `Null` for a sign of life.
fn read(line: &mut socket::Line) -> Result<Value, tungstenite::Error> {
    match line.read()? {
        Message::Text(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Message::Close(_) => Err(tungstenite::Error::ConnectionClosed),
        _ => Ok(Value::Null),
    }
}

/// Stays connected and tells what changes, until `paired` ends. A word on `paired` means that there is a new pass.
pub(crate) fn follow(home: Arc<Home>, tell: Tell, paired: Receiver<()>) {
    let mut failed = 0;
    loop {
        let (link, machine) = match home.safe.load() {
            None => (Link::Unpaired, String::new()),
            Some(pass) => {
                let start = Instant::now();
                let no = stay(&pass, &tell);
                failed = if start.elapsed() > SILENT { 0 } else { failed + 1 };
                if no == No::Unpaired {
                    home.safe.forget();
                }
                (if no == No::Unpaired { Link::Unpaired } else { Link::Away }, pass.machine)
            }
        };
        tell(News::Starling(Starling { link, machine, ..Default::default() }));
        let wait = if link == Link::Unpaired { None } else { Some(RETRY[failed.clamp(1, RETRY.len()) - 1]) };
        let word = match wait {
            None => paired.recv().map_err(|_| RecvTimeoutError::Disconnected),
            Some(seconds) => paired.recv_timeout(Duration::from_secs(seconds)),
        };
        if word == Err(RecvTimeoutError::Disconnected) {
            return;
        }
    }
}

/// One connection, from its start to its end. Says why it ended.
fn stay(pass: &Pass, tell: &Tell) -> No {
    let mut line = match open(pass, SILENT) {
        Ok(line) => line,
        Err(no) => return no,
    };
    let topics = [json!({"name": "thread", "op": "list"}), json!({"name": "account", "op": "accounts"}), json!({"name": "quota", "op": "state"}), json!({"name": "usage", "op": "today"})];
    let end = |e: tungstenite::Error| No::Later(e.to_string());
    for (id, topic) in topics.into_iter().enumerate() {
        if let Err(e) = line.send(rpc(id as u64 + 1, json!({"method": "subscribe", "topic": topic}))) {
            return end(e);
        }
    }
    let (mut view, mut last, mut events) = (View::default(), None, 0);
    let (mut moved, mut counted) = (false, None::<Instant>);
    loop {
        let frame = match read(&mut line) {
            Ok(frame) => frame,
            Err(e) => return end(e),
        };
        match frame["type"].as_str() {
            Some("event") => {
                events += 1;
                // Some were lost, so what is shown may be wrong: start again.
                if frame["seq"].as_u64() != Some(events) {
                    return No::Later("Starling was faster than this dock.".into());
                }
                moved |= view.take(&frame["event"]);
            }
            Some("reply") if frame["id"] == HOURS => view.count(&frame["reply"]),
            _ => {}
        }
        if moved && counted.is_none_or(|at| at.elapsed() >= COUNT_EVERY) {
            (moved, counted) = (false, Some(Instant::now()));
            if let Err(e) = line.send(rpc(HOURS, json!({"method": "usage", "op": "hours", "day": view.day}))) {
                return end(e);
            }
        }
        let shown = Starling { link: Link::Up, machine: pass.machine.clone(), ..view.show(now()) };
        if last.as_ref() != Some(&shown) {
            tell(News::Starling(shown.clone()));
            last = Some(shown);
        }
    }
}
