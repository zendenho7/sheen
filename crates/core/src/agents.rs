//! What agents are doing, and which of it is worth telling.
use crate::config::Agents;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// Stopped by the user, or never started.
    Idle,
    Working,
    /// It has asked something.
    Question,
    /// It wants to do something it may not do by itself.
    Approval,
    Done,
    Failed,
}
impl Phase {
    /// Nothing happens until the user does something.
    pub fn waits(self) -> bool {
        matches!(self, Phase::Question | Phase::Approval)
    }
    pub fn wanted(self, by: Agents) -> bool {
        match by {
            Agents::Off => false,
            Agents::Needed => self.waits() || self == Phase::Failed,
            Agents::All => self.waits() || matches!(self, Phase::Failed | Phase::Done),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Agent {
    pub id: String,
    pub title: String,
    pub project: String,
    pub run: String,
    pub phase: Phase,
}

/// What the user may want to hear about since the last look. A thread seen for the first time is no news:
/// it has only been renamed or opened again.
pub fn news<'a>(was: &[Agent], now: &'a [Agent]) -> Vec<&'a Agent> {
    now.iter()
        .filter(|a| {
            let before = was.iter().find(|b| b.id == a.id);
            match a.phase {
                Phase::Idle | Phase::Working => false,
                Phase::Question | Phase::Approval => before.is_none_or(|b| b.phase != a.phase),
                Phase::Done | Phase::Failed => before.is_some_and(|b| b.run != a.run || b.phase == Phase::Working || b.phase.waits()),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_changes_are_news() {
        let v = |phase, run: &str| [Agent { id: "a".into(), title: "a".into(), project: String::new(), run: run.into(), phase }];
        let phases = |was: &[Agent], now: &[Agent]| news(was, now).iter().map(|a| a.phase).collect::<Vec<_>>();
        assert_eq!(phases(&v(Phase::Working, "1"), &v(Phase::Done, "1")), [Phase::Done]);
        assert_eq!(phases(&v(Phase::Done, "1"), &v(Phase::Done, "2")), [Phase::Done], "it was over before the next look");
        assert_eq!(phases(&v(Phase::Done, "1"), &v(Phase::Done, "1")), []);
        assert_eq!(phases(&[], &v(Phase::Done, "1")), []);
        assert_eq!(phases(&v(Phase::Working, "1"), &v(Phase::Idle, "1")), []);
        assert_eq!(phases(&v(Phase::Working, "1"), &v(Phase::Question, "1")), [Phase::Question]);
        assert_eq!(phases(&v(Phase::Question, "1"), &v(Phase::Question, "1")), []);
        assert!(!Phase::Done.wanted(Agents::Needed) && Phase::Done.wanted(Agents::All) && !Phase::Question.wanted(Agents::Off));
    }
}
