# Sheen on Linux

On Linux, Sheen is one GNOME Shell extension, in `linux/extension/`. It runs inside the desktop's own process, so it does little,
waits for nothing, and leaves nothing behind when it is switched off.

## Code map

Each module uses only those below it.

| Module | What it owns |
| --- | --- |
| `extension.js` | Switching on and off, and no overview at login |
| `dock.js` | Which screens have a dock and an island, and telling the docks what has changed |
| `bar.js` | The dock on one screen: where it stands, when it leaves, which apps it shows, the swelling |
| `island.js` | The island on one screen: its place and size, when it grows, when it is only a line |
| `faces.js` | What the island looks like for each thing it tells, small and grown |
| `now.js` | All there is to tell, shared by the islands: messages, the volume, questions, a timer, the music |
| `banners.js` | Taking the place of GNOME's notification banners and of its volume window |
| `topBar.js` | GNOME's own bar: out of the way, back when it is called, and its menus under the island |
| `using.js` | Whether the microphone, the camera or the screen is in use |
| `covered.js` | Whether a window lies where the island floats |
| `moments.js` | Rules without a desktop: what the island tells first, and login codes in messages |
| `edge.js` | When the pointer is pushed against the bottom or the top of a screen |
| `musicTile.js`, `musicPanel.js` | What is shown of the music, small and large |
| `agents.js`, `usage.js`, `model.js`, `modes.js` | The live tiles, each with its panel |
| `parts.js` | What those are made of: words, buttons, rings, meters, columns |
| `figures.js` | Rules without a desktop: short numbers, which limit counts, what can be allowed here |
| `popup.js` | One open panel: its place, how it opens, what closes it |
| `appIcon.js` | One app: its picture, its dot, its clicks and menu |
| `glass.js` | The blurred, tinted material and its shader |
| `palette.js` | The tint for dark and for light. Other colours are in `stylesheet.css` |
| `feed.js` | Running the [helper](ARCHITECTURE.md#the-helper), and the newest it told of Starling, Perch and Roost |
| `song.js` | The song that tile and panel share, with its cover |
| `media.js` | The adapter to media players, over MPRIS on the session bus |
| `cover.js` | Downloading covers and keeping at most 60 of them, in `~/.cache/sheen/covers` |
| `track.js` | Rules without a desktop: reading a song, times, repeat, a cover's colour |

`linux/tools/desktop` runs all of it in a desktop of its own. There `linux/tests/fakePlayer.js` stands in for Spotify and
`linux/tests/fakeHelper.js` for the helper. `linux/tools/check` tests `track.js`, `figures.js` and `moments.js`.

## What holds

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
- **Switching off gives GNOME all of it back.** What is replaced is set on GNOME's objects, and deleted from them again.
- **A timer outlives the lock screen,** where GNOME switches extensions off: `now.js` keeps it in the module.
- **The helper ends with the dock.** It stops when its input closes, also when the desktop crashes.
- **The spot under the pointer stays under it** while icons swell, so a click hits what was aimed at.
- **Only covers come from the internet:** the address that the player gives, over https, up to 4 MB.

## Decisions

| Decision | Why |
| --- | --- |
| Tiles draw what a program says; they don't show its window | One design, and it works while the program's window is closed |
| Programs that need a key or a lasting connection go through a helper beside the extension | A stuck connection must not stop the desktop, and no key belongs in its process |
| MPRIS for Spotify, not Spotify's web service | No account, no key, and it works with other players |
| The island is dark on every wallpaper, and not of glass | It is always in sight. Glass copies the windows behind it with every frame; this costs nothing while it is still |
| A barrier lets the pointer go sideways too | Mutter holds a pointer that leaves the edge aslant when only straight away is allowed |
| The dock is hidden until the pointer is pushed against the edge | Windows get the whole screen. Pushing instead of touching, so aiming at something low in a window does not call it |
