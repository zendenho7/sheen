/**
 * The song everything shows: the followed player, together with its cover once that is here.
 *
 * One `Song` is shared by the tile and the panel, so a cover is fetched once. Emits `changed`.
 */
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import {Covers} from './cover.js';
import {Media} from './media.js';

export class Song extends EventEmitter {
    constructor() {
        super();
        this.media = new Media();
        this.player = null;
        /** {path, colour} or null. */
        this.cover = null;
        this._covers = new Covers();
        this._url = '';
        this.media.connect('changed', () => this._update());
    }

    destroy() {
        this.media.destroy();
        this._covers.destroy();
        this._url = null;
        this.disconnectAll();
    }

    _update() {
        this.player = this.media.player;
        const url = this.player?.track.cover ?? '';
        if (url !== this._url) {
            this._url = url;
            this.cover = null;
            if (url)
                this._load(url);
        }
        this.emit('changed');
    }

    async _load(url) {
        const cover = await this._covers.load(url);
        if (url !== this._url)
            return;
        this.cover = cover;
        this.emit('changed');
    }
}
