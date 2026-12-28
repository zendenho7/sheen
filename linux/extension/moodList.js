/**
 * Rules for moods, without a desktop: which there are, how each looks at first, and which open window goes where.
 *
 * A mood is one of Roost's modes with a look and the windows that were kept for it. A look is {picture, own, dark,
 * accent}: `picture` names one of Sheen's, `own` is GNOME's settings for the person's. A place is {app, screen, space, x, y,
 * width, height, full}, in parts of the screen.
 */

/** How each looks until the person changes it. Everyday has none: it is how the desktop was before the first mood. */
const LOOKS = {
    'Focus': {picture: 'focus', dark: true, accent: 'Sky'},
    'Full power': {picture: 'power', dark: true, accent: 'Violet'},
    'Film': {picture: 'film', dark: true, accent: 'Rose'},
    'Present': {picture: 'present', dark: false, accent: 'Sky'},
    'Night': {picture: 'night', dark: true, accent: 'Amber'},
};
/** What Roost does in each. */
const NOTES = {
    'Everyday': 'Balanced, nothing held back', 'Focus': 'One calm light, no messages', 'Full power': 'All its speed, stays awake',
    'Film': 'Low light, no messages', 'Present': 'Bright screens, no messages', 'Night': 'Quiet, dim and warm',
};
const ICONS = {
    'Everyday': 'user-home', 'Focus': 'view-reveal', 'Full power': 'power-profile-performance',
    'Film': 'camera-video', 'Present': 'x-office-presentation', 'Night': 'weather-clear-night',
};
export const FIRST = 'Everyday';

/** The name of a mood's picture. */
export const iconOf = name => `${ICONS[name] ?? 'computer'}-symbolic`;

/** The moods: Roost's `modes` when it is there, else the same six without what Roost does. */
export function moodsOf(modes) {
    if (!modes?.length)
        return Object.keys(NOTES).map(name => ({name, note: 'A look and your windows'}));
    return modes.map(({name, about}) => ({name, note: NOTES[name] ?? about}));
}

/** The look of a mood, or null when it has none yet. */
export function lookOf(name, looks) {
    return looks[name] ?? LOOKS[name] ?? null;
}

/**
 * Which of the `open` windows, {app, x, y}, goes to which of the `wanted` places: the nearest one of the same program.
 * Returns {moves: [[place, window]], missing: [place], others: [window]}.
 */
export function pair(wanted, open) {
    const left = new Set(open), moves = [], missing = [];
    for (const place of wanted) {
        const far = each => Math.hypot(each.x - place.x, each.y - place.y);
        const [nearest] = [...left].filter(each => each.app === place.app).sort((a, b) => far(a) - far(b));
        if (nearest) {
            left.delete(nearest);
            moves.push([place, nearest]);
        } else {
            missing.push(place);
        }
    }
    return {moves, missing, others: [...left]};
}

/** A place in pixels, of a screen that is {x, y, width, height}. */
export function placeOn(area, place) {
    const at = part => Math.round(part);
    return {
        x: at(area.x + place.x * area.width), y: at(area.y + place.y * area.height),
        width: at(place.width * area.width), height: at(place.height * area.height),
    };
}

/** The places in what a file said, without those that make no sense. */
export function soundPlaces(said) {
    const number = value => Number.isFinite(value) && Math.abs(value) <= 4;
    return (Array.isArray(said) ? said : []).filter(place => typeof place?.app === 'string' &&
        [place.x, place.y, place.width, place.height].every(number) && place.width > 0 && place.height > 0).slice(0, 40);
}

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
export function windowsText(count) {
    return `${NUMBERS[count] ?? count} window${count === 1 ? '' : 's'}`;
}

/** "Yesterday, 18:42". Both are Dates. */
export function whenText(at, now) {
    const day = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const days = Math.round((day(now) - day(at)) / 86400000);
    const name = days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? at.toLocaleDateString('en-GB', {weekday: 'long'})
        : at.toLocaleDateString('en-GB', {day: 'numeric', month: 'long'});
    return `${name}, ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}
