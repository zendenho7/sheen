/**
 * Rules for what this computer does, without a desktop: its network, from the numbers of the kernel.
 */

/** Interfaces that carry what another one carries already. */
const INNER = /^(lo|docker|br-|veth|virbr|tailscale|tun|wg|zt|podman)/;

/** Bytes that came and went over the network until now, from the text of `/proc/net/dev`. */
export function traffic(text) {
    let down = 0, up = 0;
    for (const line of text.split('\n')) {
        const [name, numbers] = line.split(':');
        if (!numbers || INNER.test(name.trim()))
            continue;
        const each = numbers.trim().split(/\s+/).map(Number);
        down += each[0];
        up += each[8];
    }
    return {down, up};
}

/** "0 KB/s", "92 KB/s", "1.4 MB/s". */
export function speedText(bytes) {
    return bytes >= 999500 ? `${(bytes / 1e6).toFixed(1).replace(/\.0$/, '')} MB/s` : `${Math.round(bytes / 1000)} KB/s`;
}
