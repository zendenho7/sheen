//! The moods to choose from: each as a small desktop with its picture and its windows. The same as on Ubuntu.
use crate::state::*;
use crate::ui::*;
use sheen_core::color::{rgb, Color};
use sheen_core::config::{Island, Theme};
use sheen_core::i18n::{capital, long_date, tr, weekday};
use sheen_core::moods::{day_of, days_ago, Mood, MOODS};
use sheen_core::{rect, Rect};

const PAD: f32 = 24.0;
const GAP: f32 = 14.0;
const HEAD: f32 = 48.0;
const FOOT: f32 = 58.0;
/// Below the small desktop: the name, and what the mood does.
const LINES: f32 = 62.0;
const COLUMNS: usize = 3;
/// The width of a small desktop to its height.
const SHAPE: f32 = 1.86;

pub fn size(ctx: Ctx) -> (f32, f32) {
    let rows = MOODS.len().div_ceil(COLUMNS) as f32;
    let rest = PAD * 2.0 + HEAD + FOOT + rows * (LINES + 8.0 + GAP);
    let tall = ((ctx.h - 150.0 - rest) / rows).min(180.0);
    let wide = (tall * SHAPE).min((ctx.w - 60.0) / COLUMNS as f32 - GAP - 16.0).max(150.0);
    (PAD * 2.0 + COLUMNS as f32 * (wide + 16.0) + (COLUMNS - 1) as f32 * GAP, rest + rows * wide / SHAPE)
}

pub fn glyph(m: &Mood) -> char {
    match m.name {
        "Focus" => g::FOCUS,
        "Full power" => g::BOLT,
        "Film" => g::PLAY,
        "Present" => g::SCREEN,
        "Night" => g::MOON,
        _ => g::HOME,
    }
}

pub fn draw(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let mut a = ui.p.area().inset(PAD, PAD);
    let mut head = a.cut_top(HEAD);
    head.h = 34.0;
    let more = tr("This computer");
    let w = ui.p.measure(more, 13.0, 600) + 30.0;
    ui.button(head.cut_right(w), None, more, Kind::Normal, Act::Open(What::Widget(Island::Computer)));
    let w = ui.p.measure(tr("Moods"), 22.0, 600) + 14.0;
    ui.text(tr("Moods"), head.cut_left(w), 22.0, 600, c.text);
    ui.text(tr("The look, the power and your windows, in one press"), rect(head.x, head.y + 3.0, head.w, head.h), 13.0, 400, c.dim);
    let foot = a.cut_bottom(FOOT);
    let rows = MOODS.len().div_ceil(COLUMNS);
    let tall = (a.h - rows as f32 * GAP) / rows as f32;
    for (row, moods) in MOODS.chunks(COLUMNS).enumerate() {
        let r = a.cut_top(tall);
        a.cut_top(GAP);
        for (n, (r, m)) in r.columns(COLUMNS, GAP).into_iter().zip(moods).enumerate() {
            card(ui, r, row * COLUMNS + n, m);
        }
    }
    footer(ui, foot, st);
}

fn card(ui: &mut Ui, r: Rect, n: usize, m: &Mood) {
    let (st, c) = (ui.st, ui.c);
    let on = m.name == st.moods.now().name;
    ui.card(r);
    let look = st.mood_look(m);
    let accent = Color::parse(&look.accent).unwrap_or(st.accent);
    if on {
        ui.p.stroke(r, 20.0, 2.5, c.accent);
    }
    let mut a = r.inset(8.0, 8.0);
    let mut lines = a.cut_bottom(LINES - 8.0);
    desktop(ui, a, m, look.theme == Theme::Dark || look.theme == Theme::Auto && look.dark);
    lines = lines.inset(7.0, 0.0);
    lines.cut_top(9.0);
    let mut top = lines.cut_top(22.0);
    if st.cfg.general.win_key {
        let key = format!("Win Alt {}", n + 1);
        let k = top.cut_right(ui.p.measure(&key, 11.5, 600) + 16.0);
        ui.p.fill(k, 7.0, c.track);
        ui.center(&key, k, 11.5, 600, c.text);
    }
    ui.p.circle(top.x + 6.0, top.cy(), 6.0, accent);
    top.cut_left(21.0);
    ui.text(tr(m.name), top, 15.0, 600, c.text);
    ui.text(tr(m.note), lines.cut_top(19.0), 12.5, 400, c.dim);
    ui.spot(r, tr(m.name), 20.0, Act::Mood(n)).role = Role::Radio(on);
}

/// A desktop of a mood, small. Of several screens it shows the one with the first window.
fn desktop(ui: &mut Ui, a: Rect, m: &Mood, dark: bool) {
    let st = ui.st;
    match st.mood_pictures.get(m.name) {
        Some(b) => ui.p.image(b, a, 13.0, 1.0),
        None => ui.p.fill(a, 13.0, if dark { rgb(0x131626) } else { rgb(0xccd6ee) }),
    }
    let places = st.moods.windows(m);
    let screen = places.first().map_or(0, |p| p.screen);
    ui.p.clip(a);
    for p in places.iter().filter(|p| p.screen == screen) {
        let r = p.on(a);
        ui.p.fill(r.inset(-1.0, -1.0), 7.0, Color::BLACK.alpha(0.22));
        ui.p.fill(r, 6.0, if dark { rgb(0x1c2030) } else { rgb(0xfbfcfe) });
        ui.p.fill(rect(r.x, r.y, r.w, 8.0f32.min(r.h)), 4.0, rgb(0x808aa5).alpha(0.24));
        let s = (r.w.min(r.h) * 0.6).min(28.0);
        if s > 9.0 {
            ui.picture(&IconRef::App(p.app.clone()), r.center(s, s));
        }
    }
    ui.p.unclip();
    ui.p.fill(rect(a.cx() - 18.0, a.y + 6.0, 36.0, 7.0), 3.5, rgb(0x0d0f17));
}

fn footer(ui: &mut Ui, r: Rect, st: &State) {
    let c = ui.c;
    ui.card(r);
    let mut a = r.inset(12.0, 12.0);
    let before = st.moods.before.as_ref();
    if before.is_some() {
        let w = ui.p.measure(tr("Bring back"), 13.0, 600) + 32.0;
        ui.button(a.cut_right(w), None, tr("Bring back"), Kind::Primary, Act::BringBack);
        a.cut_right(8.0);
    }
    let keep = tr("Keep these windows for {}").replace("{}", tr(st.moods.now().name));
    let w = ui.p.measure(&keep, 13.0, 600) + 32.0;
    ui.button(a.cut_right(w), None, &keep, Kind::Normal, Act::KeepWindows);
    a.cut_right(12.0);
    let (title, note) = match before {
        Some(s) => {
            let mut apps: Vec<&str> = vec![];
            for p in &s.places {
                if !apps.contains(&p.app.as_str()) && apps.len() < 5 {
                    apps.push(&p.app);
                }
            }
            for app in apps {
                ui.picture(&IconRef::App(app.into()), a.cut_left(32.0).center(28.0, 28.0));
            }
            a.cut_left(8.0);
            let day = match days_ago(s.at, st.now) {
                ..=0 => tr("Today").to_string(),
                1 => tr("Yesterday").to_string(),
                2..=6 => capital(weekday(day_of(s.at).weekday())),
                _ => long_date(day_of(s.at)),
            };
            (format!("{day}, {}", st.clock(s.at.div_euclid(60).rem_euclid(1440))), tr("Your windows, where you left them"))
        }
        None => {
            a.cut_left(4.0);
            (tr("Your windows").to_string(), tr("Put them where you want them, then keep them for a mood"))
        }
    };
    ui.text(&title, rect(a.x, a.cy() - 18.0, a.w, 18.0), 13.5, 600, c.text);
    ui.text(note, rect(a.x, a.cy() + 1.0, a.w, 17.0), 12.0, 400, c.dim);
}
