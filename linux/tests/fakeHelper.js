#!/usr/bin/env -S gjs -m
/**
 * A stand-in for the helper on the test desktop. It tells made-up news, and does what it is asked.
 * What it is asked it writes to the file named by SHEEN_ASKS. It starts unpaired with SHEEN_UNPAIRED.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GioUnix from 'gi://GioUnix';

const MINUTE = 60000, now = Date.now(), GB = 2 ** 30;
const agent = (id, title, project, doing, ago, note, question = null) => ({id, title, project, doing, since: now - ago * MINUTE, note, question});
const ask = (request, text, more = {}) => ({request, generation: 1, text, yes_or_no: true, cut: false, ...more});
const used = (name, part, minutes) => ({name, used: part, resets: minutes ? now + minutes * MINUTE : null});
const starling = {
    from: 'starling', link: 'up', machine: 'workstation',
    agents: [
        agent('a1', 'Tables in chat', 'perch-studios', 'asking', 3, '', ask('r1', 'cargo test --workspace')),
        agent('a2', 'First-day setup', 'starling-v2', 'working', 12, 'crates/web/src/views/open/mod.rs'),
        agent('a3', 'Faster worktree scan', 'moult', 'working', 4, 'Thinking'),
        agent('a4', 'Lights follow the album', 'roost', 'done', 65, 'The strip takes the cover’s colour within a second.'),
    ],
    limits: [
        {name: 'Main', service: 'Claude', trouble: '', windows: [used('5 hours', 62, 134), used('Week', 38.8, 4000), used('Opus week', 91, 4000)]},
        {name: 'Company', service: 'ChatGPT', trouble: 'Resting', windows: [used('Week', 100, 1500)]},
    ],
    folders: [{path: '~/workspace/perch-studios', name: 'perch-studios', agent: 'claude'}, {path: '~/workspace/moult', name: 'moult'}],
    today: {
        requests: 1284, dollars: 51.344, tokens: 48200000,
        hours: [0, 0, 0, 0, 0, 0, 0, 1.2, 4.1, 6.3, 3.2, 0.4, 2.2, 5.4, 7.9, 6.1, 8.2, 3.2].map(m => m * 1e6),
        models: [{name: 'Claude Opus 5.5', tokens: 31400000}, {name: 'GPT 6.1', tokens: 12100000}, {name: 'Qwen4 35B', tokens: 4700000}],
    },
};
const perch = {
    from: 'perch', link: 'up', speed: 62, models: [{id: 'd1', name: 'Qwen4 35B', state: 'ready', answering: true}],
    cards: [{name: 'RTX 5070 Ti', used: 14.1 * GB, total: 15.9 * GB, celsius: 64, watts: 182}],
};
const roost = {
    from: 'roost', link: 'up', load: 9, celsius: 73, memory: 62464, memory_total: 123606,
    modes: [['Everyday', 'Balanced'], ['Focus', 'One calm light'], ['Full power', 'For long jobs'], ['Film', 'Low light'],
        ['Present', 'Bright screens'], ['Night', 'Quiet, dim and warm']].map(([name, about]) => ({name, about, on: name === 'Full power'})),
};
const count = doing => starling.agents.filter(each => each.doing === doing).length;
const say = news => print(JSON.stringify(news));
const sayStarling = () => say(Object.assign(starling, {asking: count('asking'), working: count('working'), done: count('done')}));
const unpaired = {from: 'starling', link: 'unpaired', machine: '', agents: [], asking: 0, working: 0, done: 0, limits: [], today: null};

const does = {
    look: ({on}) => {
        if (on)
            [perch, roost].forEach(say);
    },
    pair: ({link}) => link.includes('bad') ? say({from: 'failed', ask: 'pair', text: 'That is not a link or code from “starlingd pair”.'}) : sayStarling(),
    answer: ({agent: id, reply: {say: said, text = '', option}}) => {
        if (id === 'lost') {
            say({from: 'failed', ask: 'answer', text: 'Starling didn’t take the answer: thread.not_found.'});
            return;
        }
        Object.assign(starling.agents.find(each => each.id === id), {doing: 'working', since: Date.now(), note: option ?? (text || (said === 'yes' ? 'cargo test --workspace' : 'Thinking')), question: null});
        sayStarling();
    },
    begin: ({folder, task}) => {
        starling.agents.push(agent(`n${starling.agents.length}`, task, folder.name, 'working', 0, 'Thinking'));
        sayStarling();
    },
    open: () => {},
    serve: ({on}) => {
        perch.models[0].state = on ? 'ready' : 'off';
        Object.assign(perch, {speed: 0});
        say(perch);
    },
    mode: ({name}) => {
        roost.modes.forEach(mode => (mode.on = mode.name === name));
        say(roost);
    },
    // Only for tests: takes the place of the agents.
    agents: ({agents}) => {
        starling.agents = agents;
        sayStarling();
    },
};

const asks = GLib.getenv('SHEEN_ASKS');
const input = new Gio.DataInputStream({base_stream: GioUnix.InputStream.new(0, false)});
if (GLib.getenv('SHEEN_UNPAIRED'))
    say(unpaired);
else
    sayStarling();
for (;;) {
    const [line] = input.read_line_utf8(null);
    if (line === null)
        break;
    if (asks)
        Gio.File.new_for_path(asks).append_to(Gio.FileCreateFlags.NONE, null).write_all(`${line}\n`, null);
    const asked = JSON.parse(line);
    does[asked.ask](asked);
}
