/**
 * Whether a window lies where the island floats, on one screen. Start at `Covered`.
 */
import Meta from 'gi://Meta';

const KINDS = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];

export class Covered {
    /** Looks at the middle of the top of `monitor`, `width` by `height`. `changed` is called when `yes` changes later on. */
    constructor(monitor, width, height, changed) {
        Object.assign(this, {yes: false, _monitor: monitor, _width: width, _height: height});
        const look = () => this._look();
        global.display.connectObject('restacked', look, 'grab-op-end', look, 'notify::focus-window', () => this._follow(),
            // Desktop icons are a window too, and say what they are only after they opened.
            'window-created', (_display, window) => window.connectObject('notify::window-type', look, this), this);
        global.workspace_manager.connectObject('active-workspace-changed', look, this);
        this._follow();
        // Not before: whoever makes this has it only when it is made.
        this._changed = changed;
    }

    destroy() {
        global.display.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        for (const actor of global.get_window_actors())
            actor.meta_window?.disconnectObject(this);
    }

    /** Only the window in use moves or grows, so it is enough to follow that one. */
    _follow() {
        const window = global.display.focus_window;
        if (window !== this._window) {
            this._window?.disconnectObject(this);
            const look = () => this._look();
            window?.connectObject('position-changed', look, 'size-changed', look, 'unmanaged', () => (this._window = null), this);
            this._window = window;
        }
        this._look();
    }

    _look() {
        const {x, y, width} = this._monitor;
        const left = x + (width - this._width) / 2;
        const yes = global.workspace_manager.get_active_workspace().list_windows().some(window => {
            if (window.minimized || !KINDS.includes(window.get_window_type()))
                return false;
            const frame = window.get_frame_rect();
            return frame.y < y + this._height && frame.y + frame.height > y &&
                frame.x < left + this._width && frame.x + frame.width > left;
        });
        if (yes === this.yes)
            return;
        this.yes = yes;
        this._changed?.();
    }
}
