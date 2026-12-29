import {agentWords, alertText, amount, belongs, canAllow, canPick, canWrite, gigabytes, lengthText, money, ownCount, tightest, waitingCount, written} from '../extension/figures.js';

let failed = 0;
function same(got, wanted, what) {
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    printerr(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}

same([0, 987, 1000, 12345, 125000, 999949, 999950, 4600000, 1.25e9].map(amount),
    ['0', '987', '1K', '12.3K', '125K', '1M', '1M', '4.6M', '1.3B'], 'amounts have at most three digits');
same([0.4234, 51.344288, 1204.4].map(money), ['$0.42', '$51.34', '$1,204'], 'money');
same([0, 59999, 60000, 3599999, 3600000, 86400000, 200000000].map(lengthText),
    ['now', 'now', '1 min', '59 min', '1 h', '1 day', '2 days'], 'times are rounded down');
same([435355648, 17094934528, 129922760704].map(gigabytes), ['0.4', '15.9', '121'], 'memory');

const window = (name, used) => ({name, used, resets: null});
const main = {name: 'Main', trouble: '', windows: [window('5 hours', 18), window('Week', 39), window('Opus week', 97)]};
const spare = {name: 'Spare', trouble: 'Resting', windows: [window('Week', 100)]};
const unknown = {name: 'New', trouble: '', windows: [window('Week', null)]};
same([tightest([main, spare, unknown]).account.name, tightest([main, spare, unknown]).window.name], ['Main', 'Week'],
    'the tightest limit is one that stops an account which works');
same(tightest([spare, unknown]), null, 'no limit that counts');

same(agentWords({asking: 1, working: 2, done: 3}), ['1 needs you', '2 working'], 'who asks is said first');
same(agentWords({asking: 0, working: 0, done: 2}), ['2 to read', 'Nothing else'], 'only results');
same(agentWords({asking: 0, working: 0, done: 0}), ['All quiet', 'Nobody works'], 'nothing');

const question = {text: 'cargo test', yes_or_no: true, cut: false};
same([question, {...question, cut: true}, {...question, text: 'x\n'.repeat(12)}, {...question, text: 'x'.repeat(601)},
    {...question, yes_or_no: false}].map(canAllow), [true, false, false, false, false], 'only what can be read in full can be allowed');

const spotify = ['Spotify', 'spotify_spotify.desktop', null], music = ['Music', 'org.gnome.Music.desktop', 'org.gnome.Music'];
same([belongs(['spotify', null, 'audio-x'], spotify), belongs(['Google Chrome'], ['Google Chrome', 'google-chrome.desktop']), belongs(['Music'], music),
    belongs(['Chromium', '', null], spotify), belongs([null, ''], ['', null])], [true, true, true, false, false], 'a sound finds its app by name');
const choice = {text: 'Which?', yes_or_no: false, options: ['A', 'B'], words: false, cut: false};
same([choice, {...choice, cut: true}, {...choice, options: ['x'.repeat(61)]}, question].map(canPick), [true, false, false, false], 'options stand here when they are short and the question is whole');
same([question, {...question, cut: true}, choice, {...choice, cut: true}, {...choice, options: [], words: true}, {...choice, options: []}].map(canWrite),
    [true, true, true, false, true, false], 'a no can always have a reason');
same([question, choice, {...choice, options: [], words: true}].map(each => written(each, ' so ').say), ['no', 'instead', 'text'], 'own words mean what the question allows');

same([0, 1, 99, 100].map(alertText), ['', '1', '99', '99+'], 'the number on an icon');
same([{count: 4, 'count-visible': true}, {count: 4, 'count-visible': false}, {count: 4}, {count: 2, 'count-visible': true, 'progress-visible': true}, {count: -1, 'count-visible': true}, undefined].map(ownCount),
    [4, 0, 0, 0, 0, 0], 'the number an app shows itself, but not that of its downloads');
const notes = [{id: 1}, {id: 2, isTransient: true}, {id: 3}, {id: 4}];
same(waitingCount(notes, ({id}) => id === 4), 2, 'what was only meant for a moment and what was seen does not wait');

if (failed)
    imports.system.exit(1);
print('figures: all good');
