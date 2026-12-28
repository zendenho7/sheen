/**
 * Where the windows are, and bringing them back there: open ones are moved, missing ones opened, and those that don't
 * belong go out of sight. No window is ever closed. Start at `Places`.
 */
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {pair, placeOn} from './moodList.js';

/** How long a program may take to show its window, in milliseconds. */
const COMES = 30000;

/** The windows of the person with what is kept of each, the lowest first. */
function windowsNow() {
    const tracker = Shell.WindowTracker.get_default(), {monitors} = Main.layoutManager;
    const all = global.get_window_actors().map(actor => actor.meta_window)
        .filter(window => window && window.get_window_type() === Meta.WindowType.NORMAL && !window.skip_taskbar);
    return global.display.sort_windows_by_stacking(all).map(window => {
        const app = tracker.get_window_app(window)?.get_id(), monitor = monitors[window.get_monitor()], frame = window.get_frame_rect();
        if (!monitor || !app?.endsWith('.desktop'))
            return null;
        return {
            window, hidden: window.minimized, app, screen: monitor.index, space: window.get_workspace()?.index() ?? 0,
            x: (frame.x - monitor.x) / monitor.width, y: (frame.y - monitor.y) / monitor.height,
            width: frame.width / monitor.width, height: frame.height / monitor.height, full: window.is_maximized(),
        };
    }).filter(Boolean);
}

export class Places {
    constructor() {
        this._coming = [];
        global.window_manager.connectObject('map', (_manager, actor) => this._came(actor.meta_window), this);
    }

    destroy() {
        global.window_manager.disconnectObject(this);
        this._giveUp();
    }

    /** What can be seen now, to be written down. */
    now() {
        return windowsNow().filter(({hidden}) => !hidden).map(({window: _window, hidden: _hidden, ...place}) => place);
    }

    /** Puts the windows into `places`. */
    bring(places) {
        this._giveUp();
        const {moves, missing, others} = pair(places, windowsNow());
        const spaces = new Set(places.map(({space}) => space));
        others.filter(({hidden, space}) => !hidden && spaces.has(space)).forEach(({window}) => window.minimize());
        moves.forEach(([place, {window}]) => this._put(window, place));
        this._coming = missing;
        [...new Set(missing.map(({app}) => app))].forEach(app => this._open(app));
        if (missing.length) {
            this._late = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COMES, () => {
                this._late = 0;
                this._coming = [];
                return GLib.SOURCE_REMOVE;
            });
        }
        const top = moves.at(-1)?.[1].window;
        if (top && !missing.length)
            top.activate(global.get_current_time());
    }

    _giveUp() {
        this._coming = [];
        if (this._late)
            GLib.source_remove(this._late);
        this._late = 0;
    }

    /** Opens one more window of a program. */
    _open(id) {
        const app = Shell.AppSystem.get_default().lookup_app(id);
        if (!app) {
            this._coming = this._coming.filter(place => place.app !== id);
            return;
        }
        if (app.get_n_windows() && app.can_open_new_window())
            app.open_new_window(-1);
        else
            app.activate();
    }

    _came(window) {
        if (!this._coming.length || window?.get_window_type() !== Meta.WindowType.NORMAL)
            return;
        const app = Shell.WindowTracker.get_default().get_window_app(window)?.get_id();
        const place = this._coming.find(each => each.app === app);
        if (!place)
            return;
        this._coming = this._coming.filter(each => each !== place);
        // While it is being shown it takes no other size.
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            if (window.get_compositor_private())
                this._put(window, place);
            return GLib.SOURCE_REMOVE;
        });
        if (this._coming.some(each => each.app === app))
            this._open(app);
    }

    _put(window, place) {
        const {monitors, primaryIndex} = Main.layoutManager, monitor = monitors[place.screen] ?? monitors[primaryIndex];
        if (window.minimized)
            window.unminimize();
        if (!window.is_on_all_workspaces())
            window.change_workspace_by_index(Math.min(place.space, global.workspace_manager.n_workspaces - 1), false);
        if (window.is_maximized() && !place.full)
            window.unmaximize();
        const {x, y, width, height} = placeOn(monitor, place);
        if (place.full) {
            window.move_to_monitor(monitor.index);
            window.maximize();
        } else if (window.allows_resize()) {
            window.move_resize_frame(false, x, y, width, height);
        } else {
            window.move_frame(false, x, y);
        }
        window.raise();
    }
}
