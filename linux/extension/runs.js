/**
 * Long commands: what `sheen run` started in a terminal and has not ended.
 *
 * Each tells its beginning and end in a small file, written by `linux/tools/switch`. Files outlive the lock screen and
 * an update of Sheen, so nothing is missed. Start at `Runs`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

/** An end that is older is no news, in milliseconds. */
const OLD = 60 * 60000;

export class Runs {
    /**
     * `changed` is called when `list` differs, and `ended` with each command that has ended.
     * Nothing is read before the first `look`.
     */
    constructor(changed, ended) {
        this._changed = changed;
        this._ended = ended;
        /** Each {name, folder, pid, began, usual}, the oldest first. Times are in milliseconds, `usual` may be null. */
        this.list = [];
        this._folder = Gio.File.new_for_path(`${GLib.get_user_runtime_dir()}/sheen/runs`);
        GLib.mkdir_with_parents(this._folder.get_path(), 0o700);
        this._watch = this._folder.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._watch.connect('changed', () => this.look());
    }

    destroy() {
        this._watch.cancel();
    }

    /** Reads the files anew, and forgets commands that are gone without a word. */
    look() {
        const ended = [], list = [];
        for (const info of this._folder.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null)) {
            if (!/^\d+\.json$/.test(info.get_name()))
                continue;
            const file = this._folder.get_child(info.get_name()), run = Runs._read(file);
            if (!run)
                continue;
            const over = !!run.ended;
            if (!over && GLib.file_test(`/proc/${run.pid}`, GLib.FileTest.EXISTS)) {
                list.push(run);
                continue;
            }
            file.delete(null);
            if (over && Date.now() - run.ended < OLD)
                ended.push(run);
        }
        const before = JSON.stringify(this.list);
        this.list = list.sort((a, b) => a.began - b.began);
        ended.forEach(run => this._ended(run));
        if (JSON.stringify(this.list) !== before)
            this._changed();
    }

    static _read(file) {
        try {
            return JSON.parse(new TextDecoder().decode(file.load_contents(null)[1]));
        } catch {
            return null;
        }
    }
}
