/**
 * Rules for what the live tiles say, without a desktop: short numbers, times and which limit counts.
 */

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** From here on a limit is shown as nearly used up, in per cent. */
export const NEARLY = 85;

/** "987", "12.3K", "4.6M", "125M": never more than three digits. */
export function amount(n) {
    for (const [size, letter] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
        // 999,950 would else be "1000K".
        if (n >= size * 0.9995) {
            const part = n / size;
            return `${part >= 99.95 ? Math.round(part) : part.toFixed(1).replace(/\.0$/, '')}${letter}`;
        }
    }
    return String(Math.round(n));
}

/** What stands on an app's icon for so many alerts: "3", "99+", and nothing for none. */
export function alertText(count) {
    return count > 99 ? '99+' : count > 0 ? String(count) : '';
}

/** The number an app shows docks, from what it said to them. A browser tells of its downloads that way, which are no alerts. */
export function ownCount(values) {
    return values?.['count-visible'] && !values['progress-visible'] ? Math.max(0, Number(values.count) || 0) : 0;
}

/** How many of an app's notifications wait: not those only meant for a moment, nor those for which `seen` returns true. */
export function waitingCount(notes, seen) {
    return notes.filter(note => !note.isTransient && !seen(note)).length;
}

/** "$0.42", "$51.34", "$1,204". */
export function money(dollars) {
    if (dollars >= 1000)
        return `$${Math.round(dollars).toString().replace(/\B(?=(\d{3})+$)/g, ',')}`;
    return `$${dollars.toFixed(2)}`;
}

/** A length of time in one unit, rounded down: "now", "12 min", "3 h", "2 days". */
export function lengthText(ms) {
    if (ms < MINUTE)
        return 'now';
    if (ms < HOUR)
        return `${Math.floor(ms / MINUTE)} min`;
    if (ms < DAY)
        return `${Math.floor(ms / HOUR)} h`;
    const days = Math.floor(ms / DAY);
    return days === 1 ? '1 day' : `${days} days`;
}

/** Gigabytes as people read them on the box: "0.4", "14.1", "121". */
export function gigabytes(bytes) {
    const size = bytes / 2 ** 30;
    return size >= 99.95 ? String(Math.round(size)) : size.toFixed(1).replace(/\.0$/, '');
}

/**
 * The limit that will stop somebody first: {account, window}, or null. Accounts that can't be used
 * now don't count, nor do limits of a single model, since work can go on with another.
 */
export function tightest(accounts) {
    const all = accounts.filter(account => !account.trouble).flatMap(account => account.windows
        .filter(window => window.used !== null && ['5 hours', 'Week'].includes(window.name))
        .map(window => ({account, window})));
    return all.reduce((most, next) => !most || next.window.used > most.window.used ? next : most, null);
}

/** The two lines of the agents tile. */
export function agentWords({asking, working, done}) {
    const says = [
        asking && (asking === 1 ? '1 needs you' : `${asking} need you`),
        working && `${working} working`,
        done && `${done} to read`,
    ].filter(Boolean);
    return [says[0] ?? 'All quiet', says[1] ?? (says.length ? 'Nothing else' : 'Nobody works')];
}

const readable = question => !question.cut && question.text.length <= 600 && question.text.split('\n').length <= 12;

/** Whether a question can be allowed here: only when a person can read all of it. */
export function canAllow(question) {
    return question.yes_or_no && readable(question);
}

/** Whether its options can stand here: a few short ones, under a question that can be read in full. */
export function canPick(question) {
    const {options = []} = question;
    return options.length > 0 && options.length <= 6 && options.every(option => option.length <= 60) && readable(question);
}

/** Whether one can write back. A no with a reason is always safe; anything else is written to what can be read. */
export function canWrite(question) {
    return question.yes_or_no || (question.words || !!question.options?.length) && readable(question);
}

/** What one's own words mean as an answer to it. */
export function written(question, text) {
    return {say: question.yes_or_no ? 'no' : question.words ? 'text' : 'instead', text: text.trim()};
}

const plain = name => (name ?? '').toLowerCase().replace(/\.desktop$/, '').replace(/[^\p{L}\p{N}]/gu, '');

/** Whether what a sound is called is what an app is called. Snaps are `spotify_spotify`, others `org.gnome.Music`. */
export function belongs(sounds, names) {
    const own = new Set(names.flatMap(name => [plain(name), plain((name ?? '').replace(/\.desktop$/, '').split(/[._]/).at(-1))]).filter(Boolean));
    return sounds.some(sound => own.has(plain(sound)));
}
