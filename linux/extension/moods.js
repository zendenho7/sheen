/**
 * Moods: one choice sets the look, Roost's mode and the windows.
 *
 * Roost owns the mode; it may also change by itself, at a time of day or in Roost, and then the look follows but no
 * window moves. A mood keeps how the person left it. What the desktop looked like before the first mood becomes
 * Everyday's look. Rules are in `moodList.js`, windows in `places.js`. Emits `changed`. Start at `Moods.choose`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import Shell from 'gi://Shell';
import {FIRST, iconOf, lookOf, moodsOf, soundPlaces, windowsText} from './moodList.js';
import {Places} from './places.js';

/** How long after the last change the windows are written down, in seconds. At logout they close one by one. */
const RESTS = 20;
/** What makes the wallpaper: one picture for a light and one for a dark desktop, and how it fills the screen. */
const GROUND = ['picture-uri', 'picture-uri-dark', 'picture-options'];

export class Moods extends EventEmitter {
    /** `kept` outlives this version and the lock screen. `say` tells something on the island. */
    constructor({feed, settings, folder, kept, say}) {
        super();
        Object.assign(this, {_feed: feed, _settings: settings, _folder: folder, _kept: kept, _say: say});
        this._path = `${GLib.get_user_state_dir()}/sheen/moods.json`;
        this._ground = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._face = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        let said = null;
        try {
            said = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(this._path)[1]));
        } catch {
            // Nothing was kept yet.
        }
        const {chosen = null, looks = {}, windows = {}, last = null} = said ?? {};
        this._state = {chosen, looks, windows, last};
        // What was there at the last logout, for as long as this session lasts.
        kept.before ??= {at: last?.at ?? 0, places: soundPlaces(last?.places)};
        this._places = new Places();
        const moved = () => this._moved();
        global.window_manager.connectObject('map', moved, 'destroy', moved, 'minimize', moved, 'unminimize', moved, 'size-changed', moved, this);
        global.display.connectObject('grab-op-end', moved, this);
        feed.connectObject('changed', (_feed, name) => name === 'roost' && this._follow(), 'failed', (_feed, ask, why) => {
            if (ask !== 'mode')
                return;
            this._asked = null;
            say('Roost did not switch', why);
        }, this);
    }

    destroy() {
        this.disconnectAll();
        this._feed.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        global.display.disconnectObject(this);
        this._places.destroy();
        if (this._rests)
            GLib.source_remove(this._rests);
    }

    get all() {
        return moodsOf(this._modes);
    }

    /** The name of the one that is on. */
    get now() {
        return this._asked ?? this._modes?.find(({on}) => on)?.name ?? this._state.chosen ?? FIRST;
    }

    /** {picture: an address, dark} of a mood, for a small picture of it. */
    look(name) {
        const look = name === this.now ? this._lookNow() : lookOf(name, this._state.looks) ?? this._lookNow();
        const uri = look.picture ? this._ours(look.picture) : look.own['picture-options'] === 'none' ? '' : look.own[GROUND[look.dark ? 1 : 0]];
        return {uri, dark: look.dark, accent: look.accent};
    }

    windows(name) {
        return soundPlaces(this._state.windows[name]);
    }

    /** {at, places} of the last session, or null when it was brought back or had none. */
    get before() {
        return this._kept.before.places.length ? this._kept.before : null;
    }

    /** Takes the mood with this name, or the one at this place. */
    choose(which) {
        const mood = this.all.find(({name}, i) => name === which || i === which);
        if (!mood)
            return;
        const {name} = mood, windows = this.windows(name);
        this._leave();
        this._state.chosen = name;
        if (this._modes) {
            this._asked = name;
            this._feed.ask({ask: 'mode', name});
        }
        this._wear(name);
        if (windows.length)
            this._places.bring(windows);
        this._save();
        this._say(name, this._appsOf(windows) || mood.note, iconOf(name));
        this.emit('changed');
    }

    /** Keeps the windows as they are now for the mood that is on. */
    keep() {
        const places = this._places.now(), name = this.now;
        this._state.windows[name] = places;
        this._save();
        if (places.length)
            this._say(`${name} keeps ${places.length === 1 ? 'this window' : 'these windows'}`, this._appsOf(places));
        else
            this._say(`${name} leaves your windows alone`, 'No window was open');
        this.emit('changed');
    }

    bringBack() {
        const {before} = this;
        if (!before)
            return;
        this._kept.before = {at: 0, places: []};
        this._places.bring(before.places);
        this._say('Your windows are back', windowsText(before.places.length));
        this.emit('changed');
    }

    get _modes() {
        const {roost} = this._feed;
        return roost?.link === 'up' && roost.modes.length ? roost.modes : null;
    }

    /** Roost's mode has changed, by us or without us. */
    _follow() {
        const on = this._modes?.find(mode => mode.on)?.name;
        if (on && on === this._asked) {
            this._asked = null;
            // Roost has put back what the mode before had changed, the dark theme among it.
            this._wear(on);
        } else if (on && !this._asked && this._state.chosen && on !== this._state.chosen) {
            this._leave();
            this._state.chosen = on;
            this._wear(on);
            this._save();
        }
        this.emit('changed');
    }

    /** Remembers how the mood that ends looks now. */
    _leave() {
        this._state.looks[this._state.chosen ?? FIRST] = this._lookNow();
    }

    _lookNow() {
        const own = Object.fromEntries(GROUND.map(key => [key, this._ground.get_string(key)]));
        const [, picture = ''] = own[GROUND[this._dark ? 1 : 0]].match(/\/sheen\/looks\/(\w+)\.jpg$/) ?? [];
        return {picture, own: picture ? null : own, dark: this._dark, accent: this._settings.get('accent')};
    }

    get _dark() {
        return this._face.get_string('color-scheme') === 'prefer-dark';
    }

    _wear(name) {
        const look = lookOf(name, this._state.looks);
        if (!look || !this._settings.get('moodLook'))
            return;
        const uri = look.picture && this._put(look.picture);
        const ground = uri ? {'picture-uri': uri, 'picture-uri-dark': uri, 'picture-options': 'zoom'} : look.own;
        const same = look.dark === this._dark && GROUND.every(key => this._ground.get_string(key) === ground[key]);
        this._settings.set('accent', look.accent);
        if (same)
            return;
        Main.layoutManager.screenTransition.run();
        GROUND.forEach(key => this._ground.set_string(key, ground[key]));
        if (look.dark !== this._dark)
            this._face.set_string('color-scheme', look.dark ? 'prefer-dark' : 'default');
    }

    _ours(picture) {
        return Gio.File.new_for_path(`${this._folder}/looks/${picture}.jpg`).get_uri();
    }

    /** Copies one of Sheen's pictures to where it stays when this version goes, and returns its address. */
    _put(picture) {
        const to = Gio.File.new_for_path(`${GLib.get_user_data_dir()}/sheen/looks/${picture}.jpg`);
        if (!to.query_exists(null)) {
            GLib.mkdir_with_parents(to.get_parent().get_path(), 0o755);
            Gio.File.new_for_uri(this._ours(picture)).copy(to, Gio.FileCopyFlags.NONE, null, null);
        }
        return to.get_uri();
    }

    _appsOf(places) {
        const system = Shell.AppSystem.get_default();
        return [...new Set(places.map(({app}) => system.lookup_app(app)?.get_name()).filter(Boolean))].join(', ');
    }

    /** Writes the windows down once they rest. None at all is no arrangement: that is the end of a session. */
    _moved() {
        if (this._rests)
            GLib.source_remove(this._rests);
        this._rests = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, RESTS, () => {
            this._rests = 0;
            const places = this._places.now();
            if (places.length) {
                this._state.last = {at: Date.now(), places};
                this._save();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _save() {
        try {
            GLib.mkdir_with_parents(GLib.path_get_dirname(this._path), 0o700);
            Gio.File.new_for_path(this._path).replace_contents(JSON.stringify(this._state), null, false, Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            console.warn(`Sheen: the moods could not be kept: ${error.message}`);
        }
    }
}
