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
import {Urgency} from 'resource:///org/gnome/shell/ui/messageTray.js';
import {SETTLES, answers, questionText} from './agents.js';
import {progressText, sizeText} from './arriving.js';
import {Dial} from './dial.js';
import {lengthText} from './figures.js';
import {clockGone, clockLeft, codeIn, plainText, progress, untilText} from './moments.js';
import {iconButton, showCover} from './musicTile.js';
import {Meter, Ring, column, pill, row, trouble, words} from './parts.js';

const CENTER = Clutter.ActorAlign.CENTER;
/** Where the dial of the timer stands at first, and how many minutes a press adds when the time is up. */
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

/** Something to do with a screenshot. */
const fileKey = (icon, name, go) => iconButton(icon, name, go, 'sheen-mini');
const dismiss = go => iconButton('window-close-symbolic', 'Dismiss', go, 'sheen-mini');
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
    meet({now, link}) {
        const title = text(), note = text('sheen-isle-note'), join = pill('Join', () => link(now.meeting.link), 'go');
        return face(row('sheen-isle-row', picture('x-office-calendar-symbolic'), title, note, join), () => {
            const {meeting} = now;
            title.text = meeting?.name ?? '';
            note.text = meeting ? untilText(meeting.begin, Date.now()) : '';
            join.visible = !!meeting?.link;
        });
    },
    run({now}) {
        const ring = new Ring(), title = text(), note = text('sheen-isle-time');
        return face(row('sheen-isle-row', middle(ring), title, note), () => {
            const [run, ...others] = now.runs;
            if (!run)
                return;
            title.text = others.length ? `${others.length + 1} commands` : run.name;
            note.text = clockGone(Date.now() - run.began);
            showRun(run, ring);
        });
    },
    load({now}) {
        const ring = new Ring(), title = text(), note = text('sheen-isle-time');
        return face(row('sheen-isle-row', middle(ring), title, note), () => {
            const [one, ...others] = now.downloads;
            if (!one)
                return;
            title.text = others.length ? `${others.length + 1} downloads` : one.name;
            note.text = one.part === null ? sizeText(one.got) : `${Math.floor(one.part * 100)}%`;
            ring.show_part(one.part ?? 0);
        });
    },
    here({now, show, folder}) {
        const {name, size, uri} = now.arrived, said = lines(), then = go => () => {
            now.away('arrived');
            go(uri);
        };
        said.say(name, [sizeText(size), uri ? 'on the shelf' : 'ready in Perch Studios'].join(', '));
        return face(row('sheen-isle-row tall news', picture('folder-download-symbolic'), said.actor,
            ...uri ? [pill('Open', then(show), 'go'), fileKey('folder-symbolic', 'Show in folder', then(folder))] : [], dismiss(() => now.away('arrived'))));
    },
    ran({now}) {
        const {name, folder, began, ended, code} = now.ran, said = lines();
        said.say(code ? `${name} failed` : `${name} is done`,
            [folder, `after ${clockGone(ended - began)}`, code && `code ${code}`].filter(Boolean).join('  ·  '));
        return face(row('sheen-isle-row tall news', picture(code ? 'dialog-warning-symbolic' : 'object-select-symbolic'), said.actor,
            dismiss(() => now.away('ran'))));
    },
    buds({now}) {
        const {name, battery, low} = now.buds, said = lines(), ring = new Ring();
        const actor = row('sheen-isle-row tall', picture('audio-headphones-symbolic'), said.actor, middle(ring));
        return face(actor, () => {
            // The battery is known a moment after the connection.
            const left = battery();
            said.say(name, [low ? 'Battery is low' : 'Connected', left !== null && `${left}%`].filter(Boolean).join('  ·  '));
            ring.visible = left !== null;
            ring.show_part((left ?? 0) / 100, low);
        });
    },
    update({now}) {
        const {title, note, fresh, icon = 'software-update-available-symbolic'} = now.update, said = lines();
        said.say(title, note);
        return face(row('sheen-isle-row tall news', picture(icon), said.actor,
            ...fresh ? [pill('Update', () => now.install(), 'go')] : [], dismiss(() => now.away('update'))));
    },
    shot({now, shelf, show}) {
        const {file} = now.shot, said = lines(), then = go => () => {
            now.away('shot');
            go();
        };
        said.say('Screenshot', 'It is on your clipboard too');
        const path = file.get_path().replace(/[\\"]/g, '\\$&');
        return face(row('sheen-isle-row tall news', middle(new St.Widget({style_class: 'sheen-isle-shot', style: `background-image: url("${path}");`})), said.actor,
            fileKey('document-edit-symbolic', 'Open it', then(() => show(file.get_uri()))),
            fileKey('folder-symbolic', 'Take it to a program, from the shelf', then(shelf)),
            fileKey('user-trash-symbolic', 'Delete it', then(() => file.trash_async(GLib.PRIORITY_DEFAULT, null, null))), dismiss(() => now.away('shot'))));
    },
    due({now}) {
        const said = lines();
        said.say(now.due.text, 'To do now');
        return face(row('sheen-isle-row tall news', picture('object-select-symbolic'), said.actor,
            pill('Done', () => now.finish(), 'go'), dismiss(() => now.away('due'))));
    },
    sent({now}) {
        return face(row('sheen-isle-row', mark('working'), text('sheen-isle-text', now.reply.title), text('sheen-isle-note', now.reply.note)));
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
    message({now, copyCode}) {
        const {message} = now, {source} = message, body = plainText(message.body, message.useBodyMarkup), sender = source.title ?? '';
        const code = now.settings.get('isleCode') ? codeIn(`${message.title}\n${body}`) : null;
        // The picture is who wrote, with the app on its corner, or else the app.
        const app = source.icon ?? 'dialog-information-symbolic', who = message.gicon ?? app;
        const face = new St.Widget({style_class: 'sheen-card-face', layout_manager: new Clutter.BinLayout(), y_align: Clutter.ActorAlign.START});
        face.add_child(picture(who));
        if (who !== app && !(who.equal?.(app)))
            face.add_child(new St.Icon({style_class: 'sheen-card-app', gicon: source.icon, x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.END, x_expand: true, y_expand: true}));
        const from = words('sheen-card-from', sender), title = message.title || sender;
        const lines = column('sheen-card-lines', ...sender && sender !== title ? [from] : [], words('sheen-card-title', title));
        lines.set({x_expand: true, y_align: CENTER});
        const keys = message.actions.slice(0, 3).map(action => pill(action.label, () => action.activate()));
        if (code) {
            const copy = pill('Copy', () => {
                copyCode(code);
                now.dismiss();
            }, 'go');
            lines.add_child(row('sheen-card-keys', middle(new St.Label({style_class: 'sheen-isle-code', text: code})), copy));
        } else {
            if (body)
                lines.add_child(words('sheen-card-body', body, true));
            if (keys.length)
                lines.add_child(row('sheen-card-keys', ...keys));
        }
        const away = dismiss(() => now.dismiss());
        away.y_align = Clutter.ActorAlign.START;
        return Object.assign(row(`sheen-card ${message.urgency === Urgency.CRITICAL ? 'urgent' : ''}`, face, lines, away), {refresh() {}});
    },
};

function showTimer({timer}, ring, left) {
    if (!timer)
        return;
    const rest = timer.ends - Date.now();
    ring.show_part(rest / timer.all);
    left.text = clockLeft(rest);
}

/** Full by how long the command usually takes; an empty ring when that is not known. */
function showRun(run, ring) {
    ring.show_part(progress(run, Date.now())?.part ?? 0);
}

const BIG = {
    rest({now, weather, today, quick, settings, search, clips, shelf, dial}) {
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
        const update = pill('Update Sheen', () => now.install(), 'go');
        const day = door('x-office-calendar-symbolic', 'Today', today);
        const gear = iconButton('emblem-system-symbolic', 'Settings of Sheen', settings, 'sheen-mini');
        weather.look();
        return face(column('sheen-isle-big rest', row('sheen-isle-head', time, date, update, gear), row('sheen-doors',
            door('system-search-symbolic', 'Search', search), door('edit-paste-symbolic', 'Clipboard', clips),
            door('folder-symbolic', 'Shelf', shelf)), row('sheen-doors', day,
            door('display-brightness-symbolic', 'Quick', quick),
            door('alarm-symbolic', 'Timer', dial))), () => {
            time.text = now.time;
            update.visible = !!now.updates.news && !now.updates.busy;
            date.text = [GLib.DateTime.new_now_local().format('%A, %-d %B'), weather.now?.degrees].filter(Boolean).join('  ·  ');
            const waiting = Main.messageTray.getSources().reduce((sum, source) => sum + source.count, 0);
            day.say(waiting ? `${waiting} new` : 'Today');
        });
    },
    ask({now, open}) {
        const holder = column('sheen-isle-big ask'), put = changing(holder);
        let said;
        return face(holder, () => {
            const [agent] = now.asking;
            if (!agent)
                return;
            // Made anew only for another question: somebody may be writing.
            put(JSON.stringify([agent.id, agent.title, agent.question]), () => {
                const since = GLib.get_monotonic_time(), wrong = trouble();
                said = lines();
                const {actor, keys, entry} = answers(now.feed, agent, {
                    open: () => open(agent.id), sent: note => now.sent(agent.title, note), ready: () => {
                        if (GLib.get_monotonic_time() - since < SETTLES)
                            return false;
                        keys.forEach(key => (key.reactive = false));
                        wrong.say('');
                        return true;
                    },
                });
                holder.entry = entry;
                holder.answer = yes => {
                    // The keys follow what is offered: a question that can't be read here is not allowed here.
                    const label = yes ? 'Allow' : 'Deny';
                    keys.find(key => key.label === label && key.reactive)?.emit('clicked', 1);
                };
                holder.failed = why => {
                    wrong.say(why);
                    keys.forEach(key => (key.reactive = true));
                };
                return [row('sheen-isle-head', mark('asking'), said.actor), agent.question.yes_or_no
                    ? words('sheen-question', questionText(agent.question), true)
                    : words('sheen-asked', questionText(agent.question), true), actor, wrong];
            });
            const others = now.asking.length - 1;
            said.say(agent.title, [agent.project, others && `${others} more after this`].filter(Boolean).join('  ·  '));
        });
    },
    meet({now, link}) {
        const said = lines(), join = pill('Join', () => link(now.meeting.link), 'go');
        return face(column('sheen-isle-big', row('sheen-isle-head', picture('x-office-calendar-symbolic'), said.actor, join,
            pill('Dismiss', () => now.away('meet')))), () => {
            const {meeting} = now;
            if (!meeting)
                return;
            said.say(meeting.name, untilText(meeting.begin, Date.now()));
            join.visible = !!meeting.link;
        });
    },
    run({now}) {
        const holder = column('sheen-isle-big list'), put = changing(holder);
        let shown = [];
        return face(holder, () => {
            const runs = now.runs.slice(0, 5);
            put(JSON.stringify(runs), () => {
                shown = runs.map(run => ({run, ring: middle(new Ring()), said: lines()}));
                return shown.map(({ring, said}) => row('sheen-isle-head', ring, said.actor));
            });
            for (const {run, ring, said} of shown) {
                const usual = progress(run, Date.now());
                showRun(run, ring);
                said.say(run.name, [run.folder, clockGone(Date.now() - run.began), usual && (usual.left > 0
                    ? `about ${clockLeft(usual.left)} left` : 'longer than usual')].filter(Boolean).join('  ·  '));
            }
        });
    },
    load({now}) {
        const holder = column('sheen-isle-big list'), put = changing(holder);
        let shown = [];
        return face(holder, () => {
            const all = now.downloads.slice(0, 4);
            put(JSON.stringify(all.map(({id}) => id)), () => {
                shown = all.map(() => ({said: lines(), meter: new Meter()}));
                return shown.map(({said, meter}) => column('sheen-isle-load', row('sheen-isle-head', picture('folder-download-symbolic'), said.actor), meter));
            });
            all.forEach((one, i) => {
                shown[i].said.say(one.name, progressText(one));
                shown[i].meter.visible = one.part !== null;
                shown[i].meter.show_part(one.part ?? 0);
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
        return dialFace(now, pill('Stop', () => now.stopTimer()));
    },
    dial({now}) {
        const start = pill('Start', () => made.dial.choose(), 'go'), made = dialFace(now, start);
        return made;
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

/** The minutes in large, when they end, and the ruler that is turned: for a timer to come, and for the one that runs. */
function dialFace(now, key) {
    const count = words('sheen-dial-count'), unit = words('sheen-dial-unit', 'min'), ends = words('sheen-isle-note');
    [count, unit].forEach(label => (label.y_align = Clutter.ActorAlign.END));
    const name = minutes => now.timer?.name ?? (minutes === FOCUS ? 'Focus' : 'Timer');
    const say = (minutes, running) => {
        count.text = running ? clockLeft(now.timer.ends - Date.now()) : String(minutes);
        unit.visible = !running;
        ends.text = `${name(minutes)}, ends at ${now.timeAt(running ? now.timer.ends : Date.now() + minutes * 60000)}`;
    };
    const left = () => (now.timer.ends - Date.now()) / 60000;
    const dial = new Dial(now.timer ? left() : FOCUS, {turned: minutes => say(minutes, false), chosen: minutes => now.startTimer(minutes, name(minutes))});
    const lines = column('', row('sheen-dial-top', count, unit), ends);
    lines.x_expand = true;
    const actor = column('sheen-isle-big sheen-dial-face', row('sheen-isle-head', lines, middle(key)), dial);
    // One that runs is only looked at, so it keeps the keyboard where it is.
    Object.assign(actor, {dial, entry: now.timer ? null : dial});
    return face(actor, () => {
        if (dial.busy)
            return;
        if (now.timer)
            dial.stand(left());
        say(dial.minutes, !!now.timer);
    });
}

/** Whether it can grow. What can't has its buttons on it already, or none. */
export const grows = kind => kind in BIG;

/** What stands for each in the row of a grown island, and what it is called. */
export const TABS = {
    ask: ['dialog-question-symbolic', 'Agents that need you'], use: ['audio-input-microphone-symbolic', 'What listens or watches'],
    meet: ['x-office-calendar-symbolic', 'Meeting'], run: ['utilities-terminal-symbolic', 'Commands'],
    timer: ['alarm-symbolic', 'Timer'], load: ['folder-download-symbolic', 'Downloads'], music: ['folder-music-symbolic', 'Music'],
    working: ['system-run-symbolic', 'Agents at work'], rest: ['preferences-system-time-symbolic', 'Time'],
};

/**
 * The face for `kind`. `doors` is what there is to tell, {now, weather}, and what a face can call: {search, clips, shelf, today,
 * quick, settings}, `copyCode` for a login code, `open` for an agent in Starling, `link` for a meeting, and `show` for a file.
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
    if (kind === 'load') {
        const ring = new Ring(), holder = new St.Widget({layout_manager: new Clutter.BinLayout()});
        [ring, new St.Icon({style_class: 'sheen-beside-load', icon_name: 'folder-download-symbolic', x_align: CENTER, y_align: CENTER, x_expand: true, y_expand: true})]
            .forEach(part => holder.add_child(part));
        return face(holder, () => now.downloads[0] && ring.show_part(now.downloads[0].part ?? 0));
    }
    if (kind === 'run') {
        const ring = new Ring();
        return face(ring, () => now.runs[0] && showRun(now.runs[0], ring));
    }
    return face(new St.Widget({style_class: `sheen-mark ${kind === 'use' ? 'live' : 'asking'}`}));
}
