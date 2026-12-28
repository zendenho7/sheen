/**
 * The first run: what this is, how it should look, and the pairing with Starling. Start at `HelloPanel`.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {Pairing} from './pairing.js';
import {column, pill, row, words} from './parts.js';
import {accents, themes} from './themes.js';

const CENTER = Clutter.ActorAlign.CENTER;
const STEPS = 3;

function point(icon, text) {
    const line = words('sheen-option-title', text, true);
    line.set({x_expand: true, y_align: CENTER});
    return row('sheen-point', new St.Icon({icon_name: icon, y_align: CENTER}), line);
}

export const HelloPanel = GObject.registerClass(
class SheenHelloPanel extends St.BoxLayout {
    /** `folder` has the pictures. `close` closes the panel. */
    constructor({settings, feed, folder}, close) {
        super({style_class: 'sheen-hello', orientation: Clutter.Orientation.VERTICAL});
        Object.assign(this, {_settings: settings, _feed: feed, _folder: folder, _close: close});
        this._body = column('sheen-hello-body');
        this._body.y_expand = true;
        this._dots = [...Array(STEPS)].map(() => new St.Widget({style_class: 'sheen-step', y_align: CENTER}));
        this._back = pill('Back', () => this._turn(this._step - 1));
        this._next = pill('Continue', () => this._step === STEPS - 1 ? close() : this._turn(this._step + 1), 'go');
        const dots = row('sheen-steps', ...this._dots);
        dots.set({x_expand: true, y_align: CENTER});
        this.add_child(this._body);
        this.add_child(row('sheen-hello-foot', dots, this._back, this._next));
        feed.connectObject('changed', (_feed, name) => name === 'starling' && this._step === STEPS - 1 && this._pair(), this);
        this._turn(0);
    }

    _turn(step) {
        this._step = step;
        this._dots.forEach((dot, i) => (dot.style_class = `sheen-step ${i === step ? 'on' : ''}`));
        this._back.visible = step > 0;
        this._next.label = 'Continue';
        this._body.destroy_all_children();
        [() => this._about(), () => this._look(), () => this._pair()][step]();
    }

    _say(...parts) {
        this._body.destroy_all_children();
        parts.forEach(part => this._body.add_child(part));
    }

    _about() {
        this._say(new St.Widget({style_class: 'sheen-mark-large', x_align: Clutter.ActorAlign.START, style: `background-image: url("file://${this._folder}/icons/sheen.svg");`}),
            words('sheen-hello-title', 'This is Sheen'),
            words('sheen-hello-text', 'An island and a dock in place of Ubuntu’s bar and dock. To go back at once, type sheen off in a terminal.', true),
            point('go-bottom-symbolic', 'Push the lower edge of the screen to call the dock'),
            point('go-top-symbolic', 'Push the upper edge to call the island, and press it to open it'),
            point('system-search-symbolic', this._settings.get('keySuper') ? 'Press Super to start or find anything' : 'Press Super and Space to find anything'),
            point('security-high-symbolic', 'No account and no tracking'));
    }

    _look() {
        this._say(words('sheen-hello-title', 'How should it look?'), words('sheen-hello-text', 'You can change this and much more under Settings.', true), themes(),
            row('sheen-point', accents(this._settings)));
    }

    _pair() {
        const {link, machine} = this._feed.starling ?? {}, paired = link === 'up' || link === 'away';
        // News comes while somebody types a link, which must stay.
        if (this._shown === paired && this._body.get_children().includes(this._pairing))
            return;
        this._shown = paired;
        this._next.label = paired ? 'Done' : 'Not now';
        this._pairing = paired ? new St.Icon({style_class: 'sheen-okay', icon_name: 'object-select-symbolic', x_align: Clutter.ActorAlign.START}) : new Pairing(this._feed);
        this._say(words('sheen-hello-title', 'Pair with Starling'), words('sheen-hello-text', paired
            ? `Paired with ${machine || 'Starling'}. Your agents are in the dock.`
            : 'See your agents in the dock and answer them there. For a Starling on another computer, run “starlingd pair” there and paste its link.', true), this._pairing);
    }
});
