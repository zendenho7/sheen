/**
 * Rules for what was copied, without a desktop: what is kept, in which order, and what a search finds.
 *
 * A clip is {id, kind, text, bytes, mime, at, kept}. `kind` is 'text', 'link', 'colour', 'files' or 'picture'; a picture has
 * `bytes` and `mime`, the others have `text`.
 */

/** How many stay, not counting those that were kept by hand. */
const OTHERS = 60;
const PICTURES = 12;
/** What a password manager says beside a password. */
const SECRET = ['x-kde-passwordManagerHint', 'application/x-nspasteboard-concealed-type'];

/** What to read of something copied that comes in these `types`: {kind, mime}, or null when it is not to be kept. */
export function wanted(types) {
    if (types.some(type => SECRET.includes(type)))
        return null;
    const find = (...names) => names.find(name => types.includes(name));
    const files = find('text/uri-list');
    if (files)
        return {kind: 'files', mime: files};
    const text = find('text/plain;charset=utf-8', 'UTF8_STRING', 'text/plain');
    if (text)
        return {kind: 'text', mime: text};
    const picture = find('image/png', 'image/jpeg', 'image/webp');
    return picture ? {kind: 'picture', mime: picture} : null;
}

/** 'link' or 'colour' when the text is nothing else, or 'text'. */
export function kindOf(text) {
    const trimmed = text.trim();
    if (/^https?:\/\/\S{4,}$/i.test(trimmed))
        return 'link';
    return /^#(?:[0-9a-f]{6}|[0-9a-f]{3})$/i.test(trimmed) ? 'colour' : 'text';
}

/** `clips` with `clip` in front, the same one only once. The oldest make way, but never what was kept by hand. */
export function addClip(clips, clip) {
    const known = clips.find(({id}) => id === clip.id);
    const all = [{...clip, kept: !!known?.kept}, ...clips.filter(other => other !== known)];
    const left = {true: PICTURES, false: OTHERS};
    return all.filter(({kind, kept}) => kept || left[kind === 'picture']-- > 0);
}

/** The names of copied files, from their addresses. */
export function fileNames(uris) {
    return uris.split(/\r?\n/).filter(line => line && !line.startsWith('#')).map(uri => {
        const name = uri.replace(/\/$/, '').split('/').at(-1);
        try {
            return decodeURIComponent(name);
        } catch {
            return name;
        }
    });
}

/** One line that stands for it. */
export function clipLine({kind, text}) {
    if (kind === 'picture')
        return 'Picture';
    if (kind === 'files') {
        const [first, ...more] = fileNames(text);
        return more.length ? `${first} and ${more.length} more` : first ?? '';
    }
    // Somebody may have copied a book.
    return text.trimStart().slice(0, 300).replace(/\s+/g, ' ').trim();
}

/** What the list can be cut down to: a name, and the kinds of clips under it. */
export const KINDS = {All: null, Pictures: ['picture', 'colour'], Texts: ['text', 'link'], Files: ['files']};

/** Those under the name `only` in `KINDS` that hold every word of `query`; what was kept by hand comes first. */
export function findClips(clips, query, only = 'All') {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = clips.filter(({kind, text}) => {
        const all = `${kind} ${kind === 'files' ? fileNames(text).join(' ') : (text ?? '').slice(0, 20000)}`.toLowerCase();
        return (KINDS[only]?.includes(kind) ?? true) && words.every(word => all.includes(word));
    });
    return [...found.filter(clip => clip.kept), ...found.filter(clip => !clip.kept)];
}
