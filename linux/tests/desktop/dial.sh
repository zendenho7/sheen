# Runs in `linux/tools/desktop`: a timer is set on the island by turning its dial, and turned again while it runs.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.isle = () => global.sheen()._islands[0]; global.now = () => global.sheen()._now
const {Clutter, GLib} = imports.gi, seat = Clutter.get_default_backend().get_default_seat(), {POINTER_DEVICE, KEYBOARD_DEVICE} = Clutter.InputDeviceType;
global.pointer = seat.create_virtual_device(POINTER_DEVICE); global.keys = seat.create_virtual_device(KEYBOARD_DEVICE);
global.time = () => GLib.get_monotonic_time(); global.to = (x, y) => global.pointer.notify_absolute_motion(global.time(), x, y)
global.key = key => [1, 0].forEach(down => global.keys.notify_keyval(global.time(), key, down))
global.dial = () => global.isle()._face.dial
global.minutes = () => Math.round((global.now().timer.ends - Date.now()) / 60000)'
picture() { [ -z "${PICTURES:-}" ] || shot "$PICTURES/$1.png" >/dev/null; }
drag() {
    local i; quietly "const [x, y] = global.dial().get_transformed_position(); [global.x, global.y] = [x + $1, y + 12]; global.to(global.x, global.y)"; sleep 0.15
    quietly 'global.pointer.notify_button(global.time(), 1, 1)'; sleep 0.05
    for i in $(seq 10); do quietly "global.to(global.x + $2 * $i / 10, global.y)"; sleep 0.03; done
}
drop() { quietly 'global.pointer.notify_button(global.time(), 1, 0)'; }
quietly 'global.sheen()._popup?.close(true)'; quietly 'global.to(960, 20)'; sleep 0.4
quietly 'global.isle()._press()'; sleep 0.6
quietly 'global.isle()._doors.dial()'; sleep 0.9; picture dial-first
expect 'the dial stands at 25 minutes and has the keyboard' '[global.dial().minutes, global.stage.key_focus === global.dial()].join()' '"25,true"'
drag 250 -150; picture dial-turned
expect 'dragged by 150 pixels it is ten minutes further' 'global.dial().minutes' 35
expect 'nothing begins while it is held' '!!global.now().timer' false
drop; sleep 1.4; picture dial-runs
expect 'let go, the timer runs, and the island is small' '[global.minutes(), global.isle()._first, global.isle()._grown].join()' '"35,timer,false"'
quietly 'global.isle()._press()'; sleep 0.8; picture dial-again
drag 150 75; drop; sleep 1.2
expect 'one that runs can be turned back' '[global.minutes(), global.isle()._grown].join()' '"30,true"'
quietly 'global.now().stopTimer()'; quietly 'global.isle()._shrink()'; sleep 0.4
quietly 'global.isle()._press()'; quietly 'global.isle()._doors.dial()'; sleep 0.6
quietly 'global.key(0xff52)'; sleep 0.3; quietly 'global.key(0xff55)'; sleep 0.3
expect 'the arrow and page keys turn it' 'global.dial().minutes' 31
quietly 'global.key(0xff0d)'; sleep 0.4
expect 'and Enter begins at once' '[global.minutes(), Main.modalCount].join()' '"31,0"'
quietly 'global.now().stopTimer()'; quietly 'global.isle()._press()'; quietly 'global.isle()._doors.dial()'; sleep 0.6
quietly 'global.key(0xff1b)'; sleep 0.4
expect 'Escape sets none' '[!!global.now().timer, global.isle()._grown, Main.modalCount].join()' '"false,false,0"'
