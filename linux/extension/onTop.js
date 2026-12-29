/**
 * Keeps what lies over a window that covers a whole screen in sight.
 *
 * GNOME sends the picture of such a window straight to the screen, without drawing what is over it, unless it is asked
 * not to. It asks itself while something is eased, so without this a dock would come and go with each movement.
 */
export class OnTop {
    /** Whether there is something to keep in sight now. It costs programs like games a little, so only as long as needed. */
    set(yes) {
        if (yes === !!this._asked)
            return;
        this._asked = yes;
        // GNOME counts how often it was asked.
        if (yes)
            global.compositor.disable_unredirect();
        else
            global.compositor.enable_unredirect();
    }
}
