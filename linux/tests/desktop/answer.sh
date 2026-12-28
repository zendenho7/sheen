# Runs in `linux/tools/desktop`: what an agent asks is answered from the island, with a press or in one's own words.
expect() { local got; got=$(js "$2"); [ "$got" = "(true, '$3')" ] && echo "ok     $1" || echo "wrong  $1: got $got, wanted $3"; }
quietly() { js "$1; 1" >/dev/null; }
quietly 'global.sheen = () => Main.extensionManager.lookup("sheen@zen.local").stateObj._dock; global.isle = () => global.sheen()._islands[0]
const {Clutter, GLib} = imports.gi, seat = Clutter.get_default_backend().get_default_seat();
global.keys = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
global.key = (key, down) => global.keys.notify_keyval(GLib.get_monotonic_time(), key, down);
global.ask = questions => global.sheen()._feed.ask({ask: "agents", agents: questions.map((question, i) => ({id: "q" + i, title: ["Tide tables", "Harbour", "Names"][i], project: "harbour",
    doing: "asking", since: Date.now() - 60000 * (9 - i), note: "", question: {request: "r" + i, generation: 1, cut: false, yes_or_no: false, words: false, options: [], ...question}}))})
global.find = (actor, text) => actor.label === text ? actor : actor.get_children().map(child => global.find(child, text)).find(Boolean) ?? null'
tap() { quietly "global.key($1, 1)"; sleep 0.04; quietly "global.key($1, 0)"; sleep 0.04; }
write() { local i; for ((i = 0; i < ${#1}; i++)); do tap "$(printf '0x%x' "'${1:i:1}")"; done; }
picture() { [ -z "${PICTURES:-}" ] || shot "$PICTURES/$1.png" >/dev/null; }
said() { tail -1 "$SHEEN_ASKS"; }
asked() { [ "$(said)" = "$2" ] && echo "ok     $1" || echo "wrong  $1: $(said)"; }
ENTER=0xff0d ESCAPE=0xff1b
quietly 'global.sheen()._popup?.close(true)'

quietly 'global.ask([{text: "Which should the page show first, the tide or the weather?", options: ["The tide", "The weather"]}, {text: "npm test", yes_or_no: true}, {text: "What shall I call it?", words: true}])'
sleep 0.8
quietly 'global.isle()._press()'; sleep 1.2; picture ask-options
expect 'the island offers the options of a question' '["The tide", "The weather"].every(text => global.find(global.isle()._face, text))' true
expect 'and one can write at once' '!!global.isle()._entry && global.stage.key_focus === global.isle()._entry.clutter_text' true
quietly 'global.find(global.isle()._face, "The tide").emit("clicked", 1)'; sleep 0.7; picture ask-sent
asked 'an option is sent word for word' '{"ask":"answer","agent":"q0","request":"r0","generation":1,"reply":{"say":"choice","option":"The tide"}}'
expect 'and the island says so' '[global.isle()._first, global.sheen()._now.reply?.note].join()' '"sent,The tide"'
sleep 2.4; picture ask-yes-no
expect 'then the next question comes by itself' '[global.isle()._first, global.isle()._grown, global.sheen()._now.asking[0].id].join()' '"ask,true,q1"'
write 'only fast'; sleep 0.3; picture ask-written; tap $ENTER; sleep 0.4
asked 'words to a yes or no are a no with what to do instead' '{"ask":"answer","agent":"q1","request":"r1","generation":1,"reply":{"say":"no","text":"only fast"}}'
sleep 2.8
write 'gull'; tap $ENTER; sleep 0.4
asked 'and words to a question for words are the answer' '{"ask":"answer","agent":"q2","request":"r2","generation":1,"reply":{"say":"text","text":"gull"}}'
sleep 2.6
expect 'with no question left the island is small, and the keyboard is given back' '[global.isle()._grown, !!global.isle()._grab, Main.modalCount].join()' '"false,false,0"'
quietly 'global.ask([{text: "Which?", options: ["A", "B"]}])'; sleep 0.8
quietly 'global.isle()._press()'; sleep 0.8; write 'ne'; tap $ESCAPE; sleep 0.5
expect 'Escape leaves without an answer' '[global.isle()._grown, global.sheen()._now.asking.length, Main.modalCount].join()' '"false,1,0"'
quietly 'global.sheen()._bars[0].show()'; quietly 'global.sheen()._bars[0]._live[0].emit("clicked", 1)'; sleep 0.9; picture ask-panel
expect 'the panel over the dock offers the same' '!!global.find(global.sheen()._bars[0]._popup._panel, "A")' true
