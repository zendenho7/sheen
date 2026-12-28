/**
 * Switching windows with Alt and Tab, with live pictures of them. Typing filters, a number chooses, Delete closes.
 *
 * GNOME's own `SwitcherPopup` holds the keyboard and notices when Alt is let go. Start at `Switching`.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {SwitcherPopup} from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import {Glass} from './glass.js';
import {paletteNow} from './palette.js';
import {column, row, words} from './parts.js';

const NAMES = ['switch-applications', 'switch-applications-backward', 'switch-windows', 'switch-windows-backward'];
const {SWITCH_APPLICATIONS, SWITCH_APPLICATIONS_BACKWARD, SWITCH_WINDOWS, SWITCH_WINDOWS_BACKWARD} = Meta.KeyBindingAction;
const FORWARD = [SWITCH_APPLICATIONS, SWITCH_WINDOWS], BACKWARD = [SWITCH_APPLICATIONS_BACKWARD, SWITCH_WINDOWS_BACKWARD];
/** The picture of a window at most, in pixels, and how much of the screen all of them may take. */
const PICTURE = {width: 250, height: 156};
const SHARE = 0.86;
const RADIUS = 28;

/** A live picture of `window`, at most `width` by `height`, or null when it has none now. */
export function pictureOf(window, width, height) {
    const source = window.get_compositor_private();
    if (!source)
        return null;
    const frame = window.get_frame_rect(), buffer = window.get_buffer_rect();
    const scale = Math.min(1, width / frame.width, height / frame.height);
    // The buffer has the window's shadow around it, which would make the picture smaller than its place.
    const holder = new St.Widget({clip_to_allocation: true, width: Math.round(frame.width * scale), height: Math.round(frame.height * scale)});
    holder.add_child(new Clutter.Clone({
        source, x: (buffer.x - frame.x) * scale, y: (buffer.y - frame.y) * scale, width: buffer.width * scale, height: buffer.height * scale,
    }));
    return holder;
}

/** The windows in the order they were used, dialogs with their parents. */
function windowsNow() {
    const workspace = global.workspace_manager.get_active_workspace();
    const all = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, workspace).map(window => window.is_attached_dialog() ? window.get_transient_for() : window);
    return all.filter((window, i) => !window.skip_taskbar && all.indexOf(window) === i);
}

const appOf = window => Shell.WindowTracker.get_default().get_window_app(window);

const Pictures = GObject.registerClass({
    Signals: {'item-activated': {param_types: [GObject.TYPE_INT]}, 'item-entered': {param_types: [GObject.TYPE_INT]}, 'item-removed': {param_types: [GObject.TYPE_INT]}},
}, class SheenPictures extends St.Widget {
    constructor(monitor) {
        super({style_class: 'sheen-panel', layout_manager: new Clutter.BinLayout(), reactive: true});
        const {name, tint, rim} = paletteNow();
        this.add_style_class_name(name);
        this._monitor = monitor;
        const glass = new Glass({radius: RADIUS, monitor});
        glass.colour([...tint.slice(0, 3), 0.9], rim);
        this._rows = column('sheen-switch-rows');
        this._typed = words('sheen-switch-typed');
        this._typed.x_align = Clutter.ActorAlign.CENTER;
        [new St.Widget({style_class: 'sheen-shade panel', x_expand: true, y_expand: true}), glass, column('sheen-switch-panel', this._rows, this._typed)]
            .forEach(part => this.add_child(part));
        this._cells = [];
    }

    show_windows(windows, typed) {
        this._rows.destroy_all_children();
        const most = Math.max(1, Math.floor(this._monitor.width * SHARE / (PICTURE.width + 26)));
        const lines = Math.ceil(windows.length / most), columns = Math.ceil(windows.length / Math.max(1, lines));
        // Many windows get smaller pictures, so all of them fit.
        const room = this._monitor.height * SHARE - 90, scale = Math.min(1, room / Math.max(1, lines) / (PICTURE.height + 66));
        this._cells = windows.map((window, i) => this._cell(window, i, scale));
        for (let i = 0; i < this._cells.length; i += columns) {
            const line = row('sheen-switch-row', ...this._cells.slice(i, i + columns));
            line.x_align = Clutter.ActorAlign.CENTER;
            this._rows.add_child(line);
        }
        this._columns = columns;
        this._typed.text = windows.length ? typed || 'Type to filter, or press a number' : `No window has “${typed}” in its name`;
    }

    get columns() {
        return this._columns;
    }

    highlight(index) {
        this._cells.forEach((cell, i) => (cell.checked = i === index));
    }

    _cell(window, index, scale) {
        const width = Math.round(PICTURE.width * scale), height = Math.round(PICTURE.height * scale), app = appOf(window);
        const picture = pictureOf(window, width, height), title = words('sheen-switch-title', window.get_title() ?? app?.get_name() ?? '');
        title.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const slot = new St.Bin({width, height, child: picture ?? app?.create_icon_texture(64) ?? null});
        const head = row('sheen-switch-head', ...app ? [app.create_icon_texture(20)] : [], title, ...index < 9 ? [words('sheen-switch-number', String(index + 1))] : []);
        head.width = width;
        const cell = new St.Button({style_class: 'sheen-switch-cell', child: column('', head, slot), accessible_name: title.text});
        cell.connect('clicked', () => this.emit('item-activated', index));
        cell.connect('motion-event', () => {
            this.emit('item-entered', index);
            return Clutter.EVENT_PROPAGATE;
        });
        return cell;
    }
});

const Switcher = GObject.registerClass(
class SheenSwitcher extends SwitcherPopup {
    _init() {
        super._init(windowsNow());
        this._all = this._items;
        this._typed = '';
        this._monitor = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        this._switcherList = new Pictures(this._monitor);
        this._switcherList.show_windows(this._items, '');
        this._all.forEach(window => window.connectObject('unmanaged', () => {
            this._all = this._all.filter(other => other !== window);
            this._filter();
        }, this));
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const {x, y, width, height} = this._monitor, [, , wide, tall] = this._switcherList.get_preferred_size();
        const left = Math.round(x + (width - wide) / 2), top = Math.round(y + (height - tall) / 2);
        this._switcherList.allocate(new Clutter.ActorBox({x1: left, y1: top, x2: left + wide, y2: top + tall}));
    }

    _filter() {
        const wanted = this._typed.toLowerCase(), before = this._items[this._selectedIndex];
        this._items = this._all.filter(window => `${window.get_title()} ${appOf(window)?.get_name()}`.toLowerCase().includes(wanted));
        if (!this._all.length) {
            this.fadeAndDestroy();
            return;
        }
        this._switcherList.show_windows(this._items, this._typed);
        this._select(Math.max(0, this._items.indexOf(before)));
    }

    _keyPressHandler(key, action) {
        const {columns} = this._switcherList, count = this._items.length;
        const step = FORWARD.includes(action) ? 1 : BACKWARD.includes(action) ? -1
            : {[Clutter.KEY_Right]: 1, [Clutter.KEY_Left]: -1, [Clutter.KEY_Down]: columns, [Clutter.KEY_Up]: -columns}[key];
        const letter = String.fromCodePoint(Clutter.keysym_to_unicode(key) || 0);
        if (step) {
            if (count)
                this._select(Math.abs(step) === 1 ? (this._selectedIndex + step + count) % count : Math.max(0, Math.min(count - 1, this._selectedIndex + step)));
        } else if (key === Clutter.KEY_Delete) {
            this._items[this._selectedIndex]?.delete(global.get_current_time());
        } else if (key === Clutter.KEY_BackSpace) {
            this._typed = this._typed.slice(0, -1);
            this._filter();
        } else if (!this._typed && /[1-9]/.test(letter)) {
            if (this._items[letter - 1])
                this._itemActivated(null, letter - 1);
        } else if (/[\p{L}\p{N}.\-_]/u.test(letter) || this._typed && letter === ' ') {
            this._typed += letter.toLowerCase();
            this._filter();
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    _finish(time) {
        const window = this._items[this._selectedIndex];
        if (window)
            Main.activateWindow(window, time);
        super._finish(time);
    }
});

/** Takes the keys that switch windows, until it is destroyed. */
export class Switching {
    constructor() {
        this._take((_display, _window, _event, binding) => {
            Main.wm._workspaceSwitcherPopup?.destroy();
            this._popup = new Switcher();
            this._popup.connect('destroy', () => (this._popup = null));
            if (!this._popup.show(binding.is_reversed(), binding.get_name(), binding.get_mask()))
                this._popup?.destroy();
        });
    }

    destroy() {
        this._popup?.destroy();
        this._take(Main.wm._startSwitcher.bind(Main.wm));
    }

    _take(handler) {
        NAMES.forEach(name => Main.wm.setCustomKeybindingHandler(name, Shell.ActionMode.NORMAL, handler));
    }
}
