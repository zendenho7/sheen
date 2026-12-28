/**
 * The dock's music tile: cover, song, play and next. A click elsewhere on it opens the panel.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

/** A round button with a symbolic icon. */
export function iconButton(icon, name, pressed, styleClass = 'murmur-key') {
    const button = new St.Button({
        style_class: styleClass, can_focus: true, accessible_name: name, y_align: Clutter.ActorAlign.CENTER,
        child: new St.Icon({icon_name: icon}),
    });
    button.connect('clicked', pressed);
    return button;
}

/** Shows the cover at `path` in `actor`, or the empty cover. */
export function showCover(actor, path) {
    const url = path?.replace(/[\\"]/g, '\\$&');
    actor.style = url ? `background-image: url("${url}");` : null;
}

export const MusicTile = GObject.registerClass(
class MurmurMusicTile extends St.Button {
    /** `song` is the shared `Song`; `openSpotify` runs when there is nothing to play. */
    constructor(song, openSpotify) {
        super({style_class: 'murmur-tile murmur-music-tile', can_focus: true, accessible_name: 'Now playing'});
        const row = new St.BoxLayout({style_class: 'murmur-tile-row', x_expand: true});
        this.set_child(row);
        this._cover = new St.Widget({style_class: 'murmur-cover-small', y_align: Clutter.ActorAlign.CENTER});
        const words = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER,
        });
        this._title = new St.Label({style_class: 'murmur-tile-title'});
        this._artist = new St.Label({style_class: 'murmur-tile-note'});
        for (const label of [this._title, this._artist]) {
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            words.add_child(label);
        }
        this._play = iconButton('media-playback-start-symbolic', 'Play or pause',
            () => song.player ? song.media.playPause() : openSpotify(), 'murmur-mini');
        this._next = iconButton('media-skip-forward-symbolic', 'Next song', () => song.media.next(), 'murmur-mini');
        [this._cover, words, this._play, this._next].forEach(part => row.add_child(part));

        song.connectObject('changed', () => this._show(song), this);
        this._show(song);
    }

    _show({player, cover}) {
        this._title.text = player?.track.title || 'Spotify';
        this._artist.text = player?.track.artist || (player ? 'Nothing playing' : 'Not open');
        this._play.child.icon_name = player?.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._next.visible = !!player?.track.title;
        showCover(this._cover, cover?.path);
    }
});
