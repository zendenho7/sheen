/**
 * The music panel: cover, place in the song, the player's buttons and its volume.
 *
 * It shows only the settings the player has. It asks for the position each second while it is
 * open, because players do not announce it.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {slider} from './controls.js';
import {iconButton, showCover} from './musicTile.js';
import {clockText} from './track.js';

export const MusicPanel = GObject.registerClass(
class SheenMusicPanel extends St.Widget {
    /** With `glow` it takes the colour of the cover. */
    constructor(song, glow) {
        super({layout_manager: new Clutter.BinLayout()});
        this._song = song;
        const {media} = song;
        this._glow = new St.Widget({style_class: 'sheen-glow', x_expand: true, y_expand: true, visible: glow});
        this.add_child(this._glow);
        const column = new St.BoxLayout({style_class: 'sheen-music', orientation: Clutter.Orientation.VERTICAL});
        this.add_child(column);

        this._cover = new St.Widget({style_class: 'sheen-cover'});
        this._title = new St.Label({style_class: 'sheen-title'});
        this._artist = new St.Label({style_class: 'sheen-artist'});
        this._title.clutter_text.ellipsize = this._artist.clutter_text.ellipsize = Pango.EllipsizeMode.END;

        this._place = slider('Position in song', value => media.seek(value * this._length()));
        const times = new St.BoxLayout({style_class: 'sheen-times'});
        this._past = new St.Label({x_expand: true});
        this._left = new St.Label();
        times.add_child(this._past);
        times.add_child(this._left);

        const keys = new St.BoxLayout({style_class: 'sheen-keys', x_align: Clutter.ActorAlign.CENTER});
        this._shuffle = iconButton('media-playlist-shuffle-symbolic', 'Shuffle', () => media.toggleShuffle());
        this._play = iconButton('media-playback-start-symbolic', 'Play or pause', () => media.playPause(), 'sheen-key main');
        this._repeat = iconButton('media-playlist-repeat-symbolic', 'Repeat', () => media.cycleRepeat());
        [this._shuffle,
            iconButton('media-skip-backward-symbolic', 'Previous song', () => media.previous()),
            this._play,
            iconButton('media-skip-forward-symbolic', 'Next song', () => media.next()),
            this._repeat].forEach(key => keys.add_child(key));

        this._loudness = new St.BoxLayout({style_class: 'sheen-volume'});
        this._volume = slider('Volume', value => media.setVolume(value));
        this._loudness.add_child(new St.Icon({icon_name: 'audio-volume-high-symbolic', y_align: Clutter.ActorAlign.CENTER}));
        this._loudness.add_child(this._volume);

        [this._cover, this._title, this._artist, this._place, times, keys, this._loudness]
            .forEach(part => column.add_child(part));

        song.connectObject('changed', () => this._show(), this);
        this._show();
        this._ask();
        this._tick = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._ask();
            return GLib.SOURCE_CONTINUE;
        });
        this.connect('destroy', () => {
            GLib.source_remove(this._tick);
            this._closed = true;
        });
    }

    _length() {
        return this._song.player?.track.length ?? 0;
    }

    _ask() {
        this._song.media.askPosition(seconds => {
            if (this._closed)
                return;
            const length = this._length();
            this._place.put(length ? Math.min(1, seconds / length) : 0);
            this._past.text = clockText(seconds);
            this._left.text = length ? `-${clockText(length - seconds)}` : '';
        });
    }

    _show() {
        const {player, cover} = this._song;
        this._title.text = player?.track.title || 'Nothing playing';
        this._artist.text = player?.track.artist || (player ? 'Pick a song in Spotify' : 'Open Spotify to start');
        this._play.child.icon_name = player?.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        showCover(this._cover, cover?.path);
        const [r, g, b] = cover?.colour ?? [111, 220, 200];
        this._glow.style = `background-gradient-direction: vertical; background-gradient-start: rgba(${r},${g},${b},0.42); background-gradient-end: rgba(${r},${g},${b},0.06);`;
        this._shuffle.visible = player?.shuffle !== null && !!player;
        this._repeat.visible = player?.repeat !== null && !!player;
        this._shuffle.checked = player?.shuffle === true;
        this._repeat.checked = ['Track', 'Playlist'].includes(player?.repeat);
        this._repeat.child.icon_name = player?.repeat === 'Track'
            ? 'media-playlist-repeat-song-symbolic' : 'media-playlist-repeat-symbolic';
        this._loudness.visible = typeof player?.volume === 'number';
        this._volume.put(player?.volume ?? 0);
    }
});
