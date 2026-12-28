/**
 * Headphones and speakers over Bluetooth: when they connect, and when their battery is low.
 */
import GnomeBluetooth from 'gi://GnomeBluetooth?version=3.0';

const {Type} = GnomeBluetooth;
const HEARD = [Type.HEADSET, Type.HEADPHONES, Type.SPEAKERS, Type.OTHER_AUDIO];
/** From here on the battery is low, in per cent. */
export const LOW = 20;

export class Headphones {
    /** `told` gets {name, battery, low}. The battery is a function that gives per cent, or null when it is not known. */
    constructor(told, client = new GnomeBluetooth.Client()) {
        this._told = told;
        this._client = client;
        this._devices = new Map();
        client.connectObject('device-added', (_client, device) => this._follow(device),
            'device-removed', (_client, path) => this._forget(path), this);
        const all = client.get_devices();
        for (let i = 0; i < all.get_n_items(); i++)
            this._follow(all.get_item(i));
    }

    destroy() {
        this._client.disconnectObject(this);
        [...this._devices.keys()].forEach(path => this._forget(path));
    }

    _follow(device) {
        const path = device.get_object_path();
        if (this._devices.has(path) || !HEARD.includes(device.type))
            return;
        // What is connected already is no news.
        this._devices.set(path, {device, low: false});
        const battery = () => device.battery_percentage > 0 ? Math.round(device.battery_percentage) : null;
        const say = low => this._told({name: device.alias || device.name || 'Headphones', battery, low});
        device.connectObject('notify::connected', () => {
            this._devices.get(path).low = false;
            if (device.connected)
                say(false);
        }, 'notify::battery-percentage', () => {
            const state = this._devices.get(path), low = device.connected && battery() !== null && battery() <= LOW;
            if (low && !state.low)
                say(true);
            state.low = low;
        }, this);
    }

    _forget(path) {
        this._devices.get(path)?.device.disconnectObject(this);
        this._devices.delete(path);
    }
}
