/**
 * Loads the newest installed version of Sheen, and swaps in a newer one while the desktop runs.
 *
 * GNOME reads the files of an extension once in a session. So this file and `metadata.json` stay the same, and each
 * version lies in a folder of its own, which the desktop has not read before. The file `current` names the versions,
 * the newest first; when one does not start, the next is taken. Versions that came with another loader wait in the file
 * `next` until that loader runs, from the next login on. What is shown is written to `running`, for the `sheen` command. Everything on the screen belongs to the version's `Dock`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export default class Sheen extends Extension {
    enable() {
        // GNOME opens the overview at login; Ubuntu's own dock prevents that too.
        if (Main.layoutManager._startingUp && Main.sessionMode.hasOverview) {
            Main.sessionMode.hasOverview = false;
            this._started = Main.layoutManager.connect('startup-complete', () => this._allowOverview());
        }
        /** What outlives a version and the lock screen, where GNOME switches extensions off. */
        if (!this._kept) {
            this._kept = {};
            // The first time in this session, so this is the loader that lies beside the file.
            this._takeOver();
        }
        this._on = true;
        this._watch = this.dir.get_child('current').monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._watch.connect('changed', () => this._load());
        this._load();
    }

    disable() {
        this._on = false;
        this._allowOverview();
        this._watch.cancel();
        this._watch = null;
        this._stop();
    }

    /** Shows the newest version that starts. */
    async _load() {
        const names = this._names();
        if (!names.length || names[0] === this._wanted && this._dock)
            return;
        this._wanted = names[0];
        let trouble = '';
        for (const name of names) {
            try {
                // Read before the one on the screen goes, so nothing is missing meanwhile.
                const module = await import(`file://${this.path}/versions/${name}/dock.js`);
                if (!this._on || this._wanted !== names[0])
                    return;
                this._stop();
                this._start(module, name);
                this._tell(name, trouble);
                return;
            } catch (error) {
                console.error(`Sheen: version ${name} did not start: ${error.message}\n${error.stack}`);
                trouble ||= error.message;
                if (!this._on || this._wanted !== names[0])
                    return;
            }
        }
        this._tell('', trouble);
    }

    /** From now on `current` names the versions that waited for this loader. */
    _takeOver() {
        try {
            this.dir.get_child('next').move(this.dir.get_child('current'), Gio.FileCopyFlags.OVERWRITE, null, null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                console.warn(`Sheen: ${error.message}`);
        }
    }

    _names() {
        try {
            const [, bytes] = GLib.file_get_contents(`${this.path}/current`);
            return new TextDecoder().decode(bytes).split(/\s+/).filter(Boolean);
        } catch {
            return [];
        }
    }

    _start({Dock}, name) {
        const folder = `${this.path}/versions/${name}`;
        const sheet = Gio.File.new_for_path(`${folder}/stylesheet.css`);
        this._theme().load_stylesheet(sheet);
        this._sheet = sheet;
        this._dock = new Dock(folder, this._kept);
    }

    _stop() {
        this._dock?.destroy();
        this._dock = null;
        if (this._sheet)
            this._theme().unload_stylesheet(this._sheet);
        this._sheet = null;
    }

    _theme() {
        return St.ThemeContext.get_for_stage(global.stage).get_theme();
    }

    _tell(version, error) {
        try {
            GLib.file_set_contents(`${this.path}/running`, JSON.stringify({wanted: this._wanted, version, error}));
        } catch (failure) {
            console.warn(`Sheen: ${failure.message}`);
        }
    }

    _allowOverview() {
        if (!this._started)
            return;
        Main.layoutManager.disconnect(this._started);
        this._started = 0;
        Main.sessionMode.hasOverview = true;
    }
}
