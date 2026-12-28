//! The liquid look of one piece of glass, by the compositor alone: what is behind it (behind.rs), blurred a little, seen through
//! rings one inside the other that each shrink it a bit differently, and light on its edge.
//!
//! What is behind is drawn and blurred again each time it, its place or its size is another, which on a panel takes longer than a
//! frame. So it is a still piece of the screen, as big as all the way the glass is going to take, and the glass goes over it: only
//! the rings, which are told where they are, are drawn at each frame. And once more for each brush with a place of its own: so there
//! is one brush that all the rings share, and the map of each is told inside its effect.
//! Everything is tied by expressions to the numbers of the glass, as the rest of it is: nothing of ours runs while it moves.
//!
//! From [Lumbak](https://github.com/Joansitoh/lumbak), copyright (c) 2026 Joansitoh and lumbak contributors, under the MIT license
//! (see THIRD-PARTY.md), and fitted to the glass here.
use crate::effect;
use std::cell::Cell;
use windows::core::{h, Interface, Result, HSTRING};
use windows::UI::Color;
use windows::UI::Composition::*;
use windows_numerics::{Vector2, Vector3};

/// From the rim to where the glass is flat. Fewer are seen as steps in a thin line that goes under a pill.
const RINGS: usize = 14;
/// The blur's deviation on a pill and on a panel, px at 100 %.
const BLUR: (f32, f32) = (3.2, 11.0);
/// How far out of the glass what is behind still colours it, px at 100 %: little, as the rim looks in.
pub(crate) const NEAR: f32 = 6.0;
/// How much of the light on the edge there is.
const LIGHT: f32 = 0.5;
/// How much less far in red is seen at the edge, and how much further blue; and in how many rings from the rim: further in it is less
/// than half a px.
const PARTS: f32 = 0.18;
const PARTED: usize = 6;
/// How much brighter what is behind is seen at the rim, and less and less in those rings: the edge glows with its colours.
const GLOW: f32 = 1.2;
/// How far from the pointer the edge shines, px at 100 %, and how much.
const GLINT: (f32, f32) = (120.0, 0.7);
/// The surfaces grow by so many px at once: a new size is a new surface.
const STEP: f32 = 64.0;

/// What all the glass of a screen is bent with.
pub(crate) struct Tools {
    /// Under light glass and under dark.
    soft: [CompositionEffectFactory; 2],
    bent: CompositionEffectFactory,
    parted: CompositionEffectFactory,
}

impl Tools {
    pub fn new(comp: &Compositor) -> Result<Self> {
        Ok(Tools { soft: [effect::frost(comp, false)?, effect::frost(comp, true)?], bent: effect::bent(comp)?, parted: effect::parted(comp)? })
    }
}

/// Many visuals over a glass. The compositor goes through each of them at every frame that anything on the screen changes: so while
/// the glass is still there is one picture of them in their place, which it draws again only if something in it changes. On its way
/// they are there themselves: a picture of another size is another surface.
struct Kept {
    visual: ContainerVisual,
    live: ContainerVisual,
    of: CompositionVisualSurface,
    picture: SpriteVisual,
    is: Cell<bool>,
}

impl Kept {
    /// Of nothing yet: it goes into `live`, which has the size of the glass.
    fn new(comp: &Compositor) -> Result<Self> {
        let (visual, live, picture) = (comp.CreateContainerVisual()?, comp.CreateContainerVisual()?, comp.CreateSpriteVisual()?);
        // (What a surface is of has nobody over it to be as smooth as: without this every curve in it goes in steps.)
        live.SetBorderMode(CompositionBorderMode::Soft)?;
        visual.Children()?.InsertAtTop(&live)?;
        let (of, brush) = surface(comp, &live.cast()?)?;
        picture.SetBrush(&brush)?;
        Ok(Kept { visual, live, of, picture, is: Cell::new(false) })
    }

    /// Still, and that big; or on its way.
    fn keep(&self, still: Option<(f32, f32)>) -> Result<()> {
        if let Some((w, h)) = still {
            let size = Vector2 { X: w.ceil(), Y: h.ceil() };
            self.of.SetSourceSize(size)?;
            self.picture.SetSize(size)?;
        }
        if self.is.replace(still.is_some()) == still.is_some() {
            return Ok(());
        }
        let all = self.visual.Children()?;
        all.RemoveAll()?;
        if still.is_some() {
            all.InsertAtTop(&self.picture)
        } else {
            all.InsertAtTop(&self.live)
        }
    }
}

pub(crate) struct Bend {
    comp: Compositor,
    /// The rings, under the tint; and the light, over it.
    rings: Kept,
    light: Kept,
    behind: CompositionVisualSurface,
    soft: SpriteVisual,
    blurred: CompositionVisualSurface,
    near: f32,
    pub dark: bool,
    /// Where the glass is: "x", "y", "w", "h", "r" in its window; "cx", "cy" how far it is carried from there; "mx", "my" where that is.
    place: CompositionPropertySet,
    /// What the expressions count with; and among it ("rx", "ry") where on the screen what is behind starts.
    numbers: CompositionPropertySet,
    /// The piece of the screen there is behind: its left, its top, its right and its foot.
    has: Cell<[f32; 4]>,
}

/// The piece of the screen to have behind for a glass that takes `at` (left, top, right, foot), with `had` there already: on its way
/// (`moves`), no less than there is, for the one it is going over not to change under it.
fn piece(at: [f32; 4], had: [f32; 4], moves: bool) -> [f32; 4] {
    let [l, t, r, b] = at;
    if !moves {
        let (l, t) = (l.floor(), t.floor());
        let long = |v: f32| (v / STEP).ceil().max(1.0) * STEP;
        return [l, t, l + long(r - l), t + long(b - t)];
    }
    let holds = had[0] <= l && had[1] <= t && had[2] >= r && had[3] >= b;
    let out = [(l / STEP).floor() * STEP, (t / STEP).floor() * STEP, (r / STEP).ceil() * STEP, (b / STEP).ceil() * STEP];
    match had {
        _ if holds => had,
        [x, _, right, _] if x == right => out,
        _ => [out[0].min(had[0]), out[1].min(had[1]), out[2].max(had[2]), out[3].max(had[3])],
    }
}

/// Of ring `n`: where it starts, from the rim (0) to where the glass is flat (1), and how much of all the way in it looks. The
/// edge is a quarter of a circle: flat where it meets the middle, steep at the rim.
fn ring(n: usize) -> (f32, f32) {
    let at = n as f32 / RINGS as f32;
    let t = 1.0 - (at + 0.5 / RINGS as f32);
    (at, if n == RINGS { 0.0 } else { 1.0 - (1.0 - t * t).sqrt() })
}

fn surface(comp: &Compositor, of: &Visual) -> Result<(CompositionVisualSurface, CompositionSurfaceBrush)> {
    let surface = comp.CreateVisualSurface()?;
    surface.SetSourceVisual(of)?;
    let brush = comp.CreateSurfaceBrushWithSurface(&surface)?;
    brush.SetStretch(CompositionStretch::None)?;
    brush.SetHorizontalAlignmentRatio(0.0)?;
    brush.SetVerticalAlignmentRatio(0.0)?;
    Ok((surface, brush))
}

/// What a bend is made of.
pub(crate) struct Of<'a> {
    pub tools: &'a Tools,
    /// Px for px the screen.
    pub source: &'a Visual,
    /// The numbers of the glass, and what its movements by itself go to.
    pub glass: &'a CompositionPropertySet,
    pub root: &'a Visual,
    /// The numbers of the lens. "on": how much of the bend has come over the blur. "lit", "lx", "ly": whether the pointer is there, and where.
    pub state: &'a CompositionPropertySet,
    pub scale: f32,
    pub dark: bool,
}

impl Bend {
    pub fn new(comp: &Compositor, of: &Of) -> Result<Self> {
        let Of { tools, source, glass: g, root, state, scale: s, dark } = *of;
        let (p, q) = (comp.CreatePropertySet()?, comp.CreatePropertySet()?);
        ["rx", "ry"].iter().try_for_each(|name| q.InsertScalar(&HSTRING::from(*name), 0.0))?;
        ["cx", "cy"].iter().try_for_each(|name| p.InsertScalar(&HSTRING::from(*name), 0.0))?;
        let tie = |what: &CompositionObject, property: &str, to: &str| -> Result<()> {
            let e = comp.CreateExpressionAnimationWithExpression(&HSTRING::from(to))?;
            // (Only what it speaks of: each is one more thing it waits for.)
            for (name, set) in [("p", &p), ("q", &q), ("l", state), ("g", g)] {
                if to.contains(&format!("{name}.")) {
                    e.SetReferenceParameter(&HSTRING::from(name), set)?;
                }
            }
            if to.contains("o.") {
                e.SetReferenceParameter(h!("o"), root)?;
            }
            what.StartAnimation(&HSTRING::from(property), &e)
        };
        for (name, to) in [("x", "g.px - g.w * g.ax"), ("y", "g.py - g.h * g.ay"), ("w", "g.w"), ("h", "g.h"), ("r", "g.r"), ("mx", "p.x + p.cx + o.Offset.X"), ("my", "p.y + p.cy + o.Offset.Y")] {
            p.InsertScalar(&HSTRING::from(name), 0.0)?;
            tie(&p.cast()?, name, to)?;
        }
        let number = |name: &str, to: &str| -> Result<()> {
            q.InsertScalar(&HSTRING::from(name), 0.0)?;
            tie(&q.cast()?, name, to)
        };

        // How big it is, 0 a pill and 1 a panel: a big one is thicker, so it bends and blurs more. How wide its edge is and how far
        // in the rim looks. And how long each end is: rounder than the glass, so that a square corner doesn't fold the picture.
        let least = "Min(p.w, p.h)";
        let part = format!("Clamp(({least} - {}) / {}, 0, 1)", 48.0 * s, 192.0 * s);
        number("big", &format!("{part} * {part} * (3 - 2 * {part})"))?;
        number("band", &format!("Min(0.4 * {least}, {} + {} * q.big)", 16.0 * s, 10.0 * s))?;
        number("bend", &format!("Min(0.55 * {least}, {} + {} * q.big)", 22.0 * s, 22.0 * s))?;
        number("round", &format!("Min(p.r, {least} / 2)"))?;
        number("end", &format!("Floor(Min(Max(q.round * 1.5, 0.36 * {least}), {least} / 2))"))?;
        number("rim", "Ceil(Max(q.round, q.band)) + 1")?;

        // What is behind and as far around as the blur reaches, blurred; and of that, only as far as the glass goes. (How much, in
        // steps too small to be seen: each is all of it again.)
        let near = (NEAR * s).ceil();
        let (behind, sharp) = surface(comp, source)?;
        let (off_x, off_y) = ("(q.rx - p.mx)", "(q.ry - p.my)");
        let soft = comp.CreateSpriteVisual()?;
        let frost = tools.soft[dark as usize].CreateBrush()?;
        frost.SetSourceParameter(h!("what"), &sharp)?;
        tie(&frost.cast()?, "Blur.BlurAmount", &format!("{} + {} * Round(q.big * 4) / 4", BLUR.0 * s, (BLUR.1 - BLUR.0) * s))?;
        soft.SetBrush(&frost)?;
        let (blurred, shown) = surface(comp, &soft.cast()?)?;
        blurred.SetSourceOffset(Vector2 { X: near, Y: near })?;

        let whole = Vector2 { X: 1.0, Y: 1.0 };
        let sized = |kept: &Kept| -> Result<()> {
            // (By itself, for it is also what a surface is of.)
            tie(&kept.live.cast()?, "Size", "Vector2(p.w, p.h)")?;
            tie(&kept.visual.cast()?, "Offset", "Vector3(p.x, p.y, 0)")
        };
        let rings = Kept::new(comp)?;
        sized(&rings)?;
        tie(&rings.visual.cast()?, "Opacity", "l.on")?;
        let glass = &rings.live;
        for n in 0..=RINGS {
            // How much bigger a px gets going out from the middle of an end, along; and from the middle, across.
            let (at, looks) = ring(n);
            for (name, half) in [("u", "q.end"), ("v", "p.h / 2")] {
                for (colour, more) in [("", 0.0), ("r", -PARTS), ("b", PARTS)].into_iter().take(if n < PARTED { 3 } else { 1 }) {
                    number(&format!("{name}{colour}{n}"), &format!("1 / Max(1 - {} * q.bend / Max({half} - {at} * q.band, 1), 0.05)", looks * (1.0 + more)))?;
                }
            }
        }
        // Its two ends are bent all around and what is between them only across: a line that goes under it stays straight. And only
        // along the edge, which is all that shows of them: they are one over the other, and all over a panel that would be so many
        // times its size at each frame. The part of an end by the rim goes from top to foot, and the rest in its first lines and its
        // last ones, as what is between the ends.
        let (one, other, first, last) = (Some("q.end"), Some("(p.w - q.end)"), Some(("0", "q.rim")), Some(("(p.h - q.rim)", "p.h")));
        let sides = [
            (one, "0", "q.rim", None),
            (one, "q.rim", "q.end", first),
            (one, "q.rim", "q.end", last),
            (None, "q.end", "(p.w - q.end)", first),
            (None, "q.end", "(p.w - q.end)", last),
            (other, "(p.w - q.end)", "(p.w - q.rim)", first),
            (other, "(p.w - q.end)", "(p.w - q.rim)", last),
            (other, "(p.w - q.rim)", "p.w", None),
        ];
        let mut columns = Vec::new();
        for (around, from, to, lines) in sides {
            let column = comp.CreateContainerVisual()?;
            column.SetRelativeSizeAdjustment(whole)?;
            let clip = comp.CreateInsetClip()?;
            tie(&clip.cast()?, "LeftInset", from)?;
            tie(&clip.cast()?, "RightInset", &format!("p.w - {to}"))?;
            if let Some((from, to)) = lines {
                tie(&clip.cast()?, "TopInset", from)?;
                tie(&clip.cast()?, "BottomInset", &format!("p.h - {to}"))?;
            }
            column.SetClip(&clip)?;
            glass.Children()?.InsertAtTop(&column)?;
            columns.push((around, column));
        }
        // (Where it is flat what is behind is seen as it is: that is one, over all.)
        let middle = comp.CreateContainerVisual()?;
        middle.SetRelativeSizeAdjustment(whole)?;
        glass.Children()?.InsertAtTop(&middle)?;
        let middle = [(None, middle)];
        for n in 0..=RINGS {
            let outline = comp.CreateRoundedRectangleGeometry()?;
            let inside = format!("{} * q.band", ring(n).0);
            tie(&outline.cast()?, "Offset", &format!("Vector2({inside}, {inside})"))?;
            tie(&outline.cast()?, "Size", &format!("Vector2(Max(p.w - 2 * {inside}, 0), Max(p.h - 2 * {inside}, 0))"))?;
            tie(&outline.cast()?, "CornerRadius", &format!("Vector2(1, 1) * Max(q.round - {inside}, 0)"))?;
            // (The first is all of the glass, which is cut already.)
            let clip = (n > 0).then(|| comp.CreateGeometricClipWithGeometry(&outline)).transpose()?;
            // (One for each of the three maps there are, whatever strips show it.)
            let mut brushes: Vec<(Option<&str>, CompositionEffectBrush)> = Vec::new();
            for (around, column) in if n == RINGS { &middle[..] } else { &columns } {
                let made = brushes.iter().find(|(of, _)| of == around).map(|(_, brush)| brush.clone());
                let brush = match made {
                    Some(brush) => brush,
                    None => {
                        let parted = n < PARTED;
                        let brush = if parted { &tools.parted } else { &tools.bent }.CreateBrush()?;
                        if parted {
                            brush.Properties()?.InsertScalar(h!("Glow.ExposureValue"), GLOW * (1.0 - n as f32 / PARTED as f32).powf(1.5))?;
                        }
                        for (map, name, colour) in [("Map", h!("what"), ""), ("Red", h!("red"), "r"), ("Blue", h!("blue"), "b")].into_iter().take(if parted { 3 } else { 1 }) {
                            brush.SetSourceParameter(name, &shown)?;
                            let (u, v) = (format!("q.u{colour}{n}"), format!("q.v{colour}{n}"));
                            let (u, by) = around.map_or(("1".into(), off_x.to_string()), |mid| (u.clone(), format!("{mid} * (1 - {u}) + {u} * {off_x}")));
                            let off = format!("p.h / 2 * (1 - {v}) + {v} * {off_y}");
                            tie(&brush.cast()?, &format!("{map}.TransformMatrix"), &format!("Matrix3x2({u}, 0, 0, {v}, {by}, {off})"))?;
                        }
                        brushes.push((*around, brush.clone()));
                        brush
                    }
                };
                let sprite = comp.CreateSpriteVisual()?;
                sprite.SetRelativeSizeAdjustment(whole)?;
                sprite.SetBrush(&brush)?;
                if let Some(clip) = &clip {
                    sprite.SetClip(clip)?;
                }
                column.Children()?.InsertAtTop(&sprite)?;
            }
        }

        let light = Kept::new(comp)?;
        sized(&light)?;
        light.live.Children()?.InsertAtTop(&shine(comp, &tie, s)?)?;
        tie(&light.visual.cast()?, "Opacity", "l.on * (1 - 0.2 * q.big)")?;
        Ok(Bend { comp: comp.clone(), rings, light, behind, soft, blurred, near, dark, place: p, numbers: q, has: Default::default() })
    }

    /// The rings, to be put under the tint, and the light, to be put over it: in the glass's window, cut to its shape by whoever holds them.
    pub fn parts(&self) -> [&ContainerVisual; 2] {
        [&self.rings.visual, &self.light.visual]
    }

    /// Something else takes the glass from its place and back.
    pub fn carried(&self, by: &Visual) -> Result<()> {
        for (name, to) in [(h!("cx"), h!("c.Offset.X")), (h!("cy"), h!("c.Offset.Y"))] {
            let e = self.comp.CreateExpressionAnimationWithExpression(to)?;
            e.SetReferenceParameter(h!("c"), by)?;
            self.place.StartAnimation(name, &e)?;
        }
        Ok(())
    }

    /// Have what is behind all that the glass takes: from its left and its top to its right and its foot, px of the screen.
    pub fn fit(&self, at: [f32; 4], moves: bool) -> Result<()> {
        let still = (!moves).then_some((at[2] - at[0], at[3] - at[1]));
        [&self.rings, &self.light].into_iter().try_for_each(|kept| kept.keep(still))?;
        let was = self.has.get();
        // (The dock comes over the edge of the screen: a bit more at its foot.)
        let has @ [l, t, r, b] = piece([at[0], at[1], at[2], at[3] + 2.0 * self.near], was, moves);
        if has == was {
            return Ok(());
        }
        self.has.set(has);
        self.numbers.InsertScalar(h!("rx"), l)?;
        self.numbers.InsertScalar(h!("ry"), t)?;
        self.behind.SetSourceOffset(Vector2 { X: l - self.near, Y: t - self.near })?;
        let (own, all) = (Vector2 { X: r - l, Y: b - t }, Vector2 { X: r - l + 2.0 * self.near, Y: b - t + 2.0 * self.near });
        self.behind.SetSourceSize(all)?;
        self.soft.SetSize(all)?;
        self.blurred.SetSourceSize(own)
    }
}

/// White, that much of it.
fn white(much: f32) -> Color {
    Color { A: (much * 255.0).round() as u8, R: 255, G: 255, B: 255 }
}

/// The light comes from the top left, and out at the bottom right: a thin line, brightest there and faint at the other two corners.
fn shine(comp: &Compositor, tie: &impl Fn(&CompositionObject, &str, &str) -> Result<()>, scale: f32) -> Result<ShapeVisual> {
    let whole = Vector2 { X: 1.0, Y: 1.0 };
    let light = comp.CreateShapeVisual()?;
    light.SetRelativeSizeAdjustment(whole)?;
    light.SetOffset(Vector3::default())?;
    let outline = comp.CreateRoundedRectangleGeometry()?;
    tie(&outline.cast()?, "Size", "Vector2(p.w, p.h)")?;
    tie(&outline.cast()?, "CornerRadius", "Vector2(q.round, q.round)")?;
    // Across the glass from one corner to its middle, and mirrored: how bright the line is where a corner is, half way
    // around it and where it ends. (How much of it looks at the light says how far along that is.)
    for (start, way, much) in [("0", 1, [0.55, 0.38, 0.0]), ("p.w", -1, [0.28, 0.44, 0.66])] {
        let brush = comp.CreateLinearGradientBrush()?;
        brush.SetMappingMode(CompositionMappingMode::Absolute)?;
        brush.SetExtendMode(CompositionGradientExtendMode::Mirror)?;
        tie(&brush.cast()?, "StartPoint", &format!("Vector2({start} + 0 * p.w, 0)"))?;
        tie(&brush.cast()?, "EndPoint", &format!("Vector2({start} + {way} * (p.w + p.h) / 4, (p.w + p.h) / 4)"))?;
        for (at, much) in [0.414, 0.49, 0.707].into_iter().zip(much) {
            let stop = comp.CreateColorGradientStopWithOffsetAndColor(0.0, white(LIGHT * much))?;
            tie(&stop.cast()?, "Offset", &format!("{} * q.round / (p.w + p.h)", 8f32.sqrt() * at))?;
            brush.ColorStops()?.Append(&stop)?;
        }
        let shape = comp.CreateSpriteShapeWithGeometry(&outline)?;
        shape.SetStrokeBrush(&brush)?;
        // (Half of it is out of the glass, which cuts it.)
        shape.SetStrokeThickness(2.9 * scale)?;
        light.Shapes()?.Append(&shape)?;
    }
    // And where the pointer is near, more: it goes along the edge with it.
    let near = comp.CreateRadialGradientBrush()?;
    near.SetMappingMode(CompositionMappingMode::Absolute)?;
    near.SetEllipseRadius(Vector2 { X: GLINT.0 * scale, Y: GLINT.0 * scale })?;
    tie(&near.cast()?, "EllipseCenter", "Vector2(l.lx - p.mx, l.ly - p.my)")?;
    for (at, much) in [(0.0, 1.0), (0.35, 0.62), (0.7, 0.16), (1.0, 0.0)] {
        near.ColorStops()?.Append(&comp.CreateColorGradientStopWithOffsetAndColor(at, white(GLINT.1 * much))?)?;
    }
    let shape = comp.CreateSpriteShapeWithGeometry(&outline)?;
    shape.SetStrokeBrush(&near)?;
    shape.SetStrokeThickness(2.9 * scale)?;
    let glint = comp.CreateShapeVisual()?;
    glint.SetRelativeSizeAdjustment(whole)?;
    glint.Shapes()?.Append(&shape)?;
    tie(&glint.cast()?, "Opacity", "l.lit")?;
    light.Children()?.InsertAtTop(&glint)?;
    Ok(light)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The nearer the rim, the further in it looks; and where the glass is flat, straight.
    #[test]
    fn each_ring_looks_further_in_than_the_one_inside_it() {
        let all: Vec<_> = (0..=RINGS).map(ring).collect();
        assert!(all.is_sorted_by(|a, b| a.0 < b.0 && a.1 > b.1), "{all:?}");
        assert!(all[0].0 == 0.0 && all[0].1 > 0.7 && all[RINGS] == (1.0, 0.0));
    }

    /// On its way a glass has all of it behind from the start, and nothing changes as long as it stays in that; still, no more than its own.
    #[test]
    fn what_is_behind_holds_still_while_the_glass_goes() {
        let pill = piece([900.0, 1030.0, 1000.0, 1070.0], [0.0; 4], false);
        assert_eq!(pill, [900.0, 1030.0, 1028.0, 1094.0]);
        let grows = piece([600.0, 300.0, 1300.0, 1070.0], pill, true);
        assert_eq!(grows, [576.0, 256.0, 1344.0, 1094.0]);
        assert_eq!(piece([700.0, 400.0, 1200.0, 1070.0], grows, true), grows);
        assert_eq!(piece([700.0, 400.0, 1200.0, 1070.0], grows, false), [700.0, 400.0, 1212.0, 1104.0]);
    }
}
