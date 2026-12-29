//! Which programs' banners of Windows are switched off while the pill tells the same, and how to undo it.
//!
//! Kept in a file before anything is changed, so that it can be undone after a crash too. Whatever the user has
//! switched off stays off, and programs that call or wake somebody keep theirs: the pill has no button to answer.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// The clock, Teams and Phone Link, before their first alarm or call.
const LOUD: [&str; 3] = ["Microsoft.WindowsAlarms_8wekyb3d8bbwe!App", "MSTeams_8wekyb3d8bbwe!MSTeams", "Microsoft.YourPhone_8wekyb3d8bbwe!App"];

/// What Windows keeps for a program: nothing until somebody decides, 0 for no banners.
type Value = Option<u32>;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Banners {
    /// What was there before, by the id of the program.
    was: BTreeMap<String, Value>,
    /// Programs that have called or rung an alarm.
    loud: BTreeSet<String>,
}
impl Banners {
    /// The programs among `ids` whose banners are to be switched off now, given what is set for each.
    pub fn silence(&mut self, ids: impl IntoIterator<Item = String>, now: impl Fn(&str) -> Value) -> Vec<String> {
        let mut out = vec![];
        for id in ids {
            if id.is_empty() || LOUD.contains(&id.as_str()) || self.loud.contains(&id) || self.was.contains_key(&id) {
                continue;
            }
            let value = now(&id);
            if value != Some(0) {
                self.was.insert(id.clone(), value);
                out.push(id);
            }
        }
        out
    }
    /// This one calls or wakes somebody. Whether that is news.
    pub fn loud(&mut self, id: &str) -> bool {
        self.loud.insert(id.into())
    }
    /// What is to be set again, for `only` that program or for all. What the user has changed meanwhile is left as it is.
    pub fn give_back(&mut self, only: Option<&str>, now: impl Fn(&str) -> Value) -> Vec<(String, Value)> {
        let (back, rest) = std::mem::take(&mut self.was).into_iter().partition(|(id, _)| only.is_none_or(|o| o == id));
        self.was = rest;
        let back: BTreeMap<String, Value> = back;
        back.into_iter().filter(|(id, _)| now(id) == Some(0)).collect()
    }
    /// Whether anything is switched off by us.
    pub fn any(&self) -> bool {
        !self.was.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ids(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn what_was_there_comes_back() {
        let mut b = Banners::default();
        let before = |id: &str| (id == "Mail").then_some(1);
        assert_eq!(b.silence(ids(&["Mail", "Chat", ""]), before), ["Mail", "Chat"]);
        // Asked again, also after a restart, there is nothing left to do, and what was there is not forgotten.
        let mut b: Banners = serde_json::from_str(&serde_json::to_string(&b).unwrap()).unwrap();
        assert!(b.silence(ids(&["Mail", "Chat"]), |_| Some(0)).is_empty());
        assert_eq!(b.give_back(None, |_| Some(0)), [("Chat".to_string(), None), ("Mail".to_string(), Some(1))]);
        assert!(!b.any() && b.give_back(None, |_| Some(0)).is_empty());
    }
    #[test]
    fn what_the_user_decided_holds() {
        let mut b = Banners::default();
        assert!(b.silence(ids(&["Shop"]), |_| Some(0)).is_empty(), "switched off already");
        b.silence(ids(&["Mail"]), |_| None);
        assert!(b.give_back(None, |_| Some(1)).is_empty(), "switched on again in the settings of Windows");
    }
    #[test]
    fn calls_and_alarms_keep_their_buttons() {
        let mut b = Banners::default();
        assert!(b.silence(ids(&[LOUD[0], LOUD[1], LOUD[2]]), |_| None).is_empty());
        b.silence(ids(&["Phone", "Mail"]), |_| None);
        assert!(b.loud("Phone") && !b.loud("Phone"));
        assert_eq!(b.give_back(Some("Phone"), |_| Some(0)), [("Phone".to_string(), None)]);
        assert!(b.silence(ids(&["Phone"]), |_| None).is_empty() && b.any());
    }
}
