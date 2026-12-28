/**
 * The models Perch Studios runs on this computer: how fast they write, and what they take of the card.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {option, toggle} from './controls.js';
import {gigabytes} from './figures.js';
import {Columns, LiveTile, Ring, column, heading, measure, pill, row, trouble, words} from './parts.js';

const STATES = {off: 'Stopped', starting: 'Loading', ready: 'Ready', stopping: 'Stopping', failed: 'Did not start'};
const PLACES = 60;

export const ModelTile = GObject.registerClass(
class SheenModelTile extends LiveTile {
    constructor(feed) {
        const ring = new Ring();
        super('sheen-model-tile', 'Local model', ring);
        this._ring = ring;
        feed.connectObject('changed', (_feed, name) => name === 'perch' && this._show(feed.perch), this);
        this._show(feed.perch);
    }

    _show(perch) {
        const model = perch?.models.find(each => each.state !== 'off') ?? perch?.models[0];
        this.visible = perch?.link === 'up' && !!model;
        if (!this.visible)
            return;
        const [card] = perch.cards;
        this._ring.show_part(card ? card.used / card.total : 0);
        this.say(perch.speed > 0 ? `${perch.speed} tok/s` : STATES[model.state], model.name);
    }
});

export const ModelPanel = GObject.registerClass(
class SheenModelPanel extends St.BoxLayout {
    constructor(feed, _close, settings) {
        super({style_class: 'sheen-usage', orientation: Clutter.Orientation.VERTICAL});
        this._feed = feed;
        this._speed = words('sheen-figure');
        const unit = words('sheen-unit', 'tokens a second');
        unit.y_align = Clutter.ActorAlign.END;
        this._chart = new Columns(PLACES);
        this._models = column('sheen-served');
        this._cards = column('sheen-cards');
        this._trouble = trouble();
        const awake = option('Stay awake while a model runs', '', toggle('Stay awake while a model runs', settings.get('awake'), on => settings.set('awake', on)));
        [heading('Models on this computer'), this._models, row('sheen-rate', this._speed, unit), this._chart, this._cards, awake, this._trouble]
            .forEach(part => this.add_child(part));
        feed.connectObject(
            'changed', (_feed, name) => name === 'perch' && this._show(),
            'failed', (_feed, ask, text) => {
                if (ask !== 'serve')
                    return;
                this._trouble.say(text);
                this._shown = null;
                this._show();
            }, this);
        this._show();
    }

    _show() {
        const {models = [], cards = [], speed = 0} = this._feed.perch ?? {};
        this._speed.text = String(speed);
        const {speeds} = this._feed;
        this._chart.show_values([...Array(Math.max(0, PLACES - speeds.length)).fill(0), ...speeds]);
        // Speeds change each second; the buttons must not be made anew under the pointer for that.
        const shown = JSON.stringify(models);
        if (shown !== this._shown) {
            this._shown = shown;
            this._models.destroy_all_children();
            models.forEach(model => this._models.add_child(this._makeModel(model)));
        }
        this._cards.destroy_all_children();
        for (const card of cards) {
            const each = measure(card.name);
            const more = [card.celsius !== null && `${card.celsius} °C`, card.watts !== null && `${card.watts} W`].filter(Boolean);
            each.show([`${gigabytes(card.used)} of ${gigabytes(card.total)} GB`, ...more].join(', '), card.used / card.total);
            this._cards.add_child(each.actor);
        }
    }

    _makeModel(model) {
        const runs = ['ready', 'starting'].includes(model.state);
        const lines = column('', words('sheen-agent-title', model.name),
            words('sheen-agent-note', model.answering ? 'Answering' : STATES[model.state]));
        lines.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const button = pill(runs ? 'Stop' : 'Start', () => {
            button.reactive = false;
            this._trouble.say('');
            this._feed.ask({ask: 'serve', model: model.id, on: !runs});
        }, runs ? '' : 'go');
        button.reactive = model.state !== 'stopping';
        return row('sheen-model', lines, button);
    }
});
