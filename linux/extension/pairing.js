/**
 * Letting this dock in at a Starling: with one press on this computer, or with a link from another one.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {field} from './controls.js';
import {pill, trouble} from './parts.js';

export const Pairing = GObject.registerClass(
class SheenPairing extends St.BoxLayout {
    constructor(feed) {
        super({style_class: 'sheen-pairing', orientation: Clutter.Orientation.VERTICAL});
        const wrong = trouble();
        const pair = link => {
            wrong.say('');
            this._button.reactive = false;
            feed.ask({ask: 'pair', link});
        };
        this._button = pill('Pair with Starling', () => pair(''), 'go');
        this._button.x_align = Clutter.ActorAlign.START;
        this._entry = field('Or a link from “starlingd pair”', 'insert-link-symbolic', pair);
        [this._button, this._entry, wrong].forEach(part => this.add_child(part));
        feed.connectObject('changed', (_feed, name) => name === 'starling' && (this._button.reactive = true),
            'failed', (_feed, ask, text) => {
                if (ask !== 'pair')
                    return;
                this._button.reactive = true;
                wrong.say(text);
            }, this);
    }
});
