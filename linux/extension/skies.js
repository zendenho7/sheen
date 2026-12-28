/**
 * Rules for the weather, without a desktop: what Open-Meteo's answer means in a few words.
 */

/** Its codes for the weather, as [from, words, icon by day, icon by night]. */
const SKIES = [
    [0, 'Clear', 'weather-clear', 'weather-clear-night'], [2, 'Some clouds', 'weather-few-clouds', 'weather-few-clouds-night'],
    [3, 'Cloudy', 'weather-overcast'], [45, 'Fog', 'weather-fog'], [51, 'Drizzle', 'weather-showers-scattered'], [61, 'Rain', 'weather-showers'],
    [71, 'Snow', 'weather-snow'], [80, 'Showers', 'weather-showers-scattered'], [85, 'Snow showers', 'weather-snow'], [95, 'Thunder', 'weather-storm'],
];
const WET = 51;
/** From which chance of rain on it is worth a word, in per cent. */
const LIKELY = 50;

/** {degrees, words, icon} of an answer with `current` and `hourly`, or null when it is none. */
export function sky(said) {
    const {temperature_2m: degrees, weather_code: code, is_day: day} = said?.current ?? {};
    if (typeof degrees !== 'number' || typeof code !== 'number')
        return null;
    const [, words, byDay, byNight = byDay] = SKIES.findLast(([from]) => code >= from) ?? SKIES[0];
    const chances = said.hourly?.precipitation_probability ?? [], times = said.hourly?.time ?? [];
    let later = '';
    if (code < WET) {
        const wet = chances.findIndex(chance => chance >= LIKELY);
        later = wet < 0 ? 'dry today' : `rain from ${times[wet]?.slice(11, 16) ?? 'soon'}`;
        // Hardly any answer covers a day that is nearly over.
        if (wet < 0 && !chances.length)
            later = '';
    } else {
        const dry = chances.findIndex(chance => chance < LIKELY);
        later = dry > 0 ? `until ${times[dry]?.slice(11, 16)}` : '';
    }
    return {degrees: `${Math.round(degrees)}°`, words: [words, later].filter(Boolean).join(code < WET ? ', ' : ' '), icon: `${day === 0 ? byNight : byDay}-symbolic`};
}

/** The towns of an answer to a search: {name, where, latitude, longitude}. */
export function towns(said) {
    return (said?.results ?? []).filter(({name, latitude, longitude}) => name && typeof latitude === 'number' && typeof longitude === 'number')
        .map(({name, admin1, country, latitude, longitude}) => ({name, where: [admin1, country].filter(Boolean).join(', '), latitude, longitude}));
}
