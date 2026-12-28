//! The dial of the timer: a ruler of minutes, turned under a mark by dragging, scrolling or with the arrow keys.
//! Let go, it begins by itself. The same as `dial.js` on Ubuntu.
use crate::app::{App, Tick};
use crate::state::*;
use crate::ui::*;
use crate::views::topic;
use sheen_core::date::countdown;
use sheen_core::i18n::tr;
use sheen_core::rect;

pub const SIZE: (f32, f32) = (416.0, 172.0);
/// From one minute to the next.
const STEP: f32 = 15.0;
const LEAST: f32 = 1.0;
const MOST: f32 = 120.0;
/// How long it rests before the timer begins, in milliseconds: after a drag, and after scrolling, where nothing is let go.
const HELD: u64 = 650;
const SCROLLED: u64 = 1100;
const FRAME: u64 = 15;

impl State {
    /// The minutes it stands at.
    pub fn dial_at(&self) -> f32 {
        let left = || self.timer.as_ref().map(|t| t.left().as_secs_f32() / 60.0);
        self.dial.or_else(left).unwrap_or(self.cfg.home.focus_minutes as f32)
    }
    fn dial_focus(&self) -> bool {
        self.timer.as_ref().map_or(self.dial_at().round() as i64 == self.cfg.home.focus_minutes, |t| t.focus)
    }
}

pub fn draw(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let whole = ui.p.area();
    // Wherever it is taken, it turns.
    ui.spot(whole, tr("Minutes"), 0.0, Act::Dial).glow = None;
    let mut a = whole.inset(20.0, 16.0);
    let ruler = a.cut_bottom(48.0);
    let at = st.dial_at();
    let mut top = a.cut_top(62.0);
    let running = st.timer.as_ref().filter(|_| st.dial.is_none());
    let mut keys = top.cut_right(150.0);
    match &st.timer {
        Some(t) => {
            ui.icon_button(keys.cut_right(36.0).center(36.0, 36.0), g::CLOSE, tr("End"), Act::TimerStop);
            keys.cut_right(4.0);
            let (glyph, label) = if t.paused.is_some() { (g::PLAY, tr("Resume")) } else { (g::PAUSE, tr("Pause")) };
            ui.icon_button(keys.cut_right(36.0).center(36.0, 36.0), glyph, label, Act::TimerPause);
        }
        None => {
            let w = (ui.p.measure(tr("Begin"), 13.0, 600) + 32.0).min(150.0);
            ui.button(keys.cut_right(w).center(w, 34.0), None, tr("Begin"), Kind::Primary, Act::DialDone);
        }
    }
    let count = running.map_or_else(|| (at.round() as i64).to_string(), |t| countdown(t.left().as_secs_f32().ceil() as i64));
    let w = ui.p.measure(&count, 50.0, 600);
    ui.text(&count, top.cut_left(w + 8.0), 50.0, 600, c.text);
    if running.is_none() {
        let mut unit = top;
        unit.y += 11.0;
        ui.text(tr("min"), unit, 16.0, 500, c.dim);
    }
    let name = if st.dial_focus() { tr("Focus") } else { tr("Timer") };
    let paused = running.is_some_and(|t| t.paused.is_some());
    let secs = running.map_or(at.round() as i64 * 60, |t| t.left().as_secs() as i64);
    let ends = st.clock((st.now + secs).div_euclid(60).rem_euclid(1440));
    let note = if paused { format!("{name} · {}", tr("Paused")) } else { format!("{name} · {}", tr("ends at {}").replace("{}", &ends)) };
    ui.text(&note, a.cut_top(18.0), 12.5, 400, c.dim);

    let (middle, reach) = (ruler.cx(), ruler.w / 2.0 / STEP);
    let most = MOST.max(at.ceil());
    for minute in (at - reach).ceil().max(0.0) as i32..=(at + reach).min(most) as i32 {
        let (x, five) = (middle + (minute as f32 - at) * STEP, minute % 5 == 0);
        // It fades towards its ends.
        let seen = ((ruler.w / 2.0 - (x - middle).abs()) / (ruler.w * 0.24)).clamp(0.0, 1.0);
        let (y, h) = if five { (1.0, 21.0) } else { (6.0, 11.0) };
        ui.p.fill(rect(x - 1.0, ruler.y + y, 2.0, h), 1.0, c.text.alpha(if five { 0.9 } else { 0.4 } * seen));
        if five {
            ui.center(&minute.to_string(), rect(x - 20.0, ruler.y + 28.0, 40.0, 16.0), 11.5, 500, c.text.alpha(0.76 * seen));
        }
    }
    ui.p.fill(rect(middle - 1.5, ruler.y, 3.0, 25.0), 1.5, c.accent);
}

impl App {
    pub fn dial_take(&mut self) {
        self.cancel(Tick::Dial);
        self.cancel(Tick::Glide);
    }
    /// Turns it by so many pixels.
    pub fn dial_drag(&mut self, dx: f32) {
        self.dial_to(self.st.dial_at() - dx / STEP);
    }
    fn dial_to(&mut self, minutes: f32) {
        self.st.dial = Some(minutes.clamp(LEAST, MOST.max(self.st.dial_at())));
        self.dirty |= topic::TIMER;
    }
    /// It was let go.
    pub fn dial_drop(&mut self) {
        if self.st.dial.is_some() {
            self.after(Tick::Glide, 0);
            self.after(Tick::Dial, HELD);
        }
    }
    pub fn dial_wheel(&mut self, delta: i32) {
        self.dial_take();
        self.dial_to(self.st.dial_at() + delta as f32 / 120.0);
        self.after(Tick::Dial, SCROLLED);
    }
    pub fn dial_key(&mut self, by: f32) {
        self.dial_take();
        self.dial_to(self.st.dial_at().round() + by);
    }
    /// Closer to the nearest minute.
    pub fn dial_glide(&mut self) {
        let Some(at) = self.st.dial else { return };
        let off = at.round() - at;
        let near = off.abs() < 0.02 || self.motion.reduced;
        self.dial_to(if near { at.round() } else { at + off * 0.3 });
        if !near {
            self.after(Tick::Glide, FRAME);
        }
    }
    /// The timer begins with what the dial stands at. One that ran already goes on with that.
    pub fn dial_done(&mut self) {
        self.dial_take();
        // One that runs and was not turned goes on as it is.
        if self.panel() != Some(&What::Dial) || self.st.timer.is_some() && self.st.dial.is_none() {
            self.st.dial = None;
            return;
        }
        let (secs, focus, ran) = (self.st.dial_at().round().max(LEAST) as i64 * 60, self.st.dial_focus(), self.st.timer.is_some());
        self.st.dial = None;
        self.act_timer(secs, focus);
        if !ran {
            self.close(true);
        }
    }
}
