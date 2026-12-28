/**
 * The colours that code needs and the stylesheet can't give: the tint of the glass.
 *
 * Text and controls take their colours from `stylesheet.css`, by the class named here.
 */
import St from 'gi://St';

const DARK = {name: 'murmur-dark', tint: [0.12, 0.135, 0.19, 0.42], rim: 0.24};
const LIGHT = {name: 'murmur-light', tint: [1, 1, 1, 0.55], rim: 0.4};

/** The palette that fits GNOME's light or dark setting now. */
export function paletteNow() {
    return St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK ? DARK : LIGHT;
}
