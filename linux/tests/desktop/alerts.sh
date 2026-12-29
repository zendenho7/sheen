# Runs in `linux/tools/desktop`: notifications stand on the island and as numbers on the icons in the dock, and a login code
# leaves no trace among what was copied.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
picture() { [ -z "${PICTURES:-}" ] || shot "$PICTURES/$1.png" >/dev/null; }
quietly 'const {Clutter, GLib, Shell} = imports.gi, seat = Clutter.get_default_backend().get_default_seat();
global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.isle = () => global.sheen()._islands[0]; global.now = () => global.sheen()._now
global.icon = id => global.sheen()._bars[0]._icons.find(each => each.app?.get_id() === id + ".desktop")
global.number = id => { const {visible, text} = global.icon(id)._number; return visible ? text : "none"; }
global.find = (actor, text) => actor.label === text || actor.text === text ? actor : actor.get_children().map(child => global.find(child, text)).find(Boolean) ?? null
global.lock = () => { const sheen = Main.extensionManager.lookup("sheen@zen.local").stateObj; sheen.disable(); sheen.enable(); }
global.keys = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE)
global.key = key => [1, 0].forEach(down => global.keys.notify_keyval(GLib.get_monotonic_time(), key, down))'
# A program that goes on: GNOME takes away what was told by one that has ended.
cat > "$home/teller.js" <<'JS'
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const input = new Gio.DataInputStream({base_stream: new Gio.UnixInputStream({fd: 0})}), loop = new GLib.MainLoop(null, false);
const next = () => input.read_line_async(0, null, (_input, result) => {
    const [line] = input.read_line_finish_utf8(result);
    if (line === null)
        return loop.quit();
    Gio.DBus.session.call('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'Notify',
        GLib.Variant.parse(new GLib.VariantType('(susssasa{sv}i)'), line, null, null), null, 0, -1, null, null);
    next();
});
next();
loop.run();
JS
exec 3> >(gjs -m "$home/teller.js")
tell() {
    echo "('Test', 0, '', '$2', '$3', ${ACTIONS:-[]}, {'desktop-entry': <'$1'>, 'urgency': <byte ${URGENCY:-1}>${MORE:-}}, 9000)" >&3
}
FILES=org.gnome.Nautilus EDITOR=org.gnome.TextEditor
quietly 'global.sheen()._popup?.close(true)'; quietly 'global.sheen()._feed.ask({ask: "agents", agents: []})'
quietly 'global.sheen()._settings.set("dockHides", false)'; sleep 0.8
expect 'an app with nothing new has no number' "global.number('$FILES')" '"none"'
MORE=", 'image-path': <'$root/extension/looks/focus.jpg'>" ACTIONS="['reply', 'Reply', 'read', 'Mark as read']" tell $FILES 'Olek Kowal' 'Are we still on for tomorrow? I can bring the &lt;big&gt; prints, the frames and the lamp, if you have room for them in the car.'; sleep 1.2
picture alerts-card
expect 'the island tells who wrote, from which app, and what' \
    "[global.isle()._first, !!global.find(global.isle()._face, 'Olek Kowal'), !!global.find(global.isle()._face, global.icon('$FILES').app.get_name()), !!global.find(global.isle()._face, 'Reply')].join()" '"message,true,true,true"'
expect 'and the app has a number' "global.number('$FILES')" '"1"'
quietly 'global.now().dismiss()'; sleep 0.5
tell $FILES 'Ola' 'And the tickets'; sleep 0.8; picture alerts-short; quietly 'global.now().dismiss()'
MORE=", 'transient': <true>" tell $FILES 'Copied' 'Only for a moment'; sleep 0.8; quietly 'global.now().dismiss()'; sleep 0.4
expect 'a second one counts, one for a moment does not' "global.number('$FILES')" '"2"'
expect 'a screen reader hears it too' "global.icon('$FILES').accessible_name.endsWith(', 2 new')" true
URGENCY=2 tell $FILES 'The disk is nearly full' '312 MB are left'; sleep 0.8; picture alerts-urgent; quietly 'global.now().dismiss()'; sleep 0.4

# An app that has a number of its own, as long as it runs. Not one that may start by itself here and report its own.
TERMINAL=org.gnome.Ptyxis
tell $TERMINAL 'Build' 'Done'; sleep 0.8; quietly 'global.now().dismiss()'
cat > "$home/own.js" <<'JS'
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const say = values => Gio.DBus.session.emit_signal(null, '/com/canonical/unity/launcherentry/2', 'com.canonical.Unity.LauncherEntry', 'Update',
    new GLib.Variant('(sa{sv})', ['application://org.gnome.Ptyxis.desktop', values]));
say({count: new GLib.Variant('x', 120), 'count-visible': new GLib.Variant('b', true)});
GLib.timeout_add(0, 6000, () => say({'count-visible': new GLib.Variant('b', false)}) || true);
new GLib.MainLoop(null, false).run();
JS
gjs -m "$home/own.js" & own=$!
sleep 1.2; picture alerts-dock
expect 'the number an app has itself comes first' "global.number('$TERMINAL')" '"99+"'
# The lock screen switches extensions off, and on again after it.
quietly 'global.lock()'; sleep 2
expect 'it is still there after the lock screen' "global.number('$TERMINAL')" '"99+"'
sleep 3.5
expect 'when it takes that back, its notifications count' "global.number('$TERMINAL')" '"1"'
kill $own

nautilus --new-window >/dev/null 2>&1 & files=$!
sleep 4
expect 'once the app is in front, all of it is seen' "[imports.gi.Shell.WindowTracker.get_default().focus_app?.get_id(), global.number('$FILES')].join()" "\"$FILES.desktop,none\""
expect 'and the notifications are still there' 'Main.messageTray.getSources().reduce((sum, source) => sum + source.count, 0)' 4
quietly 'global.lock()'; sleep 2
expect 'what was seen stays seen after the lock screen' "global.number('$FILES')" '"none"'

quietly 'const {St} = imports.gi; St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, "something else")'; sleep 0.5
tell $EDITOR 'Harbour Bank' 'Your login code is 482913. Never share it.'; sleep 1; picture alerts-code
expect 'a login code can be copied, and says from whom' '[!!global.find(global.isle()._face, "482913"), !!global.find(global.isle()._face, "Harbour Bank")].join()' '"true,true"'
quietly 'global.find(global.isle()._face, "Copy").emit("clicked", 1)'; sleep 0.8
quietly 'imports.gi.St.Clipboard.get_default().get_text(imports.gi.St.ClipboardType.CLIPBOARD, (_from, text) => (global.copied = text))'; sleep 0.4
expect 'it is on the clipboard and nowhere else' '[global.copied, global.sheen()._clips.list.map(({text}) => text).join("|")].join()' '"482913,something else"'
quietly 'global.sheen()._settings.set("clips", false)'; sleep 0.2
expect 'switched off, what was copied is forgotten' 'global.sheen()._clips.list.length' 0

quietly 'global.isle().quick()'; sleep 0.9
quietly 'const label = global.find(global.isle()._popup._panel, "Pick colour"); label.get_parent().get_parent().emit("clicked", 1)'; sleep 0.8
expect 'picking a colour takes the screen' 'Main.modalCount' 1
quietly 'Main.layoutManager.emit("monitors-changed")'; sleep 0.6
expect 'and gives it back when the screens change' 'Main.modalCount' 0

# Where there is no island GNOME tells it, in the same clothes.
quietly 'Main.overview.show()'; sleep 1.2
ACTIONS="['reply', 'Reply']" tell $EDITOR 'Ola' 'Shall we go?'; sleep 1.5; picture alerts-banner
expect 'in the overview it is GNOME who tells' '!!Main.messageTray._banner' true
quietly 'Main.overview.hide()'
# GNOME itself stumbles over notifications that are left when it ends.
quietly 'Main.messageTray.getSources().forEach(source => source.destroy())'; exec 3>&-; kill $files
