/**
 * The bottom edge of a screen, and when the pointer is pushed against it.
 *
 * Pushing, not touching: a pointer that only passes by, or aims at something low in a window,
 * calls nothing. It costs nothing until the pointer is there.
 */
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';

/** How far, in pixels, the pointer has to push on, and within how many milliseconds. */
const PUSH = 50;
const WITHIN = 500;

export class Edge {
    /** Calls `pushed` for the bottom of `monitor`, but not in full screen or while a button is held. */
    constructor(monitor, pushed) {
        const y = monitor.y + monitor.height;
        this._barrier = new Meta.Barrier({
            backend: global.backend, x1: monitor.x, x2: monitor.x + monitor.width, y1: y, y2: y,
            directions: Meta.BarrierDirection.NEGATIVE_Y,
        });
        this._pressure = new Layout.PressureBarrier(PUSH, WITHIN, Shell.ActionMode.NORMAL);
        this._pressure.setEventFilter(() => monitor.inFullscreen || Edge._buttonHeld());
        this._pressure.addBarrier(this._barrier);
        this._pressure.connect('trigger', pushed);
    }

    destroy() {
        this._pressure.destroy();
        this._pressure.disconnectAll();
        this._barrier.destroy();
    }

    static _buttonHeld() {
        const {BUTTON1_MASK, BUTTON2_MASK, BUTTON3_MASK} = Clutter.ModifierType;
        return !!(global.get_pointer()[2] & (BUTTON1_MASK | BUTTON2_MASK | BUTTON3_MASK));
    }
}
