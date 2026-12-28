/**
 * Rules for downloads, without a desktop: which files are one that still arrives, what to call it, and how to say how far it is.
 */

/** Chrome and its kin, Firefox, and what others do. */
const ENDS = /\.(crdownload|part|partial|download|opdownload)$/i;

export function arriving(name) {
    return ENDS.test(name);
}

/** The name it will have: `film.mp4.crdownload` and Firefox's `film.Xy12ab3C.mp4.part` are both "film.mp4". */
export function titleOf(name) {
    if (/^(Unconfirmed \d+|\.com\.google\.Chrome\..*)\.crdownload$/i.test(name))
        return 'A download';
    const whole = name.replace(ENDS, '');
    return /\.part$/i.test(name) ? whole.replace(/\.[\w-]{8}(\.\w{1,5}(\.\w{1,3})?)$/, '$1') : whole;
}

/** How far all are, 0 to 1, from what the browsers tell. Null when none does or it is no number to go by. */
export function partOf(told) {
    const parts = told.filter(part => part > 0 && part <= 1);
    return parts.length === 1 ? parts[0] : null;
}

/** "640 KB", "12 MB", "28.4 GB", as shops and browsers count. */
export function sizeText(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let n = bytes, at = 0;
    while (n >= 999.5 && at < units.length - 1) {
        n /= 1000;
        at++;
    }
    return `${n >= 100 || at < 3 ? Math.round(n) : Number(n.toFixed(1))} ${units[at]}`;
}

/** "42%  ·  12 GB  ·  3 min left", or "12 GB so far  ·  31 MB a second" when nobody says how much it will be. */
export function progressText({got, part, left, checking, speed}) {
    if (checking)
        return 'Nearly there, it is being checked';
    if (part === null)
        return [`${sizeText(got)} so far`, speed && `${sizeText(speed)} a second`].filter(Boolean).join('  ·  ');
    const time = left === null || left === undefined ? null : left < 60 ? 'less than a minute left' : left < 5400 ? `${Math.round(left / 60)} min left` : `${Math.round(left / 3600)} h left`;
    return [`${Math.floor(part * 100)}%`, sizeText(got), time].filter(Boolean).join('  ·  ');
}
