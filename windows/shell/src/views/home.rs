//! Today: the calendar with what is planned, a timer, what happened meanwhile, and the to-dos. The same as on Ubuntu.
//! And the shelf, which is there while something is dragged onto the island.
use super::bar::{degrees, sky_glyph};
use crate::state::*;
use crate::ui::*;
use sheen_core::date::{clock, countdown, minutes, Date};
use sheen_core::i18n::{capital, long_date, tr, weekday_short};
use sheen_core::stash::StashKind;
use sheen_core::{rect, Rect};

const PAD: f32 = 20.0;
const LEFT: f32 = 304.0;
const RIGHT: f32 = 312.0;
const GAP: f32 = 26.0;
const NOW: f32 = 58.0;
const DAY_H: f32 = 33.0;
const MONTH: f32 = 34.0 + 22.0 + 6.0 * DAY_H;
const EVENTS: usize = 3;
const EVENT: f32 = 38.0;
const TIMER: f32 = 50.0;
const NOTE: f32 = 62.0;
const TODO: f32 = 36.0;
const HEAD: f32 = 32.0;

pub fn size(st: &State, ctx: Ctx) -> (f32, f32) {
    let h = &st.cfg.home;
    let mut y = NOW + 12.0;
    if h.calendar {
        y += MONTH + 8.0 + EVENTS as f32 * EVENT + 8.0;
    }
    if h.timer {
        y += TIMER;
    }
    (PAD * 2.0 + LEFT + GAP + RIGHT, (PAD * 2.0 + y.max(360.0)).min(ctx.h - 24.0))
}

pub fn draw(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let h = &st.cfg.home;
    let mut right = ui.p.area().inset(PAD, PAD);
    let mut a = right.cut_left(LEFT);
    right.cut_left(GAP);

    let mut now = a.cut_top(NOW);
    a.cut_top(12.0);
    let time = st.clock(minutes(st.now));
    let w = ui.p.measure(&time, 40.0, 600) + 14.0;
    ui.text(&time, now.cut_left(w), 40.0, 600, c.text);
    ui.text(&capital(&long_date(st.today())), rect(now.x, now.y + 9.0, now.w, 20.0), 13.5, 600, c.text);
    if let Some(w) = &st.weather {
        let line = rect(now.x, now.y + 30.0, now.w, 18.0);
        ui.text(sky_glyph(w.sky, w.day), rect(line.x, line.y, 20.0, line.h), 13.0, 400, c.dim);
        let words = format!("{}, {}", degrees(st, w.temp), super::widgets::sky_name(w.sky).to_lowercase());
        ui.text(&words, rect(line.x + 22.0, line.y, line.w - 22.0, line.h), 12.5, 400, c.dim);
        ui.spot(rect(line.x - 6.0, line.y - 2.0, line.w + 6.0, 22.0), tr("Weather"), 9.0, Act::Open(What::Weather));
    }
    if h.timer {
        timer(ui, a.cut_bottom(TIMER));
        a.cut_bottom(8.0);
    }
    if h.calendar {
        calendar(ui, a);
    }

    let mut head = right.cut_top(HEAD);
    if let Some(r) = st.update.newer() {
        let label = tr("Update to {}").replace("{}", &r.version.to_string());
        let w = ui.p.measure(&label, 13.0, 600) + 44.0;
        ui.button(head.cut_right(w).inset(0.0, 1.0), Some(g::DOWNLOAD), &label, Kind::Primary, Act::Open(What::Update));
        head.cut_right(6.0);
    }
    if h.notifications && !st.notes.is_empty() {
        let w = ui.p.measure(tr("Clear"), 13.0, 600) + 26.0;
        ui.button(head.cut_right(w).inset(0.0, 2.0), None, tr("Clear"), Kind::Normal, Act::NotesClear);
    }
    ui.text(if h.notifications { tr("Notifications") } else { tr("To do") }, head, 14.0, 600, c.text);
    right.cut_top(6.0);
    if h.todo || h.calendar {
        let hint = if st.day == st.today() { tr("Add to today: lunch 13:00") } else { tr("Add to this day: lunch 13:00") };
        ui.field(right.cut_bottom(38.0), Field::Todo, hint, Some(g::ADD), 13.0);
        right.cut_bottom(8.0);
    }
    ui.out.body = Some((right, body_height(st)));
}

/// The notifications, and the to-dos below them.
fn body_height(st: &State) -> f32 {
    let h = &st.cfg.home;
    let notes = if !h.notifications { 0.0 } else { st.notes.len().max(1) as f32 * NOTE + 10.0 };
    let head = if h.notifications { HEAD } else { 0.0 };
    notes + if h.todo { head + st.todos.len().max(1) as f32 * TODO } else { 0.0 }
}

pub fn body(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let h = &st.cfg.home;
    let mut a = ui.p.area();
    if h.notifications {
        if st.notes_denied {
            let r = a.cut_top(NOTE);
            ui.text(tr("Windows is not sharing notifications"), rect(r.x, r.y + 2.0, r.w, 20.0), 12.5, 400, c.dim);
            ui.button(rect(r.x, r.y + 24.0, 150.0, 30.0), None, tr("Open settings"), Kind::Normal, Act::Url("ms-settings:privacy-notifications".into()));
        } else if st.notes.is_empty() {
            let r = a.cut_top(NOTE);
            ui.text(tr("No notifications"), rect(r.x, r.y + 2.0, r.w, 24.0), 13.0, 400, c.dim);
        }
        for n in &st.notes {
            let r = a.cut_top(NOTE);
            let hit = rect(r.x, r.y, r.w, NOTE - 6.0);
            ui.card(hit);
            ui.spot(hit, &format!("{}: {}. {}", n.app, n.title, n.body), 16.0, Act::NoteOpen(n.id));
            let mut r = hit.inset(11.0, 0.0);
            ui.sender(n, r.cut_left(30.0).center(28.0, 28.0));
            r.cut_left(11.0);
            ui.icon_button(r.cut_right(24.0).center(24.0, 24.0), g::CLOSE, tr("Dismiss"), Act::NoteDismiss(n.id));
            let when = ago(st, n.at);
            let w = ui.p.measure(&when, 11.5, 400) + 8.0;
            ui.right(&when, rect(r.right() - w, r.y + 9.0, w - 4.0, 18.0), 11.5, 400, c.faint);
            ui.text(if n.title.is_empty() { &n.app } else { &n.title }, rect(r.x, r.y + 8.0, r.w - w - 4.0, 20.0), 13.0, 600, c.text);
            let body = if n.body.is_empty() { n.app.clone() } else { n.body.replace('\n', " ") };
            ui.text(&body, rect(r.x, r.y + 28.0, r.w, 18.0), 12.0, 400, c.dim);
        }
        a.cut_top(10.0);
    }
    if !h.todo {
        return;
    }
    if h.notifications {
        ui.text(tr("To do"), a.cut_top(HEAD), 14.0, 600, c.text);
    }
    if st.todos.is_empty() {
        ui.text(tr("All done"), a.cut_top(TODO), 13.0, 400, c.dim);
    }
    for (i, t) in st.todos.iter().enumerate() {
        let mut r = a.cut_top(TODO);
        let s = ui.spot(r.inset(-4.0, 1.0), &t.text, 10.0, Act::TodoDone(i));
        s.role = Role::Toggle(t.done);
        let b = r.cut_left(20.0).center(18.0, 18.0);
        if t.done {
            ui.p.fill(b, 9.0, c.accent);
            ui.p.icon(g::CHECK, b, 10.0, c.on_accent);
        } else {
            ui.p.stroke(b, 9.0, 1.6, c.faint);
        }
        r.cut_left(10.0);
        ui.icon_button(r.cut_right(26.0).center(24.0, 24.0), g::CLOSE, tr("Delete"), Act::TodoDelete(i));
        if t.day > st.today() {
            let day = long_date(t.day);
            let w = (ui.p.measure(&day, 11.5, 400) + 6.0).min(r.w * 0.5);
            ui.right(&day, r.cut_right(w), 11.5, 400, c.faint);
        }
        ui.text(&t.text, r, 13.0, 400, if t.done { c.faint } else { c.text });
    }
}

pub(super) fn player_target(st: &State, source: &str) -> Option<Act> {
    if source.is_empty() {
        return None;
    }
    let windows = st.wins.iter().filter_map(|w| Some((st.owner.get(&w.hwnd)?.as_str(), w.aumid.as_str(), w.exe.as_str())));
    if let Some(id) = sheen_core::tasks::media_owner(source, windows) {
        return Some(Act::App(id.to_owned()));
    }
    let apps: Vec<(&str, &str)> = st.apps.iter().map(|a| (a.id.as_str(), a.target.as_str())).collect();
    let idx = sheen_core::tasks::match_app(source, source, &apps)?;
    Some(Act::Launch(st.apps[idx].id.clone()))
}

pub(super) fn transport_keys(ui: &mut Ui, keys: Rect, playing: bool, prev: Option<sheen_platform::media::Cmd>, toggle: Option<sheen_platform::media::Cmd>, next: Option<sheen_platform::media::Cmd>) {
    let c = ui.c;
    let m = keys.center(128.0, 32.0);
    let [p, k, n] = [0.0, 48.0, 96.0].map(|x| rect(m.x + x, m.y, 32.0, 32.0));
    if let Some(cmd) = prev {
        ui.icon_button(p, g::PREV, tr("Previous"), Act::Media(cmd));
    }
    if let Some(cmd) = toggle {
        ui.p.circle(k.cx(), k.cy(), 16.0, c.text);
        let ink = if c.dark { sheen_core::color::rgb(0x111114) } else { sheen_core::color::Color::WHITE };
        ui.p.icon(if playing { g::PAUSE } else { g::PLAY }, k, 14.0, ink);
        ui.spot(k, if playing { tr("Pause") } else { tr("Play") }, 16.0, Act::Media(cmd));
    }
    if let Some(cmd) = next {
        ui.icon_button(n, g::NEXT, tr("Next"), Act::Media(cmd));
    }
}

fn timer(ui: &mut Ui, r: Rect) {
    let (st, c) = (ui.st, ui.c);
    ui.card(r);
    let mut a = r.inset(12.0, 9.0);
    if let Some(t) = &st.timer {
        let left = t.left().as_secs_f32();
        let ring = a.cut_left(32.0);
        ui.p.ring(ring.cx(), ring.cy(), 12.0, 3.2, left / t.total.max(1) as f32, c.accent, c.track);
        a.cut_left(9.0);
        let clock = a.cut_left(78.0);
        ui.text(&countdown(left.ceil() as i64), clock, 19.0, 600, c.text);
        ui.spot(clock, tr("Timer"), 12.0, Act::Open(What::Dial));
        ui.icon_button(a.cut_right(32.0), g::CLOSE, tr("End"), Act::TimerStop);
        let (gl, l) = if t.paused.is_some() { (g::PLAY, tr("Resume")) } else { (g::PAUSE, tr("Pause")) };
        ui.icon_button(a.cut_right(32.0), gl, l, Act::TimerPause);
        ui.text(if t.focus { tr("Focus") } else { tr("Timer") }, a, 12.5, 400, c.dim);
        return;
    }
    let m = st.cfg.home.focus_minutes;
    let label = format!("{} {m}", tr("Focus"));
    let w = (ui.p.measure(&label, 13.0, 600) + 24.0).min(104.0);
    ui.button(a.cut_right(w), None, &label, Kind::Primary, Act::Focus);
    for n in [15, 5] {
        a.cut_right(6.0);
        let label = format!("{n} {}", tr("min"));
        let w = ui.p.measure(&label, 13.0, 600) + 20.0;
        ui.button(a.cut_right(w), None, &label, Kind::Normal, Act::Timer(n * 60)).label = format!("{} {label}", tr("Timer"));
    }
    a.cut_right(6.0);
    ui.spot(a, tr("Timer"), 12.0, Act::Open(What::Dial));
    ui.p.icon(g::TIMER, a.cut_left(18.0), 15.0, c.dim);
    a.cut_left(6.0);
    ui.text(tr("Timer"), a, 13.0, 600, c.text);
}

pub fn ago(st: &State, utc: i64) -> String {
    let s = (super::bar::utc(st) - utc).max(0);
    match s {
        0..=59 => tr("now").into(),
        60..=3599 => format!("{} {}", s / 60, tr("min")),
        3600..=86399 => format!("{} {}", s / 3600, tr("h")),
        _ => sheen_core::i18n::plural((s / 86400) as u64, "day", "days"),
    }
}

fn calendar(ui: &mut Ui, mut a: Rect) {
    let (st, c) = (ui.st, ui.c);
    let today = st.today();
    let mut head = a.cut_top(34.0);
    let step = |n: i32| Act::Day(st.day.add_months(n));
    ui.icon_button(head.cut_right(30.0).center(28.0, 28.0), g::RIGHT, tr("Later"), step(1));
    ui.icon_button(head.cut_right(30.0).center(28.0, 28.0), g::LEFT, tr("Earlier"), step(-1));
    if st.day != today {
        let w = ui.p.measure(tr("Today"), 13.0, 600) + 24.0;
        ui.button(head.cut_right(w).inset(0.0, 3.0), None, tr("Today"), Kind::Normal, Act::Day(today));
        head.cut_right(4.0);
    }
    ui.text(&capital(&sheen_core::i18n::month_year(st.day)), head, 14.0, 600, c.text);

    let first = Date::new(st.day.y, st.day.m, 1).week_start(st.cfg.general.week_starts_monday);
    for (i, r) in a.cut_top(22.0).columns(7, 0.0).into_iter().enumerate() {
        ui.center(weekday_short(first.add(i as i64).weekday()).trim_end_matches('.'), r, 11.5, 400, c.faint);
    }
    for week in 0..6 {
        let row = a.cut_top(DAY_H);
        // The last row can be all of the next month.
        if week > 3 && first.add(week * 7).m != st.day.m {
            continue;
        }
        for (i, r) in row.columns(7, 0.0).into_iter().enumerate() {
            let d = first.add(week * 7 + i as i64);
            let q = r.center(31.0, 31.0);
            if d == today {
                ui.p.fill(q, 15.5, c.accent);
            } else if d == st.day {
                ui.p.fill(q, 15.5, c.track);
            }
            let col = match d {
                d if d == today => c.on_accent,
                d if d.m != st.day.m => c.faint,
                _ => c.text,
            };
            ui.center(&d.d.to_string(), rect(q.x, q.y - 1.0, q.w, q.h), 12.5, if d == today { 600 } else { 400 }, col);
            if !st.agenda(d).is_empty() {
                ui.p.circle(q.cx(), q.bottom() - 4.5, 1.7, if d == today { c.on_accent } else { c.accent });
            }
            ui.spot(q, &long_date(d), 15.5, Act::Day(d)).role = Role::Radio(d == st.day);
        }
    }
    a.cut_top(8.0);
    let list = st.agenda(st.day);
    if list.is_empty() {
        ui.text(tr("Nothing planned"), a.cut_top(EVENT), 13.0, 400, c.dim);
    }
    for (i, (start, end, title, place, own)) in list.iter().take(EVENTS).enumerate() {
        let mut r = a.cut_top(EVENT).inset(0.0, 2.0);
        ui.p.fill(r, 11.0, c.card);
        let all_day = end - start >= 86400 || minutes(*start) == 0 && (own.is_some() || end > start && minutes(*end) == 0);
        let past = if all_day { st.day < today } else { *end.max(start) < st.now };
        ui.p.fill(rect(r.x + 7.0, r.y + 8.0, 3.0, r.h - 16.0), 1.5, if past { c.faint } else { c.accent });
        r.cut_left(18.0);
        let when = if all_day { tr("All day").to_string() } else { clock(minutes(*start), st.h24()) };
        ui.text(&when, r.cut_left(58.0), 12.5, 600, c.dim);
        if let Some(k) = own {
            ui.icon_button(r.cut_right(32.0).center(26.0, 26.0), g::CLOSE, tr("Delete"), Act::EventDelete(*k));
        }
        if i == EVENTS - 1 && list.len() > EVENTS {
            ui.right(&format!("+{}", list.len() - EVENTS), r.cut_right(34.0).inset(6.0, 0.0), 12.0, 600, c.dim);
        }
        let w = ui.p.measure(title, 13.0, 400).min(r.w);
        ui.text(title, r, 13.0, 400, if past { c.dim } else { c.text });
        if !place.is_empty() && r.w - w > 60.0 {
            ui.text(place, rect(r.x + w + 10.0, r.y, r.w - w - 18.0, r.h), 12.0, 400, c.faint);
        }
    }
}

const SHELF: f32 = 46.0;
pub fn shelf_size(st: &State) -> (f32, f32) {
    (380.0, PAD * 2.0 + HEAD + 6.0 + (st.stash.items.len().clamp(2, 5) as f32) * SHELF)
}
pub fn shelf(ui: &mut Ui) {
    let st = ui.st;
    let mut a = ui.p.area().inset(PAD, PAD);
    let mut head = a.cut_top(HEAD);
    a.cut_top(6.0);
    let w = ui.p.measure(tr("Show everything"), 13.0, 600) + 24.0;
    ui.button(head.cut_right(w).inset(0.0, 2.0), None, tr("Show everything"), Kind::Quiet, Act::Open(What::Clips));
    ui.text(tr("Let go to keep it here"), head, 14.0, 600, ui.c.text);
    if st.stash.items.is_empty() {
        return ui.empty(a, g::STASH, tr("Nothing here yet"), tr("What you copy waits here for you"));
    }
    ui.out.body = Some((a, st.stash.items.len() as f32 * SHELF));
}
pub fn shelf_body(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let mut a = ui.p.area();
    let h = SHELF;
    for i in &st.stash.items {
        let mut r = a.cut_top(h);
        let hit = rect(r.x, r.y + 1.0, r.w, h - 2.0);
        let title = super::clips::title(i);
        let sub = if matches!(i.kind, StashKind::Code { .. }) { super::clips::about(i) } else { String::new() };
        let s = ui.spot(hit, &format!("{}: {title}", tr("Copy")), 12.0, Act::StashCopy(i.id));
        s.alt = Act::Open(What::Menu(Menu::Stash(i.id)));
        s.take = Some(i.id);
        r.cut_left(6.0);
        super::clips::tile(ui, i, r.cut_left(34.0).center(34.0, 34.0), 9.0);
        r.cut_left(10.0);
        ui.icon_button(r.cut_right(30.0).center(28.0, 28.0), g::CLOSE, tr("Delete"), Act::StashDelete(i.id));
        if i.pinned {
            ui.p.icon(g::PIN, r.cut_right(20.0), 12.0, c.accent);
        }
        ui.right(&ago(st, i.at), r.cut_right(58.0), 11.5, 400, c.faint);
        r.cut_right(8.0);
        if sub.is_empty() {
            ui.text(&title, r, 13.0, 400, c.text);
        } else {
            ui.text(&title, rect(r.x, r.y + 5.0, r.w, 20.0), 14.0, 600, c.text);
            ui.text(&sub, rect(r.x, r.y + 24.0, r.w, 16.0), 11.5, 400, c.dim);
        }
    }
}
