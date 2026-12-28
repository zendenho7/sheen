/**
 * A field to type in, and a list below it to choose from: with the arrows and Enter, or with the pointer.
 *
 * What is found is the business of who made it. Start at `Finder`.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {column, row, words} from './parts.js';

export const Finder = GObject.registerClass(
class SheenFinder extends St.BoxLayout {
    /**
     * `typed(query)` is called when the text changes, and answers with `show_rows`. `chosen(row, {control})` is called for
     * Enter or a click, and `keys(row, key, control)` for other keys; it returns whether it was one of its own. `empty(query)`
     * says what stands there when nothing is found, and `hint` is a line at the bottom. `start` and `foot` are actors
     * that stand above and below the list for as long as nothing is typed. `kinds` is an actor beside the field, and
     * `beside(row)` makes what stands beside the list for the selected row.
     */
    constructor({placeholder, hint, empty, typed, chosen, keys = () => false, start = null, foot = null, kinds = null, beside = null}) {
        super({style_class: `sheen-finder ${beside ? 'wide' : ''}`, orientation: Clutter.Orientation.VERTICAL});
        Object.assign(this, {_empty: empty, _chosen: chosen, _keys: keys, _beside: beside, _rows: [], _at: 0});
        this.entry = new St.Entry({
            style_class: 'sheen-find', hint_text: placeholder, can_focus: true, x_expand: true,
            primary_icon: new St.Icon({icon_name: 'system-search-symbolic', style_class: 'sheen-found-icon'}),
        });
        this._list = column('sheen-found');
        this._scroll = new St.ScrollView({style_class: 'sheen-found-scroll', child: this._list, hscrollbar_policy: St.PolicyType.NEVER, overlay_scrollbars: true});
        this._quiet = words('sheen-quiet', '', true);
        const idle = [start, foot].filter(Boolean);
        const list = beside ? row('sheen-found-both', this._scroll, this._side = new St.Bin({style_class: 'sheen-whole', x_expand: false})) : this._scroll;
        [kinds ? row('sheen-find-line', this.entry, kinds) : this.entry, start, list, this._quiet, foot, words('sheen-find-hint', hint)].filter(Boolean).forEach(part => this.add_child(part));
        this.entry.clutter_text.connect('text-changed', () => {
            this._at = 0;
            idle.forEach(part => (part.visible = !this.query));
            typed(this.query);
        });
        this.entry.clutter_text.connect('key-press-event', (_text, event) =>
            this._key(event.get_key_symbol(), !!(event.get_state() & Clutter.ModifierType.CONTROL_MASK))
                ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE);
    }

    get query() {
        return this.entry.text.trim();
    }

    /** Shows `rows`, each {id, title, note, picture(), mark}. The one that was selected stays so when it is still there. */
    show_rows(rows) {
        const before = this._at > 0 ? this._rows[this._at]?.id : null;
        this._rows = rows;
        this._at = Math.max(0, rows.findIndex(({id}) => id === before));
        this._list.destroy_all_children();
        this._lines = rows.map((each, index) => this._line(each, index));
        this._lines.forEach(line => this._list.add_child(line));
        this._scroll.visible = rows.length > 0;
        if (this._side)
            this._side.visible = rows.length > 0;
        this._quiet.text = rows.length ? '' : this._empty(this.query);
        this._quiet.visible = !!this._quiet.text;
        this._mark();
    }

    _line(each, index) {
        const title = words('sheen-found-title', each.title), note = words('sheen-found-note', each.note);
        title.x_expand = true;
        // Of a path, the beginning and the end say most.
        note.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        const picture = new St.Bin({style_class: 'sheen-found-slot', child: each.picture()});
        const parts = [picture, title, note];
        if (each.mark)
            parts.push(new St.Icon({icon_name: each.mark, style_class: 'sheen-found-mark'}));
        parts.forEach(part => (part.y_align = Clutter.ActorAlign.CENTER));
        const line = new St.Button({style_class: 'sheen-found-row', child: row('sheen-found-line', ...parts), accessible_name: each.title, x_expand: true});
        line.child.x_expand = true;
        line.connect('clicked', () => this._chosen(each, {control: !!(global.get_pointer()[2] & Clutter.ModifierType.CONTROL_MASK)}));
        // Only a pointer that moves selects: the list may appear under one that lies still.
        line.connect('motion-event', () => {
            if (this._at !== index) {
                this._at = index;
                this._mark();
            }
            return Clutter.EVENT_PROPAGATE;
        });
        return line;
    }

    _mark() {
        this._lines.forEach((line, index) => (line.checked = index === this._at));
        const each = this._rows[this._at];
        if (!this._side || each === this._told)
            return;
        this._told = each;
        this._side.child?.destroy();
        this._side.child = each ? this._beside(each) : null;
        this._side.child?.set({x_expand: true, y_expand: true});
    }

    _key(key, control) {
        const step = {[Clutter.KEY_Down]: 1, [Clutter.KEY_Up]: -1, [Clutter.KEY_Page_Down]: 6, [Clutter.KEY_Page_Up]: -6}[key];
        const each = this._rows[this._at];
        if (step) {
            this._at = Math.max(0, Math.min(this._rows.length - 1, this._at + step));
            this._mark();
            if (this._lines[this._at])
                ensureActorVisibleInScrollView(this._scroll, this._lines[this._at]);
            return true;
        }
        if (!each)
            return false;
        if ([Clutter.KEY_Return, Clutter.KEY_KP_Enter].includes(key)) {
            this._chosen(each, {control});
            return true;
        }
        // Delete belongs to the text while there is some behind the cursor.
        const cursor = this.entry.clutter_text.cursor_position;
        if (key === Clutter.KEY_Delete && cursor !== -1 && cursor < this.entry.text.length)
            return false;
        return this._keys(each, key, control);
    }
});
