/**
 * The settings of Sheen: one file in ~/.config, read at the start and written a moment after a change.
 *
 * Emits `changed` with the name of the one that differs. What there is to set stands in `settingsList.js`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import {settled} from './settingsList.js';

const SAVES = 400;

export class Settings extends EventEmitter {
    constructor() {
        super();
        this._path = `${GLib.get_user_config_dir()}/sheen/settings.json`;
        let said = null;
        try {
            said = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(this._path)[1]));
        } catch {
            // The first run, or a file that somebody broke: all is as it is at first.
        }
        this._values = settled(said);
    }

    destroy() {
        this.disconnectAll();
        if (!this._saving)
            return;
        GLib.source_remove(this._saving);
        this._save();
    }

    get(name) {
        return this._values[name];
    }

    set(name, value) {
        if (this._values[name] === value)
            return;
        this._values = settled({...this._values, [name]: value});
        if (!this._saving) {
            this._saving = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVES, () => {
                this._save();
                return GLib.SOURCE_REMOVE;
            });
        }
        this.emit('changed', name);
    }

    _save() {
        this._saving = 0;
        try {
            GLib.mkdir_with_parents(GLib.path_get_dirname(this._path), 0o700);
            Gio.File.new_for_path(this._path).replace_contents(JSON.stringify(this._values, null, 2), null, false, Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            console.warn(`Sheen: the settings could not be kept: ${error.message}`);
        }
    }
}
