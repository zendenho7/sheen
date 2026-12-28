/**
 * The colour of what is on. The stylesheet is written in teal; for another one, its teal lines are said again after it.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {ACCENTS} from './settingsList.js';

export class Accent {
    /** `folder` is where this version lies, with its stylesheet. */
    constructor(folder) {
        this._sheet = `${folder}/stylesheet.css`;
    }

    destroy() {
        this._take();
    }

    /** Takes one of `ACCENTS`, by its name. */
    use(name) {
        this._take();
        if (name === 'Teal')
            return;
        const text = new TextDecoder().decode(GLib.file_get_contents(this._sheet)[1]);
        // GNOME gives way to the sheet that was there first, unless a rule is more exact: naming a class twice makes it so.
        const lines = text.split('\n').filter(line => ACCENTS.Teal.some(colour => line.includes(colour))).map(line => {
            const [who, what] = line.split('{');
            return `${who.split(',').map(one => one.trim().replace(/^\.[\w-]+/, '$&$&')).join(', ')} {${what}`;
        });
        const said = ACCENTS.Teal.reduce((all, colour, i) => all.replaceAll(colour, ACCENTS[name][i]), lines.join('\n'));
        const path = `${GLib.get_user_runtime_dir()}/sheen/${name}.css`;
        GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o700);
        GLib.file_set_contents(path, said);
        this._used = Gio.File.new_for_path(path);
        this._theme().load_stylesheet(this._used);
    }

    _take() {
        if (this._used)
            this._theme().unload_stylesheet(this._used);
        this._used = null;
    }

    _theme() {
        return St.ThemeContext.get_for_stage(global.stage).get_theme();
    }
}
