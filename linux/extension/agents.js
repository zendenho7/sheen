/**
 * The agents: who needs a person, who works, and saying yes or no without leaving what one does.
 *
 * Nothing is allowed here that can't be read here: a question that is too long, or not a yes or no,
 * is answered in Starling. Also pairs the dock with Starling, since this is the first tile it brings.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {agentWords, canAllow, lengthText} from './figures.js';
import {LiveTile, column, heading, pill, row, trouble, words} from './parts.js';

/** After a question came or moved, presses count only from here on, in microseconds: they were meant for another. */
export const SETTLES = 400000;
const FLOCK = [[4, 4], [21, 4], [4, 21], [21, 21]];

export const AgentsTile = GObject.registerClass(
class SheenAgentsTile extends LiveTile {
    constructor(feed) {
        const flock = new St.Widget({
            layout_manager: new Clutter.FixedLayout(), width: 36, height: 36, y_align: Clutter.ActorAlign.CENTER,
        });
        super('sheen-agents-tile', 'Agents', flock);
        this._dots = FLOCK.map(([x, y]) => {
            const dot = new St.Widget({style_class: 'sheen-mark', x, y});
            flock.add_child(dot);
            return dot;
        });
        feed.connectObject('changed', (_feed, name) => name === 'starling' && this._show(feed.starling), this);
        this._show(feed.starling);
    }

    _show(starling) {
        this.visible = !!starling && starling.link !== 'connecting';
        const agents = starling?.agents ?? [];
        this._dots.forEach((dot, i) => (dot.style_class = `sheen-mark ${agents[i]?.doing ?? ''}`));
        if (starling?.link === 'unpaired')
            this.say('Agents', 'Pair with Starling');
        else if (starling?.link === 'away')
            this.say('Agents', 'Starling is away');
        else if (starling)
            this.say(...agentWords(starling));
    }
});

/**
 * The buttons that answer an agent's question. `open` shows it in Starling. `ready` is asked at each answer,
 * which is sent only when it returns true.
 */
export function answerKeys(feed, {id: agent, question}, open, ready) {
    const {request, generation} = question;
    const answer = yes => () => ready() && feed.ask({ask: 'answer', agent, request, generation, yes});
    if (canAllow(question))
        return [pill('Allow', answer(true), 'ask'), pill('Deny', answer(false))];
    const keys = [pill(question.yes_or_no ? 'Read it in Starling' : 'Answer in Starling', open, 'ask')];
    if (question.yes_or_no)
        keys.push(pill('Deny', answer(false)));
    return keys;
}

/** As much of a question as is shown here. */
export function questionText({text}) {
    return text.split('\n').slice(0, 12).join('\n').slice(0, 600);
}

export const AgentsPanel = GObject.registerClass(
class SheenAgentsPanel extends St.BoxLayout {
    /** `close` closes the panel. */
    constructor(feed, close) {
        super({style_class: 'sheen-agents', orientation: Clutter.Orientation.VERTICAL});
        this._feed = feed;
        this._open = agent => {
            feed.ask({ask: 'open', agent});
            close();
        };
        this._rows = new Map();
        this._list = column('sheen-list');
        this._scroll = new St.ScrollView({
            style_class: 'sheen-scroll', child: this._list,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true,
        });
        this._quiet = words('sheen-quiet', '', true);
        this._pairing = this._makePairing();
        this._trouble = trouble();
        this._head = heading('Agents', pill('Open Starling', () => this._open('')));
        [this._head, this._scroll, this._quiet, this._pairing, this._trouble].forEach(part => this.add_child(part));

        feed.connectObject(
            'changed', (_feed, name) => name === 'starling' && this._show(),
            'failed', (_feed, ask, text) => ['answer', 'open', 'pair'].includes(ask) && this._fail(text), this);
        this._show();
        this._clock = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => {
            this._rows.forEach(each => each.tick());
            return GLib.SOURCE_CONTINUE;
        });
        this.connect('destroy', () => GLib.source_remove(this._clock));
    }

    _makePairing() {
        const pair = link => {
            this._trouble.say('');
            this._pairButton.reactive = false;
            this._feed.ask({ask: 'pair', link});
        };
        this._pairButton = pill('Pair with Starling', () => pair(''), 'go');
        this._pairButton.x_align = Clutter.ActorAlign.START;
        const entry = new St.Entry({style_class: 'sheen-entry', hint_text: 'Or a link from “starlingd pair”', can_focus: true});
        entry.clutter_text.connect('activate', () => entry.text.trim() && pair(entry.text));
        return column('sheen-pairing',
            words('sheen-quiet', 'See who works and who needs you, and say yes or no from here. ' +
                'Starling lists this dock under Devices, where you can remove it again.', true),
            this._pairButton, entry);
    }

    _fail(text) {
        this._trouble.say(text);
        this._pairButton.reactive = true;
        this._rows.forEach(each => each.wake());
    }

    _show() {
        const starling = this._feed.starling;
        const agents = starling?.agents ?? [];
        this._pairing.visible = starling?.link === 'unpaired';
        this._head.get_last_child().visible = starling?.link === 'up';
        this._scroll.visible = agents.length > 0;
        this._quiet.visible = !this._pairing.visible && !agents.length;
        this._quiet.text = starling?.link === 'up' ? 'No agent works now, and nothing waits for you.'
            : 'Starling doesn’t answer. The dock goes on trying.';
        if (!this._pairing.visible)
            this._pairButton.reactive = true;
        const order = agents.filter(agent => agent.question).map(agent => agent.id + agent.question.request).join();
        if (order !== this._order)
            this._moved = GLib.get_monotonic_time();
        this._order = order;

        // A row is made anew only when what it says has changed, so a press is never lost to a redraw.
        const kept = this._rows;
        this._rows = new Map();
        agents.forEach((agent, index) => {
            const says = JSON.stringify(agent);
            let each = kept.get(agent.id);
            if (each?.says !== says) {
                each?.actor.destroy();
                each = this._makeRow(agent, says);
                this._list.add_child(each.actor);
                this._trouble.say('');
            }
            kept.delete(agent.id);
            this._rows.set(agent.id, each);
            this._list.set_child_at_index(each.actor, index);
        });
        kept.forEach(each => each.actor.destroy());
    }

    _makeRow(agent, says) {
        const when = words('sheen-when');
        when.y_align = Clutter.ActorAlign.CENTER;
        const lines = column('', words('sheen-agent-title', agent.title),
            words('sheen-agent-note', [agent.project, agent.note].filter(Boolean).join('  ·  ')));
        lines.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const mark = new St.Widget({style_class: `sheen-mark ${agent.doing}`, y_align: Clutter.ActorAlign.CENTER});
        const line = new St.Button({
            style_class: 'sheen-agent-line', can_focus: true, x_expand: true, child: row('', mark, lines, when),
            accessible_name: `Open ${agent.title} in Starling`,
        });
        line.child.x_expand = true;
        line.connect('clicked', () => this._open(agent.id));
        const actor = column(`sheen-agent ${agent.doing}`, line);
        const tick = () => (when.text = agent.since ? lengthText(Date.now() - agent.since) : '');
        tick();
        let buttons = [];
        if (agent.question) {
            buttons = this._makeButtons(agent);
            actor.add_child(words('sheen-question', questionText(agent.question), true));
            const keys = row('sheen-answers', ...buttons);
            actor.add_child(keys);
        }
        return {says, actor, tick, wake: () => buttons.forEach(button => (button.reactive = true))};
    }

    _makeButtons(agent) {
        const buttons = answerKeys(this._feed, agent, () => this._open(agent.id), () => {
            if (GLib.get_monotonic_time() - this._moved < SETTLES)
                return false;
            buttons.forEach(button => (button.reactive = false));
            this._trouble.say('');
            return true;
        });
        return buttons;
    }
});
