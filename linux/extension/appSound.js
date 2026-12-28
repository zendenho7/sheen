/**
 * How loud one app is, apart from all others: turned with the wheel on its icon in the dock.
 *
 * GNOME knows the sounds that play, each with the name its program gave. `soundOf` finds those of an app.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';
import {belongs} from './figures.js';
import {row, words} from './parts.js';

/** How much a notch of the wheel changes. */
export const STEP = 0.04;

/** The sounds of `app` as one, or null when it makes none. */
export function soundOf(app) {
    const control = getMixerControl(), most = control.get_vol_max_norm();
    const names = [app.get_name(), app.get_id(), ...app.get_windows().slice(0, 1).map(window => window.get_wm_class())];
    const streams = control.get_sink_inputs().filter(stream => !stream.is_event_stream &&
        belongs([stream.get_name(), stream.application_id, stream.icon_name], names));
    if (!streams.length)
        return null;
    return {
        get part() {
            return Math.min(1, Math.max(...streams.map(stream => stream.is_muted ? 0 : stream.volume / most)));
        },
        set part(value) {
            const part = Math.max(0, Math.min(1, value));
            for (const stream of streams) {
                stream.volume = part * most;
                stream.change_is_muted(part === 0);
                stream.push_volume();
            }
        },
    };
}

/** A level with words on it, full from the left. The words change their colour where it is full. */
export const Level = GObject.registerClass(
class SheenLevel extends St.Widget {
    /** With `moved` it can be dragged, and tells 0 to 1. */
    constructor(name, moved = null) {
        super({style_class: 'sheen-level', layout_manager: new Clutter.BinLayout(), clip_to_allocation: true, reactive: !!moved, accessible_name: name});
        this._part = 0;
        this._fill = new St.Widget({style_class: 'sheen-level-fill', x_expand: true, y_expand: true});
        const line = kind => {
            const title = words('sheen-level-name', name), icon = new St.Icon(), number = words('sheen-level-number');
            title.x_expand = true;
            [title, icon, number].forEach(part => (part.y_align = Clutter.ActorAlign.CENTER));
            const actor = row(`sheen-level-row ${kind}`, icon, title, number);
            actor.set({x_expand: true, y_expand: true});
            return {actor, icon, number};
        };
        this._lines = [line(''), line('on')];
        [this._lines[0].actor, this._fill, this._lines[1].actor].forEach(part => this.add_child(part));
        this.connect('notify::width', () => this._cut());
        if (moved)
            this._drag(moved);
    }

    put(part) {
        this._part = part;
        const loud = part === 0 ? 'muted' : part < 0.34 ? 'low' : part < 0.67 ? 'medium' : 'high';
        for (const {icon, number} of this._lines) {
            icon.icon_name = `audio-volume-${loud}-symbolic`;
            number.text = `${Math.round(part * 100)}%`;
        }
        this._cut();
    }

    _cut() {
        const full = this.width * this._part;
        [this._fill, this._lines[1].actor].forEach(part => part.set_clip(0, 0, full, this.height));
    }

    _drag(moved) {
        const pan = new Clutter.PanGesture(), follow = () => {
            const part = Math.max(0, Math.min(1, pan.get_centroid().x / this.width));
            this.put(part);
            moved(part);
        };
        pan.set_begin_threshold(0);
        pan.connect('recognize', () => {
            this._grab = global.stage.grab(this);
            follow();
        });
        pan.connect('pan-update', follow);
        const end = () => {
            this._grab?.dismiss();
            this._grab = null;
        };
        pan.connect('end', end);
        this.add_action(pan);
        this.connect('destroy', end);
    }
});
