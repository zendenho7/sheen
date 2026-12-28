//! What the helper tells a dock, and what a dock asks of it: the one interface between them.
//!
//! Each [`News`] replaces the last one of its kind, so a dock keeps the newest of each and draws it.
//! On Linux both travel as lines of JSON. Times are Unix milliseconds.
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "from", rename_all = "snake_case")]
pub enum News {
    Starling(Starling),
    Perch(Perch),
    Roost(Roost),
    /// What came of something the dock asked, when it went wrong: a sentence to show.
    Failed {
        /// The [`Ask`] it is about, by its name there.
        ask: &'static str,
        text: String,
    },
}

/// Whether a program can be asked.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Link {
    /// Nobody let the dock in yet, or it was removed there. Only for Starling.
    Unpaired,
    #[default]
    Connecting,
    Up,
    /// It does not answer. The helper goes on trying.
    Away,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Starling {
    pub link: Link,
    /// The name of its machine.
    pub machine: String,
    /// Those a person may want to see: who asks first, then who works, then who is done.
    pub agents: Vec<Agent>,
    pub asking: usize,
    pub working: usize,
    /// Sessions with a result that nobody has read.
    pub done: usize,
    pub limits: Vec<Account>,
    pub today: Option<Today>,
    /// Where a new session can begin: the folders of the newest ones, at most [`MOST_FOLDERS`].
    pub folders: Vec<Folder>,
}
pub const MOST_FOLDERS: usize = 6;

/// A folder with sessions, and what the newest of them was begun with.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Folder {
    pub path: String,
    pub name: String,
    /// In Starling's words. Nothing where Starling chooses.
    #[serde(default)]
    pub agent: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub thinking: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Doing {
    Asking,
    Working,
    Done,
    /// It went away in the middle, or its last turn failed.
    Broken,
}

/// A session with an agent.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Agent {
    pub id: String,
    pub title: String,
    /// The last part of its folder.
    pub project: String,
    pub doing: Doing,
    /// Since when it does that.
    pub since: Option<i64>,
    /// What it works on right now, or how its result begins. Can be empty.
    pub note: String,
    pub question: Option<Question>,
}

/// What an agent waits for.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Question {
    pub request: String,
    /// Which opening of the agent asked. It goes back with the answer.
    pub generation: u64,
    pub text: String,
    /// It can be answered with yes or no.
    pub yes_or_no: bool,
    /// It is answered with one of these, word for word.
    pub options: Vec<String>,
    /// It is answered in one's own words. What is neither of the three is answered in Starling.
    pub words: bool,
    /// The end of `text` is missing, so a person can't see all of what they would allow.
    pub cut: bool,
}

impl Question {
    /// Whether it can be allowed right in the dock: only when a person can read all of it there.
    /// The GNOME extension has the same rule in `figures.js`.
    pub fn can_allow(&self) -> bool {
        self.yes_or_no && self.readable()
    }
    /// Whether its options can stand in the dock: a few short ones, under a question that can be read in full.
    pub fn can_pick(&self) -> bool {
        !self.options.is_empty() && self.options.len() <= MOST_OPTIONS && self.options.iter().all(|o| o.chars().count() <= 60) && self.readable()
    }
    /// Whether one can write back. A no with a reason is always safe; anything else is written to what can be read.
    pub fn can_write(&self) -> bool {
        self.yes_or_no || (self.words || !self.options.is_empty()) && self.readable()
    }
    /// What one's own words mean as an answer to it.
    pub fn written(&self, text: &str) -> Reply {
        let text = text.trim().chars().take(MOST_WORDS).collect();
        match () {
            () if self.yes_or_no => Reply::No { text },
            () if self.words => Reply::Text { text },
            () => Reply::Instead { text },
        }
    }
    fn readable(&self) -> bool {
        !self.cut && self.text.chars().count() <= 600 && self.text.lines().count() <= 12
    }
}
pub const MOST_OPTIONS: usize = 6;
const MOST_WORDS: usize = 4000;

/// An answer to an agent.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "say", rename_all = "snake_case")]
pub enum Reply {
    Yes,
    /// The agent is told `text`, if there is any, as the reason or as what to do instead.
    No {
        #[serde(default)]
        text: String,
    },
    /// One of its options.
    Choice {
        option: String,
    },
    /// To a question that wants words.
    Text {
        text: String,
    },
    /// Words to a question with options: none of them is chosen, and the agent goes on with this.
    Instead {
        text: String,
    },
}

/// What is left of one account.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Account {
    pub name: String,
    pub service: String,
    /// Why it can't be used now, in a word or two. Empty when it can.
    pub trouble: String,
    pub windows: Vec<Window>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Window {
    pub name: String,
    /// Per cent, or nothing when the service did not say.
    pub used: Option<f64>,
    pub resets: Option<i64>,
}

/// What went through Starling's proxy today.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Today {
    pub requests: u64,
    /// At list prices, in US dollars. Nothing when no price is known.
    pub dollars: Option<f64>,
    /// Nothing until they were counted.
    pub tokens: Option<u64>,
    /// Tokens of each hour so far, the first for midnight.
    pub hours: Vec<u64>,
    /// The models with the most tokens, at most [`TOP_MODELS`].
    pub models: Vec<Model>,
}
pub const TOP_MODELS: usize = 3;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Model {
    pub name: String,
    pub tokens: u64,
}

/// Perch Studios, which runs models on this computer.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Perch {
    pub link: Link,
    pub models: Vec<Served>,
    /// Tokens written each second, over all models.
    pub speed: f64,
    pub cards: Vec<Card>,
    /// Models on their way to this computer. Told also while the dock is hidden.
    pub downloads: Vec<Download>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Download {
    pub id: String,
    pub name: String,
    /// Bytes.
    pub got: u64,
    pub size: u64,
    /// Seconds it still takes, when that is known.
    pub left: Option<u64>,
    /// All of it is here and is being compared with what it should be.
    pub checking: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Serving {
    Off,
    /// It waits for memory, or loads.
    Starting,
    Ready,
    Stopping,
    Failed,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Served {
    pub id: String,
    pub name: String,
    pub state: Serving,
    pub answering: bool,
}

/// A graphics card.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Card {
    pub name: String,
    pub used: u64,
    pub total: u64,
    pub celsius: Option<f64>,
    pub watts: Option<f64>,
}

/// Roost, which looks after this computer.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Roost {
    pub link: Link,
    pub modes: Vec<Mode>,
    /// Per cent of the processor.
    pub load: f64,
    pub celsius: f64,
    /// Megabytes.
    pub memory: f64,
    pub memory_total: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Mode {
    pub name: String,
    pub about: String,
    pub on: bool,
}

/// What a dock asks for.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "ask", rename_all = "snake_case")]
pub enum Ask {
    /// The dock can be seen now, or no longer. Perch and Roost are only asked while it can.
    Look { on: bool },
    /// Let this dock in at a Starling: with the link or code from `starlingd pair`, or with nothing at the one on
    /// this computer.
    Pair {
        #[serde(default)]
        link: String,
    },
    /// Answer what an agent asked.
    Answer { agent: String, request: String, generation: u64, reply: Reply },
    /// Begin a session in a folder, as the newest one there was begun. It asks before it runs a command or changes a file.
    Begin { folder: Folder, task: String },
    /// Open Starling: at this session, or where it opens by itself when there is none.
    Open {
        #[serde(default)]
        agent: String,
    },
    /// Start or stop a model in Perch.
    Serve { model: String, on: bool },
    /// Switch this computer to one of Roost's modes.
    Mode { name: String },
}

impl Ask {
    pub(crate) fn name(&self) -> &'static str {
        match self {
            Self::Look { .. } => "look",
            Self::Pair { .. } => "pair",
            Self::Answer { .. } => "answer",
            Self::Begin { .. } => "begin",
            Self::Open { .. } => "open",
            Self::Serve { .. } => "serve",
            Self::Mode { .. } => "mode",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_can_be_read_in_full_is_allowed_in_the_dock() {
        let ask = |text: &str, yes_or_no, cut| Question { request: "r".into(), generation: 1, text: text.into(), yes_or_no, cut, ..Default::default() }.can_allow();
        assert!(ask("cargo test", true, false) && ask(&"é".repeat(600), true, false));
        assert!(!ask("Which one?", false, false) && !ask("cargo test", true, true));
        assert!(!ask(&"a".repeat(601), true, false) && !ask(&"a\n".repeat(13), true, false));
    }

    #[test]
    fn own_words_are_an_answer_of_the_kind_that_was_asked_for() {
        let run = Question { yes_or_no: true, cut: true, ..Default::default() };
        assert!(run.can_write() && !run.can_allow());
        assert_eq!(run.written(" only the fast ones "), Reply::No { text: "only the fast ones".into() });
        let pick = Question { options: vec!["a".into(), "b".into()], ..Default::default() };
        assert!(pick.can_pick() && pick.can_write());
        assert_eq!(pick.written("both"), Reply::Instead { text: "both".into() });
        assert_eq!(Question { words: true, ..Default::default() }.written("blue"), Reply::Text { text: "blue".into() });
        assert!(!Question::default().can_write() && !Question { options: vec!["x".repeat(61)], ..Default::default() }.can_pick());
    }
}
