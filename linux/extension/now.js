/**
 * All that the islands tell: what just happened, what waits for the person, and what goes on.
 *
 * One `Now` is shared by the islands of all screens. Emits `changed` when anything may differ, and `tick` each
 * second while a timer runs. What comes first is decided in `moments.js`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import St from 'gi://St';
import {NotificationDestroyedReason, Urgency} from 'resource:///org/gnome/shell/ui/messageTray.js';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Banners} from './banners.js';
import {Downloads} from './downloads.js';
import {NEARLY, tightest} from './figures.js';
import {Headphones} from './headphones.js';
import {Meetings} from './meetings.js';
import {Runs} from './runs.js';
import {Updates} from './updates.js';
import {Using} from './using.js';

/** How long each stays, in milliseconds. */
const MESSAGE = 6000;
const LEVEL = 1500;
const NEWS = 8000;
const SENT = 1800;
/** How long paused music stays, so that it can be played on. */
const PAUSED = 60000;
/** How long what waits for the person is new. */
const FRESH = 8000;
const MINUTE = 60000;
/** Where Sheen is to be had. */
const GET = 'https://github.com/zendenho7/sheen/releases/latest';
/** What is told only while its setting is on. */
const SWITCHES = {
    ask: 'isleAsk', meet: 'isleMeet', use: 'isleUse', run: 'isleRun', ran: 'isleRun', music: 'isleMusic', working: 'isleWork',
    shot: 'isleShot', load: 'isleLoad', here: 'isleLoad', buds: 'isleBuds', limit: 'warn',
};
/** The icon GNOME gives its own message about a screenshot. */
const SCREENSHOTS = 'screenshooter-symbolic';

/** Something that is told for a while: longer while the pointer is on it, or while nobody is there to read it. */
class Passing {
    constructor(changed, stays, held) {
        Object.assign(this, {value: null, _changed: changed, _stays: stays, _held: held, _timer: 0});
    }

    /** With `always` it stays until `clear`. `ended` is called when it goes by itself. */
    put(value, {always = false, ended = null} = {}) {
        this._stop();
        this.value = value;
        if (!always)
            this._wait(this._stays, ended);
        this._changed();
    }

    clear() {
        this._stop();
        if (!this.value)
            return;
        this.value = null;
        this._changed();
    }

    _wait(ms, ended) {
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            if (this._held()) {
                this._wait(1000, ended);
                return GLib.SOURCE_REMOVE;
            }
            this.clear();
            ended?.();
            return GLib.SOURCE_REMOVE;
        });
    }

    _stop() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }
}

export class Now extends EventEmitter {
    /**
     * `seen` says whether the island on a screen, given by index, can be seen. `folder` is where this version lies. What
     * has to go on while the screen is locked, and into a newer version, lives in `kept`: the timer, and what was sent away.
     */
    constructor({song, feed, seen, folder, kept, settings, todos, shelf}) {
        super();
        this.settings = settings;
        /** Where this version lies. */
        this.folder = folder;
        this._todos = todos;
        this._kept = kept;
        this.song = song;
        this.feed = feed;
        this._holders = new Set();
        this.timer = kept.timer ?? null;
        this.fresh = false;
        const changed = () => this.emit('changed');
        const held = () => [...this._holders].some(island => island.pointed());
        const away = () => global.backend.get_core_idle_monitor().get_idletime() > MESSAGE;
        this._level = new Passing(changed, LEVEL, () => false);
        this._message = new Passing(changed, MESSAGE, () => held() || away());
        const news = () => new Passing(changed, NEWS, () => held() || away());
        [this._limit, this._ran, this._buds, this._update, this._shot, this._due, this._arrived] = [...Array(7)].map(news);
        this._sent = new Passing(changed, SENT, () => false);
        this._using = new Using(changed);
        this._downloads = new Downloads(feed, changed, file => {
            if (!settings.get('isleLoad'))
                return;
            if (file.uri)
                shelf.keep(file.uri);
            this._arrived.put(file);
        });
        this._banners = new Banners({
            show: message => this._tell(message), level: value => this._level.put(value), seen,
            may: kind => settings.get(kind === 'level' ? 'isleLevel' : 'isleMessage'),
        });
        settings.connectObject('changed', changed, this);
        Main.screenshotUI.connectObject('screenshot-taken', (_ui, file) => {
            if (file && settings.get('isleShot'))
                this._shot.put({file});
        }, this);
        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._clock = new GnomeDesktop.WallClock();
        this._clock.connectObject('notify::clock', () => {
            this._meetings.look();
            this._runs.look();
            this._remind();
            changed();
        }, this);
        feed.connectObject('failed', (_feed, ask, why) => ask === 'begin' && this.say('No agent was started', why), this);
        this._runs = new Runs(() => {
            this._count();
            changed();
        }, run => this._ran.put(run));
        this._meetings = new Meetings(kept.meetings ??= new Set(), () => {
            this._announce(`meeting ${this.meeting?.id}`, !!this.meeting);
            changed();
        });
        this._headphones = new Headphones(device => this._buds.put(device));
        this._heard();
        song.connectObject('changed', () => {
            this._heard();
            changed();
        }, this);
        this._agents();
        feed.connectObject('changed', (_feed, name) => {
            if (name !== 'starling')
                return;
            this._agents();
            changed();
        }, this);
        this._runs.look();
        this._meetings.look();
        this.updates = new Updates(folder, kept, {
            found: () => this._update.put({title: 'There is a newer Sheen', note: this.updates.news.at(0), fresh: true}),
            ended: note => this._update.put({title: 'Sheen', note}), may: () => settings.get('updates'),
        });
        if (this.updates.fresh)
            this._update.put({title: 'Sheen is up to date', note: 'This is the new version'});
        this._count();
    }

    destroy() {
        this._gone = true;
        this.disconnectAll();
        [this._clock, this.song, this.feed, this.settings, Main.screenshotUI].forEach(source => source.disconnectObject(this));
        this._banners.destroy();
        [this._using, this._runs, this._meetings, this._headphones, this.updates, this._downloads].forEach(source => source.destroy());
        this.hush();
        if (this._stale)
            GLib.source_remove(this._stale);
        this._stopCount();
        this._forgetPause();
    }

    /** What there is, by the names `moments.js` knows. */
    get there() {
        const there = {
            level: this._level.value, message: this._message.value, limit: this._limit.value,
            ran: this._ran.value, buds: this._buds.value, update: this._update.value, over: this.timer?.done,
            shot: this._shot.value, here: this._arrived.value, load: this.downloads.length, due: this._due.value, sent: this._sent.value,
            ask: this.asking.length, meet: this.meeting, use: this.using.length, run: this.runs.length, timer: this.timer && !this.timer.done,
            music: this.song.player?.playing || this.song.player && this._pause, working: this.working.length,
        };
        Object.entries(SWITCHES).filter(([, name]) => !this.settings.get(name)).forEach(([kind]) => delete there[kind]);
        return there;
    }

    get level() {
        return this._level.value;
    }

    /** The notification that is shown. */
    get message() {
        return this._message.value;
    }

    /** {title, note} of what was just answered to an agent. */
    get reply() {
        return this._sent.value;
    }

    /** {account, window} of the limit that is nearly used up. */
    get limit() {
        return this._limit.value;
    }

    get using() {
        return this._using.list;
    }

    /** The command that has just ended, as `runs.js` has it, with `ended` and its exit `code`. */
    get ran() {
        return this._ran.value;
    }

    /** The commands that go on. */
    get runs() {
        return this._runs.list;
    }

    /** {id, name, begin, link} of the meeting that begins, or null. */
    get meeting() {
        return this._meetings.next;
    }

    /** {name, battery, low} of the headphones that connected, or that need to be charged. */
    get buds() {
        return this._buds.value;
    }

    /** {title, note, fresh} about Sheen itself. `fresh` is true when there is something to install. */
    get update() {
        return this._update.value;
    }

    /** {file} of the screenshot that was just taken. */
    get shot() {
        return this._shot.value;
    }

    /** What is on its way here, as `downloads.js` has it. */
    get downloads() {
        return this._downloads.list;
    }

    /** {name, size, uri} of the download that is here now. */
    get arrived() {
        return this._arrived.value;
    }

    /** The to-do that has just become due, as `todos.js` has it. */
    get due() {
        return this._due.value;
    }

    /** Marks the to-do that is due as done. */
    finish() {
        this._todos.turn(this.due.id);
        this._due.clear();
    }

    /** The time as GNOME is set to tell it. */
    get time() {
        return this.timeAt(Date.now());
    }

    /** The same for another moment, in milliseconds. */
    timeAt(ms) {
        const twelve = this._settings.get_string('clock-format') === '12h';
        return GLib.DateTime.new_from_unix_local(Math.floor(ms / 1000)).format(twelve ? '%-l:%M %p' : '%H:%M').trim();
    }

    /** The pointer came to an island, or left it. While it is there, what passes waits. */
    hold(island, on) {
        this._holders[on ? 'add' : 'delete'](island);
    }

    /** Sends the message away. */
    dismiss() {
        const {message} = this;
        this._message.clear();
        // Meant for a moment only, which is over now.
        if (message?.isTransient)
            message.destroy(NotificationDestroyedReason.DISMISSED);
        this._after();
    }

    /** Sends away what is told by `kind`, one of the names in `there`. */
    away(kind) {
        if (kind === 'meet')
            this._meetings.dismiss();
        else
            this[`_${kind}`].clear();
    }

    /** Sends away all that is only told for a moment, for what the person asks to see. */
    hush() {
        [this._level, this._sent, this._message, this._arrived, this._limit, this._ran, this._buds, this._update, this._shot, this._due].forEach(passing => passing.clear());
    }

    /** The island was opened: a newer version that is out by now shows its button there. */
    glance() {
        this.updates.glance(() => this.emit('changed'));
    }

    /** Tells what was answered to the agent called `title`. */
    sent(title, note) {
        this._sent.put({title, note: note.replace(/\s+/g, ' ')});
    }

    /** Tells something in two short lines, for a moment, with the picture `icon` in the colour of what is on. */
    say(title, note, icon = 'emblem-ok-symbolic') {
        this._update.put({title, note, icon});
    }

    /** Puts the address where Sheen is to be had into the clipboard, for another computer. */
    share() {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, GET);
        this.say('Link copied', 'Open it on the other computer');
    }

    /** Gets the newer version. */
    install() {
        this.updates.install();
        this._update.put({title: 'Updating Sheen', note: 'You can go on working'}, {always: true});
    }

    startTimer(minutes, name) {
        const all = minutes * MINUTE;
        this._setTimer({name, all, ends: Date.now() + all, done: false});
    }

    moreTimer(minutes) {
        const {timer} = this, more = minutes * MINUTE;
        const left = Math.max(0, timer.ends - Date.now()) + more;
        this._setTimer({...timer, all: Math.max(timer.all, left), ends: Date.now() + left, done: false});
    }

    stopTimer() {
        this._setTimer(null);
    }

    _setTimer(timer) {
        this.timer = this._kept.timer = timer;
        this._count();
        this.emit('changed');
    }

    _count() {
        this._stopCount();
        const counts = () => this.timer && !this.timer.done;
        if (!counts() && !this.runs.length)
            return;
        this._ticks = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (!counts() || Date.now() < this.timer.ends) {
                this.emit('tick');
                return GLib.SOURCE_CONTINUE;
            }
            this._ticks = 0;
            this.timer.done = true;
            this._count();
            global.display.get_sound_player().play_from_theme('complete', this.timer.name, null);
            this.emit('changed');
            return GLib.SOURCE_REMOVE;
        });
    }

    _stopCount() {
        if (this._ticks)
            GLib.source_remove(this._ticks);
        this._ticks = 0;
    }

    /** Notices when the music is paused, and forgets it after a while. */
    _heard() {
        const playing = !!this.song.player?.playing;
        if (playing || !this._playing) {
            this._playing = playing;
            if (playing)
                this._forgetPause();
            return;
        }
        this._playing = false;
        this._pause = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PAUSED, () => {
            this._pause = 0;
            this.emit('changed');
            return GLib.SOURCE_REMOVE;
        });
    }

    _forgetPause() {
        if (this._pause)
            GLib.source_remove(this._pause);
        this._pause = 0;
    }

    _tell(message) {
        // The screenshot itself is told already, with more that can be done with it.
        if (this._shot.value && message.source?.iconName === SCREENSHOTS)
            return true;
        if (this._message.value)
            return false;
        message.connect('destroy', () => {
            if (this._message.value === message)
                this.dismiss();
        });
        this._message.put(message, {
            always: message.urgency === Urgency.CRITICAL,
            ended: () => {
                if (message.isTransient)
                    message.destroy(NotificationDestroyedReason.EXPIRED);
                this._after();
            },
        });
        return true;
    }

    _remind() {
        const due = !this._due.value && this._todos.next();
        if (due)
            this._due.put(due);
    }

    _after() {
        if (!this._gone)
            this._banners.next();
    }

    /** Something new waits for the person: it is `fresh` for a while. `what` names it, so the same is not new twice. */
    _announce(what, yes) {
        if (!yes || what === this.newest)
            return;
        /** Names what came last. */
        this.newest = what;
        this.fresh = true;
        if (this._stale)
            GLib.source_remove(this._stale);
        this._stale = GLib.timeout_add(GLib.PRIORITY_DEFAULT, FRESH, () => {
            this._stale = 0;
            this.fresh = false;
            this.emit('changed');
            return GLib.SOURCE_REMOVE;
        });
    }

    _agents() {
        const starling = this.feed.starling;
        const agents = starling?.agents ?? [];
        /** Agents with a question, and agents that work. */
        this.asking = agents.filter(agent => agent.question);
        this.working = agents.filter(agent => agent.doing === 'working');
        const questions = this.asking.map(agent => agent.id + agent.question.request);
        this._announce(questions.join(), questions.some(question => !this._questions?.includes(question)));
        this._questions = questions;

        const most = tightest(starling?.limits ?? []);
        const nearly = most?.window.used >= NEARLY ? `${most.account.name} ${most.window.name} ${most.window.resets}` : '';
        // What is known at the start is no news.
        if (nearly && this._nearly !== undefined && nearly !== this._nearly)
            this._limit.put(most);
        if (starling?.link === 'up')
            this._nearly = nearly;
    }
}
