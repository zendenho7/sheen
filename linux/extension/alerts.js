/**
 * How much of each app waits to be seen, for the number on its icon in the dock.
 *
 * An app that tells docks a number of its own (the launcher signal Ubuntu's dock knows) is believed. For all others the
 * notifications count that GNOME still keeps and that came since the app was last in front. Reads both and changes
 * neither. Emits `changed` when a number may differ. What was seen and what apps said is left in `kept`, so it holds
 * after the lock screen. The rules are in `figures.js`. Start at `Alerts`.
 */
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ownCount, waitingCount} from './figures.js';

const LAUNCHER = 'com.canonical.Unity.LauncherEntry';

export class Alerts extends EventEmitter {
    /** `kept` is an object that outlives the version and the lock screen. */
    constructor(kept) {
        super();
        kept.alerts ??= {own: new Map(), seen: new WeakSet()};
        /** What apps say themselves: their id, and {values, sender}. */
        this._own = kept.alerts.own;
        /** Those whose end is waited for: their id, and the watch. */
        this._watches = new Map();
        this._seen = kept.alerts.seen;
        this._tracker = Shell.WindowTracker.get_default();
        this._tracker.connectObject('notify::focus-app', () => this._look(), this);
        this._told = Gio.DBus.session.signal_subscribe(null, LAUNCHER, 'Update', null, null, Gio.DBusSignalFlags.NONE,
            (_bus, sender, _path, _name, _signal, values) => this._heard(sender, ...values.recursiveUnpack()));
        const {messageTray: tray} = Main;
        tray.connectObject('source-added', (_tray, source) => this._follow(source), 'source-removed', () => this.emit('changed'), this);
        tray.getSources().forEach(source => this._follow(source));
        this._own.forEach(({sender}, id) => this._watch(id, sender));
        this._look();
    }

    destroy() {
        this._tracker.disconnectObject(this);
        Main.messageTray.disconnectObject(this);
        Main.messageTray.getSources().forEach(source => source.disconnectObject(this));
        Gio.DBus.session.signal_unsubscribe(this._told);
        this._watches.forEach(watch => Gio.bus_unwatch_name(watch));
        this._watches.clear();
        this.disconnectAll();
    }

    /** How many wait in `app`, 0 when none do. */
    of(app) {
        const id = app.get_id();
        return ownCount(this._own.get(id)?.values) || waitingCount(this._notes(id), note => this._seen.has(note));
    }

    /** The notifications of the app with that id. The two ways to send one keep their app under different names. */
    _notes(id) {
        return Main.messageTray.getSources().filter(source => (source.app ?? source._app)?.get_id() === id).flatMap(source => source.notifications);
    }

    _follow(source) {
        const changed = () => this._look();
        source.connectObject('notification-added', changed, 'notification-removed', changed, this);
        this._look();
    }

    /** What is there while its app is in front counts as seen. */
    _look() {
        const front = this._tracker.focus_app;
        if (front)
            this._notes(front.get_id()).forEach(note => this._seen.add(note));
        this.emit('changed');
    }

    _heard(sender, address, values) {
        const id = address.replace(/^application:\/\//, ''), was = this._own.get(id);
        // It says only what differs from the last time.
        this._own.set(id, {values: was?.sender === sender ? {...was.values, ...values} : values, sender});
        this._watch(id, sender);
        this.emit('changed');
    }

    /** When `sender` ends, its number goes with it. */
    _watch(id, sender) {
        if (this._watches.has(id))
            Gio.bus_unwatch_name(this._watches.get(id));
        this._watches.set(id, Gio.bus_watch_name(Gio.BusType.SESSION, sender, Gio.BusNameWatcherFlags.NONE, null, () => {
            if (this._own.get(id)?.sender !== sender)
                return;
            this._own.delete(id);
            Gio.bus_unwatch_name(this._watches.get(id));
            this._watches.delete(id);
            this.emit('changed');
        }));
    }
}
