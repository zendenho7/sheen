/**
 * The dock and the island on every screen: one `Bar` and one `Island` each, which share the song, the live feed,
 * the settings and the news, and follow the same apps.
 *
 * Owns which screens have them, tells the bars when what they show has changed, and opens the panels that belong to
 * neither: the settings and the first run.
 */
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Accent} from './accent.js';
import {Alerts} from './alerts.js';
import {Awake} from './awake.js';
import {Bar} from './bar.js';
import {Clips} from './clips.js';
import {Feed} from './feed.js';
import {HelloPanel} from './hello.js';
import {Island} from './island.js';
import {Keys} from './keys.js';
import {Moods} from './moods.js';
import {MoodsPanel} from './moodsPanel.js';
import {Now} from './now.js';
import {OverviewDock} from './overviewDock.js';
import {setPace} from './pace.js';
import {Popup} from './popup.js';
import {cancelPicking} from './quick.js';
import {Settings} from './settings.js';
import {SettingsPanel} from './settingsPanel.js';
import {Shelf} from './shelf.js';
import {Song} from './song.js';
import {Todos} from './todos.js';
import {TopBar} from './topBar.js';
import {Weather} from './weather.js';

/** What the docks and islands are made anew for when it is set otherwise. */
const BUILT = ['dockHides', 'everyScreen', 'tileMusic', 'tileAgents', 'tileLimits', 'tileModel', 'tileComputer'];

/** The pointer has to pass the edge between two screens, so nothing can be called from there. */
function hasScreenAt(monitor, y) {
    return Main.layoutManager.monitors.some(other => (y === monitor.y ? other.y + other.height : other.y) === y &&
        other.x < monitor.x + monitor.width && monitor.x < other.x + other.width);
}

export class Dock {
    /** `folder` is where this version is installed. `kept` is an object that outlives it, and the lock screen. */
    constructor(folder, kept) {
        try {
            this._start(folder, kept);
        } catch (error) {
            // The version before takes over now, so nothing of this one may stay.
            this.destroy();
            throw error;
        }
    }

    _start(folder, kept) {
        this._bars = [];
        this._islands = [];
        this._folder = folder;
        this._settings = new Settings();
        this._accent = new Accent(folder);
        this._song = new Song();
        this._feed = new Feed(`${folder}/sheen-helper`);
        this._shelf = new Shelf(folder);
        this._now = new Now({
            shelf: this._shelf,
            song: this._song, feed: this._feed, folder, kept, settings: this._settings, todos: this._todos = new Todos(),
            seen: index => this._islands?.find(island => island.index === index)?.visible ?? true,
        });
        this._moods = new Moods({feed: this._feed, settings: this._settings, folder, kept, say: (...told) => this._now.say(...told)});
        this._topBar = new TopBar();
        this._alerts = new Alerts(kept);
        this._clips = new Clips(kept, () => this._settings.get('clips'));
        this._weather = new Weather(this._settings);
        this._awake = new Awake(this._settings, this._feed);
        const near = name => value => this._nearIsland()?.[name](value);
        this._keys = new Keys(this._settings, {search: near('search'), clips: near('clips'), quick: near('quick'), today: near('today'), answer: near('answer'), mood: i => this._moods.choose(i)});
        this._dress();
        this._build();

        const fill = () => this._bars.forEach(bar => bar.fill());
        const filled = () => this._bars.forEach(bar => bar.filled(Main.layoutManager.monitors[bar.index]?.inFullscreen));
        const overview = open => this._islands.forEach(island => island.overview(open));
        const hold = open => this._mainBar()?.hold(open);
        Shell.AppSystem.get_default().connectObject('app-state-changed', fill, 'installed-changed', fill, this);
        AppFavorites.getAppFavorites().connectObject('changed', fill, this);
        Main.layoutManager.connectObject('monitors-changed', () => {
            // Both were made for the screens as they were.
            cancelPicking();
            this._shelf.close();
            this._build();
        }, this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._bars.forEach(bar => bar.dress()), this);
        Main.overview.connectObject('showing', () => {
            this._bars.filter(bar => bar !== this._mainBar()).forEach(bar => bar.hide());
            hold(true);
            overview(true);
        }, 'hiding', () => hold(false), 'hidden', () => overview(false), this);
        global.display.connectObject('in-fullscreen-changed', filled, this);
        this._settings.connectObject('changed', (_settings, name) => {
            this._dress();
            if (name === 'clips' && !this._settings.get('clips'))
                this._clips.clear();
            if (BUILT.includes(name))
                this._build();
        }, this);
        if (!this._settings.get('welcomed'))
            this._hello();
        // At logout GNOME takes the actors away without switching extensions off; news must not reach them then.
        global.connectObject('shutdown', () => this._feed.stop(), this);
    }

    destroy() {
        for (const source of [Shell.AppSystem.get_default(), AppFavorites.getAppFavorites(),
            Main.layoutManager, St.Settings.get(), Main.overview, global.display, global, this._settings])
            source?.disconnectObject(this);
        cancelPicking();
        this._popup?.close(true);
        this._bars.forEach(bar => bar.destroy());
        this._islands.forEach(island => island.destroy());
        this._bars = this._islands = [];
        this._overviewDock?.destroy();
        this._keys?.destroy();
        this._clips?.destroy();
        this._awake?.destroy();
        this._weather?.destroy();
        this._moods?.destroy();
        this._topBar?.destroy();
        this._alerts?.destroy();
        this._now?.destroy();
        this._shelf?.destroy();
        this._song?.destroy();
        this._feed?.destroy();
        this._todos?.destroy();
        this._accent?.destroy();
        this._settings?.destroy();
    }

    _dress() {
        setPace(this._settings.get('motion'));
        const accent = this._settings.get('accent');
        if (accent !== this._accented)
            this._accent.use(accent);
        this._accented = accent;
    }

    /** Opens the settings in the middle of `monitor`. */
    openSettings(monitor, page) {
        this._show(monitor, close => new SettingsPanel({
            settings: this._settings, weather: this._weather, feed: this._feed, now: this._now, folder: this._folder,
        }, close, page));
    }

    /** Opens the moods in the middle of `monitor`. `computer` opens what shows how busy this computer is. */
    openMoods(monitor, computer) {
        this._show(monitor, close => new MoodsPanel({
            moods: this._moods, monitor, folder: this._folder, computer: this._feed.roost?.link === 'up' ? computer : null, close,
        }));
    }

    /** The first run. It counts as over once it was there, however it was closed. */
    _hello() {
        this._show(Main.layoutManager.primaryMonitor, close => new HelloPanel({settings: this._settings, feed: this._feed, folder: this._folder}, close));
        this._settings.set('welcomed', true);
    }

    _show(monitor, make) {
        this._popup?.close(true);
        this._popup = new Popup(monitor, () => {}, 'middle');
        this._popup.toggle(null, make);
    }

    _build() {
        this._bars.forEach(bar => bar.destroy());
        this._islands.forEach(island => island.destroy());
        const {monitors: all, primaryIndex} = Main.layoutManager;
        const monitors = all.filter(each => this._settings.get('everyScreen') || each.index === primaryIndex);
        // One by one, so that those that are there can be taken away when a later one can't be made.
        this._bars = [];
        for (const monitor of monitors.filter(each => !hasScreenAt(each, each.y + each.height)))
            this._bars.push(new Bar(monitor, {song: this._song, feed: this._feed, settings: this._settings, alerts: this._alerts, folder: this._folder, moods: this._moods, apps: () => this._openApps(), openMoods: computer => this.openMoods(monitor, computer)}));
        // Where a screen lies below the main one there is no dock of ours, so GNOME's stays.
        this._overviewDock?.destroy();
        this._overviewDock = this._mainBar() ? new OverviewDock(Bar.reach) : null;
        // The main screen has one in any case, since GNOME's bar is called from there.
        this._islands = [];
        for (const monitor of monitors.filter(each => each.index === primaryIndex || !hasScreenAt(each, each.y))) {
            this._islands.push(new Island(monitor, {
                now: this._now, clips: this._clips, topBar: this._topBar, shelf: this._shelf, song: this._song, weather: this._weather, todos: this._todos, moods: this._moods,
                settings: this._settings, openSettings: on => this.openSettings(on),
            }, monitor.index === primaryIndex));
        }
    }

    _openApps() {
        if (this._overviewDock)
            this._overviewDock.toggleApps();
        else
            Main.overview.showApps();
    }

    _mainBar() {
        return this._bars.find(bar => bar.index === Main.layoutManager.primaryIndex);
    }

    /** The one on the screen where the person works. */
    _nearIsland() {
        return this._islands.find(island => island.index === global.display.get_current_monitor()) ?? this._mainIsland();
    }

    _mainIsland() {
        return this._islands?.find(island => island.index === Main.layoutManager.primaryIndex);
    }
}
