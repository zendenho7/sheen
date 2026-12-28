/**
 * What the wheel says: how many notches it was turned, upwards more than zero. Touchpads tell parts of one.
 */
import Clutter from 'gi://Clutter';

export function notches(event) {
    const {UP, DOWN, SMOOTH} = Clutter.ScrollDirection;
    // A wheel tells each notch twice: in small steps, and once more as a whole.
    if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
        return 0;
    const way = event.get_scroll_direction();
    return way === SMOOTH ? -event.get_scroll_delta()[1] : way === UP ? 1 : way === DOWN ? -1 : 0;
}
