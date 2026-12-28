/**
 * All that the islands tell: what just happened, what waits for the person, and what goes on.
 *
 * One `Now` is shared by the islands of all screens. Emits `changed` when anything may differ, and `tick` each
 * second while a timer runs. What comes first is decided in `moments.js`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import {NotificationDestroyedReason, Urgency} from 'resource:///org/gnome/shell/ui/messageTray.js';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import {Banners} from './banners.js';
import {NEARLY, tightest} from './figures.js';
import {Using} from './using.js';

/** How long each stays, in milliseconds. */
const MESSAGE = 6000;
const LEVEL = 1500;
const LIMIT = 8000;
/** How long paused music stays, so that it can be played on. */
const PAUSED = 60000;
/** How long a question is fresh. */
export const FRESH = 8000;
const MINUTE = 60000;

/** GNOME switches extensions off while the screen is locked. A timer goes on. */
let keptTimer = null;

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
    /** `seen` says whether the island on a screen, given by index, can be seen. */
    constructor(song, feed, seen) {
        super();
        this.song = song;
        this.feed = feed;
        this._holders = new Set();
        const changed = () => this.emit('changed');
        const held = () => this._holders.size > 0;
        const away = () => global.backend.get_core_idle_monitor().get_idletime() > MESSAGE;
        this._level = new Passing(changed, LEVEL, () => false);
        this._message = new Passing(changed, MESSAGE, () => held() || away());
        this._limit = new Passing(changed, LIMIT, () => held() || away());
        this._using = new Using(changed);
        this._banners = new Banners({show: message => this._tell(message), level: value => this._level.put(value), seen});
        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._clock = new GnomeDesktop.WallClock();
        this._clock.connectObject('notify::clock', changed, this);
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
        this.timer = keptTimer;
        this._count();
    }

    destroy() {
        this._gone = true;
        this.disconnectAll();
        [this._clock, this.song, this.feed].forEach(source => source.disconnectObject(this));
        this._banners.destroy();
        this._using.destroy();
        [this._level, this._message, this._limit].forEach(passing => passing.clear());
        this._stopCount();
        this._forgetPause();
    }

    /** What there is, by the names `moments.js` knows. */
    get there() {
        return {
            level: this._level.value, message: this._message.value, limit: this._limit.value,
            over: this.timer?.done, ask: this.asking.length, use: this.using.length, timer: this.timer && !this.timer.done,
            music: this.song.player?.playing || this.song.player && this._pause, working: this.working.length,
        };
    }

    get level() {
        return this._level.value;
    }

    /** The notification that is shown. */
    get message() {
        return this._message.value;
    }

    /** {account, window} of the limit that is nearly used up. */
    get limit() {
        return this._limit.value;
    }

    get using() {
        return this._using.list;
    }

    /** The time as GNOME is set to tell it. */
    get time() {
        const twelve = this._settings.get_string('clock-format') === '12h';
        return GLib.DateTime.new_now_local().format(twelve ? '%-l:%M %p' : '%H:%M').trim();
    }

    /** Whether a question came less than `FRESH` ago. */
    get fresh() {
        return GLib.get_monotonic_time() - this._asked < FRESH * 1000;
    }

    /** `who` is being looked at closely, or no longer: what passes waits. */
    hold(who, on) {
        this._holders[on ? 'add' : 'delete'](who);
    }

    /** Sends the message away. */
    dismiss() {
        this._message.clear();
        this._after();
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
        this.timer = keptTimer = timer;
        this._count();
        this.emit('changed');
    }

    _count() {
        this._stopCount();
        if (!this.timer || this.timer.done)
            return;
        this._ticks = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (Date.now() < this.timer.ends) {
                this.emit('tick');
                return GLib.SOURCE_CONTINUE;
            }
            this._ticks = 0;
            this.timer.done = true;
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

    _after() {
        if (!this._gone)
            this._banners.next();
    }

    _agents() {
        const starling = this.feed.starling;
        const agents = starling?.agents ?? [];
        /** Agents with a question, and agents that work. */
        this.asking = agents.filter(agent => agent.question);
        this.working = agents.filter(agent => agent.doing === 'working');
        const questions = this.asking.map(agent => agent.id + agent.question.request);
        if (questions.some(question => !this._questions?.includes(question)))
            this._asked = GLib.get_monotonic_time();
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
