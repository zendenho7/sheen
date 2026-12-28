# Sheen on Linux

On Linux, Sheen is one GNOME Shell extension, in `linux/extension/`. It runs inside the desktop's own process, so it does little,
waits for nothing, and leaves nothing behind when it is switched off.

## Code map

Each module uses only those below it.

| Module | What it owns |
| --- | --- |
| `extension.js` | Switching on and off, and no overview at login |
| `dock.js` | Which screens have a bar, and telling the bars what has changed |
| `bar.js` | The dock on one screen: where it stands, when it leaves, which apps it shows, the swelling |
| `edge.js` | When the pointer is pushed against the bottom of a screen |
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
`linux/tests/fakeHelper.js` for the helper. `linux/tools/check` tests `track.js` and `figures.js`.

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
- **The helper ends with the dock.** It stops when its input closes, also when the desktop crashes.
- **The spot under the pointer stays under it** while icons swell, so a click hits what was aimed at.
- **Only covers come from the internet:** the address that the player gives, over https, up to 4 MB.

## Decisions

| Decision | Why |
| --- | --- |
| Tiles draw what a program says; they don't show its window | One design, and it works while the program's window is closed |
| Programs that need a key or a lasting connection go through a helper beside the extension | A stuck connection must not stop the desktop, and no key belongs in its process |
| MPRIS for Spotify, not Spotify's web service | No account, no key, and it works with other players |
| The dock is hidden until the pointer is pushed against the edge | Windows get the whole screen. Pushing instead of touching, so aiming at something low in a window does not call it |
