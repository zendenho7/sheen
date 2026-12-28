/**
 * The dial of the timer: a ruler of minutes that is turned under a mark by dragging, scrolling or with the arrow keys.
 *
 * Let go, it goes to a whole minute and a moment later tells the minutes it stands at. Nothing runs while it is still.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';
import {takes} from './pace.js';

/** Pixels from one minute to the next, and how far one can turn it. */
const STEP = 15;
const LEAST = 1;
const MOST = 120;
/** How long it rests before it tells, in milliseconds: after a drag, and after scrolling, where nothing is let go. */
const HELD = 650;
const SCROLLED = 1100;
const KEYS = {
    [Clutter.KEY_Left]: -1, [Clutter.KEY_Down]: -1, [Clutter.KEY_Right]: 1, [Clutter.KEY_Up]: 1,
    [Clutter.KEY_Page_Up]: 5, [Clutter.KEY_Page_Down]: -5,
};

export const Dial = GObject.registerClass(
class SheenDial extends St.DrawingArea {
    /** `turned` gets the minutes at each move; `chosen` gets them once it is let go, or at Enter. */
    constructor(minutes, {turned, chosen}) {
        super({style_class: 'sheen-dial', reactive: true, can_focus: true, x_expand: true, accessible_name: 'Minutes'});
        Object.assign(this, {_at: minutes, _most: Math.max(MOST, Math.ceil(minutes)), _turned: turned, _chosen: chosen, _waits: 0, _held: false, _scrolled: 0});
        const pan = new Clutter.PanGesture();
        pan.set_begin_threshold(0);
        let last = 0, moved = false;
        pan.connect('recognize', () => {
            this._stop();
            this._grab = global.stage.grab(this);
            [this._held, last, moved] = [true, pan.get_centroid().x, false];
        });
        pan.connect('pan-update', () => {
            const {x} = pan.get_centroid();
            moved ||= x !== last;
            this._move(this._at - (x - last) / STEP);
            last = x;
        });
        pan.connect('end', () => {
            this._grab?.dismiss();
            [this._grab, this._held] = [null, false];
            if (moved)
                this._rest(HELD);
        });
        this.add_action(pan);
        this.connect('destroy', () => {
            this._grab?.dismiss();
            this._stop();
        });
    }

    get minutes() {
        return Math.max(LEAST, Math.round(this._at));
    }

    /** Whether a person has turned it and it has not told yet. */
    get busy() {
        return this._held || this._waits !== 0;
    }

    /** Stands it at `minutes`, unless somebody is turning it. */
    stand(minutes) {
        if (this.busy || Math.abs(minutes - this._at) * STEP < 0.2)
            return;
        this._at = minutes;
        this.queue_repaint();
    }

    choose() {
        this._stop();
        this._chosen(this.minutes);
    }

    _move(to) {
        this._at = Math.max(LEAST, Math.min(this._most, to));
        this._turned(this.minutes);
        this.queue_repaint();
    }

    _stop() {
        if (this._waits)
            GLib.source_remove(this._waits);
        this._waits = 0;
        this._gliding?.stop();
        this._gliding = null;
    }

    /** Goes to the nearest minute, and tells after `ms`. */
    _rest(ms) {
        this._stop();
        this._glide(this.minutes);
        this._waits = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._waits = 0;
            this._chosen(this.minutes);
            return GLib.SOURCE_REMOVE;
        });
    }

    _glide(to) {
        const from = this._at, duration = takes(180);
        if (!duration || !this.get_stage()) {
            this._move(to);
            return;
        }
        const line = this._gliding = new Clutter.Timeline({actor: this, duration, progress_mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        line.connect('new-frame', () => this._move(from + (to - from) * line.get_progress()));
        line.connect('completed', () => this._move(to));
        line.start();
    }

    vfunc_scroll_event(event) {
        const way = event.get_scroll_direction(), {ScrollDirection} = Clutter;
        // A wheel tells each notch twice: as itself, and in small steps.
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
            return Clutter.EVENT_STOP;
        const [, dy] = way === ScrollDirection.SMOOTH ? event.get_scroll_delta() : [0, {[ScrollDirection.UP]: -1, [ScrollDirection.DOWN]: 1}[way] ?? 0];
        if (!dy)
            return Clutter.EVENT_STOP;
        this._stop();
        this._move(this._at - dy);
        this._rest(SCROLLED);
        return Clutter.EVENT_STOP;
    }

    vfunc_key_press_event(event) {
        const key = event.get_key_symbol();
        if (key in KEYS) {
            this._stop();
            this._glide(Math.max(LEAST, Math.min(this._most, this.minutes + KEYS[key])));
            return Clutter.EVENT_STOP;
        }
        if ([Clutter.KEY_Return, Clutter.KEY_KP_Enter].includes(key)) {
            this.choose();
            return Clutter.EVENT_STOP;
        }
        return super.vfunc_key_press_event(event);
    }

    vfunc_repaint() {
        const cr = this.get_context(), [width] = this.get_surface_size(), node = this.get_theme_node();
        const ink = node.get_foreground_color(), [, mark] = node.lookup_color('-sheen-mark', false);
        const use = (color, strength) => cr.setSourceRGBA(color.red / 255, color.green / 255, color.blue / 255, strength);
        const line = (x, from, to, wide) => {
            cr.setLineWidth(wide);
            cr.moveTo(x, from);
            cr.lineTo(x, to);
            cr.stroke();
        };
        const text = PangoCairo.create_layout(cr), middle = width / 2, reach = middle / STEP;
        text.set_font_description(node.get_font());
        cr.setLineCap(1);
        for (let minute = Math.max(0, Math.ceil(this._at - reach)); minute <= Math.min(this._most, this._at + reach); minute++) {
            const x = middle + (minute - this._at) * STEP, five = minute % 5 === 0;
            // It fades towards its ends.
            const seen = Math.max(0, Math.min(1, (middle - Math.abs(x - middle)) / (width * 0.24)));
            use(ink, (five ? 0.9 : 0.4) * seen);
            line(x, five ? 2 : 7, five ? 21 : 16, 2);
            if (five) {
                text.set_text(String(minute), -1);
                use(ink, 0.76 * seen);
                cr.moveTo(x - text.get_size()[0] / Pango.SCALE / 2, 27);
                PangoCairo.show_layout(cr, text);
            }
        }
        use(mark, 1);
        line(middle, 2, 25, 3);
        cr.$dispose();
    }
});
