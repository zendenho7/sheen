/**
 * Rules for the island, without a desktop: what it tells first, what stands beside it, and login codes.
 */

/** What comes and goes by itself. It is told at once, whatever was chosen. */
const PASSING = ['level', 'sent', 'message', 'shot', 'here', 'ran', 'due', 'limit', 'buds', 'update', 'over'];
/** What waits for the person. It opens when it is new, and shrinks again over a window. */
const WAITING = ['ask', 'meet'];
/** What goes on. */
const GOING = ['use', 'run', 'timer', 'load', 'music', 'working'];
/** What is worth a place beside the island while it tells something else. */
const BESIDE = ['ask', 'meet', 'use', 'run', 'timer', 'load', 'music'];
/** What keeps to the place beside the island unless the person turns to it. */
const ASIDE = 'load';

/**
 * All there is to tell, the most urgent first: what just happened, what waits for the person, what goes
 * on. `there` holds a truthy value for each of these. The time is always last, so there is always one.
 */
export function inOrder(there) {
    return [...PASSING, ...WAITING, ...GOING].filter(kind => there[kind]).concat('rest');
}

/** {first, beside}: what the island tells, and what stands beside it or null. `chosen` is what the person turned to. */
export function pick(order, chosen) {
    const [top] = order.filter(kind => kind !== ASIDE);
    const first = PASSING.includes(top) || !order.includes(chosen) ? top : chosen;
    return {first, beside: order.find(kind => kind !== first && BESIDE.includes(kind)) ?? null};
}

/** What the person can turn to. */
export function choices(order) {
    return order.filter(kind => !PASSING.includes(kind));
}

/** Whether the island shrinks to a line over a window: not for what just happened, nor for what is new and waits. */
export function shrinks({first, covered, called, fresh}) {
    return covered && !called && !PASSING.includes(first) && !(WAITING.includes(first) && fresh);
}

// Three groups of digits or more are a telephone number.
const CODE = '(?:[A-Z]-)?(\\d{3}[ -]\\d{3}|\\d{4,8})(?![\\d.,]*\\d|[ -]\\d{3})';
const NAMES = '(?:code|otp|pin|passcode)';
const BEFORE = new RegExp(`(?<!\\b(?:exit|error|status|zip|area|post) )\\b${NAMES}\\b(?:\\s*[:=-]\\s*|\\s+(?:is|for|to|von|ist)\\b[^\\d\\n]{0,40}|\\s+)${CODE}`, 'gi');
const AFTER = new RegExp(`(?<![\\d.,-])${CODE}\\s+(?:is|as)\\s+(?:your|the)\\b[^\\n]{0,40}\\b${NAMES}\\b`, 'gi');

/** Something like 2026 is a year, unless the words right before it say that it is the code, and it does not begin a date. */
function isYear([whole, number], rest) {
    const said = /^\S+\s*(?:[:=]\s*|\s(?:is|to|ist)\s+)$/i.test(whole.slice(0, whole.lastIndexOf(number)));
    return /^(?:19|20)\d\d$/.test(number) && (!said || /^(?:[-/:]|\.\d)/.test(rest));
}

/** The login code in a message, digits only, or null. A number counts only when the message calls it a code. */
export function codeIn(text) {
    const before = [...text.matchAll(BEFORE)].find(found => !isYear(found, text.slice(found.index + found[0].length)));
    const found = before ?? text.matchAll(AFTER).next().value;
    return found ? found[1].replace(/\D/g, '') : null;
}

const NAMED = {lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&'};

/** The text of a notification on one line. With `markup` it is written with tags and signs like `&lt;`, which are taken out. */
export function plainText(body, markup) {
    const text = !markup ? body ?? '' : (body ?? '').replace(/<[^>]*>/g, '').replace(/&(?:(lt|gt|quot|apos|amp)|#(\d{1,7})|#x([\da-f]{1,6}));/gi, (all, name, ten, hex) => {
        const code = ten ? +ten : parseInt(hex, 16);
        return name ? NAMED[name.toLowerCase()] : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    });
    return text.replace(/\s+/g, ' ').trim();
}

/** "0:09", "18:32", "1:05:00". A second that has begun counts, so a timer starts at its full length. */
export function clockLeft(ms) {
    const all = Math.max(0, Math.ceil(ms / 1000));
    const [hours, minutes, seconds] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
    const two = n => String(n).padStart(2, '0');
    return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

/** The same for time that has gone: only whole seconds count. */
export function clockGone(ms) {
    return clockLeft(Math.floor(ms / 1000) * 1000);
}

/** A change as people read it: "feat(linux): a shelf for files" is "A shelf for files". */
export function changeText(line) {
    const text = line.replace(/^\w+(\([^)]*\))?!?:\s*/, '');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What `sheen update --check` says, {commit, changes}, or null when it is anything else. */
export function newsIn(said) {
    try {
        const {commit, changes} = JSON.parse(said);
        return typeof commit === 'string' && Array.isArray(changes) && changes.every(change => typeof change === 'string') ? {commit, changes} : null;
    } catch {
        return null;
    }
}

const MINUTE = 60000;
/** From how long before its start until how long after it a meeting is told, in milliseconds. */
const BEFORE_IT = 5 * MINUTE;
const INTO_IT = 10 * MINUTE;

/** The meeting to tell now, or null. Each event is {id, name, begin, end} in milliseconds; `seen` holds ids that were sent away. */
export function meetingNow(events, now, seen) {
    return events.filter(({id, begin, end}) => !seen.has(id) && end - begin < 24 * 60 * MINUTE &&
        now >= begin - BEFORE_IT && now < Math.min(end, begin + INTO_IT))
        .sort((a, b) => Math.abs(a.begin - now) - Math.abs(b.begin - now))[0] ?? null;
}

/** "In 4 min", "Now", "Began 3 min ago". */
export function untilText(begin, now) {
    const minutes = Math.ceil((begin - now) / MINUTE);
    if (minutes > 0)
        return `In ${minutes} min`;
    return minutes === 0 ? 'Now' : `Began ${-minutes} min ago`;
}

/** Where meetings are held. Only links to these get a button. */
const ROOMS = ['meet.google.com', 'zoom.us', 'teams.microsoft.com', 'teams.live.com', 'webex.com', 'whereby.com', 'meet.jit.si', 'app.slack.com', 'discord.gg'];

/** The link to join a meeting in the text of a calendar entry (iCalendar), or null. */
export function joinLink(entry) {
    // Long lines are folded there, and commas, semicolons and line ends are marked.
    const text = entry.replace(/\r?\n[ \t]/g, '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
    for (const [link, host] of text.matchAll(/https:\/\/([a-z0-9.-]+)\/[^\s<>"']+/gi)) {
        if (ROOMS.some(room => host.toLowerCase() === room || host.toLowerCase().endsWith(`.${room}`)))
            return link.replace(/[).,;]+$/, '');
    }
    return null;
}

/** {part, left} of a command that began at `began` and usually takes `usual`: 0 to 1, and milliseconds. Null when that is not known. */
export function progress({began, usual}, now) {
    // It is never full before the end, however long it takes this time.
    return usual ? {part: Math.min(0.97, (now - began) / usual), left: Math.max(0, usual - (now - began))} : null;
}

/** What a new agent should do, in what was typed, or null: "agent fix the tests". */
export function taskIn(text) {
    return /^agent\s+(\S.*)$/is.exec(text.trim())?.[1] ?? null;
}

/** The minutes of a timer in what was typed, or null: "timer 10", "25 min", "timer 1 h". A number alone is none. */
export function minutesIn(text) {
    const found = /^(timer\s+)?(\d{1,3})\s*(m|min|mins|minutes?|h|hours?)?$/i.exec(text.trim());
    if (!found || !found[1] && !found[3])
        return null;
    const minutes = +found[2] * (/^h/i.test(found[3] ?? '') ? 60 : 1);
    return minutes > 0 && minutes <= 24 * 60 ? minutes : null;
}
