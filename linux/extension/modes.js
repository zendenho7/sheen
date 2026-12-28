/**
 * Roost's modes of this computer, and how busy and hot it is.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {gigabytes} from './figures.js';
import {LiveTile, column, heading, measure, row, trouble, words} from './parts.js';

const ICONS = {
    'Everyday': 'power-profile-power-saver', 'Focus': 'find-location', 'Full power': 'power-profile-performance',
    'Film': 'camera-video', 'Present': 'x-office-presentation', 'Night': 'weather-clear-night',
};
const iconOf = mode => `${ICONS[mode?.name] ?? 'emblem-system'}-symbolic`;
const IN_A_ROW = 3;
/** Degrees from which the heat stands out. */
const HOT = 90;

export const ModesTile = GObject.registerClass(
class SheenModesTile extends LiveTile {
    constructor(feed) {
        const icon = new St.Icon({style_class: 'sheen-mode-icon', y_align: Clutter.ActorAlign.CENTER});
        super('sheen-modes-tile', 'This computer', icon);
        this._icon = icon;
        feed.connectObject('changed', (_feed, name) => name === 'roost' && this._show(feed.roost), this);
        this._show(feed.roost);
    }

    _show(roost) {
        this.visible = roost?.link === 'up';
        if (!this.visible)
            return;
        const mode = roost.modes.find(each => each.on);
        this._icon.icon_name = mode ? iconOf(mode) : 'computer-symbolic';
        this.say(mode?.name ?? 'Computer', `${roost.load}% busy, ${roost.celsius} °C`);
    }
});

export const ModesPanel = GObject.registerClass(
class SheenModesPanel extends St.BoxLayout {
    constructor(feed) {
        super({style_class: 'sheen-usage', orientation: Clutter.Orientation.VERTICAL});
        this._feed = feed;
        this._modes = column('sheen-modes');
        this._processor = measure('Processor');
        this._memory = measure('Memory');
        this._trouble = trouble();
        [heading('Mode'), this._modes, this._trouble, this._processor.actor, this._memory.actor].forEach(part => this.add_child(part));
        feed.connectObject(
            'changed', (_feed, name) => name === 'roost' && this._show(),
            'failed', (_feed, ask, text) => ask === 'mode' && this._fail(text), this);
        this._show();
    }

    _fail(text) {
        this._trouble.say(text);
        this._shown = null;
        this._show();
    }

    _show() {
        const {roost} = this._feed;
        const shown = JSON.stringify(roost?.modes);
        if (shown !== this._shown) {
            this._shown = shown;
            this._modes.destroy_all_children();
            const buttons = (roost?.modes ?? []).map(mode => this._makeMode(mode));
            for (let i = 0; i < buttons.length; i += IN_A_ROW)
                this._modes.add_child(row('sheen-modes-row', ...buttons.slice(i, i + IN_A_ROW)));
        }
        const {load = 0, celsius = 0, memory = 0, memory_total: total = 0} = roost ?? {};
        this._processor.show(`${load}% busy, ${celsius} °C`, load / 100, celsius >= HOT);
        const bytes = megabytes => gigabytes(megabytes * 2 ** 20);
        this._memory.show(`${bytes(memory)} of ${bytes(total)} GB`, total ? memory / total : 0);
    }

    _makeMode(mode) {
        const face = column('', new St.Icon({icon_name: iconOf(mode), x_align: Clutter.ActorAlign.CENTER}), words('sheen-mode-name', mode.name));
        face.get_last_child().x_align = Clutter.ActorAlign.CENTER;
        const button = new St.Button({
            style_class: 'sheen-mode', can_focus: true, x_expand: true, child: face, checked: mode.on,
            accessible_name: `${mode.name}: ${mode.about}`,
        });
        button.connect('clicked', () => {
            this._trouble.say('');
            button.add_style_pseudo_class('waiting');
            this._feed.ask({ask: 'mode', name: mode.name});
        });
        return button;
    }
});
