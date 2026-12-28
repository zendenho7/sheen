/**
 * One app in the dock: its picture, whether it runs, and what a click does.
 *
 * Owns the pictures drawn for this dock (`icons/`) and which app each belongs to; other apps
 * show their own icon. The dock decides the size. Start at `AppIcon`.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

/** The width and height of an icon at rest. */
export const SIZE = 56;
/** Icons are drawn at the size they swell to, so they stay sharp. */
const DRAWN = 84;

const DRAWINGS = {
    'org.gnome.Nautilus.desktop': 'files',
    'org.gnome.Ptyxis.desktop': 'terminal',
    'spotify_spotify.desktop': 'spotify',
    'telegram-desktop_telegram-desktop.desktop': 'telegram',
    'starling-v2.desktop': 'starling',
    'perch-studios.desktop': 'perch',
    'roost.desktop': 'roost',
};
/** Apps whose own icon has no background, which then gets a white one. */
const ON_WHITE = ['google-chrome.desktop', 'code_code.desktop'];

/** A slot in the dock that can swell. `picture` fills it; a dot under it says `running`. */
export const Slot = GObject.registerClass(
class SheenSlot extends St.Button {
    constructor(name, picture) {
        super({
            style_class: 'sheen-slot', can_focus: true, accessible_name: name, width: SIZE, height: SIZE,
            button_mask: St.ButtonMask.ONE | St.ButtonMask.TWO, y_align: Clutter.ActorAlign.END,
        });
        this.title = name;
        const floor = new St.Widget({layout_manager: new Clutter.FixedLayout(), x_expand: true, y_expand: true});
        this.set_child(floor);
        this._picture = picture;
        picture.set_position(0, SIZE - DRAWN);
        picture.set_pivot_point(0, 1);
        floor.add_child(picture);
        this._dot = new St.Widget({style_class: 'sheen-dot', opacity: 0});
        floor.add_child(this._dot);
        this.swell(1);
    }

    /** Draws the slot `scale` times its size at rest, growing upwards. */
    swell(scale) {
        this.scale = scale;
        this.width = SIZE * scale;
        this._picture.set_scale(SIZE * scale / DRAWN, SIZE * scale / DRAWN);
        this._dot.set_position(SIZE * scale / 2 - 2, SIZE + 4);
    }

    set running(yes) {
        this._dot.opacity = yes ? 220 : 0;
    }

    /** A small jump, to say that the click was heard. */
    hop() {
        this._picture.ease({
            translation_y: -22, duration: 170, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => this._picture.ease({
                translation_y: 0, duration: 420, mode: Clutter.AnimationMode.EASE_OUT_BOUNCE,
            }),
        });
    }
});

/** The drawing `icons/<name>.svg`, at the size a `Slot` wants unless another is given. */
export function drawing(folder, name, size = DRAWN) {
    const gicon = Gio.FileIcon.new(Gio.File.new_for_path(`${folder}/icons/${name}.svg`));
    return new St.Icon({gicon, icon_size: size});
}

/** The icon of an app as the dock shows it. `folder` has the drawings. */
export function appPicture(app, folder, size = DRAWN) {
    const id = app.get_id();
    if (DRAWINGS[id])
        return drawing(folder, DRAWINGS[id], size);
    if (!ON_WHITE.includes(id))
        return new St.Icon({gicon: app.get_icon(), icon_size: size});
    return new St.Bin({
        style_class: 'sheen-plate', width: size, height: size, style: `border-radius: ${Math.round(size * 0.24)}px;`,
        child: new St.Icon({gicon: app.get_icon(), icon_size: Math.round(size * 0.73)}),
    });
}

export const AppIcon = GObject.registerClass(
class SheenAppIcon extends Slot {
    /** Calls `menuClosed` each time its menu has closed. */
    constructor(app, folder, menuClosed) {
        super(app.get_name(), appPicture(app, folder));
        this.app = app;
        this._menuClosed = menuClosed;
        app.connectObject('notify::state', () => this._mark(), 'windows-changed', () => this._mark(), this);
        this._mark();
        this.connect('clicked', (_button, which) => this._click(which));
        this.connect('button-press-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_SECONDARY)
                return Clutter.EVENT_PROPAGATE;
            this._openMenu();
            return Clutter.EVENT_STOP;
        });
        this.connect('popup-menu', () => this._openMenu());
        this.connect('destroy', () => this._menu?.destroy());
    }

    get menuOpen() {
        return !!this._menu?.isOpen;
    }

    _mark() {
        this.running = this.app.state !== Shell.AppState.STOPPED;
    }

    /** Opens or raises the app. Its front app is minimised; the middle button opens a new window. */
    _click(which) {
        const {app} = this;
        const more = which === 2 || (global.get_pointer()[2] & Clutter.ModifierType.CONTROL_MASK);
        if (app.state === Shell.AppState.STOPPED) {
            this.hop();
            app.activate();
        } else if (more && app.can_open_new_window()) {
            this.hop();
            app.open_new_window(-1);
        } else if (!Main.overview.visible && Shell.WindowTracker.get_default().focus_app === app) {
            app.get_windows().filter(window => window.showing_on_its_workspace()).forEach(window => window.minimize());
        } else {
            app.activate();
        }
        Main.overview.hide();
    }

    _openMenu() {
        if (!this._menu) {
            this._menu = new AppMenu(this, St.Side.BOTTOM, {favoritesSection: true, showSingleWindows: true});
            this._menu.setApp(this.app);
            this._menu.connect('open-state-changed', (_menu, open) => {
                // Returning true would keep the menu's manager from hearing of it.
                if (!open)
                    this._menuClosed();
            });
            Main.uiGroup.add_child(this._menu.actor);
            this._menus = new PopupMenu.PopupMenuManager(this);
            this._menus.addMenu(this._menu);
        }
        this._menu.open();
    }
});
