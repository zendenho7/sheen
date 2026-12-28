/**
 * The dock's end of the helper: the program that talks to Starling, Perch and Roost.
 *
 * Owns the running program and the newest state of each of the three. What they look like is written
 * down in `crates/helper/src/feed.rs`. Emits `changed` with the name of the one that differs, and
 * `failed` with what was asked and a sentence. Start at `Feed`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

/** How long until it is started again after it ended by itself, in seconds. */
const AGAIN = 10;
/** How long Perch and Roost are followed after the start, in seconds, so their tiles are there at the first sight. */
const FIRST = 4;
/** How many speeds the model's chart shows, one for each second. */
const SPEEDS = 60;

export class Feed extends EventEmitter {
    /** `program` is where the helper is. Without it there is nothing to show, and nothing is started. */
    constructor(program) {
        super();
        this._program = program;
        this._watchers = new Set();
        this._gone = new Gio.Cancellable();
        this._forget();
        if (GLib.file_test(program, GLib.FileTest.IS_EXECUTABLE))
            this._start();
    }

    /** Forgets everybody who listens too. */
    destroy() {
        this.stop();
        this.disconnectAll();
    }

    /** Ends the helper. Nothing is emitted afterwards. */
    stop() {
        this._gone.cancel();
        for (const timer of [this._again, this._first]) {
            if (timer)
                GLib.source_remove(timer);
        }
        this._again = this._first = 0;
        this._end();
    }

    /** Says that `who` can be seen now or no longer. Perch and Roost are asked only while somebody can. */
    watch(who, on) {
        const before = this._watchers.size > 0;
        if (on)
            this._watchers.add(who);
        else
            this._watchers.delete(who);
        if (before !== this._watchers.size > 0)
            this.ask({ask: 'look', on: !before});
    }

    /** Asks the helper for something: an `Ask` of its feed. */
    ask(what) {
        if (!this._input)
            return;
        try {
            this._input.write_all(`${JSON.stringify(what)}\n`, null);
        } catch (error) {
            console.warn(`Sheen: the helper did not take a question: ${error.message}`);
        }
    }

    _forget() {
        /** Each is null until something is known, and again when the helper ended. */
        this.starling = this.perch = this.roost = null;
        /** What was written each second while it was watched, the newest last. */
        this.speeds = [];
    }

    _start() {
        try {
            this._process = Gio.Subprocess.new([this._program],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        } catch (error) {
            console.warn(`Sheen: the helper could not be started: ${error.message}`);
            return;
        }
        this._input = this._process.get_stdin_pipe();
        this._lines = new Gio.DataInputStream({base_stream: this._process.get_stdout_pipe()});
        this._read(this._lines);
        this._process.wait_async(null, (process, result) => process.wait_finish(result));
        if (this._watchers.size > 0)
            this.ask({ask: 'look', on: true});
        this.watch(this, true);
        this._first = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, FIRST, () => {
            this._first = 0;
            this.watch(this, false);
            return GLib.SOURCE_REMOVE;
        });
    }

    /** The helper ends by itself once its input is closed. */
    _end() {
        this._input?.close_async(GLib.PRIORITY_DEFAULT, null, (input, result) => {
            try {
                input.close_finish(result);
            } catch {
                // It was gone already.
            }
        });
        this._input = this._lines = this._process = null;
    }

    _read(lines) {
        lines.read_line_async(GLib.PRIORITY_DEFAULT, this._gone, (_lines, result) => {
            let line = null;
            try {
                [line] = lines.read_line_finish_utf8(result);
            } catch (error) {
                if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    return;
                console.warn(`Sheen: the helper can't be read: ${error.message}`);
            }
            if (line === null) {
                this._ended();
                return;
            }
            this._take(line);
            if (lines === this._lines)
                this._read(lines);
        });
    }

    _ended() {
        this._end();
        if (this._first)
            GLib.source_remove(this._first);
        this._first = 0;
        this._watchers.delete(this);
        this._forget();
        ['starling', 'perch', 'roost'].forEach(name => this.emit('changed', name));
        this._again = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, AGAIN, () => {
            this._again = 0;
            this._start();
            return GLib.SOURCE_REMOVE;
        });
    }

    _take(line) {
        let news;
        try {
            news = JSON.parse(line);
        } catch {
            return;
        }
        if (news.from === 'failed') {
            this.emit('failed', news.ask, news.text);
            return;
        }
        if (news.from === 'perch')
            this.speeds = [...this.speeds, news.speed].slice(-SPEEDS);
        this[news.from] = news;
        this.emit('changed', news.from);
    }
}
