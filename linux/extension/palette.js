/**
 * The colours that code needs and the stylesheet can't give: the tint of the glass.
 *
 * Text and controls take their colours from `stylesheet.css`, by the class named here.
 */
import St from 'gi://St';

const DARK = {name: 'sheen-dark', tint: [0.07, 0.08, 0.13, 0.36], rim: 0.34, calm: 0.4};
const LIGHT = {name: 'sheen-light', tint: [1, 1, 1, 0.4], rim: 0.5, calm: 0.74};

/** The palette that fits GNOME's light or dark setting now. */
export function paletteNow() {
    return St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK ? DARK : LIGHT;
}
