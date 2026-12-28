import {choices, clockLeft, codeIn, inOrder, pick, shrinks} from '../extension/moments.js';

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
};
for (const [text, code] of Object.entries(codes))
    same(codeIn(text), code, `the code in “${text}”`);

same([0, 8001, 60000, 1112000, 3900000, -5].map(clockLeft), ['0:00', '0:09', '1:00', '18:32', '1:05:00', '0:00'], 'time left');

if (failed)
    imports.system.exit(1);
print('moments: ok');
