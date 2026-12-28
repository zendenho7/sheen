/**
 * Rules for the to-dos, without a desktop: what a typed line means, and the order they stand in.
 */

const HOUR = 3600000;
const MINUTE = 60000;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** When something is due on a day without a time, as an hour of it. */
const MORNING = 9;
/** Nobody reads a longer list. */
export const MOST = 100;

/**
 * What a line means: {text, due}, with the words for the time taken out of the text, and `due` in Unix milliseconds or null.
 * It knows "in 20 min", "today", "tomorrow", the days of the week, and "at 3 pm" or "15:30".
 */
export function understand(line, now) {
    let text = ` ${line.replace(/\s+/g, ' ').trim()} `, day = null, clock = null;
    const take = (pattern, use) => {
        const found = pattern.exec(text);
        if (!found || use(found) === false)
            return;
        text = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`;
    };
    let due = null;
    take(/ in (\d{1,3}) ?(min|mins|minutes?|h|hours?) /i, ([, n, unit]) => {
        due = now + n * (unit[0].toLowerCase() === 'h' ? HOUR : MINUTE);
    });
    if (due === null) {
        take(/ (?:on )?(today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day) /i, ([, name]) => {
            const word = name.toLowerCase(), at = DAYS.indexOf(word);
            // A day of the week is the next one, and never today.
            day = word === 'today' ? 0 : word === 'tomorrow' ? 1 : (at - new Date(now).getDay() + 6) % 7 + 1;
        });
        take(/ (?:at )?(\d{1,2})(?::(\d{2}))? ?(am|pm) | (?:at )?(\d{1,2}):(\d{2}) | at (\d{1,2}) /i, ([, h12, m12 = 0, half, h24, m24, whole]) => {
            const hour = half ? h12 % 12 + (half.toLowerCase() === 'pm' ? 12 : 0) : Number(h24 ?? whole);
            const minute = Number(half ? m12 : m24 ?? 0);
            if (hour > 23 || minute > 59 || half && (h12 < 1 || h12 > 12))
                return false;
            clock = [hour, minute];
        });
        if (day !== null || clock) {
            const at = new Date(now);
            at.setDate(at.getDate() + (day ?? 0));
            at.setHours(...clock ?? [MORNING, 0], 0, 0);
            // A time that is over today means tomorrow.
            if (day === null && at.getTime() <= now)
                at.setDate(at.getDate() + 1);
            due = at.getTime();
        }
    }
    text = text.replace(/\s+/g, ' ').trim();
    return {text: text || line.trim(), due};
}

/** "Today 15:00", "Tomorrow", "Fri 9:30", "4 Jan": when it is due, as briefly as it can be said. */
export function dueText(due, now) {
    const at = new Date(due), midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const days = Math.floor((new Date(due).setHours(0, 0, 0, 0) - midnight.getTime()) / (24 * HOUR) + 0.5);
    const clock = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
    if (days === 0)
        return `Today ${clock}`;
    if (days === 1)
        return `Tomorrow ${clock}`;
    if (days > 1 && days < 7)
        return `${at.toLocaleDateString('en-GB', {weekday: 'short'})} ${clock}`;
    return at.toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
}

/** Open ones first, those with a time by their time; then what is done, the newest first. */
export function ordered(todos) {
    const place = ({done, due}) => done ? Infinity : due ?? Number.MAX_SAFE_INTEGER;
    return [...todos].sort((a, b) => a.done && b.done ? b.done - a.done : place(a) - place(b));
}

/** Only what is a to-do, from a file that somebody may have changed. */
export function known(said) {
    return (Array.isArray(said) ? said : [])
        .filter(each => typeof each?.id === 'string' && typeof each.text === 'string')
        .map(({id, text, due, done, told}) => ({id, text, due: Number.isFinite(due) ? due : null, done: Number.isFinite(done) ? done : 0, told: !!told}))
        .slice(0, MOST);
}
