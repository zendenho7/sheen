/**
 * The shelf under the island: where its window stands, when it opens, and the newest screenshot on it.
 *
 * What is on it and dragging are the business of `shelfWindow.js`, a program of its own. Start at `Shelf`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {addFiles, readShelf} from './shelfList.js';

export class Shelf {
    /** `folder` is where this version is installed. */
    constructor(folder) {
        this._program = `${folder}/shelfWindow.js`;
        this._list = Gio.File.new_for_path(`${GLib.get_user_state_dir()}/sheen/shelf.json`);
        GLib.mkdir_with_parents(this._list.get_parent().get_path(), 0o700);
        Main.screenshotUI.connectObject('screenshot-taken', (_ui, file) => file && this.keep(file.get_uri()), this);
        global.display.connectObject('window-created', (_display, window) => {
            if (this._client?.owns_window(window))
                this._dress(window);
        }, this);
    }

    destroy() {
        Main.screenshotUI.disconnectObject(this);
        global.display.disconnectObject(this);
        this.close();
    }

    /** Opens it at the top of `monitor`, `y` pixels down, or closes it when it is open and `keep` is not set. */
    open(monitor, y, keep = false) {
        if (this._client) {
            if (!keep)
                this.close();
            return;
        }
        this._place = {monitor, y};
        const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE});
        const client = Meta.WaylandClient.new_subprocess(global.context, launcher, ['gjs', '-m', this._program, this._list.get_path()]);
        this._client = client;
        client.get_subprocess().wait_async(null, (process, result) => {
            process.wait_finish(result);
            if (this._client === client)
                this._client = null;
        });
    }

    close() {
        this._client?.get_subprocess().send_signal(15);
        this._client = null;
    }

    _dress(window) {
        window.hide_from_window_list();
        window.make_above();
        window.stick();
        const place = () => {
            const {monitor, y} = this._place, {width} = window.get_frame_rect();
            window.move_frame(false, Math.round(monitor.x + (monitor.width - width) / 2), monitor.y + y);
        };
        window.connect('size-changed', place);
        window.connect('shown', place);
    }

    /** Puts the file at this address in front. */
    keep(uri) {
        const uris = addFiles(readShelf(this._list), [uri]);
        this._list.replace_contents_bytes_async(new TextEncoder().encode(JSON.stringify(uris)), null, false,
            Gio.FileCreateFlags.PRIVATE, null, null);
    }
}
