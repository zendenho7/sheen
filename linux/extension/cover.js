/**
 * Album covers as files on this computer, with the colour each is remembered by.
 *
 * Owns the download, its limits and the folder of kept covers. Start at `Covers.load`.
 */
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {coverColour} from './track.js';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');
Gio._promisify(Gio.File.prototype, 'read_async');
Gio._promisify(GdkPixbuf.Pixbuf, 'new_from_stream_at_scale_async', 'new_from_stream_finish');

const MOST_BYTES = 4 * 1024 * 1024;
const MOST_KEPT = 60;

export class Covers {
    constructor() {
        this._folder = GLib.build_filenamev([GLib.get_user_cache_dir(), 'murmur', 'covers']);
        GLib.mkdir_with_parents(this._folder, 0o700);
        this._session = new Soup.Session({timeout: 8});
        this._gone = new Gio.Cancellable();
        this._trim();
    }

    destroy() {
        this._gone.cancel();
        this._session.abort();
    }

    /** {path, colour} of the cover at `url`, or null when there is none that can be shown. */
    async load(url) {
        try {
            const file = await this._file(url);
            if (!file)
                return null;
            const stream = await file.read_async(GLib.PRIORITY_DEFAULT, this._gone);
            const small = await GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 16, 16, false, this._gone);
            stream.close(null);
            return {
                path: file.get_path(),
                colour: coverColour(small.get_pixels(), small.width, small.height, small.rowstride, small.n_channels),
            };
        } catch (error) {
            if (!this._gone.is_cancelled())
                console.warn(`Murmur: no cover: ${error.message}`);
            return null;
        }
    }

    async _file(url) {
        if (url.startsWith('file://'))
            return Gio.File.new_for_uri(url);
        if (!url.startsWith('https://'))
            return null;
        const name = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, url, -1);
        const file = Gio.File.new_for_path(GLib.build_filenamev([this._folder, name]));
        if (file.query_exists(null))
            return file;
        const message = Soup.Message.new('GET', url);
        message.connect('got-headers', () => {
            if (message.response_headers.get_content_length() > MOST_BYTES)
                this._session.cancel_message?.(message, Soup.Status.NONE);
        });
        const bytes = await this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._gone);
        if (message.status_code !== 200 || bytes.get_size() > MOST_BYTES)
            return null;
        await file.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.PRIVATE, this._gone);
        return file;
    }

    /** Keeps the newest covers only, so the folder stays small. */
    _trim() {
        const kept = [];
        const all = Gio.File.new_for_path(this._folder)
            .enumerate_children('standard::name,time::modified', Gio.FileQueryInfoFlags.NONE, null);
        for (const info of all)
            kept.push([info.get_attribute_uint64('time::modified'), all.get_child(info)]);
        kept.sort((a, b) => b[0] - a[0]).slice(MOST_KEPT).forEach(([, file]) => file.delete(null));
    }
}
