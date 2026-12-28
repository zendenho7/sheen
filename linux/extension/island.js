/**
 * The island on one screen: a small dark shape that floats at the top and tells what matters now.
 *
 * It takes no room from the windows. Over a window it is only a line that lets every press through, until something
 * happens or the pointer is pushed against the top. Pressed, it grows. It is dark on every wallpaper and copies
 * nothing that lies behind it, so it costs nothing while it is still. Start at `Island`.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Covered} from './covered.js';
import {Edge} from './edge.js';
import {TABS, grows, makeBeside, makeFace} from './faces.js';
import {choices, inOrder, pick, shrinks} from './moments.js';
import {row} from './parts.js';

const FROM_EDGE = 8;
const HEIGHT = 36;
const LINE = {width: 130, height: 5, y: 3};
/** The place that has to be free of windows for the island to stay whole. */
const ROOM = {width: 260, height: FROM_EDGE + HEIGHT};
const GAP = 7;
/** Where the shelf stands, from the top of the screen. Its window has a clear edge of its own. */
const BELOW = FROM_EDGE + HEIGHT;
/** These never change once they are told, so another one gets a face of its own. All other faces are refreshed. */
const ONCE = ['message', 'ran', 'limit', 'buds', 'update'];
/** How long it stays grown without the pointer, in milliseconds. */
const LINGER = 600;

/** Holds the faces at the size they want, in the middle, while the island around them grows or shrinks. */
const Holder = GObject.registerClass(
class SheenIsleHolder extends St.Widget {
    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const [width] = box.get_size();
        for (const child of this.get_children()) {
            const [, , wide, tall] = child.get_preferred_size();
            const x = Math.round((width - wide) / 2);
            child.allocate(new Clutter.ActorBox({x1: x, y1: 0, x2: x + wide, y2: tall}));
        }
    }
});

export class Island {
    /** `now`, `topBar` and `shelf` are shared by all islands. `main` is true on the screen that has GNOME's bar. */
    constructor(monitor, {now, topBar, shelf, main}) {
        Object.assign(this, {index: monitor.index, _monitor: monitor, _now: now, _bar: main ? topBar : null});
        Object.assign(this, {_grown: false, _called: false, _chosen: null, _leaving: 0});
        this._doors = {
            now,
            menu: name => this._away(() => topBar.open(name, this.anchor)),
            search: () => this._away(() => Main.overview.show()),
            shelf: () => this._away(() => shelf.open(monitor, BELOW)),
            link: address => this._away(() => {
                Gio.AppInfo.launch_default_for_uri(address, global.create_app_launch_context(0, -1));
                now.away('meet');
            }),
            open: agent => this._away(() => now.feed.ask({ask: 'open', agent})),
        };
        this._build();
        this._covered = new Covered(monitor, ROOM.width, ROOM.height, () => this.show());
        this._edge = new Edge(monitor, () => this._call(), {top: true, carried: () => shelf.open(monitor, BELOW, true)});
        now.connectObject('changed', () => this.show(), 'tick', () => this._refresh(), this);
        now.feed.connectObject('failed', (_feed, ask, why) => {
            if (ask !== 'answer')
                return;
            this._face?.failed?.(why);
            this._fit();
        }, this);
        this.show();
    }

    destroy() {
        this._now.disconnectObject(this);
        this._now.feed.disconnectObject(this);
        this._now.hold(this, false);
        this._edge.destroy();
        this._covered.destroy();
        this._stay();
        Main.layoutManager.removeChrome(this._ground);
        this._ground.destroy();
    }

    get visible() {
        return this._ground.visible && !Main.overview.visible;
    }

    /** The overview has its search at the top, so it leaves for as long. */
    overview(open) {
        this._ground.ease({opacity: open ? 0 : 255, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._body.reactive = !open;
        if (open)
            this._shrink();
    }

    _build() {
        this._ground = new St.Widget({
            name: 'sheenIsleGround', layout_manager: new Clutter.FixedLayout(), width: this._monitor.width, height: 1,
        });
        // Windows still close after GNOME has taken this away at logout.
        this._ground.connect('destroy', () => (this._gone = true));
        this._body = new St.Button({style_class: 'sheen-isle sheen-dark', track_hover: true, can_focus: true});
        this._holder = new Holder({x_expand: true, y_expand: true, clip_to_allocation: true});
        this._body.set_child(this._holder);
        this._body.connect('clicked', () => this._press());
        this._body.connect('notify::hover', () => this._hovered());
        this._beside = new St.Button({style_class: 'sheen-beside sheen-dark', can_focus: true, visible: false});
        this._beside.connect('clicked', () => {
            this._chosen = this._besideKind;
            this.show();
        });
        /** Where GNOME's menus open: it stays while the island changes its size. */
        this.anchor = new St.Widget({width: LINE.width, height: HEIGHT, y: FROM_EDGE});
        this.anchor.x = Math.round((this._monitor.width - LINE.width) / 2);
        [this.anchor, this._beside, this._body].forEach(part => this._ground.add_child(part));
        // It keeps to the middle while its width changes.
        this._body.connect('notify::width', () => this._place());
        this._ground.set_position(this._monitor.x, this._monitor.y);
        Main.layoutManager.addChrome(this._ground, {trackFullscreen: true});
        [this._body.width, this._body.height] = [LINE.width, LINE.height];
    }

    _place() {
        const middle = this._monitor.width / 2, {width} = this._body;
        this._body.x = Math.round(middle - width / 2);
        this._beside.x = Math.round(middle + width / 2 + GAP);
    }

    /** Shows what comes first now. */
    show() {
        if (this._gone)
            return;
        const now = this._now, order = inOrder(now.there);
        // What is new and waits comes before what the person turned to earlier.
        if (now.newest !== this._newest)
            this._chosen = null;
        this._newest = now.newest;
        const {first, beside} = pick(order, this._chosen);
        if (this._chosen && !order.includes(this._chosen))
            this._chosen = null;
        const grown = this._grown && grows(first);
        const thin = shrinks({first, covered: this._covered.yes, called: this._called || grown, fresh: now.fresh});
        const tabs = grown ? choices(order) : [];
        const told = ONCE.includes(first) ? now[first] : null;
        const key = thin ? 'line' : `${first} ${grown} ${tabs}`;
        if (key === this._key && told === this._told)
            this._refresh();
        else
            this._turn(first, grown, thin, tabs);
        [this._key, this._told, this._first] = [key, told, first];
        this._body.style_class = `sheen-isle sheen-dark ${thin ? `thin ${first}` : ''}`;
        this._body.accessible_name = TABS[first]?.[1] ?? 'News';
        this._put(thin || grown ? null : beside);
    }

    /** Puts another face on, and takes its size. */
    _turn(kind, grown, thin, tabs) {
        for (const old of this._holder.get_children().filter(child => !child.leaving)) {
            old.leaving = true;
            old.ease({opacity: 0, duration: 90, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => old.destroy()});
        }
        this._thin = thin;
        this._body.reactive = !thin && !Main.overview.visible;
        if (!this._body.reactive)
            this._body.hover = false;
        this._face = this._whole = null;
        if (!thin) {
            this._face = makeFace(kind, grown, this._doors);
            this._whole = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, opacity: 0});
            this._whole.add_child(this._face);
            if (tabs.length > 1)
                this._whole.add_child(this._tabs(tabs, kind));
            this._holder.add_child(this._whole);
            this._whole.ease({opacity: 255, duration: 200, delay: 60, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
        this._fit();
    }

    _tabs(kinds, on) {
        const bar = row('sheen-isle-tabs', ...kinds.map(kind => {
            const [icon, name] = TABS[kind];
            const button = new St.Button({
                style_class: 'sheen-isle-tab', can_focus: true, accessible_name: name, checked: kind === on,
                child: new St.Icon({icon_name: icon}),
            });
            button.connect('clicked', () => {
                this._chosen = kind;
                this.show();
            });
            return button;
        }));
        bar.x_align = Clutter.ActorAlign.CENTER;
        return bar;
    }

    _refresh() {
        if (this._gone)
            return;
        this._face?.refresh();
        this._besideFace?.refresh();
        this._fit();
    }

    /** Takes the size of what is on it. */
    _fit() {
        const [, , wide, tall] = this._whole?.get_preferred_size() ?? [0, 0, LINE.width, LINE.height];
        const width = Math.ceil(wide), height = this._thin ? tall : Math.max(HEIGHT, Math.ceil(tall));
        if (width === this._width && height === this._height)
            return;
        [this._width, this._height] = [width, height];
        this._body.ease({
            width, height, y: this._thin ? LINE.y : FROM_EDGE, duration: 340, mode: Clutter.AnimationMode.EASE_OUT_QUINT,
        });
    }

    _put(kind) {
        if (kind === this._besideKind) {
            this._besideFace?.refresh();
            return;
        }
        this._besideKind = kind;
        this._beside.visible = !!kind;
        this._besideFace = kind ? makeBeside(kind, this._now) : null;
        this._beside.set_child(this._besideFace);
        this._besideFace?.set({x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        this._beside.y = FROM_EDGE;
        this._beside.accessible_name = kind ? TABS[kind][1] : '';
    }

    _press() {
        const {message} = this._now;
        if (this._first === 'message') {
            message.activate();
            return;
        }
        if (!grows(this._first))
            return;
        this._grown = !this._grown;
        this.show();
        this._settle();
    }

    /** The pointer was pushed against the top. */
    _call() {
        this._called = true;
        this._bar?.show();
        this.show();
        this._settle();
    }

    _hovered() {
        this._now.hold(this, this._body.hover);
        this._settle();
    }

    /** Goes back to small a moment after the pointer has left. */
    _settle() {
        this._stay();
        if (!this._grown && !this._called)
            return;
        this._leaving = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LINGER, () => {
            if (this.pointed())
                return GLib.SOURCE_CONTINUE;
            this._leaving = 0;
            this._body.hover = false;
            this._shrink();
            return GLib.SOURCE_REMOVE;
        });
    }

    /**
     * Whether the pointer is on it. Measured, because `hover` stays true for good when a button was pressed that went
     * away with its face.
     */
    pointed() {
        const [x, y] = global.get_pointer(), [left, top] = this._body.get_transformed_position();
        return x >= left && x < left + this._body.width && y >= top && y < top + this._body.height;
    }

    _shrink() {
        this._stay();
        this._grown = this._called = false;
        // The time is where one goes for its buttons; what goes on is told again afterwards.
        if (this._chosen === 'rest')
            this._chosen = null;
        this.show();
    }

    _away(then) {
        this._shrink();
        then();
    }

    _stay() {
        if (this._leaving)
            GLib.source_remove(this._leaving);
        this._leaving = 0;
    }
}
