import {changeText, choices, clockGone, clockLeft, codeIn, inOrder, joinLink, meetingNow, minutesIn, newsIn, pick, plainText, progress, shrinks, taskIn, untilText} from '../extension/moments.js';

let failed = 0;
function same(got, wanted, what) {
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    printerr(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}

same(inOrder({}), ['rest'], 'the time is there when nothing else is');
same(inOrder({music: true, ask: true, message: {}, working: 2}), ['message', 'ask', 'music', 'working', 'rest'], 'the urgent first');
same(pick(['ask', 'music', 'rest'], null), {first: 'ask', beside: 'music'}, 'a question, and the music beside it');
same(pick(['ask', 'music', 'rest'], 'music'), {first: 'music', beside: 'ask'}, 'what was chosen, and the question stays in sight');
same(pick(['level', 'ask', 'rest'], 'rest'), {first: 'level', beside: 'ask'}, 'the volume is told at once');
same(pick(['working', 'rest'], 'music'), {first: 'working', beside: null}, 'what was chosen has ended');
same([pick(['load', 'rest'], null), pick(['load', 'music', 'rest'], null), pick(['load', 'rest'], 'load')],
    [{first: 'rest', beside: 'load'}, {first: 'music', beside: 'load'}, {first: 'load', beside: null}], 'a download keeps beside the island until one turns to it');
same(choices(['message', 'ask', 'rest']), ['ask', 'rest'], 'nobody turns to a message');

const over = {first: 'music', covered: true, called: false, fresh: false};
same([over, {...over, called: true}, {...over, covered: false}, {...over, first: 'message'}, {...over, first: 'ask', fresh: true}, {...over, first: 'ask'}]
    .map(shrinks), [true, false, false, false, false, true], 'a line over a window');

const codes = {
    'Your verification code is 482913': '482913', 'G-482913 is your Google verification code': '482913',
    'Use code 4821 to sign in': '4821', 'Code: 482 913': '482913', 'OTP for your login of 28 Dec is 482913': null,
    '482913 is your one-time passcode. Don’t share it.': '482913', 'Use 482-913 as your login code': '482913',
    'Build failed with exit code 1271': null, 'Code review at 1430': null, 'Invoice 482913 is paid': null,
    'See you in 2026': null, 'Error code: 4041': null, 'Your code for Starling: 48291': '48291',
    'Your login code 2026': null, 'Your code expires in 2026': null, 'Your code is 2024-12-25': null, 'Your code is 2024': '2024', 'Code: 2024': '2024',
    'A code for 2026. Your code is 4821': '4821', 'Passcode 800 555 0199': null, 'Questions about your code? Call 800-555-0199': null,
    'Your code is 48291. Call 800 555 0199': '48291', 'Login code 482913 24-12-2026': '482913',
};
for (const [text, code] of Object.entries(codes))
    same(codeIn(text), code, `the code in “${text}”`);

same([0, 8001, 60000, 1112000, 3900000, -5].map(clockLeft), ['0:00', '0:09', '1:00', '18:32', '1:05:00', '0:00'], 'time left');

const at = (id, begin, end) => ({id, name: id, begin: begin * 60000, end: end * 60000});
const told = (now, seen = [], events = [at('day', 0, 1440), at('early', 100, 130), at('late', 108, 140)]) =>
    meetingNow(events, now * 60000, new Set(seen))?.id ?? null;
same([94, 95, 100, 103, 104, 109, 118, 119].map(now => told(now)), [null, 'early', 'early', 'early', 'early', 'late', null, null].map((id, i) => i === 4 ? 'early' : id),
    'a meeting is told from 5 minutes before to 10 after, the nearest first, and never a whole day');
same(told(101, ['early']), null, 'one that was sent away stays away');
same([told(105, [], [at('short', 100, 104)])], [null], 'one that has ended is not told');
same([240000, 200000, 0, -30000, -180000].map(ms => untilText(ms, 0)), ['In 4 min', 'In 4 min', 'Now', 'Now', 'Began 3 min ago'], 'until it begins');
same(joinLink('DESCRIPTION:Notes: https://docs.example.com/a\\nJoin https://us02web.zoom.us/j/123\r\n 456?pwd=x\\, please'), 'https://us02web.zoom.us/j/123456?pwd=x', 'a folded link');
same(['https://meet.google.com/abc-defg-hij', 'http://meet.google.com/abc', 'https://zoom.us.evil.com/j/1', 'https://evilzoom.us/j/1'].map(joinLink),
    ['https://meet.google.com/abc-defg-hij', null, null, null], 'only known rooms, and only over https');
same(progress({began: 0, usual: 100}, 50), {part: 0.5, left: 50}, 'half way');
same([progress({began: 0, usual: 100}, 500), progress({began: 0, usual: null}, 5)], [{part: 0.97, left: 0}, null], 'late, and not known');

same([3900, 59999, 60000].map(clockGone), ['0:03', '0:59', '1:00'], 'time gone');
same(['feat(linux): a shelf', 'fix!: Tabs', 'Say why: it failed'].map(changeText), ['A shelf', 'Tabs', 'Say why: it failed'], 'changes in plain words');
same(['timer 10', '25 min', 'Timer 1 h', '2 hours', '10', 'timer', '0 min', '90h'].map(minutesIn), [10, 25, 60, 120, null, null, null, null], 'a timer that was typed');

same(['agent fix the tests', 'Agent  Why?', 'agent', 'agents of change'].map(taskIn), ['fix the tests', 'Why?', null, null], 'a task that was typed');

same([plainText('<b>Ola</b> &amp; <i>Jan</i>\n said &#39;hi&#39; &#x2014; &lt;3 &nope;', true), plainText('a < b && c > d &amp;', false), plainText('&amp;lt;', true), plainText(null, true)],
    ['Ola & Jan said \'hi\' \u2014 <3 &nope;', 'a < b && c > d &amp;', '&lt;', ''], 'the words of a notification without its marks');
same(newsIn('{"commit": "abc", "changes": ["fix: a"]}'), {commit: 'abc', changes: ['fix: a']}, 'what the command says about a newer version');
same(['', 'warning: x\n{"commit": "abc", "changes": []}', 'null', '{"commit": "abc"}', '{"commit": 1, "changes": []}', '{"commit": "abc", "changes": [1]}'].map(newsIn),
    [null, null, null, null, null, null], 'anything else is no news, and no error');

if (failed)
    imports.system.exit(1);
print('moments: ok');
