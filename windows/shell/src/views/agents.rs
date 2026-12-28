//! The agents of Starling: who waits, who works, who is done, and a yes or no where that is enough.
use super::bar::{doing, utc};
use crate::state::*;
use crate::ui::*;
use sheen_compose::painter::Shared;
use sheen_core::agents::Phase;
use sheen_core::color::Color;
use sheen_core::i18n::{plural, span, tr};
use sheen_core::{rect, Rect};
use sheen_helper::feed::{Agent, Ask, Doing, Link, Question};

const W: f32 = 404.0;
const PAD: f32 = 18.0;
const TITLE: f32 = 34.0;
const HEAD: f32 = 62.0;
const BUTTONS: f32 = 44.0;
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
    if q.can_allow() {
        h
    } else {
        h.min(START)
    }
}
fn height(sh: &Shared, a: &Agent) -> f32 {
    HEAD + a.question.as_ref().map_or(0.0, |q| text_height(sh, q) + 16.0 + 10.0 + BUTTONS)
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
    q.cut_top(10.0);
    let row = rect(q.x, q.y, q.w, 32.0);
    if !ask.can_allow() {
        ui.button(row, None, if ask.yes_or_no { tr("Read it in Starling") } else { tr("Answer in Starling") }, Kind::Normal, open());
    } else if st.answered != ask.request {
        let answer = |yes| Act::Ask(Ask::Answer { agent: a.id.clone(), request: ask.request.clone(), generation: ask.generation, yes });
        let cells = row.columns(2, 8.0);
        ui.button(cells[0], None, tr("Deny"), Kind::Normal, answer(false));
        ui.button(cells[1], None, tr("Allow"), Kind::Primary, answer(true));
    }
}
