/**
 * GNOME's own bar, out of the way: it takes no room from the windows, and comes when it is called.
 *
 * What it shows of other programs is reached there. Its calendar and quick settings are panels of the island.
 */
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Linger} from './linger.js';

/** How long it stays without the pointer, in milliseconds. */
const LINGER = 900;

export class TopBar {
    constructor() {
        this._box = Main.layoutManager.panelBox;
        this._leaving = new Linger(LINGER, () => {
            const [x, y] = global.get_pointer(), {_box: box} = this;
            return Main.panel.menuManager.activeMenu ||
                x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height + 8;
        }, () => this._leave());
        this._track(false);
        if (Main.layoutManager._startingUp)
            Main.layoutManager.connectObject('startup-complete', () => this._leave(true), this);
        else
            this._leave(true);
    }

    destroy() {
        Main.layoutManager.disconnectObject(this);
        this._leaving.stop();
        this._box.remove_all_transitions();
        this._box.set({translation_y: 0, scale_y: 1, opacity: 255});
        this._dates(255);
        this._track(true);
    }

    /** Slides it in, over the windows. It leaves by itself. */
    show() {
        // The island tells the time in its place.
        this._dates(0);
        this._box.set({scale_y: 1, opacity: 255});
        this._box.ease({translation_y: 0, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        this._leaving.start();
    }

    _leave(now = false) {
        const height = this._box.height;
        this._box.ease({
            translation_y: -height, duration: now ? 0 : 180, mode: Clutter.AnimationMode.EASE_IN_CUBIC,
            // Without a height nothing of it can be pressed, on a screen above either.
            onComplete: () => this._box.set({scale_y: 0, opacity: 0}),
        });
    }

    _dates(opacity) {
        Main.panel.statusArea.dateMenu.container.opacity = opacity;
    }

    _track(room) {
        Main.layoutManager.untrackChrome(this._box);
        Main.layoutManager.trackChrome(this._box, {affectsStruts: room, trackFullscreen: true});
    }
}
