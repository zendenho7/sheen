/** Promises of extension/track.js. Run with `tools/check`. */
import {clockText, coverColour, nextRepeat, readTrack} from '../extension/track.js';

let failed = 0;
function promise(sentence, got, wanted) {
    const [a, b] = [JSON.stringify(got), JSON.stringify(wanted)];
    if (a !== b)
        failed++;
    print(`${a === b ? 'ok  ' : 'FAIL'} ${sentence}${a === b ? '' : `\n       got ${a}\n    wanted ${b}`}`);
}

promise('a full song is read, with its length in seconds', readTrack({
    'mpris:trackid': '/com/spotify/track/1', 'mpris:length': 252000000, 'mpris:artUrl': 'https://i.scdn.co/image/a',
    'xesam:title': 'Low Tide', 'xesam:artist': ['Marlow Fields', 'Ada'],
}), {id: '/com/spotify/track/1', title: 'Low Tide', artist: 'Marlow Fields, Ada', cover: 'https://i.scdn.co/image/a', length: 252});
promise('a player that says nothing gives an empty song', readTrack({}),
    {id: '', title: '', artist: '', cover: '', length: 0});
promise('values of the wrong kind are left out', readTrack({'xesam:title': 7, 'xesam:artist': [null, 'Ada'], 'mpris:length': -5}),
    {id: '', title: '', artist: 'Ada', cover: '', length: 0});
promise('time under an hour is m:ss', clockText(65.9), '1:05');
promise('time from an hour on is h:mm:ss', clockText(3725), '1:02:05');
promise('repeat goes from off to all', nextRepeat('None'), 'Playlist');
promise('repeat goes from all to one', nextRepeat('Playlist'), 'Track');
promise('repeat goes from one to off', nextRepeat('Track'), 'None');
promise('a cover of one colour has that colour', coverColour([200, 40, 40, 200, 40, 40], 2, 1, 6, 3), [200, 40, 40]);
promise('a vivid pixel outweighs a grey one', coverColour([255, 0, 0, 100, 100, 100], 2, 1, 6, 3), [250, 3, 3]);
imports.system.exit(failed ? 1 : 0);
