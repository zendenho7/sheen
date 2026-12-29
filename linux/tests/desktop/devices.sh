# Runs in `linux/tools/desktop`: a paired Bluetooth device is connected and let go from the quick settings.
# GNOME's client is stood in for, so no device of this computer is touched.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.isle = () => global.sheen()._islands[0]
global.named = (actor, name) => actor.accessible_name === name ? actor : actor.get_children().map(child => global.named(child, name)).find(Boolean) ?? null
global.says = (actor, text) => actor.text === text || actor.get_children().some(child => global.says(child, text))
global.panel = () => global.isle()._popup._panel; global.press = name => global.named(global.panel(), name).emit("clicked", 1)
const device = (alias, connected, more) => ({alias, connected, connectable: true, icon: "audio-headphones-symbolic", battery_percentage: 0, get_object_path: () => "/" + alias, ...more})
global.asked = []; global.buds = device("Buds", false); global.away = device("Away speaker", false)
global.fake = {active: true, list: [global.away, global.buds, device("Mouse", true, {battery_percentage: 70}), device("Printer", false, {connectable: false})], connectObject() {},
    getDevices() { return this.list; }, toggleDevice(one) { global.asked.push(one.alias); return new Promise(done => (global.answer = works => { if (works) one.connected = !one.connected; done(); })); }}
Main.panel.statusArea.quickSettings._bluetooth.quickSettingsItems[0]._client = global.fake'
quietly 'global.sheen()._popup?.close(true)'; sleep 0.8
quietly 'global.isle().quick()'; sleep 1
expect 'the devices are not shown until asked for' '!!global.named(global.panel(), "Connect Buds")?.mapped' false
quietly 'global.press("More about Bluetooth")'; sleep 0.5
expect 'then each that can be connected is, with what it can do' \
    '["Disconnect Mouse", "Connect Buds", "Connect Away speaker", "Connect Printer"].map(name => !!global.named(global.panel(), name)?.mapped).join()' '"true,true,true,false"'
expect 'and the battery of what is connected' 'global.says(global.panel(), "Connected · 70%")' true
quietly 'global.press("Connect Buds")'; sleep 0.3
expect 'a press asks for it, and says so' '[global.asked.join(), global.says(global.panel(), "Connecting…")].join()' '"Buds,true"'
quietly 'global.press("Connect Buds")'; quietly 'global.answer(true)'; sleep 0.3
expect 'once, and then it is connected' '[global.asked.length, !!global.named(global.panel(), "Disconnect Buds")].join()' '"1,true"'
[ -z "${PICTURES:-}" ] || shot "$PICTURES/devices.png" >/dev/null
quietly 'global.press("Connect Away speaker")'; quietly 'global.answer(false)'; sleep 0.3
expect 'one that is away is said to be' 'global.says(global.panel(), "Could not connect")' true
quietly 'global.press("Disconnect Buds")'; quietly 'global.answer(true)'; sleep 0.3
expect 'and a connected one is let go' '[global.buds.connected, !!global.named(global.panel(), "Connect Buds")].join()' '"false,true"'
quietly 'global.fake.active = false; global.fake.list = []; global.isle().quick()'; sleep 0.9
quietly 'global.isle().quick()'; sleep 1; quietly 'global.press("More about Bluetooth")'; sleep 0.3
expect 'switched off, it says that' 'global.says(global.panel(), "Bluetooth is off")' true
