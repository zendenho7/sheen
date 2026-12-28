/**
 * Takes the place of GNOME's notification banners and of its window for the volume and the brightness.
 *
 * GNOME still decides what may be shown and when: do not disturb, each program's settings, and one at a time.
 * Where no island can be seen, in full screen or in the overview, GNOME shows them itself.
 */
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Banners {
    /**
     * `show` gets a notification, and returns false while another one is there. `level` gets {icon, label, part},
     * with a part from 0 to 1 or null. `seen` says whether the island on a screen, given by index, can be seen, and `may`
     * whether it may tell a `message` or a `level`.
     */
    constructor({show, level, seen, may}) {
        const tray = Main.messageTray, osd = Main.osdWindowManager;
        const {_showNotification: banner} = tray, {_showOsdWindow: osdWindow} = osd;
        tray._showNotification = () => {
            if (!seen(Main.layoutManager.primaryIndex) || !may('message')) {
                banner.call(tray);
                return;
            }
            const [notification] = tray._notificationQueue;
            if (!show(notification))
                return;
            tray._notificationQueue.shift();
            tray.emit('queue-changed');
            notification.acknowledged = true;
            notification.playSound();
        };
        osd._showOsdWindow = (index, icon, label, value, most) => {
            if (seen(index) && may('level'))
                level({icon, label: label ?? '', part: typeof value === 'number' ? value / Math.max(1, most ?? 1) : null});
            else
                osdWindow.call(osd, index, icon, label, value, most);
        };
        // A banner that is up already would lie under the island and take its presses.
        tray._notificationExpired = !!tray._banner;
        tray._updateState();
    }

    /** Asks GNOME for the next notification that waits. */
    next() {
        Main.messageTray._updateState();
    }

    destroy() {
        // What stands on the objects hides the methods of their classes.
        delete Main.messageTray._showNotification;
        delete Main.osdWindowManager._showOsdWindow;
    }
}
