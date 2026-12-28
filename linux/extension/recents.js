/**
 * The files that were open lately, from the list that programs share.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {recentFiles} from './recentList.js';

/** The list can be long; more of it than this is not read, in bytes. */
const LARGEST = 4 * 2 ** 20;
const LOOKED = 24;
const PRIVACY = 'org.gnome.desktop.privacy';

/** At most `most` files that are still there, as {uri, name, folder, icon}. None when Ubuntu is told not to remember them. */
export async function recentFilesNow(most) {
    if (!new Gio.Settings({schema_id: PRIVACY}).get_boolean('remember-recent-files'))
        return [];
    const read = file => new Promise((resolve, reject) => file.load_contents_async(null, (_file, result) => {
        try {
            resolve(file.load_contents_finish(result)[1]);
        } catch (error) {
            reject(error);
        }
    }));
    const about = file => new Promise(resolve => file.query_info_async('standard::display-name,standard::icon,standard::type', Gio.FileQueryInfoFlags.NONE,
        GLib.PRIORITY_DEFAULT, null, (_file, result) => {
            try {
                resolve(file.query_info_finish(result));
            } catch {
                resolve(null);
            }
        }));
    let bytes;
    try {
        bytes = await read(Gio.File.new_for_path(`${GLib.get_user_data_dir()}/recently-used.xbel`));
    } catch {
        return [];
    }
    const uris = recentFiles(new TextDecoder().decode(bytes.subarray(0, LARGEST)), LOOKED);
    const files = await Promise.all(uris.map(async uri => {
        const file = Gio.File.new_for_uri(uri), info = await about(file);
        if (!info || info.get_file_type() !== Gio.FileType.REGULAR)
            return null;
        const folder = file.get_parent()?.get_path()?.replace(GLib.get_home_dir(), '~') ?? '';
        return {uri, name: info.get_display_name(), folder, icon: info.get_icon()};
    }));
    return files.filter(Boolean).slice(0, most);
}
