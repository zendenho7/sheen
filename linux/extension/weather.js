/**
 * The weather in the town that was chosen, from Open-Meteo. Without a town nothing is asked.
 *
 * It is asked only when somebody looks, and not more often than each half hour. Emits `changed`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import {sky, towns} from './skies.js';

const OLD = 30 * 60000;
const WITHIN = 10;
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const TOWNS = 'https://geocoding-api.open-meteo.com/v1/search';

export class Weather extends EventEmitter {
    constructor(settings) {
        super();
        this._settings = settings;
        this._gone = new Gio.Cancellable();
        this._at = 0;
        /** {degrees, words, icon}, or null while it is not known. */
        this.now = null;
        settings.connectObject('changed', (_settings, name) => {
            if (name !== 'town' && name !== 'unit')
                return;
            this._at = 0;
            this.now = null;
            this.emit('changed');
            this.look();
        }, this);
    }

    destroy() {
        this._gone.cancel();
        this._settings.disconnectObject(this);
        this.disconnectAll();
    }

    /** To be called when somebody can see it. */
    look() {
        const town = this._settings.get('town');
        if (!town || Date.now() - this._at < OLD)
            return;
        this._at = Date.now();
        this._ask(FORECAST, {
            latitude: town.latitude.toFixed(3), longitude: town.longitude.toFixed(3), timezone: 'auto', forecast_hours: '12',
            current: 'temperature_2m,weather_code,is_day', hourly: 'precipitation_probability',
            temperature_unit: this._settings.get('unit').toLowerCase(),
        }).then(said => {
            this.now = sky(said);
            this.emit('changed');
        }).catch(error => {
            // Asked again the next time somebody looks.
            this._at = 0;
            if (!this._gone.is_cancelled())
                console.warn(`Sheen: no weather: ${error.message}`);
        });
    }

    /** The towns with this name. Fails when Open-Meteo can't be reached. */
    async find(name) {
        return towns(await this._ask(TOWNS, {name, count: '5', language: 'en'}));
    }

    _ask(address, values) {
        this._session ??= new Soup.Session({timeout: WITHIN, user_agent: 'Sheen'});
        const query = Object.entries(values).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
        const message = Soup.Message.new('GET', `${address}?${query}`);
        return new Promise((resolve, reject) => {
            this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._gone, (session, result) => {
                try {
                    const bytes = session.send_and_read_finish(result);
                    if (message.status_code !== 200)
                        throw new Error(`Open-Meteo said ${message.status_code}`);
                    resolve(JSON.parse(new TextDecoder().decode(bytes.toArray())));
                } catch (error) {
                    reject(error);
                }
            });
        });
    }
}
