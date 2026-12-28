/**
 * The dark drops of the island: it and the bubble beside it, drawn as one fluid.
 *
 * Where the two come close they run together, so a bubble leaves the island like a drop of water and melts back into
 * it. Nothing behind is copied, and it is drawn again only when one of them moves. Start at `Ink.pour`.
 */
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

/** Room around the drops for their shadow. */
const ROOM = 26;

/* Each drop is x, y, half its width and half its height, from the middle of the drop. */
const DECLARATIONS = `
uniform vec2 size;
uniform vec4 one;
uniform vec4 two;
uniform vec2 rounds;
uniform float runs;
uniform vec4 ink;

float sheen_drop(vec2 at, vec4 drop, float round_) {
    vec2 corner = abs(at - drop.xy) - drop.zw + vec2(round_);
    return length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - round_;
}

float sheen_fluid(vec2 at) {
    float a = sheen_drop(at, one, rounds.x);
    if (two.z < 1.0)
        return a;
    float b = sheen_drop(at, two, rounds.y);
    float near = max(runs - abs(a - b), 0.0) / runs;
    return min(a, b) - near * near * near * runs / 6.0;
}
`;
const CODE = `
vec2 at = cogl_tex_coord_in[0].xy * (size + 3.0) - 2.0;
float far = sheen_fluid(at);
vec2 out_ = vec2(sheen_fluid(at + vec2(0.5, 0.0)) - sheen_fluid(at - vec2(0.5, 0.0)), sheen_fluid(at + vec2(0.0, 0.5)) - sheen_fluid(at - vec2(0.0, 0.5)));
float inside = 1.0 - smoothstep(-0.6, 0.4, far);
float faces = dot(out_, vec2(-0.55, -0.83));
float line = smoothstep(-1.9, -0.7, far) * (faces > 0.0 ? 0.3 : 0.17) * abs(faces);
float below = sheen_fluid(at - vec2(0.0, 3.0));
float shadow = 0.34 * exp(-max(below, 0.0) * 0.16) * (1.0 - smoothstep(10.0, 24.0, below)) * step(6.0, one.w);
vec4 drop = vec4(ink.rgb + vec3(line), 1.0) * ink.a;
cogl_color_out = mix(vec4(0.0, 0.0, 0.0, shadow), drop, inside);
`;

const InkEffect = GObject.registerClass(
class SheenInkEffect extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, CODE, true);
    }

    put(name, values) {
        this.set_uniform_float(this.get_uniform_location(name), values.length, values);
    }
});

export const Ink = GObject.registerClass(
class SheenInk extends St.Widget {
    constructor() {
        super({reactive: false});
        this._effect = new InkEffect();
        this.add_effect(this._effect);
    }

    /**
     * Draws the drops, each {x, y, width, height, round}, where they are now. The second may be missing. `colour` is
     * [r, g, b, a], all 0 to 1. `runs` is from how far, in pixels, they run together.
     */
    pour(first, second, colour, runs) {
        const all = [first, second].filter(Boolean);
        const left = Math.floor(Math.min(...all.map(drop => drop.x))) - ROOM, top = Math.floor(Math.min(...all.map(drop => drop.y))) - ROOM;
        const right = Math.ceil(Math.max(...all.map(drop => drop.x + drop.width))) + ROOM;
        const foot = Math.ceil(Math.max(...all.map(drop => drop.y + drop.height))) + ROOM;
        this.set_position(left, top);
        this.set_size(right - left, foot - top);
        const place = drop => drop ? [drop.x - left + drop.width / 2, drop.y - top + drop.height / 2, drop.width / 2, drop.height / 2] : [0, 0, 0, 0];
        const round = drop => drop ? Math.min(drop.round, drop.width / 2, drop.height / 2) : 0;
        this._effect.put('size', [right - left, foot - top]);
        this._effect.put('one', place(first));
        this._effect.put('two', place(second));
        this._effect.put('rounds', [round(first), round(second)]);
        this._effect.put('runs', [runs]);
        this._effect.put('ink', colour);
        this._effect.queue_repaint();
    }
});
