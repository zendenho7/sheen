/**
 * What can be set, how it is set at first, and which values are taken from a file. Without a desktop.
 */

/** Colours that mark what is on: for a dark ground, for text on it, for a light ground, and under the pointer. */
export const ACCENTS = {
    Teal: ['#6fdcc8', '#06241f', '#0b7f74', '#97ebdb'],
    Violet: ['#b3a4ff', '#170d3d', '#5a45c9', '#cabfff'],
    Sky: ['#7fc4ff', '#04203a', '#1467b3', '#a6d6ff'],
    Rose: ['#ff9fc0', '#3a0a1e', '#b8336a', '#ffbdd4'],
    Amber: ['#ffc07a', '#2e1800', '#a35a10', '#ffd4a3'],
};
/** Where the web is searched, with the words at the end. */
export const ENGINES = {
    Google: 'https://www.google.com/search?q=', DuckDuckGo: 'https://duckduckgo.com/?q=', Brave: 'https://search.brave.com/search?q=',
};
/** What is one of a few. */
export const CHOICES = {
    accent: Object.keys(ACCENTS), motion: ['Lively', 'Calm', 'None'], engine: Object.keys(ENGINES), unit: ['Celsius', 'Fahrenheit'],
};

export const DEFAULTS = {
    accent: 'Teal', album: true, motion: 'Lively', swell: true, moodLook: true,
    dockHides: true, everyScreen: true, previews: true,
    tileMusic: true, tileAgents: true, tileLimits: true, tileModel: true, tileComputer: true,
    isleThin: true, isleAsk: true, isleMeet: true, isleCode: true, isleMusic: true, isleWork: true, isleRun: true, isleLoad: true, isleUse: true,
    isleMessage: true, isleShot: true, isleBuds: true, isleLevel: true,
    engine: 'Google', findFiles: true, recents: true,
    keySuper: true, keyClips: true, keySwitch: true, keyMoods: true,
    clips: true, updates: true, warn: true, awake: false,
    /** {name, latitude, longitude}, or null for no weather. */
    town: null, unit: 'Celsius',
    /** Whether the first run is over. */
    welcomed: false,
};

function fits(name, value) {
    if (name === 'town') {
        return value === null || typeof value?.name === 'string' && Math.abs(value.latitude) <= 90 && Math.abs(value.longitude) <= 180;
    }
    return CHOICES[name]?.includes(value) ?? typeof value === typeof DEFAULTS[name];
}

/** All settings: those in `said` that are known and make sense, and else how they are at first. */
export function settled(said) {
    return Object.fromEntries(Object.entries(DEFAULTS).map(([name, first]) => [name, fits(name, said?.[name]) ? said[name] : first]));
}
