/**
 * Today: the calendar with what is planned, a timer, what happened meanwhile, and the to-dos.
 *
 * The events and the notifications are GNOME's own. Start at `TodayPanel`.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {field, scrolling} from './controls.js';
import {lengthText} from './figures.js';
import {iconButton} from './musicTile.js';
import {column, pill, row, words} from './parts.js';
import {dueText} from './todoList.js';

const CENTER = Clutter.ActorAlign.CENTER;
const DAY = 24 * 60 * 60000;
const WEEKS = 6;
const TIMERS = [['5 min', 5, 'Timer'], ['15 min', 15, 'Timer'], ['Focus 25', 25, 'Focus']];
const MOST = {events: 4, notes: 20};

const midnight = (year, month, day) => new Date(year, month, day);
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const wide = actor => Object.assign(actor, {x_expand: true, y_align: CENTER});

export const TodayPanel = GObject.registerClass(
class SheenTodayPanel extends St.BoxLayout {
    constructor({now, weather, todos, close}) {
        super({style_class: 'sheen-today'});
        Object.assign(this, {_now: now, _todos: todos, _close: close, _chosen: new Date()});
        this._dates = Main.panel.statusArea.dateMenu;
        this._first = midnight(this._chosen.getFullYear(), this._chosen.getMonth(), 1);

        this._clock = words('sheen-isle-clock');
        this._sky = words('sheen-option-note');
        const date = words('sheen-option-title', GLib.DateTime.new_now_local().format('%A, %-d %B'));
        const lines = wide(column('', date, this._sky));
        this._calendar = column('sheen-calendar');
        this._events = column('sheen-events');
        const left = column('sheen-today-side', row('sheen-today-now', this._clock, lines), this._calendar, this._events,
            new St.Widget({y_expand: true}), row('sheen-today-timer', wide(words('sheen-option-title', 'Timer')), ...TIMERS.map(([label, minutes, name], i) =>
                pill(label, () => {
                    close();
                    now.startTimer(minutes, name);
                }, i === TIMERS.length - 1 ? 'go' : ''))));

        this._notes = column('sheen-notes');
        this._quiet = words('sheen-quiet', 'Nothing new.');
        this._clear = pill('Clear', () => this._waiting().forEach(note => note.destroy()));
        this._list = column('sheen-todos');
        this._tidy = pill('Remove done', () => todos.tidy());
        const entry = field('Add: dentist tomorrow at 3 pm', 'list-add-symbolic', text => {
            todos.add(text);
            return true;
        });
        const right = column('sheen-today-side', this._head('Notifications', this._clear), this._quiet, scrolling('sheen-notes-scroll', this._notes),
            this._head('To do', this._tidy), scrolling('sheen-todos-scroll', this._list), entry);
        [left, right].forEach(side => this.add_child(side));

        this._dates._eventSource?.connectObject('changed', () => this._showMonth(), this);
        now.connectObject('changed', () => this._tell(), this);
        weather.connectObject('changed', () => this._showSky(weather), this);
        todos.connectObject('changed', () => this._showTodos(), this);
        const again = () => this._showNotes();
        Main.messageTray.connectObject('source-added', (_tray, source) => {
            source.connectObject('notification-added', again, 'notification-removed', again, this);
            again();
        }, 'source-removed', again, this);
        Main.messageTray.getSources().forEach(source => source.connectObject('notification-added', again, 'notification-removed', again, this));
        // The month of today is what the meetings on the island are read from.
        this.connect('destroy', () => {
            this._over = true;
            this._dates._calendar?.setDate(new Date());
        });
        weather.look();
        this._tell();
        this._showSky(weather);
        this._ask();
        this._showMonth();
        this._showNotes();
        this._showTodos();
    }

    _head(name, button) {
        return row('sheen-today-head', wide(words('sheen-heading small', name)), button);
    }

    _tell() {
        this._clock.text = this._now.time;
    }

    _showSky({now}) {
        this._sky.visible = !!now;
        this._sky.text = now ? `${now.degrees}, ${now.words.toLowerCase()}` : '';
    }

    /** The first day that is shown: the week begins as GNOME has it. */
    _begin() {
        const start = this._dates._calendar?._weekStart ?? 1;
        return midnight(this._first.getFullYear(), this._first.getMonth(), 1 - (this._first.getDay() - start + 7) % 7);
    }

    _ask() {
        const begin = this._begin();
        this._dates._eventSource?.requestRange(begin, new Date(begin.getTime() + WEEKS * 7 * DAY));
    }

    _leaf(months) {
        this._first = midnight(this._first.getFullYear(), this._first.getMonth() + months, 1);
        this._ask();
        this._showMonth();
    }

    _showMonth() {
        if (this._over)
            return;
        this._calendar.destroy_all_children();
        const name = this._first.toLocaleDateString('en-GB', {month: 'long', year: 'numeric'});
        this._calendar.add_child(row('sheen-calendar-head', wide(words('sheen-option-title', name)),
            iconButton('go-previous-symbolic', 'Month before', () => this._leaf(-1), 'sheen-mini'),
            iconButton('go-next-symbolic', 'Next month', () => this._leaf(1), 'sheen-mini')));
        const begin = this._begin(), day = i => midnight(begin.getFullYear(), begin.getMonth(), begin.getDate() + i);
        this._calendar.add_child(row('sheen-week', ...[...Array(7)].map((_, i) => {
            const label = words('sheen-weekday', day(i).toLocaleDateString('en-GB', {weekday: 'short'}).slice(0, 2));
            label.x_align = CENTER;
            return new St.Bin({style_class: 'sheen-day-slot', child: label});
        })));
        for (let week = 0; week < WEEKS; week++) {
            // The last row can be all of the next month.
            if (week > 3 && day(week * 7).getMonth() !== this._first.getMonth())
                break;
            this._calendar.add_child(row('sheen-week', ...[...Array(7)].map((_, i) => this._day(day(week * 7 + i)))));
        }
        this._showEvents();
    }

    _day(date) {
        const planned = this._dates._eventSource?.hasEvents(date);
        const number = words('', String(date.getDate())), dot = new St.Widget({style_class: 'sheen-day-dot', x_align: CENTER, opacity: planned ? 255 : 0});
        number.x_align = CENTER;
        const today = sameDay(date, new Date());
        const button = new St.Button({
            style_class: `sheen-day-slot sheen-day ${today ? 'today' : ''} ${date.getMonth() === this._first.getMonth() ? '' : 'other'}`,
            can_focus: true, checked: sameDay(date, this._chosen), child: column('', number, dot),
            accessible_name: `${date.toLocaleDateString('en-GB', {day: 'numeric', month: 'long'})}${planned ? ', something is planned' : ''}`,
        });
        button.connect('clicked', () => {
            this._chosen = date;
            this._showMonth();
        });
        return button;
    }

    _showEvents() {
        this._events.destroy_all_children();
        const begin = midnight(this._chosen.getFullYear(), this._chosen.getMonth(), this._chosen.getDate()), end = new Date(begin.getTime() + DAY);
        const events = this._dates._eventSource?.getEvents(begin, end) ?? [];
        for (const event of events.slice(0, MOST.events)) {
            const whole = event.end - event.date >= DAY;
            const clock = whole ? 'All day' : GLib.DateTime.new_from_unix_local(event.date.getTime() / 1000).format('%H:%M');
            const time = words('sheen-event-time', clock);
            time.y_align = CENTER;
            this._events.add_child(row('sheen-event', time, wide(words('sheen-option-title', event.summary || 'Without a name'))));
        }
        if (events.length > MOST.events)
            this._events.add_child(words('sheen-option-note', `and ${events.length - MOST.events} more`));
        if (!events.length)
            this._events.add_child(words('sheen-option-note', 'Nothing planned.'));
    }

    _waiting() {
        return Main.messageTray.getSources().flatMap(source => source.notifications)
            .sort((a, b) => b.datetime?.to_unix() - a.datetime?.to_unix());
    }

    _showNotes() {
        if (this._over)
            return;
        const notes = this._waiting();
        this._notes.destroy_all_children();
        this._quiet.visible = !notes.length;
        this._notes.get_parent().visible = this._clear.visible = notes.length > 0;
        for (const note of notes.slice(0, MOST.notes)) {
            const picture = new St.Icon({
                style_class: 'sheen-note-icon', y_align: CENTER, gicon: note.gicon ?? note.source.icon, fallback_icon_name: 'dialog-information-symbolic',
            });
            const body = (note.body ?? '').replace(note.useBodyMarkup ? /<[^>]*>/g : /$^/, '').replace(/\s+/g, ' ').trim();
            const lines = wide(column('', words('sheen-option-title', note.title || note.source.title), ...body ? [words('sheen-option-note', body)] : []));
            const when = words('sheen-when', note.datetime ? lengthText(Date.now() - note.datetime.to_unix() * 1000) : '');
            when.y_align = CENTER;
            const line = new St.Button({
                style_class: 'sheen-note', can_focus: true, x_expand: true,
                child: row('', picture, lines, when, iconButton('window-close-symbolic', 'Dismiss', () => note.destroy(), 'sheen-mini')),
            });
            line.child.x_expand = true;
            line.connect('clicked', () => {
                this._close();
                note.activate();
            });
            this._notes.add_child(line);
        }
    }

    _showTodos() {
        if (this._over)
            return;
        const {list} = this._todos;
        this._list.destroy_all_children();
        this._list.get_parent().visible = list.length > 0;
        this._tidy.visible = list.some(({done}) => done);
        for (const {id, text, due, done} of list) {
            const box = new St.Bin({style_class: 'sheen-tick', y_align: CENTER, child: new St.Icon({icon_name: 'object-select-symbolic', opacity: done ? 255 : 0})});
            const when = words('sheen-when', due && !done ? dueText(due, Date.now()) : '');
            when.y_align = CENTER;
            if (due && !done && due < Date.now())
                when.add_style_class_name('late');
            const line = new St.Button({
                style_class: 'sheen-todo', can_focus: true, x_expand: true, checked: !!done, accessible_name: text,
                child: row('', box, wide(words('sheen-option-title', text)), when,
                    iconButton('window-close-symbolic', 'Remove', () => this._todos.remove(id), 'sheen-mini')),
            });
            line.child.x_expand = true;
            line.connect('clicked', () => this._todos.turn(id));
            this._list.add_child(line);
        }
    }
});
