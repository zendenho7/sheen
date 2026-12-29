/**
 * Whether there is a newer Sheen, and getting it. Both are done by the `sheen` command, `linux/tools/switch`.
 *
 * It only looks by itself; it installs nothing before somebody presses the button. Start at `Updates`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {changeText, newsIn} from './moments.js';

/** How long after the start it looks for the first time, and how often then, in seconds. */
const FIRST = 180;
const EVERY = 6 * 60 * 60;
/** Somebody who opens the island may be waiting for one, so it looks then too, but not more often than this. */
const GLANCE = 5 * 60;

export class Updates {
    /**
     * `folder` is where this version lies. `kept.update` outlives it: {checked, commit, changes, busy}. `found` is called
     * when there is news that was not told yet, and `ended` with a sentence when an update did not bring a new version
     * to the screen. It looks by itself only while `may` returns true.
     */
    constructor(folder, kept, {found, ended, may}) {
        this._found = found;
        this._may = may;
        this._ended = ended;
        this._gone = new Gio.Cancellable();
        this._kept = kept.update ??= {checked: 0, commit: '', changes: [], busy: false};
        try {
            this._about = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${folder}/version.json`)[1]));
        } catch {
            this._about = {};
        }
        /** Whether this is the version that an update has just brought. */
        this.fresh = this._kept.busy && this._kept.commit === this._about.commit;
        this._kept.busy = false;
        if (this._about.tool)
            this._wait(Math.max(FIRST, EVERY - (Date.now() - this._kept.checked) / 1000));
    }

    destroy() {
        // An update that is on its way goes on; it ends in the next version.
        this._gone.cancel();
        if (this._timer)
            GLib.source_remove(this._timer);
    }

    /** What a newer version brings, a line each, or null when there is none. */
    get news() {
        const {commit, changes} = this._kept;
        return changes.length && commit !== this._about.commit ? changes.map(changeText) : null;
    }

    get busy() {
        return this._kept.busy;
    }

    /** Gets the newer version. When it is there, the loader puts it in the place of this one. */
    install() {
        if (this.busy)
            return;
        this._kept.busy = true;
        this._call([], (_good, said, trouble) => {
            this._kept.busy = false;
            this._ended((said || trouble).split('\n').at(-1) || 'The update did not work.');
        });
    }

    /** Looks because somebody opened the island. What it finds is shown there, by `told`, and not announced as well. */
    glance(told) {
        if (this._about.tool && this._may() && !this.busy && Date.now() - this._kept.checked > GLANCE * 1000)
            this.look(told);
    }

    /** Looks now. `told` is called when there is news, and `ended` in any case, with whether GitHub answered. */
    look(told = this._found, ended = () => {}) {
        this._kept.checked = Date.now();
        this._call(['--check'], (good, said) => {
            const news = good ? newsIn(said) : null;
            if (!news) {
                ended(false);
                return;
            }
            const {commit, changes} = news, fresh = commit !== this._kept.commit;
            Object.assign(this._kept, {commit, changes});
            if (fresh && this.news)
                told();
            ended(true);
        });
    }

    _wait(seconds) {
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Math.round(seconds), () => {
            this._timer = 0;
            if (this._may())
                this.look();
            this._wait(EVERY);
            return GLib.SOURCE_REMOVE;
        });
    }

    /** `done` gets whether it worked, what it said and what it said about trouble, unless this version is gone by then. */
    _call(more, done) {
        let child;
        try {
            child = Gio.Subprocess.new([this._about.tool, 'update', ...more],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        } catch (error) {
            done(false, '', error.message);
            return;
        }
        child.communicate_utf8_async(null, this._gone, (_child, result) => {
            let said, trouble;
            try {
                [, said, trouble] = child.communicate_utf8_finish(result);
            } catch (error) {
                if (!this._gone.is_cancelled())
                    done(false, '', error.message);
                return;
            }
            done(child.get_successful(), said.trim(), trouble.trim());
        });
    }
}
