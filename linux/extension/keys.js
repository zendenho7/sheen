/**
 * The keys of Sheen: Super for the search, Super and V for what was copied, Super and A for the quick settings, Super
 * and N for today, Super and Y to answer an agent, and Alt and Tab.
 *
 * GNOME uses most of them. Its calendar's other key, Super and M, opens today as well; with more than one keyboard
 * layout, Super and Space goes on switching between them. Switched off, all are GNOME's again.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getInputSourceManager} from 'resource:///org/gnome/shell/ui/status/keyboard.js';
import {Switching} from './switcher.js';

const {NORMAL, OVERVIEW, POPUP, ALL} = Shell.ActionMode;
const {NONE, IGNORE_AUTOREPEAT} = Meta.KeyBindingFlags;
const SHELL = 'org.gnome.shell.keybindings';
const WINDOWS = 'org.gnome.desktop.wm.keybindings';

/** How many moods have a key. */
const MOODS = 9;

/** Has GNOME call `handler` for the keys it keeps under `name`. */
function bind(name, handler, {schema = SHELL, flags = IGNORE_AUTOREPEAT, modes = NORMAL | OVERVIEW | POPUP} = {}) {
    Main.wm.removeKeybinding(name);
    return Main.wm.addKeybinding(name, new Gio.Settings({schema_id: schema}), flags, modes, handler);
}

export class Keys {
    /** Each of `does` is called when its key is pressed: {search, clips, quick, today, answer, mood}. `answer` gets yes or no, `mood` its place. */
    constructor(settings, does) {
        Object.assign(this, {_settings: settings, _does: does, _grabbed: new Map()});
        const {wm, messageTray, overview} = Main, controls = overview._overview.controls;
        bind('toggle-message-tray', (...pressed) => {
            if (pressed[2]?.get_key_symbol() !== Clutter.KEY_v || !settings.get('keyClips'))
                does.today();
            else
                does.clips();
        });
        bind('toggle-quick-settings', () => does.quick());
        bind('toggle-application-view', () => does.quick());
        bind('focus-active-notification', () => does.today());
        const sources = getInputSourceManager(), layout = (...pressed) => sources._switchInputSource(...pressed);
        const spaces = handler => {
            // It compares this to know that its own key is held.
            sources._keybindingAction = bind('switch-input-source', handler, {schema: WINDOWS, flags: NONE, modes: ALL});
        };
        spaces((...pressed) => {
            if (Object.keys(sources.inputSources).length > 1)
                layout(...pressed);
            else if (Main.actionMode & (NORMAL | POPUP))
                does.search();
        });
        this._home = () => {
            bind('toggle-message-tray', wm._toggleCalendar.bind(wm));
            bind('toggle-quick-settings', wm._toggleQuickSettings.bind(wm));
            bind('toggle-application-view', controls._toggleAppsPage.bind(controls), {modes: NORMAL | OVERVIEW});
            bind('focus-active-notification', messageTray._expandActiveNotification.bind(messageTray), {flags: NONE, modes: NORMAL | OVERVIEW});
            spaces(layout);
        };
        this._grab('<Super>y', () => does.answer(true));
        this._grab('<Super><Shift>y', () => does.answer(false));
        global.display.connectObject('accelerator-activated', (_display, action) => this._grabbed.get(action)?.(), this);
        settings.connectObject('changed', (_settings, name) => ['keySuper', 'keySwitch', 'keyMoods'].includes(name) && this._choose(), this);
        this._choose();
    }

    destroy() {
        this._settings.disconnectObject(this);
        global.display.disconnectObject(this);
        this._grabbed.forEach((_does, action) => global.display.ungrab_accelerator(action));
        this._takeSuper(false);
        this._switching?.destroy();
        this._home();
    }

    /** Keys that GNOME has nothing for. */
    _grab(keys, does) {
        const action = global.display.grab_accelerator(keys, IGNORE_AUTOREPEAT);
        if (action === Meta.KeyBindingAction.NONE)
            return action;
        this._grabbed.set(action, does);
        Main.wm.allowKeybinding(Meta.external_binding_name_for_action(action), NORMAL | POPUP);
        return action;
    }

    _letGo(action) {
        if (this._grabbed.delete(action))
            global.display.ungrab_accelerator(action);
    }

    _choose() {
        this._takeSuper(this._settings.get('keySuper'));
        const moods = this._settings.get('keyMoods');
        if (moods && !this._moods)
            this._moods = [...Array(MOODS)].map((_, i) => this._grab(`<Super><Alt>${i + 1}`, () => this._does.mood(i)));
        else if (!moods && this._moods)
            this._moods = void this._moods.forEach(action => this._letGo(action));
        const switches = this._settings.get('keySwitch');
        if (switches === !!this._switching)
            return;
        this._switching?.destroy();
        this._switching = switches ? new Switching() : null;
    }

    /** Has the Super key open the search, and a second press the overview; or gives it back. */
    _takeSuper(yes) {
        if (yes === !!this._super)
            return;
        const signal = {signalId: 'overlay-key'};
        if (!yes) {
            global.display.disconnect(this._super);
            this._super = 0;
            GObject.signal_handlers_unblock_matched(global.display, signal);
            Main.wm.allowKeybinding('overlay-key', NORMAL | OVERVIEW);
            return;
        }
        // GNOME's own handler waits meanwhile.
        GObject.signal_handlers_block_matched(global.display, signal);
        this._super = global.display.connect('overlay-key', () => {
            if (Main.overview.visible)
                Main.overview.toggle();
            else if (this._does.search(true))
                Main.overview.show();
        });
        Main.wm.allowKeybinding('overlay-key', NORMAL | OVERVIEW | POPUP);
    }
}
