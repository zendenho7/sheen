/**
 * Rules for the files that were open lately, without a desktop.
 */

const NAMES = {lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&'};

/** The addresses of files in the list that programs share (`recently-used.xbel`), the last used first, at most `most`. */
export function recentFiles(text, most) {
    const found = [];
    for (const [tag] of text.matchAll(/<bookmark\s[^>]*>/g)) {
        const said = name => (new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '').replace(/&(\w+);/g, (all, letters) => NAMES[letters] ?? all);
        const uri = said('href');
        if (uri.startsWith('file://'))
            found.push({uri, at: said('visited') > said('modified') ? said('visited') : said('modified')});
    }
    return found.sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0).slice(0, most).map(({uri}) => uri);
}
