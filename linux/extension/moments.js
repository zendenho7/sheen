/**
 * Rules for the island, without a desktop: what it tells first, what stands beside it, and login codes.
 */

/** What comes and goes by itself. It is told at once, whatever was chosen. */
const PASSING = ['level', 'message', 'limit', 'over'];
/** What is worth a place beside the island while it tells something else. */
const BESIDE = ['ask', 'use', 'timer', 'music'];

/**
 * All there is to tell, the most urgent first: what just happened, what waits for the person, what goes
 * on. `there` holds a truthy value for each of these. The time is always last, so there is always one.
 */
export function inOrder(there) {
    return [...PASSING, 'ask', 'use', 'timer', 'music', 'working'].filter(kind => there[kind]).concat('rest');
}

/** {first, beside}: what the island tells, and what stands beside it or null. `chosen` is what the person turned to. */
export function pick(order, chosen) {
    const first = PASSING.includes(order[0]) || !order.includes(chosen) ? order[0] : chosen;
    return {first, beside: order.find(kind => kind !== first && BESIDE.includes(kind)) ?? null};
}

/** What the person can turn to. */
export function choices(order) {
    return order.filter(kind => !PASSING.includes(kind));
}

/** Whether the island shrinks to a line over a window: not for what just happened, nor for a fresh question. */
export function shrinks({first, covered, called, fresh}) {
    return covered && !called && !PASSING.includes(first) && !(first === 'ask' && fresh);
}

const CODE = '(?:[A-Z]-)?(\\d{3}[ -]\\d{3}|\\d{4,8})(?![\\d.,]*\\d)';
const NAMES = '(?:code|otp|pin|passcode)';
const BEFORE = new RegExp(`(?<!\\b(?:exit|error|status|zip|area|post) )\\b${NAMES}\\b(?:\\s*[:=-]\\s*|\\s+(?:is|for|to|von|ist)\\b[^\\d\\n]{0,40}|\\s+)${CODE}`, 'i');
const AFTER = new RegExp(`(?<![\\d.,-])${CODE}\\s+(?:is|as)\\s+(?:your|the)\\b[^\\n]{0,40}\\b${NAMES}\\b`, 'i');

/** The login code in a message, digits only, or null. A number counts only when the message calls it a code. */
export function codeIn(text) {
    const found = BEFORE.exec(text) ?? AFTER.exec(text);
    return found ? found[1].replace(/\D/g, '') : null;
}

/** "0:09", "18:32", "1:05:00". A second that has begun counts, so a timer starts at its full length. */
export function clockLeft(ms) {
    const all = Math.max(0, Math.ceil(ms / 1000));
    const [hours, minutes, seconds] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
    const two = n => String(n).padStart(2, '0');
    return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}
