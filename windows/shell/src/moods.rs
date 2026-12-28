//! Moods on this desktop: the wallpaper and theme of Windows, how the computer works, and where the windows go. No
//! window is ever closed. What a mood is made of stands in `sheen_core::moods`; the panel is `views/moods.rs`.
use crate::app::{App, Tick};
use crate::jobs::{Link, Msg};
use crate::state::*;
use crate::views::topic;
use sheen_core::config::Theme;
use sheen_core::i18n::tr;
use sheen_core::moods::{pair, Awake, Ground, Look, Mood, Pace, Place, Session, MOODS};
use sheen_core::{rect, Rect};
use sheen_platform::image::Pixels;
use sheen_platform::util::{self, Monitor};
use sheen_platform::{power, wallpaper, wins};
use std::collections::HashSet;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// How long the windows rest before they are written down, in milliseconds. At the end of a session they close one by one.
const RESTS: u64 = 20_000;
/// How long a program may take to show its window, and when its place is given to it again, in case it has a mind of its own.
const COMES: Duration = Duration::from_secs(30);
const AGAIN: u64 = 700;
/// How long Windows may take to put a look on.
const WEARS: Duration = Duration::from_secs(5);
static TURN: AtomicU32 = AtomicU32::new(0);
static WEARING: Mutex<()> = Mutex::new(());
/// The small pictures of the panel.
const SMALL: (u32, u32) = (660, 356);

/// The pictures that come with Sheen.
fn drawn(name: &str) -> Option<&'static [u8]> {
    Some(match name {
        "focus" => include_bytes!("../../../design/wallpapers/moods/focus.jpg"),
        "power" => include_bytes!("../../../design/wallpapers/moods/power.jpg"),
        "film" => include_bytes!("../../../design/wallpapers/moods/film.jpg"),
        "present" => include_bytes!("../../../design/wallpapers/moods/present.jpg"),
        "night" => include_bytes!("../../../design/wallpapers/moods/night.jpg"),
        _ => return None,
    })
}
fn kept(name: &str) -> std::path::PathBuf {
    util::data_dir().join("looks").join(format!("{name}.jpg"))
}
/// The small picture of a look. Slow.
pub fn small(l: &Look) -> Option<Pixels> {
    let picture = match (drawn(&l.picture), &l.own) {
        (Some(b), _) => wallpaper::Picture::Drawn(b),
        (_, Some(Ground::Picture(p))) => wallpaper::Picture::File(p.clone()),
        (_, Some(Ground::Pictures(all))) => wallpaper::Picture::File(all.first()?.1.clone()),
        _ => return None,
    };
    Some(wallpaper::pixels(&picture, SMALL.0, SMALL.1))
}
pub fn pictures(link: &Link, looks: Vec<(String, Look)>) {
    let link = link.clone();
    util::thread("moods", move || {
        for (key, look) in looks {
            if let Some(p) = small(&look) {
                link.send(Msg::MoodPicture(key, p));
            }
        }
    });
}

/// Windows that are to come, and those that came just now.
#[derive(Default)]
pub struct Coming {
    places: Vec<Place>,
    until: Option<Instant>,
    placed: Vec<(isize, Place)>,
}

fn area(m: &Monitor) -> Rect {
    rect(m.x as f32, m.y as f32, m.w as f32, m.h as f32)
}
fn put(h: isize, p: &Place, screens: &[Monitor]) {
    if let Some(m) = screens.get(p.screen).or(screens.iter().find(|m| m.primary)) {
        wins::put(h, p.on(area(m)), p.full);
    }
}

/// What a mood keeps of the desktop as it is: the name of one of Sheen's pictures, or the person's own.
fn ground_now() -> (String, Option<Ground>) {
    match wallpaper::ground() {
        Some(Ground::Picture(p)) => match drawn_name(&p) {
            Some(name) => (name, None),
            None => (String::new(), Some(Ground::Picture(safe(p)))),
        },
        g => (String::new(), g),
    }
}
/// Windows shows a picture on after its file is gone, from a copy that the next one replaces. So that is copied.
fn safe(path: String) -> String {
    if std::path::Path::new(&path).is_file() {
        return path;
    }
    let to = util::data_dir().join("looks").join("own.jpg");
    let copied = wallpaper::copy_of_windows().is_some_and(|from| {
        let _ = std::fs::create_dir_all(util::data_dir().join("looks"));
        std::fs::copy(from, &to).is_ok()
    });
    if copied {
        to.to_string_lossy().into_owned()
    } else {
        path
    }
}
/// The name of one of Sheen's pictures by the path it was put at.
fn drawn_name(path: &str) -> Option<String> {
    let name = std::path::Path::new(path).file_stem()?.to_str()?;
    (drawn(name).is_some() && kept(name).as_os_str().eq_ignore_ascii_case(path)).then(|| name.to_string())
}
/// Puts it behind the windows. Slow.
fn hang(look: &Look) {
    let ground = match drawn(&look.picture) {
        Some(b) => {
            let path = kept(&look.picture);
            if !path.is_file() && sheen_core::store::write_atomic(&path, b).is_err() {
                return;
            }
            Some(Ground::Picture(path.to_string_lossy().into_owned()))
        }
        None => look.own.clone(),
    };
    if let Some(g) = ground {
        let _ = wallpaper::put(&g);
    }
}

impl State {
    /// Whether a mood is dark, and its accent.
    pub fn mood_face(&self, m: &Mood) -> (bool, String) {
        let look = if m.name == self.moods.now().name { None } else { self.moods.look(m) };
        let (theme, dark, accent) = look.map_or((self.cfg.look.theme, self.look.dark, self.cfg.look.accent.clone()), |l| (l.theme, l.dark, l.accent));
        (theme == Theme::Dark || theme == Theme::Auto && dark, accent)
    }
}

impl App {
    /// After the start: what the session before left, and what the mood keeps awake.
    pub fn begin_moods(&mut self) {
        self.st.moods.begin(util::logged_on());
        if self.st.moods.used() {
            self.keep_awake();
        }
    }
    /// How the desktop looks now. A look that was put on just now may not be there yet, so it is taken as given.
    fn look_now(&self) -> Look {
        let (st, worn) = (&self.st, self.worn.as_ref().filter(|(_, at)| at.elapsed() < WEARS).map(|(l, _)| l));
        let (picture, own) = worn.map_or_else(ground_now, |l| (l.picture.clone(), l.own.clone()));
        Look { picture, own, dark: worn.map_or(st.look.dark, |l| l.dark), theme: st.cfg.look.theme, accent: st.cfg.look.accent.clone(), quiet: st.cfg.alerts.do_not_disturb }
    }
    pub fn open_moods(&mut self) {
        let now = self.st.moods.now().name;
        let look = |m: &Mood| if m.name == now { None } else { self.st.moods.look(m) }.unwrap_or_else(|| self.look_now());
        let looks = MOODS.iter().map(|m| (m.name.to_string(), look(m))).collect();
        self.st.now = util::local_now();
        pictures(&self.link, looks);
    }
    pub fn choose_mood(&mut self, n: usize) {
        let Some(m) = MOODS.get(n) else { return };
        self.close(true);
        let now = self.look_now();
        self.st.moods.choose(m, now.clone());
        let look = self.st.moods.look(m).unwrap_or(now);
        let bring = self.st.cfg.look.moods;
        self.set(|c| {
            c.alerts.do_not_disturb = look.quiet;
            if bring {
                (c.look.theme, c.look.accent) = (look.theme, look.accent.clone());
            }
        });
        if bring {
            self.wear(look);
        }
        if self.st.mode.is_some() {
            let mode = match m.pace {
                Pace::Calm => power::Mode::Efficiency,
                Pace::Even => power::Mode::Balanced,
                Pace::Full => power::Mode::Performance,
            };
            self.st.mode = Some(mode);
            let _ = self.to.power.send(power::Pick::Mode(mode));
        }
        self.keep_awake();
        let places = self.st.moods.windows(m);
        if !places.is_empty() {
            self.bring(&places);
        }
        let apps = self.names_of(&places);
        self.say(tr(m.name), if apps.is_empty() { tr(m.note) } else { &apps });
        self.keep_moods();
    }
    /// The windows as they are now, for the mood that is on.
    pub fn keep_windows(&mut self) {
        self.close(true);
        let places = self.places();
        let (name, apps) = (tr(self.st.moods.now().name), self.names_of(&places));
        self.st.moods.keep(places);
        self.say(name, if apps.is_empty() { tr("Leaves your windows alone") } else { &apps });
        self.keep_moods();
    }
    pub fn bring_back(&mut self) {
        self.close(true);
        if let Some(s) = self.st.moods.before.take() {
            self.bring(&s.places);
            let apps = self.names_of(&s.places);
            self.say(tr("Your windows are back"), &apps);
            self.keep_moods();
        }
    }
    /// Something moved, opened or closed.
    pub fn windows_moved(&mut self) {
        self.later(Tick::Rests, RESTS);
    }
    pub fn windows_rest(&mut self) {
        let places = self.places();
        // None at all is no arrangement: the session is about to end.
        let known = self.st.moods.last.as_ref().is_some_and(|l| l.places == places);
        if !places.is_empty() && !known {
            self.st.moods.last = Some(Session { at: util::local_now(), places });
            self.keep_moods();
        }
    }
    /// A window that was waited for has come: it gets its place, and the next one is opened.
    pub fn windows_came(&mut self, new: &[(isize, String)]) {
        if self.coming.until.is_none_or(|t| t < Instant::now()) {
            return;
        }
        let screens = util::monitors();
        for (h, app) in new {
            let Some(n) = self.coming.places.iter().position(|p| p.app == *app) else { continue };
            let p = self.coming.places.remove(n);
            put(*h, &p, &screens);
            self.coming.placed.push((*h, p));
            self.later(Tick::Placed, AGAIN);
            if self.coming.places.iter().any(|p| p.app == *app) {
                self.launch(app.clone(), false);
            }
        }
        if self.coming.places.is_empty() {
            self.coming.until = None;
        }
    }
    pub fn place_again(&mut self) {
        let screens = util::monitors();
        for (h, p) in std::mem::take(&mut self.coming.placed) {
            put(h, &p, &screens);
        }
    }

    fn keep_moods(&mut self) {
        self.unsaved.moods = true;
        self.after(Tick::Save, 400);
        self.dirty |= topic::VIEW | topic::POWER;
    }
    fn keep_awake(&self) {
        let a = self.st.moods.now().awake;
        power::awake(a != Awake::Nothing, a == Awake::Screens);
    }
    fn wear(&mut self, look: Look) {
        self.worn = Some((look.clone(), Instant::now()));
        let turn = TURN.fetch_add(1, Relaxed) + 1;
        util::thread("mood", move || {
            // One after the other, and of several that wait only the newest.
            let _one = WEARING.lock();
            if TURN.load(Relaxed) != turn {
                return;
            }
            if ground_now() != (look.picture.clone(), look.own.clone()) {
                hang(&look);
            }
            if util::system_look().dark != look.dark {
                util::set_dark(look.dark);
            }
        });
    }
    /// Where the windows are that can be seen, the lowest first.
    fn places(&self) -> Vec<Place> {
        let (st, screens) = (&self.st, util::monitors());
        let place = |w: &wins::Win| {
            let (r, full) = wins::seen(w.hwnd)?;
            let screen = screens.iter().position(|m| m.id == w.monitor)?;
            let s = area(&screens[screen]);
            Some(Place { app: st.owner.get(&w.hwnd)?.clone(), screen, x: (r.x - s.x) / s.w, y: (r.y - s.y) / s.h, w: r.w / s.w, h: r.h / s.h, full })
        };
        st.wins.iter().rev().filter(|w| !w.minimized).filter_map(place).collect()
    }
    fn bring(&mut self, places: &[Place]) {
        self.windows();
        let screens = util::monitors();
        let at = |w: &wins::Win| {
            let s = screens.iter().find(|m| m.id == w.monitor).map(area)?;
            wins::seen(w.hwnd).map(|(r, _)| ((r.x - s.x) / s.w, (r.y - s.y) / s.h))
        };
        let open: Vec<(isize, String, f32, f32)> = self
            .st
            .wins
            .iter()
            .filter_map(|w| {
                let (x, y) = at(w).unwrap_or((9.0, 9.0));
                Some((w.hwnd, self.st.owner.get(&w.hwnd)?.clone(), x, y))
            })
            .collect();
        let plan = pair(places, &open.iter().map(|(h, a, x, y)| (*h, a.as_str(), *x, *y)).collect::<Vec<_>>());
        for h in &plan.others {
            if self.st.wins.iter().any(|w| w.hwnd == *h && !w.minimized) {
                wins::minimize(*h);
            }
        }
        for (n, h) in &plan.moves {
            put(*h, &places[*n], &screens);
            wins::raise(*h);
        }
        let missing: Vec<Place> = plan.missing.iter().map(|n| places[*n].clone()).collect();
        if let Some((_, h)) = plan.moves.last().filter(|_| missing.is_empty()) {
            wins::activate(*h);
        }
        let apps: HashSet<String> = missing.iter().map(|p| p.app.clone()).collect();
        self.coming = Coming { until: (!missing.is_empty()).then(|| Instant::now() + COMES), places: missing, placed: vec![] };
        apps.into_iter().for_each(|a| self.launch(a, false));
    }
    fn names_of(&self, places: &[Place]) -> String {
        let mut names: Vec<String> = vec![];
        for p in places {
            let n = self.st.app_name(&p.app);
            if !names.contains(&n) {
                names.push(n);
            }
        }
        names.join(", ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_mood_has_a_picture_or_the_persons_own() {
        for m in &MOODS[1..] {
            let look = sheen_core::moods::Moods::default().look(m).unwrap();
            assert!(small(&look).is_some_and(|p| (p.w, p.h) == SMALL), "{}", m.name);
            assert_eq!(drawn_name(&kept(&look.picture).to_string_lossy()), Some(look.picture));
        }
        assert_eq!(drawn_name("C:\\Pictures\\focus.jpg"), None);
    }
}
