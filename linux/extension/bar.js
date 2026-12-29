/**
 * The dock on one screen: the apps, how they swell under the pointer, and the live tiles.
 *
 * It floats over the windows and takes no room from them. It is away until the pointer is pushed
 * against the bottom edge, and leaves a moment after the pointer does. Start at `Bar`.
 */
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {AgentsPanel, AgentsTile} from './agents.js';
import {Level, STEP, soundOf} from './appSound.js';
import {AppIcon, SIZE, Slot, drawing} from './appIcon.js';
import {Edge} from './edge.js';
import {Glass} from './glass.js';
import {LINGER, Linger} from './linger.js';
import {ModelPanel, ModelTile} from './model.js';
import {ModesPanel, ModesTile} from './modes.js';
import {MusicPanel} from './musicPanel.js';
import {MusicTile} from './musicTile.js';
import {OnTop} from './onTop.js';
import {paletteNow} from './palette.js';
import {Popup} from './popup.js';
import {Previews} from './previews.js';
import {takes} from './pace.js';
import {UsagePanel, UsageTile} from './usage.js';
import {notches} from './wheel.js';

const SPOTIFY = 'spotify_spotify.desktop';
const HEIGHT = 78;
const FROM_EDGE = 14;
const RADIUS = 27;
const PADDING = 11;
const SPACING = 8;
/** How much the icon under the pointer grows, and how far its neighbours feel it. */
const SWELL = 0.46;
const REACH = 150;
/** How far above it, in pixels, the pointer still counts as on it: the icons swell out of it, and a hand is not exact. */
const NEAR = 48;

export class Bar {
    /** How far it reaches up from the edge of the screen. */
    static get reach() {
        return FROM_EDGE + HEIGHT;
    }

    /** `song`, `feed`, `settings` and `alerts` are shared by all bars. `folder` is where this version lies. `apps` opens the app grid, `openMoods` the moods. */
    constructor(monitor, {song, feed, settings, alerts, folder, moods, apps, openMoods}) {
        Object.assign(this, {_moods: moods, _openMoods: openMoods, _alerts: alerts});
        this._settings = settings;
        this._stays = !settings.get('dockHides');
        this._openApps = apps;
        this.index = monitor.index;
        this._monitor = monitor;
        this._song = song;
        this._feed = feed;
        this._folder = folder;
        this._icons = [];
        this._pointer = null;
        this._lastPointer = 0;
        this._shown = false;
        this._held = false;
        this._leaving = new Linger(LINGER, () => this._near(), () => this.hide());
        this._popup = new Popup(monitor, () => this._settle());
        this._build();
        this._previews = new Previews(this._ground, monitor, () => this._tell(null));
        this._edge = new Edge(monitor, () => this.show());
        this.fill();
        if (this._stays)
            this.show();
    }

    destroy() {
        // Taking it apart moves the pointer off it, which must not start the wait to leave.
        this._shown = false;
        this._edge.destroy();
        this._previews.destroy();
        this._leaving.stop();
        this._popup.close(true);
        this._frames.stop();
        this._icons = [];
        this._feed.disconnectObject(this);
        this._feed.watch(this, false);
        this._onTop.set(false);
        Main.layoutManager.removeChrome(this._ground);
        this._ground.destroy();
        this._name.destroy();
        this._level?.destroy();
        if (this._room) {
            Main.layoutManager.removeChrome(this._room);
            this._room.destroy();
        }
    }

    /** Slides it in. */
    show() {
        if (Main.overview.visible && !this._held)
            return;
        if (!this._shown) {
            this._shown = true;
            if (!this._ground.visible) {
                this._ground.show();
                this._bar.translation_y = HEIGHT + FROM_EDGE;
                // In the overview the windows are elsewhere.
                this._glass.showWindows(!this._held);
                this._feed.watch(this, true);
                this._place();
            }
            this._bar.ease({translation_y: 0, duration: takes(280), mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
        this._settle();
    }

    /** Stays for as long as the overview is open, in the place of GNOME's own. */
    hold(yes) {
        if (yes === this._held)
            return;
        this._held = yes;
        if (!yes && this._stays) {
            this._glass.showWindows(true);
            return;
        }
        if (!yes) {
            this.hide();
            return;
        }
        if (this._shown)
            this._glass.showWindows(false);
        this.show();
    }

    /** Whether a program fills this screen. Told for all screens when it changes on one. */
    filled(yes) {
        if (yes)
            this.hide();
        else if (this._stays)
            this.show();
    }

    /** Slides it out, with whatever is open on it. */
    hide() {
        this._leaving.stop();
        if (!this._shown)
            return;
        this._shown = false;
        this._popup.close();
        this._previews.close(true);
        this._name.opacity = 0;
        this._hush();
        this._bar.ease({
            translation_y: HEIGHT + FROM_EDGE, duration: takes(200), mode: Clutter.AnimationMode.EASE_IN_CUBIC,
            onComplete: () => {
                this._ground.hide();
                this._glass.showWindows(false);
                this._feed.watch(this, false);
                this._frames.stop();
                this._pointer = null;
                this._icons.forEach(icon => icon.swell(1));
            },
        });
    }

    /** Leaves once the pointer has been away for a moment and nothing of it is open. */
    _settle() {
        if (!this._shown || this._held || this._stays)
            this._leaving.stop();
        else
            this._leaving.start();
    }

    /**
     * Whether the pointer is on it, just above it or along the edge, or something of it is open. Measured, because GNOME
     * knows what is under the pointer only after the next frame, and on a busy computer that can take longer than the wait.
     */
    _near() {
        if (this._popup.isOpen || this._previews.isOpen || this._icons.some(icon => icon.menuOpen))
            return true;
        const [x, y] = global.get_pointer(), {x: left, width} = this._monitor, edge = this._monitor.y + this._monitor.height;
        if (x < left || x >= left + width || y >= edge)
            return false;
        const from = left + this._bar.x;
        return y >= edge - FROM_EDGE || y >= edge - Bar.reach - NEAR && x >= from && x < from + this._bar.width;
    }

    _build() {
        // The strip between the dock and the edge, as wide as the screen. The pointer arrives there.
        this._ground = new St.Widget({
            name: 'sheenGround', reactive: true, track_hover: true, visible: false,
            layout_manager: new Clutter.FixedLayout(), width: this._monitor.width, height: FROM_EDGE,
        });
        this._onTop = new OnTop();
        // Where it always stands, windows end above it.
        this._ground.connect('notify::visible', () => this._onTop.set(this._ground.visible && !this._stays));
        this._ground.connect('notify::hover', () => {
            if (this._ground.hover) {
                this.show();
                return;
            }
            this._glass.shine(0, 0, 0);
            this._settle();
        });
        this._bar = new St.Widget({
            name: 'sheenDock', style_class: 'sheen-dock', reactive: true, height: HEIGHT,
            layout_manager: new Clutter.BinLayout(),
        });
        this._ground.add_child(this._bar);
        this._shade = new St.Widget({style_class: 'sheen-shade', x_expand: true, y_expand: true});
        this._glass = new Glass({radius: RADIUS, monitor: this._monitor, kind: 'dock'});
        this._row = new St.BoxLayout({style_class: 'sheen-row', y_align: Clutter.ActorAlign.END});
        [this._shade, this._glass, this._row].forEach(part => this._bar.add_child(part));

        this._apps = new St.BoxLayout({style_class: 'sheen-apps', reactive: true, track_hover: true});
        this._row.add_child(this._apps);
        this._row.add_child(new St.Widget({style_class: 'sheen-line', y_align: Clutter.ActorAlign.CENTER}));
        this._music = new MusicTile(this._song, () => this._openSpotify());
        this._music.connect('clicked', () => this._popup.toggle(this._music, () => new MusicPanel(this._song, this._settings.get('album'))));
        this._tiles = new St.BoxLayout({style_class: 'sheen-tiles'});
        if (this._settings.get('tileMusic'))
            this._tiles.add_child(this._music);
        this._row.add_child(this._tiles);
        const feed = this._feed;
        this._live = [];
        const kinds = {tileAgents: [AgentsTile, AgentsPanel], tileLimits: [UsageTile, UsagePanel], tileModel: [ModelTile, ModelPanel], tileComputer: [ModesTile, ModesPanel]};
        for (const [name, [Tile, Panel]] of Object.entries(kinds)) {
            if (!this._settings.get(name))
                continue;
            const tile = new Tile(feed, this._moods);
            const open = () => this._popup.toggle(tile, close => new Panel(feed, close, this._settings, this._moods));
            if (Tile === ModesTile) {
                tile.button_mask = St.ButtonMask.ONE | St.ButtonMask.THREE;
                tile.connect('clicked', (_tile, button) => button === Clutter.BUTTON_SECONDARY ? open() : this._openMoods(open));
            } else {
                tile.connect('clicked', open);
            }
            this._tiles.add_child(tile);
            this._live.push(tile);
        }
        // A tile that came or went makes the dock wider or narrower.
        feed.connectObject('changed', () => this._fit(), this);

        this._name = new St.Label({style_class: 'sheen-name', opacity: 0});
        Main.layoutManager.uiGroup.add_child(this._name);
        Main.layoutManager.addChrome(this._ground);
        if (this._stays) {
            // Windows end above it.
            this._room = new St.Widget({width: this._monitor.width, height: Bar.reach + SPACING, x: this._monitor.x, y: this._monitor.y + this._monitor.height - Bar.reach - SPACING});
            Main.layoutManager.addChrome(this._room, {affectsStruts: true});
        }
        this._ground.set_position(this._monitor.x, this._monitor.y + this._monitor.height - FROM_EDGE);

        this._bar.reactive = true;
        this._bar.connect('captured-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.MOTION) {
                const [x, y] = event.get_coords(), [left, top] = this._bar.get_transformed_position();
                this._glass.shine(x - left, y - top, 0.6);
            }
            return Clutter.EVENT_PROPAGATE;
        });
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
        this.dress();
    }

    /** Takes the colours of GNOME's dark or light setting. */
    dress() {
        const palette = paletteNow();
        for (const part of [this._bar, this._name]) {
            part.remove_style_class_name('sheen-dark');
            part.remove_style_class_name('sheen-light');
            part.add_style_class_name(palette.name);
        }
        this._glass.colour(palette);
    }

    /**
     * Shows the favourites, then what else runs. Icons that stay are kept, so nothing flickers.
     *
     * An app that was updated while it ran is there twice, under one id: as it was, with its windows, and as it is now. Then
     * the one that runs is shown, and both if both have windows.
     */
    fill() {
        const running = Shell.AppSystem.get_default().get_running();
        const favourites = AppFavorites.getAppFavorites().getFavorites()
            .map(app => running.includes(app) ? app : running.find(each => each.get_id() === app.get_id()) ?? app);
        const wanted = [...new Set([...favourites, ...running])];
        const kept = new Map(this._icons.filter(icon => icon.app).map(icon => [icon.app, icon]));
        const grid = this._icons.find(icon => !icon.app) ?? this._gridButton();
        const next = wanted.map(app => {
            const icon = kept.get(app) ?? this._watch(new AppIcon(app, this._folder, this._alerts, () => this._settle()));
            kept.delete(app);
            return icon;
        });
        kept.forEach(icon => icon.destroy());
        this._icons = [...next, grid];
        this._icons.forEach((icon, index) => {
            if (!icon.get_parent())
                this._apps.add_child(icon);
            this._apps.set_child_at_index(icon, index);
        });
        this._fit();
    }

    /** Folds the live tiles to their pictures when the screen has no room for their words. */
    _fit() {
        this._live.forEach(tile => tile.fold(false));
        const [, width] = this._row.get_preferred_width(-1);
        if (width - this._growth() > this._monitor.width - 2 * FROM_EDGE)
            this._live.forEach(tile => tile.fold(true));
        this._place();
    }

    _gridButton() {
        const button = this._watch(new Slot('All apps', drawing(this._folder, 'apps')));
        button.connect('clicked', () => this._openApps());
        return button;
    }

    _watch(icon) {
        icon.track_hover = true;
        icon.connect('notify::hover', () => {
            this._tell(icon);
            if (this._settings.get('previews'))
                this._previews.point(icon.hover && !this._popup.isOpen ? icon : null);
        });
        icon.connect('scroll-event', (_actor, event) => {
            const by = notches(event), sound = by && icon.app ? soundOf(icon.app) : null;
            if (!sound)
                return Clutter.EVENT_PROPAGATE;
            sound.part += by * STEP;
            this._previews.wait();
            this._tell(icon);
            this._previews.level?.put(sound.part);
            return Clutter.EVENT_STOP;
        });
        icon.connect('destroy', () => {
            this._name.opacity = 0;
            this._hush();
        });
        return icon;
    }

    _tell(icon) {
        if (icon)
            this._told = icon.hover ? icon : this._told === icon ? null : this._told;
        if (this._told)
            this._name.text = this._told.title;
        const shown = this._told && !this._previews.isOpen, sound = shown && this._told.app && soundOf(this._told.app);
        // An app that makes a sound says how loud in the place of its name.
        if (sound)
            this._loud(sound);
        else
            this._hush();
        this._name.ease({opacity: shown && !sound ? 255 : 0, duration: takes(110), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._placeName();
    }

    _loud(sound) {
        if (this._level?.icon !== this._told) {
            this._hush();
            this._level = Object.assign(new Level(this._told.title), {icon: this._told});
            this._level.add_style_class_name(paletteNow().name);
            Main.layoutManager.uiGroup.add_child(this._level);
        }
        this._level.put(sound.part);
    }

    _hush() {
        this._level?.destroy();
        this._level = null;
    }

    _placeName() {
        if (!this._told)
            return;
        const [x, y] = this._told.get_transformed_position();
        const [, width] = this._name.get_preferred_width(-1);
        const [, height] = this._name.get_preferred_height(-1);
        const middle = x + this._told.width / 2, top = y - SIZE * (this._told.scale - 1) - 12;
        this._name.set_position(Math.round(middle - width / 2), Math.round(top - height));
        this._level?.set_position(Math.round(middle - this._level.width / 2), Math.round(top - this._level.height));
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
            const near = this._pointer === null || !this._settings.get('swell') ? 1 : Math.min(1, Math.abs(this._pointer - middle) / REACH);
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
        const monitor = this._monitor;
        const [, width] = this._row.get_preferred_width(-1);
        return monitor.x + (monitor.width - (width - this._growth())) / 2;
    }

    /** Puts the dock so that the spot under the pointer stays under it while the icons swell. */
    _place() {
        const left = this._restingLeft();
        const at = (this._lastPointer - left - PADDING) / (SIZE + SPACING);
        const before = this._icons.reduce((sum, icon, index) =>
            sum + (icon.scale - 1) * SIZE * Math.max(0, Math.min(1, at - index)), 0);
        this._bar.set_position(Math.round(left - before) - this._monitor.x, -HEIGHT);
        this._glass.follow();
    }

    _openSpotify() {
        Shell.AppSystem.get_default().lookup_app(SPOTIFY)?.activate();
    }
}
