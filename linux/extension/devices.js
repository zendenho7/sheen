/**
 * The paired Bluetooth devices in the quick settings, to connect and to let go.
 *
 * It is what GNOME's own menu lists, asked through the same client, so both always say the same. Start at `Devices`.
 */
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {column, row, words} from './parts.js';

const MOST = 8;

export class Devices {
    /** `owner` is the panel it stands in. `client` is that of GNOME's switch, or nothing. `settings` opens GNOME's page. */
    constructor(owner, client, settings) {
        this._client = client;
        this._settings = settings;
        /** By the path of a device: whether it was asked to connect, and whether that is still going on. */
        this._asked = new Map();
        this.actor = column('sheen-quick-group');
        this.actor.hide();
        client?.connectObject('devices-changed', () => this._list(), owner);
        owner.connect('destroy', () => (this.actor = null));
        this._list();
    }

    _list() {
        this.actor.destroy_all_children();
        const known = [...this._client?.getDevices() ?? []].filter(device => device.connectable)
            .sort((a, b) => b.connected - a.connected || a.alias.localeCompare(b.alias));
        known.slice(0, MOST).forEach(device => this.actor.add_child(this._row(device)));
        if (!known.length)
            this.actor.add_child(words('sheen-option-note', this._client?.active ? 'No paired devices' : 'Bluetooth is off'));
        this.actor.add_child(this._button('Bluetooth settings', 'emblem-system-symbolic', '', this._settings));
    }

    _row(device) {
        const asked = this._asked.get(device.get_object_path()), {connected, alias} = device;
        let said = connected ? 'Connected' : 'Paired';
        if (asked?.going)
            said = asked.connect ? 'Connecting…' : 'Disconnecting…';
        else if (asked && asked.connect !== connected)
            said = asked.connect ? 'Could not connect' : 'Could not disconnect';
        if (connected && device.battery_percentage > 0)
            said += ` · ${Math.round(device.battery_percentage)}%`;
        const button = this._button(alias, device.icon || 'bluetooth-active-symbolic', said, () => this._press(device));
        button.accessible_name = `${connected ? 'Disconnect' : 'Connect'} ${alias}`;
        button.checked = connected;
        return button;
    }

    _button(name, iconName, said, pressed) {
        const lines = column('', words('sheen-option-title', name), ...said ? [words('sheen-option-note', said)] : []);
        lines.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const child = row('', new St.Icon({icon_name: iconName, y_align: Clutter.ActorAlign.CENTER}), lines);
        child.x_expand = true;
        const button = new St.Button({style_class: 'sheen-quick-device', can_focus: true, x_expand: true, accessible_name: name, child});
        button.connect('clicked', pressed);
        return button;
    }

    async _press(device) {
        const path = device.get_object_path();
        if (this._asked.get(path)?.going)
            return;
        const asked = {connect: !device.connected, going: true};
        this._asked.set(path, asked);
        this._list();
        // It says itself why it could not; what counts here is how the device stands afterwards.
        await this._client.toggleDevice(device);
        asked.going = false;
        if (this.actor)
            this._list();
    }
}
