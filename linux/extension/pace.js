/**
 * How things move: lively, calm or not at all. The dock sets it; whoever moves something asks here how long it takes.
 */
import Clutter from 'gi://Clutter';

let pace = 'Lively';

/** One of the choices for `motion` in `settingsList.js`. */
export function setPace(name) {
    pace = name;
}

/** How long something takes that would take `ms` milliseconds. */
export function takes(ms) {
    return pace === 'None' ? 0 : pace === 'Calm' ? Math.round(ms * 1.2) : ms;
}

/** How a panel arrives. */
export function arrives() {
    return pace === 'Lively' ? Clutter.AnimationMode.EASE_OUT_BACK : Clutter.AnimationMode.EASE_OUT_CUBIC;
}
