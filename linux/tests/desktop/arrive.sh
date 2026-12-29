# Runs in `linux/tools/desktop`: a download fills the bubble beside the island, and what has arrived is on the shelf.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.isle = () => global.sheen()._islands[0]; global.now = () => global.sheen()._now'
picture() { [ -z "${PICTURES:-}" ] || shot "$PICTURES/$1.png" >/dev/null; }
quietly 'global.sheen()._popup?.close(true)'
# The Bluetooth is that of the real computer: headphones that connect meanwhile are no part of this.
quietly 'global.now()._headphones.destroy()'
quietly 'global.sheen()._feed.ask({ask: "agents", agents: []})'
folder=$home/downloads file=$folder/qwen4-35b-q6.gguf
: > "$file.crdownload"
grow() { local i; for i in $(seq "$1"); do head -c 3000000 /dev/zero >> "$file.crdownload"; sleep 0.5; done; }
grow 5; sleep 1
expect 'a file that grows has a bubble, and the island keeps the time' '[global.isle()._first, global.isle()._besideKind].join()' '"rest,load"'
expect 'without a word of the browser nobody knows how far it is' 'global.now().downloads.map(({name, part}) => `${name} ${part}`).join()' '"qwen4-35b-q6.gguf null"'
gdbus emit --session --object-path /com/canonical/unity/launcherentry/1 --signal com.canonical.Unity.LauncherEntry.Update \
    'application://google-chrome.desktop' "{'progress': <0.42>, 'progress-visible': <true>, 'count': <int64 1>}"
grow 3; sleep 1; picture load-bubble
expect 'with it the ring is as full as the browser says' 'global.now().downloads[0].part' 0.42
quietly 'const {Clutter, GLib} = imports.gi; global.pointer = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE); global.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 960, 24)'
quietly 'global.isle()._beside.emit("clicked", 1)'; sleep 0.8; picture load-grown
expect 'pressed, it says more at once' '[global.isle()._first, global.isle()._grown].join()' '"load,true"'
quietly 'global.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 960, 700); global.isle()._shrink()'
quietly 'global.isle()._chosen = null; global.isle().show()'
mv "$file.crdownload" "$file"; sleep 1; picture load-here
expect 'here, it is told' '[global.isle()._first, global.now().arrived?.name].join()' '"here,qwen4-35b-q6.gguf"'
expect 'and nothing is on its way' 'global.now().downloads.length' 0
grep -q 'qwen4-35b-q6.gguf' "$XDG_STATE_HOME/sheen/shelf.json" && echo 'ok     and it is on the shelf' || echo 'wrong  it is not on the shelf'
quietly 'global.now().away("arrived")'
head -c 100 /dev/zero > "$folder/note.pdf.part"; sleep 0.3; mv "$folder/note.pdf.part" "$folder/note.pdf"; sleep 1
expect 'one that was here at once is no news' 'global.now().arrived' null
: > "$folder/film.mp4.part"; for i in 1 2 3 4 5 6; do head -c 100000 /dev/zero >> "$folder/film.mp4.part"; sleep 0.5; done; rm "$folder/film.mp4.part"; sleep 0.8
expect 'one that was given up leaves without a word' '[global.now().downloads.length, global.now().arrived].join()' '"0,"'
quietly 'global.sheen()._feed._take(JSON.stringify({from: "perch", link: "up", models: [], speed: 0, cards: [], downloads: [{id: "b", name: "Qwen4 35B", got: 12e9, size: 28.4e9, left: 170, checking: false}]}))'
sleep 0.8
expect 'a model that Perch gets is told too' '[global.isle()._besideKind, Math.round(global.now().downloads[0].part * 100)].join()' '"load,42"'
