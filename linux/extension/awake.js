/**
 * Keeps this computer from going to sleep while Perch Studios serves a model, when the person wants that.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const SUSPEND = 4;
const TIMEOUT_MS = 5000;
/** How often it looks whether a model still runs, and how long that takes, in seconds. */
const EVERY = 300;
const LOOKS = 6;
const RUNS = ['ready', 'starting'];

export class Awake {
    constructor(settings, feed) {
        Object.assign(this, {_settings: settings, _feed: feed, _cookie: 0});
        settings.connectObject('changed', (_settings, name) => name === 'awake' && this._turn(), this);
        feed.connectObject('changed', (_feed, name) => name === 'perch' && this._show(), this);
        this._turn();
    }

    destroy() {
        this._gone = true;
        this._stop();
        this._settings.disconnectObject(this);
        this._feed.disconnectObject(this);
        this._let();
    }

    _turn() {
        this._stop();
        if (this._settings.get('awake')) {
            this._look();
            this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, EVERY, () => {
                this._look();
                return GLib.SOURCE_CONTINUE;
            });
        }
        this._show();
    }

    _stop() {
        for (const timer of [this._timer, this._looking]) {
            if (timer)
                GLib.source_remove(timer);
        }
        this._timer = this._looking = 0;
        this._feed.watch(this, false);
    }

    /** Perch is followed only while somebody looks. */
    _look() {
        if (this._looking)
            return;
        this._feed.watch(this, true);
        this._looking = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, LOOKS, () => {
            this._looking = 0;
            this._feed.watch(this, false);
            return GLib.SOURCE_REMOVE;
        });
    }

    _show() {
        const wanted = this._settings.get('awake') && !!this._feed.perch?.models.some(({state}) => RUNS.includes(state));
        if (wanted === this._wanted)
            return;
        this._wanted = wanted;
        if (!wanted) {
            this._let();
            return;
        }
        this._call('Inhibit', new GLib.Variant('(susu)', ['Sheen', 0, 'A local model is running', SUSPEND]), '(u)', said => {
            this._cookie = said;
            // It may have ended meanwhile.
            if (!this._wanted || this._gone)
                this._let();
        });
    }

    _let() {
        if (this._cookie)
            this._call('Uninhibit', new GLib.Variant('(u)', [this._cookie]), null, () => {});
        this._cookie = 0;
    }

    _call(method, values, answer, done) {
        Gio.DBus.session.call('org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager', method, values,
            answer && new GLib.VariantType(answer), Gio.DBusCallFlags.NONE, TIMEOUT_MS, null, (bus, result) => {
                try {
                    done(...bus.call_finish(result).recursiveUnpack());
                } catch (error) {
                    console.warn(`Sheen: the computer may go to sleep: ${error.message}`);
                }
            });
    }
}
