/**
 * The bottom or top edge of a screen, and when the pointer is pushed against it.
 *
 * Pushing, not touching: a pointer that only passes by, or aims at something low in a window,
 * calls nothing. It costs nothing until the pointer is there.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';

/** How far, in pixels, the pointer has to push on, and within how many milliseconds. */
const PUSH = 50;
const WITHIN = 500;

export class Edge {
    /**
     * Calls `pushed` for the bottom of `monitor`, or its `top`, but not in full screen or while a button is held.
     * With `carried`, that is called when the pointer pushes there with a file or something else to drop.
     */
    constructor(monitor, pushed, {top = false, carried = null} = {}) {
        const y = monitor.y + (top ? 0 : monitor.height);
        const {POSITIVE_X, NEGATIVE_X, POSITIVE_Y, NEGATIVE_Y} = Meta.BarrierDirection;
        this._barrier = new Meta.Barrier({
            backend: global.backend, x1: monitor.x, x2: monitor.x + monitor.width, y1: y, y2: y,
            // Sideways too, or a pointer that leaves the edge aslant is held there.
            directions: (top ? POSITIVE_Y : NEGATIVE_Y) | POSITIVE_X | NEGATIVE_X,
        });
        this._pressure = new Layout.PressureBarrier(PUSH, WITHIN, Shell.ActionMode.NORMAL);
        this._pressure.setEventFilter(() => monitor.inFullscreen || Edge._buttonHeld() && !(carried && Edge._carries()));
        this._pressure.addBarrier(this._barrier);
        this._pressure.connect('trigger', () => carried && Edge._carries() ? carried() : pushed());
    }

    destroy() {
        this._pressure.destroy();
        this._pressure.disconnectAll();
        this._barrier.destroy();
    }

    /** Whether something is dragged from a window to be dropped: only then the compositor shows a picture at the pointer. */
    static _carries() {
        return global.compositor.get_feedback_group().get_children()
            .some(actor => actor.visible && GObject.type_name(actor.constructor.$gtype) === 'MetaDnDActor');
    }

    static _buttonHeld() {
        const {BUTTON1_MASK, BUTTON2_MASK, BUTTON3_MASK} = Clutter.ModifierType;
        return !!(global.get_pointer()[2] & (BUTTON1_MASK | BUTTON2_MASK | BUTTON3_MASK));
    }
}
