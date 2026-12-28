//! What the liquid glass of one screen shares: what is behind it (behind.rs) and what it is bent with (bend.rs). Nothing is kept
//! while none of it is seen.
//!
//! The compositor does all of it. What runs here is told by who moves a glass, and once more when that one has stopped: which part of
//! the screen is seen through glass, and how much room each needs. Whatever fails, the glass goes on showing the plain blur.
//!
//! From [Lumbak](https://github.com/Joansitoh/lumbak), copyright (c) 2026 Joansitoh and lumbak contributors, under the MIT license
//! (see THIRD-PARTY.md), and fitted to the glass here.
use crate::behind::{listen, Scene, Seen};
use crate::bend::{Bend, Of, Tools, NEAR};
use crate::gfx::Gfx;
use crate::glass::{put, span};
use sheen_motion::Animated;
use std::cell::{Cell, RefCell};
use std::rc::{Rc, Weak};
use std::time::{Duration, Instant};
use windows::core::{h, Interface, Result, HSTRING};
use windows::Foundation::TypedEventHandler;
use windows::System::{DispatcherQueue, DispatcherQueueTimer};
use windows::Win32::Foundation::{HWND, RECT};
use windows::UI::Composition::{CompositionPropertySet, Compositor, ContainerVisual, Visual};
use windows_numerics::Vector2;

/// How long the bend takes to come over the blur: a picture of a window is empty for a frame.
const COMES: Duration = Duration::from_millis(160);
/// After something moves, how long until it is seen whether it has stopped.
const REST: Duration = Duration::from_millis(300);
/// How long the light takes to go where the pointer went.
const GOES: Duration = Duration::from_millis(140);

pub struct Liquid {
    showing: HWND,
    comp: Compositor,
    queue: DispatcherQueue,
    monitor: RECT,
    scale: f32,
    tools: Tools,
    /// As big as the screen, on no window.
    source: ContainerVisual,
    /// While something is seen through one of the glasses.
    scene: RefCell<Option<Scene>>,
    panes: RefCell<Vec<Pane>>,
    /// "on": 1 once there is something behind, 0 before and if it fails. And the pointer the edges shine by: see [`Of`].
    state: CompositionPropertySet,
    on: Cell<bool>,
    /// Where the pointer was last said to be.
    lit: Cell<Option<(f32, f32)>>,
    /// The screen is ours, and not a full-screen app's.
    ours: Cell<bool>,
    rest: DispatcherQueueTimer,
}

/// A glass: where it is at any time and where it will stop.
pub(crate) struct Pane {
    pub bend: Rc<Bend>,
    /// The numbers of the glass, and the point of it that stays while it grows.
    pub values: [Animated; 5],
    pub anchor: (f32, f32),
    /// It is being carried off the screen, and gone by then.
    pub until: Option<Instant>,
}

impl Pane {
    fn seen(&self, now: Instant) -> bool {
        self.until.is_none_or(|t| now < t)
    }
    fn moving(&self, now: Instant) -> bool {
        self.values.iter().any(|v| !v.settled(now)) || self.until.is_some_and(|t| now < t)
    }
    /// Its left, its top, its right and its foot.
    fn ends(&self, of: impl Fn(&Animated) -> f32) -> [f32; 4] {
        let [px, py, w, h] = [0, 1, 2, 3].map(|i| of(&self.values[i]));
        let (x, y) = (px - w * self.anchor.0, py - h * self.anchor.1);
        [x, y, x + w, y + h]
    }
    /// The part of the screens seen through it, once it is still.
    fn part(&self, monitor: &RECT, near: f32) -> RECT {
        let [l, t, r, b] = self.ends(Animated::target);
        let (x, y) = (monitor.left as f32, monitor.top as f32);
        RECT { left: (x + l - near) as i32, top: (y + t - near) as i32, right: (x + r + near).ceil() as i32, bottom: (y + b + near).ceil() as i32 }
    }
    /// What is behind, from where it is now to where it will stop, and what a spring may go past that.
    fn fit(&self, now: Instant, moving: bool) -> Result<()> {
        let to = self.ends(Animated::target);
        self.bend.fit(if moving { way(self.ends(|v| v.value(now)), to) } else { to }, moving)
    }
}

/// All that something takes on its way from `is` to `to`, swinging a little past it.
fn way(is: [f32; 4], to: [f32; 4]) -> [f32; 4] {
    let past = |i: usize| 0.08 * (is[i] - to[i]).abs();
    [0, 1, 2, 3].map(|i| if i < 2 { is[i].min(to[i]) - past(i) } else { is[i].max(to[i]) + past(i) })
}

thread_local! {
    /// All there are on this thread.
    static ALL: RefCell<Vec<Weak<Liquid>>> = const { RefCell::new(Vec::new()) };
}

fn with(showing: isize, job: impl Fn(&Liquid)) {
    let all: Vec<_> = ALL.with_borrow(|all| all.iter().filter_map(Weak::upgrade).collect());
    all.iter().filter(|one| one.showing.0 as isize == showing).for_each(|one| job(one));
}

/// These are the windows there are, for the glass on that one.
pub(crate) fn look(showing: isize, windows: &[Seen]) {
    with(showing, |one| one.look(windows));
}

impl Liquid {
    /// For the glass in the window `showing`, which covers the screen at `x`, `y`, `w`, `h`.
    pub fn new(gfx: &Gfx, showing: isize, (x, y, w, h): (i32, i32, i32, i32), scale: f32) -> Result<Rc<Self>> {
        let comp = &gfx.compositor;
        let queue = DispatcherQueue::GetForCurrentThread()?;
        let (source, state, rest) = (comp.CreateContainerVisual()?, comp.CreatePropertySet()?, queue.CreateTimer()?);
        // (Cut to the screen: the blur would have the next one's in it.)
        source.SetSize(Vector2 { X: w as f32, Y: h as f32 })?;
        source.SetClip(&comp.CreateInsetClip()?)?;
        [h!("on"), h!("lit"), h!("lx"), h!("ly")].into_iter().try_for_each(|name| state.InsertScalar(name, 0.0))?;
        rest.SetInterval(span(REST))?;
        rest.SetIsRepeating(false)?;
        rest.Tick(&TypedEventHandler::new(move |_, _| {
            with(showing, Liquid::step);
            Ok(())
        }))?;
        let one = Rc::new(Liquid {
            showing: HWND(showing as _),
            comp: comp.clone(),
            queue,
            monitor: RECT { left: x, top: y, right: x + w, bottom: y + h },
            scale,
            tools: Tools::new(comp)?,
            source,
            scene: RefCell::default(),
            panes: RefCell::default(),
            state,
            on: Cell::new(false),
            lit: Cell::default(),
            ours: Cell::new(true),
            rest,
        });
        ALL.with_borrow_mut(|all| {
            all.retain(|one| one.strong_count() > 0);
            all.push(Rc::downgrade(&one));
        });
        Ok(one)
    }

    pub(crate) fn bend(&self, glass: &CompositionPropertySet, root: &Visual, dark: bool) -> Result<Rc<Bend>> {
        let of = Of { tools: &self.tools, source: &self.source.cast()?, glass, root, state: &self.state, scale: self.scale, dark };
        Ok(Rc::new(Bend::new(&self.comp, &of)?))
    }
    /// How much of `v` there is, once what is behind is bent: less of a tint than over the plain blur.
    pub(crate) fn thin(&self, v: &Visual, less: f32) -> Result<()> {
        let e = self.comp.CreateExpressionAnimationWithExpression(&HSTRING::from(format!("1 - {less} * l.on")))?;
        e.SetReferenceParameter(h!("l"), &self.state)?;
        v.StartAnimation(h!("Opacity"), &e)
    }

    /// This glass moves like this from now on.
    pub(crate) fn lay(&self, pane: Pane) {
        let mut panes = self.panes.borrow_mut();
        match panes.iter_mut().find(|p| Rc::ptr_eq(&p.bend, &pane.bend)) {
            Some(p) => *p = pane,
            None => panes.push(pane),
        }
        drop(panes);
        self.step();
    }
    pub(crate) fn forget(&self, bend: &Rc<Bend>) {
        let before = self.panes.borrow().len();
        self.panes.borrow_mut().retain(|p| !Rc::ptr_eq(&p.bend, bend));
        if self.panes.borrow().len() != before {
            self.step();
        }
    }
    /// The screen is somebody else's (a full-screen app), or ours again.
    pub fn show(&self, on: bool) {
        if self.ours.replace(on) != on {
            self.step();
        }
    }

    /// See to what is behind, as the glasses are now: while one moves all there is counts, and once they are still only what is
    /// under one (the rest would have the glass drawn again for all it paints).
    fn step(&self) {
        let (now, near) = (Instant::now(), NEAR * self.scale);
        let panes = self.panes.borrow();
        let mut moving = false;
        for pane in panes.iter().filter(|p| p.seen(now)) {
            let goes = pane.moving(now);
            moving |= goes;
            _ = pane.fit(now, goes);
        }
        if moving {
            _ = self.rest.Start();
        }
        let parts: Vec<RECT> = if moving { vec![self.monitor] } else { panes.iter().filter(|p| p.seen(now)).map(|p| p.part(&self.monitor, near)).filter(|p| meet(p, &self.monitor)).collect() };
        drop(panes);
        let mut scene = self.scene.borrow_mut();
        if !self.ours.get() || parts.is_empty() {
            if scene.take().is_some() {
                listen(self.showing.0 as isize, None);
            }
            drop(scene);
            return self.turn(false);
        }
        match &mut *scene {
            Some(scene) => scene.through(parts),
            None => {
                *scene = Some(Scene::new(&self.comp, self.showing, self.source.clone(), self.monitor, parts));
                listen(self.showing.0 as isize, Some(self.queue.clone()));
            }
        }
    }
    fn look(&self, windows: &[Seen]) {
        let there = self.scene.borrow_mut().as_mut().is_some_and(|scene| scene.look(windows));
        if there {
            self.turn(true);
        }
    }

    /// The pointer is there, px of the screen, or on nothing of ours: the edges near it shine. (A few px are nothing to follow.)
    pub fn light(&self, at: Option<(f32, f32)>) -> Result<()> {
        let was = self.lit.get();
        if at.is_none() && was.is_none() || at.zip(was).is_some_and(|(at, was)| (at.0 - was.0).hypot(at.1 - was.1) < 3.0 * self.scale) {
            return Ok(());
        }
        self.lit.set(at);
        if let Some((x, y)) = at {
            // (It comes where the pointer is, and only then goes with it.)
            for (name, to) in [(h!("lx"), x), (h!("ly"), y)] {
                if was.is_some() {
                    self.go(name, to, GOES)?
                } else {
                    self.set(name, to)?
                }
            }
        }
        if at.is_some() != was.is_some() {
            self.go(h!("lit"), at.is_some() as u8 as f32, GOES)?;
        }
        Ok(())
    }

    /// The bend comes over the blur; or it is gone at once, seen by nobody.
    fn turn(&self, on: bool) {
        if self.on.replace(on) != on {
            _ = if on { self.go(h!("on"), 1.0, COMES) } else { self.set(h!("on"), 0.0) };
        }
    }
    fn go(&self, name: &HSTRING, to: f32, time: Duration) -> Result<()> {
        let way = self.comp.CreateScalarKeyFrameAnimation()?;
        way.InsertKeyFrame(1.0, to)?;
        way.SetDuration(span(time))?;
        self.state.StartAnimation(name, &way)
    }
    fn set(&self, name: &HSTRING, to: f32) -> Result<()> {
        self.state.InsertScalar(name, to)?;
        put(&self.state, name, to)
    }
}

impl Drop for Liquid {
    fn drop(&mut self) {
        _ = self.rest.Stop();
        listen(self.showing.0 as isize, None);
    }
}

pub(crate) fn meet(a: &RECT, b: &RECT) -> bool {
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_way_holds_both_ends_and_the_swing() {
        let [l, t, r, b] = way([100.0, 900.0, 200.0, 950.0], [50.0, 400.0, 250.0, 950.0]);
        assert!(l < 50.0 && t < 400.0 && r > 250.0 && b == 950.0, "{l} {t} {r} {b}");
    }
}
