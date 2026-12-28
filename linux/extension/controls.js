/**
 * What is set with the pointer: switches, one of a few, sliders, and the rows that hold them in a panel.
 *
 * They show what they are given and call back with what the person did. Start at `option`.
 */
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';
import {takes} from './pace.js';
import {column, row, words} from './parts.js';

const CENTER = Clutter.ActorAlign.CENTER;
/** How far the knob of a switch travels, in pixels. */
const TRAVEL = 18;

/** A switch. `changed` gets whether it is on now. `name` is for those who don't see what it stands beside. */
export function toggle(name, on, changed) {
    const knob = new St.Widget({style_class: 'sheen-knob', translation_x: on ? TRAVEL : 0, x_align: Clutter.ActorAlign.START, x_expand: true});
    const button = new St.Button({
        style_class: 'sheen-switch', toggle_mode: true, checked: on, can_focus: true, accessible_name: name,
        accessible_role: Atk.Role.TOGGLE_BUTTON, y_align: CENTER, child: knob,
    });
    button.connect('notify::checked', () => {
        knob.ease({translation_x: button.checked ? TRAVEL : 0, duration: takes(140), mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        changed(button.checked);
    });
    return button;
}

/** One of a few, side by side. `chosen` gets the one that was pressed. */
export function segments(items, current, chosen) {
    const buttons = items.map(item => {
        const button = new St.Button({style_class: 'sheen-segment', label: item, can_focus: true, checked: item === current});
        button.connect('clicked', () => {
            buttons.forEach(other => (other.checked = other === button));
            chosen(item);
        });
        return button;
    });
    const holder = row('sheen-segments', ...buttons);
    holder.y_align = CENTER;
    return holder;
}

/** What can be set, with a line that says more, and its control at the right. */
export function option(title, note, control = null) {
    const lines = column('sheen-option-lines', words('sheen-option-title', title), ...note ? [words('sheen-option-note', note, true)] : []);
    lines.set({x_expand: true, y_align: CENTER});
    const actor = row('sheen-option', lines, ...control ? [control] : []);
    if (control)
        control.y_align = CENTER;
    return actor;
}

/** Options that belong together, on one ground. */
export function options(...rows) {
    return column('sheen-options', ...rows);
}

/** A slider that calls `moved` with 0 to 1 for what the person does, never for what `put` shows. */
export function slider(name, moved) {
    const made = new Slider(0);
    made.set({accessible_name: name, x_expand: true});
    let held = false, showing = false;
    made.connect('drag-begin', () => (held = true));
    made.connect('drag-end', () => {
        held = false;
        moved(made.value);
    });
    made.connect('notify::value', () => {
        if (!showing && (!held || made.follows))
            moved(made.value);
    });
    return Object.assign(made, {
        put(value) {
            if (held)
                return;
            showing = true;
            made.value = value;
            showing = false;
        },
    });
}

/** A thick slider with its picture on it, which calls `moved` while it is dragged. */
export function fatSlider(name, picture, moved) {
    const made = slider(name, moved);
    made.follows = true;
    made.add_style_class_name('sheen-fat');
    const holder = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true});
    picture.set({x_align: Clutter.ActorAlign.START, y_align: CENTER, x_expand: true, style_class: 'sheen-fat-icon'});
    [made, picture].forEach(part => holder.add_child(part));
    return Object.assign(holder, {put: made.put, slider: made});
}

/** A field with a picture at its left. `entered` gets what was typed, and the field is empty again when it returns true. */
export function field(hint, icon, entered) {
    const entry = new St.Entry({
        style_class: 'sheen-entry field', hint_text: hint, can_focus: true, x_expand: true,
        primary_icon: new St.Icon({icon_name: icon, icon_size: 15}),
    });
    entry.clutter_text.connect('activate', () => {
        const text = entry.text.trim();
        if (text && entered(text))
            entry.text = '';
    });
    return entry;
}

/** What scrolls when it is taller than its place. */
export function scrolling(styleClass, child) {
    return new St.ScrollView({
        style_class: styleClass, child, overlay_scrollbars: true, y_expand: true,
        hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
    });
}
