//! Starling: what it says of agents and accounts, in the terms of this shell, and what the user asks of it.
//! The connection itself is `crates/helper`.
use crate::app::App;
use crate::jobs::{Link, Msg};
use crate::state::{Field, To, What};
use crate::views::topic;
use sheen_core::agents::{news, Agent, Phase};
use sheen_core::config::Island;
use sheen_core::date::DAY;
use sheen_core::i18n::tr;
use sheen_core::usage::{merge, Plan, Window};
use sheen_helper::feed::{self, Ask, Doing, News, Reply, Starling};
use sheen_helper::Helper;
use sheen_platform::{keys, util};
use std::collections::HashSet;
use std::time::{Duration, Instant};

/// A press this soon after the questions changed was meant for what stood there before.
const SETTLES: Duration = Duration::from_millis(400);

/// What the program remembers of the questions.
#[derive(Default)]
pub struct Questions {
    /// Those on show, and since when.
    now: Vec<String>,
    since: Option<Instant>,
    /// Told already. A new connection brings them all again.
    told: HashSet<String>,
}
impl Questions {
    fn settled(&self) -> bool {
        self.since.is_none_or(|t| t.elapsed() >= SETTLES)
    }
}

pub fn start(link: &Link) -> Helper {
    let post = link.post(Msg::Helper);
    Helper::start(util::data_dir(), move |news| post(news))
}

fn agent(a: &feed::Agent) -> Agent {
    let phase = match (&a.doing, &a.question) {
        (Doing::Asking, Some(q)) if q.yes_or_no => Phase::Approval,
        (Doing::Asking, _) => Phase::Question,
        (Doing::Working, _) => Phase::Working,
        (Doing::Done, _) => Phase::Done,
        (Doing::Broken, _) => Phase::Failed,
    };
    let run = a.question.as_ref().map_or_else(|| a.since.unwrap_or(0).to_string(), |q| format!("{}/{}", a.id, q.request));
    Agent { id: a.id.clone(), title: a.title.clone(), project: a.project.clone(), run, phase }
}

/// Starling tells of changes only, so its numbers are as fresh as the connection: `now`, at each look at the limits.
fn plan(a: &feed::Account, now: i64) -> Plan {
    let window = |w: &feed::Window| {
        let (label, length) = match w.name.as_str() {
            "5 hours" => ("", 5 * 3600),
            "Week" => ("", 7 * DAY),
            other => (other, 7 * DAY),
        };
        Some(Window { label: label.into(), used: w.used? as f32, resets_at: w.resets.unwrap_or(0) / 1000, length })
    };
    let trouble = match a.trouble.as_str() {
        "Paused" => tr("Paused"),
        "Signed out" => tr("Signed out"),
        "Not working" => tr("Not working"),
        "Resting" => tr("Resting"),
        _ => "",
    };
    Plan {
        id: format!("starling#{}#{}", a.service, a.name),
        name: a.name.clone(),
        maker: a.service.clone(),
        windows: a.windows.iter().filter_map(window).collect(),
        seen: now,
        spare: 0,
        trouble: trouble.into(),
    }
}

impl App {
    pub fn helper(&mut self, news: News) {
        match news {
            News::Starling(s) => self.starling(s),
            News::Failed { ask, text } => {
                if ask == "answer" {
                    self.st.answered.clear();
                    self.dirty |= topic::AGENTS;
                }
                self.say(tr("That did not work"), &text);
            }
            // Both run on the computer they look after, which is not this one.
            News::Perch(_) | News::Roost(_) => {}
        }
    }

    fn starling(&mut self, now: Starling) {
        if now == self.st.starling {
            return;
        }
        let asked: Vec<String> = now.agents.iter().filter_map(|a| Some(a.question.as_ref()?.request.clone())).collect();
        if asked != self.questions.now {
            (self.questions.now, self.questions.since) = (asked, Some(Instant::now()));
        }
        // What was written to a question that is gone goes nowhere.
        let open: Vec<Field> = self.questions.now.iter().map(|r| Field::reply(r)).collect();
        self.st.drafts.retain(|f, _| !matches!(f, Field::Reply(_)) || open.contains(f));
        let up = now.link == feed::Link::Up;
        let agents: Vec<Agent> = now.agents.iter().map(agent).collect();
        keys::ASKED.store(up && now.asking > 0, std::sync::atomic::Ordering::Relaxed);
        self.st.starling = now;
        if self.st.field.is_none_or(|f| matches!(f, Field::Reply(_)) && !open.contains(&f)) && self.panel() == Some(&What::Widget(Island::Agents)) {
            self.set_field(self.first_reply());
        }
        self.dirty |= topic::AGENTS | topic::PILL | topic::LIMITS;
        self.accounts();
        // While the connection is away the last state stays, to be compared with what comes after it.
        if up {
            self.tell(agents);
        }
    }

    /// The accounts of Starling and those of the settings, together.
    pub fn accounts(&mut self) {
        let now = util::now();
        let all = self.st.starling.limits.iter().map(|a| plan(a, now)).chain(self.st.own_accounts.iter().cloned()).collect();
        let all = merge(all);
        if self.st.accounts != all {
            self.st.accounts = all;
            self.dirty |= topic::LIMITS;
        }
        self.limits();
    }

    /// Agents have moved on. What matters most is told, unless the user is looking at them anyway.
    fn tell(&mut self, now: Vec<Agent>) {
        let was = self.st.agents.replace(now);
        let (Some(was), Some(now)) = (was, &self.st.agents) else { return };
        let mut fresh = news(&was, now);
        fresh.retain(|a| a.phase.wanted(self.st.cfg.alerts.agents) && !(a.phase.waits() && self.questions.told.contains(&a.run)));
        let first = fresh.iter().max_by_key(|a| (a.phase.waits(), a.phase == Phase::Failed)).map(|a| (*a).clone());
        if self.questions.told.len() > 500 {
            self.questions.told.clear();
        }
        self.questions.told.extend(now.iter().filter(|a| a.phase.waits()).map(|a| a.run.clone()));
        let Some(a) = first else { return };
        if self.quiet() || self.panel() == Some(&What::Widget(Island::Agents)) {
            return;
        }
        let body = [crate::views::bar::doing(a.phase), a.project.as_str()].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · ");
        self.say(&a.title, &body);
        if let Some(t) = &mut self.st.toast {
            (t.note.app, t.to) = ("Starling".into(), To::Agents);
        }
    }

    /// The key for yes and the one for no. The first press only shows the question, so nothing is allowed unseen.
    pub fn answer_key(&mut self, yes: bool) {
        let asks = |a: &&feed::Agent| a.question.as_ref().is_some_and(|q| q.request != self.st.answered);
        let Some(a) = self.st.starling.agents.iter().find(asks).cloned() else { return };
        let Some(q) = a.question else { return };
        if self.panel() != Some(&What::Widget(Island::Agents)) {
            return self.open(What::Widget(Island::Agents), Some(self.here()), None);
        }
        let reply = if yes { Reply::Yes } else { Reply::No { text: String::new() } };
        self.ask(if q.can_allow() { Ask::Answer { agent: a.id, request: q.request, generation: q.generation, reply } } else { Ask::Open { agent: a.id } });
    }

    /// The field of the first question that can be written to.
    pub fn first_reply(&self) -> Option<Field> {
        let asked = self.st.starling.agents.iter().filter_map(|a| a.question.as_ref());
        asked.filter(|q| q.request != self.st.answered && q.can_write()).map(|q| Field::reply(&q.request)).next()
    }

    /// Enter in the field under a question.
    pub fn write_back(&mut self, f: Field, text: &str) {
        let asked = self.st.starling.agents.iter().find_map(|a| Some((a.id.clone(), a.question.clone()?)).filter(|(_, q)| Field::reply(&q.request) == f));
        let Some((agent, q)) = asked.filter(|(_, q)| !text.is_empty() && q.can_write()) else { return };
        self.ask(Ask::Answer { agent, generation: q.generation, reply: q.written(text), request: q.request });
    }

    /// Tells what was answered. With nothing left to answer the panel goes.
    fn answered(&mut self, agent: &str, request: &str, reply: &Reply) {
        let said = match reply {
            Reply::Yes => tr("Allowed").to_string(),
            Reply::No { text } if text.is_empty() => tr("Denied").to_string(),
            Reply::No { text } | Reply::Text { text } | Reply::Instead { text } => text.clone(),
            Reply::Choice { option } => option.clone(),
        };
        let others = self.st.starling.agents.iter().any(|a| a.question.as_ref().is_some_and(|q| q.request != request));
        let title = self.st.starling.agents.iter().find(|a| a.id == agent).map_or(String::new(), |a| a.title.clone());
        if others {
            self.set_field(self.first_reply());
        } else {
            self.close(true);
        }
        self.say(&title, &said);
        if let Some(t) = &mut self.st.toast {
            (t.note.app, t.to) = ("Starling".into(), To::Agents);
        }
    }

    pub fn ask(&mut self, ask: Ask) {
        match &ask {
            Ask::Answer { agent, request, reply, .. } => {
                if !self.questions.settled() || self.st.answered == *request {
                    return;
                }
                self.st.answered = request.clone();
                self.dirty |= topic::AGENTS;
                self.answered(agent, request, reply);
            }
            Ask::Begin { folder, task } => {
                let name = folder.name.clone();
                self.close(true);
                self.say(task, &tr("New agent in {}").replace("{}", &name));
                if let Some(t) = &mut self.st.toast {
                    (t.note.app, t.to) = ("Starling".into(), To::Agents);
                }
            }
            Ask::Open { .. } => {
                self.expect();
                self.close(false);
            }
            _ => {}
        }
        self.to.helper.ask(ask);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accounts_keep_their_pace_and_their_trouble() {
        let window = |name: &str, used| feed::Window { name: name.into(), used, resets: Some(9_000) };
        let a = feed::Account {
            name: "Work".into(),
            service: "Claude".into(),
            trouble: "Paused".into(),
            windows: vec![window("5 hours", Some(40.0)), window("Opus week", Some(5.0)), window("Week", None)],
        };
        let p = plan(&a, 7);
        assert_eq!(p.windows.iter().map(|w| (w.label.as_str(), w.used, w.resets_at, w.length)).collect::<Vec<_>>(), [("", 40.0, 9, 18_000), ("Opus week", 5.0, 9, 7 * DAY)]);
        assert_eq!((p.name.as_str(), p.maker.as_str(), p.trouble.is_empty(), p.seen), ("Work", "Claude", false, 7));
    }

    #[test]
    fn a_second_question_of_the_same_agent_is_news() {
        let ask = |request: &str| {
            let question = Some(feed::Question { request: request.into(), generation: 1, text: "ls".into(), yes_or_no: true, ..Default::default() });
            agent(&feed::Agent { id: "a".into(), title: "T".into(), project: "p".into(), doing: Doing::Asking, since: Some(1), note: String::new(), question })
        };
        assert_eq!(ask("1").phase, Phase::Approval);
        assert_ne!(ask("1").run, ask("2").run);
    }
}
