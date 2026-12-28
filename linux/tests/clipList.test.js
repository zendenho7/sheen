import {addClip, clipLine, fileNames, findClips, kindOf, wanted} from '../extension/clipList.js';

let failed = 0;
function same(got, expected, what) {
    if (JSON.stringify(got) === JSON.stringify(expected))
        return;
    failed++;
    printerr(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(expected)}`);
}
const text = (id, kept = false) => ({id, kind: 'text', text: id, kept});
const ids = clips => clips.map(({id}) => id).join(' ');

same(wanted(['text/plain;charset=utf-8', 'x-kde-passwordManagerHint']), null, 'a password is not kept');
same(wanted(['text/plain', 'text/uri-list']), {kind: 'files', mime: 'text/uri-list'}, 'files come with their names as text');
same(wanted(['text/html', 'image/png']), {kind: 'picture', mime: 'image/png'}, 'a picture from a page');
same(wanted(['chromium/x-web-custom-data']), null, 'nothing that can be shown');
same(['https://starling.dev/a?b=1', ' #2f7cf6\n', '#2f7', 'see https://a.bc', '#12345'].map(kindOf), ['link', 'colour', 'colour', 'text', 'text'], 'links and colours');

same(ids(addClip([text('a'), text('b')], text('b'))), 'b a', 'copied again, it comes to the front');
same(addClip([text('a', true)], text('a')), [text('a', true)], 'and stays kept');
let many = [text('mine', true)];
for (let i = 0; i < 70; i++)
    many = addClip(many, text(`t${i}`));
same([many.length, many[0].id, many.at(-1).id], [61, 't69', 'mine'], 'the oldest make way, but not what is kept');
let pictures = [text('words')];
for (let i = 0; i < 20; i++)
    pictures = addClip(pictures, {id: `p${i}`, kind: 'picture'});
same([pictures.length, pictures.at(-1).id], [13, 'words'], 'pictures don’t push texts out');

const files = 'file:///home/me/A%20plan.pdf\r\nfile:///home/me/Work/\r\n';
same(fileNames(files), ['A plan.pdf', 'Work'], 'names of files');
same([{kind: 'files', text: files}, {kind: 'text', text: '  two\n  lines '}, {kind: 'picture'}].map(clipLine), ['A plan.pdf and 1 more', 'two lines', 'Picture'], 'one line for each');
const list = [text('cargo test'), text('Cargo build', true), {id: 'f', kind: 'files', text: files}];
same([ids(findClips(list, '')), ids(findClips(list, 'TEST car')), ids(findClips(list, 'plan')), ids(findClips(list, 'zebra'))],
    ['Cargo build cargo test f', 'cargo test', 'f', ''], 'searching');
same([ids(findClips(list, '', 'Files')), ids(findClips(list, 'test', 'Texts')), ids(findClips(list, '', 'Pictures'))], ['f', 'cargo test', ''], 'only one kind');

if (failed)
    imports.system.exit(1);
print('clipList: ok');
