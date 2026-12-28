/**
 * The dock: the apps, how they swell under the pointer, and the live tiles beside them.
 *
 * Owns where the dock stands, the room it keeps free at the bottom of the main screen, and
 * when it hides. Icons and tiles know nothing of each other. Start at `Dock`.
 */
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {AppIcon, SIZE, Slot, drawing} from './appIcon.js';
import {Glass} from './glass.js';
import {MusicPanel} from './musicPanel.js';
import {MusicTile} from './musicTile.js';
import {paletteNow} from './palette.js';
import {Popup} from './popup.js';
import {Song} from './song.js';

const SPOTIFY = 'spotify_spotify.desktop';
const HEIGHT = 78;
const FROM_EDGE = 14;
const RADIUS = 27;
const PADDING = 11;
const SPACING = 8;
/** How much the icon under the pointer grows, and how far its neighbours feel it. */
const SWELL = 0.46;
const REACH = 150;

export class Dock {
    /** `folder` is where the extension is installed. */
    constructor(folder) {
        this._folder = folder;
        this._song = new Song();
        this._popup = new Popup();
        this._icons = [];
        this._pointer = null;
        this._lastPointer = 0;
        this._build();

        const apps = Shell.AppSystem.get_default();
        apps.connectObject('app-state-changed', () => this._fill(), 'installed-changed', () => this._fill(), this);
        AppFavorites.getAppFavorites().connectObject('changed', () => this._fill(), this);
        Main.layoutManager.connectObject('monitors-changed', () => this._rebuild(), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._dress(), this);
        Main.overview.connectObject('showing', () => this._hide(), 'hidden', () => this._show(), this);
        this._fill();
        if (Main.overview.visible)
            this._hide();
    }

    destroy() {
        for (const source of [Shell.AppSystem.get_default(), AppFavorites.getAppFavorites(),
            Main.layoutManager, St.Settings.get(), Main.overview])
            source.disconnectObject(this);
        this._tear();
        this._song.destroy();
    }

    _build() {
        this._bar = new St.Widget({
            name: 'murmurDock', style_class: 'murmur-dock', reactive: true, height: HEIGHT,
            layout_manager: new Clutter.BinLayout(),
        });
        this._shade = new St.Widget({style_class: 'murmur-shade', x_expand: true, y_expand: true});
        this._glass = new Glass({radius: RADIUS});
        this._row = new St.BoxLayout({style_class: 'murmur-row', y_align: Clutter.ActorAlign.END});
        [this._shade, this._glass, this._row].forEach(part => this._bar.add_child(part));

        this._apps = new St.BoxLayout({style_class: 'murmur-apps', reactive: true, track_hover: true});
        this._row.add_child(this._apps);
        this._row.add_child(new St.Widget({style_class: 'murmur-line', y_align: Clutter.ActorAlign.CENTER}));
        this._music = new MusicTile(this._song, () => this._openSpotify());
        this._music.connect('clicked', () => this._popup.toggle(this._music, () => new MusicPanel(this._song)));
        this._row.add_child(this._music);

        this._name = new St.Label({style_class: 'murmur-name', opacity: 0});
        Main.layoutManager.uiGroup.add_child(this._name);

        this._room = new St.Widget({height: HEIGHT + 2 * FROM_EDGE});
        Main.layoutManager.addChrome(this._room, {affectsStruts: true, trackFullscreen: true});
        Main.layoutManager.addChrome(this._bar, {affectsStruts: false, trackFullscreen: true});

        this._apps.connect('captured-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.MOTION) {
                this._pointer = this._lastPointer = event.get_coords()[0];
                this._animate();
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._apps.connect('notify::hover', () => {
            if (this._apps.hover)
                return;
            this._pointer = null;
            this._animate();
        });
        this._frames = new Clutter.Timeline({actor: this._bar, duration: 1000, repeat_count: -1});
        this._frames.connect('new-frame', () => this._step());
        this._dress();
    }

    _tear() {
        this._popup.close(true);
        this._frames.stop();
        this._icons = [];
        for (const part of [this._bar, this._room])
            Main.layoutManager.removeChrome(part);
        this._bar.destroy();
        this._room.destroy();
        this._name.destroy();
    }

    _rebuild() {
        this._tear();
        this._build();
        this._fill();
    }

    _dress() {
        const {name, tint, rim} = paletteNow();
        for (const part of [this._bar, this._name]) {
            part.remove_style_class_name('murmur-dark');
            part.remove_style_class_name('murmur-light');
            part.add_style_class_name(name);
        }
        this._glass.colour(tint, rim);
    }

    /** Shows the favourites, then what else runs. Icons that stay are kept, so nothing flickers. */
    _fill() {
        const favourites = AppFavorites.getAppFavorites().getFavorites();
        const running = Shell.AppSystem.get_default().get_running().filter(app => !favourites.includes(app));
        const wanted = [...favourites, ...running];
        const kept = new Map(this._icons.filter(icon => icon.app).map(icon => [icon.app.get_id(), icon]));
        const grid = this._icons.find(icon => !icon.app) ?? this._gridButton();
        const next = wanted.map(app => {
            const icon = kept.get(app.get_id()) ?? this._watch(new AppIcon(app, this._folder));
            kept.delete(app.get_id());
            return icon;
        });
        kept.forEach(icon => icon.destroy());
        this._icons = [...next, grid];
        this._icons.forEach((icon, index) => {
            if (!icon.get_parent())
                this._apps.add_child(icon);
            this._apps.set_child_at_index(icon, index);
        });
        this._place();
    }

    _gridButton() {
        const button = this._watch(new Slot('All apps', drawing(this._folder, 'apps')));
        button.connect('clicked', () => Main.overview.showApps());
        return button;
    }

    _watch(icon) {
        icon.track_hover = true;
        icon.connect('notify::hover', () => this._tell(icon));
        icon.connect('destroy', () => this._name.opacity = 0);
        return icon;
    }

    _tell(icon) {
        this._told = icon.hover ? icon : this._told === icon ? null : this._told;
        if (this._told)
            this._name.text = this._told.title;
        this._name.ease({opacity: this._told ? 255 : 0, duration: 110, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._placeName();
    }

    _placeName() {
        if (!this._told)
            return;
        const [x, y] = this._told.get_transformed_position();
        const [, width] = this._name.get_preferred_width(-1);
        const [, height] = this._name.get_preferred_height(-1);
        this._name.set_position(Math.round(x + this._told.width / 2 - width / 2),
            Math.round(y - SIZE * (this._told.scale - 1) - height - 12));
    }

    _animate() {
        if (!this._frames.is_playing())
            this._frames.start();
    }

    /** One frame of swelling: each icon moves a part of the way to the size it should have. */
    _step() {
        let moving = false;
        const start = this._restingLeft() + PADDING;
        this._icons.forEach((icon, index) => {
            const middle = start + index * (SIZE + SPACING) + SIZE / 2;
            const near = this._pointer === null ? 1 : Math.min(1, Math.abs(this._pointer - middle) / REACH);
            const wanted = 1 + SWELL * (Math.cos(near * Math.PI) + 1) / 2;
            const rest = wanted - icon.scale;
            if (Math.abs(rest) > 0.002)
                moving = true;
            icon.swell(Math.abs(rest) > 0.002 ? icon.scale + rest * 0.28 : wanted);
        });
        this._place();
        this._placeName();
        if (!moving)
            this._frames.stop();
    }

    _growth() {
        return this._icons.reduce((sum, icon) => sum + (icon.scale - 1) * SIZE, 0);
    }

    _restingLeft() {
        const monitor = Main.layoutManager.primaryMonitor;
        const [, width] = this._row.get_preferred_width(-1);
        return monitor.x + (monitor.width - (width - this._growth())) / 2;
    }

    /** Puts the dock so that the spot under the pointer stays under it while the icons swell. */
    _place() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        const left = this._restingLeft();
        const at = (this._lastPointer - left - PADDING) / (SIZE + SPACING);
        const before = this._icons.reduce((sum, icon, index) =>
            sum + (icon.scale - 1) * SIZE * Math.max(0, Math.min(1, at - index)), 0);
        this._room.set_position(monitor.x, monitor.y + monitor.height - this._room.height);
        this._room.width = monitor.width;
        this._bar.set_position(Math.round(left - before), monitor.y + monitor.height - HEIGHT - FROM_EDGE);
        this._glass.follow();
    }

    _hide() {
        this._popup.close();
        this._name.opacity = 0;
        this._bar.reactive = false;
        this._bar.ease({
            opacity: 0, translation_y: 60, duration: 180, mode: Clutter.AnimationMode.EASE_IN_QUAD,
        });
    }

    _show() {
        this._bar.reactive = true;
        this._bar.ease({
            opacity: 255, translation_y: 0, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
        });
    }

    _openSpotify() {
        Shell.AppSystem.get_default().lookup_app(SPOTIFY)?.activate();
    }
}
