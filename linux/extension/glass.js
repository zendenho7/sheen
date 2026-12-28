/**
 * The one material: what lies behind, blurred a little and bent at the round edges, as by a thick piece of glass.
 *
 * Owns the blur and the shader. A `Glass` fills whatever holds it; put it first, so it lies
 * under the rest. Start at `Glass`.
 */
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** How much is blurred behind a dock, and behind a panel with more to read. */
const BLUR = {dock: 10, panel: 28};

const DECLARATIONS = `
uniform vec2 size;
uniform float radius;
uniform vec4 tint;
uniform float rim;
uniform float calm;
uniform vec3 lamp;

// How far a point is from the edge, negative inside, and which way out is.
vec3 sheen_edge(vec2 at) {
    vec2 from = at - size * 0.5;
    vec2 corner = abs(from) - (size * 0.5 - vec2(radius));
    float far = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
    vec2 out_ = min(corner.x, corner.y) > 0.0 ? normalize(corner) : corner.x > corner.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    return vec3(far, out_ * vec2(from.x < 0.0 ? -1.0 : 1.0, from.y < 0.0 ? -1.0 : 1.0));
}
`;
/*
 * A thick piece of glass: flat in the middle, and round at the edge like a quarter of a circle, so that the edge looks
 * further in the closer it is to the rim. Blue is bent more than red, as in real glass, and the light comes from the top left.
 *
 * Clutter draws an actor with an effect on a picture 3 pixels larger, with the actor 2 pixels in.
 * The colours are premultiplied, so the mask scales all four channels.
 */
const CODE = `
vec2 whole = size + 3.0;
vec2 at = cogl_tex_coord_in[0].xy * whole - 2.0;
vec3 edge = sheen_edge(at);
float least = min(size.x, size.y);
float big = smoothstep(48.0, 240.0, least);
float band = min(0.4 * least, 18.0 + 12.0 * big);
float in_ = clamp(1.0 + edge.x / band, 0.0, 1.0);
float steep = 1.0 - sqrt(max(1.0 - in_ * in_, 0.0));
vec2 look = -edge.yz * steep * min(0.55 * least, 30.0 + 26.0 * big);
vec2 one = 1.0 / whole;
vec2 here = at + 2.0;
vec3 seen = vec3(
    texture2D(cogl_sampler0, (here + look * 0.8) * one).r,
    texture2D(cogl_sampler0, (here + look) * one).g,
    texture2D(cogl_sampler0, (here + look * 1.2) * one).b);
float grey = dot(seen, vec3(0.2126, 0.7152, 0.0722));
seen = clamp(mix(vec3(grey), seen, 1.45), 0.0, 1.0);
vec3 glow = seen;
// What is on it can be read whatever lies behind: only what is too bright for white words is dimmed, or too dark for black ones lit.
grey = dot(seen, vec3(0.2126, 0.7152, 0.0722));
if (tint.r < 0.5)
    seen *= calm / max(grey, calm);
else
    seen = mix(seen, vec3(1.0), clamp((calm - grey) / max(1.0 - grey, 0.01), 0.0, 1.0));
seen = mix(seen, tint.rgb, tint.a * (1.0 - 0.45 * steep));
float faces = dot(edge.yz, vec2(-0.55, -0.83));
float shine = 0.25 + 0.75 * pow(abs(faces), 1.5) * (faces > 0.0 ? 1.0 : 0.6);
float line = smoothstep(-2.2, -0.8, edge.x);
float lit = lamp.z * exp(-dot(at - lamp.xy, at - lamp.xy) / 9000.0);
seen += (glow * 0.8 + 0.5) * line * (shine * rim * 1.9 + lit);
seen += glow * steep * (0.35 * shine + 0.5 * lit);
// Over white, light alone would leave it without an edge.
seen *= 1.0 - (0.16 * steep + 0.1 * line * (1.0 - shine)) * step(0.5, tint.r);
cogl_color_out = vec4(min(seen, vec3(1.0)), 1.0) * (1.0 - smoothstep(-0.8, 0.2, edge.x));
`;

const GlassEffect = GObject.registerClass(
class SheenGlassEffect extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, CODE, true);
    }

    put(name, values) {
        this.set_uniform_float(this.get_uniform_location(name), values.length, values);
        this.queue_repaint();
    }
});

export const Glass = GObject.registerClass(
class SheenGlass extends St.Widget {
    /** `radius` is in pixels, `monitor` the screen it is on. Only the wallpaper shows through at first. */
    constructor({radius, monitor, kind = 'panel'}) {
        super({x_expand: true, y_expand: true, clip_to_allocation: true});
        this._effect = new GlassEffect();
        this.add_effect(this._effect);
        this._effect.put('radius', [radius]);

        this._blurred = new St.Widget({clip_to_allocation: true});
        this._blurred.add_effect(new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, radius: BLUR[kind], brightness: 1}));
        this.add_child(this._blurred);
        this._world = new Clutter.Actor();
        this._blurred.add_child(this._world);
        this._wallpaper = new Background.BackgroundManager({
            container: this._world, monitorIndex: monitor.index, controlPosition: true,
        });
        this._windows = new Clutter.Actor();
        this._world.add_child(this._windows);
        this.connect('destroy', () => this._wallpaper.destroy());
    }

    /**
     * Whether windows show through too, as they move, open and close. Each is drawn a second time
     * for it, so ask for it only while the glass can be seen.
     */
    showWindows(yes) {
        global.display.disconnectObject(this);
        if (yes)
            global.display.connectObject('restacked', () => this._copyWindows(), this);
        this._windows.destroy_all_children();
        if (yes)
            this._copyWindows();
    }

    _copyWindows() {
        this._windows.destroy_all_children();
        for (const source of global.get_window_actors()) {
            const copy = new Clutter.Clone({source});
            copy.add_constraint(new Clutter.BindConstraint({source, coordinate: Clutter.BindCoordinate.POSITION}));
            source.bind_property('visible', copy, 'visible', GObject.BindingFlags.SYNC_CREATE);
            this._windows.add_child(copy);
        }
    }

    /** The glass takes the size it is given. The wallpaper in it must not ask for more. */
    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    /** Colours the glass: `tint` is [r, g, b, strength], `rim` the light on its edge, `calm` how bright (or dark) it may get, all 0 to 1. */
    colour({tint, rim, calm}) {
        this._effect.put('tint', tint);
        this._effect.put('calm', [calm]);
        this._effect.put('rim', [rim]);
    }

    /** Lets the edge shine near this place on the glass, as under a lamp: `strength` is 0 to 1. */
    shine(x, y, strength) {
        this._effect.put('lamp', [x, y, strength]);
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const [width, height] = box.get_size();
        this._blurred.allocate(new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height}));
        this._effect.put('size', [width, height]);
        this.follow();
    }

    /** Lines the picture up with what lies behind. Call it when a parent moved the glass. */
    follow() {
        // Where it rests on the stage. Its place on the screen is another while a panel opens.
        let x = 0, y = 0;
        for (let actor = this; actor; actor = actor.get_parent()) {
            const box = actor.allocation;
            x += actor.fixed_position_set ? actor.fixed_x : box.x1;
            y += actor.fixed_position_set ? actor.fixed_y : box.y1;
        }
        // Before the first layout it has no place yet.
        if (Number.isFinite(x) && Number.isFinite(y))
            this._world.set({translation_x: -Math.round(x), translation_y: -Math.round(y)});
    }
});
