# Runs in `linux/tools/desktop`: the dock and the island over a window that covers the screen, and what an app that is updated does to them.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'const {Clutter, GLib} = imports.gi; global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.bar = () => global.sheen()._bars[0]; global.isle = () => global.sheen()._islands[0];
global.mouse = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
global.to = (x, y) => global.mouse.notify_absolute_motion(GLib.get_monotonic_time(), x, y); global.by = y => global.mouse.notify_relative_motion(GLib.get_monotonic_time(), 0, y);
global.sheen()._popup?.close(true); global.sheen()._feed.ask({ask: "agents", agents: []})'
push() { quietly "global.to(960, 1070)"; sleep 0.1; for _ in 1 2 3 4 5 6; do quietly "global.by(15)"; done; }

# GNOME sends the picture of a window that covers a screen straight there, and then nothing over it can be seen. It says for each
# frame whether it may. While something is eased it never does, so this looks at a desktop at rest.
quietly 'imports.gi.Meta.add_verbose_topic(imports.gi.Meta.DebugTopic.RENDER)'
drawn() {
    sleep 1.5
    local from; from=$(wc -l < "$home/shell.log")
    quietly 'global.stage.queue_redraw()'; sleep 0.3; quietly 'global.stage.queue_redraw()'; sleep 0.3
    local said; said=$(tail -n "+$((from + 1))" "$home/shell.log" | grep 'No direct scanout candidate')
    local got=no; [ -z "$said" ] && got=unknown; grep -q 'unredirect inhibited' <<< "$said" && got=yes
    [ $got = "$2" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $2"
}
WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" & window=$!; sleep 2
# From the start of the desktop until the first full screen, a menu of GNOME asks for all to be drawn.
quietly 'global.white = global.display.focus_window; global.white.make_fullscreen()'; sleep 1
drawn 'a window in full screen has the screen to itself' no
quietly 'global.white.unmake_fullscreen()'; sleep 1
expect 'a window covers the screen' '[global.white.is_maximized(), global.isle()._thin, Main.layoutManager.primaryMonitor.inFullscreen].join()' '"true,true,false"'
drawn 'the line of the island is drawn over it' yes
push
drawn 'the dock is drawn over it once it stands still' yes
expect 'and stands there' 'global.bar()._shown' true
quietly 'global.to(960, 500)'; sleep 2
quietly 'global.white.minimize()'; sleep 1
drawn 'with no window under them nothing is asked of GNOME' no
kill $window; sleep 1

# An update writes the entry of the app anew. For GNOME it is another app then, while the window still belongs to the one before.
entry() {
    printf '[Desktop Entry]\nType=Application\nName=Updated\nComment=%s\nExec=true\nStartupWMClass=sheen-updated\n' "$1" > "$home/entry"
    mv "$home/entry" "$XDG_DATA_HOME/applications/updated.desktop"; sleep 3
}
entry one
quietly 'imports.gi.Gio.Settings.new("org.gnome.shell").set_strv("favorite-apps", ["org.gnome.Nautilus.desktop", "updated.desktop"])'; sleep 1
WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" sheen-updated & window=$!; sleep 2
count='const {_icons, _apps} = global.bar(); [_icons.filter(icon => icon.app?.get_id() === "updated.desktop").map(icon => icon.app.state === imports.gi.Shell.AppState.RUNNING), _icons.length, _apps.get_n_children()].join()'
expect 'an app that runs has one icon' "$count" '"true,3,3"'
entry two
expect 'and one after its update' "$count" '"true,3,3"'
for _ in 1 2; do WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" & other=$!; sleep 2; kill $other; sleep 1; done
expect 'and when others came and went' "$count" '"true,3,3"'
kill $window; sleep 1.5
expect 'it no longer runs' "$count" '"false,3,3"'
WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" sheen-updated & sleep 2
expect 'and runs again' "$count" '"true,3,3"'

# From a script: a picture, and no app that GNOME knows.
gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.Notify \
    'a script' 0 '' 'From nobody' 'hello' '[]' "{'urgency': <byte 2>, 'image-path': <'dialog-warning'>}" 0 >/dev/null; sleep 1
expect 'a message from no app is told' '[global.sheen()._now.message?.title, !!global.isle()._face, global.isle()._key].join()' '"From nobody,true,message false "'
