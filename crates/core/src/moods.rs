//! Moods: one choice sets the look, how the computer works, and the windows. The same as `moodList.js` on Ubuntu.
//!
//! What the desktop looked like before the first mood is Everyday's look, and each keeps how the person left it.
use crate::config::Theme;
use crate::date::Date;
use crate::{rect, Rect};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// How the computer works in a mood.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pace {
    Calm,
    Even,
    Full,
}
/// What stays awake while it is on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Awake {
    Nothing,
    Computer,
    /// The screens too.
    Screens,
}
pub struct Mood {
    pub name: &'static str,
    pub note: &'static str,
    /// One of the pictures that come with Sheen; none for what was there before.
    picture: &'static str,
    dark: bool,
    accent: &'static str,
    pub pace: Pace,
    quiet: bool,
    pub awake: Awake,
}
const fn mood(name: &'static str, note: &'static str, look: (&'static str, bool, &'static str), pace: Pace, quiet: bool, awake: Awake) -> Mood {
    Mood { name, note, picture: look.0, dark: look.1, accent: look.2, pace, quiet, awake }
}
pub const MOODS: [Mood; 6] = [
    mood("Everyday", "Balanced, nothing held back", ("", true, ""), Pace::Even, false, Awake::Nothing),
    mood("Focus", "No messages", ("focus", true, "#7fc4ff"), Pace::Even, true, Awake::Nothing),
    mood("Full power", "All its speed, stays awake", ("power", true, "#b3a4ff"), Pace::Full, false, Awake::Computer),
    mood("Film", "No messages, the screen stays on", ("film", true, "#ff9fc0"), Pace::Even, true, Awake::Screens),
    mood("Present", "No messages, the screen stays on", ("present", false, "#7fc4ff"), Pace::Even, true, Awake::Screens),
    mood("Night", "No messages, saves power", ("night", true, "#ffc07a"), Pace::Calm, true, Awake::Nothing),
];

/// What is behind the windows: one picture for all screens, one for each by its name, or a plain colour.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub enum Ground {
    Colour,
    Picture(String),
    Pictures(Vec<(String, String)>),
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Look {
    /// One of Sheen's pictures, or else the person's own ground.
    pub picture: String,
    pub own: Option<Ground>,
    /// Whether programs are dark, and what Sheen itself is set to.
    pub dark: bool,
    pub theme: Theme,
    pub accent: String,
    pub quiet: bool,
}
/// Where a window is, in parts of its screen. A minimised one has no place.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place {
    pub app: String,
    pub screen: usize,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub full: bool,
}
impl Place {
    /// On a screen, in pixels.
    pub fn on(&self, s: Rect) -> Rect {
        rect((s.x + self.x * s.w).round(), (s.y + self.y * s.h).round(), (self.w * s.w).round(), (self.h * s.h).round())
    }
    fn sound(&self) -> bool {
        !self.app.is_empty() && [self.x, self.y, self.w, self.h].iter().all(|v| v.is_finite() && v.abs() <= 4.0) && self.w > 0.0 && self.h > 0.0
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Session {
    /// Local time in seconds.
    pub at: i64,
    /// The lowest first.
    pub places: Vec<Place>,
}

/// What is kept of the moods, in `moods.json`.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Moods {
    chosen: String,
    looks: BTreeMap<String, Look>,
    windows: BTreeMap<String, Vec<Place>>,
    /// The windows as they are in this session, and as the one before left them.
    pub last: Option<Session>,
    pub before: Option<Session>,
}
impl Moods {
    pub fn now(&self) -> &'static Mood {
        MOODS.iter().find(|m| m.name == self.chosen).unwrap_or(&MOODS[0])
    }
    /// Whether one was ever chosen. Until then Sheen changes nothing.
    pub fn used(&self) -> bool {
        !self.chosen.is_empty()
    }
    /// How it looks, or none while it has nothing of its own.
    pub fn look(&self, m: &Mood) -> Option<Look> {
        let first = || Look { picture: m.picture.into(), own: None, dark: m.dark, theme: if m.dark { Theme::Dark } else { Theme::Light }, accent: m.accent.into(), quiet: m.quiet };
        self.looks.get(m.name).cloned().or_else(|| (!m.picture.is_empty()).then(first))
    }
    /// Takes another. `look` is how the desktop is now, and stays with the mood that ends.
    pub fn choose(&mut self, m: &Mood, look: Look) {
        self.looks.insert(self.now().name.into(), look);
        self.chosen = m.name.into();
    }
    pub fn keep(&mut self, places: Vec<Place>) {
        self.windows.insert(self.now().name.into(), places);
    }
    pub fn windows(&self, m: &Mood) -> Vec<Place> {
        self.windows.get(m.name).into_iter().flatten().filter(|p| p.sound()).cloned().collect()
    }
    /// A new session has begun when somebody logged on after the windows were written down.
    pub fn begin(&mut self, logged_on: i64) {
        if self.last.as_ref().is_some_and(|l| l.at < logged_on) {
            self.before = self.last.take();
        }
        if let Some(b) = &mut self.before {
            b.places.retain(Place::sound);
        }
        self.before.take_if(|b| b.places.is_empty());
    }
}

/// Which of the open windows goes where.
#[derive(Debug, Default, PartialEq)]
pub struct Plan {
    /// A place, and the window that takes it.
    pub moves: Vec<(usize, isize)>,
    /// Places whose program has to open a window first.
    pub missing: Vec<usize>,
    pub others: Vec<isize>,
}
/// Each place takes the nearest window of its program. `open` is a window with its program and where it is.
pub fn pair(wanted: &[Place], open: &[(isize, &str, f32, f32)]) -> Plan {
    let mut left: Vec<_> = open.to_vec();
    let mut plan = Plan::default();
    for (n, p) in wanted.iter().enumerate() {
        let far = |w: &(isize, &str, f32, f32)| (w.2 - p.x).hypot(w.3 - p.y);
        let nearest = left.iter().enumerate().filter(|(_, w)| w.1 == p.app).min_by(|a, b| far(a.1).total_cmp(&far(b.1))).map(|(i, _)| i);
        match nearest {
            Some(i) => plan.moves.push((n, left.remove(i).0)),
            None => plan.missing.push(n),
        }
    }
    plan.others = left.iter().map(|w| w.0).collect();
    plan
}

/// How many days ago something was, both in local seconds.
pub fn days_ago(at: i64, now: i64) -> i64 {
    now.div_euclid(86400) - at.div_euclid(86400)
}
pub fn day_of(at: i64) -> Date {
    Date::from_days(at.div_euclid(86400))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn place(app: &str, x: f32) -> Place {
        Place { app: app.into(), screen: 0, x, y: 0.0, w: 0.5, h: 0.5, full: false }
    }
    fn own() -> Look {
        Look { picture: String::new(), own: Some(Ground::Picture("C:\\mine.jpg".into())), dark: false, theme: Theme::Auto, accent: "windows".into(), quiet: true }
    }
    #[test]
    fn what_was_there_before_comes_back_with_everyday() {
        let mut m = Moods::default();
        assert!(!m.used() && m.look(&MOODS[0]).is_none());
        m.choose(&MOODS[1], own());
        assert_eq!((m.now().name, m.look(&MOODS[0])), ("Focus", Some(own())));
        let mine = Look { accent: "#ff9fc0".into(), ..m.look(&MOODS[1]).unwrap() };
        m.choose(&MOODS[0], mine.clone());
        assert_eq!(m.look(&MOODS[1]), Some(mine), "a mood keeps how it was left");
    }
    #[test]
    fn the_nearest_window_of_a_program_moves() {
        let wanted = [place("term", 0.6), place("code", 0.2), place("web", 0.0)];
        let open = [(1, "term", 0.0, 0.0), (2, "term", 0.5, 0.0), (3, "code", 0.0, 0.0), (4, "files", 0.0, 0.0)];
        assert_eq!(pair(&wanted, &open), Plan { moves: vec![(0, 2), (1, 3)], missing: vec![2], others: vec![1, 4] });
    }
    #[test]
    fn windows_come_back_only_after_somebody_logged_on() {
        let mut m = Moods { last: Some(Session { at: 100, places: vec![place("a", 0.0), place("", 0.0)] }), ..Default::default() };
        m.begin(50);
        assert!(m.before.is_none() && m.last.is_some(), "Sheen started again in the same session");
        m.begin(200);
        assert_eq!(m.before.as_ref().map(|b| b.places.len()), Some(1));
        m.begin(200);
        assert!(m.before.is_some() && m.last.is_none());
    }
    #[test]
    fn places_fit_the_screen_they_are_on() {
        assert_eq!(place("a", 0.25).on(rect(1920.0, 0.0, 1920.0, 1080.0)), rect(2400.0, 0.0, 960.0, 540.0));
        assert_eq!([days_ago(86399, 86400), days_ago(86400, 86401)], [1, 0]);
    }
}
