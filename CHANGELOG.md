# Changes

What is under a version here becomes the text of its release, and what the program shows before it updates. So it is written for
those who use Sheen: what they will notice, in plain words.

## 0.1.6

- On Ubuntu: the dock and the island no longer flicker or vanish over a window that fills the screen, such as a maximised web app.
- On Ubuntu: an app that is updated while it runs keeps its one icon in the dock. Before, it was there twice, and the dock grew with
  every app that was opened or closed, until the next login.
- On Ubuntu: a message with a picture that comes from no known app is shown. Before, the island stayed empty until the next login.

## 0.1.5

- On Ubuntu: the dock no longer leaves while the pointer is on it, which happened when the computer was busy, or when a program on another
  screen went to or from full screen.
- On Ubuntu: the dock, the island and the bar beside it wait longer for the pointer to come back, and the pointer may stray a little above the dock.

## 0.1.4

- On Windows 11: press a paired headset or speaker under Bluetooth to connect it, and press it again to let it go. A mouse, a keyboard or
  a controller connects by itself, and pressing one opens the Bluetooth settings of Windows.
- On Windows 11: the mark that a program draws on its taskbar button, such as the number of unread messages in Teams, Discord or a
  web app, is on its icon in the dock too. Close and open such a program once after updating; some only look for the taskbar when
  they start.
- On Windows 11: messages for a web app or for a second profile of a browser are counted on the right icon.
- On Ubuntu: the arrow on the Bluetooth tile lists your paired devices. Press one to connect it or to let it go.

## 0.1.3

On Ubuntu and on Windows 11:

- Each app's icon in the dock shows how much waits in it, until you have looked at the app.
- A message is a card of its own, in Sheen's look: the app, who wrote, and what they wrote.

On Ubuntu:

- A login code shows from whom it came, and its Copy button keeps it out of the list of what you copied. A year or a telephone
  number is no longer taken for a code.
- Switching off "Remember what I copy" forgets what was already remembered.
- Updating is safer: a warning no longer breaks the check, a new version never overwrites the one you run, and one that needs a new
  login waits for it. The `sheen` command runs from your copy of the code, so run `git pull` there once to get this.
- Picking a colour and the shelf let go of the screen when your monitors change.

On Windows 11:

- While Sheen tells what arrives, the banner of Windows is switched off, so nothing is said twice. Calls and alarms keep theirs; an
  app that Sheen has not yet seen call shows only the card the first time, and a reminder has no Snooze. To have all the banners as
  before, switch on "Windows shows its own banners too" under Settings → Island.
- The number on an icon counts notifications, or is the app's own where it came from the Store. Numbers that other programs draw on
  their taskbar buttons can't be read.
- A click on a message opens only web pages and the settings of Windows, so no message can start a program.
- The taskbar comes back more surely after something went wrong, and an enormous text or picture that you copy is left alone.

## 0.1.2

On Ubuntu and on Windows 11:

- Moods: press the computer's tile, or Super (the Windows key), Alt and a number. One press sets the wallpaper, the theme, the
  accent, how the computer works, and your windows. Put your windows where you want them and keep them for a mood; next time they
  go back there, and a program that is closed is opened. Your own wallpaper stays with Everyday. No window is ever closed.
- After you log in, "Bring back" in the same place opens the windows of your last session where they were.
- Write back to an agent from the island or its tile: pick one of its answers, or type your own words. To a yes or no you can also
  say what to do instead.
- The timer is a dial. Drag it, scroll on it or use the arrow keys; let go and it begins.
- Scroll on an app in the dock to make only that app louder or softer.
- Downloads show in the bubble beside the island. What has arrived is kept at hand, to be dragged on.

On Windows 11:

- The dock and its panels are liquid glass, as on Ubuntu: what lies behind is seen through a thick lens, which bends it at the edge,
  splits its colours there and catches the light of your pointer. Settings → Look still has the calmer kinds of glass.

## 0.1.1

On Ubuntu:

- The glass is a lens now: its edges bend what lies behind, split its colours and catch the light, also that of your pointer. More of
  the desktop shines through, and what is on it stays easy to read.
- A second thing on the island leaves it like a drop, and melts back when it is over.

On Windows:

- The icons in the dock grow under the pointer also where Windows has its animation effects off, as it often has in a remote
  session. "Magnify icons" under Settings → Dock switches it off.

## 0.1.0

The first version of Sheen, made from Smooth 0.6.0.

On Ubuntu and on Windows 11, with the same look and the same keys:

- An island at the top that floats over your windows: the time, agents that need you, music, a timer, messages with their login
  codes, the volume, and whether the microphone or camera is in use. A second thing has a small bubble beside it. Over a window
  the island is a thin line that lets clicks through. Push the pointer against the top to bring it back.
- A glass dock with live tiles: music, agents with Allow and Deny, what is left of your accounts, and the computer. On Ubuntu also
  the local model, on Windows also GitHub.
- Press Super or the Windows key for the search: apps, files, sums, settings, timers and the web. Type "agent" and a task, and an
  agent in Starling starts on it. It asks before it changes something.
- With that key and N: the calendar, a timer, notifications and to-dos. With A: the quick settings. With V: what you copied. Alt
  and Tab shows the windows as live pictures.
- With that key and Y you see what an agent asks. Pressed again, it is allowed; with Shift it is denied.
- `sheen run` before a long command in a terminal: the island shows that it runs, and tells when it ends.
- The first start shows the basics and pairs with Starling. The settings have the theme, four accents, the tiles, what the island
  tells, the keys, and what goes online.

On Ubuntu:

- A button on the island gets the newest version and shows it without logging out. `sheen update` does the same in a terminal.
- The computer's tile has Roost's modes. The island also tells of meetings with a button to join, of headphones, of a screenshot
  with what you can do with it, and of a to-do that is due.
- Drag a file against the top of the screen, and a shelf keeps it at hand.
- Rest the pointer on an app in the dock and its windows show above it.
- Press Super twice for all windows. That view shows Sheen's dock too.
- `tools/share-windows` brings the Windows version to another computer of yours without a GitHub account.

On Windows:

- Open the downloaded file and it installs itself, or only lets you try it.
- Drag something onto the island and it stays there, with what you copied.
- Smooth's bar with the pill in the middle is still there: switch off "Island at the top" under Settings → Island.
- Limits no longer come from T3 Code, Claude or Codex, and the pill no longer tells about the agents of T3 Code. A file or an
  address of your own still works, under Settings → Starling.
- Settings are kept in a folder of their own, so Smooth's are left alone.
