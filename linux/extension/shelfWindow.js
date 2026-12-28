#!/usr/bin/env -S gjs -m
/**
 * The shelf's window: files that wait to be dragged somewhere else. It keeps where they are, not copies.
 *
 * A program of its own, because GNOME's shell can't hand a file to another program's window. `shelf.js` starts it and
 * says where it stands. The files are in the list given as the only argument, which the shell adds screenshots to.
 */
import Gdk from 'gi://Gdk?version=4.0';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk?version=4.0';
import Pango from 'gi://Pango';
import {addFiles, readShelf} from './shelfList.js';

const STYLE = `
window { background: transparent; color: #fff; }
.shelf { background: rgba(13, 15, 23, 0.97); border-radius: 24px; padding: 14px 16px 16px 18px; margin: 8px; box-shadow: 0 3px 10px rgba(0, 0, 8, 0.32); }
.shelf.over { box-shadow: 0 0 0 2px #6fdcc8; }
.title { font-weight: 600; font-size: 13.5px; }
.note { font-size: 12.5px; color: rgba(255, 255, 255, 0.76); }
.file { padding: 6px; border-radius: 14px; }
.file:hover { background: rgba(255, 255, 255, 0.1); }
.name { font-size: 12px; }
.shelf button { min-width: 26px; min-height: 26px; padding: 0; border: none; border-radius: 13px; color: #fff; background: rgba(255, 255, 255, 0.14); box-shadow: none; }
.shelf button:hover { background: rgba(255, 255, 255, 0.28); }
.file button { min-width: 20px; min-height: 20px; background: rgba(13, 15, 23, 0.85); }
`;
const PICTURE = 64;
const URIS = 'text/uri-list';

Gio._promisify(Gdk.Drop.prototype, 'read_async');
Gio._promisify(Gdk.Drop.prototype, 'read_value_async');
Gio._promisify(Gio.OutputStream.prototype, 'splice_async');
Gtk.init();
const list = Gio.File.new_for_path(ARGV[0]);
const loop = new GLib.MainLoop(null, false);
const style = new Gtk.CssProvider();
style.load_from_string(STYLE);
Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), style, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

const window = new Gtk.Window({title: 'Shelf', decorated: false, resizable: false});
window.connect('close-request', () => loop.quit());
const shelf = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12, css_classes: ['shelf']});
const title = new Gtk.Label({label: 'Shelf', css_classes: ['title']});
const note = new Gtk.Label({css_classes: ['note'], hexpand: true, xalign: 0});
const head = new Gtk.Box({spacing: 10});
[title, note, button('Close', () => window.close())].forEach(part => head.append(part));
const files = new Gtk.Box({spacing: 4});
const scroll = new Gtk.ScrolledWindow({
    child: files, vscrollbar_policy: Gtk.PolicyType.NEVER, propagate_natural_width: true, propagate_natural_height: true,
    min_content_width: 340, max_content_width: 560,
});
shelf.append(head);
shelf.append(scroll);
window.set_child(shelf);

function button(name, pressed) {
    const made = new Gtk.Button({icon_name: 'window-close-symbolic', tooltip_text: name, valign: Gtk.Align.START, halign: Gtk.Align.END});
    made.connect('clicked', pressed);
    return made;
}

/** The picture itself for a picture, else the icon of its kind. */
function picture(file) {
    try {
        const info = file.query_info('standard::content-type,standard::icon', Gio.FileQueryInfoFlags.NONE, null);
        if (info.get_content_type().startsWith('image/')) {
            // Read small: a picture as it is would make the window as large as itself.
            const small = GdkPixbuf.Pixbuf.new_from_file_at_scale(file.get_path(), 2 * PICTURE, 2 * PICTURE, true);
            return new Gtk.Image({paintable: Gdk.Texture.new_for_pixbuf(small), pixel_size: PICTURE});
        }
        return new Gtk.Image({gicon: info.get_icon(), pixel_size: PICTURE});
    } catch {
        return new Gtk.Image({icon_name: 'text-x-generic', pixel_size: PICTURE});
    }
}

function item(uri) {
    const file = Gio.File.new_for_uri(uri);
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6, css_classes: ['file'], tooltip_text: file.get_basename()});
    const image = picture(file), over = new Gtk.Overlay({child: image});
    const away = button('Take off the shelf', () => keep(readShelf(list).filter(each => each !== uri)));
    over.add_overlay(away);
    box.append(over);
    box.append(new Gtk.Label({label: file.get_basename(), css_classes: ['name'], ellipsize: Pango.EllipsizeMode.MIDDLE, max_width_chars: 11}));

    const drag = new Gtk.DragSource({actions: Gdk.DragAction.COPY});
    drag.connect('prepare', () => {
        const value = new GObject.Value();
        value.init(Gdk.FileList.$gtype);
        value.set_boxed(Gdk.FileList.new_from_array([file]));
        // The plain list for most programs, and GTK's own way for those in a sandbox.
        const plain = new GLib.Bytes(new TextEncoder().encode(`${uri}\r\n`));
        return Gdk.ContentProvider.new_union([Gdk.ContentProvider.new_for_bytes(URIS, plain), Gdk.ContentProvider.new_for_value(value)]);
    });
    drag.connect('drag-begin', source => source.set_icon(new Gtk.WidgetPaintable({widget: image}), PICTURE / 2, PICTURE / 2));
    box.add_controller(drag);
    return box;
}

function keep(uris) {
    list.replace_contents(new TextEncoder().encode(JSON.stringify(uris)), null, false, Gio.FileCreateFlags.PRIVATE, null);
    show();
}

/** What is on the window now. */
let shown = '';

function show() {
    const uris = readShelf(list);
    shown = JSON.stringify(uris);
    for (let child = files.get_first_child(); child; child = files.get_first_child())
        files.remove(child);
    uris.forEach(uri => files.append(item(uri)));
    scroll.visible = uris.length > 0;
    note.label = uris.length ? 'Drag them where you need them' : 'Drop files here to keep them at hand';
}

const formats = new Gdk.ContentFormatsBuilder();
formats.add_mime_type(URIS);
formats.add_gtype(Gdk.FileList.$gtype);
const target = new Gtk.DropTargetAsync({formats: formats.to_formats(), actions: Gdk.DragAction.COPY});
target.connect('drag-enter', () => {
    shelf.add_css_class('over');
    return Gdk.DragAction.COPY;
});
target.connect('drag-leave', () => shelf.remove_css_class('over'));
target.connect('drop', (_target, drop) => {
    shelf.remove_css_class('over');
    receive(drop).then(uris => {
        keep(addFiles(readShelf(list), uris));
        drop.finish(Gdk.DragAction.COPY);
    }).catch(error => {
        console.warn(`Sheen: the shelf got nothing: ${error.message}`);
        drop.finish(0);
    });
    return true;
});
shelf.add_controller(target);

/** The addresses that are dropped. A plain list first; programs in a sandbox hand files over by another way, which GTK knows. */
async function receive(drop) {
    if (!drop.get_formats().contain_mime_type(URIS)) {
        const dropped = await drop.read_value_async(Gdk.FileList.$gtype, GLib.PRIORITY_DEFAULT, null);
        return dropped.get_files().map(file => file.get_uri());
    }
    const [stream] = await drop.read_async([URIS], GLib.PRIORITY_DEFAULT, null);
    const all = Gio.MemoryOutputStream.new_resizable();
    await all.splice_async(stream, Gio.OutputStreamSpliceFlags.CLOSE_SOURCE | Gio.OutputStreamSpliceFlags.CLOSE_TARGET, GLib.PRIORITY_DEFAULT, null);
    return new TextDecoder().decode(all.steal_as_bytes().toArray()).split(/\r?\n/).filter(line => line && !line.startsWith('#'));
}

const keys = new Gtk.EventControllerKey();
keys.connect('key-pressed', (_keys, key) => {
    if (key === Gdk.KEY_Escape)
        window.close();
    return key === Gdk.KEY_Escape;
});
window.add_controller(keys);

const watch = list.monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
watch.connect('changed', () => {
    if (JSON.stringify(readShelf(list)) !== shown)
        show();
});
show();
window.present();
loop.run();
