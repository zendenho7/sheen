/**
 * The quick settings: network, sound for each program, brightness, how the computer is set, and what runs unseen.
 *
 * What GNOME has a switch for is that switch, seen from here, so both always say the same. Start at `QuickPanel`.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gvc from 'gi://Gvc';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';
import {fatSlider} from './controls.js';
import {Devices} from './devices.js';
import {ModePicker} from './modes.js';
import {iconButton} from './musicTile.js';
import {openSystem} from './opening.js';
import {column, row, words} from './parts.js';

const CENTER = Clutter.ActorAlign.CENTER;
const FEW = 6;

const icon = name => new St.Icon({icon_name: name});

/** A large switch: a picture, a name and how it stands. `more` opens what lies behind it. */
function tile(name, pressed, more = null) {
    const picture = icon(''), title = words('sheen-option-title', name), note = words('sheen-option-note');
    const lines = column('', title, note);
    lines.set({x_expand: true, y_align: CENTER});
    const button = new St.Button({
        style_class: 'sheen-quick-tile', can_focus: true, x_expand: true, accessible_name: name,
        child: row('', new St.Bin({style_class: 'sheen-quick-dot', child: picture, y_align: CENTER}), lines),
    });
    button.child.x_expand = true;
    button.connect('clicked', pressed);
    if (more)
        button.child.add_child(iconButton('go-next-symbolic', `More about ${name}`, more, 'sheen-mini'));
    return Object.assign(button, {say(iconName, said, on) {
        picture.icon_name = iconName;
        note.text = said;
        note.visible = !!said;
        button.checked = on;
    }});
}

/** A small switch, or something to do. */
function act(name, iconName, pressed) {
    const label = words('sheen-door-name', name);
    label.x_align = CENTER;
    const button = new St.Button({
        style_class: 'sheen-quick-act', can_focus: true, x_expand: true, accessible_name: name,
        child: column('', new St.Icon({icon_name: iconName, x_align: CENTER}), label),
    });
    button.connect('clicked', pressed);
    return button;
}

/** Ends the picking that goes on. */
let endPicking = null;

/** Gives the screen back when somebody picks a colour from it. For when the screens change, or Sheen goes. */
export function cancelPicking() {
    endPicking?.();
}

/** Lets the person pick a colour from the screen, and gives it as `#rrggbb`. */
function pickColour(told) {
    cancelPicking();
    const cover = new St.Widget({reactive: true, x: 0, y: 0, width: global.stage.width, height: global.stage.height});
    Main.layoutManager.addTopChrome(cover);
    const grab = Main.pushModal(cover, {actionMode: Shell.ActionMode.POPUP});
    const end = endPicking = () => {
        endPicking = null;
        Main.popModal(grab);
        cover.destroy();
    };
    // Something else has the keyboard and the pointer, so nobody could press here and the cover would stay.
    if (grab.is_revoked()) {
        end();
        return;
    }
    cover.set_cursor_type(Clutter.CursorType.CROSSHAIR);
    cover.connect('key-press-event', (_actor, event) => {
        if (event.get_key_symbol() === Clutter.KEY_Escape)
            end();
        return Clutter.EVENT_STOP;
    });
    cover.connect('button-press-event', (_actor, event) => {
        const [x, y] = event.get_coords();
        end();
        const screen = new Shell.Screenshot();
        screen.pick_color(Math.round(x), Math.round(y)).then(([{red, green, blue}]) =>
            told(`#${[red, green, blue].map(part => part.toString(16).padStart(2, '0')).join('')}`))
            .catch(error => console.warn(`Sheen: no colour there: ${error.message}`));
        return Clutter.EVENT_STOP;
    });
}

/** The volume of what plays now, and of each program that makes a sound. */
class Sound {
    constructor(owner) {
        this._control = getMixerControl();
        this._most = this._control.get_vol_max_norm();
        this._picture = icon('audio-volume-high-symbolic');
        this.actor = fatSlider('Volume', this._picture, value => this._set(this._sink, value));
        this.apps = column('sheen-quick-group');
        this.apps.hide();
        this._control.connectObject('default-sink-changed', () => this._follow(), 'stream-added', () => this._list(),
            'stream-removed', () => this._list(), owner);
        owner.connect('destroy', () => this._sink?.disconnectObject(this));
        this._follow();
        this._list();
    }

    /** What it comes out of. */
    get name() {
        const sink = this._sink, device = sink && this._control.lookup_device_from_stream(sink);
        return device?.get_description() ?? sink?.description ?? 'No sound';
    }

    get headphones() {
        return /head(phone|set)/i.test(`${this._sink?.get_port?.()?.port ?? ''} ${this.name}`);
    }

    _follow() {
        this._sink?.disconnectObject(this);
        this._sink = this._control.get_default_sink();
        this._sink?.connectObject('notify::volume', () => this._show(), 'notify::is-muted', () => this._show(), this);
        this._show();
        this.changed?.();
    }

    _show() {
        const sink = this._sink, part = sink && !sink.is_muted ? sink.volume / this._most : 0;
        this.actor.put(Math.min(1, part));
        this._picture.icon_name = `audio-volume-${part === 0 ? 'muted' : part < 0.34 ? 'low' : part < 0.67 ? 'medium' : 'high'}-symbolic`;
    }

    _set(stream, value) {
        if (!stream)
            return;
        stream.volume = value * this._most;
        stream.change_is_muted(value === 0);
        stream.push_volume();
    }

    _list() {
        this.apps.destroy_all_children();
        const streams = this._control.get_streams().filter(stream => stream instanceof Gvc.MixerSinkInput && !stream.is_event_stream).slice(0, FEW);
        for (const stream of streams) {
            const picture = new St.Icon({gicon: stream.get_gicon(), fallback_icon_name: 'audio-x-generic-symbolic'});
            const each = fatSlider(stream.get_name(), picture, value => this._set(stream, value));
            each.put(Math.min(1, stream.volume / this._most));
            this.apps.add_child(row('sheen-quick-app', each, Object.assign(words('sheen-option-note', stream.get_name()), {y_align: CENTER})));
        }
        if (!streams.length)
            this.apps.add_child(words('sheen-option-note', 'No program makes a sound now.'));
    }
}

export const QuickPanel = GObject.registerClass(
class SheenQuickPanel extends St.BoxLayout {
    /** `now` tells what was done, `feed` and `moods` know Roost's modes. `settings` opens Sheen's own, and `close` closes the panel. */
    constructor({now, feed, moods, settings, close}) {
        super({style_class: 'sheen-quick', orientation: Clutter.Orientation.VERTICAL});
        const gnome = Main.panel.statusArea.quickSettings, sound = new Sound(this);
        const leave = then => () => {
            close();
            then();
        };

        const output = tile('Sound', () => (sound.apps.visible = output.checked = !sound.apps.visible), leave(() => openSystem('sound')));
        const showSound = () => output.say(sound.headphones ? 'audio-headphones-symbolic' : 'audio-speakers-symbolic', sound.name, sound.apps.visible);
        sound.changed = showSound;
        showSound();
        const modes = new ModePicker(feed, moods);
        modes.hide();
        const mode = this._mode(gnome, feed, modes);
        const bluetooth = gnome._bluetooth?.quickSettingsItems[0], devices = new Devices(this, bluetooth?._client, leave(() => openSystem('bluetooth')));
        this.add_child(row('sheen-quick-row',
            this._network(gnome, leave), this._mirror('Bluetooth', bluetooth, 'bluetooth-active-symbolic', () => (devices.actor.visible = !devices.actor.visible))));
        this.add_child(devices.actor);
        this.add_child(row('sheen-quick-row', output, mode));
        this.add_child(modes);

        const levels = column('sheen-quick-group', sound.actor), brightness = this._brightness();
        if (brightness)
            levels.add_child(brightness);
        this.add_child(levels);
        this.add_child(sound.apps);

        const look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const banners = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        const light = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.color'});
        const turn = (store, key) => () => store.set_boolean(key, !store.get_boolean(key));
        const quiet = act('Quiet', 'notifications-disabled-symbolic', turn(banners, 'show-banners'));
        const dark = act('Dark', 'weather-clear-night-symbolic', () => {
            const isDark = look.get_string('color-scheme') === 'prefer-dark';
            Main.layoutManager.screenTransition.run();
            look.set_string('color-scheme', isDark ? 'default' : 'prefer-dark');
        });
        const night = act('Night light', 'night-light-symbolic', turn(light, 'night-light-enabled'));
        const show = () => {
            quiet.checked = !banners.get_boolean('show-banners');
            dark.checked = look.get_string('color-scheme') === 'prefer-dark';
            night.checked = light.get_boolean('night-light-enabled');
        };
        for (const store of [look, banners, light])
            store.connectObject('changed', show, this);
        show();
        this.add_child(row('sheen-quick-row', quiet, dark, night));
        this.add_child(row('sheen-quick-row',
            act('Screenshot', 'screenshooter-symbolic', leave(() => Main.screenshotUI.open().catch(console.error))),
            act('Pick colour', 'color-select-symbolic', leave(() => pickColour(colour => {
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, colour);
                now.say(`Copied ${colour}`, 'The colour is on your clipboard');
            }))),
            act('Record', 'screencast-recorded-symbolic', leave(() => Main.screenshotUI.open(1).catch(console.error)))));
        const unseen = this._background(gnome, leave);
        if (unseen)
            this.add_child(unseen);
        this.add_child(this._foot(gnome, leave, settings));
    }

    /** One of GNOME's own switches, as `source`. */
    _mirror(name, source, iconName, more) {
        const button = tile(name, () => source?.emit('clicked', 1), more);
        const show = () => button.say(source?.icon_name || iconName, source ? source.subtitle || (source.checked ? 'On' : 'Off') : 'Not there', !!source?.checked);
        source?.connectObject('notify', show, this);
        show();
        button.reactive = !!source;
        return button;
    }

    _network(gnome, leave) {
        const {_wirelessToggle: wifi, _wiredToggle: wired} = gnome._network ?? {};
        const source = wifi?.visible || !wired?.visible ? wifi : wired;
        return this._mirror(source === wired && wired ? 'Network' : 'Wi-Fi', source, source === wired ? 'network-wired-symbolic' : 'network-wireless-symbolic',
            leave(() => openSystem(source === wired ? 'network' : 'wifi')));
    }

    /** Roost's modes where there is Roost, and else GNOME's power modes. */
    _mode(gnome, feed, picker) {
        const power = gnome._powerProfiles?.quickSettingsItems[0];
        const button = tile('Mode', () => {
            if (feed.roost?.modes.length)
                picker.visible = button.checked = !picker.visible;
            else
                power?.emit('clicked', 1);
        });
        const show = () => {
            const on = feed.roost?.modes.find(mode => mode.on);
            if (feed.roost?.modes.length)
                button.say('power-profile-performance-symbolic', on?.name ?? 'None', picker.visible);
            else
                button.say('power-profile-balanced-symbolic', power?.subtitle || 'Balanced', !!power?.checked);
        };
        feed.watch(this, true);
        this.connect('destroy', () => feed.watch(this, false));
        feed.connectObject('changed', (_feed, name) => name === 'roost' && show(), this);
        power?.connectObject('notify', show, this);
        show();
        return button;
    }

    _brightness() {
        const scale = Main.brightnessManager?.globalScale;
        if (!scale)
            return null;
        const made = fatSlider('Brightness', icon('display-brightness-symbolic'), value => (scale.value = value));
        scale.connectObject('notify::value', () => made.put(scale.value), this);
        made.put(scale.value);
        return made;
    }

    _background(gnome, leave) {
        const apps = (gnome._backgroundApps?.quickSettingsItems[0]?._proxy?.BackgroundApps ?? [])
            .map(each => Shell.AppSystem.get_default().lookup_app(`${each.app_id?.unpack?.() ?? each.app_id}.desktop`)).filter(Boolean).slice(0, FEW);
        if (!apps.length)
            return null;
        const label = words('sheen-option-note', 'In the background');
        label.set({x_expand: true, y_align: CENTER});
        return row('sheen-quick-unseen', label, ...apps.map(app => {
            const button = new St.Button({style_class: 'sheen-mini', can_focus: true, accessible_name: app.get_name(), child: app.create_icon_texture(24)});
            button.connect('clicked', leave(() => app.activate()));
            return button;
        }));
    }

    _foot(gnome, leave, settings) {
        const battery = gnome._system?._systemItem?.powerToggle, said = words('sheen-option-note');
        said.set({x_expand: true, y_align: CENTER});
        const show = () => (said.text = battery?.visible ? `Battery ${battery.title}` : 'Plugged in');
        battery?.connectObject('notify', show, this);
        show();
        const system = SystemActions.getDefault();
        return row('sheen-quick-foot', said,
            iconButton('system-lock-screen-symbolic', 'Lock', leave(() => system.activateAction('lock-screen'))),
            iconButton('emblem-system-symbolic', 'Settings', leave(settings)),
            iconButton('system-shutdown-symbolic', 'Power off', leave(() => system.activateAction('power-off'))));
    }
});
