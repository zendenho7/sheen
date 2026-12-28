/**
 * This computer: Roost's modes, how busy and hot it is, its disk and its network.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {option} from './controls.js';
import {gigabytes} from './figures.js';
import {Network, askDisk} from './machine.js';
import {speedText} from './machineList.js';
import {openApp} from './opening.js';
import {LiveTile, column, heading, measure, pill, row, trouble, words} from './parts.js';

/** From here on the processor is shown as hot, in degrees. */
const HOT = 90;
/** From here on the disk is shown as nearly full. */
const FULL = 0.9;
const IN_A_ROW = 3;
/** How often the network is looked at while the panel is open, in seconds. */
const EVERY = 2;
const ICONS = {
    'Everyday': 'user-home', 'Focus': 'view-reveal', 'Full power': 'power-profile-performance',
    'Film': 'camera-video', 'Present': 'x-office-presentation', 'Night': 'weather-clear-night',
};
const iconOf = mode => `${ICONS[mode?.name] ?? 'computer'}-symbolic`;

export const ModesTile = GObject.registerClass(
class SheenModesTile extends LiveTile {
    constructor(feed) {
        const icon = new St.Icon({style_class: 'sheen-mode-icon', y_align: Clutter.ActorAlign.CENTER});
        super('sheen-modes-tile', 'Mode of this computer', icon);
        this._icon = icon;
        feed.connectObject('changed', (_feed, name) => name === 'roost' && this._show(feed.roost), this);
        this._show(feed.roost);
    }

    _show(roost) {
        this.visible = roost?.link === 'up';
        const mode = roost?.modes.find(each => each.on);
        this._icon.icon_name = iconOf(mode);
        this.say(mode?.name ?? 'This computer', `${roost?.load ?? 0}% busy, ${roost?.celsius ?? 0} °C`);
    }
});

/** Roost's modes, to choose from. */
export const ModePicker = GObject.registerClass(
class SheenModePicker extends St.BoxLayout {
    constructor(feed) {
        super({style_class: 'sheen-modes', orientation: Clutter.Orientation.VERTICAL});
        this._feed = feed;
        this._rows = column('sheen-modes');
        this._trouble = trouble();
        [this._rows, this._trouble].forEach(part => this.add_child(part));
        feed.connectObject('changed', (_feed, name) => name === 'roost' && this._show(), 'failed', (_feed, ask, text) => {
            if (ask !== 'mode')
                return;
            this._trouble.say(text);
            this._shown = null;
            this._show();
        }, this);
        this._show();
    }

    _show() {
        const {modes = []} = this._feed.roost ?? {}, shown = JSON.stringify(modes);
        if (shown === this._shown)
            return;
        this._shown = shown;
        this._rows.destroy_all_children();
        const buttons = modes.map(mode => this._makeMode(mode));
        for (let i = 0; i < buttons.length; i += IN_A_ROW)
            this._rows.add_child(row('sheen-modes-row', ...buttons.slice(i, i + IN_A_ROW)));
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

export const ModesPanel = GObject.registerClass(
class SheenModesPanel extends St.BoxLayout {
    constructor(feed, close) {
        super({style_class: 'sheen-usage', orientation: Clutter.Orientation.VERTICAL});
        this._feed = feed;
        [this._processor, this._memory, this._card, this._disk] = ['Processor', 'Memory', 'Graphics memory', 'Disk'].map(measure);
        this._net = words('sheen-measure-said', 'Looking…');
        const net = words('sheen-measure-name', 'Network');
        net.x_expand = true;
        const lights = option('Case lights', 'Each mode has its own; Roost has the rest', pill('Open Roost', () => {
            close();
            openApp('roost.desktop');
        }));
        [heading('Computer', words('sheen-when', GLib.get_host_name())), new ModePicker(feed), this._processor.actor, this._memory.actor, this._card.actor, this._disk.actor,
            row('sheen-measure', net, this._net), lights].forEach(part => this.add_child(part));
        this.get_first_child().get_last_child().y_align = Clutter.ActorAlign.CENTER;
        askDisk(({free, total}) => this._over || this._disk.show(`${gigabytes(free)} GB free`, total ? 1 - free / total : 0, free < total * (1 - FULL)));
        const network = new Network();
        network.look();
        this._clock = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, EVERY, () => {
            const speed = network.look();
            this._net.text = speed ? `${speedText(speed.down)} down, ${speedText(speed.up)} up` : 'Not known';
            return GLib.SOURCE_CONTINUE;
        });
        this.connect('destroy', () => {
            this._over = true;
            GLib.source_remove(this._clock);
        });
        feed.connectObject('changed', () => this._show(), this);
        this._show();
    }

    _show() {
        const {load = 0, celsius = 0, memory = 0, memory_total: total = 0} = this._feed.roost ?? {};
        this._processor.show(`${load}% busy, ${celsius} °C`, load / 100, celsius >= HOT);
        const bytes = megabytes => gigabytes(megabytes * 2 ** 20);
        this._memory.show(`${bytes(memory)} of ${bytes(total)} GB`, total ? memory / total : 0);
        const [card] = this._feed.perch?.cards ?? [];
        this._card.actor.visible = !!card;
        if (card)
            this._card.show(`${gigabytes(card.used)} of ${gigabytes(card.total)} GB`, card.used / card.total);
    }
});
