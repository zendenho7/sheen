/**
 * What is left of the accounts, and what went through Starling's proxy today. A ring or a line shows
 * what is left, as the words beside it do.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {NEARLY, amount, lengthText, money, tightest} from './figures.js';
import {Columns, LiveTile, Ring, column, heading, measure, row, words} from './parts.js';

export const UsageTile = GObject.registerClass(
class SheenUsageTile extends LiveTile {
    constructor(feed) {
        const ring = new Ring();
        super('sheen-usage-tile', 'Limits', ring);
        this._ring = ring;
        feed.connectObject('changed', (_feed, name) => name === 'starling' && this._show(feed.starling), this);
        this._show(feed.starling);
    }

    _show(starling) {
        const tight = tightest(starling?.limits ?? []);
        this.visible = starling?.link === 'up' && !!(tight || starling.today);
        if (!this.visible)
            return;
        this._ring.show_part(tight ? 1 - tight.window.used / 100 : 0, tight?.window.used >= NEARLY);
        if (tight)
            this.say(`${Math.round(100 - tight.window.used)}% left`, `${tight.account.name}, ${tight.window.name.toLowerCase()}`);
        else
            this.say(amount(starling.today.tokens ?? 0), 'tokens today');
    }
});

export const UsagePanel = GObject.registerClass(
class SheenUsagePanel extends St.BoxLayout {
    constructor(feed) {
        super({style_class: 'sheen-usage', orientation: Clutter.Orientation.VERTICAL});
        this._feed = feed;
        this.add_child(heading('Today'));
        this._tokens = words('sheen-figure');
        const unit = words('sheen-unit', 'tokens');
        this._cost = words('sheen-unit');
        [unit, this._cost].forEach(label => (label.y_align = Clutter.ActorAlign.END));
        unit.x_expand = true;
        this.add_child(row('sheen-rate', this._tokens, unit, this._cost));
        this._hours = new Columns(24);
        this.add_child(this._hours);
        this._models = column('sheen-models');
        this.add_child(this._models);
        this._limitsHead = heading('Left of your accounts');
        this._limits = column('sheen-limits');
        this.add_child(this._limitsHead);
        this.add_child(this._limits);
        feed.connectObject('changed', (_feed, name) => name === 'starling' && this._show(), this);
        this._show();
    }

    _show() {
        const {today, limits = []} = this._feed.starling ?? {};
        this._tokens.text = amount(today?.tokens ?? 0);
        const requests = `${(today?.requests ?? 0).toLocaleString('en-US')} ${today?.requests === 1 ? 'request' : 'requests'}`;
        this._cost.text = typeof today?.dollars === 'number' ? `${requests}, worth ${money(today.dollars)}` : requests;
        this._hours.show_values(today?.hours ?? []);
        this._models.destroy_all_children();
        for (const model of today?.models ?? []) {
            const name = words('sheen-measure-name', model.name);
            name.x_expand = true;
            this._models.add_child(row('', name, words('sheen-measure-said', amount(model.tokens))));
        }
        this._limitsHead.visible = limits.length > 0;
        this._limits.destroy_all_children();
        limits.forEach(account => this._limits.add_child(this._makeAccount(account)));
    }

    _makeAccount(account) {
        const name = words('sheen-agent-title', account.name);
        name.x_expand = true;
        const service = words('sheen-when', account.trouble || account.service);
        service.y_align = Clutter.ActorAlign.CENTER;
        const actor = column('sheen-account', row('', name, service));
        for (const window of account.windows) {
            const each = measure(window.name);
            const left = window.used === null ? 'Not known' : `${Math.round(100 - window.used)}% left`;
            const again = window.resets ? `, resets in ${lengthText(window.resets - Date.now()).replace('now', 'a moment')}` : '';
            each.show(left + again, window.used === null ? 0 : 1 - window.used / 100, window.used >= NEARLY);
            actor.add_child(each.actor);
        }
        return actor;
    }
});
