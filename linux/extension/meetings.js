/**
 * The meeting that begins soon, from the calendars GNOME knows, and the link to join it.
 *
 * GNOME's calendar tells only names and times, so the link is looked up in the entry itself, at Evolution's data
 * server on the session bus. Nothing is asked of the internet here. Start at `Meetings`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {joinLink, meetingNow} from './moments.js';

const SERVER = 'org.gnome.evolution.dataserver.';
const TIMEOUT_MS = 10000;
const DAY = 24 * 60 * 60000;

export class Meetings {
    /** `seen` is a set of the ids that were sent away. `changed` is called when `next` differs. The first `look` starts it. */
    constructor(seen, changed) {
        this._seen = seen;
        this._changed = changed;
        this._gone = new Gio.Cancellable();
        this._links = new Map();
        this._events = [];
        /** {id, name, begin, link}, or null. */
        this.next = null;
        this._dates = Main.panel.statusArea.dateMenu;
        this._source = this._dates._eventSource;
        this._source?.connectObject('changed', () => this.look(), this);
    }

    destroy() {
        this._gone.cancel();
        this._source?.disconnectObject(this);
    }

    /** Sends the meeting away. */
    dismiss() {
        if (this.next)
            this._seen.add(this.next.id);
        this.look();
    }

    /** To be called each minute too. */
    look() {
        const now = Date.now(), today = new Date().toDateString();
        // GNOME reads a new month only when its calendar is opened.
        if (today !== this._today && !this._dates.menu.isOpen) {
            this._today = today;
            this._dates._calendar?.setDate(new Date());
        }
        // While somebody leafs through other months, today is not among what GNOME has; then what was there holds.
        const {_curRequestBegin: from, _curRequestEnd: to} = this._source ?? {};
        if (from <= now && now < to) {
            this._events = this._source.getEvents(new Date(now - DAY), new Date(now + DAY))
                .map(({id, summary, date, end}) => ({id, name: summary || 'Meeting', begin: date.getTime(), end: end.getTime()}));
        }
        const next = meetingNow(this._events, now, this._seen);
        const before = JSON.stringify(this.next);
        this.next = next && {...next, link: this._links.get(next.id) ?? null};
        if (next && !this._links.has(next.id))
            this._find(next.id);
        if (JSON.stringify(this.next) !== before)
            this._changed();
    }

    async _find(id) {
        this._links.set(id, null);
        // How GNOME's calendar server names an event: the calendar, the entry, and which one of a row it is.
        const [calendar, entry] = id.split('\n');
        try {
            const factory = await this._server();
            const [path, name] = await this._ask(factory, '/org/gnome/evolution/dataserver/CalendarFactory', 'CalendarFactory',
                'OpenCalendar', new GLib.Variant('(s)', [calendar]));
            await this._ask(name, path, 'Calendar', 'Open', null);
            const [text] = await this._ask(name, path, 'Calendar', 'GetObject', new GLib.Variant('(ss)', [entry, '']));
            this._links.set(id, joinLink(text));
        } catch (error) {
            if (!this._gone.is_cancelled())
                console.warn(`Sheen: no link for a meeting: ${error.message}`);
        }
        if (!this._gone.is_cancelled())
            this.look();
    }

    /** The name of the data server has a number that rises with its versions. */
    async _server() {
        const [names] = await this._ask('org.freedesktop.DBus', '/org/freedesktop/DBus', null, 'ListActivatableNames', null);
        const found = names.find(name => /^Calendar\d+$/.test(name.slice(SERVER.length)) && name.startsWith(SERVER));
        if (!found)
            throw new Error('there is no calendar server');
        return found;
    }

    _ask(name, path, kind, method, values) {
        const where = kind ? `${SERVER}${kind}` : 'org.freedesktop.DBus';
        return new Promise((resolve, reject) => Gio.DBus.session.call(name, path, where, method, values, null,
            Gio.DBusCallFlags.NONE, TIMEOUT_MS, this._gone, (bus, result) => {
                try {
                    resolve(bus.call_finish(result).recursiveUnpack());
                } catch (error) {
                    reject(error);
                }
            }));
    }
}
