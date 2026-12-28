/**
 * The dock and the island on every screen: one `Bar` and one `Island` each, which share the song, the live feed
 * and the news, and follow the same apps.
 *
 * Owns which screens have them, and tells the bars when what they show has changed.
 */
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Bar} from './bar.js';
import {Feed} from './feed.js';
import {Island} from './island.js';
import {Now} from './now.js';
import {Shelf} from './shelf.js';
import {Song} from './song.js';
import {TopBar} from './topBar.js';

/** The pointer has to pass the edge between two screens, so nothing can be called from there. */
function hasScreenAt(monitor, y) {
    return Main.layoutManager.monitors.some(other => (y === monitor.y ? other.y + other.height : other.y) === y &&
        other.x < monitor.x + monitor.width && monitor.x < other.x + other.width);
}

export class Dock {
    /** `folder` is where this version is installed. `kept` is an object that outlives it, and the lock screen. */
    constructor(folder, kept) {
        this._folder = folder;
        this._song = new Song();
        this._feed = new Feed(`${folder}/sheen-helper`);
        this._now = new Now({
            song: this._song, feed: this._feed, folder, kept,
            seen: index => this._islands?.find(island => island.index === index)?.visible ?? true,
        });
        this._shelf = new Shelf(folder);
        this._topBar = new TopBar(() => this._mainIsland()?.anchor ?? Main.panel);
        this._bars = [];
        this._islands = [];
        this._build();

        const fill = () => this._bars.forEach(bar => bar.fill());
        const hide = () => this._bars.forEach(bar => bar.hide());
        const overview = open => this._islands.forEach(island => island.overview(open));
        Shell.AppSystem.get_default().connectObject('app-state-changed', fill, 'installed-changed', fill, this);
        AppFavorites.getAppFavorites().connectObject('changed', fill, this);
        Main.layoutManager.connectObject('monitors-changed', () => this._build(), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._bars.forEach(bar => bar.dress()), this);
        Main.overview.connectObject('showing', () => {
            hide();
            overview(true);
        }, 'hidden', () => overview(false), this);
        global.display.connectObject('in-fullscreen-changed', hide, this);
        // At logout GNOME takes the actors away without switching extensions off; news must not reach them then.
        global.connectObject('shutdown', () => this._feed.stop(), this);
    }

    destroy() {
        for (const source of [Shell.AppSystem.get_default(), AppFavorites.getAppFavorites(),
            Main.layoutManager, St.Settings.get(), Main.overview, global.display, global])
            source.disconnectObject(this);
        this._bars.forEach(bar => bar.destroy());
        this._islands.forEach(island => island.destroy());
        this._bars = this._islands = [];
        this._topBar.destroy();
        this._now.destroy();
        this._shelf.destroy();
        this._song.destroy();
        this._feed.destroy();
    }

    _build() {
        this._bars.forEach(bar => bar.destroy());
        this._islands.forEach(island => island.destroy());
        const {monitors, primaryIndex} = Main.layoutManager;
        this._bars = monitors.filter(monitor => !hasScreenAt(monitor, monitor.y + monitor.height))
            .map(monitor => new Bar(monitor, this._song, this._feed, this._folder));
        // The main screen has one in any case, since GNOME's bar is called from there.
        this._islands = monitors.filter(monitor => monitor.index === primaryIndex || !hasScreenAt(monitor, monitor.y))
            .map(monitor => new Island(monitor, {
                now: this._now, topBar: this._topBar, shelf: this._shelf, main: monitor.index === primaryIndex,
            }));
        this._topBar.anchorChanged();
    }

    _mainIsland() {
        return this._islands?.find(island => island.index === Main.layoutManager.primaryIndex);
    }
}
