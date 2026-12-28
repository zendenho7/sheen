//! The agents of Starling: who waits, who works, who is done, and an answer to what one asks.
use super::bar::{doing, utc};
use crate::state::*;
use crate::ui::*;
use sheen_compose::painter::Shared;
use sheen_core::agents::Phase;
use sheen_core::color::Color;
use sheen_core::i18n::{plural, span, tr};
use sheen_core::{rect, Rect};
use sheen_helper::feed::{Agent, Ask, Doing, Link, Question, Reply};

const W: f32 = 404.0;
const PAD: f32 = 18.0;
const TITLE: f32 = 34.0;
const HEAD: f32 = 62.0;
const BUTTON: f32 = 32.0;
const FIELD: f32 = 36.0;
/// Under the last of them.
const FOOT: f32 = 12.0;
const GAP: f32 = 8.0;
/// Of a question that can't be allowed here only the start is shown.
const START: f32 = 84.0;
const TEXT: f32 = 12.5;
/// The width of a question: the panel without the padding of itself, the card and the box.
const TEXT_W: f32 = W - (PAD + 14.0 + 11.0) * 2.0;

/// What the island says, and in which colour.
pub fn words(st: &State) -> (String, Color) {
    let (s, c) = (&st.starling, &st.pal);
    match s.link {
        Link::Unpaired => (tr("Pair with Starling").into(), c.dim),
        Link::Connecting | Link::Away => (tr("Not connected").into(), c.dim),
        Link::Up if s.asking > 0 => (counted(s.asking, "agent waits for you", "agents wait for you"), c.warn),
        Link::Up if s.working > 0 => (counted(s.working, "agent at work", "agents at work"), c.text),
        Link::Up => (tr("No agent at work").into(), c.dim),
    }
}
/// The colour of what an agent does.
pub fn color(c: &sheen_core::color::Palette, d: Doing) -> Color {
    match d {
        Doing::Asking => c.warn,
        Doing::Working => c.accent,
        Doing::Done => c.good,
        Doing::Broken => c.bad,
    }
}
fn counted(n: usize, one: &'static str, many: &'static str) -> String {
    plural(n as u64, one, many)
}

fn text_height(sh: &Shared, q: &Question) -> f32 {
    let h = sh.measure(&q.text, TEXT, 400, Some(TEXT_W)).1.ceil();
    if q.can_allow() || q.can_pick() || q.can_write() && !q.yes_or_no {
        h
    } else {
        h.min(START)
    }
}
/// What the buttons under a question say, and what they do.
fn buttons(a: &Agent, q: &Question) -> Vec<(String, Kind, Act)> {
    let answer = |reply| Act::Ask(Ask::Answer { agent: a.id.clone(), request: q.request.clone(), generation: q.generation, reply });
    let open = |label: &str| (label.to_string(), Kind::Normal, Act::Ask(Ask::Open { agent: a.id.clone() }));
    let deny = (tr("Deny").to_string(), Kind::Normal, answer(Reply::No { text: String::new() }));
    if q.can_allow() {
        vec![deny, (tr("Allow").into(), Kind::Primary, answer(Reply::Yes))]
    } else if q.yes_or_no {
        vec![deny, open(tr("Read it in Starling"))]
    } else if q.can_pick() {
        q.options.iter().map(|o| (o.clone(), Kind::Normal, answer(Reply::Choice { option: o.clone() }))).collect()
    } else if q.words && q.can_write() {
        vec![]
    } else {
        vec![open(tr("Answer in Starling"))]
    }
}
/// How many of them stand side by side: all, or one if a label has no room so.
fn abreast(sh: &Shared, all: &[(String, Kind, Act)]) -> usize {
    let n = all.len().max(1);
    let room = (W - (PAD + 14.0) * 2.0 - GAP * (n - 1) as f32) / n as f32 - 24.0;
    if n <= 3 && all.iter().all(|(label, ..)| sh.measure(label, 13.0, 600, None).0 <= room) {
        n
    } else {
        1
    }
}
fn height(sh: &Shared, a: &Agent) -> f32 {
    let Some(q) = &a.question else { return HEAD };
    let all = buttons(a, q);
    let rows = all.len().div_ceil(abreast(sh, &all)) as f32;
    HEAD + text_height(sh, q) + 16.0 + rows * (BUTTON + GAP) + if q.can_write() { FIELD + GAP } else { 0.0 } + FOOT
}
fn heights(st: &State, sh: &Shared) -> f32 {
    st.starling.agents.iter().map(|a| height(sh, a) + GAP).sum()
}

pub fn size(st: &State, sh: &Shared, ctx: Ctx) -> (f32, f32) {
    let list = match st.starling.link {
        Link::Unpaired => 190.0,
        Link::Up if !st.starling.agents.is_empty() => heights(st, sh) - GAP,
        _ => 130.0,
    };
    (W, (PAD * 2.0 + TITLE + list).min(ctx.h - 90.0).min(680.0))
}

pub fn draw(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let mut a = ui.p.area().inset(PAD, PAD);
    let mut h = a.cut_top(TITLE);
    h.h = 24.0;
    let s = &st.starling;
    if s.link == Link::Up {
        ui.icon_button(h.cut_right(30.0).center(28.0, 28.0), g::WINDOW, tr("Open Starling"), Act::Ask(Ask::Open { agent: String::new() }));
    }
    let w = ui.p.measure(&s.machine, 12.5, 400) + 6.0;
    ui.right(&s.machine, h.cut_right(w), 12.5, 400, c.dim);
    ui.text(tr("Agents"), h, 15.0, 600, c.text);
    match s.link {
        Link::Unpaired => {
            let button = a.cut_bottom(36.0);
            a.cut_bottom(10.0);
            let field = a.cut_bottom(36.0);
            ui.empty(a, g::LINK, tr("Pair with Starling"), tr("See your agents here, and answer them"));
            ui.field(field, Field::Pair, tr("Link or code from “starlingd pair”"), None, 13.0);
            ui.button(button, None, tr("Pair with Starling"), Kind::Primary, Act::Submit(Field::Pair));
        }
        Link::Connecting | Link::Away => ui.empty(a, g::OFFLINE, tr("Not connected"), &s.machine),
        Link::Up if s.agents.is_empty() => ui.empty(a, g::CODE, tr("No agent at work"), ""),
        Link::Up => ui.out.body = Some((a, heights(st, ui.p.shared()) - GAP)),
    }
}

pub fn body(ui: &mut Ui) {
    let st = ui.st;
    let mut a = ui.p.area();
    for agent in &st.starling.agents {
        let r = a.cut_top(height(ui.p.shared(), agent));
        a.cut_top(GAP);
        card(ui, r, agent);
    }
}

fn card(ui: &mut Ui, r: Rect, a: &Agent) {
    let (st, c) = (ui.st, ui.c);
    let open = || Act::Ask(Ask::Open { agent: a.id.clone() });
    ui.card(r);
    ui.spot(r, &a.title, 16.0, open());
    let mut q = r.inset(14.0, 0.0);
    let mut head = q.cut_top(HEAD).inset(0.0, 11.0);
    let phase = match a.doing {
        Doing::Asking if a.question.as_ref().is_some_and(|q| q.yes_or_no) => Phase::Approval,
        Doing::Asking => Phase::Question,
        Doing::Working => Phase::Working,
        Doing::Done => Phase::Done,
        Doing::Broken => Phase::Failed,
    };
    let mut top = head.cut_top(21.0);
    ui.p.circle(top.x + 4.0, top.cy(), 4.0, color(&c, a.doing));
    top.cut_left(17.0);
    if let Some(at) = a.since {
        let ago = span((utc(st) - at / 1000).max(0));
        let w = ui.p.measure(&ago, 12.0, 400) + 6.0;
        ui.right(&ago, top.cut_right(w), 12.0, 400, c.faint);
    }
    ui.text(&a.title, top, 13.5, 600, c.text);
    head.cut_left(17.0);
    let note = if a.note.is_empty() || a.doing == Doing::Broken { doing(phase) } else { &a.note };
    let sub = [a.project.as_str(), note].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · ");
    ui.text(&sub, head, 12.0, 400, c.dim);

    let Some(ask) = &a.question else { return };
    let h = text_height(ui.p.shared(), ask);
    let field = q.cut_top(h + 16.0);
    ui.p.fill(field, 10.0, c.well);
    ui.para(&ask.text, rect(field.x + 11.0, field.y + 8.0, TEXT_W, h), TEXT, c.text);
    if st.answered == ask.request {
        return;
    }
    let all = buttons(a, ask);
    let n = abreast(ui.p.shared(), &all);
    for some in all.chunks(n) {
        q.cut_top(GAP);
        for ((label, kind, act), cell) in some.iter().zip(q.cut_top(BUTTON).columns(n, GAP)) {
            ui.button(cell, None, label, *kind, act.clone());
        }
    }
    if ask.can_write() {
        q.cut_top(GAP);
        let hint = match () {
            () if ask.yes_or_no => tr("Or say what to do instead"),
            () if ask.can_pick() => tr("Or write back"),
            () => tr("Write back"),
        };
        ui.field(q.cut_top(FIELD), Field::reply(&ask.request), hint, Some(g::EDIT), 13.0);
    }
}
