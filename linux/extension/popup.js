/**
 * One open panel above the dock, below the island or in the middle: where it stands, how it opens and what closes it.
 *
 * It takes the keyboard and pointer while it is open, so a click anywhere else, or Escape,
 * closes it. What is in a panel is the panel's own business. Start at `Popup.toggle`.
 */
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Glass} from './glass.js';
import {arrives, takes} from './pace.js';
import {paletteNow} from './palette.js';

const GAP = 14;
const RADIUS = 28;
const THICK = 0.9;

export class Popup {
    /**
     * `closed` is called each time the panel starts to close. It stands `above` what it belongs to, hangs `below` it,
     * or stands in the `middle` of the screen, where it belongs to nothing.
     */
    constructor(monitor, closed, stands = 'above') {
        this._stands = stands;
        this._monitor = monitor;
        this._closed = closed;
        this._overlay = null;
    }

    get isOpen() {
        return !!this._overlay;
    }

    /**
     * Opens what `makeContent` makes at `anchor`, or closes the panel when it is open already. The
     * content is given a function that closes it, and may grow: away from what it belongs to. What it has as
     * `entry` gets the keyboard.
     */
    toggle(anchor, makeContent) {
        if (this._overlay)
            this.close();
        else
            this._open(anchor, makeContent(() => this.close()));
    }

    /** Closes the panel, if one is open. With `now`, without the animation. */
    close(now = false) {
        const overlay = this._overlay;
        if (!overlay)
            return;
        this._overlay = null;
        Main.popModal(this._grab);
        this._grab = null;
        this._anchor?.remove_style_pseudo_class('open');
        St.Settings.get().disconnectObject(overlay);
        if (now) {
            overlay.destroy();
            return;
        }
        this._closed();
        this._panel.ease({
            scale_x: 0.86, scale_y: 0.8, opacity: 0, duration: takes(150),
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onStopped: () => overlay.destroy(),
        });
    }

    _open(anchor, content) {
        const monitor = this._monitor;
        const overlay = new St.Widget({
            reactive: true, can_focus: true, x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
        });
        const {START, CENTER, END} = Clutter.ActorAlign, stands = this._stands;
        const panel = new St.Widget({
            style_class: 'sheen-panel', reactive: true, layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true,
            x_align: stands === 'middle' ? CENTER : START, y_align: {above: END, below: START, middle: CENTER}[stands],
        });
        const glass = new Glass({radius: RADIUS, monitor});
        const dress = () => {
            const {tint, rim, name} = paletteNow();
            panel.style_class = `sheen-panel ${name}`;
            // Much text to read: over a white window, and dark on light over a dark wallpaper.
            glass.colour(stands === 'above' && name !== 'sheen-light' ? tint : [...tint.slice(0, 3), THICK], rim);
        };
        dress();
        St.Settings.get().connectObject('notify::color-scheme', dress, overlay);
        // In the overview the windows are elsewhere.
        glass.showWindows(!Main.overview.visible);
        // Its shadow, or a light panel has no edge over a white window.
        panel.add_child(new St.Widget({style_class: 'sheen-shade panel', x_expand: true, y_expand: true}));
        panel.add_child(glass);
        panel.add_child(content);
        // It reaches from the panel to the far edge of the screen, so that the panel grows that way.
        const stand = new Clutter.Actor({layout_manager: new Clutter.BinLayout()});
        stand.add_child(panel);
        overlay.add_child(stand);
        Main.layoutManager.addTopChrome(overlay);

        const pivot = this._place(stand, panel, anchor);

        const grab = Main.pushModal(overlay, {actionMode: Shell.ActionMode.POPUP});
        if (grab.is_revoked()) {
            Main.popModal(grab);
            overlay.destroy();
            return;
        }
        [this._overlay, this._panel, this._grab, this._anchor] = [overlay, panel, grab, anchor];
        anchor?.add_style_pseudo_class('open');
        overlay.connect('button-press-event', (_actor, event) => {
            if (panel.contains(global.stage.get_event_actor(event)))
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        overlay.connect('key-press-event', (_actor, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });

        if (content.entry)
            global.stage.set_key_focus(content.entry.clutter_text);

        panel.set_pivot_point(...pivot);
        panel.set({scale_x: 0.6, scale_y: 0.45, opacity: 0});
        if (stands === 'middle')
            panel.set({scale_x: 0.92, scale_y: 0.92});
        panel.ease({opacity: 255, duration: takes(120), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        panel.ease({scale_x: 1, scale_y: 1, duration: takes(340), mode: arrives()});
    }

    /** Gives the panel its room, and returns the point it grows from. */
    _place(stand, panel, anchor) {
        const monitor = this._monitor;
        if (this._stands === 'middle') {
            stand.set_size(monitor.width, monitor.height);
            return [0.5, 0.5];
        }
        const below = this._stands === 'below';
        const [, , width] = panel.get_preferred_size();
        const [left, top] = anchor.get_transformed_position();
        const middle = left - monitor.x + anchor.width / 2;
        const x = Math.max(GAP, Math.min(monitor.width - width - GAP, middle - width / 2));
        const from = below ? Math.round(top - monitor.y + anchor.height + GAP / 2) : 0;
        stand.set_position(Math.round(x), from);
        stand.set_size(width, below ? monitor.height - from - GAP : Math.round(top - monitor.y - GAP - 11));
        return [(middle - x) / width, below ? 0 : 1];
    }
}
