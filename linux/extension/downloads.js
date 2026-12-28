/**
 * What is on its way to this computer: files from a browser, and models that Perch Studios gets.
 *
 * A browser writes into a file of its own in the downloads folder and gives it its name at the end, so the folder tells
 * what arrives and what is here. How much there will be only the browser knows. Some tell it to docks; Chrome does so
 * only on Unity and KDE, so of its files one learns how much is here and how fast it comes. Nothing is read while
 * nothing arrives. Start at `Downloads`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {arriving, partOf, titleOf} from './arriving.js';

const {FileMonitorEvent} = Gio;
/** How long one lasts before it is told, and how long it may rest until it counts as given up, in milliseconds. */
const SOON = 1500;
const RESTS = 20000;
/** Others tell docks how far they are with something else. */
const BROWSERS = /chrom|firefox|brave|edge|vivaldi|opera/i;
const LAUNCHER = 'com.canonical.Unity.LauncherEntry';
/** Programs tell their progress only while somebody has this name. Ubuntu's own dock does, which is off while Sheen is on. */
const LISTENER = 'com.canonical.Unity';

export class Downloads {
    /** `changed` is called when `list` differs, and `here` with each {name, size, uri} that has arrived; `uri` is null for a model. */
    constructor(feed, changed, here) {
        Object.assign(this, {_feed: feed, _changed: changed, _here: here, _files: new Map(), _browsers: new Map(), _ticks: 0, _models: []});
        /** Each {id, name, got, part, left, checking, speed}: bytes, 0 to 1 or null, seconds or null, and bytes a second of a file. The one that began first comes first. */
        this.list = [];
        this._folder = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD);
        // Some have it set to their home, where it would be anybody's file.
        if (this._folder && this._folder !== GLib.get_home_dir()) {
            this._watch = Gio.File.new_for_path(this._folder).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            this._watch.connect('changed', (_watch, file, other, event) => this._heard(file, other, event));
        }
        this._name = Gio.bus_own_name(Gio.BusType.SESSION, LISTENER, Gio.BusNameOwnerFlags.ALLOW_REPLACEMENT, null, null, null);
        this._told = Gio.DBus.session.signal_subscribe(null, LAUNCHER, 'Update', null, null, Gio.DBusSignalFlags.NONE,
            (_bus, _sender, _path, _name, _signal, values) => this._browser(...values.recursiveUnpack()));
        feed.connectObject('changed', (_feed, name) => name === 'perch' && this._perch(), this);
    }

    destroy() {
        this._watch?.cancel();
        Gio.DBus.session.signal_unsubscribe(this._told);
        Gio.bus_unown_name(this._name);
        this._feed.disconnectObject(this);
        this._stop();
    }

    _heard(file, other, event) {
        const name = file.get_basename(), known = this._files.get(name);
        if (event === FileMonitorEvent.RENAMED && known) {
            this._files.delete(name);
            const next = other.get_basename();
            // Chrome gives it its name once it knows where it goes, and again at the end.
            if (arriving(next))
                this._files.set(next, {...known, file: other});
            else if (known.told)
                this._here({name: next, size: known.got, uri: other.get_uri()});
        } else if (event === FileMonitorEvent.DELETED || event === FileMonitorEvent.MOVED_OUT) {
            this._files.delete(name);
        } else if (arriving(name) && !known && [FileMonitorEvent.CREATED, FileMonitorEvent.CHANGED, FileMonitorEvent.MOVED_IN].includes(event)) {
            this._files.set(name, {file, began: Date.now(), grew: Date.now(), got: 0, speed: 0});
        } else {
            return;
        }
        this._look();
    }

    /** What a program tells docks: `progress` is that of all its downloads together. */
    _browser(program, {progress, 'progress-visible': visible}) {
        if (!BROWSERS.test(program))
            return;
        if (visible === false)
            this._browsers.delete(program);
        else if (progress !== undefined)
            this._browsers.set(program, progress);
    }

    _perch() {
        const before = this._models, now = this._feed.perch?.downloads ?? [];
        // One that was stopped leaves early; one that is whole was compared last.
        for (const gone of before.filter(each => each.checking && !now.some(({id}) => id === each.id)))
            this._here({name: gone.name, size: gone.size, uri: null});
        this._models = now;
        if (before.length || now.length)
            this._tell();
    }

    /** Looks how far each file is, as often as a second as long as there is one. */
    _look() {
        if (this._files.size && !this._ticks) {
            this._ticks = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                this._measure();
                if (this._files.size)
                    return GLib.SOURCE_CONTINUE;
                this._ticks = 0;
                return GLib.SOURCE_REMOVE;
            });
        }
        this._tell();
    }

    _stop() {
        if (this._ticks)
            GLib.source_remove(this._ticks);
        this._ticks = 0;
    }

    _measure() {
        const now = Date.now();
        for (const [name, each] of this._files) {
            each.file.query_info_async('standard::size', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, null, (file, result) => {
                let size;
                try {
                    size = file.query_info_finish(result).get_size();
                } catch {
                    // It went away meanwhile, and that is told by the folder.
                    return;
                }
                if (size > each.got) {
                    each.speed = each.speed ? each.speed * 0.8 + (size - each.got) * 0.2 : size - each.got;
                    Object.assign(each, {got: size, grew: now});
                } else if (now - each.grew > RESTS) {
                    this._files.delete(name);
                }
                this._tell();
            });
        }
    }

    _tell() {
        const now = Date.now(), files = [...this._files.values()].filter(({began, got}) => got && now - began >= SOON);
        files.forEach(each => (each.told = true));
        const part = partOf([...this._browsers.values()]);
        const list = files.map(({file, got, speed}) => ({
            id: file.get_uri(), name: titleOf(file.get_basename()), got, checking: false, speed: Math.round(speed),
            // What the browser tells is of all of them together.
            part, left: part && files.length === 1 && speed ? Math.round((got / part - got) / speed) : null,
        })).concat(this._models.map(({id, name, got, size, left, checking}) => ({id, name, got, checking, left, part: size ? got / size : null})));
        if (JSON.stringify(list) === JSON.stringify(this.list))
            return;
        this.list = list;
        this._changed();
    }
}
