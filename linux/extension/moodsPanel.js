/**
 * The moods to choose from, in the middle of the screen: each as a small desktop with its picture and its windows.
 */
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {appPicture} from './appIcon.js';
import {whenText, windowsText} from './moodList.js';
import {column, pill, row, words} from './parts.js';
import {ACCENTS} from './settingsList.js';

Gio._promisify(GdkPixbuf.Pixbuf, 'new_from_stream_at_scale_async', 'new_from_stream_finish');

const {CENTER} = Clutter.ActorAlign;
const IN_A_ROW = 3;
/** A small desktop, in pixels, and what else the panel needs of the screen's height. */
const SMALL = {width: 336, height: 178};
const REST = 420;
const KEYS = 9;

export const MoodsPanel = GObject.registerClass(
class SheenMoodsPanel extends St.BoxLayout {
    /** `computer` shows how busy this computer is, or is null when nothing is known of it. */
    constructor({moods, monitor, folder, computer, close}) {
        super({style_class: 'sheen-moods', orientation: Clutter.Orientation.VERTICAL});
        Object.assign(this, {_moods: moods, _folder: folder, _close: close, _gone: new Gio.Cancellable()});
        this.connect('destroy', () => this._gone.cancel());
        const all = moods.all, rows = Math.ceil(all.length / IN_A_ROW);
        const scale = Math.min(1, (monitor.height - REST) / rows / SMALL.height, (monitor.width - 200) / IN_A_ROW / SMALL.width);
        this._size = {width: Math.round(SMALL.width * Math.max(0.3, scale)), height: Math.round(SMALL.height * Math.max(0.3, scale))};
        const title = words('sheen-moods-title', 'Moods'), note = words('sheen-option-note', 'The look, the mode and your windows, in one press');
        note.set({x_expand: true, y_align: CENTER});
        const head = row('sheen-moods-head', title, note);
        if (computer)
            head.add_child(pill('This computer', () => this._leave(computer)));
        this.add_child(head);
        const cards = all.map((mood, i) => this._card(mood, i));
        for (let i = 0; i < cards.length; i += IN_A_ROW)
            this.add_child(row('sheen-moods-row', ...cards.slice(i, i + IN_A_ROW)));
        this.add_child(this._foot());
    }

    _leave(then) {
        this._close();
        then();
    }

    _card({name, note}, index) {
        const look = this._moods.look(name);
        const dot = new St.Widget({style_class: 'sheen-mood-dot', style: `background-color: ${ACCENTS[look.accent][0]};`, y_align: CENTER});
        const title = words('sheen-mood-name', name);
        title.set({x_expand: true, y_align: CENTER});
        const caption = row('sheen-mood-caption', dot, title);
        if (index < KEYS)
            caption.add_child(words('sheen-cap', `Super Alt ${index + 1}`));
        const card = new St.Button({
            style_class: 'sheen-mood', can_focus: true, checked: name === this._moods.now, accessible_name: `${name}: ${note}`,
            child: column('', this._desktop(name, look), caption, words('sheen-option-note', note)),
        });
        card.connect('clicked', () => this._leave(() => this._moods.choose(name)));
        return card;
    }

    /** The desktop of a mood, small. Of several screens it shows the one with its first window. */
    _desktop(name, look) {
        const {width, height} = this._size;
        const desktop = new St.Widget({
            style_class: `sheen-mood-desktop ${look.dark ? 'dark' : 'light'}`, width, height, clip_to_allocation: true, layout_manager: new Clutter.FixedLayout(),
        });
        if (look.uri)
            this._paint(desktop, look.uri).catch(error => this._gone.is_cancelled() || console.warn(`Sheen: no small picture of ${name}: ${error.message}`));
        const places = this._moods.windows(name), system = Shell.AppSystem.get_default();
        for (const place of places.filter(({screen}) => screen === places[0].screen)) {
            const wide = Math.round(place.width * width), tall = Math.round(place.height * height), size = Math.round(Math.min(30, wide * 0.6, tall * 0.6));
            const app = system.lookup_app(place.app);
            const icon = app && size > 10 ? appPicture(app, this._folder, size) : null;
            icon?.set({x_align: CENTER, y_align: CENTER, x_expand: true, y_expand: true});
            const window = new St.Widget({
                style_class: 'sheen-mood-window', x: Math.round(place.x * width), y: Math.round(place.y * height), width: wide, height: tall, layout_manager: new Clutter.BinLayout(),
            });
            window.add_child(new St.Widget({style_class: 'sheen-mood-window-top', x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.START}));
            if (icon)
                window.add_child(icon);
            desktop.add_child(window);
        }
        const isle = new St.Widget({style_class: 'sheen-theme-isle', y: 6});
        isle.x = Math.round(width / 2 - 18);
        desktop.add_child(isle);
        return desktop;
    }

    /** A picture may be as large as the screens, so a small copy is made of it once in a session. */
    async _paint(desktop, uri) {
        const file = Gio.File.new_for_uri(uri), {width} = this._size;
        const info = await new Promise((done, failed) => file.query_info_async('time::modified', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, this._gone, (_file, result) => {
            try {
                done(file.query_info_finish(result));
            } catch (error) {
                failed(error);
            }
        }));
        const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, `${uri} ${info.get_attribute_uint64('time::modified')} ${width}`, -1);
        const small = `${GLib.get_user_runtime_dir()}/sheen/${key}.png`;
        if (!GLib.file_test(small, GLib.FileTest.EXISTS)) {
            const picture = await GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(file.read(this._gone), width * 2, -1, true, this._gone);
            GLib.mkdir_with_parents(GLib.path_get_dirname(small), 0o700);
            picture.savev(small, 'png', [], []);
        }
        if (!this._gone.is_cancelled())
            desktop.style = `background-image: url("file://${small}");`;
    }

    _foot() {
        const {before} = this._moods, foot = row('sheen-moods-foot');
        const lines = before
            ? [whenText(new Date(before.at), new Date()), `${windowsText(before.places.length)}, where you left them`]
            : ['Your windows', 'Put them where you want them, then keep them for a mood'];
        if (before) {
            const system = Shell.AppSystem.get_default();
            const apps = [...new Set(before.places.map(({app}) => app))].map(id => system.lookup_app(id)).filter(Boolean).slice(0, 5);
            foot.add_child(row('sheen-moods-apps', ...apps.map(app => appPicture(app, this._folder, 32))));
        }
        const said = column('', words('sheen-option-title', lines[0]), words('sheen-option-note', lines[1]));
        said.set({x_expand: true, y_align: CENTER});
        foot.add_child(said);
        foot.add_child(pill(`Keep these windows for ${this._moods.now}`, () => this._leave(() => this._moods.keep())));
        if (before)
            foot.add_child(pill('Bring back', () => this._leave(() => this._moods.bringBack()), 'go'));
        return foot;
    }
});
