//! The first run: what this is, how it should look, and the pairing with Starling. The same three steps as on Ubuntu.
use crate::state::*;
use crate::ui::*;
use sheen_core::config::Theme;
use sheen_core::i18n::tr;
use sheen_core::{rect, Rect};
use sheen_helper::feed::Link;
use std::rc::Rc;

pub const SIZE: (f32, f32) = (540.0, 430.0);

pub fn draw(ui: &mut Ui, step: u8) {
    let (st, c) = (ui.st, ui.c);
    let mut a = ui.p.area().inset(34.0, 30.0);
    let mut foot = a.cut_bottom(40.0);
    if st.offer {
        return offer(ui, a, foot);
    }
    for i in 0..3u8 {
        let on = i == step;
        ui.p.fill(rect(foot.x + i as f32 * 14.0 + if i > step { 14.0 } else { 0.0 }, foot.cy() - 3.5, if on { 21.0 } else { 7.0 }, 7.0), 3.5, if on { c.accent } else { c.track });
    }
    let next = foot.cut_right(140.0);
    if step > 0 {
        ui.button(foot.cut_right(110.0).inset(6.0, 0.0), None, tr("Back"), Kind::Quiet, Act::Open(What::Welcome(step - 1)));
    }
    match step {
        0 => {
            let apart = st.cfg.bar.apart();
            name(ui, &mut a, tr("An island and a dock in place of the taskbar. Quit at any time and it comes back."));
            let dock = if apart { tr("Push the lower edge of the screen to call the dock") } else { tr("Quit at any time and your taskbar comes back") };
            let isle = if apart { tr("Push the upper edge to call the island") } else { tr("You can change all of this later in settings.") };
            points(ui, &mut a, &[(g::DOWN, dock), (g::UP, isle), (g::KEYBOARD, tr("The Windows key opens Start and search")), (g::SHIELD, tr("No account, no tracking, everything stays on this PC"))]);
            ui.button(next, None, tr("Continue"), Kind::Primary, Act::Open(What::Welcome(1)));
        }
        1 => {
            head(ui, &mut a, tr("How should it look?"), tr("You can change all of this later in settings."));
            ui.text(tr("Theme"), a.cut_top(26.0), 12.5, 600, c.dim);
            let t = st.cfg.look.theme;
            let set = |t: Theme| Act::Set(Rc::new(move |c| c.look.theme = t));
            ui.segments(
                a.cut_top(42.0),
                &[(tr("Dark").into(), t == Theme::Dark, set(Theme::Dark)), (tr("Light").into(), t == Theme::Light, set(Theme::Light)), (tr("Like Windows").into(), t == Theme::Auto, set(Theme::Auto))],
            );
            a.cut_top(14.0);
            ui.text(tr("Accent"), a.cut_top(26.0), 12.5, 600, c.dim);
            super::settings::accents(ui, a.cut_top(40.0));
            ui.button(next, None, tr("Continue"), Kind::Primary, Act::Open(What::Welcome(2)));
        }
        _ => {
            let paired = matches!(st.starling.link, Link::Up | Link::Away);
            head(ui, &mut a, tr("Pair with Starling"), "");
            a.y -= 24.0;
            let words = if paired {
                tr("Paired with {}").replace("{}", &st.starling.machine)
            } else {
                tr("See your agents in the dock and answer them there. On the computer with Starling, run “starlingd pair” and paste its link here.").into()
            };
            let h = ui.para(&words, a, 14.0, c.dim);
            a.cut_top(h + 20.0);
            if paired {
                ui.p.icon(g::CHECK, a.cut_top(44.0).cut_left(44.0), 26.0, c.good);
                ui.button(next, None, tr("Start"), Kind::Primary, Act::Close);
                return;
            }
            ui.field(a.cut_top(42.0), Field::Pair, tr("Link or code from “starlingd pair”"), Some(g::LINK), 13.5);
            a.cut_top(10.0);
            if st.draft(Field::Pair).trim().is_empty() {
                ui.button(next, None, tr("Not now"), Kind::Normal, Act::Close);
            } else {
                ui.button(next, None, tr("Pair"), Kind::Primary, Act::Submit(Field::Pair));
            }
        }
    }
}
fn points(ui: &mut Ui, a: &mut Rect, list: &[(char, &str)]) {
    for (glyph, t) in list {
        let mut r = a.cut_top(30.0);
        ui.p.icon(*glyph, r.cut_left(20.0), 15.0, ui.c.accent);
        r.cut_left(12.0);
        ui.text(t, r, 13.5, 400, ui.c.text);
    }
}
fn name(ui: &mut Ui, a: &mut Rect, text: &str) {
    mark(ui, rect(a.x, a.y, 44.0, 44.0));
    a.cut_top(62.0);
    ui.text(&tr("This is {}").replace("{}", sheen_core::APP), a.cut_top(36.0), 26.0, 600, ui.c.text);
    a.cut_top(6.0);
    let h = ui.para(text, *a, 14.0, ui.c.dim);
    a.cut_top(h + 20.0);
}
/// The only page of a file that was downloaded and opened.
fn offer(ui: &mut Ui, mut a: Rect, mut foot: Rect) {
    name(ui, &mut a, tr("Installing puts it into your own programs, without an administrator. You can remove it under Installed apps."));
    points(ui, &mut a, &[(g::SHIELD, tr("No account, no tracking, everything stays on this PC")), (g::RESTART, tr("Quit at any time and your taskbar comes back"))]);
    ui.button(foot.cut_right(140.0), None, tr("Install"), Kind::Primary, Act::Install);
    ui.button(foot.cut_right(150.0).inset(6.0, 0.0), None, tr("Only try it"), Kind::Quiet, Act::Close);
}
fn head(ui: &mut Ui, a: &mut Rect, title: &str, sub: &str) {
    ui.text(title, a.cut_top(36.0), 24.0, 600, ui.c.text);
    ui.text(sub, a.cut_top(24.0), 13.5, 400, ui.c.dim);
    a.cut_top(18.0);
}
/// The mark of the app.
pub fn mark(ui: &Ui, r: Rect) {
    ui.picture(&IconRef::App(crate::icons::MARK.into()), r);
}
