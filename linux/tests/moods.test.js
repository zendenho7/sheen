import {lookOf, moodsOf, pair, placeOn, soundPlaces, whenText, windowsText} from '../extension/moodList.js';

function same(got, wanted, what) {
    const [a, b] = [got, wanted].map(value => JSON.stringify(value));
    if (a !== b)
        throw new Error(`${what}: got ${a}, wanted ${b}`);
}

const place = (app, x, y) => ({app, x, y, width: 0.5, height: 0.5, screen: 0, space: 0, full: false});

same(moodsOf(null).map(({name}) => name), ['Everyday', 'Focus', 'Full power', 'Film', 'Present', 'Night'], 'without Roost there are six');
same(moodsOf([{name: 'Night', about: 'x'}, {name: 'Sunday', about: 'Slow'}]).map(({note}) => note), ['Quiet, dim and warm', 'Slow'], 'the person’s own say what Roost says');
same([lookOf('Everyday', {}), lookOf('Sunday', {}), lookOf('Night', {}).accent, lookOf('Night', {Night: {accent: 'Rose'}}).accent], [null, null, 'Amber', 'Rose'], 'a look that was kept goes first');

const [left, right, code, files] = [place('term', 0, 0), place('term', 0.5, 0), place('code', 0, 0), place('files', 0, 0)];
const wanted = [place('term', 0.6, 0), place('code', 0.2, 0.2), place('web', 0, 0)];
const {moves, missing, others} = pair(wanted, [left, right, code, files]);
same(moves.map(([to, window]) => [wanted.indexOf(to), [left, right, code].indexOf(window)]), [[0, 1], [1, 2]], 'the nearest window of a program moves');
same([missing.map(({app}) => app), others.map(({app}) => app)], [['web'], ['term', 'files']], 'the rest is opened or goes out of sight');

same(placeOn({x: 1920, y: 0, width: 1920, height: 1080}, {x: 0.25, y: 0.1, width: 0.5, height: 0.5}), {x: 2400, y: 108, width: 960, height: 540}, 'a place on the second screen');
same(soundPlaces([place('a', 0, 0), {app: 'b'}, {...place('c', 0, 0), width: 0}, {...place('d', 0, 0), x: 1e9}, null]).map(({app}) => app), ['a'], 'places that make no sense are left out');
same(soundPlaces('no'), [], 'nor is a broken file read');

const now = new Date(2026, 11, 28, 9, 5);
same([[2026, 11, 28, 8, 1], [2026, 11, 27, 18, 42], [2026, 11, 25, 7, 0], [2026, 10, 2, 23, 59]].map(at => whenText(new Date(...at), now)),
    ['Today, 08:01', 'Yesterday, 18:42', 'Friday, 07:00', '2 November, 23:59'], 'when it was');
same([1, 3, 12].map(windowsText), ['One window', 'Three windows', '12 windows'], 'how many');
print('moods.test.js: ok');
