/**
 * What the island looks like for each thing it tells: small, and grown when it is pressed.
 *
 * A face is an actor with `refresh()`, which shows what is true now without being made anew, so a press is never
 * lost to news. Which face is shown is the island's business. Start at `makeFace`.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {SETTLES, answerKeys, questionText} from './agents.js';
import {lengthText} from './figures.js';
import {clockLeft, codeIn} from './moments.js';
import {iconButton, showCover} from './musicTile.js';
import {Meter, Ring, column, pill, row, trouble, words} from './parts.js';

const CENTER = Clutter.ActorAlign.CENTER;
/** Minutes of the timer that is one press away, and how many a press adds. */
const FOCUS = 25;
const MORE = 5;

const middle = actor => Object.assign(actor, {y_align: CENTER});
const picture = icon => middle(new St.Icon({style_class: 'sheen-isle-icon', ...typeof icon === 'string' ? {icon_name: icon} : {gicon: icon}}));
const mark = doing => middle(new St.Widget({style_class: `sheen-mark ${doing}`}));
const text = (style = 'sheen-isle-text', said = '') => middle(words(style, said));
const face = (actor, refresh = () => {}) => {
    actor.refresh = refresh;
    refresh();
    return actor;
};

/** Two lines, one above the other. */
function lines() {
    const title = words('sheen-isle-text'), note = words('sheen-isle-note');
    const actor = middle(column('sheen-isle-lines', title, note));
    actor.x_expand = true;
    return {actor, say(first, second) {
        title.text = first;
        note.text = second;
        note.visible = !!second;
    }};
}

/** A place whose content is made anew only when `key` differs. */
function changing(holder) {
    let shown;
    return (key, make) => {
        if (key === shown)
            return;
        shown = key;
        holder.destroy_all_children();
        make().forEach(child => holder.add_child(child));
    };
}

const plain = message => {
    const body = (message.body ?? '').replace(/\s+/g, ' ').trim();
    return message.useBodyMarkup ? body.replace(/<[^>]*>/g, '')
        .replace(/&(lt|gt|quot|apos|amp);/g, (_all, name) => ({lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&'})[name]) : body;
};
const agentCount = (n, one, many) => n === 1 ? one : `${n} ${many}`;

const SMALL = {
    rest({now}) {
        const time = text('sheen-isle-time');
        return face(row('sheen-isle-row', time), () => (time.text = now.time));
    },
    ask({now}) {
        const title = text(), note = text('sheen-isle-note');
        return face(row('sheen-isle-row', mark('asking'), title, note), () => {
            const [first, ...others] = now.asking;
            title.text = others.length ? `${others.length + 1} agents` : first?.title ?? '';
            note.text = others.length ? 'need you' : 'needs you';
        });
    },
    use({now}) {
        const dot = mark('live'), title = text();
        return face(row('sheen-isle-row', dot, title), () => {
            const {using} = now;
            title.text = using.length > 1 ? using.map(each => each.name.split(' ')[0]).join(', ') : using[0]?.name ?? '';
            dot.style_class = `sheen-mark ${using.some(each => !each.quiet) ? 'live' : ''}`;
        });
    },
    timer({now}) {
        const ring = new Ring(), left = text('sheen-isle-time');
        return face(row('sheen-isle-row', middle(ring), left), () => showTimer(now, ring, left));
    },
    over({now}) {
        const said = lines();
        said.say('Time’s up', now.timer?.name ?? '');
        return face(row('sheen-isle-row tall', picture('alarm-symbolic'), said.actor,
            pill(`+${MORE} min`, () => now.moreTimer(MORE)), pill('Done', () => now.stopTimer(), 'go')));
    },
    music({now}) {
        const cover = middle(new St.Widget({style_class: 'sheen-isle-cover'})), title = text(), note = text('sheen-isle-note');
        return face(row('sheen-isle-row', cover, title, note), () => {
            const {player, cover: art} = now.song;
            title.text = player?.track.title || 'Music';
            note.text = player?.track.artist ?? '';
            note.visible = !!note.text;
            showCover(cover, art?.path);
        });
    },
    working({now}) {
        const title = text();
        return face(row('sheen-isle-row', mark('working'), title),
            () => (title.text = agentCount(now.working.length, '1 agent at work', 'agents at work')));
    },
    level({now}) {
        const holder = row('sheen-isle-row'), put = changing(holder);
        const meter = new Meter(), label = text();
        const slot = row('sheen-isle-level', meter);
        return face(holder, () => {
            const {level} = now;
            if (!level)
                return;
            put(`${level.icon?.to_string()} ${level.part === null}`, () => {
                for (const kept of [slot, label])
                    kept.get_parent()?.remove_child(kept);
                return [level.icon && picture(level.icon), level.part === null ? label : slot].filter(Boolean);
            });
            label.text = level.label;
            meter.show_part(level.part ?? 0);
        });
    },
    limit({now}) {
        const ring = new Ring(), said = lines();
        return face(row('sheen-isle-row tall', middle(ring), said.actor), () => {
            if (!now.limit)
                return;
            const {account, window} = now.limit, left = Math.max(0, 100 - Math.round(window.used));
            ring.show_part(left / 100, true);
            said.say(left ? `${account.name} is nearly used up` : `${account.name} is used up`,
                [`${left}% of ${window.name === 'Week' ? 'the week' : window.name} left`,
                    window.resets && `back in ${lengthText(window.resets - Date.now())}`].filter(Boolean).join(', '));
        });
    },
    message({now}) {
        const {message} = now, said = lines(), body = plain(message);
        const code = codeIn(`${message.title}\n${body}`);
        said.say(message.title || message.source.title, code ? 'A code to log in' : body);
        const parts = [picture(message.gicon ?? message.source.icon ?? 'dialog-information-symbolic'), said.actor];
        if (code) {
            parts.push(middle(new St.Label({style_class: 'sheen-isle-code', text: code})), pill('Copy', () => {
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, code);
                now.dismiss();
            }, 'go'));
        } else {
            message.actions.slice(0, 2).forEach(action => parts.push(pill(action.label, () => action.activate())));
        }
        parts.push(iconButton('window-close-symbolic', 'Dismiss', () => now.dismiss(), 'sheen-mini'));
        return face(row('sheen-isle-row tall news', ...parts));
    },
};

function showTimer({timer}, ring, left) {
    if (!timer)
        return;
    const rest = timer.ends - Date.now();
    ring.show_part(rest / timer.all);
    left.text = clockLeft(rest);
}

const BIG = {
    rest({now, menu, search}) {
        const time = words('sheen-isle-clock'), date = text('sheen-isle-note');
        date.x_expand = true;
        const door = (icon, name, go) => {
            const label = words('sheen-door-name', name);
            const button = new St.Button({
                style_class: 'sheen-door', can_focus: true, x_expand: true,
                child: column('', new St.Icon({icon_name: icon, x_align: CENTER}), Object.assign(label, {x_align: CENTER})),
            });
            button.connect('clicked', go);
            return Object.assign(button, {label_actor: label, say: said => (label.text = said)});
        };
        const today = door('x-office-calendar-symbolic', 'Today', () => menu('dateMenu'));
        return face(column('sheen-isle-big rest', row('sheen-isle-head', time, date), row('sheen-doors',
            door('system-search-symbolic', 'Search', search), today,
            door('emblem-system-symbolic', 'Settings', () => menu('quickSettings')),
            door('alarm-symbolic', `${FOCUS} min`, () => now.startTimer(FOCUS, 'Focus')))), () => {
            time.text = now.time;
            date.text = GLib.DateTime.new_now_local().format('%A, %-d %B');
            const waiting = Main.messageTray.getSources().reduce((sum, source) => sum + source.count, 0);
            today.say(waiting ? `Today, ${waiting} new` : 'Today');
        });
    },
    ask({now, open}) {
        const holder = column('sheen-isle-big ask'), put = changing(holder);
        return face(holder, () => {
            const [agent] = now.asking;
            if (!agent)
                return;
            put(JSON.stringify([agent.id, agent.title, agent.question, now.asking.length]), () => {
                const since = GLib.get_monotonic_time(), said = lines(), wrong = trouble();
                const others = now.asking.length - 1;
                said.say(agent.title, [agent.project, others && `${others} more after this`].filter(Boolean).join('  ·  '));
                const keys = answerKeys(now.feed, agent, () => open(agent.id), () => {
                    if (GLib.get_monotonic_time() - since < SETTLES)
                        return false;
                    keys.forEach(key => (key.reactive = false));
                    wrong.say('');
                    return true;
                });
                holder.failed = why => {
                    wrong.say(why);
                    keys.forEach(key => (key.reactive = true));
                };
                return [row('sheen-isle-head', mark('asking'), said.actor),
                    words('sheen-question', questionText(agent.question), true), row('sheen-answers', ...keys), wrong];
            });
        });
    },
    use({now}) {
        const holder = column('sheen-isle-big list'), put = changing(holder);
        return face(holder, () => {
            const {using} = now;
            put(JSON.stringify(using), () => using.map(({name, icon, stop}, index) => {
                const label = text('sheen-isle-text', name);
                label.x_expand = true;
                return row('sheen-isle-head', picture(icon), label,
                    ...stop ? [pill(stop.text, () => now.using[index]?.stop?.act())] : []);
            }));
        });
    },
    timer({now}) {
        const ring = new Ring(), left = words('sheen-isle-clock'), name = text('sheen-isle-note', now.timer?.name ?? '');
        name.x_expand = true;
        return face(column('sheen-isle-big', row('sheen-isle-head', middle(ring), left, name,
            pill(`+${MORE} min`, () => now.moreTimer(MORE)), pill('Stop', () => now.stopTimer()))), () => showTimer(now, ring, left));
    },
    music({now}) {
        const {media} = now.song, said = lines(), cover = new St.Widget({style_class: 'sheen-isle-art'});
        const play = iconButton('media-playback-pause-symbolic', 'Play or pause', () => media.playPause());
        return face(column('sheen-isle-big', row('sheen-isle-head', cover, said.actor,
            iconButton('media-skip-backward-symbolic', 'Previous song', () => media.previous()), play,
            iconButton('media-skip-forward-symbolic', 'Next song', () => media.next()))), () => {
            const {player, cover: art} = now.song;
            said.say(player?.track.title || 'Nothing playing', player?.track.artist ?? '');
            play.child.icon_name = player?.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            showCover(cover, art?.path);
        });
    },
    working({now, open}) {
        const holder = column('sheen-isle-big list'), put = changing(holder);
        return face(holder, () => {
            const agents = now.working.slice(0, 5);
            put(JSON.stringify(agents), () => agents.map(agent => {
                const said = lines();
                said.say(agent.title, [agent.project, agent.note].filter(Boolean).join('  ·  '));
                const button = new St.Button({
                    style_class: 'sheen-isle-agent', can_focus: true, x_expand: true,
                    child: row('sheen-isle-head', mark('working'), said.actor,
                        text('sheen-isle-note', agent.since ? lengthText(Date.now() - agent.since) : '')),
                });
                button.child.x_expand = true;
                button.connect('clicked', () => open(agent.id));
                return button;
            }));
        });
    },
};

/** Whether it can grow. What can't has its buttons on it already, or none. */
export const grows = kind => kind in BIG;

/** What stands for each in the row of a grown island, and what it is called. */
export const TABS = {
    ask: ['dialog-question-symbolic', 'Agents that need you'], use: ['audio-input-microphone-symbolic', 'What listens or watches'],
    timer: ['alarm-symbolic', 'Timer'], music: ['folder-music-symbolic', 'Music'],
    working: ['system-run-symbolic', 'Agents at work'], rest: ['preferences-system-time-symbolic', 'Time'],
};

/**
 * The face for `kind`. `doors` is {now, menu, search, open}: what there is to tell, and what a face can call: one of
 * GNOME's menus by name, the search, or an agent in Starling.
 */
export function makeFace(kind, grown, doors) {
    return (grown ? BIG : SMALL)[kind](doors);
}

/** The small round one beside the island. */
export function makeBeside(kind, now) {
    if (kind === 'music') {
        const cover = new St.Widget({style_class: 'sheen-isle-cover'});
        return face(cover, () => showCover(cover, now.song.cover?.path));
    }
    if (kind === 'timer') {
        const ring = new Ring();
        return face(ring, () => now.timer && ring.show_part((now.timer.ends - Date.now()) / now.timer.all));
    }
    return face(new St.Widget({style_class: `sheen-mark ${kind === 'ask' ? 'asking' : 'live'}`}));
}
