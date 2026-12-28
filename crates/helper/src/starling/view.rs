//! What Starling's events add up to, as the dock shows it. No connection and no clock here.
//!
//! It reads only the fields the dock needs and passes over the rest, so a newer Starling still works.
use crate::feed::{Account, Agent, Doing, Folder, Model, Question, Starling, Today, Window, MOST_FOLDERS, TOP_MODELS};
use serde_json::Value;
use std::collections::BTreeMap;

/// Rows sent to the dock. A person with more sessions opens Starling.
const MOST_AGENTS: usize = 12;
/// Sessions kept. Starling sends at most 100 at first; those at rest go first when there are more.
const MOST_ROWS: usize = 400;
/// How long a session that broke off is worth a row.
const BROKEN_FOR: i64 = 24 * 3600 * 1000;

#[derive(Default)]
pub struct View {
    rows: BTreeMap<String, Value>,
    accounts: Vec<Value>,
    quotas: BTreeMap<String, Value>,
    today: Option<Today>,
    /// The day the counts are for, as Starling numbers days.
    pub day: i64,
}

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_string()
}
fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v[key].as_array().map_or(&[], Vec::as_slice)
}
fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

impl View {
    /// Takes in one event. Says whether the counts of today moved, so the tokens have to be asked for again.
    pub fn take(&mut self, event: &Value) -> bool {
        match (event["kind"].as_str().unwrap_or_default(), event["op"].as_str().unwrap_or_default()) {
            ("thread", "rows") => {
                for row in list(event, "rows") {
                    self.rows.insert(text(row, "id"), row.clone());
                }
                while self.rows.len() > MOST_ROWS {
                    let oldest = self.rows.iter().min_by_key(|(_, r)| (doing(r).is_some(), r["since_ms"].as_i64())).map(|(id, _)| id.clone());
                    self.rows.remove(&oldest.unwrap_or_default());
                }
            }
            ("account", "accounts") => self.accounts = list(event, "accounts").to_vec(),
            ("account", "changed") => {
                self.accounts.retain(|a| !list(event, "gone").contains(&a["id"]));
                for new in list(event, "accounts") {
                    match self.accounts.iter_mut().find(|a| a["id"] == new["id"]) {
                        Some(old) => *old = new.clone(),
                        None => self.accounts.push(new.clone()),
                    }
                }
            }
            ("quota", "all") => self.quotas = list(event, "accounts").iter().map(|a| (text(a, "account"), slim(a))).collect(),
            ("quota", "account") => {
                self.quotas.insert(text(&event["account"], "account"), slim(&event["account"]));
            }
            ("quota", "reading") => {
                self.quotas.insert(text(event, "account"), slim(event));
            }
            ("usage", "today") => {
                let day = event["day"].as_i64().unwrap_or_default();
                let old = self.today.take().filter(|_| day == self.day).unwrap_or_default();
                self.day = day;
                let requests = event["requests"].as_u64().unwrap_or_default();
                let dollars = event["worth"]["micros"].as_f64().map(|m| m / 1e6);
                self.today = Some(Today { requests, dollars, ..old });
                return true;
            }
            _ => {}
        }
        false
    }

    /// Takes in the answer to what was used in each hour of today.
    pub fn count(&mut self, said: &Value) {
        let (cells, Some(today)) = (&said["cells"], &mut self.today) else { return };
        if said["day"].as_i64() != Some(self.day) {
            return;
        }
        let slots = list(cells, "slot");
        let kinds: Vec<&[Value]> = ["new_input", "from_cache", "kept_in_cache", "thinking", "answer"].iter().map(|k| list(&cells["tokens"], k)).collect();
        let (mut hours, mut models) = (vec![], BTreeMap::<u64, u64>::new());
        for (i, slot) in slots.iter().enumerate() {
            let tokens: u64 = kinds.iter().filter_map(|kind| kind.get(i)?.as_u64()).sum();
            let hour = slot.as_u64().unwrap_or_default().min(23) as usize;
            hours.resize(hours.len().max(hour + 1), 0);
            hours[hour] += tokens;
            *models.entry(list(cells, "model").get(i).and_then(Value::as_u64).unwrap_or_default()).or_default() += tokens;
        }
        let mut models: Vec<_> = models.into_iter().filter(|m| m.1 > 0).collect();
        models.sort_by_key(|m| std::cmp::Reverse(m.1));
        let name = |n: u64| {
            let model = list(&said["names"], "models").iter().find(|m| m["n"].as_u64() == Some(n));
            model.and_then(|m| m["name"].as_str().or(m["id"].as_str())).unwrap_or("Another model").to_string()
        };
        today.tokens = Some(hours.iter().sum());
        today.hours = hours;
        today.models = models.into_iter().take(TOP_MODELS).map(|(n, tokens)| Model { name: name(n), tokens }).collect();
    }

    /// All of it for the dock, at the moment `now`. The link and the machine are the caller's to fill in.
    pub fn show(&self, now: i64) -> Starling {
        let mut agents: Vec<Agent> = self.rows.values().filter_map(|row| agent(row, now)).collect();
        // Who waited longest is first among those who ask; else the newest is.
        agents.sort_by_key(|a| (a.doing, if a.doing == Doing::Asking { a.since } else { a.since.map(|s| -s) }));
        let count = |doing| agents.iter().filter(|a| a.doing == doing).count();
        let (asking, working, done) = (count(Doing::Asking), count(Doing::Working), count(Doing::Done));
        agents.truncate(MOST_AGENTS);
        Starling { agents, asking, working, done, limits: self.limits(now), today: self.today.clone(), folders: self.folders(), ..Default::default() }
    }

    fn folders(&self) -> Vec<Folder> {
        let mut rows: Vec<&Value> = self.rows.values().collect();
        rows.sort_by_key(|row| std::cmp::Reverse(row["created_ms"].as_i64().or(row["since_ms"].as_i64())));
        let mut folders: Vec<Folder> = vec![];
        for row in rows {
            let path = text(row, "folder");
            // Starling keeps its worktrees in a folder that ends so: those belong to a piece of work that is on its way.
            if path.is_empty() || path.split(['/', '\\']).any(|part| part.ends_with(".trees")) || folders.iter().any(|f| f.path == path) {
                continue;
            }
            let own = |key: &str| row[key].as_str().map(String::from);
            folders.push(Folder { name: last_part(&path), path, agent: own("agent"), model: own("model"), thinking: own("thinking") });
            if folders.len() == MOST_FOLDERS {
                break;
            }
        }
        folders
    }

    fn limits(&self, now: i64) -> Vec<Account> {
        let one = |account: &Value| {
            let windows = list(self.quotas.get(&text(account, "id"))?, "windows");
            let windows: Vec<Window> = windows.iter().map(|w| window(w, now)).collect();
            let service = service(&text(account, "service"));
            let name = ["name", "who"].iter().find_map(|k| account[*k].as_str()).unwrap_or(&service).to_string();
            let trouble = match account["state"]["kind"].as_str().unwrap_or_default() {
                "paused" => "Paused",
                "signed_out" => "Signed out",
                "not_working" => "Not working",
                "resting" => "Resting",
                _ => "",
            };
            (!windows.is_empty()).then(|| Account { name, service, trouble: trouble.into(), windows })
        };
        self.accounts.iter().filter_map(one).collect()
    }
}

/// An account's windows without their long history.
fn slim(quota: &Value) -> Value {
    let windows = list(quota, "windows").iter().map(|w| serde_json::json!({"window": w["window"], "used_bp": w["used_bp"], "resets_at_ms": w["resets_at_ms"]}));
    serde_json::json!({"windows": windows.collect::<Vec<_>>()})
}

fn window(w: &Value, now: i64) -> Window {
    let name = match w["window"]["kind"].as_str().unwrap_or_default() {
        "five_hours" => "5 hours".into(),
        "week" => "Week".into(),
        _ => w["window"]["model"].as_str().map_or("Limit".into(), |m| format!("{m} week")),
    };
    let resets = w["resets_at_ms"].as_i64();
    // Once it has reset nothing is used, though no new reading came yet.
    let over = resets.is_some_and(|at| at <= now);
    let used = w["used_bp"].as_f64().map(|bp| if over { 0.0 } else { bp / 100.0 });
    Window { name, used, resets: resets.filter(|_| !over) }
}

fn service(id: &str) -> String {
    match id {
        "chatgpt" => "ChatGPT".into(),
        "kimi_ai" => "Kimi.ai".into(),
        _ => id.chars().take(1).flat_map(char::to_uppercase).chain(id.chars().skip(1)).collect(),
    }
}

/// What a session does, or nothing when it rests.
fn doing(row: &Value) -> Option<Doing> {
    let failed = !row["failure"].is_null();
    match row["status"].as_str().unwrap_or_default() {
        "needs_you" => Some(Doing::Asking),
        "starting" | "working" | "finishing" | "stopping" => Some(Doing::Working),
        "ready_for_review" if row["unread"] == true => Some(if failed { Doing::Broken } else { Doing::Done }),
        "interrupted" => Some(Doing::Broken),
        _ => None,
    }
}

fn last_part(folder: &str) -> String {
    folder.rsplit(['/', '\\']).next().unwrap_or_default().to_string()
}

fn agent(row: &Value, now: i64) -> Option<Agent> {
    let doing = doing(row)?;
    let since = row["since_ms"].as_i64();
    if doing == Doing::Broken && since.is_none_or(|at| at < now - BROKEN_FOR) {
        return None;
    }
    let project = last_part(&text(row, "folder"));
    let title = one_line(row["title"].as_str().unwrap_or_default());
    let note = match doing {
        Doing::Asking => String::new(),
        Doing::Working => match row["doing"]["kind"].as_str().unwrap_or_default() {
            "step" => one_line(row["doing"]["what"].as_str().unwrap_or_default()),
            "thinking" => "Thinking".into(),
            "compacting" => "Shortening its memory".into(),
            "trying_again" => "Trying the model again".into(),
            _ => String::new(),
        },
        Doing::Done => one_line(row["last"].as_str().unwrap_or_default()),
        Doing::Broken => "Broke off".into(),
    };
    Some(Agent { id: text(row, "id"), title: if title.is_empty() { project.clone() } else { title }, project, doing, since, note, question: question(row) })
}

fn question(row: &Value) -> Option<Question> {
    let (request, ask) = (&row["ask"], &row["ask"]["ask"]);
    let kind = ask["kind"].as_str()?;
    let words = match kind {
        "approval" => text(&ask["detail"], "text"),
        "confirm" => format!("{}\n{}", text(ask, "title"), text(ask, "message")),
        _ => text(ask, "title"),
    };
    let words = words.trim().to_string();
    Some(Question {
        request: text(request, "id"),
        generation: row["generation"].as_u64()?,
        text: if words.is_empty() { format!("Use {}", text(ask, "tool")) } else { words },
        yes_or_no: ["approval", "confirm"].contains(&kind),
        options: if kind == "select" { list(ask, "options").iter().filter_map(|o| Some(o.as_str()?.to_string())).collect() } else { vec![] },
        words: kind == "text",
        cut: ask["detail"]["cut"] == true,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const NOW: i64 = 1_797_948_600_000;

    fn seen(events: &[Value]) -> Starling {
        let mut view = View::default();
        events.iter().for_each(|e| {
            view.take(e);
        });
        view.show(NOW)
    }
    fn rows(rows: Value) -> Value {
        json!({"kind": "thread", "op": "rows", "rows": rows, "more": false, "start": "ready"})
    }

    #[test]
    fn who_asks_stands_first_then_who_works_then_who_is_done() {
        let s = seen(&[rows(json!([
            {"id": "d", "title": "Photos", "folder": "~/code/fernweh", "status": "ready_for_review", "since_ms": 1797947220000i64, "unread": true, "last": "Photos are\nsmaller now."},
            {"id": "w", "title": "Maps", "folder": "~/code/tidepool", "status": "working", "since_ms": 1797948060000i64, "doing": {"kind": "step", "step": "run", "what": "npm test"}},
            {"id": "a2", "title": "Later", "folder": "~", "status": "needs_you", "since_ms": 1797948240000i64, "generation": 1},
            {"id": "a1", "title": "Tides", "folder": "C:\\src\\tidepool", "status": "needs_you", "since_ms": 1797948180000i64, "generation": 1},
            {"id": "read", "title": "Seen", "folder": "~", "status": "ready_for_review", "since_ms": 1797947220000i64, "unread": false},
            {"id": "rest", "title": "Stopped", "folder": "~", "status": "stopped", "since_ms": 1797947220000i64},
            {"id": "old", "title": "Long gone", "folder": "~", "status": "interrupted", "since_ms": 1797000000000i64}
        ]))]);
        assert_eq!(s.agents.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(), ["a1", "a2", "w", "d"]);
        assert_eq!((s.asking, s.working, s.done), (2, 1, 1));
        assert_eq!((s.agents[0].project.as_str(), s.agents[2].note.as_str(), s.agents[3].note.as_str()), ("tidepool", "npm test", "Photos are smaller now."));
    }

    #[test]
    fn a_later_row_takes_the_place_of_the_earlier_one() {
        let working = json!([{"id": "a", "title": "T", "folder": "~/x", "status": "working"}]);
        let rested = json!([{"id": "a", "title": "T", "folder": "~/x", "status": "stopped"}]);
        assert_eq!(seen(&[rows(working.clone())]).working, 1);
        assert_eq!(seen(&[rows(working), rows(rested)]).agents, []);
    }

    #[test]
    fn a_new_session_can_begin_where_the_newest_ones_did() {
        let s = seen(&[rows(json!([
            {"id": "a", "folder": "~/old", "status": "stopped", "created_ms": 1},
            {"id": "b", "folder": "~/code/maps", "status": "stopped", "created_ms": 5, "agent": "claude", "model": "opus", "thinking": "high"},
            {"id": "c", "folder": "~/code/maps", "status": "stopped", "created_ms": 4},
            {"id": "d", "folder": "~/code/maps.trees/fix", "status": "working", "created_ms": 9}
        ]))]);
        let maps = Folder { path: "~/code/maps".into(), name: "maps".into(), agent: Some("claude".into()), model: Some("opus".into()), thinking: Some("high".into()) };
        assert_eq!(s.folders, [maps, Folder { path: "~/old".into(), name: "old".into(), ..Default::default() }]);
    }

    #[test]
    fn a_question_says_how_it_can_be_answered() {
        let ask = |ask: Value| {
            let row = json!([{"id": "a", "title": "T", "folder": "~/x", "status": "needs_you", "generation": 3, "ask": {"id": "r2", "ask": ask}}]);
            seen(&[rows(row)]).agents[0].question.clone().unwrap()
        };
        let run = ask(json!({"kind": "approval", "tool": "bash", "detail": {"text": "cargo test", "cut": true}}));
        assert_eq!(run, Question { request: "r2".into(), generation: 3, text: "cargo test".into(), yes_or_no: true, cut: true, ..Default::default() });
        let sure = ask(json!({"kind": "confirm", "title": "Sure?", "message": "It goes for good."}));
        assert_eq!((sure.text.as_str(), sure.yes_or_no), ("Sure?\nIt goes for good.", true));
        let pick = ask(json!({"kind": "select", "title": "Which?", "options": ["a", "b"]}));
        assert_eq!((pick.text.as_str(), pick.yes_or_no, pick.options.len(), pick.words), ("Which?", false, 2, false));
        let say = ask(json!({"kind": "text", "title": "What name?"}));
        assert!(say.words && !say.yes_or_no && say.options.is_empty());
    }

    #[test]
    fn an_account_shows_its_windows_and_one_that_has_reset_is_empty() {
        let accounts = json!({"kind": "account", "op": "accounts", "accounts": [
            {"id": "a1", "service": "claude", "name": "Main", "state": {"kind": "ready"}},
            {"id": "a5", "service": "chatgpt", "who": "mira@example.com", "state": {"kind": "resting"}},
            {"id": "a9", "service": "kimi", "state": {"kind": "ready"}}]});
        let quota = json!({"kind": "quota", "op": "all", "accounts": [{"account": "a1", "windows": [
            {"window": {"kind": "five_hours"}, "used_bp": 8499, "resets_at_ms": NOW - 1},
            {"window": {"kind": "week"}, "used_bp": 3884, "resets_at_ms": 1798189200000i64},
            {"window": {"kind": "model_week", "model": "Opus"}}]}]});
        let reading = json!({"kind": "quota", "op": "reading", "account": "a5", "at_ms": 5, "windows": [{"window": {"kind": "week"}, "used_bp": 10000}]});
        let s = seen(&[accounts, quota, reading]);
        let window = |name: &str, used, resets| Window { name: name.into(), used, resets };
        assert_eq!(s.limits.len(), 2);
        assert_eq!(s.limits[0].windows, [window("5 hours", Some(0.0), None), window("Week", Some(38.84), Some(1_798_189_200_000)), window("Opus week", None, None)]);
        assert_eq!((s.limits[1].name.as_str(), s.limits[1].service.as_str(), s.limits[1].trouble.as_str()), ("mira@example.com", "ChatGPT", "Resting"));
    }

    #[test]
    fn today_adds_up_all_kinds_of_tokens_by_hour_and_model() {
        let mut view = View::default();
        assert!(view.take(&json!({"kind": "usage", "op": "today", "day": 20809, "requests": 3, "worth": {"micros": 51344288, "unpriced_tokens": 0}})));
        let hours = json!({"kind": "usage", "op": "hours", "day": 20809,
            "names": {"models": [{"n": 1, "id": "claude-sonnet-5-5", "name": "Claude Sonnet 5.5"}, {"n": 36, "id": "mystery-1"}]},
            "cells": {"slot": [2, 2, 4], "model": [1, 36, 36],
                "tokens": {"new_input": [1, 10, 100], "from_cache": [2, 0, 0], "kept_in_cache": [3, 0, 0], "thinking": [4, 0, 0], "answer": [5, 0, 0]}}});
        view.count(&hours);
        let today = view.show(NOW).today.unwrap();
        assert_eq!((today.requests, today.dollars, today.tokens), (3, Some(51.344288), Some(125)));
        assert_eq!(today.hours, [0, 0, 25, 0, 100]);
        assert_eq!(today.models, [Model { name: "mystery-1".into(), tokens: 110 }, Model { name: "Claude Sonnet 5.5".into(), tokens: 15 }]);
        // Midnight: the counts of yesterday are not today's.
        view.take(&json!({"kind": "usage", "op": "today", "day": 20810, "requests": 0, "worth": {}}));
        assert_eq!(view.show(NOW).today, Some(Today::default()));
        view.count(&hours);
        assert_eq!(view.show(NOW).today.unwrap().tokens, None);
    }
}
