/**
 * The island on one screen: a small dark shape that floats at the top and tells what matters now.
 *
 * It takes no room from the windows. Over a window it is only a line that lets every press through, until something
 * happens or the pointer is pushed against the top. Pressed, it grows. It is dark on every wallpaper and copies
 * nothing that lies behind it, so it costs nothing while it is still. Start at `Island`.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {clipsPanel} from './clips.js';
import {Covered} from './covered.js';
import {Edge} from './edge.js';
import {TABS, grows, makeBeside, makeFace} from './faces.js';
import {Ink} from './ink.js';
import {LINGER, Linger} from './linger.js';
import {choices, inOrder, pick, shrinks} from './moments.js';
import {OnTop} from './onTop.js';
import {openAddress, openFolderOf} from './opening.js';
import {arrives, takes} from './pace.js';
import {row} from './parts.js';
import {Popup} from './popup.js';
import {QuickPanel} from './quick.js';
import {searchPanel} from './search.js';
import {TodayPanel} from './today.js';

const FROM_EDGE = 8;
const HEIGHT = 36;
const LINE = {width: 130, height: 5, y: 3};
/** The place that has to be free of windows for the island to stay whole. */
const ROOM = {width: 260, height: FROM_EDGE + HEIGHT};
const GAP = 7;
/** How round the island is at most, and how big the bubble beside it. */
const ROUND = 28;
const BUBBLE = 36;
/** From how far, in pixels, the two run together like drops. */
const RUNS = 20;
/** Where the shelf stands, from the top of the screen. Its window has a clear edge of its own. */
const BELOW = FROM_EDGE + HEIGHT;
/** These never change once they are told, so another one gets a face of its own. All other faces are refreshed. */
const ONCE = ['sent', 'message', 'here', 'ran', 'limit', 'buds', 'update'];
/** How far down the pointer still counts as on its way. */
const NEAR = 72;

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
    /**
     * The `parts` are shared by all islands: {now, clips, topBar, shelf, weather, todos, moods, settings}, with `openSettings`, which
     * gets the screen. `main` is true on the screen that has GNOME's bar.
     */
    constructor(monitor, parts, main) {
        const {now, clips, topBar, shelf, weather, settings, openSettings} = parts;
        Object.assign(this, {index: monitor.index, _monitor: monitor, _parts: parts, _now: now, _settings: settings, _bar: main ? topBar : null});
        Object.assign(this, {_grown: false, _called: false, _chosen: null});
        this._doors = {
            now, weather,
            search: () => this.search(),
            clips: () => this.clips(),
            today: () => this.today(),
            quick: () => this.quick(),
            copyCode: code => clips.copyCode(code),
            dial: () => {
                this._dials = true;
                this.show();
            },
            settings: () => this._away(() => openSettings(monitor)),
            shelf: () => this._away(() => shelf.open(monitor, BELOW)),
            link: address => this._away(() => {
                openAddress(address);
                now.away('meet');
            }),
            show: uri => this._away(() => openAddress(uri)),
            folder: uri => this._away(() => openFolderOf(uri)),
            open: agent => this._away(() => now.feed.ask({ask: 'open', agent})),
        };
        this._leaving = new Linger(LINGER, () => this._near(), () => {
            this._body.hover = false;
            this._shrink();
        });
        this._clips = clips;
        this._popup = new Popup(monitor, () => (this._opened = null), 'below');
        this._build();
        this._covered = new Covered(monitor, ROOM.width, ROOM.height, () => {
            this._keepOnTop();
            this.show();
        });
        this._ground.connect('notify::visible', () => this._keepOnTop());
        this._keepOnTop();
        this._edge = new Edge(monitor, () => this._call(), {top: true, carried: () => shelf.open(monitor, BELOW, true)});
        now.connectObject('changed', () => this.show(), 'tick', () => this._refresh(), this);
        now.feed.connectObject('failed', (_feed, ask, why) => {
            if (ask !== 'answer')
                return;
            now.away('sent');
            this._face?.failed?.(why);
            this._fit();
        }, this);
        this.show();
    }

    destroy() {
        this._popup.close(true);
        this._stopTyping();
        this._now.disconnectObject(this);
        this._now.feed.disconnectObject(this);
        this._now.hold(this, false);
        this._edge.destroy();
        this._covered.destroy();
        this._onTop.set(false);
        this._leaving.stop();
        Main.layoutManager.removeChrome(this._ground);
        this._ground.destroy();
    }

    /** It is there all the time, but in full screen, so it asks only where a window is under it. */
    _keepOnTop() {
        this._onTop.set(this._ground.visible && this._covered.yes);
    }

    get visible() {
        return this._ground.visible && !Main.overview.visible;
    }

    /** The overview has its search at the top, so it leaves for as long. */
    overview(open) {
        this._ground.ease({opacity: open ? 0 : 255, duration: takes(150), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._body.reactive = !open;
        if (open)
            this._shrink();
    }

    /** Opens the search under it, or closes it. With `twice` it only opens it, and says whether it was open: it closes then. */
    search(twice = false) {
        const {now, song, moods, settings} = this._parts, {shelf, clips, today, quick} = this._doors, was = this._opened === 'search';
        this._open('search', close => searchPanel({now, song, moods, settings, close, doors: {clips, shelf, today, quick, settings: this._doors.settings}}));
        return twice && was;
    }

    /** Opens what was copied under it, or closes it. */
    clips() {
        this._open('clips', close => clipsPanel(this._clips, close));
    }

    /** Opens the calendar, the notifications and the to-dos under it, or closes them. */
    today() {
        const {now, weather, todos} = this._parts;
        this._open('today', close => new TodayPanel({now, weather, todos, close}));
    }

    /** Opens the quick settings under it, or closes them. */
    quick() {
        this._open('quick', close => new QuickPanel({now: this._now, feed: this._now.feed, moods: this._parts.moods, settings: this._doors.settings, close}));
    }

    /** Shows the question of the agent that waits longest; once it was there to be read, says yes or no to it. */
    answer(yes) {
        if (!this._now.asking.length)
            return;
        if (this._first === 'ask' && this._grown) {
            this._face.answer(yes);
            return;
        }
        this._popup.close();
        this._now.hush();
        [this._chosen, this._grown, this._called] = ['ask', true, true];
        this.show();
        this._settle();
    }

    _open(name, make) {
        const was = this._opened;
        this._away(() => {
            // It would lie under the panel.
            this._now.hush();
            this._popup.close(!!was && was !== name);
            if (was === name)
                return;
            this._popup.toggle(this.anchor, make);
            this._opened = this._popup.isOpen ? name : null;
        });
    }

    _build() {
        this._onTop = new OnTop();
        this._ground = new St.Widget({
            name: 'sheenIsleGround', layout_manager: new Clutter.FixedLayout(), width: this._monitor.width, height: 1,
        });
        // Windows still close after GNOME has taken this away at logout.
        this._ground.connect('destroy', () => {
            this._gone = true;
            this._leaving.stop();
        });
        this._body = new St.Button({style_class: 'sheen-isle sheen-dark', track_hover: true, can_focus: true});
        this._holder = new Holder({x_expand: true, y_expand: true, clip_to_allocation: true});
        this._body.set_child(this._holder);
        this._body.connect('clicked', () => this._press());
        this._body.connect('notify::hover', () => this._hovered());
        this._beside = new St.Button({style_class: 'sheen-beside sheen-dark', can_focus: true, visible: false});
        this._beside.connect('clicked', () => {
            const kind = this._besideKind;
            this._now.hush();
            this._chosen = kind;
            // Of a download there is no more to see small than what the bubble says.
            if (kind === 'load') {
                this._grown = true;
                this._settle();
            }
            this.show();
        });
        /** Where its panels open: it stays while the island changes its size. */
        this.anchor = new St.Widget({width: LINE.width, height: HEIGHT, y: FROM_EDGE});
        this.anchor.x = Math.round((this._monitor.width - LINE.width) / 2);
        // Once it was called, a press at the very edge above it counts too: the pointer is there already.
        this._above = new St.Button({style_class: 'sheen-above', height: FROM_EDGE, visible: false});
        this._above.connect('clicked', () => this._press());
        this._ink = new Ink();
        [this.anchor, this._ink, this._beside, this._body, this._above].forEach(part => this._ground.add_child(part));
        // It keeps to the middle while its width changes.
        this._body.connect('notify::width', () => this._place());
        for (const [part, name] of [[this._body, 'height'], [this._body, 'y'], [this._beside, 'translation-x'], [this._beside, 'visible']])
            part.connect(`notify::${name}`, () => this._pour());
        this._body.connect('style-changed', () => this._pour());
        this._ground.set_position(this._monitor.x, this._monitor.y);
        Main.layoutManager.addChrome(this._ground, {trackFullscreen: true});
        [this._body.width, this._body.height] = [LINE.width, LINE.height];
    }

    _place() {
        const middle = this._monitor.width / 2, {width} = this._body;
        this._body.x = Math.round(middle - width / 2);
        this._beside.x = Math.round(middle + width / 2 + GAP);
        [this._above.x, this._above.width] = [this._body.x, width];
        this._pour();
    }

    /** Draws the island and its bubble as they are at this moment. */
    _pour() {
        if (this._gone || !this._body.get_stage())
            return;
        const [found, ink] = this._body.get_theme_node().lookup_color('-sheen-ink', false);
        const {x, y, width, height} = this._body, beside = this._beside;
        // Inside the island the bubble is no drop yet: it would only make a hump.
        const out = beside.x + beside.translation_x + BUBBLE - x - width, runs = RUNS * Math.max(0.01, Math.min(1, out / BUBBLE * 1.6));
        this._ink.pour({x, y, width, height, round: ROUND},
            beside.visible ? {x: beside.x + beside.translation_x, y: FROM_EDGE, width: BUBBLE, height: BUBBLE, round: BUBBLE / 2} : null,
            found ? [ink.red / 255, ink.green / 255, ink.blue / 255, ink.alpha / 255] : [0, 0, 0, 1], runs);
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
        // The dial is where a timer begins. With one it is on that itself.
        if (order.includes('timer') && this._dials) {
            [this._dials, this._grown, this._called, this._chosen] = [false, false, false, 'timer'];
            this._leaving.stop();
        }
        const {first: top, beside} = pick(order, this._chosen), first = this._dials && choices([top]).length ? 'dial' : top;
        if (this._chosen && !order.includes(this._chosen))
            this._chosen = null;
        // Once an answer has been told, the next question comes by itself; when none is left the island is small again.
        if (this._first === 'sent' && !['sent', 'ask'].includes(first))
            this._grown = this._called = false;
        const grown = this._grown && grows(first);
        const thin = shrinks({first, covered: this._covered.yes && this._settings.get('isleThin'), called: this._called || grown, fresh: now.fresh});
        const tabs = grown && first !== 'dial' ? choices(order) : [];
        const told = ONCE.includes(first) ? first === 'here' ? now.arrived : now[first] : null;
        const key = thin ? 'line' : `${first} ${grown} ${tabs}`;
        if (key === this._key && told === this._told)
            this._refresh();
        else
            this._turn(first, grown, thin, tabs);
        [this._key, this._told, this._first] = [key, told, first];
        this._above.visible = this._called && !thin;
        this._body.style_class = `sheen-isle sheen-dark ${thin ? `thin ${first === 'rest' && beside ? beside : first}` : ''}`;
        this._body.accessible_name = TABS[first]?.[1] ?? 'News';
        this._put(thin || grown ? null : beside);
        this._type();
    }

    /** Puts another face on, and takes its size. */
    _turn(kind, grown, thin, tabs) {
        for (const old of this._holder.get_children().filter(child => !child.leaving)) {
            old.leaving = true;
            old.ease({opacity: 0, duration: takes(90), mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => old.destroy()});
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
            this._whole.ease({opacity: 255, duration: takes(200), delay: takes(60), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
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
        this._type();
    }

    /** Gives the keyboard to the field or the dial on the face, if there is one, as long as that is there. */
    _type() {
        const entry = this._face?.entry ?? null;
        if (entry === this._entry)
            return;
        this._stopTyping();
        if (!entry)
            return;
        const grab = Main.pushModal(this._body, {actionMode: Shell.ActionMode.POPUP});
        if (grab.is_revoked()) {
            Main.popModal(grab);
            return;
        }
        [this._entry, this._grab] = [entry, grab];
        global.stage.set_key_focus(entry.clutter_text ?? entry);
        this._typed = [this._body.connect('captured-event', (_actor, event) => {
            const escape = event.type() === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape;
            const outside = event.type() === Clutter.EventType.BUTTON_PRESS && !this._body.contains(global.stage.get_event_actor(event));
            if (!escape && !outside)
                return Clutter.EVENT_PROPAGATE;
            this._shrink();
            return Clutter.EVENT_STOP;
        })];
    }

    _stopTyping() {
        if (!this._grab)
            return;
        this._typed.forEach(id => this._body.disconnect(id));
        Main.popModal(this._grab);
        this._grab = this._entry = null;
    }

    /** Takes the size of what is on it. */
    _fit() {
        const [, , wide, tall] = this._whole?.get_preferred_size() ?? [0, 0, LINE.width, LINE.height];
        const width = Math.ceil(wide), height = this._thin ? tall : Math.max(HEIGHT, Math.ceil(tall));
        if (width === this._width && height === this._height)
            return;
        [this._width, this._height] = [width, height];
        this._body.ease({
            width, height, y: this._thin ? LINE.y : FROM_EDGE, duration: takes(340), mode: Clutter.AnimationMode.EASE_OUT_QUINT,
        });
    }

    _put(kind) {
        if (kind === this._besideKind) {
            this._besideFace?.refresh();
            return;
        }
        const beside = this._beside, was = this._besideKind;
        this._besideKind = kind;
        beside.y = FROM_EDGE;
        beside.reactive = !!kind;
        if (!kind) {
            // It melts back into the island.
            this._besideFace?.ease({opacity: 0, duration: takes(110), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            this._besideFace = null;
            beside.ease({
                translation_x: -BUBBLE - GAP, duration: takes(260), mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                onStopped: finished => {
                    if (finished)
                        beside.visible = false;
                },
            });
        } else {
            this._besideFace = makeBeside(kind, this._now);
            this._besideFace.set({x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
            beside.set_child(this._besideFace);
            if (!was) {
                if (!beside.visible)
                    beside.translation_x = -BUBBLE - GAP;
                beside.visible = true;
                this._besideFace.opacity = 0;
                this._besideFace.ease({opacity: 255, duration: takes(200), delay: takes(160), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
                beside.ease({translation_x: 0, duration: takes(460), mode: arrives()});
            }
        }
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
        if (this._grown)
            this._now.glance();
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
        if (this._grown || this._called)
            this._leaving.start();
        else
            this._leaving.stop();
    }

    /** Whether the pointer is on it, or may be on its way: whoever called it is somewhere along the top. */
    _near() {
        const [x, y] = global.get_pointer(), {x: left, y: top, width} = this._monitor;
        return !!this._grab || this._first === 'sent' || this.pointed() || this._called && x >= left && x < left + width && y >= top && y < top + NEAR;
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
        this._leaving.stop();
        this._grown = this._called = this._dials = false;
        // The time is where one goes for its buttons; what goes on is told again afterwards.
        if (this._chosen === 'rest')
            this._chosen = null;
        this.show();
    }

    _away(then) {
        this._shrink();
        then();
    }
}
