/**
 * GNOME's own dock in the overview, out of the way: ours stands there in its place.
 *
 * It keeps its room, which the overview leaves free of windows, and its state: GNOME opens the app grid through it.
 */
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** What a window's icon and name hang down below it in the overview. */
const NAMES = 46;

export class OverviewDock {
    /** `height` is how far our dock reaches up from the edge. */
    constructor(height) {
        this._dash = Main.overview.dash;
        // Hidden, it would trip over icons it never made. Without a height nothing of it can be seen or pressed.
        this._dash.scale_y = 0;
        this._dash.height = height + NAMES;
    }

    destroy() {
        this._dash.height = -1;
        this._dash.scale_y = 1;
    }

    /** From the windows to the app grid, or back. */
    toggleApps() {
        const {showAppsButton} = this._dash;
        if (Main.overview.visible)
            showAppsButton.checked = !showAppsButton.checked;
        else
            Main.overview.showApps();
    }
}
