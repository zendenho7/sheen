/** A stand-in for Spotify on the bus of the test desktop. Prints each command it is given. */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const XML = `<node><interface name="org.mpris.MediaPlayer2.Player">
<method name="PlayPause"/><method name="Next"/><method name="Previous"/>
<method name="SetPosition"><arg type="o" direction="in"/><arg type="x" direction="in"/></method>
<property name="PlaybackStatus" type="s" access="read"/><property name="LoopStatus" type="s" access="readwrite"/>
<property name="Shuffle" type="b" access="readwrite"/><property name="Volume" type="d" access="readwrite"/>
<property name="Metadata" type="a{sv}" access="read"/><property name="Position" type="x" access="read"/>
</interface></node>`;
const cover = GLib.filename_to_uri(ARGV[0], null);
const songs = [['Low Tide, Slow Light', 'Marlow Fields', 252], ['Night Compiler', 'Ada and the Looms', 218]];
const state = {at: 0, playing: true, loop: 'None', shuffle: false, volume: 0.62, position: 94};
const says = {PlaybackStatus: 's', LoopStatus: 's', Shuffle: 'b', Volume: 'd', Metadata: 'a{sv}'};
const player = {
    get PlaybackStatus() { return state.playing ? 'Playing' : 'Paused'; },
    get LoopStatus() { return state.loop; },
    set LoopStatus(v) { state.loop = v; tell('LoopStatus', v); },
    get Shuffle() { return state.shuffle; },
    set Shuffle(v) { state.shuffle = v; tell('Shuffle', v); },
    get Volume() { return state.volume; },
    set Volume(v) { state.volume = v; tell('Volume', v); },
    get Position() { return state.position * 1e6; },
    get Metadata() {
        const [title, artist, length] = songs[state.at];
        return {
            'mpris:trackid': new GLib.Variant('o', `/com/spotify/track/${state.at}`),
            'mpris:length': new GLib.Variant('x', length * 1e6), 'mpris:artUrl': new GLib.Variant('s', cover),
            'xesam:title': new GLib.Variant('s', title), 'xesam:artist': new GLib.Variant('as', [artist]),
        };
    },
    PlayPause() { state.playing = !state.playing; tell('PlaybackStatus', state.playing); },
    Next() { state.at = 1 - state.at; state.position = 0; tell('Metadata', 'Next'); },
    Previous() { state.at = 1 - state.at; state.position = 0; tell('Metadata', 'Previous'); },
    SetPosition(_id, at) { state.position = at / 1e6; print(`SetPosition ${Math.round(state.position)}`); },
};
const object = Gio.DBusExportedObject.wrapJSObject(XML, player);
function tell(name, value) {
    print(`${name} ${value}`);
    object.emit_property_changed(name, new GLib.Variant(says[name], player[name]));
}
object.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
Gio.bus_own_name(Gio.BusType.SESSION, 'org.mpris.MediaPlayer2.spotify', Gio.BusNameOwnerFlags.NONE, null, null, null);
new GLib.MainLoop(null, false).run();
