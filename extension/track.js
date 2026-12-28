/**
 * What a media player says about itself, made safe to show.
 *
 * Owns the rules for reading MPRIS metadata, which players fill in loosely. It knows
 * nothing of D-Bus or of actors, so plain gjs can test it. Start at `readTrack`.
 */

/** The song in `metadata` (plain values by MPRIS name). Length is in seconds, 0 when unknown. */
export function readTrack(metadata) {
    const text = value => typeof value === 'string' ? value : '';
    const artists = metadata['xesam:artist'];
    const length = Number(metadata['mpris:length']);
    return {
        id: text(metadata['mpris:trackid']),
        title: text(metadata['xesam:title']),
        artist: Array.isArray(artists) ? artists.filter(a => typeof a === 'string' && a).join(', ') : text(artists),
        cover: text(metadata['mpris:artUrl']),
        length: length > 0 ? length / 1e6 : 0,
    };
}

/** Seconds as `m:ss`, or `h:mm:ss` from an hour on. */
export function clockText(seconds) {
    const all = Math.max(0, Math.floor(seconds));
    const two = n => String(n).padStart(2, '0');
    const hours = Math.floor(all / 3600), minutes = Math.floor(all / 60) % 60;
    return hours ? `${hours}:${two(minutes)}:${two(all % 60)}` : `${minutes}:${two(all % 60)}`;
}

/** The repeat setting that follows `status` when its button is pressed. */
export function nextRepeat(status) {
    return {None: 'Playlist', Playlist: 'Track', Track: 'None'}[status] ?? 'None';
}

/**
 * The colour a cover is remembered by, as [r, g, b] of 0 to 255: its average, where vivid
 * pixels count for more than grey ones. `pixels` is rows of `channels` bytes, `stride` apart.
 */
export function coverColour(pixels, width, height, stride, channels) {
    let red = 0, green = 0, blue = 0, total = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = y * stride + x * channels;
            const [r, g, b] = [pixels[at], pixels[at + 1], pixels[at + 2]];
            const weight = 1 + (Math.max(r, g, b) - Math.min(r, g, b)) / 8;
            red += r * weight;
            green += g * weight;
            blue += b * weight;
            total += weight;
        }
    }
    return total ? [red, green, blue].map(sum => Math.round(sum / total)) : [128, 128, 128];
}
