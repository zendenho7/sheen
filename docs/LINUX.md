# Sheen on Linux

On Linux, Sheen is one GNOME Shell extension, in `linux/extension/`. It runs inside the desktop's own process, so it does little,
waits for nothing, and leaves nothing behind when it is switched off.

## Code map

Each module uses only those below it.

| Module | What it owns |
| --- | --- |
| `extension.js` | Loading the newest version that starts, swapping it while the desktop runs, and no overview at login |
| `dock.js` | Which screens have a dock and an island, telling the docks what has changed, and opening the settings and the first run |
| `bar.js` | The dock on one screen: where it stands, when it leaves, which apps it shows, the swelling |
| `island.js` | The island on one screen: its place and size, when it grows, when it is only a line |
| `faces.js` | What the island looks like for each thing it tells, small and grown |
| `now.js` | All there is to tell, shared by the islands: messages, the volume, questions, a timer, the music |
| `alerts.js` | How much waits in each app, for the number on its icon |
| `banners.js` | Taking the place of GNOME's notification banners and of its volume window |
| `topBar.js` | GNOME's own bar: out of the way, and back when it is called |
| `today.js` | The calendar, the notifications and the to-dos, under the island |
| `quick.js` | The quick settings under the island: network, sound, brightness, theme, power |
| `devices.js` | The paired Bluetooth devices there, to connect and let go |
| `settingsPanel.js`, `hello.js` | The settings and the first run, in the middle of the screen |
| `settings.js`, `settingsList.js` | What is set, in `~/.config/sheen/settings.json`, and the rules for what can be |
| `switcher.js`, `previews.js` | The windows as live pictures: for Alt and Tab, and above an icon of the dock |
| `clips.js`, `clipList.js` | What was copied: remembering, choosing and pasting it, and the rules for what stays |
| `search.js`, `recents.js` | Search through what GNOME's overview asks: apps, files, settings and sums. Timers, agents, the web and the newest files are its own |
| `finder.js` | The field and the list under it that both of those use |
| `keys.js` | All keys of Sheen, and giving GNOME's back |
| `moods.js`, `moodsPanel.js`, `moodList.js` | Moods: look, mode and windows in one choice; the panel; and the rules |
| `places.js` | Where the windows are, and bringing them back there |
| `overviewDock.js` | GNOME's dock in the overview, out of the way of ours |
| `onTop.js` | Keeps the dock and the island in sight over a window that covers a screen |
| `linger.js` | How long something that was called waits for the pointer before it leaves |
| `runs.js` | Long commands, from the files that `sheen run` writes |
| `meetings.js` | The meeting that begins soon, and its link, from the calendars GNOME knows |
| `headphones.js` | Headphones over Bluetooth: connected, and a low battery |
| `updates.js` | Whether there is a newer Sheen, and the button that gets it |
| `downloads.js`, `arriving.js` | What a browser or Perch Studios is getting, and the rules for its name and progress |
| `shelf.js` | When the shelf opens and where it stands |
| `shelfWindow.js`, `shelfList.js` | The shelf itself, a program of its own, and its list of files |
| `todos.js`, `todoList.js` | The to-dos, in `~/.local/share/sheen`, and the rules for a day and time typed in words |
| `weather.js`, `skies.js` | The weather of the town that is set, from Open-Meteo, asked for when somebody looks |
| `machine.js`, `machineList.js` | The disk and the network of this computer |
| `awake.js` | Keeping the computer awake while a model runs, when that is set |
| `using.js` | Whether the microphone, the camera or the screen is in use |
| `covered.js` | Whether a window lies where the island floats |
| `moments.js` | Rules without a desktop: what the island tells first, and login codes in messages |
| `dial.js` | The dial of the timer |
| `appSound.js`, `wheel.js` | How loud one app is, and steps of the wheel |
| `edge.js` | When the pointer is pushed against the bottom or the top of a screen, and whether it carries something |
| `musicTile.js`, `musicPanel.js` | What is shown of the music, small and large |
| `agents.js`, `usage.js`, `model.js`, `modes.js` | The live tiles, each with its panel |
| `parts.js` | What those are made of: words, buttons, rings, meters, columns |
| `controls.js`, `themes.js`, `pairing.js` | What is set with the pointer: switches, sliders, fields; the themes and accents; pairing with Starling |
| `figures.js` | Rules without a desktop: short numbers, which limit counts, what can be allowed here |
| `popup.js` | One open panel: its place, how it opens, what closes it |
| `appIcon.js` | One app: its picture, its dot, its clicks and menu |
| `glass.js` | The one material: a lens over what lies behind, and its shader |
| `ink.js` | The island and its bubble, drawn as one fluid |
| `palette.js` | The tint for dark and for light. Other colours are in `stylesheet.css` |
| `accent.js`, `pace.js` | Another accent than teal, and how lively things move |
| `opening.js` | Opening an address, a file or a page of Ubuntu's settings |
| `feed.js` | Running the [helper](ARCHITECTURE.md#the-helper), and the newest it told of Starling, Perch and Roost |
| `song.js` | The song that tile and panel share, with its cover |
| `media.js` | The adapter to media players, over MPRIS on the session bus |
| `cover.js` | Downloading covers and keeping at most 60 of them, in `~/.cache/sheen/covers` |
| `track.js` | Rules without a desktop: reading a song, times, repeat, a cover's colour |

`linux/tools/desktop` runs all of it in a desktop of its own. There `linux/tests/fakePlayer.js` stands in for Spotify and
`linux/tests/fakeHelper.js` for the helper. `linux/tools/check` tests the rules
without a desktop, the `sheen` command, and in that desktop the start, the settings and every key.

## Versions

The `sheen` command is `linux/tools/switch`, a Python program without other packages. Installed, it looks like this:

```
~/.local/share/gnome-shell/extensions/sheen@zen.local/
  extension.js, metadata.json     the loader; when it changes, one login is needed
  current                         the installed versions, the newest first
  next                            the same, while they wait for the next login
  running                         what the desktop shows now, written by the loader
  versions/<name>/                one version: its code, style, helper, and version.json
```

GNOME reads the code of an extension once in a session, by the address of each file. A version in a folder of its own has
addresses that are new, so it can be loaded beside the old one. `sheen update` fetches `main`, takes a copy of it apart from
the folder it was called from, builds the helper there, and writes `current` last. The loader sees that, reads the new code,
and only then takes the old one off the screen. When it does not start, the one that ran last comes back.

The loader itself stays as it is until the next login. A version that comes with another one is named in `next` in the place of
`current`, and the new loader takes that over when the session begins, so no version is started by a loader it was not made for.
A folder in `versions` is never written twice.

`sheen run` writes `$XDG_RUNTIME_DIR/sheen/runs/<pid>.json` at the beginning and the end of a command. How long commands take is
kept in `~/.local/state/sheen/runs.json` under a fingerprint of the command, because a command can hold a password.

## What holds

- **Glass is a thick lens** (`glass.js`): flat in the middle, round at the edge. The rim looks further in, blue more than red, and takes
  the light from the top left and from the pointer. The colours behind stay as they are; only what is too bright for white words is
  dimmed, or too dark for black ones lit, so a panel can be read over anything.
- **The island and its bubble are one fluid** (`ink.js`): where they come close they run together. It copies nothing from behind and
  is drawn again only when one of them moves.
- **Glass takes the size it is given.** It holds the whole wallpaper, and would ask for that size.
- **Glass lines up with where it rests,** not with where it is on the screen: a panel is smaller
  while it opens.
- **Glass shows windows only while it can be seen,** since each is drawn a second time for it.
- **A hidden bar costs nothing:** no timer, no frames, no copies of windows, and no questions to Perch or Roost. The edge is a barrier of
  the compositor, which speaks up only when the pointer runs into it.
- **Nothing is allowed that can't be read in full** in the panel, and a press within 0.4 seconds of a new question
  doesn't count: it was meant for what stood there before.
- **A panel is redrawn only where its words changed,** so a press is never lost to news that came in between.
- **The island takes no room and is never in the way of a press.** Where a window lies under it, it is a line of 5 pixels that
  lets presses through. It opens for what just happened, for 8 seconds when an agent asks, and when the pointer is pushed
  against the top. The line's colour says what it holds: amber when an agent waits, red when something listens or watches.
- **What GNOME's bar tells is not lost with it.** The island tells of the microphone, the camera and the screen in its place. In
  full screen and in the overview, where there is no island, GNOME shows its own banners and volume again.
- **GNOME decides which notifications are shown:** do not disturb and each program's settings hold as before.
- **The number on an icon is what waits unseen.** An app that tells docks a number of its own, as Ubuntu's dock knows it, is believed;
  a browser's number of downloads is no alert. For all others the notifications count that GNOME keeps, until the app was in front.
- **Switching off gives GNOME all of it back.** What is replaced is set on GNOME's objects, and deleted from them again.
- **A timer outlives the lock screen and an update.** GNOME switches extensions off while the screen is locked, so the loader
  keeps an object for what has to go on.
- **Nothing is installed by itself.** Sheen looks for a newer version when the island is opened and four times a day, unless that is
  switched off, and gets it when the button is pressed.
- **A mood closes nothing.** Windows that don't belong are minimised, and only on the workspaces the mood uses. Windows are kept
  as the program's name and a place in parts of the screen, in `~/.local/state/sheen/moods.json`; never their titles.
- **A mood keeps how you leave it,** and what was there before the first one is Everyday's. So the person's own wallpaper is never lost.
- **Roost owns the mode.** When it changes there, or at a time of day, the look follows but no window moves. The look is put on
  again once Roost has switched, as leaving Night puts the theme back that was there before it.
- **Only known places get a Join button,** over https: the text of an invitation comes from other people.
- **What was copied stays in memory.** It is never written to a file, logging out forgets it, and what a password manager
  marks as secret is not read, nor a login code that was copied from the island. Switching it off forgets all of it at once.
- **The shelf keeps where files are,** not copies, and at most 12 of them.
- **An agent that starts from the search asks first.** It begins as the last one in that folder did, but always with Starling's
  "ask before each command and change", whatever that one had.
- **The key for Allow shows the question first.** Only the second press answers, so nothing is allowed unseen.
- **The helper ends with the dock.** It stops when its input closes, also when the desktop crashes.
- **The spot under the pointer stays under it** while icons swell, so a click hits what was aimed at.
- **Only covers and the weather come from the internet:** the address that the player gives, over https, up to 4 MB, and the
  weather only once a town is chosen.

## Decisions

| Decision | Why |
| --- | --- |
| Tiles draw what a program says; they don't show its window | One design, and it works while the program's window is closed |
| Programs that need a key or a lasting connection go through a helper beside the extension | A stuck connection must not stop the desktop, and no key belongs in its process |
| MPRIS for Spotify, not Spotify's web service | No account, no key, and it works with other players |
| The island is dark on every wallpaper, and not of glass | It is always in sight. Glass copies the windows behind it with every frame; this costs nothing while it is still |
| Another accent is a second stylesheet with the teal lines said again | One stylesheet to write, and GNOME takes it without a restart |
| `tests/desktop/start.sh` starts Sheen under a window | It starts that way after each update and each time the screen is unlocked, and once failed only there |
| The clipboard is read with `Meta.Selection` | `St.Clipboard.get_content` hands JavaScript bytes that it frees itself, which can end the desktop |
| Today and the quick settings are panels of our own | They look as the rest does and as on Windows. GNOME's stay in its bar, which a push against the top brings |
| The search asks GNOME's own finders | Files, settings and sums are found already, and each can be switched off in Ubuntu's settings |
| GNOME's dock is made flat, not hidden | Hidden, it trips over icons that it never made; and it keeps the room for ours |
| Downloads are read from the folder | Browsers tell how far they are only on some desktops. A file with their ending that grows is one in any of them; where the size is not known the island says how much and how fast |
| The windows of the last session wait for a press | Programs that open by themselves after a login are a surprise, and some open their own windows again |
| The shelf is a program of its own | GNOME's shell can't hand a file to a window; an ordinary program can |
| A file is pushed against the top to open the shelf | GNOME tells the shell nothing of a drag between windows. The edge still feels the pointer, and the picture that is dragged shows that something is carried |
| Updates come from the repository, not as a download | The helper is built in seconds, on the computer it is for |
| The dock and the island measure whether the pointer is on them | GNOME's own mark stays set when a pressed button goes away with its face, and is late when the computer is too busy to draw: the dock left from under the pointer |
| The dock and the island ask GNOME to draw while they are over a window | GNOME sends a window that covers a screen straight there, and what is over it is seen only while something moves. A desktop without a screen never does that, so the test reads what GNOME says of each frame |
| A barrier lets the pointer go sideways too | Mutter holds a pointer that leaves the edge aslant when only straight away is allowed |
| The dock is hidden until the pointer is pushed against the edge | Windows get the whole screen. Pushing instead of touching, so aiming at something low in a window does not call it |
