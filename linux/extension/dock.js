/**
 * The dock on every screen: one `Bar` each, which share the song and the live feed and follow the same apps.
 *
 * Owns which screens have a bar, and tells the bars when what they show has changed.
 */
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Bar} from './bar.js';
import {Feed} from './feed.js';
import {Song} from './song.js';

/** The pointer has to pass the edge between two screens, so a bar can't be called from there. */
function hasScreenBelow(monitor) {
    return Main.layoutManager.monitors.some(other => other.y === monitor.y + monitor.height &&
        other.x < monitor.x + monitor.width && monitor.x < other.x + other.width);
}

export class Dock {
    /** `folder` is where the extension is installed. */
    constructor(folder) {
        this._folder = folder;
        this._song = new Song();
        this._feed = new Feed(`${folder}/sheen-helper`);
        this._bars = [];
        this._build();

        const fill = () => this._bars.forEach(bar => bar.fill());
        const hide = () => this._bars.forEach(bar => bar.hide());
        Shell.AppSystem.get_default().connectObject('app-state-changed', fill, 'installed-changed', fill, this);
        AppFavorites.getAppFavorites().connectObject('changed', fill, this);
        Main.layoutManager.connectObject('monitors-changed', () => this._build(), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._bars.forEach(bar => bar.dress()), this);
        Main.overview.connectObject('showing', hide, this);
        global.display.connectObject('in-fullscreen-changed', hide, this);
        // At logout GNOME takes the actors away without switching extensions off; news must not reach them then.
        global.connectObject('shutdown', () => this._feed.stop(), this);
    }

    destroy() {
        for (const source of [Shell.AppSystem.get_default(), AppFavorites.getAppFavorites(),
            Main.layoutManager, St.Settings.get(), Main.overview, global.display, global])
            source.disconnectObject(this);
        this._bars.forEach(bar => bar.destroy());
        this._bars = [];
        this._song.destroy();
        this._feed.destroy();
    }

    _build() {
        this._bars.forEach(bar => bar.destroy());
        this._bars = Main.layoutManager.monitors.filter(monitor => !hasScreenBelow(monitor))
            .map(monitor => new Bar(monitor, this._song, this._feed, this._folder));
    }
}
