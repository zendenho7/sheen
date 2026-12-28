/**
 * What Roost does not tell about this computer: how full its disk is, and how fast its network is right now.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {traffic} from './machineList.js';

/** The home folder's disk: {free, total} in bytes, given to `told`. */
export function askDisk(told) {
    Gio.File.new_for_path(GLib.get_home_dir()).query_filesystem_info_async('filesystem::*', GLib.PRIORITY_DEFAULT, null, (file, result) => {
        try {
            const info = file.query_filesystem_info_finish(result);
            told({free: info.get_attribute_uint64('filesystem::free'), total: info.get_attribute_uint64('filesystem::size')});
        } catch (error) {
            console.warn(`Sheen: the disk did not say how full it is: ${error.message}`);
        }
    });
}

/** The speed of the network between two calls of `look`. */
export class Network {
    /** {down, up} in bytes a second since the last call, or null at the first. */
    look() {
        const now = GLib.get_monotonic_time() / 1e6;
        let all;
        try {
            all = traffic(new TextDecoder().decode(GLib.file_get_contents('/proc/net/dev')[1]));
        } catch {
            return null;
        }
        const {_last: last} = this;
        this._last = {now, ...all};
        if (!last || now <= last.now)
            return null;
        const each = key => Math.max(0, all[key] - last[key]) / (now - last.now);
        return {down: each('down'), up: each('up')};
    }
}
