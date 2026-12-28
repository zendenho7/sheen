/**
 * The one material: what lies behind, blurred and tinted, with round corners and a lit edge.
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

const BLUR = 68;

const DECLARATIONS = `
uniform vec2 size;
uniform float radius;
uniform vec4 tint;
uniform float rim;
`;
/*
 * Clutter draws an actor with an effect on a picture 3 pixels larger, with the actor 2 pixels in.
 * The colours are premultiplied, so the mask scales all four channels.
 */
const CODE = `
vec2 at = cogl_tex_coord_in[0].xy * (size + 3.0) - 2.0;
vec2 corner = abs(at - size * 0.5) - (size * 0.5 - vec2(radius));
float edge = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
vec3 seen = cogl_color_out.rgb;
float grey = dot(seen, vec3(0.2126, 0.7152, 0.0722));
seen = clamp(mix(vec3(grey), seen, 1.6), 0.0, 1.0);
seen = mix(seen, tint.rgb, tint.a);
float lit = smoothstep(-2.0, -0.7, edge) * mix(1.0, 0.38, clamp(at.y / size.y * 1.6, 0.0, 1.0));
seen += vec3(lit * rim);
cogl_color_out = vec4(min(seen, vec3(1.0)), 1.0) * (1.0 - smoothstep(-0.8, 0.2, edge));
`;

const GlassEffect = GObject.registerClass(
class SheenGlassEffect extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, CODE, false);
    }

    put(name, values) {
        this.set_uniform_float(this.get_uniform_location(name), values.length, values);
        this.queue_repaint();
    }
});

export const Glass = GObject.registerClass(
class SheenGlass extends St.Widget {
    /** `radius` is in pixels, `monitor` the screen it is on. Only the wallpaper shows through at first. */
    constructor({radius, monitor}) {
        super({x_expand: true, y_expand: true, clip_to_allocation: true});
        this._effect = new GlassEffect();
        this.add_effect(this._effect);
        this._effect.put('radius', [radius]);

        this._blurred = new St.Widget({clip_to_allocation: true});
        this._blurred.add_effect(new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, radius: BLUR, brightness: 1}));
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

    /** Colours the glass: `tint` is [r, g, b, strength], `rim` the light on its edge, all 0 to 1. */
    colour(tint, rim) {
        this._effect.put('tint', tint);
        this._effect.put('rim', [rim]);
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
