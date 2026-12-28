/**
 * Switches Murmur on and off. Everything it shows belongs to `Dock`.
 */
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Dock} from './dock.js';

export default class Murmur extends Extension {
    enable() {
        // GNOME opens the overview at login; Ubuntu's own dock prevents that too.
        if (Main.layoutManager._startingUp && Main.sessionMode.hasOverview) {
            Main.sessionMode.hasOverview = false;
            this._started = Main.layoutManager.connect('startup-complete', () => this._allowOverview());
        }
        this._dock = new Dock(this.path);
    }

    disable() {
        this._allowOverview();
        this._dock.destroy();
        this._dock = null;
    }

    _allowOverview() {
        if (!this._started)
            return;
        Main.layoutManager.disconnect(this._started);
        this._started = 0;
        Main.sessionMode.hasOverview = true;
    }
}
