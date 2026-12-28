import {arriving, partOf, progressText, sizeText, titleOf} from '../extension/arriving.js';

let failed = 0;
function same(got, wanted, what) {
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    printerr(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}

same(['a.gguf.crdownload', 'a.mp4.part', 'a.mp4', 'department'].map(arriving), [true, true, false, false], 'what still arrives');
same(['qwen4.Q6.gguf.crdownload', 'Unconfirmed 48213.crdownload', 'film.Xy12ab3C.mp4.part', 'film.mp4.part', 'code.aB3dE5gH.tar.gz.part'].map(titleOf),
    ['qwen4.Q6.gguf', 'A download', 'film.mp4', 'film.mp4', 'code.tar.gz'], 'the name it will have');
same([[0.4], [], [0.4, 0.2], [0], [2]].map(partOf), [0.4, null, null, null, null], 'only one who knows is believed');
same([0, 999, 640000, 12345678, 28400000000, 999600].map(sizeText), ['0 B', '999 B', '640 KB', '12 MB', '28.4 GB', '1 MB'], 'sizes');
same([{got: 12e9, part: 0.42, left: 170}, {got: 5e6, part: null, left: null, speed: 3.1e6}, {got: 1, part: 1, left: null, checking: true}, {got: 1e6, part: 0.999, left: 5}].map(progressText),
    ['42%  ·  12 GB  ·  3 min left', '5 MB so far  ·  3 MB a second', 'Nearly there, it is being checked', '99%  ·  1 MB  ·  less than a minute left'], 'how far it is');

if (failed)
    imports.system.exit(1);
print('arriving: all good');
