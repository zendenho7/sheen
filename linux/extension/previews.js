/**
 * The windows of an app, shown above its icon while the pointer rests there. Start at `Previews`.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Level, soundOf} from './appSound.js';
import {Glass} from './glass.js';
import {Linger} from './linger.js';
import {iconButton} from './musicTile.js';
import {takes} from './pace.js';
import {paletteNow} from './palette.js';
import {column, row, words} from './parts.js';
import {pictureOf} from './switcher.js';

/** How long the pointer rests before they show, and how long they stay without it, in milliseconds. */
const RESTS = 450;
/** The same after the wheel was turned. */
const AFTER_WHEEL = 1400;
const LINGER = 260;
const PICTURE = {width: 218, height: 134};
const MOST = 5;
const GAP = 12;
const RADIUS = 20;

export class Previews {
    /** `ground` is the dock's: what lies on it keeps the dock from leaving. `shown` is called when they come or go. */
    constructor(ground, monitor, shown) {
        Object.assign(this, {_ground: ground, _monitor: monitor, _shown: shown, _timer: 0});
        this._leaving = new Linger(LINGER, () => this._near(), () => this.close());
    }

    destroy() {
        this._forget();
        this.close(true);
    }

    get isOpen() {
        return !!this._panel;
    }

    /** The pointer came to `icon`, or to none of an app. */
    point(icon) {
        this._forget();
        this._next = icon?.app && icon !== this._icon ? icon : null;
        // Once they are open, the next app's follow at once.
        if (this._next)
            this._start(this._panel ? 60 : RESTS);
    }

    /** Not now: the person turns the wheel. */
    wait() {
        if (!this._timer)
            return;
        this._forget();
        this._start(AFTER_WHEEL);
    }

    _start(ms) {
        const icon = this._next;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            this._open(icon);
            return GLib.SOURCE_REMOVE;
        });
    }

    close(now = false) {
        this._forget();
        this._leaving.stop();
        const panel = this._panel;
        this._panel = this._icon = this.level = null;
        if (!panel)
            return;
        this._shown();
        if (now)
            panel.destroy();
        else
            panel.ease({opacity: 0, duration: takes(110), mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => panel.destroy()});
    }

    _forget() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }

    _open(icon) {
        const windows = icon.app.get_windows().filter(window => !window.skip_taskbar).slice(0, MOST);
        this.close(!!this._panel);
        if (!windows.length || icon.menuOpen || Main.overview.visible)
            return;
        const palette = paletteNow();
        const panel = new St.Widget({style_class: `sheen-panel sheen-previews ${palette.name}`, reactive: true, layout_manager: new Clutter.BinLayout(), opacity: 0});
        const glass = new Glass({radius: RADIUS, monitor: this._monitor});
        glass.colour(palette);
        const line = row('sheen-previews-row', ...windows.map(window => this._cell(icon, window)).filter(Boolean));
        const sound = soundOf(icon.app);
        if (sound) {
            this.level = new Level(icon.title, part => (sound.part = part));
            this.level.put(sound.part);
        }
        const all = column('sheen-previews-all', line, ...this.level ? [this.level] : []);
        [new St.Widget({style_class: 'sheen-shade previews', x_expand: true, y_expand: true}), glass, all].forEach(part => panel.add_child(part));
        this._ground.add_child(panel);
        [this._panel, this._icon] = [panel, icon];
        const [, , width, height] = panel.get_preferred_size(), {width: screen} = this._monitor;
        const [x, y] = icon.get_transformed_position(), [left, top] = this._ground.get_transformed_position();
        panel.set_position(Math.round(Math.max(GAP, Math.min(screen - width - GAP, x - left + icon.width / 2 - width / 2))), Math.round(y - top - height - GAP - 26));
        panel.ease({opacity: 255, duration: takes(140), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._leaving.start();
        this._shown();
    }

    _cell(icon, window) {
        const picture = pictureOf(window, PICTURE.width, PICTURE.height);
        if (!picture)
            return null;
        const title = words('sheen-switch-title', window.get_title() ?? icon.title);
        title.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const head = row('sheen-switch-head', title, iconButton('window-close-symbolic', 'Close the window', () => {
            window.delete(global.get_current_time());
            this.close();
        }, 'sheen-mini small'));
        head.width = Math.max(120, picture.width);
        const cell = new St.Button({style_class: 'sheen-switch-cell', child: column('', head, new St.Bin({child: picture})), accessible_name: title.text, y_align: Clutter.ActorAlign.END});
        cell.connect('clicked', () => {
            this.close();
            Main.activateWindow(window);
        });
        return cell;
    }

    /** Whether the pointer is on them, on the icon, or on the way between. */
    _near() {
        if (!this._panel)
            return false;
        const [x, y] = global.get_pointer(), [left, top] = this._panel.get_transformed_position(), [at, from] = this._icon.get_transformed_position();
        const onPanel = x >= left && x < left + this._panel.width && y >= top && y < top + this._panel.height + GAP + 40;
        return onPanel || x >= at && x < at + this._icon.width && y >= from - 40 && y < from + this._icon.height + 20;
    }
}
