/**
 * GNOME's own bar, out of the way: it takes no room from the windows, and comes when it is called.
 *
 * Its two menus, the calendar and the quick settings, open under the island while the bar is away.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** How long it stays without the pointer, in milliseconds. */
const LINGER = 500;
const MENUS = ['dateMenu', 'quickSettings'];

export class TopBar {
    /** `anchor` returns the actor that the menus open under when a key calls them. */
    constructor(anchor) {
        this._anchor = anchor;
        /** Where GNOME has each menu stand beside its button. */
        this._alignments = Object.fromEntries(MENUS.map(name => [name, Main.panel.statusArea[name].menu._arrowAlignment]));
        this._box = Main.layoutManager.panelBox;
        this._track(false);
        if (Main.layoutManager._startingUp)
            Main.layoutManager.connectObject('startup-complete', () => this._leave(true), this);
        else
            this._leave(true);
    }

    destroy() {
        Main.layoutManager.disconnectObject(this);
        this._stay();
        this._home();
        this._box.remove_all_transitions();
        this._box.set({translation_y: 0, scale_y: 1, opacity: 255});
        this._dates(255);
        this._track(true);
    }

    /** Slides it in, over the windows. It leaves by itself. */
    show() {
        this._home();
        // The island tells the time in its place.
        this._dates(0);
        this._box.set({scale_y: 1, opacity: 255});
        this._box.ease({translation_y: 0, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        this._stay();
        this._leaving = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LINGER, () => {
            const [x, y] = global.get_pointer(), {_box: box} = this;
            const on = x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height + 8;
            if (on || Main.panel.menuManager.activeMenu)
                return GLib.SOURCE_CONTINUE;
            this._leaving = 0;
            this._leave();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** To be called when `anchor` returns another actor. */
    anchorChanged() {
        if (!this._leaving)
            this._aim();
    }

    /** Opens the calendar (`dateMenu`) or the quick settings (`quickSettings`) under `actor`. */
    open(name, actor) {
        const {menu} = Main.panel.statusArea[name];
        menu.sourceActor = actor;
        menu.open();
    }

    _leave(now = false) {
        const height = this._box.height;
        this._box.ease({
            translation_y: -height, duration: now ? 0 : 180, mode: Clutter.AnimationMode.EASE_IN_CUBIC,
            // It stays mapped, or its menus could not open. Without a height nothing of it can be pressed,
            // on a screen above either.
            onComplete: () => this._box.set({scale_y: 0, opacity: 0}),
        });
        this._aim();
    }

    /** Has the menus open under the island. */
    _aim() {
        for (const name of MENUS) {
            const {menu} = Main.panel.statusArea[name];
            menu.disconnectObject(this);
            menu.sourceActor = this._anchor();
            // The quick settings belong to a corner; here they stand in the middle.
            menu._arrowAlignment = 0.5;
            menu.connectObject('open-state-changed', (_menu, open) => {
                if (!open)
                    menu.sourceActor = this._anchor();
            }, this);
        }
    }

    /** Gives the menus back to their buttons. */
    _home() {
        for (const name of MENUS) {
            const button = Main.panel.statusArea[name];
            button.menu.disconnectObject(this);
            button.menu.sourceActor = button;
            button.menu._arrowAlignment = this._alignments[name];
        }
    }

    _stay() {
        if (this._leaving)
            GLib.source_remove(this._leaving);
        this._leaving = 0;
    }

    _dates(opacity) {
        Main.panel.statusArea.dateMenu.container.opacity = opacity;
    }

    _track(room) {
        Main.layoutManager.untrackChrome(this._box);
        Main.layoutManager.trackChrome(this._box, {affectsStruts: room, trackFullscreen: true});
    }
}
