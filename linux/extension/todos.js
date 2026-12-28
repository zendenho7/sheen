/**
 * The to-dos: one small file in ~/.local/share, and which of them is due. Emits `changed`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';
import {MOST, known, ordered, understand} from './todoList.js';

export class Todos extends EventEmitter {
    constructor() {
        super();
        this._path = `${GLib.get_user_data_dir()}/sheen/todos.json`;
        try {
            this._all = known(JSON.parse(new TextDecoder().decode(GLib.file_get_contents(this._path)[1])));
        } catch {
            this._all = [];
        }
    }

    destroy() {
        this.disconnectAll();
    }

    /** {id, text, due, done}, in the order they are shown. */
    get list() {
        return ordered(this._all);
    }

    /** Adds what was typed, and takes the time in it for when it is due. */
    add(line) {
        const {text, due} = understand(line, Date.now());
        this._put([...this._all, {id: GLib.uuid_string_random(), text, due, done: 0, told: false}].slice(-MOST));
    }

    /** Marks it as done, or as open again. */
    turn(id) {
        this._put(this._all.map(each => each.id === id ? {...each, done: each.done ? 0 : Date.now()} : each));
    }

    remove(id) {
        this._put(this._all.filter(each => each.id !== id));
    }

    /** Takes out all that are done. */
    tidy() {
        this._put(this._all.filter(each => !each.done));
    }

    /** One that has become due and was not told yet, or null. It counts as told then. */
    next() {
        const due = this._all.find(each => !each.done && !each.told && each.due !== null && each.due <= Date.now());
        if (!due)
            return null;
        this._put(this._all.map(each => each === due ? {...each, told: true} : each));
        return due;
    }

    _put(all) {
        this._all = all;
        try {
            GLib.mkdir_with_parents(GLib.path_get_dirname(this._path), 0o700);
            Gio.File.new_for_path(this._path).replace_contents(JSON.stringify(all), null, false, Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            console.warn(`Sheen: the to-dos could not be kept: ${error.message}`);
        }
        this.emit('changed');
    }
}
