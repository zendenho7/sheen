/**
 * The one adapter to media players, over MPRIS on the session bus.
 *
 * Owns which player the dock follows: Spotify when it runs, else another one that has a song.
 * Everything else reads `player` and calls the commands. Emits `changed` when anything shown
 * may differ. Start at `Media`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import {nextRepeat, readTrack} from './track.js';

const PREFIX = 'org.mpris.MediaPlayer2.';
const PATH = '/org/mpris/MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';
const TIMEOUT_MS = 3000;

const isSpotify = name => name.startsWith(`${PREFIX}spotify`);

export class Media extends EventEmitter {
    constructor() {
        super();
        this._bus = Gio.DBus.session;
        this._gone = new Gio.Cancellable();
        this._proxies = new Map();
        this._watch = this._bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus',
            'NameOwnerChanged', '/org/freedesktop/DBus', null, Gio.DBusSignalFlags.NONE,
            (_bus, _sender, _path, _iface, _signal, args) => {
                const [name, before, after] = args.deepUnpack();
                if (!name.startsWith(PREFIX))
                    return;
                if (before)
                    this._remove(name);
                if (after)
                    this._add(name);
            });
        this._bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'ListNames', null, null, Gio.DBusCallFlags.NONE, TIMEOUT_MS, this._gone, (bus, result) => {
                const names = this._finish(() => bus.call_finish(result));
                names?.deepUnpack()[0].filter(n => n.startsWith(PREFIX)).forEach(n => this._add(n));
            });
    }

    /** Stops listening. Nothing is emitted afterwards. */
    destroy() {
        this._gone.cancel();
        this._bus.signal_unsubscribe(this._watch);
        [...this._proxies.keys()].forEach(name => this._forget(name));
        this.disconnectAll();
    }

    /**
     * The followed player, or null: {spotify, playing, track, volume, shuffle, repeat}. Volume is
     * 0 to 1. Volume, shuffle and repeat are null when the player has no such setting.
     */
    get player() {
        const proxy = this._followed();
        if (!proxy)
            return null;
        const metadata = this._read(proxy, 'Metadata') ?? {};
        return {
            spotify: isSpotify(proxy.g_name),
            playing: this._read(proxy, 'PlaybackStatus') === 'Playing',
            track: readTrack(metadata),
            volume: this._read(proxy, 'Volume'),
            shuffle: this._read(proxy, 'Shuffle'),
            repeat: this._read(proxy, 'LoopStatus'),
        };
    }

    playPause() {
        this._call('PlayPause');
    }

    next() {
        this._call('Next');
    }

    previous() {
        this._call('Previous');
    }

    /** Goes to `seconds` in the song that plays now. */
    seek(seconds) {
        const id = this.player?.track.id;
        if (id && GLib.Variant.is_object_path(id))
            this._call('SetPosition', new GLib.Variant('(ox)', [id, Math.round(seconds * 1e6)]));
    }

    setVolume(level) {
        this._set('Volume', new GLib.Variant('d', Math.min(1, Math.max(0, level))));
    }

    toggleShuffle() {
        this._set('Shuffle', new GLib.Variant('b', !this.player?.shuffle));
    }

    cycleRepeat() {
        this._set('LoopStatus', new GLib.Variant('s', nextRepeat(this.player?.repeat)));
    }

    /** Asks where the song is and calls `told` with seconds. Players do not announce this themselves. */
    askPosition(told) {
        const proxy = this._followed();
        if (!proxy)
            return;
        this._bus.call(proxy.g_name, PATH, 'org.freedesktop.DBus.Properties', 'Get',
            new GLib.Variant('(ss)', [PLAYER, 'Position']), null, Gio.DBusCallFlags.NONE,
            TIMEOUT_MS, this._gone, (bus, result) => {
                const answer = this._finish(() => bus.call_finish(result));
                if (answer)
                    told(Number(answer.recursiveUnpack()[0]) / 1e6);
            });
    }

    _followed() {
        const all = [...this._proxies.values()].filter(Boolean);
        const songs = all.filter(p => readTrack(this._read(p, 'Metadata') ?? {}).title);
        return all.find(p => isSpotify(p.g_name)) ??
            songs.find(p => this._read(p, 'PlaybackStatus') === 'Playing') ?? songs[0] ?? null;
    }

    _read(proxy, name) {
        return proxy.get_cached_property(name)?.recursiveUnpack() ?? null;
    }

    _add(name) {
        if (this._proxies.has(name))
            return;
        this._proxies.set(name, null);
        Gio.DBusProxy.new(this._bus, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null, name, PATH, PLAYER,
            this._gone, (_source, result) => {
                const proxy = this._finish(() => Gio.DBusProxy.new_finish(result));
                if (!proxy || !this._proxies.has(name))
                    return;
                proxy.murmurChanged = proxy.connect('g-properties-changed', () => this.emit('changed'));
                this._proxies.set(name, proxy);
                this.emit('changed');
            });
    }

    _forget(name) {
        const proxy = this._proxies.get(name);
        proxy?.disconnect(proxy.murmurChanged);
        this._proxies.delete(name);
    }

    _remove(name) {
        this._forget(name);
        this.emit('changed');
    }

    _call(method, args = null) {
        this._followed()?.call(method, args, Gio.DBusCallFlags.NONE, TIMEOUT_MS, this._gone,
            (proxy, result) => this._finish(() => proxy.call_finish(result)));
    }

    _set(name, value) {
        const proxy = this._followed();
        if (!proxy)
            return;
        this._bus.call(proxy.g_name, PATH, 'org.freedesktop.DBus.Properties', 'Set',
            new GLib.Variant('(ssv)', [PLAYER, name, value]), null, Gio.DBusCallFlags.NONE,
            TIMEOUT_MS, this._gone, (bus, result) => this._finish(() => bus.call_finish(result)));
    }

    /** The result of `finish`, or null when the player failed or left, which is normal for players. */
    _finish(finish) {
        try {
            return finish();
        } catch (error) {
            if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.warn(`Murmur: a media player did not answer: ${error.message}`);
            return null;
        }
    }
}
