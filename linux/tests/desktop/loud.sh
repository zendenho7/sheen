# Runs in `linux/tools/desktop`: the wheel on an app's icon makes that app louder or quieter, and nothing else.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.bar = () => global.sheen()._bars[0]; global.isle = () => global.sheen()._islands[0]
const {Clutter, GLib} = imports.gi; global.pointer = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
global.time = () => GLib.get_monotonic_time(); global.to = (x, y) => global.pointer.notify_absolute_motion(global.time(), x, y)
global.wheel = up => global.pointer.notify_discrete_scroll(global.time(), up ? Clutter.ScrollDirection.UP : Clutter.ScrollDirection.DOWN, Clutter.ScrollSource.WHEEL)
global.icon = id => global.bar()._icons.find(each => each.app?.get_id().startsWith(id))
global.onto = actor => { const [x, y] = actor.get_transformed_position(); global.to(x + actor.width / 2, y + 24); }
import("resource:///org/gnome/shell/ui/status/volume.js").then(({getMixerControl}) => {
    const control = getMixerControl(), most = control.get_vol_max_norm();
    const sound = (name, part) => ({name, volume: part * most, is_muted: false, is_event_stream: false, application_id: null, icon_name: null, get_name: () => name,
        change_is_muted(muted) { this.is_muted = muted; }, push_volume() { this.pushed = (this.pushed ?? 0) + 1; }});
    global.sounds = [sound("Files", 0.6), sound("somebody else", 0.5)];
    control.get_sink_inputs = () => global.sounds;
    global.parts = () => global.sounds.map(each => Math.round((each.is_muted ? 0 : each.volume / most) * 100)).join();
})'
picture() { [ -z "${PICTURES:-}" ] || shot "$PICTURES/$1.png" >/dev/null; }
quietly 'global.sheen()._popup?.close(true)'; quietly 'global.bar().show()'; sleep 0.6
quietly 'global.onto(global.icon("org.gnome.Nautilus"))'; sleep 0.5; picture dock-level
expect 'on an app that makes a sound its level stands in the place of its name' '[!!global.bar()._level, global.bar()._name.opacity].join()' '"true,0"'
for i in 1 2 3; do quietly 'global.wheel(true)'; sleep 0.06; done; sleep 0.3; picture dock-louder
expect 'three notches up are twelve per cent more, for this one only' 'global.parts()' '"72,50"'
for i in $(seq 20); do quietly 'global.wheel(false)'; sleep 0.03; done; sleep 0.2
expect 'all the way down it is off' '[global.parts(), global.sounds[0].is_muted].join()' '"0,50,true"'
quietly 'global.wheel(true)'; sleep 0.2
expect 'and one up it is back' '[global.parts(), global.sounds[0].is_muted].join()' '"4,50,false"'
quietly 'global.onto(global.icon("starling"))'; sleep 0.5
expect 'an app without a sound has its name' '[!!global.bar()._level, global.bar()._name.opacity].join()' '"false,255"'
nautilus --new-window >/dev/null 2>&1 & app=$!
sleep 4; quietly 'global.bar().show()'; quietly 'global.sounds[0].volume *= 10'
# The icons are still settling after the first move.
for i in 1 2; do quietly 'global.onto(global.icon("org.gnome.Nautilus"))'; sleep 0.8; done; picture dock-windows
expect 'its windows show the level too' '!!global.bar()._previews.level' true
quietly 'const level = global.bar()._previews.level, [x, y] = level.get_transformed_position(); global.to(x + level.width * 0.8, y + 18)'; sleep 0.2
quietly 'global.pointer.notify_button(global.time(), 1, 1)'; sleep 0.1; quietly 'global.pointer.notify_button(global.time(), 1, 0)'; sleep 0.2
expect 'which can be pressed or dragged' 'global.parts()' '"80,50"'
kill $app
