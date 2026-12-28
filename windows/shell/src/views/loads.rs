//! What a browser is getting, one line each. The same as on Ubuntu, without how far it is: browsers don't tell here.
use crate::state::*;
use crate::ui::*;
use sheen_core::i18n::tr;
use sheen_core::rect;

const ROW: f32 = 52.0;
const PAD: f32 = 16.0;
const MOST: usize = 4;

pub fn size(st: &State) -> (f32, f32) {
    (380.0, PAD * 2.0 + st.loads.len().clamp(1, MOST) as f32 * ROW)
}

pub fn draw(ui: &mut Ui) {
    let (st, c) = (ui.st, ui.c);
    let mut a = ui.p.area().inset(PAD + 4.0, PAD);
    if st.loads.is_empty() {
        return ui.center(tr("Nothing is on its way"), a, 13.0, 400, c.dim);
    }
    for d in st.loads.iter().take(MOST) {
        let mut r = a.cut_top(ROW);
        ui.p.icon(g::DOWNLOAD, r.cut_left(26.0), 20.0, c.accent);
        r.cut_left(12.0);
        ui.text(name(d), rect(r.x, r.y + 7.0, r.w, 20.0), 14.0, 600, c.text);
        ui.text(&note(d), rect(r.x, r.y + 27.0, r.w, 17.0), 12.5, 400, c.dim);
    }
}

pub fn name(d: &sheen_platform::downloads::Download) -> &str {
    d.name.as_deref().unwrap_or(tr("A download"))
}
fn note(d: &sheen_platform::downloads::Download) -> String {
    let got = tr("{} so far").replace("{}", &bytes(d.got));
    if d.speed == 0 {
        got
    } else {
        format!("{got} · {}", super::bar::speed(d.speed as f64))
    }
}
