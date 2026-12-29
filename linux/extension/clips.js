/**
 * What was copied: remembers it, puts it back on the clipboard, and types it where the person was writing.
 *
 * It stays in memory and is never written to a file, so logging out forgets it. What a password manager marks as secret
 * is not read, nor a login code that was copied from the island. What is kept and in which order is decided in `clipList.js`. Start at `Clips`.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {KINDS, addClip, clipLine, fileNames, findClips, kindOf, wanted} from './clipList.js';
import {segments} from './controls.js';
import {lengthText} from './figures.js';
import {Finder} from './finder.js';
import {column, pill, row, words} from './parts.js';

/** Nothing larger is remembered, in bytes. */
const LARGEST = 16 * 2 ** 20;
/** How long a window needs to have the keyboard again after a panel closed, in milliseconds. */
const SETTLES = 150;
/** In a terminal, Ctrl and V is something else. */
const TERMINALS = /ptyxis|terminal|console|kitty|alacritty|ghostty|wezterm|foot|tilix|konsole|xterm/i;
const CLIPBOARD = Meta.SelectionType.SELECTION_CLIPBOARD;
const ICONS = {text: 'insert-text-symbolic', link: 'web-browser-symbolic', files: 'folder-documents-symbolic', picture: 'image-x-generic-symbolic'};

export class Clips {
    /** `kept` is an object that outlives this version and the lock screen. Nothing is read while `may` returns false. */
    constructor(kept, may) {
        this._kept = kept;
        kept.clips ??= [];
        if (!may())
            this.clear();
        this._selection = global.display.get_selection();
        this._selection.connectObject('owner-changed', (_selection, type, source) => {
            if (type === CLIPBOARD && source && may())
                this._read(source.get_mimetypes(), may);
        }, this);
    }

    destroy() {
        this._gone = true;
        this._selection.disconnectObject(this);
        if (this._typing)
            GLib.source_remove(this._typing);
        this._keyboard = null;
    }

    get list() {
        return this._kept.clips;
    }

    /** Forgets all of it, also what was kept by hand. */
    clear() {
        this._kept.clips = [];
    }

    /** Puts a login code on the clipboard, and does not remember it. */
    copyCode(code) {
        this._code = code;
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, code);
    }

    /** Puts it on the clipboard. */
    copy({kind, text, mime, bytes}) {
        if (kind === 'picture' || kind === 'files')
            this._selection.set_owner(CLIPBOARD, Meta.SelectionSourceMemory.new(mime, bytes));
        else
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
    }

    /** Puts it on the clipboard, and then into the window that has the keyboard. */
    paste(clip) {
        this.copy(clip);
        if (this._typing)
            GLib.source_remove(this._typing);
        this._typing = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLES, () => {
            this._typing = 0;
            const window = global.display.focus_window;
            if (window)
                this._press(TERMINALS.test(window.get_wm_class() ?? '')
                    ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_v] : [Clutter.KEY_Control_L, Clutter.KEY_v]);
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Keeps it until it is deleted, or no longer. */
    keep(clip) {
        this._kept.clips = this.list.map(other => other.id === clip.id ? {...other, kept: !other.kept} : other);
    }

    forget(clip) {
        this._kept.clips = this.list.filter(other => other.id !== clip.id);
    }

    _press(keys) {
        this._keyboard ??= Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const press = (key, state) => this._keyboard.notify_keyval(GLib.get_monotonic_time(), key, state);
        keys.forEach(key => press(key, Clutter.KeyState.PRESSED));
        keys.reverse().forEach(key => press(key, Clutter.KeyState.RELEASED));
    }

    _read(types, may) {
        const what = wanted(types);
        if (!what)
            return;
        // `St.Clipboard` gives away bytes that it frees itself.
        const into = Gio.MemoryOutputStream.new_resizable();
        this._selection.transfer_async(CLIPBOARD, what.mime, LARGEST + 1, into, null, (_selection, result) => {
            try {
                this._selection.transfer_finish(result);
                into.close(null);
            } catch {
                // Who offered it is gone, or has something else by now.
                return;
            }
            const bytes = into.steal_as_bytes(), size = bytes.get_size();
            if (this._gone || !size || size > LARGEST)
                return;
            const text = what.kind === 'picture' ? null : new TextDecoder().decode(bytes.toArray());
            // Reading takes a moment, in which it may have been switched off.
            if (text !== null && (!text.trim() || text === this._code) || !may())
                return;
            const id = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);
            this._kept.clips = addClip(this.list, {
                id, text, mime: what.mime, at: Date.now(), kind: what.kind === 'text' ? kindOf(text) : what.kind,
                // A text is its own bytes.
                bytes: what.kind === 'text' ? null : bytes,
            });
        });
    }
}

function picture({kind, text, bytes}) {
    if (kind === 'picture')
        return new St.Icon({gicon: Gio.BytesIcon.new(bytes), style_class: 'sheen-found-picture'});
    if (kind === 'colour')
        return new St.Widget({style_class: 'sheen-found-colour', style: `background-color: ${text.trim()};`});
    return new St.Icon({icon_name: ICONS[kind], style_class: 'sheen-found-icon'});
}

/** How much of a long text is shown beside the list. */
const MOST_SHOWN = 900;

/** The whole of it, as far as there is room. */
function whole({kind, text, bytes}) {
    if (kind === 'picture')
        return new St.Icon({gicon: Gio.BytesIcon.new(bytes), style_class: 'sheen-whole-picture'});
    if (kind === 'colour')
        return new St.Widget({style_class: 'sheen-whole-colour', style: `background-color: ${text.trim()};`});
    const label = words('sheen-whole-text', kind === 'files' ? fileNames(text).slice(0, 12).join('\n') : text.trim().slice(0, MOST_SHOWN), true);
    label.clutter_text.line_alignment = Pango.Alignment.CENTER;
    return label;
}

/** The list to choose from. `close` closes the panel it is on. */
export function clipsPanel(clips, close) {
    let only = 'All';
    const rows = query => findClips(clips.list, query, only).map(clip => ({
        id: clip.id, clip, title: clipLine(clip), picture: () => picture(clip), mark: clip.kept ? 'view-pin-symbolic' : '',
        note: clip.kept ? 'Kept' : lengthText(Date.now() - clip.at),
    }));
    const again = () => finder.show_rows(rows(finder.query));
    const use = (clip, copies) => {
        close();
        if (copies)
            clips.copy(clip);
        else
            clips.paste(clip);
    };
    const key = (icon, name, pressed) => {
        const button = new St.Button({style_class: 'sheen-key', accessible_name: name, y_align: Clutter.ActorAlign.CENTER, child: new St.Icon({icon_name: icon})});
        button.connect('clicked', pressed);
        return button;
    };
    const kinds = segments(Object.keys(KINDS), only, name => {
        only = name;
        again();
        finder.entry.grab_key_focus();
    });
    const finder = new Finder({
        kinds,
        beside: ({clip}) => {
            const shown = whole(clip), paste = pill('Paste', () => use(clip, false), 'go');
            // A text needs the whole width, or its height is that of a wider one.
            const {CENTER, FILL} = Clutter.ActorAlign;
            shown.set({x_expand: true, y_expand: true, x_align: shown instanceof St.Label ? FILL : CENTER, y_align: CENTER});
            paste.x_expand = true;
            const change = does => () => {
                does.call(clips, clip);
                again();
            };
            return column('sheen-whole-parts', shown, row('sheen-whole-keys', paste, key('edit-copy-symbolic', 'Only copy', () => use(clip, true)),
                key('view-pin-symbolic', clip.kept ? 'Keep no longer' : 'Keep', change(clips.keep)), key('user-trash-symbolic', 'Delete', change(clips.forget))));
        },
        placeholder: 'Search what you copied',
        empty: query => query || only !== 'All' ? 'Nothing you copied is like that.' : 'What you copy from now on is here. Passwords from a password manager are left out.',
        hint: 'Enter pastes   ·   Ctrl Enter only copies   ·   Ctrl P keeps   ·   Delete removes',
        typed: query => finder.show_rows(rows(query)),
        chosen: ({clip}, {control}) => use(clip, control),
        keys: ({clip}, key, control) => {
            if (key === Clutter.KEY_Delete)
                clips.forget(clip);
            else if (control && key === Clutter.KEY_p)
                clips.keep(clip);
            else
                return false;
            again();
            return true;
        },
    });
    finder.show_rows(rows(''));
    return finder;
}
