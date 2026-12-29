/**
 * When something that was called with the pointer leaves again: only after the pointer has been away from it for a
 * while without coming back.
 */
import GLib from 'gi://GLib';

/** How long the dock and the island stay without the pointer, in milliseconds. */
export const LINGER = 1200;
/** How often the pointer is looked at while something waits to leave, in milliseconds. */
const LOOK = 100;

export class Linger {
    /**
     * Calls `leave` once `near` has said no for `ms` milliseconds on end. Only what was looked at counts, so while the
     * desktop stands still no time goes by.
     */
    constructor(ms, near, leave) {
        Object.assign(this, {_ms: ms, _near: near, _leave: leave, _timer: 0});
    }

    get waiting() {
        return this._timer !== 0;
    }

    /** Begins to watch, or begins anew. */
    start() {
        this.stop();
        let away = 0;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LOOK, () => {
            away = this._near() ? 0 : away + LOOK;
            if (away < this._ms)
                return GLib.SOURCE_CONTINUE;
            this._timer = 0;
            this._leave();
            return GLib.SOURCE_REMOVE;
        });
    }

    stop() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }
}
