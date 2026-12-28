/**
 * The pieces the live tiles and their panels are made of: words, buttons, and small pictures of numbers.
 *
 * They draw what they are given and know nothing of where it comes from. Their colours are in
 * `stylesheet.css`.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

const VERTICAL = Clutter.Orientation.VERTICAL;

/** A line of text that ends in dots when it is too long. With `wrap`, as many lines as it takes. */
export function words(styleClass, text = '', wrap = false) {
    const label = new St.Label({style_class: styleClass, text});
    label.clutter_text.ellipsize = wrap ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.END;
    label.clutter_text.line_wrap = wrap;
    label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    return label;
}

export function row(styleClass, ...children) {
    return box({style_class: styleClass}, children);
}

export function column(styleClass, ...children) {
    return box({style_class: styleClass, orientation: VERTICAL}, children);
}

function box(settings, children) {
    const made = new St.BoxLayout(settings);
    children.forEach(child => made.add_child(child));
    return made;
}

/** A button with a word on it. `kind` is '', 'go' for what is wanted, or 'ask' for what is waited for. */
export function pill(text, pressed, kind = '') {
    const button = new St.Button({
        style_class: `sheen-pill ${kind}`, label: text, can_focus: true, y_align: Clutter.ActorAlign.CENTER,
    });
    button.connect('clicked', pressed);
    return button;
}

/** The first line of a panel: its name, and what can be done at the right. */
export function heading(text, ...right) {
    const title = words('sheen-heading', text);
    title.x_expand = true;
    title.y_align = Clutter.ActorAlign.CENTER;
    return row('sheen-head', title, ...right);
}

/** A tile of the dock: a picture and two lines. */
export const LiveTile = GObject.registerClass(
class SheenLiveTile extends St.Button {
    constructor(styleClass, name, picture) {
        super({style_class: `sheen-tile sheen-live-tile ${styleClass}`, can_focus: true, accessible_name: name});
        this._name = name;
        this._title = words('sheen-tile-title');
        this._note = words('sheen-tile-note');
        this._lines = column('', this._title, this._note);
        this._lines.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this.set_child(row('sheen-tile-row live', picture, this._lines));
        this.child.x_expand = true;
    }

    /** Folds it to its picture alone, or back. */
    fold(yes) {
        this._lines.visible = !yes;
        this[yes ? 'add_style_class_name' : 'remove_style_class_name']('folded');
    }

    say(title, note) {
        this._title.text = title;
        this._note.text = note;
        this.accessible_name = `${this._name}: ${title}, ${note}`;
    }
});

/** A line that is full up to `part`, 0 to 1. */
export const Meter = GObject.registerClass(
class SheenMeter extends St.Widget {
    constructor() {
        super({style_class: 'sheen-meter', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._fill = new St.Widget({style_class: 'sheen-meter-fill'});
        this.add_child(this._fill);
        this._part = 0;
    }

    /** With `nearly` it takes the colour of something that needs a look. */
    show_part(part, nearly = false) {
        this._part = Math.max(0, Math.min(1, part || 0));
        this._fill[nearly ? 'add_style_pseudo_class' : 'remove_style_pseudo_class']('nearly');
        this.queue_relayout();
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const [width, height] = box.get_size();
        // Something is never shown as nothing.
        const full = this._part > 0 ? Math.max(height, Math.round(width * this._part)) : 0;
        this._fill.allocate(new Clutter.ActorBox({x1: 0, y1: 0, x2: full, y2: height}));
    }
});

/** Shared by the two pictures that are drawn: colours from the stylesheet. */
function paint(area, draw) {
    const cr = area.get_context();
    const [width, height] = area.get_surface_size();
    const node = area.get_theme_node();
    const use = (color, strength = 1) =>
        cr.setSourceRGBA(color.red / 255, color.green / 255, color.blue / 255, color.alpha / 255 * strength);
    draw(cr, width, height, node.get_foreground_color(), use);
    cr.$dispose();
}

/** A ring that is full up to a part. */
export const Ring = GObject.registerClass(
class SheenRing extends St.DrawingArea {
    constructor() {
        super({style_class: 'sheen-ring', y_align: Clutter.ActorAlign.CENTER});
        this._part = 0;
    }

    show_part(part, nearly = false) {
        this._part = Math.max(0, Math.min(1, part || 0));
        this[nearly ? 'add_style_pseudo_class' : 'remove_style_pseudo_class']('nearly');
        this.queue_repaint();
    }

    vfunc_repaint() {
        paint(this, (cr, width, height, color, use) => {
            const thick = 4.5, start = -Math.PI / 2;
            const radius = Math.min(width, height) / 2 - thick / 2 - 3;
            cr.setLineWidth(thick);
            cr.setLineCap(1);
            use(color, 0.22);
            cr.arc(width / 2, height / 2, radius, 0, 2 * Math.PI);
            cr.stroke();
            if (this._part > 0) {
                use(color);
                cr.arc(width / 2, height / 2, radius, start, start + 2 * Math.PI * this._part);
                cr.stroke();
            }
        });
    }
});

/** Numbers side by side, as columns that share the width. */
export const Columns = GObject.registerClass(
class SheenColumns extends St.DrawingArea {
    /** `places` is how many there is room for; the columns begin at the left. */
    constructor(places) {
        super({style_class: 'sheen-columns', x_expand: true});
        this._places = places;
        this._values = [];
    }

    show_values(values) {
        this._values = values;
        this.queue_repaint();
    }

    vfunc_repaint() {
        paint(this, (cr, width, height, color, use) => {
            const step = width / this._places, wide = Math.max(1, step - Math.min(4, step * 0.3));
            const most = Math.max(...this._values, 1);
            for (let i = 0; i < this._places; i++) {
                const value = this._values[i] ?? 0;
                const tall = value > 0 ? Math.max(3, height * value / most) : 2;
                use(color, value > 0 ? 1 : 0.2);
                const round = Math.min(wide / 2, tall / 2, 3), x = i * step, y = height - tall;
                cr.newSubPath();
                cr.arc(x + wide - round, y + round, round, -Math.PI / 2, 0);
                cr.arc(x + wide - round, height - round, round, 0, Math.PI / 2);
                cr.arc(x + round, height - round, round, Math.PI / 2, Math.PI);
                cr.arc(x + round, y + round, round, Math.PI, 1.5 * Math.PI);
                cr.closePath();
                cr.fill();
            }
        });
    }
});

/** A name, what is said of it, and a meter below. */
export function measure(name) {
    const title = words('sheen-measure-name', name), said = words('sheen-measure-said'), meter = new Meter();
    title.x_expand = true;
    const actor = column('sheen-measure', row('', title, said), meter);
    return {
        actor,
        show(text, part, nearly) {
            said.text = text;
            meter.show_part(part, nearly);
        },
    };
}

/** The line in a panel that says what went wrong. It takes no room while nothing did. */
export function trouble() {
    const label = words('sheen-trouble', '', true);
    label.hide();
    return Object.assign(label, {
        say(text) {
            this.text = text;
            this.visible = !!text;
        },
    });
}
