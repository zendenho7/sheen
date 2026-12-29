//! The bar: the islands and the pill at rest.
use crate::state::*;
use crate::ui::*;
use sheen_compose::painter::Shared;
use sheen_compose::Align;
use sheen_core::agents::Phase;
use sheen_core::color::{Color, Palette};
use sheen_core::config::{Ai, Count, Detail, DiskShows, Island};
use sheen_core::date::{countdown, minutes, Date};
use sheen_core::feeds::Sky;
use sheen_core::i18n::{plural, span, tr, weekday_short};
use sheen_core::{rect, Rect};
use sheen_helper::feed::Link;

pub const H: f32 = 40.0;
pub const PILL_H: f32 = 46.0;
const SLOT: f32 = 42.0;
/// How high a tile of the dock is, and the place of an icon in it.
pub const TILE: f32 = 56.0;
const DOCK_SLOT: f32 = 62.0;
/// The sprite of the mark, among those of the apps.
const START: &str = "start:";
/// The picture of a screenshot in the pill.
const SHOT_H: f32 = 34.0;
const SHOT_GAP: f32 = 6.0;
pub const SHOT_ROUND: f32 = 10.0;
pub const CODE_SIZE: (f32, f32) = (400.0, 196.0);

/// Lays things out from left to right. Without a painter it only measures.
struct Flow<'u, 'a, 'p> {
    ui: Option<&'u mut Ui<'a, 'p>>,
    sh: &'u Shared,
    c: Palette,
    x: f32,
    h: f32,
}
impl<'a, 'p> Flow<'_, 'a, 'p> {
    fn add(&mut self, w: f32, f: impl FnOnce(&mut Ui<'a, 'p>, Rect)) {
        let r = rect(self.x, 0.0, w, self.h);
        if let Some(ui) = &mut self.ui {
            f(ui, r);
        }
        self.x += w;
    }
    fn gap(&mut self, w: f32) {
        self.x += w;
    }
    fn text(&mut self, s: &str, size: f32, weight: u16, col: Color) {
        self.sized(s, s, size, weight, col);
    }
    /// Text in the space `like` would take, so that the island does not twitch with every digit.
    fn sized(&mut self, s: &str, like: &str, size: f32, weight: u16, col: Color) {
        let w = self.sh.measure(s, size, weight, None).0.max(self.sh.measure(like, size, weight, None).0).ceil() + 1.0;
        self.add(w, |ui, r| ui.text(s, r, size, weight, col));
    }
    fn icon(&mut self, glyph: char, size: f32, col: Color) {
        self.add(size + 2.0, |ui, r| ui.p.icon(glyph, r, size, col));
    }
}

/// How high the islands of the bar are, and how wide the place of an app is.
pub fn height(st: &State) -> f32 {
    if st.cfg.bar.apart() {
        TILE
    } else {
        H
    }
}
pub fn slot(st: &State) -> f32 {
    if st.cfg.bar.apart() {
        DOCK_SLOT
    } else {
        SLOT
    }
}
pub fn size(st: &State, sh: &Shared, ctx: Ctx, i: Island) -> (f32, f32) {
    let h = match i {
        Island::Pill if ctx.line => crate::layout::LINE.1,
        Island::Pill => pill_height(st),
        Island::Bubble => crate::layout::ISLE_H,
        _ => height(st),
    };
    let mut f = Flow { ui: None, sh, c: st.pal, x: 0.0, h };
    island(&mut f, st, ctx, i);
    (f.x.ceil(), h)
}
pub fn pill_height(st: &State) -> f32 {
    match st.pill() {
        Pill::Toast => st.toast.as_ref().map_or(PILL_H, toast_height),
        Pill::Shot => PILL_H,
        _ if st.cfg.bar.apart() => crate::layout::ISLE_H,
        _ => PILL_H,
    }
}
/// A message is a card of its own: the app, who or what, and up to two lines.
const TOAST_W: f32 = 312.0;
const TOAST_LINE: f32 = 17.0;
/// The name of the app is a line of its own, unless that is the title already.
fn toast_app(n: &sheen_platform::notify::Note) -> Option<&str> {
    (!n.app.is_empty() && !n.title.is_empty() && n.app != n.title && n.app != sheen_core::APP).then_some(n.app.as_str())
}
/// How many lines the words of a message take on its card.
pub fn toast_lines(sh: &Shared, n: &sheen_platform::notify::Note) -> usize {
    let body = one_line(&n.body);
    if body.is_empty() {
        0
    } else if sh.measure(&body, 12.5, 400, None).0 <= TOAST_W {
        1
    } else {
        2
    }
}
fn one_line(body: &str) -> String {
    body.trim().replace('\n', " · ")
}
fn toast_height(t: &Toast) -> f32 {
    (24.0 + if toast_app(&t.note).is_some() { 16.0 } else { 0.0 } + 20.0 + t.lines as f32 * TOAST_LINE).max(56.0)
}
/// As much of a text as `lines` lines hold, with dots where it goes on.
fn shortened(sh: &Shared, s: &str, size: f32, w: f32, lines: usize) -> String {
    let most = sh.measure("x", size, 400, Some(w)).1 * lines as f32 + 1.0;
    let fits = |s: &str| sh.measure(s, size, 400, Some(w)).1 <= most;
    let all: Vec<char> = s.chars().take(400).collect();
    let part = |n: usize| format!("{}…", all[..n].iter().collect::<String>().trim_end());
    if all.len() == s.chars().count() && fits(s) {
        return s.into();
    }
    let (mut a, mut b) = (0, all.len());
    while a < b {
        let mid = (a + b).div_ceil(2);
        if fits(&part(mid)) {
            a = mid;
        } else {
            b = mid - 1;
        }
    }
    part(a)
}

pub fn draw(ui: &mut Ui, i: Island) {
    let (st, ctx, c, h) = (ui.st, ui.ctx, ui.c, ui.p.area().h);
    let sh = ui.p.shared();
    if let Some(whole) = whole(st, i) {
        let a = ui.p.area();
        let s = ui.spot(a, &whole.0, a.h / 2.0, whole.1);
        s.alt = Act::Open(What::Menu(Menu::Bar));
        s.detail = detail(st, i);
        s.take = st.shot.map(|s| s.id).filter(|_| i == Island::Pill && st.pill() == Pill::Shot);
        // Without words on it, it says them when pointed at.
        s.tip = match i {
            Island::Ai if st.cfg.ai.detail == Detail::Rings => Some(s.detail.clone()),
            Island::ShowDesktop => Some(s.label.clone()),
            _ => None,
        };
    }
    island(&mut Flow { ui: Some(ui), sh, c, x: 0.0, h }, st, ctx, i);
}

/// What an island says, in words.
fn detail(st: &State, i: Island) -> String {
    let s = &st.stats;
    match i {
        Island::Memory if s.mem_total > 0 => format!("{}, {}", percent(s.mem_used as f32 / s.mem_total as f32), bytes(s.mem_used)),
        Island::Cpu => percent(s.cpu),
        Island::Disk => s.disks.first().map_or(String::new(), |d| match st.cfg.bar.disk {
            DiskShows::Free => format!("{}: {}", d.letter, tr("{} free").replace("{}", &bytes(d.free))),
            DiskShows::Activity => format!("{}: {}", d.letter, tr("{} active").replace("{}", &percent(d.busy))),
        }),
        Island::Network => format!("{} {}, {} {}", tr("Download"), speed(s.down), tr("Upload"), speed(s.up)),
        Island::Ai => {
            let all: Vec<_> = on_bar(st).map(|(p, w)| format!("{} {}", p.name, percent(st.cfg.ai.shown(w.used / 100.0)))).collect();
            let what = if st.cfg.ai.count == Count::Left && !all.is_empty() { format!("{} ", tr("Left:")) } else { String::new() };
            what + &all.join(", ")
        }
        Island::ScreenTime => span(st.screen.total(Date::of(st.now))),
        _ => String::new(),
    }
}

/// Islands that are one big button: what they are called and what they open.
fn whole(st: &State, i: Island) -> Option<(String, Act)> {
    let w = |s: &'static str| Some((tr(s).to_string(), Act::Toggle(What::Widget(i))));
    match i {
        Island::Pill => Some(match st.pill() {
            Pill::Toast => {
                let t = st.toast.as_ref()?;
                (
                    format!("{}: {}. {}", t.note.app, t.note.title, t.note.body),
                    match &t.to {
                        To::Sender => Act::NoteOpen(t.note.id),
                        To::Update => Act::Open(What::Update),
                        To::Agents => Act::Open(What::Widget(Island::Agents)),
                        To::Folder(p) => Act::Reveal(p.clone()),
                    },
                )
            }
            Pill::Agents => match st.busy_agents()[..] {
                [a] => (format!("{}: {}", a.title, doing(a.phase)), Act::Toggle(What::Widget(Island::Agents))),
                _ => (tr("Agents").into(), Act::Toggle(What::Widget(Island::Agents))),
            },
            Pill::Shot => (tr("Screenshot").into(), Act::Open(What::Shot)),
            Pill::Code => (format!("{}: {}", tr("Copy"), st.code.as_ref()?.digits), Act::CopyCode),
            p @ (Pill::Media | Pill::InUse) => told(st, &p)?,
            _ => (tr("Home").to_string(), Act::Toggle(What::Home)),
        }),
        Island::Bubble => Some(told(st, &st.bubble()?)?),
        Island::Music => w("Music"),
        Island::Computer => Some((tr("Moods").to_string(), Act::Toggle(What::Moods))),
        Island::Memory => w("Memory"),
        Island::Cpu => w("Processor"),
        Island::Disk => w("Disks"),
        Island::Network => w("Network"),
        Island::Agents => w("Agents"),
        Island::Ai => w("AI limits"),
        Island::Github => w("GitHub"),
        Island::ScreenTime => w("Screen time"),
        Island::Wallpaper => w("Wallpaper"),
        Island::ShowDesktop => Some((super::settings::island_name(i).into(), Act::ShowDesktop)),
        Island::Status | Island::Apps | Island::Tray => None,
    }
}

/// What something that goes on is called, and what it opens.
fn told(st: &State, p: &Pill) -> Option<(String, Act)> {
    Some(match p {
        Pill::Agents => (super::agents::words(st).0, Act::Toggle(What::Widget(Island::Agents))),
        Pill::Media => (st.track.as_ref().map(|t| format!("{} – {}", t.title, t.artist))?, Act::Toggle(What::Widget(Island::Music))),
        Pill::InUse => (in_use(st)?.1, Act::Toggle(What::Quick(Quick::Main))),
        Pill::Timer => (tr("Timer").into(), Act::Toggle(What::Dial)),
        Pill::Runs => (st.runs.first()?.name.clone(), Act::Toggle(What::Home)),
        Pill::Loads => (tr("Downloads").into(), Act::Toggle(What::Loads)),
        _ => return None,
    })
}
/// Who listens or watches: a picture for it, and words.
fn in_use(st: &State) -> Option<(char, String)> {
    let (listens, watches) = (st.in_use.microphone.first(), st.in_use.camera.first());
    Some(match (listens, watches) {
        (_, Some(id)) => (g::CAMERA, tr("{} is watching").replace("{}", &st.app_name(id))),
        (Some(id), None) => (g::MIC, tr("{} is listening").replace("{}", &st.app_name(id))),
        (None, None) => return None,
    })
}

/// The AI accounts on the bar, each with the limit that stands for it.
fn on_bar(st: &State) -> impl Iterator<Item = (&sheen_core::usage::Plan, sheen_core::usage::Window)> {
    let seats = sheen_core::usage::seats(&st.cfg.ai, &st.accounts);
    st.accounts.iter().zip(seats).filter(|x| x.1 == sheen_core::config::Seat::Bar).filter_map(|(p, _)| Some((p, p.main(st.cfg.ai.number, utc(st))?)))
}

pub fn percent(v: f32) -> String {
    sheen_core::i18n::percent((v.clamp(0.0, 1.0) * 100.0).round() as u32)
}
pub fn load_color(c: &Palette, v: f32) -> Color {
    if v > 0.92 {
        c.bad
    } else if v > 0.8 {
        c.warn
    } else {
        c.accent
    }
}
/// The empty part next to it. That is all there is to see of a limit with nothing left, so it has to say so.
pub fn load_track(c: &Palette, v: f32) -> Color {
    if v > 0.8 {
        load_color(c, v).alpha(0.3)
    } else {
        c.track
    }
}
/// How far a limit is used, in words.
pub fn limit(ai: &Ai, used: f32) -> String {
    let p = percent(ai.shown(used / 100.0));
    match ai.count {
        Count::Left => tr("{} left").replace("{}", &p),
        Count::Used => p,
    }
}
pub fn speed(v: f64) -> String {
    format!("{}{}", bytes(v as u64), tr("/s"))
}

fn gauge(f: &mut Flow, v: f32, glyph: char) {
    let c = f.c;
    f.add(24.0, |ui, r| {
        ui.p.ring(r.cx(), r.cy(), 11.0, 2.4, v, load_color(&c, v), c.track);
        ui.p.icon(glyph, r, 10.0, c.dim);
    });
}

pub fn sky_glyph(s: Sky, day: bool) -> &'static str {
    match s {
        Sky::Clear if day => "☀️",
        Sky::Clear => "🌙",
        Sky::Partly if day => "⛅",
        Sky::Partly | Sky::Cloudy => "☁️",
        Sky::Fog => "🌫️",
        Sky::Rain => "🌧️",
        Sky::Snow => "🌨️",
        Sky::Storm => "⛈️",
    }
}
pub fn degrees(st: &State, t: f32) -> String {
    let t = if st.cfg.weather.units == sheen_core::config::Units::Fahrenheit { t * 1.8 + 32.0 } else { t };
    format!("{}°", t.round() as i32)
}
pub fn net_glyph(st: &State) -> char {
    let n = &st.net;
    if n.name.is_empty() {
        g::OFFLINE
    } else if n.wireless {
        g::WIFI[n.bars.min(4) as usize]
    } else {
        g::ETHERNET
    }
}
pub fn volume_glyph(st: &State) -> char {
    loud_glyph(st.sound.volume, st.sound.muted)
}
pub fn loud_glyph(volume: f32, muted: bool) -> char {
    match (volume * 100.0) as u32 {
        _ if muted => g::MUTE,
        0 => g::VOLUME[0],
        1..=33 => g::VOLUME[1],
        34..=66 => g::VOLUME[2],
        _ => g::VOLUME[3],
    }
}
pub fn battery_glyph(b: &sheen_platform::power::Battery) -> char {
    let i = (b.percent as usize + 5) / 10;
    if b.plugged {
        g::CHARGING[i.min(10)]
    } else {
        g::BATTERY[i.min(10)]
    }
}

fn pinned_tray(st: &State) -> impl Iterator<Item = usize> + '_ {
    st.cfg.bar.tray_pins.iter().filter_map(|key| st.tray.iter().position(|t| t.available() && t.pin_key == *key))
}

fn tray(f: &mut Flow, st: &State, ctx: Ctx) {
    let pins: Vec<_> = pinned_tray(st).collect();
    if pins.is_empty() {
        return;
    }
    let slots = ((ctx.w * 0.18 / 32.0) as usize).max(2);
    let visible = if pins.len() > slots { slots - 1 } else { pins.len() };
    f.gap(5.0);
    for &i in &pins[..visible] {
        f.add(32.0, |ui, r| super::quick::tray_icon(ui, i, r.center(32.0, 32.0)));
    }
    if visible < pins.len() {
        f.add(36.0, |ui, r| {
            let q = r.center(36.0, 32.0);
            ui.center(&format!("+{}", pins.len() - visible), q, 12.0, 600, ui.c.dim);
            ui.spot(q, tr("In the background"), 11.0, Act::Open(What::Quick(Quick::Main)));
        });
    }
    f.gap(5.0);
}

fn island(f: &mut Flow, st: &State, ctx: Ctx, i: Island) {
    let c = f.c;
    let day = Date::of(st.now);
    match i {
        Island::Pill if st.cfg.bar.apart() => return isle(f, st, ctx),
        Island::Pill => return pill(f, st),
        Island::Bubble => return bubble(f, st),
        Island::Music => return music(f, st),
        Island::Apps => return apps(f, st, ctx),
        Island::Tray => return tray(f, st, ctx),
        Island::ShowDesktop => return f.add(f.h, |ui, r| ui.p.icon(g::SCREEN, r, 18.0, c.text)),
        Island::Status => {
            f.gap(6.0);
            let chunk = |f: &mut Flow, label: &str, detail: String, act: Act, draw: &mut dyn FnMut(&mut Flow)| {
                let from = f.x;
                // The clickable area goes under what is drawn, so reserve it first.
                f.gap(9.0);
                draw(f);
                f.gap(9.0);
                let r = rect(from, 4.0, f.x - from, f.h - 8.0);
                if let Some(ui) = &mut f.ui {
                    let s = ui.spot(r, label, 16.0, act);
                    s.alt = Act::Open(What::Menu(Menu::Bar));
                    s.detail = detail;
                }
            };
            if let Some(w) = &st.weather {
                chunk(f, tr("Weather"), degrees(st, w.temp), Act::Toggle(What::Weather), &mut |f| {
                    f.text(sky_glyph(w.sky, w.day), 14.0, 400, c.text);
                    f.gap(5.0);
                    f.text(&degrees(st, w.temp), 13.0, 600, c.text);
                });
            }
            let now = format!("{}, {}", if st.net.name.is_empty() { tr("Not connected") } else { &st.net.name }, percent(st.sound.volume));
            chunk(f, tr("Quick settings"), now, Act::Toggle(What::Quick(Quick::Main)), &mut |f| {
                if !st.in_use.microphone.is_empty() {
                    f.icon(g::MIC, 13.0, c.warn);
                    f.gap(7.0);
                }
                if !st.in_use.camera.is_empty() {
                    f.icon(g::CAMERA, 13.0, c.good);
                    f.gap(7.0);
                }
                f.icon(net_glyph(st), 15.0, if st.net.online { c.text } else { c.dim });
                f.gap(8.0);
                f.icon(volume_glyph(st), 15.0, if st.sound.muted { c.dim } else { c.text });
                if let Some(b) = &st.battery {
                    f.gap(8.0);
                    f.icon(battery_glyph(b), 17.0, if b.percent <= 10 && !b.plugged { c.bad } else { c.text });
                    f.gap(3.0);
                    f.sized(&sheen_core::i18n::percent(b.percent), "88%", 12.5, 400, c.dim);
                }
            });
            let now = sheen_core::i18n::long_date(day) + ", " + &st.clock(minutes(st.now));
            chunk(f, tr("Home"), now, Act::Toggle(What::Home), &mut |f| {
                let (date, time) = (format!("{} {}", weekday_short(day.weekday()), day.d), st.clock(minutes(st.now)));
                if st.cfg.bar.apart() {
                    return two_lines(f, &time, &st.clock(20 * 60), &date, c.text);
                }
                f.text(&date, 13.0, 400, c.dim);
                f.gap(7.0);
                f.sized(&time, &st.clock(20 * 60), 13.5, 600, c.text);
            });
            f.gap(6.0);
            return;
        }
        Island::Github if st.cfg.feeds.github.is_empty() => return,
        _ if tile(f, st, i) => return,
        _ => {}
    }
    f.gap(10.0);
    match i {
        Island::Memory => {
            let s = &st.stats;
            let v = if s.mem_total > 0 { s.mem_used as f32 / s.mem_total as f32 } else { 0.0 };
            gauge(f, v, g::MEMORY);
            f.gap(8.0);
            f.sized(&percent(v), "88%", 13.0, 600, c.text);
            f.gap(6.0);
            f.sized(&bytes(s.mem_used), &bytes(s.mem_total), 12.5, 400, c.dim);
        }
        Island::Cpu => {
            let v = st.stats.cpu;
            f.icon(g::CPU, 15.0, c.dim);
            f.gap(7.0);
            f.sized(&percent(v), "88%", 13.0, 600, c.text);
            f.gap(8.0);
            f.add(52.0, |ui, r| {
                let mut h: Vec<f32> = st.cpu.iter().copied().collect();
                while h.len() < 30 {
                    h.insert(0, 0.0);
                }
                ui.p.chart(rect(r.x, 11.0, r.w, r.h - 22.0), &h[h.len() - 30..], 1.6, load_color(&c, v), true);
            });
        }
        Island::Disk => {
            let d = st.stats.disks.first().cloned().unwrap_or_default();
            match st.cfg.bar.disk {
                DiskShows::Free => {
                    let v = if d.total > 0 { 1.0 - d.free as f32 / d.total as f32 } else { 0.0 };
                    gauge(f, v, g::DISK);
                    f.gap(8.0);
                    f.text(&bytes(d.free), 13.0, 600, c.text);
                    f.gap(5.0);
                    f.text(tr("free"), 12.5, 400, c.dim);
                }
                DiskShows::Activity => {
                    gauge(f, d.busy, g::DISK);
                    f.gap(8.0);
                    f.sized(&percent(d.busy), "88%", 13.0, 600, c.text);
                }
            }
        }
        Island::Network => {
            for (glyph, v) in [('↓', st.stats.down), ('↑', st.stats.up)] {
                f.text(&glyph.to_string(), 13.0, 600, c.accent);
                f.gap(4.0);
                f.sized(&speed(v), "88.8 MB/s", 12.5, 400, c.text);
                f.gap(if glyph == '↓' { 8.0 } else { 0.0 });
            }
        }
        Island::Agents => {
            let (words, col) = super::agents::words(st);
            f.icon(g::CODE, 15.0, col);
            f.gap(7.0);
            f.text(&words, 12.5, if col == c.dim { 400 } else { 600 }, col);
        }
        Island::Ai => {
            let mut any = false;
            let cfg = &st.cfg.ai;
            if cfg.detail == Detail::Rings && on_bar(st).next().is_some() {
                // One small thing, quiet until a limit is nearly used up. The rest is a click away.
                f.x = (f.h - 24.0) / 2.0;
                f.add(24.0, |ui, r| {
                    for (i, (_, w)) in on_bar(st).take(3).enumerate() {
                        let v = w.used / 100.0;
                        ui.p.ring(r.cx(), r.cy(), 10.6 - 3.7 * i as f32, 2.3, cfg.shown(v), if v > 0.8 { load_color(&c, v) } else { c.dim }, load_track(&c, v));
                    }
                });
                f.x += (f.h - 24.0) / 2.0;
                return;
            }
            for (p, w) in on_bar(st) {
                let v = w.used / 100.0;
                let shown = cfg.shown(v);
                f.gap(if any { 12.0 } else { 0.0 });
                any = true;
                f.add(20.0, |ui, r| ui.p.ring(r.cx(), r.cy(), 8.5, 3.0, shown, load_color(&c, v), load_track(&c, v)));
                f.gap(7.0);
                if cfg.detail == Detail::Names {
                    f.text(&p.name, 12.5, 400, c.dim);
                    f.gap(5.0);
                }
                f.sized(&percent(shown), "88%", 13.0, 600, c.text);
            }
            if !any {
                f.icon(g::BOLT, 14.0, c.dim);
                f.gap(7.0);
                f.text(tr("AI limits"), 12.5, 400, c.dim);
            }
        }
        Island::Github => {
            let today = st.github.iter().find(|d| d.0 == day).map_or(0, |d| d.2);
            f.icon(g::CODE, 14.0, c.dim);
            f.gap(8.0);
            f.text(&today.to_string(), 13.0, 600, c.text);
            f.gap(5.0);
            f.text(tr("today"), 12.5, 400, c.dim);
            f.gap(9.0);
            for i in (0..7).rev() {
                let level = st.github.iter().find(|d| d.0 == day.add(-i)).map_or(0, |d| d.1);
                f.add(10.0, |ui, r| ui.p.fill(r.center(10.0, 10.0), 3.0, level_color(&c, level)));
                f.gap(if i > 0 { 3.0 } else { 0.0 });
            }
        }
        Island::ScreenTime => {
            for (id, _) in st.screen.top(day, 3) {
                f.add(20.0, |ui, r| ui.picture(&IconRef::App(id), r.center(20.0, 20.0)));
                f.gap(3.0);
            }
            f.gap(5.0);
            f.text(&span(st.screen.total(day)), 13.0, 600, c.text);
        }
        Island::Wallpaper => {
            f.x = 5.0;
            f.add(74.0, |ui, r| {
                let r = r.inset(0.0, 5.0);
                match &st.wallpaper {
                    Some(b) => ui.p.image(b, r, r.h / 2.0, 1.0),
                    None => ui.p.fill(r, r.h / 2.0, c.track),
                }
            });
            f.gap(5.0);
            return;
        }
        _ => {}
    }
    f.gap(14.0);
}

/// A bold line with a quiet one below it. `like` is what the first may grow to.
fn two_lines(f: &mut Flow, title: &str, like: &str, note: &str, col: Color) {
    let wide = |f: &Flow, s: &str, size, weight| f.sh.measure(s, size, weight, None).0;
    let w = wide(f, title, 13.5, 600).max(wide(f, like, 13.5, 600)).max(wide(f, note, 12.0, 400)).ceil() + 1.0;
    let dim = f.c.dim;
    f.add(w.min(150.0), |ui, r| {
        ui.text(title, rect(r.x, r.cy() - 18.0, r.w, 19.0), 13.5, 600, col);
        ui.text(note, rect(r.x, r.cy() + 1.0, r.w, 16.0), 12.0, 400, dim);
    });
}
/// What plays, with the keys that matter. Nothing while nothing does.
fn music(f: &mut Flow, st: &State) {
    let Some(t) = &st.track else { return };
    let side = f.h - if f.h > H { 14.0 } else { 10.0 };
    f.gap((f.h - side) / 2.0);
    f.add(side, |ui, r| cover(ui, t, r.center(side, side), side * 0.24));
    f.gap(10.0);
    let artist = if t.artist.is_empty() { tr("Unknown artist") } else { &t.artist };
    if f.h > H {
        two_lines(f, &t.title, "", artist, f.c.text);
    } else {
        let w = f.sh.measure(&t.title, 13.0, 600, None).0.ceil() + 1.0;
        let col = f.c.text;
        f.add(w.min(150.0), |ui, r| ui.text(&t.title, r, 13.0, 600, col));
    }
    f.gap(6.0);
    use sheen_platform::media::Cmd;
    let (glyph, label) = if t.playing { (g::PAUSE, tr("Pause")) } else { (g::PLAY, tr("Play")) };
    for (glyph, label, cmd) in [(glyph, label, Cmd::Toggle), (g::NEXT, tr("Next"), Cmd::Next)] {
        if cmd == Cmd::Toggle || t.can_next {
            f.add(32.0, |ui, r| {
                let r = r.center(30.0, 30.0);
                ui.p.icon(glyph, r, 14.0, ui.c.text);
                ui.spot(r, label, 15.0, Act::Media(cmd));
            });
        }
    }
    f.gap(7.0);
}
/// The picture of an album, or of the program that plays.
pub fn cover(ui: &Ui, t: &sheen_platform::media::Track, r: Rect, radius: f32) {
    match &ui.st.cover {
        Some(k) => ui.p.image(&k.1, r, radius, 1.0),
        None => {
            ui.p.fill(r, radius, ui.c.track);
            ui.picture(&IconRef::App(t.app.clone()), r.center(r.w * 0.5, r.h * 0.5));
        }
    }
}
/// How hard the processor worked, the newest last.
pub fn load(st: &State, n: usize) -> Vec<f32> {
    let mut v: Vec<f32> = st.cpu.iter().copied().collect();
    while v.len() < n {
        v.insert(0, 0.0);
    }
    v.split_off(v.len() - n)
}

/// An island as a tile of the dock: a picture and two lines, as on Ubuntu. `false` for those without such a form.
fn tile(f: &mut Flow, st: &State, i: Island) -> bool {
    // The computer has no other.
    if !st.cfg.bar.apart() && i != Island::Computer {
        return false;
    }
    let c = f.c;
    let day = Date::of(st.now);
    let ring = |f: &mut Flow, v: f32, shown: f32, glyph: char| {
        f.add(34.0, |ui, r| {
            ui.p.ring(r.cx(), r.cy(), 15.0, 3.6, shown, load_color(&c, v), load_track(&c, v));
            ui.p.icon(glyph, r, 13.0, c.dim);
        });
    };
    f.gap(11.0);
    let (title, like, note, col): (String, String, String, Color) = match i {
        Island::Computer => {
            let v = st.stats.cpu;
            f.add(44.0, |ui, r| ui.p.chart(r.center(44.0, 24.0), &load(st, 24), 1.8, load_color(&c, v), true));
            (tr(st.moods.now().name).into(), tr("{} busy").replace("{}", &percent(0.88)), tr("{} busy").replace("{}", &percent(v)), c.text)
        }
        Island::Memory => {
            let v = if st.stats.mem_total > 0 { st.stats.mem_used as f32 / st.stats.mem_total as f32 } else { 0.0 };
            ring(f, v, v, g::MEMORY);
            (percent(v), "88%".into(), tr("Memory").into(), c.text)
        }
        Island::Cpu => {
            ring(f, st.stats.cpu, st.stats.cpu, g::CPU);
            (percent(st.stats.cpu), "88%".into(), tr("Processor").into(), c.text)
        }
        Island::Disk => {
            let d = st.stats.disks.first().cloned().unwrap_or_default();
            let used = if d.total > 0 { 1.0 - d.free as f32 / d.total as f32 } else { 0.0 };
            let free = st.cfg.bar.disk == DiskShows::Free;
            let v = if free { used } else { d.busy };
            ring(f, v, v, g::DISK);
            if free {
                (bytes(d.free), String::new(), tr("free").into(), c.text)
            } else {
                (percent(v), "88%".into(), tr("Disks").into(), c.text)
            }
        }
        Island::Agents => {
            let (words, col) = super::agents::words(st);
            // One point for each, in the colour of what it does.
            f.add(26.0, |ui, r| {
                let q = r.center(26.0, 26.0);
                for n in 0..4 {
                    let col = st.starling.agents.get(n).filter(|_| st.starling.link == Link::Up).map_or(c.track, |a| super::agents::color(&c, a.doing));
                    ui.p.circle(q.x + 6.0 + (n % 2) as f32 * 14.0, q.y + 6.0 + (n / 2) as f32 * 14.0, 5.0, col);
                }
            });
            (tr("Agents").into(), String::new(), words, if col == c.dim { c.text } else { col })
        }
        Island::Ai => {
            let Some((p, w)) = on_bar(st).next() else {
                f.add(30.0, |ui, r| ui.p.icon(g::BOLT, r, 19.0, c.dim));
                f.gap(9.0);
                f.text(tr("AI limits"), 13.0, 600, c.text);
                f.gap(14.0);
                return true;
            };
            f.add(34.0, |ui, r| {
                for (n, (_, w)) in on_bar(st).take(3).enumerate() {
                    let v = w.used / 100.0;
                    ui.p.ring(r.cx(), r.cy(), 15.0 - 5.0 * n as f32, 3.4, st.cfg.ai.shown(v), load_color(&c, v), load_track(&c, v));
                }
            });
            (limit(&st.cfg.ai, w.used), String::new(), p.name.clone(), c.text)
        }
        Island::Github => {
            let today = st.github.iter().find(|d| d.0 == day).map_or(0, |d| d.2);
            // The last three weeks, as on the page there.
            f.add(29.0, |ui, r| {
                let q = r.center(29.0, 29.0);
                for n in 0..9i64 {
                    let level = st.github.iter().find(|d| d.0 == day.add(n - 8)).map_or(0, |d| d.1);
                    ui.p.fill(rect(q.x + (n % 3) as f32 * 10.0, q.y + (n / 3) as f32 * 10.0, 8.6, 8.6), 2.6, level_color(&c, level));
                }
            });
            (format!("{today} {}", tr("today")), String::new(), "GitHub".into(), c.text)
        }
        _ => {
            f.x -= 11.0;
            return false;
        }
    };
    f.gap(9.0);
    two_lines(f, &title, &like, &note, col);
    f.gap(14.0);
    true
}

/// Seconds since 1970 in UTC; the state keeps local time.
pub fn utc(_: &State) -> i64 {
    sheen_platform::util::now()
}
pub fn level_color(c: &Palette, level: u8) -> Color {
    match level {
        0 => c.track,
        n => c.accent.alpha([0.35, 0.55, 0.78, 1.0][(n as usize - 1).min(3)]),
    }
}

fn apps(f: &mut Flow, st: &State, ctx: Ctx) {
    let c = f.c;
    let apart = st.cfg.bar.apart();
    // The dock is higher, and its icons larger by as much.
    let icon = st.cfg.bar.icon_size * if apart { 1.7 } else { 1.0 };
    let (slot, more) = (slot(st), if apart { 14.0 } else { 0.0 });
    f.gap(if apart { 0.0 } else { 5.0 });
    f.add(slot, |ui, r| {
        let a = r.center(36.0 + more, 32.0 + more);
        let draw = ui.st.icon(crate::icons::MARK).map_or(Drawn::Letter(sheen_core::APP.into()), |b| Drawn::Icon(b, 1.0));
        ui.out.sprites.push(Sprite { key: START.into(), r: a.center(icon, icon), draw, magnify: true, count: 0, mark: None });
        let s = ui.spot(a, tr("Start"), 11.0, Act::Toggle(What::Start));
        s.alt = Act::Open(What::Menu(Menu::Power));
        s.pic = Some(START.into());
    });
    let tasks = st.tasks_on(ctx.monitor);
    let n = tasks.len().min(ctx.apps);
    let counts = st.counts();
    // A picture that says what it counts takes the place of our own number. One without words may be anything, such as the face
    // of a browser's profile.
    let count = |t: &sheen_core::tasks::Task| if st.mark(t).is_some_and(|m| !m.0.is_empty()) { 0 } else { counts.get(&t.id).copied().unwrap_or(0) };
    for t in &tasks[..n] {
        f.add(slot, |ui, r| {
            let name = st.app_name(&t.id);
            let on = t.windows.contains(&st.active);
            let (alert, count, mark) = (st.alert(t), count(t), st.mark(t));
            let open = if t.windows.is_empty() { String::new() } else { format!(", {}", plural(t.windows.len() as u64, "window", "windows")) };
            let s = ui.spot(r.center(38.0 + more, 34.0 + more), &format!("{name}{open}"), 11.0, Act::App(t.id.clone()));
            s.alt = Act::Open(What::Menu(Menu::App(t.id.clone())));
            s.tip = Some(name.clone());
            if count > 0 {
                s.detail = format!("{}: {count}", tr("Notifications"));
            } else if let Some(m) = mark {
                s.detail = m.0.clone();
            }
            s.drag = Some(t.id.clone());
            s.pic = s.drag.clone();
            let icon = rect(r.cx() - icon / 2.0, r.cy() - icon / 2.0 - 1.0, icon, icon);
            let key = st.cfg.bar.icons.get(&t.id).unwrap_or(&t.id);
            let draw = match ui.st.icon(key) {
                Some(b) => Drawn::Icon(b, 1.0),
                None => Drawn::Letter(name),
            };
            ui.out.sprites.push(Sprite { key: t.id.clone(), r: icon, draw, magnify: true, count, mark: mark.map(|m| m.1.clone()) });
            if !t.windows.is_empty() {
                let w = if on {
                    16.0
                } else if t.windows.len() > 1 {
                    9.0
                } else {
                    4.0
                };
                let col = if alert {
                    c.warn
                } else if on {
                    c.accent
                } else {
                    c.faint
                };
                ui.out.sprites.push(Sprite {
                    key: format!("dot:{}", t.id),
                    r: rect(r.cx() - w / 2.0, r.bottom() - if apart { 3.4 } else { 6.0 }, w, 3.4),
                    draw: Drawn::Dot(col),
                    magnify: false,
                    count: 0,
                    mark: None,
                });
            }
        });
    }
    if n < tasks.len() {
        f.add(slot, |ui, r| {
            let alert = tasks[n..].iter().any(|t| st.alert(t) || count(t) > 0 || st.mark(t).is_some_and(|m| !m.0.is_empty()));
            ui.p.icon(g::MORE, r, 16.0, if alert { c.warn } else { c.dim });
            ui.spot(r.center(36.0, 32.0), tr("More apps"), 11.0, Act::Toggle(What::Widget(Island::Apps)));
        });
    }
    if apart {
        // A thin line between the apps and the live tiles.
        return f.add(17.0, |ui, r| ui.p.fill(rect(r.right() - 5.0, r.cy() - 20.0, 1.0, 40.0), 0.0, c.text.alpha(0.18)));
    }
    f.gap(5.0);
}

/// What an agent is up to.
pub fn doing(p: Phase) -> &'static str {
    match p {
        Phase::Question => tr("Waiting for your answer"),
        Phase::Approval => tr("Waiting for your permission"),
        Phase::Failed => tr("Stopped by an error"),
        Phase::Done => tr("Finished"),
        Phase::Working | Phase::Idle => tr("At work"),
    }
}
pub fn greeting(st: &State) -> String {
    let hello = match minutes(st.now) / 60 {
        5..=11 => tr("Good morning"),
        12..=17 => tr("Good afternoon"),
        18..=22 => tr("Good evening"),
        _ => tr("Good night"),
    };
    let name = if st.cfg.general.name.is_empty() { st.user.split(' ').next().unwrap_or("") } else { &st.cfg.general.name };
    if name.is_empty() {
        hello.into()
    } else {
        format!("{hello}, {name}")
    }
}
/// The colour of the album cover, if that is wanted and there is one.
pub fn music_color(st: &State, accent: Color) -> Color {
    st.cover.as_ref().and_then(|c| c.2).filter(|_| st.cfg.look.album_colour).unwrap_or(accent)
}

/// Where the picture of a screenshot sits in the pill.
pub fn shot_place(st: &State) -> Option<Rect> {
    let p = st.stash.get(st.shot?.id)?.picture?;
    let w = (SHOT_H * p.w as f32 / p.h.max(1) as f32).clamp(SHOT_H, 64.0).round();
    Some(rect(SHOT_GAP, (PILL_H - SHOT_H) / 2.0, w, SHOT_H))
}

/// The island at the top, as it is on Ubuntu: a single line of text, and only a coloured line over a window.
fn isle(f: &mut Flow, st: &State, ctx: Ctx) {
    let c = f.c;
    if ctx.line {
        let col = line_color(st, &c);
        return f.add(crate::layout::LINE.0, |ui, r| ui.p.fill(r, r.h / 2.0, col));
    }
    let short = |f: &mut Flow, s: &str, most: f32, size: f32, weight: u16, col: Color| {
        let w = f.sh.measure(s, size, weight, None).0.ceil() + 1.0;
        f.add(w.min(most), |ui, r| ui.text(s, r, size, weight, col));
    };
    match st.pill() {
        Pill::Idle => {
            f.gap(18.0);
            f.sized(&st.clock(minutes(st.now)), &st.clock(20 * 60), 13.5, 600, c.text);
            f.gap(18.0);
        }
        Pill::Agents => {
            let list = st.busy_agents();
            let Some(a) = list.first() else { return };
            let waits = a.phase.waits();
            f.gap(15.0);
            f.add(9.0, |ui, r| ui.p.circle(r.cx(), r.cy(), 4.5, if waits { c.warn } else { c.accent }));
            f.gap(9.0);
            match list.len() as u64 {
                1 => {
                    short(f, &a.title, 210.0, 13.0, 600, c.text);
                    f.gap(8.0);
                    short(f, doing(a.phase), 190.0, 12.0, 400, c.dim);
                }
                n if waits => short(f, &plural(n, "agent waits for you", "agents wait for you"), 260.0, 13.0, 600, c.text),
                n => short(f, &plural(n, "agent at work", "agents at work"), 260.0, 13.0, 600, c.text),
            }
            f.gap(16.0);
        }
        Pill::Media => {
            let Some(t) = &st.track else { return };
            f.gap(7.0);
            f.add(24.0, |ui, r| {
                let r = r.center(24.0, 24.0);
                match &st.cover {
                    Some(k) => ui.p.image(&k.1, r, 7.0, 1.0),
                    None => ui.picture(&IconRef::App(t.app.clone()), r),
                }
            });
            f.gap(9.0);
            short(f, &t.title, 190.0, 13.0, 600, c.text);
            if !t.artist.is_empty() {
                f.gap(8.0);
                short(f, &t.artist, 130.0, 12.0, 400, c.dim);
            }
            f.gap(12.0);
            f.add(26.0, |ui, r| ui.out.wave = Some((r.center(26.0, 16.0), music_color(st, c.accent))));
            f.gap(14.0);
        }
        Pill::InUse => {
            let Some((glyph, words)) = in_use(st) else { return };
            f.gap(15.0);
            f.icon(glyph, 14.0, c.bad);
            f.gap(8.0);
            short(f, &words, 260.0, 13.0, 600, c.text);
            f.gap(16.0);
        }
        // The others need no other form here.
        _ => pill(f, st),
    }
}
/// Beside the pill at the top: the second thing that goes on, without words.
fn bubble(f: &mut Flow, st: &State) {
    let c = f.c;
    let h = f.h;
    match st.bubble() {
        Some(Pill::Agents) => {
            let list = st.busy_agents();
            let (n, col) = (list.len(), if list.first().is_some_and(|a| a.phase.waits()) { c.warn } else { c.accent });
            if n < 2 {
                return f.add(h, |ui, r| ui.p.circle(r.cx(), r.cy(), 5.0, col));
            }
            f.gap(13.0);
            f.add(9.0, |ui, r| ui.p.circle(r.cx(), r.cy(), 4.5, col));
            f.gap(7.0);
            f.text(&n.to_string(), 13.0, 600, c.text);
            f.gap(13.0);
        }
        Some(Pill::InUse) => {
            let glyph = in_use(st).map_or(g::MIC, |u| u.0);
            f.add(h, |ui, r| ui.p.icon(glyph, r, 14.0, c.bad))
        }
        Some(Pill::Timer) => {
            let Some(t) = &st.timer else { return };
            let left = t.left().as_secs_f32() / t.total.max(1) as f32;
            f.add(h, |ui, r| ui.p.ring(r.cx(), r.cy(), 9.0, 3.0, left, c.accent, c.track))
        }
        Some(Pill::Runs) => f.add(h, |ui, r| ui.p.icon(g::PROMPT, r, 14.0, c.accent)),
        Some(Pill::Loads) => f.add(h, |ui, r| {
            ui.p.ring(r.cx(), r.cy(), 11.0, 2.5, 0.0, c.accent, c.track);
            ui.p.icon(g::DOWNLOAD, r, 11.0, c.accent)
        }),
        Some(Pill::Media) => {
            let Some(t) = &st.track else { return };
            f.add(h, |ui, r| cover(ui, t, r.center(24.0, 24.0), 12.0))
        }
        _ => {}
    }
}
/// What the line over a window tells by its colour: somebody waits, somebody listens or watches, something goes on.
fn line_color(st: &State, c: &Palette) -> Color {
    let works = |p: fn(&sheen_core::agents::Agent) -> bool| st.starling.link == Link::Up && st.agents.iter().flatten().any(p);
    if works(|a| a.phase.waits()) {
        c.warn
    } else if !st.in_use.microphone.is_empty() || !st.in_use.camera.is_empty() {
        c.bad
    } else if st.timer.is_some() || !st.runs.is_empty() || !st.loads.is_empty() || works(|a| a.phase == Phase::Working) {
        c.accent
    } else {
        sheen_core::color::rgb(0x788092)
    }
}

fn pill(f: &mut Flow, st: &State) {
    let c = f.c;
    match st.pill() {
        Pill::Idle => {
            f.gap(18.0);
            f.add(8.0, |ui, r| ui.p.circle(r.cx(), r.cy(), 3.5, c.accent));
            f.gap(9.0);
            f.text(&greeting(st), 13.5, 600, c.text);
            f.gap(20.0);
        }
        Pill::Agents => {
            let list = st.busy_agents();
            let Some(a) = list.first() else { return };
            let waits = a.phase.waits();
            f.gap(11.0);
            f.add(26.0, |ui, r| ui.p.icon(g::CODE, r, 16.0, c.dim));
            f.gap(10.0);
            let n = list.len() as u64;
            let title = match n {
                1 => a.title.clone(),
                _ if waits => plural(n, "agent waits for you", "agents wait for you"),
                _ => plural(n, "agent at work", "agents at work"),
            };
            let w = f.sh.measure(&title, 13.0, 600, None).0.ceil() + 2.0;
            f.add(w.clamp(60.0, 230.0), |ui, r| {
                if n > 1 {
                    return ui.text(&title, r, 13.0, 600, if waits { c.warn } else { c.text });
                }
                ui.text(&title, rect(r.x, 6.0, r.w, 18.0), 13.0, 600, c.text);
                ui.text(doing(a.phase), rect(r.x, 23.0, r.w, 16.0), 11.5, 400, if waits { c.warn } else { c.dim });
            });
            f.gap(18.0);
        }
        Pill::Media => {
            let Some(t) = &st.track else { return };
            f.gap(8.0);
            f.add(30.0, |ui, r| {
                let r = r.center(30.0, 30.0);
                match &st.cover {
                    Some(k) => ui.p.image(&k.1, r, 9.0, 1.0),
                    None => ui.picture(&IconRef::App(t.app.clone()), r),
                }
            });
            f.gap(10.0);
            let w = f.sh.measure(&t.title, 13.0, 600, None).0.max(f.sh.measure(&t.artist, 11.5, 400, None).0).ceil() + 2.0;
            let shown = w.clamp(60.0, 210.0);
            f.add(shown, |ui, r| {
                let full = ui.p.measure(&t.title, 13.0, 600);
                let (title, artist) = if t.artist.is_empty() { (r, None) } else { (rect(r.x, 6.0, r.w, 18.0), Some(rect(r.x, 23.0, r.w, 16.0))) };
                let style = Ui::style(13.0, 600, c.text, Align::Left);
                if full > r.w && st.cfg.look.marquee && st.look.animations {
                    ui.out.marquee = Some((title, t.title.clone(), style));
                } else {
                    ui.p.text(&t.title, title, style);
                }
                if let Some(a) = artist {
                    ui.text(&t.artist, a, 11.5, 400, c.dim);
                }
            });
            f.gap(14.0);
            f.add(26.0, |ui, r| ui.out.wave = Some((r.center(26.0, 20.0), music_color(st, c.accent))));
            f.gap(16.0);
        }
        Pill::Runs => {
            let Some(r) = st.runs.first() else { return };
            f.gap(15.0);
            f.icon(g::PROMPT, 14.0, c.accent);
            f.gap(8.0);
            let w = f.sh.measure(&r.name, 13.0, 600, None).0.ceil() + 1.0;
            let name = r.name.clone();
            f.add(w.min(220.0), |ui, r| ui.text(&name, r, 13.0, 600, c.text));
            // The first minute is not worth a number.
            let took = Some(st.now - r.began).filter(|t| *t >= 60).map(span);
            let more = Some(st.runs.len() - 1).filter(|n| *n > 0).map(|n| format!("+{n}"));
            for text in [took, more].into_iter().flatten() {
                f.gap(8.0);
                f.text(&text, 12.5, 400, c.dim);
            }
            f.gap(16.0);
        }
        Pill::InUse | Pill::Loads => {}
        Pill::Timer => {
            let Some(t) = &st.timer else { return };
            let left = t.left().as_secs_f32();
            f.gap(10.0);
            f.add(28.0, |ui, r| {
                ui.p.ring(r.cx(), r.cy(), 12.0, 3.0, left / t.total.max(1) as f32, c.accent, c.track);
                ui.p.icon(if t.focus { g::FOCUS } else { g::TIMER }, r, 11.0, c.dim);
            });
            f.gap(10.0);
            f.sized(&countdown(left.ceil() as i64), &countdown(t.total), 15.0, 600, c.text);
            f.gap(8.0);
            f.text(
                if t.paused.is_some() {
                    tr("Paused")
                } else if t.focus {
                    tr("Focus")
                } else {
                    tr("Timer")
                },
                12.5,
                400,
                c.dim,
            );
            f.gap(10.0);
            f.add(30.0, |ui, r| {
                let r = r.center(30.0, 30.0);
                let (gl, l) = if t.paused.is_some() { (g::PLAY, tr("Resume")) } else { (g::PAUSE, tr("Pause")) };
                ui.icon_button(r, gl, l, Act::TimerPause);
            });
            f.gap(8.0);
        }
        Pill::Toast => {
            let Some(Toast { note: n, lines, .. }) = &st.toast else { return };
            let (app, lines) = (toast_app(n), *lines);
            f.gap(16.0);
            f.add(40.0, |ui, r| {
                // Beside the first lines, not in the middle of a long message.
                let r = rect(r.x, 0.0, r.w, r.h.min(68.0));
                match Color::parse(&n.body) {
                    _ if !n.aumid.is_empty() || n.face.is_some() => ui.sender(n, r.center(40.0, 40.0)),
                    Some(picked) => ui.p.fill(r.center(34.0, 34.0), 10.0, picked),
                    None if n.app == sheen_core::APP => super::welcome::mark(ui, r.center(30.0, 30.0)),
                    None => ui.p.icon(g::BELL, r, 22.0, c.dim),
                }
            });
            f.gap(13.0);
            let sh = f.sh;
            f.add(TOAST_W, |ui, r| {
                let text = 20.0 + lines as f32 * TOAST_LINE + if app.is_some() { 16.0 } else { 0.0 };
                let mut y = ((r.h - text) / 2.0).round();
                if let Some(app) = app {
                    ui.text(app, rect(r.x, y, r.w, 16.0), 11.5, 600, c.accent);
                    y += 16.0;
                }
                ui.text(if n.title.is_empty() { &n.app } else { &n.title }, rect(r.x, y, r.w, 20.0), 14.0, 600, c.text);
                y += 20.0;
                if lines > 0 {
                    let body = shortened(sh, &one_line(&n.body), 12.5, r.w, lines);
                    ui.para(&body, rect(r.x, y, r.w, lines as f32 * TOAST_LINE + 1.0), 12.5, c.dim);
                }
            });
            f.gap(6.0);
            f.add(30.0, |ui, r| {
                ui.icon_button(rect(r.x, 9.0, 28.0, 28.0), g::CLOSE, tr("Dismiss"), Act::NoteDismiss(n.id));
            });
            f.gap(8.0);
        }
        Pill::Shot => {
            let Some((shot, item, place)) = st.shot.and_then(|s| Some((s, st.stash.get(s.id)?, shot_place(st)?))) else { return };
            f.gap(SHOT_GAP);
            f.add(place.w, |ui, r| {
                let r = r.center(place.w, place.h);
                match item.face().and_then(|p| st.icon(&format!("{}{p}", crate::icons::BIG))) {
                    Some(b) if !shot.away => {
                        ui.p.image(&b, r, SHOT_ROUND, 1.0);
                        ui.p.stroke(r, SHOT_ROUND, 1.0, c.line);
                    }
                    // Its place, until it is there.
                    _ => ui.p.fill(r, SHOT_ROUND, c.track),
                }
            });
            f.gap(11.0);
            let (title, sub) = (tr("Screenshot"), tr("Drag it anywhere"));
            let w = f.sh.measure(title, 13.0, 600, None).0.max(f.sh.measure(sub, 11.5, 400, None).0).ceil() + 2.0;
            f.add(w, |ui, r| {
                ui.text(title, rect(r.x, 6.0, r.w, 18.0), 13.0, 600, c.text);
                ui.text(sub, rect(r.x, 23.0, r.w, 16.0), 11.5, 400, c.dim);
            });
            f.gap(20.0);
        }
        Pill::Code => {
            let Some(k) = &st.code else { return };
            f.gap(18.0);
            f.icon(g::KEY, 14.0, c.dim);
            f.gap(9.0);
            f.text(&spaced(&k.digits), 16.0, 600, c.text);
            f.gap(10.0);
            f.icon(if k.copied { g::CHECK } else { g::COPY }, 14.0, if k.copied { c.good } else { c.dim });
            f.gap(18.0);
        }
        Pill::Volume => {
            let v = if st.sound.muted { 0.0 } else { st.sound.volume };
            f.gap(16.0);
            f.icon(volume_glyph(st), 16.0, c.text);
            f.gap(12.0);
            f.add(130.0, |ui, r| {
                let b = rect(r.x, r.cy() - 3.0, r.w, 6.0);
                ui.p.fill(b, 3.0, c.track);
                ui.p.fill(rect(b.x, b.y, (b.w * v).max(if v > 0.0 { 6.0 } else { 0.0 }), b.h), 3.0, c.accent);
            });
            f.gap(12.0);
            f.sized(&percent(v), "100%", 13.0, 600, c.text);
            f.gap(16.0);
        }
        Pill::Next(start, title) => {
            let min = (start - st.now + 59) / 60;
            f.gap(16.0);
            f.icon(g::CALENDAR, 15.0, c.accent);
            f.gap(10.0);
            let w = f.sh.measure(&title, 13.0, 600, None).0.min(210.0).ceil() + 1.0;
            f.add(w, |ui, r| ui.text(&title, r, 13.0, 600, c.text));
            f.gap(8.0);
            f.text(&if min > 0 { tr("in {}").replace("{}", &format!("{min} {}", tr("min"))) } else { tr("now").to_string() }, 12.5, 400, c.dim);
            f.gap(18.0);
        }
    }
}

/// `482913` → `482 913`.
pub fn spaced(d: &str) -> String {
    let n = d.chars().count();
    if n < 5 || d.contains(['-', ' ']) {
        return d.into();
    }
    d.chars().take(n / 2).chain([' ']).chain(d.chars().skip(n / 2)).collect()
}

/// A one-time code from a notification.
pub fn code(ui: &mut Ui) {
    let Some(k) = &ui.st.code else { return };
    let c = ui.c;
    let mut a = ui.p.area().inset(22.0, 20.0);
    let mut head = a.cut_top(22.0);
    ui.icon_button(head.cut_right(24.0), g::CLOSE, tr("Close"), Act::Close);
    ui.p.icon(g::KEY, head.cut_left(18.0), 14.0, c.dim);
    head.cut_left(8.0);
    ui.text(&tr("Code from {}").replace("{}", &k.from), head, 13.0, 400, c.dim);
    a.cut_top(16.0);
    let row = a.cut_top(60.0);
    let n = k.digits.chars().count();
    let half = if n >= 5 { n / 2 } else { n };
    let (w, gap, mid) = (((row.w - 16.0) / n as f32 - 6.0).min(48.0), 6.0, 14.0);
    let total = n as f32 * w + (n as f32 - 1.0) * gap + if half < n { mid - gap } else { 0.0 };
    let mut x = row.cx() - total / 2.0;
    for (i, ch) in k.digits.chars().enumerate() {
        let r = rect(x, row.y, w, row.h);
        ui.p.fill(r, 13.0, if k.copied { c.good.alpha(0.22) } else { c.card });
        ui.center(&ch.to_string(), r, 28.0, 600, if k.copied { c.good } else { c.text });
        x += w + if i + 1 == half { mid } else { gap };
    }
    let b = a.cut_bottom(38.0);
    let (gl, l) = if k.copied { (g::CHECK, tr("Copied")) } else { (g::COPY, tr("Copy")) };
    ui.button(b, Some(gl), l, if k.copied { Kind::Normal } else { Kind::Primary }, Act::CopyCode);
}

#[cfg(test)]
mod tests {
    #[test]
    fn show_desktop_is_a_button_without_a_panel() {
        use super::*;
        let look = sheen_platform::util::SystemLook { dark: true, transparency: true, animations: true, h24: true, language: "en", accent: None };
        let st = State::new(Default::default(), look);
        assert!(matches!(whole(&st, Island::ShowDesktop), Some((_, Act::ShowDesktop))));
    }

    #[test]
    fn codes_are_split_in_half() {
        assert_eq!(super::spaced("482913"), "482 913");
        assert_eq!(super::spaced("1234"), "1234");
        assert_eq!(super::spaced("AB-12-CD"), "AB-12-CD");
    }
}
