# Runs in `linux/tools/desktop`: windows are kept for a mood, moods are changed, and look and windows follow.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
picture() { [ -z "${PICTURES:-}" ] || shot "$PICTURES/$1.png" >/dev/null; }
quietly 'const {Clutter, Gio, GLib, Shell} = imports.gi, seat = Clutter.get_default_backend().get_default_seat()
global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.moods = () => global.sheen()._moods
global.keys = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE)
global.key = (...all) => [[1, all], [0, [...all].reverse()]].forEach(([down, each]) => each.forEach(one => global.keys.notify_keyval(GLib.get_monotonic_time(), one, down)))
global.app = id => Shell.AppSystem.get_default().lookup_app(id + ".desktop")
global.win = id => global.app(id).get_windows()[0]
global.at = id => { const {x, y, width, height} = global.win(id).get_frame_rect(); return [x, y, width, height].join(" "); }
global.ground = () => new Gio.Settings({schema_id: "org.gnome.desktop.background"}).get_string("picture-uri-dark").split("/").pop()
global.scheme = () => new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).get_string("color-scheme") === "prefer-dark"'
quietly 'global.sheen()._popup?.close(true)'
# Another picture for a light desktop, which has to come back too.
quietly 'new Gio.Settings({schema_id: "org.gnome.desktop.background"}).set_string("picture-uri", "file:///usr/share/backgrounds/for-light.png"); new Gio.Settings({schema_id: "org.gnome.desktop.background"}).set_string("picture-options", "scaled")'
own=$(js 'global.ground()' | cut -d"'" -f2 | tr -d '"'); was=$(js 'global.scheme()' | cut -d"'" -f2 | tr -d '"')
quietly 'global.moods().choose("Everyday")'; sleep 0.6
expect 'the first mood leaves the desktop as it was' '[global.ground(), global.scheme()].join()' "\"$own,$was\""
quietly 'global.app("org.gnome.Nautilus").activate(); global.app("org.gnome.TextEditor").activate()'; sleep 4
quietly 'global.win("org.gnome.Nautilus").move_resize_frame(false, 100, 120, 800, 600); global.win("org.gnome.TextEditor").move_resize_frame(false, 960, 200, 860, 700)'; sleep 0.8
expect 'two windows are open' '["org.gnome.Nautilus", "org.gnome.TextEditor"].map(global.at).join()' '"100 120 800 600,960 200 860 700"'
quietly 'global.key(0xffeb, 0xffe9, 0x32)'; sleep 1.5
expect 'Super, Alt and 2 is Focus, with its look' '[global.moods().now, global.ground(), global.scheme(), global.sheen()._settings.get("accent")].join()' '"Focus,focus.jpg,true,Sky"'
grep -q '"mode".*"Focus"' "$SHEEN_ASKS" && echo 'ok     and Roost was asked' || echo 'wrong  Roost was not asked'
expect 'a mood without windows moves none' 'global.at("org.gnome.TextEditor")' '"960 200 860 700"'
quietly 'global.win("org.gnome.Nautilus").minimize()'; sleep 0.6
quietly 'global.moods().keep()'; sleep 0.4; picture moods-kept
expect 'it keeps the windows that can be seen' 'global.moods().windows("Focus").map(({app}) => app).join()' '"org.gnome.TextEditor.desktop"'
quietly 'global.win("org.gnome.Nautilus").unminimize(); global.win("org.gnome.TextEditor").move_resize_frame(false, 200, 300, 700, 500)'; sleep 0.6
quietly 'global.moods().choose("Everyday")'; sleep 0.8; quietly 'global.moods().keep()'; sleep 0.3
expect 'Everyday brings the own look back' '[global.ground(), global.scheme(), global.sheen()._settings.get("accent")].join()' "\"$own,$was,Teal\""
expect 'also how it fills the screen, and the one for a light desktop' '["picture-uri", "picture-options"].map(key => new Gio.Settings({schema_id: "org.gnome.desktop.background"}).get_string(key).split("/").pop()).join()' '"for-light.png,scaled"'
quietly 'global.sheen().openMoods(Main.layoutManager.primaryMonitor, () => {})'; sleep 1.6; picture moods
quietly 'global.key(0xff1b)'; sleep 0.5
quietly 'global.moods().choose("Focus")'; sleep 1.2; picture moods-focus
expect 'its window is back, and the other one out of sight' '[global.at("org.gnome.TextEditor"), global.win("org.gnome.Nautilus").minimized].join()' '"960 200 860 700,true"'
quietly 'global.win("org.gnome.TextEditor").delete(0)'; sleep 1.5
quietly 'global.moods().choose("Everyday")'; sleep 4
expect 'a program that was closed is opened again, in its place' '[global.at("org.gnome.TextEditor"), global.win("org.gnome.Nautilus").minimized].join()' '"200 300 700 500,false"'
quietly 'global.moods()._kept.before = {at: Date.now() - 86400000, places: [{app: "org.gnome.TextEditor.desktop", screen: 0, space: 0, x: 0.25, y: 0.25, width: 0.5, height: 0.5, full: false}]}'
quietly 'global.sheen().openMoods(Main.layoutManager.primaryMonitor, () => {})'; sleep 1; picture moods-before
quietly 'global.sheen()._popup.close(); global.moods().bringBack()'; sleep 0.8
expect 'the windows of the last session come back, once' '[global.at("org.gnome.TextEditor"), global.moods().before].join()' '"480 270 960 540,"'
quietly 'global.sheen()._feed.roost.modes.forEach(mode => (mode.on = mode.name === "Night")); global.sheen()._feed.emit("changed", "roost")'; sleep 0.8
expect 'when Roost changes its mode, only the look follows' '[global.ground(), global.sheen()._settings.get("accent"), global.at("org.gnome.TextEditor")].join()' '"night.jpg,Amber,480 270 960 540"'
quietly 'global.sheen()._settings.set("moodLook", false); global.moods().choose("Film")'; sleep 0.8
expect 'a look that is not wanted stays away' 'global.ground()' '"night.jpg"'
