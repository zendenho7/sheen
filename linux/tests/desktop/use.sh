# Runs in `linux/tools/desktop`: the first run, the settings, and every key, pressed as a person presses them.
# Prints a line that begins with "wrong" for each promise that is broken.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.isle = () => global.sheen()._islands[0]
const {Clutter, GLib} = imports.gi, seat = Clutter.get_default_backend().get_default_seat();
global.keys = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE); global.mouse = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
global.key = (key, down) => global.keys.notify_keyval(GLib.get_monotonic_time(), key, down);
global.over = actor => { const [x, y] = actor.get_transformed_position(); global.mouse.notify_absolute_motion(GLib.get_monotonic_time(), x + actor.width / 2, y + actor.height / 2); }'
down() { quietly "global.key($1, 1)"; sleep 0.06; }
up() { quietly "global.key($1, 0)"; sleep 0.06; }
tap() { down "$1"; up "$1"; }
code() { printf '0x%x' "'$1"; }
super() { down $SUPER; tap "$1"; up $SUPER; sleep 0.6; }
SUPER=0xffeb ALT=0xffe9 TAB=0xff09 ESCAPE=0xff1b ENTER=0xff0d

expect 'the first run opens by itself' '!!global.sheen()._popup?.isOpen' true
tap $ESCAPE; sleep 0.4
expect 'Escape closes it' '!!global.sheen()._popup?.isOpen' false
expect 'and it does not come again' 'global.sheen()._settings.get("welcomed")' true
for page in General Look Dock Island Search Keys Starling Privacy About; do
    quietly "global.sheen().openSettings(Main.layoutManager.primaryMonitor, \"$page\")"
    expect "the settings have $page" 'global.sheen()._popup._panel.get_children().at(-1)._page' "\"$page\""
done
tap $ESCAPE; sleep 0.4

WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" & one=$!
sleep 1.5
WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" & two=$!
sleep 2
tap $SUPER; sleep 0.6
expect 'Super opens the search' '[global.isle()._opened, Main.overview.visible].join()' '"search,false"'
tap $SUPER; sleep 0.8
expect 'Super twice shows all windows' 'Main.overview.visible' true
tap $SUPER; sleep 0.8
expect 'and once more goes back' 'Main.overview.visible' false
for pair in 'n today' 'a quick' 'v clips'; do
    read -r key panel <<< "$pair"
    super "$(code "$key")"
    expect "Super $key opens $panel" 'global.isle()._opened' "\"$panel\""
    super "$(code "$key")"
    expect 'and closes it' 'String(global.isle()._opened)' '"null"'
done
quietly 'const {St} = imports.gi; St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, "https://sheen.example/a")'; sleep 0.5
super "$(code v)"
quietly 'global.found = global.isle()._popup._panel.get_children().at(-1); global.kinds = global.found.get_first_child().get_last_child().get_children()'
expect 'what was copied is shown whole beside the list' 'global.found._side.child.get_first_child().text' '"https://sheen.example/a"'
quietly 'global.kinds[3].emit("clicked", 1)'
expect 'and can be cut down to one kind' 'global.found._rows.length' 0
super "$(code v)"
super 0x20
quietly 'global.isle()._popup._panel.get_children().at(-1).entry.set_text("agent fix the tests")'; sleep 0.5
tap $ENTER; sleep 0.6
expect 'an agent starts from the search' 'global.sheen()._feed.starling.agents.some(agent => agent.title === "fix the tests")' true
super "$(code y)"
expect 'Super Y first only shows the question' '[global.isle()._first, global.isle()._grown, global.sheen()._now.asking.length].join()' '"ask,true,1"'
super "$(code y)"
expect 'and the second time allows it' 'global.sheen()._now.asking.length' 0
quietly 'global.was = global.display.focus_window'
down $ALT; tap $TAB; sleep 0.4; up $ALT; sleep 0.5
expect 'Alt Tab goes to the other window' 'global.display.focus_window !== global.was && !!global.display.focus_window' true
quietly 'global.sheen()._bars[0].show()'; sleep 0.5
quietly 'global.over(global.sheen()._bars[0]._icons.find(icon => icon.app?.get_windows().length))'; sleep 1
expect 'the windows of an app show above its icon' 'global.sheen()._bars[0]._previews.isOpen' true
quietly 'global.sheen()._settings.set("dockHides", false)'; sleep 0.6
expect 'a dock that stays keeps windows off it' 'Main.layoutManager.getWorkAreaForMonitor(0).height < 1000' true
kill $one $two
