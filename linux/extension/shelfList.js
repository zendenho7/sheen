/**
 * The list of files on the shelf, shared by the shell and the shelf's window. Each is an address like file:///home/….
 */

import Gio from 'gi://Gio';

/** How many there is room for. The oldest makes way. */
const MOST = 12;

/** The files in `list` that are still there. */
export function readShelf(list) {
    try {
        const uris = JSON.parse(new TextDecoder().decode(list.load_contents(null)[1]));
        return uris.filter(uri => Gio.File.new_for_uri(uri).query_exists(null));
    } catch {
        return [];
    }
}

/** `uris` with `more` in front, each once. Only files on this computer count: anything else could not be dragged on. */
export function addFiles(uris, more) {
    const fresh = more.filter(uri => uri.startsWith('file:///'));
    return [...new Set([...fresh, ...uris])].slice(0, MOST);
}
