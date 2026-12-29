# Runs in `linux/tools/desktop`: Sheen starts while a window covers the top of the screen, as it does after every update
# and every time the screen is unlocked. Prints a line that begins with "wrong" for each promise that is broken.
extension=$XDG_DATA_HOME/gnome-shell/extensions/sheen@zen.local
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
running() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1])).get("version"))' "$extension/running"; }
# A copy of the version that runs, as an update puts it there. `$2` is a program that changes it.
put() {
    cp -r "$extension/versions/$(running)" "$extension/versions/$1"
    [ -z "${2:-}" ] || sed -i "$2" "$extension/versions/$1/dock.js"
    printf '%s\n' "$1" "$(running)" > "$extension/current"
    sleep 2
}
js 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.parts = () => Main.layoutManager.uiGroup.get_children().filter(c => c.name?.startsWith("sheen")).map(c => c.name).sort().join(" "); 1' >/dev/null
# One of each on every screen.
all=$(python3 -c 'import sys; n = int(sys.argv[1]); print("\"" + " ".join(["sheenGround"] * n + ["sheenIsleGround"] * n) + "\"")' "${SHEEN_SCREENS:-1}")
WAYLAND_DISPLAY=sheen-test gjs -m "$root/tests/desktop/window.js" & window=$!
sleep 3
expect 'a window covers the island' 'global.sheen()._islands[0]._covered.yes' true
put second
[ "$(running)" = second ] && echo "ok     an update under a window" || echo "wrong  an update under a window: $(cat "$extension/running")"
expect 'one dock and one island on each screen after it' 'global.parts()' "$all"
gnome-extensions disable sheen@zen.local; sleep 1
expect 'nothing of it is left when it is off' 'global.parts()' '""'
expect 'and GNOME has its bar and dock back' '[Main.layoutManager.panelBox.opacity, Main.overview.dash.scale_y].join()' '"255,1"'
gnome-extensions enable sheen@zen.local; sleep 1.5
expect 'it comes back under a window, as after the lock screen' 'global.parts()' "$all"
printf 'later\n' > "$extension/next"
gnome-extensions disable sheen@zen.local; sleep 1; gnome-extensions enable sheen@zen.local; sleep 1.5
[ "$(running)" = second ] && [ -f "$extension/next" ] && echo "ok     a version for another loader waits for the next login" || echo "wrong  a version for another loader: $(cat "$extension/running")"
rm "$extension/next"
put broken 's/this\._dress();/throw new Error("on purpose");/'
[ "$(running)" = second ] && echo "ok     the one before takes the place of one that does not start" || echo "wrong  falling back: $(cat "$extension/running")"
expect 'and nothing is left of the one that did not' 'global.parts()' "$all"
kill $window
