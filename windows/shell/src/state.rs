//! Everything the interface can show, and everything it can ask for.
use sheen_compose::Bitmap;
use sheen_core::agents::{Agent, Phase};
use sheen_core::color::{Color, Palette};
use sheen_core::config::{Agents, AppsOn, Config, Island};
use sheen_core::date::{minutes, Date};
use sheen_core::edit::TextBox;
use sheen_core::feeds::{Town, Weather};
use sheen_core::ics::Event;
use sheen_core::release::{Release, Version};
use sheen_core::stash::{Sort, Stash};
use sheen_core::store::{OwnEvent, ScreenTime, Todo};
use sheen_core::tasks::Task;
use sheen_core::usage::Plan;
use sheen_helper::feed::{Ask, Link, Starling};
use sheen_platform as os;
use sheen_platform::image::Pixels;
use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Something that can be shown in a piece of glass.
#[derive(Clone, Debug, PartialEq)]
pub enum What {
    Island(Island),
    Home,
    /// The timer, to be set or turned.
    Dial,
    /// What a browser is getting.
    Loads,
    Moods,
    Start,
    Code,
    /// What was copied, to choose from.
    Clips,
    /// The same as a short list, while something is dragged onto the island.
    Shelf,
    /// The screenshot that was just taken.
    Shot,
    /// A new version, and what is new in it.
    Update,
    Switcher,
    Quick(Quick),
    Widget(Island),
    Weather,
    /// The windows of one app.
    Windows(String),
    /// One of them, taken from there by the pointer.
    Carried(isize),
    Menu(Menu),
    Tip(String),
    /// How loud an app is, in the place of its name.
    Level(String),
    Settings(Page),
    Welcome(u8),
}

/// How long the pill keeps a song that was paused.
const PAUSED: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Quick {
    Main,
    Tray,
    Wifi,
    Bluetooth,
    Sound,
    Power,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Menu {
    App(String),
    StartApp(String),
    /// Asks first: many uninstallers do not.
    Uninstall(String),
    File(String),
    Bar,
    Power,
    /// The languages to choose from.
    Language,
    Stash(u64),
    /// A program that may have nothing but its icon in the notification area.
    Tray(Option<u32>, String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Page {
    General,
    Look,
    Bar,
    Island,
    Search,
    Keys,
    Starling,
    Privacy,
    About,
}
impl Page {
    pub const ALL: [Page; 9] = [Page::General, Page::Look, Page::Bar, Page::Island, Page::Search, Page::Keys, Page::Starling, Page::Privacy, Page::About];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Field {
    Search,
    Todo,
    WifiPassword,
    Town,
    Github,
    Calendar,
    /// A file or address with limits.
    Limits,
    /// A link or code to pair with Starling.
    Pair,
    Name,
    Font,
    Filter,
    /// The search in what was copied.
    Clips,
    /// One's own words to an agent. Each question has a field of its own, so nothing goes to another one.
    Reply(u64),
}
impl Field {
    pub fn reply(request: &str) -> Field {
        use std::hash::{DefaultHasher, Hash, Hasher};
        let mut h = DefaultHasher::new();
        request.hash(&mut h);
        Field::Reply(h.finish())
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Slide {
    Volume,
    Brightness(isize),
    App(String),
    Seek,
    Tint,
    IconSize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Session {
    Lock,
    Sleep,
    SignOut,
    Restart,
    ShutDown,
}

/// A change to the settings.
pub type Change = Rc<dyn Fn(&mut Config)>;

/// What happens when something is clicked.
#[derive(Clone)]
pub enum Act {
    None,
    Open(What),
    Toggle(What),
    Close,
    App(String),
    Windows(String),
    Launch(String),
    Admin(String),
    NewWindow(String),
    Pin(String),
    Unpin(String),
    StartPin(String, bool),
    Uninstall(String),
    HideApp(String),
    ChooseIcon(String),
    ResetIcon(String),
    CloseApp(String),
    EndTask(String),
    EndProcess(u32),
    Window(isize),
    ShowDesktop,
    CloseWindow(isize),
    Media(os::media::Cmd),
    Timer(i64),
    Focus,
    TimerPause,
    TimerStop,
    /// Takes the dial, and begins with what it stands at.
    Dial,
    DialDone,
    /// Copy it and put it where the user was writing.
    Paste(u64),
    StashCopy(u64),
    StashPin(u64),
    StashDelete(u64),
    StashClear,
    Sort(Sort),
    /// Draw on a picture.
    Edit(String),
    TodoDone(usize),
    TodoDelete(usize),
    NoteOpen(u32),
    NoteDismiss(u32),
    NotesClear,
    CopyCode,
    Day(Date),
    EventDelete(usize),
    Field(Field),
    Submit(Field),
    Slide(Slide),
    Result(usize),
    Session(Session),
    Wifi(bool),
    RefreshWifi,
    Bluetooth(bool),
    /// Connect a Bluetooth device, or let it go.
    Link(u128, bool),
    Connect(String, bool),
    Disconnect,
    Output(String),
    Mixer,
    Mute,
    MuteApp(String, bool),
    Mode(os::power::Mode),
    Plan(u128),
    Tray(usize),
    TrayMenu(usize),
    Wallpaper(String),
    /// One of the moods, by its place.
    Mood(usize),
    KeepWindows,
    BringBack,
    ScreenDay(i64),
    Url(String),
    Reveal(String),
    Copy(String),
    Town(Town),
    Set(Change),
    Autostart(bool),
    Install,
    /// Ask for a new version now.
    LookForUpdate,
    Update,
    ColorPicker,
    /// Something for Starling to do.
    Ask(Ask),
    Quit,
    RestartExplorer,
}

#[derive(Clone, Debug, PartialEq)]
pub enum IconRef {
    Glyph(char),
    App(String),
    File(String),
}

#[derive(Clone)]
pub struct Hit {
    pub title: String,
    pub sub: String,
    pub icon: IconRef,
    pub act: Act,
    pub kind: &'static str,
    /// Further things to do: glyph, name, action.
    pub more: Vec<(char, &'static str, Act)>,
    pub score: i32,
}

#[derive(Clone, Debug)]
pub struct Timer {
    pub total: i64,
    pub ends: Instant,
    pub paused: Option<Duration>,
    pub focus: bool,
}
impl Timer {
    pub fn left(&self) -> Duration {
        self.paused.unwrap_or_else(|| self.ends.saturating_duration_since(Instant::now()))
    }
}

/// Something the pill says for a few seconds.
#[derive(Clone, Debug)]
pub struct Toast {
    pub note: os::notify::Note,
    /// How many lines its words take, 0 to 2.
    pub lines: usize,
    pub until: Instant,
    /// Where a click leads.
    pub to: To,
}
#[derive(Clone, Debug, PartialEq)]
pub enum To {
    /// Whoever sent it.
    Sender,
    Update,
    Agents,
    /// The folder of this file.
    Folder(String),
}

/// What is known about new versions.
#[derive(Clone, Debug, Default)]
pub struct Update {
    /// The newest one, which may be the one that is running.
    pub release: Option<Release>,
    pub stage: Stage,
    /// When GitHub answered last, in local time.
    pub looked: Option<i64>,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub enum Stage {
    #[default]
    Rest,
    Looking,
    Fetching(f32),
    /// In place; this copy is about to end.
    Ready,
    Failed(String),
}
impl Update {
    /// A version newer than this one.
    pub fn newer(&self) -> Option<&Release> {
        self.release.as_ref().filter(|r| r.version > Version::own())
    }
    pub fn busy(&self) -> bool {
        matches!(self.stage, Stage::Fetching(_) | Stage::Ready)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Code {
    pub digits: String,
    pub from: String,
    pub copied: bool,
    pub until: Instant,
}

/// A screenshot the pill has on offer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shot {
    pub id: u64,
    pub until: Instant,
    /// Its picture is still on the way there.
    pub away: bool,
}

/// A command that `sheen run` started in a terminal and that has not ended.
#[derive(Clone, Debug, PartialEq)]
pub struct Running {
    pub name: String,
    /// Local time in seconds.
    pub began: i64,
}

/// What the pill is showing while closed; the first that applies.
#[derive(Clone, Debug, PartialEq)]
pub enum Pill {
    /// Agents that wait or work.
    Agents,
    /// Somebody listens or watches.
    InUse,
    Runs,
    /// Only ever in the bubble.
    Loads,
    Volume,
    Toast,
    Shot,
    Code,
    Timer,
    Media,
    /// When it starts, and its title.
    Next(i64, String),
    Idle,
}

pub struct State {
    pub cfg: Config,
    pub look: os::util::SystemLook,
    pub pal: Palette,
    /// The colours of the island at the top, and of what it grows into.
    pub isle: Palette,
    /// Taken from the wallpaper.
    pub accent: Color,
    /// Local time in seconds.
    pub now: i64,
    pub user: String,

    pub apps: Vec<os::apps::App>,
    pub wins: Vec<os::wins::Win>,
    /// Window → app id.
    pub owner: HashMap<isize, String>,
    pub names: HashMap<String, String>,
    pub active: isize,
    pub attention: HashSet<isize>,
    pub tasks: Vec<Task>,
    pub order: Vec<String>,
    pub taskbar_pins: Vec<String>,
    /// The same pins as Windows keeps them.
    pub shortcuts: Vec<sheen_core::tasks::Shortcut>,
    pub icons: RefCell<HashMap<String, Option<Rc<Bitmap>>>>,
    pub wanted: RefCell<HashSet<String>>,

    pub track: Option<os::media::Track>,
    pub players: Vec<os::media::Player>,
    pub cover: Option<(Arc<Pixels>, Rc<Bitmap>, Option<Color>)>,
    pub levels: [f32; os::audio::BANDS],
    pub sound: os::audio::Sound,
    pub mixer: bool,
    pub net: os::net::Net,
    pub battery: Option<os::power::Battery>,
    pub screens: Vec<os::power::Screen>,
    pub mode: Option<os::power::Mode>,
    pub plans: Vec<os::power::Plan>,
    pub in_use: os::privacy::InUse,
    /// The oldest first.
    pub runs: Vec<Running>,
    pub loads: Vec<os::downloads::Download>,

    pub stats: os::stats::Stats,
    pub cpu: VecDeque<f32>,
    pub traffic: VecDeque<(f32, f32)>,
    pub top: Vec<os::stats::Process>,

    pub notes: Vec<os::notify::Note>,
    pub notes_denied: bool,
    /// Notifications that were there when their app was in front.
    pub seen: HashSet<u32>,
    /// The numbers programs put on their own icons.
    pub badges: Vec<(String, u32)>,
    /// The pictures they lay over their taskbar buttons, by window, with what they say about them.
    pub marks: HashMap<isize, (String, Rc<Bitmap>)>,
    pub toast: Option<Toast>,
    /// Once they are known.
    pub agents: Option<Vec<Agent>>,
    /// The newest that Starling said, and the question the user has just answered.
    pub starling: Starling,
    pub answered: String,
    pub code: Option<Code>,
    pub shot: Option<Shot>,
    pub volume_until: Option<Instant>,
    pub tray: Vec<os::tray::Icon>,

    pub weather: Option<Weather>,
    pub towns: Vec<Town>,
    pub events: Vec<Event>,
    pub own: Vec<OwnEvent>,
    pub todos: Vec<Todo>,
    pub stash: Stash,
    pub screen: ScreenTime,
    pub accounts: Vec<Plan>,
    /// Those of them that come from the sources in the settings; the rest is Starling's.
    pub own_accounts: Vec<Plan>,
    /// How many accounts each source of the settings had.
    pub found: Vec<usize>,
    pub github: Vec<(Date, u8, u32)>,
    pub update: Update,
    pub wallpaper: Option<Rc<Bitmap>>,
    pub wallpapers: Vec<String>,
    pub moods: sheen_core::moods::Moods,
    pub mood_pictures: HashMap<String, Rc<Bitmap>>,
    pub recent: Vec<(String, String)>,
    pub timer: Option<Timer>,
    /// The minutes the dial was turned to, until they are taken over.
    pub dial: Option<f32>,

    // The interface itself.
    pub day: Date,
    pub drafts: BTreeMap<Field, TextBox>,
    pub field: Option<Field>,
    pub results: Vec<Hit>,
    /// What the list of copied things shows, and which part of them.
    pub clips: Vec<u64>,
    pub sort: Sort,
    /// Which of them, in search, in that list and in the switcher.
    pub selected: usize,
    pub screen_day: i64,
    pub wifi_ask: Option<String>,
    pub switch: Vec<isize>,
    pub monitor: isize,
    /// The main one of the screens with a bar.
    pub main: isize,
    pub autostart: bool,
    /// This copy was only downloaded; the first page asks whether to install it.
    pub offer: bool,
}

impl State {
    pub fn new(cfg: Config, look: os::util::SystemLook) -> State {
        let accent = sheen_core::color::rgb(0x7aa2f7);
        let now = os::util::local_now();
        State {
            pal: Palette::new(true, accent, cfg.look.tint),
            isle: Palette::island(accent),
            cfg,
            look,
            accent,
            now,
            user: String::new(),
            apps: vec![],
            wins: vec![],
            owner: Default::default(),
            names: Default::default(),
            active: 0,
            attention: Default::default(),
            agents: None,
            starling: Default::default(),
            answered: String::new(),
            tasks: vec![],
            order: vec![],
            taskbar_pins: vec![],
            shortcuts: vec![],
            icons: Default::default(),
            wanted: Default::default(),
            track: None,
            players: vec![],
            cover: None,
            levels: Default::default(),
            sound: Default::default(),
            mixer: false,
            net: Default::default(),
            battery: None,
            screens: vec![],
            mode: None,
            plans: vec![],
            in_use: Default::default(),
            runs: vec![],
            loads: vec![],
            stats: Default::default(),
            cpu: Default::default(),
            traffic: Default::default(),
            top: vec![],
            notes: vec![],
            notes_denied: false,
            seen: Default::default(),
            badges: vec![],
            marks: HashMap::new(),
            toast: None,
            code: None,
            shot: None,
            volume_until: None,
            tray: vec![],
            weather: None,
            towns: vec![],
            events: vec![],
            own: vec![],
            todos: vec![],
            stash: Default::default(),
            screen: Default::default(),
            accounts: vec![],
            own_accounts: vec![],
            found: Default::default(),
            github: vec![],
            update: Update::default(),
            wallpaper: None,
            wallpapers: vec![],
            moods: Default::default(),
            mood_pictures: HashMap::new(),
            recent: vec![],
            timer: None,
            dial: None,
            day: Date::of(now),
            drafts: Default::default(),
            field: None,
            results: vec![],
            clips: vec![],
            sort: Sort::All,
            selected: 0,
            screen_day: 0,
            wifi_ask: None,
            switch: vec![],
            monitor: 0,
            main: 0,
            autostart: false,
            offer: false,
        }
    }
    pub fn today(&self) -> Date {
        Date::of(self.now)
    }
    pub fn h24(&self) -> bool {
        use sheen_core::config::Clock;
        match self.cfg.general.clock {
            Clock::Auto => self.look.h24,
            Clock::H24 => true,
            Clock::H12 => false,
        }
    }
    pub fn clock(&self, minutes: i64) -> String {
        sheen_core::date::clock(minutes, self.h24())
    }
    pub fn draft(&self, f: Field) -> &str {
        self.drafts.get(&f).map_or("", |t| t.text.as_str())
    }
    /// Which of the listed clips to begin with: the one copied last. Those kept for good stand above
    /// it. In a search the best is always the first.
    pub fn newest(&self) -> usize {
        let kept = |id: &u64| self.stash.get(*id).is_some_and(|i| i.pinned);
        self.clips.iter().position(|id| !kept(id)).filter(|_| self.draft(Field::Clips).trim().is_empty()).unwrap_or(0)
    }
    /// The picture for an app or file, or nothing yet; a missing one is asked for.
    pub fn icon(&self, key: &str) -> Option<Rc<Bitmap>> {
        let icons = self.icons.borrow();
        match icons.get(key) {
            Some(i) => i.clone(),
            None => {
                self.wanted.borrow_mut().insert(key.to_string());
                None
            }
        }
    }
    /// The app behind a notification. Some programs send theirs under a name of their own.
    pub fn sender(&self, n: &os::notify::Note) -> String {
        self.app_behind(&n.aumid, &n.app)
    }
    fn app_behind(&self, id: &str, name: &str) -> String {
        let under = |a: &str| id.strip_prefix(a).is_some_and(|r| r.starts_with('.'));
        let same = |a: &str| !id.is_empty() && a.eq_ignore_ascii_case(id);
        if let Some(a) = self.apps.iter().find(|a| same(&a.id)) {
            return a.id.clone();
        }
        // A profile of a browser or a web app is on the taskbar under a name of its own: that of its shortcut, or of its window.
        if let Some(s) = self.shortcuts.iter().find(|s| s.program.is_empty() && !s.file.is_empty() && same(&s.id)) {
            return s.file.clone();
        }
        if let Some(o) = self.wins.iter().find(|w| same(&w.aumid)).and_then(|w| self.owner.get(&w.hwnd)) {
            return o.clone();
        }
        let app = self.apps.iter().filter(|a| under(&a.id)).max_by_key(|a| a.id.len());
        app.or_else(|| self.apps.iter().find(|a| !name.is_empty() && a.name == *name)).map_or(id, |a| &a.id).to_string()
    }
    /// What an app has laid over its taskbar button, unless it is muted.
    pub fn mark(&self, t: &Task) -> Option<&(String, Rc<Bitmap>)> {
        t.windows.iter().find_map(|w| self.marks.get(w)).filter(|_| !self.cfg.alerts.muted.contains(&t.id))
    }
    /// How much waits in each app, by its id. Whoever is muted has no number either.
    pub fn counts(&self) -> HashMap<String, u32> {
        let heard = |id: &String| !self.cfg.alerts.muted.contains(id);
        let badges = self.badges.iter().filter(|b| heard(&b.0)).map(|b| (self.app_behind(&b.0, ""), b.1));
        let waiting = self.notes.iter().filter(|n| heard(&n.aumid) && !self.seen.contains(&n.id)).map(|n| self.sender(n));
        sheen_core::tasks::alerts(badges, waiting)
    }
    /// What the app in front has told so far counts as seen.
    pub fn look_at_active(&mut self) {
        self.seen.retain(|id| self.notes.iter().any(|n| n.id == *id));
        if let Some(id) = self.owner.get(&self.active) {
            let new: Vec<u32> = self.notes.iter().filter(|n| self.sender(n) == *id).map(|n| n.id).collect();
            self.seen.extend(new);
        }
    }
    pub fn app_name(&self, id: &str) -> String {
        if let Some(a) = self.app(id) {
            return a.name.clone();
        }
        self.names.get(id).cloned().unwrap_or_else(|| os::util::file_stem(id))
    }
    pub fn app(&self, id: &str) -> Option<&os::apps::App> {
        self.apps.iter().find(|a| a.id == id)
    }
    pub fn pins(&self) -> &[String] {
        self.cfg.bar.pins.as_deref().unwrap_or(&self.taskbar_pins)
    }
    /// Whether the bar of a screen leaves out what is on the others.
    fn own_only(&self, monitor: isize) -> bool {
        let b = &self.cfg.bar;
        b.all_screens && (b.apps_on == AppsOn::Own || b.apps_on == AppsOn::MainAndOwn && monitor != self.main)
    }
    /// The app buttons of one screen.
    pub fn tasks_on(&self, monitor: isize) -> Vec<Task> {
        if !self.own_only(monitor) {
            return self.tasks.clone();
        }
        sheen_core::tasks::only(&self.tasks, monitor == self.main, |h| self.wins.iter().any(|w| w.hwnd == h && w.monitor == monitor))
    }
    /// What an app plays, apart from all others.
    pub fn sound_of(&self, id: &str) -> Option<&os::audio::Session> {
        let own = |exe: &str| {
            let is = |other: &str| exe.eq_ignore_ascii_case(other);
            is(id) || self.wins.iter().any(|w| is(&w.exe) && self.owner.get(&w.hwnd).is_some_and(|o| o == id)) || self.apps.iter().any(|a| a.id == id && is(&a.target))
        };
        self.sound.sessions.iter().find(|s| !s.exe.is_empty() && own(&s.exe))
    }
    /// The windows an app button of that screen stands for, front to back. If they are all elsewhere, those.
    pub fn windows_on(&self, id: &str, monitor: isize) -> Vec<&os::wins::Win> {
        let all: Vec<_> = self.wins.iter().filter(|w| self.owner.get(&w.hwnd).is_some_and(|o| o == id)).collect();
        let own: Vec<_> = all.iter().copied().filter(|w| w.monitor == monitor).collect();
        if own.is_empty() || !self.own_only(monitor) {
            all
        } else {
            own
        }
    }
    /// The colours of a piece of glass.
    pub fn pal_of(&self, w: &What) -> Palette {
        if !self.cfg.bar.apart() {
            return self.pal;
        }
        let clear = Color::BLACK.alpha(0.0);
        match w {
            What::Island(i) if i.top() => self.isle,
            // Tiles of the dock, on its glass. The apps stand on that themselves.
            What::Island(i) => {
                let tint = if *i == Island::Apps { clear } else { self.pal.track.alpha(self.pal.track.a * 0.85) };
                Palette { tint: (tint, tint), rim: clear, ..self.pal }
            }
            _ => self.pal,
        }
    }
    pub fn pill(&self) -> Pill {
        let now = Instant::now();
        let toast = self.toast.as_ref().map(|t| t.until).filter(|t| *t > now);
        let shot = self.shot.map(|s| s.until).filter(|t| *t > now);
        if self.volume_until.is_some_and(|t| t > now) {
            Pill::Volume
        } else if shot.is_some() && shot > toast {
            // Of these two whichever came last.
            Pill::Shot
        } else if toast.is_some() {
            Pill::Toast
        } else if self.code.as_ref().is_some_and(|c| c.until > now) {
            Pill::Code
        } else {
            self.lasting().into_iter().find(|p| *p != Pill::Loads).unwrap_or(Pill::Idle)
        }
    }
    /// What the bubble beside the pill shows: the first of what goes on that the pill has no room for.
    pub fn bubble(&self) -> Option<Pill> {
        let pill = self.pill();
        self.lasting().into_iter().find(|p| *p != pill && !matches!(p, Pill::Next(..))).filter(|_| self.cfg.bar.apart())
    }
    /// What goes on for a while, in the order in which it matters. The same as on Ubuntu, see `moments.js`.
    fn lasting(&self) -> Vec<Pill> {
        let tell = &self.cfg.alerts;
        let busy = self.busy_agents();
        let waits = busy.first().is_some_and(|a| a.phase.waits());
        let song = self.track.as_ref().filter(|_| tell.music);
        let next = self.next_event().map(|(start, title)| Pill::Next(start, title.into()));
        let mut v = vec![];
        v.extend(waits.then_some(Pill::Agents));
        v.extend((tell.in_use && self.cfg.bar.apart() && !(self.in_use.microphone.is_empty() && self.in_use.camera.is_empty())).then_some(Pill::InUse));
        v.extend(self.timer.as_ref().map(|_| Pill::Timer));
        v.extend((tell.runs && !self.runs.is_empty()).then_some(Pill::Runs));
        v.extend((tell.downloads && !self.loads.is_empty()).then_some(Pill::Loads));
        v.extend(song.filter(|t| t.playing).map(|_| Pill::Media));
        v.extend(next);
        v.extend((!waits && !busy.is_empty()).then_some(Pill::Agents));
        // Paused for a moment only, it is still within reach.
        v.extend(song.filter(|t| !t.playing && t.at.elapsed() < PAUSED).map(|_| Pill::Media));
        v
    }
    /// The agents that wait for the user, or else those at work, if that is of interest.
    pub fn busy_agents(&self) -> Vec<&Agent> {
        // Without a connection nobody knows whether it still is so.
        let all = || self.agents.iter().flatten().filter(|_| self.starling.link == Link::Up);
        let waiting: Vec<_> = all().filter(|a| a.phase.waits()).collect();
        if waiting.is_empty() && self.cfg.alerts.agents == Agents::All {
            all().filter(|a| a.phase == Phase::Working).collect()
        } else {
            waiting
        }
    }
    /// Does a program want the user?
    pub fn alert(&self, t: &Task) -> bool {
        t.windows.iter().any(|w| self.attention.contains(w))
    }
    /// The first event starting within the hour, own ones included.
    fn next_event(&self) -> Option<(i64, &str)> {
        let events = self.events.iter().filter(|e| !e.all_day).map(|e| (e.start, e.title.as_str()));
        // Without a time they are kept at midnight.
        let own = self.own.iter().filter(|e| minutes(e.start) != 0).map(|e| (e.start, e.title.as_str()));
        events.chain(own).filter(|e| (self.now - 300..=self.now + 3600).contains(&e.0)).min_by_key(|e| e.0)
    }
    /// Events of one day, own ones included, in order: start, end, title, place, index of an own event.
    pub fn agenda(&self, day: Date) -> Vec<(i64, i64, String, String, Option<usize>)> {
        let (a, b) = (day.at(0), day.add(1).at(0));
        let mut v: Vec<_> = self
            .events
            .iter()
            .filter(|e| e.start < b && e.end.max(e.start + 1) > a)
            .map(|e| (if e.all_day { a } else { e.start }, if e.all_day { b } else { e.end }, e.title.clone(), e.place.clone(), None))
            .collect();
        v.extend(self.own.iter().enumerate().filter(|(_, e)| e.start >= a && e.start < b).map(|(i, e)| (e.start, e.start, e.title.clone(), String::new(), Some(i))));
        v.sort_by(|a, b| a.0.cmp(&b.0).then(a.2.cmp(&b.2)));
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn an_app_has_a_number_until_it_was_in_front() {
        let mut st = State::new(Config::default(), os::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None });
        let note = |id, aumid: &str| os::notify::Note { id, app: String::new(), aumid: aumid.into(), title: "x".into(), body: String::new(), at: 0, face: None, link: None };
        st.notes = vec![note(1, "mail"), note(2, "mail"), note(3, "chat"), note(4, "shop")];
        st.badges = vec![("chat".into(), 12)];
        st.cfg.alerts.muted = vec!["shop".into()];
        let of = |st: &State, id: &str| st.counts().get(id).copied().unwrap_or(0);
        assert_eq!((of(&st, "mail"), of(&st, "chat"), of(&st, "shop")), (2, 12, 0));
        st.owner.insert(10, "mail".into());
        st.active = 10;
        st.look_at_active();
        assert_eq!((of(&st, "mail"), of(&st, "chat")), (0, 12));
        // Somewhere else again, a new one counts, and an id that Windows uses again is a new one.
        st.active = 0;
        st.notes = vec![note(5, "mail")];
        st.look_at_active();
        st.notes = vec![note(5, "mail"), note(1, "mail")];
        assert_eq!(of(&st, "mail"), 2);
    }
    #[test]
    fn a_message_finds_its_icon_under_other_names() {
        let mut st = State::new(Config::default(), os::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None });
        let app = |id: &str, name: &str| os::apps::App { id: id.into(), name: name.into(), ..Default::default() };
        st.apps = vec![app("Chrome", "Google Chrome"), app("Team.Chat", "Chat")];
        st.shortcuts = vec![sheen_core::tasks::Shortcut { id: "Chrome.Profile2".into(), file: r"C:\pins\Work.lnk".into(), ..Default::default() }];
        st.wins.push(os::wins::Win { hwnd: 10, title: "x".into(), aumid: "Odd.Name".into(), exe: String::new(), pid: 1, minimized: false, monitor: 1 });
        st.owner.insert(10, r"C:\odd.exe".into());
        let of = |id: &str, name: &str| st.app_behind(id, name);
        assert_eq!(of("team.chat", ""), "Team.Chat", "Windows does not tell capitals apart");
        assert_eq!(of("Chrome.Profile2", ""), r"C:\pins\Work.lnk", "a pinned profile");
        assert_eq!(of("Chrome.Profile3", ""), "Chrome", "one that is not");
        assert_eq!(of("odd.name", ""), r"C:\odd.exe", "as its window calls itself");
        assert_eq!((of("other", "Chat"), of("nobody", "")), ("Team.Chat".into(), "nobody".into()));
    }
    #[test]
    fn a_mark_is_on_the_app_of_its_window() {
        let mut st = State::new(Config::default(), os::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None });
        st.marks.insert(11, ("3 unread".into(), Bitmap::new(1, 1, vec![0; 4])));
        let task = |id: &str, windows: &[isize]| Task { id: id.into(), windows: windows.to_vec(), pinned: false };
        let words = |st: &State, t: &Task| st.mark(t).map(|m| m.0.clone());
        assert_eq!(words(&st, &task("chat", &[10, 11])).as_deref(), Some("3 unread"));
        assert_eq!(words(&st, &task("mail", &[12])), None);
        st.cfg.alerts.muted = vec!["chat".into()];
        assert_eq!(words(&st, &task("chat", &[10, 11])), None);
    }
    #[test]
    fn a_second_screen_shows_what_is_on_it() {
        let mut st = State::new(Config::default(), os::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None });
        st.main = 1;
        for (hwnd, id, monitor) in [(10, "a", 1), (11, "a", 2), (12, "b", 1)] {
            st.wins.push(os::wins::Win { hwnd, title: "x".into(), aumid: id.into(), exe: String::new(), pid: 1, minimized: false, monitor });
            st.owner.insert(hwnd, id.into());
        }
        let task = |id: &str, windows: &[isize], pinned| Task { id: id.into(), windows: windows.to_vec(), pinned };
        st.tasks = vec![task("pin", &[], true), task("a", &[10, 11], false), task("b", &[12], false)];
        let shown = |st: &State, m| st.tasks_on(m).iter().map(|t| format!("{}{}", t.id, t.windows.len())).collect::<Vec<_>>().join(" ");
        let windows = |st: &State, id, m| st.windows_on(id, m).iter().map(|w| w.hwnd).collect::<Vec<_>>();
        assert_eq!((shown(&st, 1), shown(&st, 2)), ("pin0 a2 b1".into(), "pin0 a2 b1".into()));
        st.cfg.bar.apps_on = AppsOn::MainAndOwn;
        assert_eq!((shown(&st, 1), shown(&st, 2)), ("pin0 a2 b1".into(), "a1".into()));
        assert_eq!((windows(&st, "a", 1), windows(&st, "a", 2)), (vec![10, 11], vec![11]));
        assert_eq!(windows(&st, "b", 2), [12], "better the one elsewhere than a second one");
        st.cfg.bar.apps_on = AppsOn::Own;
        assert_eq!((shown(&st, 1), shown(&st, 2)), ("pin0 a1 b1".into(), "a1".into()));
        // With a single bar nothing may go missing.
        st.cfg.bar.all_screens = false;
        assert_eq!(shown(&st, 1), "pin0 a2 b1");
    }
    #[test]
    fn a_holiday_lasts_all_day() {
        let mut st = State::new(Config::default(), os::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None });
        let d = Date::new(2026, 12, 24);
        st.events = vec![Event { title: "Holiday".into(), place: String::new(), start: d.at(0), end: d.add(2).at(0), all_day: true }];
        for day in [d, d.add(1)] {
            let v = st.agenda(day);
            assert_eq!((v.len(), v[0].0, v[0].1), (1, day.at(0), day.add(1).at(0)));
        }
        assert!(st.agenda(d.add(2)).is_empty());
    }
    #[test]
    fn the_pill_shows_events_of_your_own() {
        let mut st = State::new(Config::default(), os::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None });
        let d = Date::new(2026, 12, 24);
        let own = |title: &str, start| OwnEvent { title: title.into(), start };
        st.now = d.at(14 * 60 + 30);
        st.own = vec![own("Later", d.at(16 * 60)), own("Dentist", d.at(15 * 60))];
        assert_eq!(st.pill(), Pill::Next(d.at(15 * 60), "Dentist".into()));
        st.events = vec![Event { title: "Call".into(), place: String::new(), start: d.at(14 * 60 + 45), end: d.at(15 * 60), all_day: false }];
        assert_eq!(st.pill(), Pill::Next(d.at(14 * 60 + 45), "Call".into()));
        // One without a time is kept at midnight, and does not start then.
        st.now = d.at(23 * 60 + 30);
        st.own = vec![own("Birthday", d.add(1).at(0))];
        assert_eq!(st.next_event(), None);
    }
}
