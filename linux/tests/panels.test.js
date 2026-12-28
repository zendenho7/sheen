import {speedText, traffic} from '../extension/machineList.js';
import {recentFiles} from '../extension/recentList.js';
import {ACCENTS, DEFAULTS, settled} from '../extension/settingsList.js';
import {sky, towns} from '../extension/skies.js';
import {dueText, known, ordered, understand} from '../extension/todoList.js';

let failed = 0;
function same(got, wanted, what) {
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    printerr(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}

// Monday, 28 December 2026, 14:42.
const now = new Date(2026, 11, 28, 14, 42).getTime();
const at = (day, hour, minute = 0, month = 11, year = 2026) => new Date(year, month, day, hour, minute).getTime();
const typed = {
    'dentist tomorrow at 3 pm': ['dentist', at(29, 15)], 'Call the bank 17:30': ['Call the bank', at(28, 17, 30)],
    'stand up at 9': ['stand up', at(29, 9)], 'tea in 20 min': ['tea', now + 20 * 60000], 'gym on friday': ['gym', at(1, 9, 0, 0, 2027)],
    'plan monday 10am': ['plan', at(4, 10, 0, 0, 2027)], 'Read chapter 12': ['Read chapter 12', null], 'buy 3 lamps': ['buy 3 lamps', null],
    'tomorrow': ['tomorrow', at(29, 9)], 'lunch at 12 am': ['lunch', at(29, 0)], 'meet at 25:70': ['meet at 25:70', null],
};
for (const [line, [text, due]] of Object.entries(typed))
    same(understand(line, now), {text, due}, `“${line}”`);
same([at(28, 17, 30), at(29, 9), at(1, 9, 5, 0, 2027), at(20, 9, 0, 0, 2027)].map(due => dueText(due, now)),
    ['Today 17:30', 'Tomorrow 9:00', 'Fri 9:05', '20 Jan'], 'when it is due');
same(ordered([{id: 'done', done: 5}, {id: 'later', due: 9, done: 0}, {id: 'plain', due: null, done: 0}, {id: 'soon', due: 3, done: 0}, {id: 'just', done: 8}])
    .map(({id}) => id), ['soon', 'later', 'plain', 'just', 'done'], 'the order of the list');
same(known([{id: 'a', text: 'Tea', due: 'x'}, {text: 'no id'}, null, 5]), [{id: 'a', text: 'Tea', due: null, done: 0, told: false}], 'a broken file');

same(settled({accent: 'Rose', motion: 'Wild', album: 'yes', town: {name: 'X', latitude: 99, longitude: 0}, gone: 1}), {...DEFAULTS, accent: 'Rose'},
    'only settings that make sense are taken');
same(settled({town: {name: 'Lisbon', latitude: 38.7, longitude: -9.1}}).town.name, 'Lisbon', 'a town');
same(Object.values(ACCENTS).map(colours => colours.length), [4, 4, 4, 4, 4], 'each accent has all its colours');

const said = (code, chances, day = 1) => ({current: {temperature_2m: 16.6, weather_code: code, is_day: day},
    hourly: {time: chances.map((_, i) => `2026-12-28T${15 + i}:00`), precipitation_probability: chances}});
same(sky(said(0, [0, 10])), {degrees: '17°', words: 'Clear, dry today', icon: 'weather-clear-symbolic'}, 'a dry day');
same(sky(said(1, [0, 10, 80], 0)), {degrees: '17°', words: 'Clear, rain from 17:00', icon: 'weather-clear-night-symbolic'}, 'rain later');
same(sky(said(63, [90, 80, 20])).words, 'Rain until 17:00', 'rain that ends');
same([sky({}), sky(null)], [null, null], 'no answer');
same(towns({results: [{name: 'Porto', admin1: 'Porto', country: 'Portugal', latitude: 41.1, longitude: -8.6}, {name: 'Nowhere'}]}),
    [{name: 'Porto', where: 'Porto, Portugal', latitude: 41.1, longitude: -8.6}], 'towns');

const entry = (href, modified, visited) => `<bookmark href="${href}" added="1" modified="${modified}" visited="${visited}">`;
same(recentFiles([entry('file:///a%20b.txt', '2026-01-01', '2026-01-02'), entry('https://x.y', '2027', '2027'), entry('file:///c&amp;d', '2026-02-01', '2026-01-01')].join('\n'), 5),
    ['file:///c&d', 'file:///a%20b.txt'], 'files that were open lately');

same(traffic('Inter-|   Receive\n face |bytes\n    lo: 500 1 0 0 0 0 0 0 500 1 0 0 0 0 0 0\n  eno1: 1000 2 0 0 0 0 0 0 300 4 0 0 0 0 0 0\n wlp3: 5 2 0 0 0 0 0 0 7 4 0 0 0 0 0 0\n'),
    {down: 1005, up: 307}, 'the network without what stays inside');
same([0, 92100, 999600, 1440000].map(speedText), ['0 KB/s', '92 KB/s', '1 MB/s', '1.4 MB/s'], 'speeds');

if (failed)
    imports.system.exit(1);
print('panels: ok');
