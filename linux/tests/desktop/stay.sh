# Runs in `linux/tools/desktop`, with two screens: the dock and the island stay for as long as the pointer is on them or near.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'const {Clutter, GLib} = imports.gi; global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.bar = () => global.sheen()._bars[1]; global.isle = () => global.sheen()._islands[1];
global.mouse = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
global.to = (x, y) => global.mouse.notify_absolute_motion(GLib.get_monotonic_time(), x, y); global.by = y => global.mouse.notify_relative_motion(GLib.get_monotonic_time(), 0, y);
global.sheen()._popup?.close(true); global.sheen()._feed.ask({ask: "agents", agents: []})'
# Pushes the pointer against the bottom (15) or the top (-15) of the second screen.
push() { quietly "global.to(2880, $(($1 > 0 ? 1070 : 8)))"; sleep 0.1; for _ in 1 2 3 4 5 6; do quietly "global.by($1)"; done; }
away() { quietly 'global.to(2880, 600)'; sleep 2; }
shown='global.bar()._shown' called='global.isle()._called'

WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" & sleep 2
quietly 'global.other = global.display.focus_window; global.other.move_to_monitor(0)'
# What a busy computer does: no frame is drawn for a while, so GNOME does not know yet what is under the pointer.
quietly 'const bar = global.bar(); global.hidden = 0; const {show, hide} = bar; bar.hide = () => { global.hidden++; hide.call(bar); };
bar.show = () => { const was = bar._shown; show.call(bar); if (!was) { const end = Date.now() + 1500; imports.gi.GLib.timeout_add(0, 1, () => { while (Date.now() < end); return false; }); } }'
push 15; sleep 2.5
expect 'the dock stays under the pointer when the desktop stands still' "[$shown, global.hidden].join()" '"true,0"'
quietly 'delete global.bar().show'
quietly 'global.to(2880, 965)'; sleep 2
expect 'and while the pointer is just above it' "$shown" true
quietly 'global.other.make_fullscreen()'; sleep 1
expect 'and when a window fills the other screen' "[Main.layoutManager.monitors[0].inFullscreen, $shown].join()" '"true,true"'
quietly 'global.other.unmake_fullscreen()'; sleep 1
expect 'or no longer does' "[Main.layoutManager.monitors[0].inFullscreen, $shown].join()" '"false,true"'
quietly 'global.to(2880, 700)'; sleep 0.8
expect 'it waits a moment for a pointer that has left' "$shown" true
sleep 1.2
expect 'and then goes' "$shown" false
quietly 'global.other.move_to_monitor(1)'; sleep 1
push 15; sleep 0.5
quietly 'global.other.make_fullscreen()'; sleep 1
expect 'a window that fills its own screen has it to itself' "[Main.layoutManager.monitors[1].inFullscreen, $shown].join()" '"true,false"'
quietly 'global.other.unmake_fullscreen()'; away
push -15; sleep 2
expect 'the island stays while the pointer is along the top' "$called" true
quietly 'global.to(2880, 600)'; sleep 0.9
expect 'it waits as long as the dock' "$called" true
sleep 1.2
expect 'and is a line again' "[$called, global.isle()._thin].join()" '"false,true"'
