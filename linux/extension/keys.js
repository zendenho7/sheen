/**
 * The two keys of Sheen: Super and V for what was copied, Super and Space for the search.
 *
 * GNOME uses both. Super and M still opens its calendar, and with more than one keyboard layout, Super and Space goes on
 * switching between them. Switched off, both are GNOME's again.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getInputSourceManager} from 'resource:///org/gnome/shell/ui/status/keyboard.js';

const {NORMAL, OVERVIEW, POPUP, ALL} = Shell.ActionMode;

export class Keys {
    /** `clips` and `search` are called when their keys are pressed. */
    constructor({clips, search}) {
        const calendar = (...pressed) => Main.wm._toggleCalendar(...pressed);
        this._calendar = handler => {
            Main.wm.removeKeybinding('toggle-message-tray');
            Main.wm.addKeybinding('toggle-message-tray', new Gio.Settings({schema_id: 'org.gnome.shell.keybindings'}),
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, NORMAL | OVERVIEW | POPUP, handler);
        };
        const sources = getInputSourceManager();
        const layout = (...pressed) => sources._switchInputSource(...pressed);
        this._layout = handler => {
            Main.wm.removeKeybinding('switch-input-source');
            // It compares this to know that its own key is held.
            sources._keybindingAction = Main.wm.addKeybinding('switch-input-source',
                new Gio.Settings({schema_id: 'org.gnome.desktop.wm.keybindings'}), Meta.KeyBindingFlags.NONE, ALL, handler);
        };
        this._home = () => {
            this._calendar(calendar);
            this._layout(layout);
        };
        this._calendar((display, window, event, binding) => {
            if (event?.get_key_symbol() === Clutter.KEY_v)
                clips();
            else
                calendar(display, window, event, binding);
        });
        this._layout((display, window, event, binding) => {
            if (Object.keys(sources.inputSources).length > 1)
                layout(display, window, event, binding);
            else if (Main.actionMode & (NORMAL | POPUP))
                search();
        });
    }

    destroy() {
        this._home();
    }
}
