# Sheen on Windows

This is the map of the Windows shell, which began as [Smooth](https://github.com/fursonek/smooth): what the parts are, which rules hold them together, and the reasons that cannot be read from the code.

## Rules

1. **The taskbar can always be brought back.** Everything that touches it is written so that the program may die on the next line.
2. **Nothing runs when nothing happens.** The program sleeps in `GetMessageW`. There are no frames, no polling for things that can
   announce themselves, and what must be polled (processor load, for example) is polled only while it is on screen.
3. **What moves is moved by the compositor.** The program says where things should end up; Windows' own compositor gets them
   there, on its own thread and at the refresh rate of each screen. A busy program does not make a movement stutter.
4. **What can be decided without Windows is decided in `core`** and has tests.
5. **No guest code in other programs.** No injection, no hooks inside other processes, no changed system files.

## Crates

`motion`, `shapes` and `core` are in `crates/` and run anywhere. The others are in `windows/`.

```
motion   springs; no dependencies            ┐
shapes   colours, palettes, rectangles       ├ MIT or Apache-2.0, usable on their own
compose  glass, text, small moving parts     ┘
core     settings, dates, search, parsers, which button belongs to which window
platform windows, keys, sound, media, network, notifications, taskbar, tray
shell    state, views, input, and the loop that ties them together
```

`compose` knows nothing about the shell, `platform` draws nothing, and `core` has no Windows in it.

## One screen

Each monitor has a pair of windows covering all of it:

- the **showing** window has no redirection bitmap, holds the tree of visuals and lets every click through;
- the **input** window is invisible and has a region cut to the islands and panels, so clicks elsewhere reach whatever is below.

One pair per screen, however many islands there are, is what makes a pill able to grow into a panel without any window being
resized. With *Floating panels* enabled, the same pair draws the panel separately and leaves the islands in place.
Neither window ever takes part in Alt+Tab, Win+Tab or “show desktop”.

Above the painted content come live window pictures from the window manager (`compose/thumbs.rs`).

## Glass

A `Glass` is a backdrop, a tint, a rim, a shadow and content. All of them are tied by expressions to **five numbers in one property
set**: x, y, width, height, corner radius. The springs run on those numbers. The parts cannot drift apart while the shape
changes, because none of them has a size of its own.

Three backdrops: *live* (the windows behind, seen through a lens), *wallpaper* (a blurred picture painted once, the
cheapest that still looks like glass) and *solid* (also used when Windows is told to show no transparency).

The lens (`liquid.rs`, `behind.rs`, `bend.rs`, from [Lumbak](https://github.com/Joansitoh/lumbak)) is a tree of the live pictures
Windows makes of other windows, blurred a little and seen through fifteen rings that each shrink it a bit differently: flat in the
middle, steep at the rim, red and blue parted there. The compositor draws it. Our part is to say where the glass goes and which
windows there are, and only while glass is on the screen: with the dock hidden nothing is kept and nobody listens. It rests on two
doors that are not in the documentation (`print.rs`). So the plain blur of the host backdrop brush is always under it, and is what
is seen where a door is closed. Menus keep the plain blur.

The live backdrop shows what is behind the *window*, never the glass below in the same window. So a menu, which opens over panels, has a second
blur between backdrop and tint that takes care of those (`Glass::over`).

## Movement

`motion` describes springs by angular frequency and damping, and keeps an exact model of each one that runs. When a movement is
interrupted, the model supplies the position and the velocity at that moment and the next spring starts from there. This avoids asking
the compositor, whose answer would be a frame old.

Measured, because the documentation says otherwise: what the Windows spring animation calls `Period` is `1/ω`, not the time of one
oscillation.

Three things move on layers of their own, so that they never have to know about each other:

- An island sits in a *carrier* (`compose/play.rs`) that takes it over the edge of the screen and back. All islands set out from the pointer: the delay grows
  with the distance to it, and what is close starts smaller and is damped less, so it swings further. That is why the bar looks fullest where the
  pointer is. A carrier that is called back halfway turns around where it is.
- An app icon is two visuals. The outer one glides along the bar and grows under the pointer, by an expression; the inner one is squashed by a click
  and hops.
- The highlight of a button is squeezed, and a round light clipped to the button spreads from the click. It is thrown away afterwards.

To put a moving value somewhere *at once*, start an animation of a millisecond (`glass::put`). Stopping the old one and setting the value looks right
and is wrong now and then: the compositor skips a value it believes to be there already, and does not know where an animation has left it.
For the same reason a spring from a value to the same value is not started at all.

If Windows is set to show no animations, as many remote sessions are, values jump and only short fades remain. Icons still grow under the pointer:
that has a switch of its own.

## Painting

A view is a function `fn(&mut Ui)`. It draws itself and, in the same pass, records what it is made of: clickable spots with their action and
accessible name, and things that must move (progress, wave, caret, running text). The record is then used for hit
testing, keyboard focus, hover frames and screen readers. There is no tree of widgets that could disagree with the picture.

Everything that changes has a topic (a bit). A message sets bits, and a surface repaints if it cares about one of them. Long lists are
painted in strips, only near what is visible.

Direct2D draws into composition surfaces. The device is WARP, Windows' software rasteriser: the pictures are small and
rarely change, and on the computer this was written on the driver of a hardware device alone took the program from 31 to 110 MB. The blur, the springs and the blending are done by
the compositor on the graphics card either way. The device can be lost at any time, so everything on it can be rebuilt.

Icons are taken straight from the files they are in. The usual way, `IShellItemImageFactory`, leaves every icon it has touched in a list of the shell's, at
256×256 and for as long as the process lives, which made 48 MB for some 230 apps.
A program with no icon in its file is asked for the one its window shows.

## The loop

```
wait → window procedures write events into a queue → events and messages from
threads change the state and set topics → repaint what cares → publish names
for screen readers → wait
```

A window procedure only writes down what happened. Nothing re-enters the program halfway through a change, which is what makes one
mutable `App` possible without locks.

Four things learned the hard way:

- wait in `GetMessageW` with a timer, not in `MsgWaitForMultipleObjects`: the compositor sends out changes from inside `GetMessageW`;
- `GetMessageW` handles *sent* messages without returning, so an event written down there is followed by a posted one;
- the dispatcher queue controller must live as long as its thread;
- do not touch the compositor in a tick that changes nothing, because every touch makes it draw a frame.

Slow work (files, network, icons, sound, media) lives on other threads and answers with messages.

## Keys

The low-level keyboard hook has a thread to itself and only runs a small state machine (`platform/keys.rs`, tested key by key). If the hook did
not return within the time Windows allows, it would be removed without notice, so nothing else may happen there. The machine also compares
its idea of the held keys with the real one, since key releases disappear behind the lock screen and administrator prompts. And a release always
goes where its press went: if Windows saw Ctrl go down and not come up, it would stay down for every program.

Windows opens its own Start when Win is released and no other key came in between, so a key without a meaning is slipped in. While some games
run, even minimised, Windows takes no keys from other programs. That is tried out at every press of Win. If it fails, Windows never hears
that Win is down, and what it would have done with Win+E and the like is done by the shell (`Key::Native`). In a game only Win on its own and Alt+Tab
are taken, everything else stays with Windows.

Not everything that changes the volume is a key. A gesture on the touchpad goes straight to Explorer, which shows its bubble. When that window
appears and the volume changes at the same moment, the window is hidden and the pill speaks instead (`core/bubble.rs`). One without the other is
somebody else's business: a program that sets the volume by itself, or the brightness, which has the same window.

## Handing on the keyboard

Start needs the keyboard, so its window is the one in front when something is launched from it. Windows lets a program we start take over from there,
but takes that right back at the next key, and the release of Enter is one. A browser that is running already never had it. The new window would then
lie on top without the keyboard. So whoever starts something says so (`App::expect`), and the first window that is new, or that flashes because it may
not come forward, is brought to the front by us. If the keyboard has moved on in the meantime, nothing happens. If no window comes, the keyboard
goes back to where it was before Start.

## What was copied

`core/stash.rs` keeps the list, `shell/clips.rs` does everything with it. Pictures are saved the way they were copied, each in a folder
of its own, so that the file can have a name that says something wherever it is dragged to. The folder is named after the
picture, so the same one is never there twice. There is room for 60 pictures and 150 other things; what is kept for good does not count.

Pasting is a short wait rather than an action. The thing goes on the clipboard, the window from before gets the keyboard back, and Ctrl+V is only
pressed once that window has had it for a moment and *every key is up*. An Enter still held down would repeat in the other window, and in a chat that
sends the message. If the window does not come, or runs as administrator, it stays with copying, and the pill says so.

A picture counts as a screenshot if it comes from a program that takes them, or right after the keys for one. It then flies from
the pointer to its place in the pill. While the editor of the Snipping Tool is in front, each stroke copies the picture again;
only the last version is worth keeping, so it replaces the one before.

Windows runs a drag in a loop of its own until the button is let go. That loop has a thread for itself (`shell/take.rs`), which borrows the state of the
mouse from ours, or the bar would stand still for as long. Only copying is offered, so no program can take the file out of the list.
The picture on the pointer is ours: Windows draws one only over programs that ask for it, and none on the way there. It leans back from the way it
goes, and a screenshot that nobody took flies back into the pill.

## Taskbar

1. `hide` writes the current state of the taskbar to `taskbar.txt`, then sets it to hide itself and hides its windows. While the file
   exists there is something to put back.
2. The guard process waits for the main one to end, for whatever reason, and puts it back. It is started by an intermediate process that ends at once,
   so it does not belong to the process tree of the main one and “End process tree” does not reach it.
   If Explorer is down at that moment, the guard keeps trying for ten minutes.
3. If both die, the next start (or `sheen --restore`) finds the file.
4. If Explorer restarts, it broadcasts `TaskbarCreated`. The new taskbar is hidden again.

Whoever asks Explorer for something waits for its answer. That is what the thread `taskbar` is for: the interface only ever leaves a
request there and goes on, even if Explorer never answers. On the way out it waits two seconds, and leaves the rest to the guard.

The bar reserves its strip as an ordinary app bar, so maximised windows end above it. A bar that hides by itself reserves nothing.
When our tray host forwards an app bar message to Explorer, it re-allocates the shared `APPBARDATA` block for Explorer's process and
copies Explorer's updated rectangle back, so in-process, elevated, and third-party app bars work without spawning helper processes.

## The island and the dock

With `bar.island` on, and the bar at the bottom, the pill is an island of its own at the top (`Bar::apart` in `core/config.rs`). What holds:

- **It is whole, a line, or gone** (`Isle` in `shell/overlay.rs`). A window under it makes it a line of 130 by 5 that lets clicks through.
  What passes, such as a message or the volume, brings it back; so does the pointer. In full screen only the volume does.
- **The top is pushed, not touched.** A thread along the edge, as at the bottom, would take clicks from the tabs of a maximised browser. So
  while the island is a line, the host window asks for raw mouse input (`win::listen_for_push`), which goes on when the pointer cannot:
  50 counts upwards within half a second are a push, as on Ubuntu. Over a remote connection there are no such counts, and being at the
  edge for some moves has to do.
- **It has colours of its own** (`State::pal_of`), dark whatever the theme, and copies nothing from behind it. A panel that grows out of it follows the theme.
- **What belongs to it hangs under it and does not call the dock** (`at_the_top`). Everything else stands on the dock.
- **A second thing that goes on has a bubble beside it** (`Island::Bubble`). What goes on, and in which order it matters, is in
  `State::lasting`: the same order as in `moments.js` on Ubuntu. The first is the island's, the next one the bubble's.
- **The dock is one glass** (`lay_base`) with the islands as flat tiles on it, and comes and goes as one. Its measures are Ubuntu's.

With `bar.island` off, everything is as in Smooth, and as described below.

## Bluetooth

Windows has no call that connects a paired device. For what plays or records sound, `platform/bluetooth.rs` does what Windows' own *Connect* button does: it
asks the device's audio drivers to try once (`KSPROPERTY_ONESHOT_RECONNECT`, and `…_DISCONNECT` to let go). A driver is matched to its device by the container
id Windows gives both. The row says *Connecting…* until the device is there, or *Could not connect* after about 13 seconds.

A mouse, a keyboard or a controller connects by itself when it is switched on or touched. No program can do that for it, so a press on one opens the
settings of Windows.

## Long commands

`sheen run <command>` runs it with `cmd`, exactly as it was typed, and writes its beginning and end into a small file in `runs`
(`shell/runs.rs`). The shell looks there with its other look around, every two seconds. Only the name of the program and up to two plain
words after it are written: the rest of a command can hold a password.

A terminal doesn't wait for a program with windows, but it waits for a command file. So installing puts `sheen.cmd` into the user's
`WindowsApps` folder, where Windows looks for commands anyway. Uninstalling removes it, unless somebody changed it.

## Installing

A file that was only downloaded asks on its first page whether to install it (`install::offered`). Until then it runs as with `--try`. The
installed copy is written anew, not copied, or Windows' mark for downloads would come along. It is started with `--after <pid>` and waits for
the download to end. A download that is opened while there is an installed copy takes its place. `--here` starts a file as it is.

## Hiding

What a screen shows of the bar is one of four things (`Side` in `shell/overlay.rs`): all of it, only the pill, only a panel in the middle
of the screen, or nothing. A pure function decides, from whether the bar is unwanted there (a full-screen window, the setting, a window that
reaches it), whether the pointer called it back, whether something of it is open, and whether the pill has something to say.

- The islands are one row in the middle of the screen. A pill that comes out alone takes the middle itself, and slides to its place in the row
  if the rest of the bar follows.
- With nothing to show, the window is hidden too, so the system can hand the screen to a video or a game directly.
- The input window keeps a thread of two pixels along the edge. Touching it lights up the place at once, and 30 ms later the bar comes out
  from there. It leaves once the pointer is 80 units away.
- What is full screen has the edge to itself, without the thread. A video has buttons down there, and in many games the pointer wanders about
  unseen while the mouse turns the view.
- The space between an island and the edge belongs to the island. The pointer that called the bar is right there, so it already points at something,
  and the edge is easy to hit.
- To notice windows that come close, Sheen listens to the end of every move, and to changes of place only from the thread of the window in
  front: listened to globally, they are reported for everything that moves, the pointer included. A look every two seconds catches the rest.

## Moving windows

A preview dragged out of the bar becomes a card of its own (`Overlay::haul`). It follows the pointer without a spring, on every
screen it touches, so between two screens each shows its part. The outline is where the window will go; no outline means that
letting go changes nothing: over the bar, over the place the preview came from, or on the same screen for a maximised window.

`wins::landing` works that out from the window as it is now, and `wins::move_to` does it. An ordinary window keeps its size,
corrected for the scale of the other screen, and its invisible edges do not count. A maximised one has to be restored first:
Windows keeps it on its screen otherwise. Everything is posted, never sent, so a program that hangs cannot take the bar with it.

`wins::put` gives a window a place and a size, for the moods (`moods.rs`). A window that was just opened gets it twice, since some
programs move their first window themselves.

The live picture is moved, not registered again, or it would blink with every step of the mouse.

## Moods

`sheen_core::moods` has the rules, which are Ubuntu's: a mood keeps how it was left, what was there before the first is
Everyday's, and no window is closed. On Windows a mood also sets do not disturb, the power mode, and what stays awake
(`power::awake`). Windows has no way for programs to switch its night light, so Night leaves that alone.

The windows are written down once they have rested for 20 seconds. After the next logon (`util::logged_on`) they are what
"Bring back" offers; when only Sheen starts again they are not.

## Downloads

`downloads.rs` waits for changes in the downloads folder and sleeps while there are none. A file with the ending of a browser
that grows is a download; it is done when the file has its real name. How much it will be is not told on Windows.

## Notification-area icons

Programs send their icons to the window of class `Shell_TrayWnd`. Sheen has one of the same name in front of Explorer's, reads each request, and
passes it on unchanged, so Explorer stays up to date and takes over without a gap when Sheen ends. The layout of those requests is
not documented by Microsoft; the notes of the [ManagedShell](https://github.com/cairoshell/ManagedShell) project (Apache-2.0) were the source.
The parser accepts any bytes without panicking.

## Limits and faces

Plan limits come from Starling, and from the files and addresses named in the settings, in the format that `core/usage.rs` reads. An account told of
twice is one account, with the newer numbers. Numbers, bars and rings say what is left, unless the settings ask for what is used.

## Agents

`shell/agents.rs` runs the [helper](ARCHITECTURE.md#the-helper) as a library and turns what Starling says into the terms of this shell. The island and
its panel are `views/agents.rs`; the pill tells what is new (`core/agents.rs`). What holds on Linux holds here:

- Only a question that can be read in full in the panel can be allowed there (`Question::can_allow`).
- Win+Y allows and Win+Shift+Y denies. The first press only shows the question. While no agent asks, the keys stay with Windows.
- “agent” and a task in the search begins a new one, in a folder where one ran lately. It always asks before it changes something.
- A press within 0.4 seconds of a change among the questions does not count, and a question is answered once.
- The key for Starling is `starling.json` in the data folder.

There is no tile for Perch or Roost: both look after the computer they run on, and that is not the Windows one.

## Notifications

`platform/notify.rs` reads them, `core/toast.rs` understands them, and the pill shows a card: the app, who or what, and up to two lines.

**Windows' own banners** would show the same a second time, in another style. So `platform/banners.rs` switches them off while Sheen runs, with the
switch Windows has for each program under *Settings → System → Notifications* (`ShowBanner`). Everything still arrives and makes its sound. As with the taskbar, what was
set before goes to a file first (`banners.json`), and is given back on exit, by the guard process, on the next start or by `sheen --restore`. The rules are in
`core/banners.rs`:

- what the user has switched off, or changes meanwhile, is left as it is;
- a program that calls or rings an alarm keeps its banner, since the pill has no button to answer. The clock, Teams and Phone Link are known from the start, others after their first call;
- a program that Windows has never heard of shows its banner once;
- while the pill cannot tell — in a game, or with something full screen on every screen — Windows has them back;
- with `--try`, with *Notifications* off for the pill, or while their words cannot be read from Windows' list, nothing is switched off. *Windows shows its own banners too* leaves them on for good.

**The number on an icon** (`core/tasks.rs`) is the one the program gives itself, if it came as a package: that badge is in the same list of Windows. For all others it is
the notifications that came since the app was last in front. A notification belongs to the app with its sender's name, or to the pin or window that calls itself so (`app_behind` in `shell/state.rs`).

**The mark on an icon** (`platform/marks.rs`) is the small picture a program lays over its own taskbar button (`SetOverlayIcon`), as Teams, Discord and web apps do. It is
at the top right, as on Windows 11. If the program says in words what it means, it replaces our number; without words it may be anything, such as the face
of a browser's profile, and goes to the bottom right when there is a number too. `ITaskbarList3` runs inside the program and sends to the window named by `TaskbandHWND` on the first `Shell_TrayWnd`, which is ours. It names a window of
ours that reads the picture and passes everything on to Explorer. Two limits follow: there are none while Windows' own taskbar is kept, and a program that keeps the window it
found the first time shows its mark only if it was started after Sheen.

Windows gives other programs the words of a notification but not its picture. That is in the original text, which Windows keeps in
`wpndatabase.db`; it is opened read-only, with the SQLite that comes with Windows, and only when there is a new notification. That there is one shows in the size and
the time of that file and its write-ahead log: asking Windows for the list takes several calls into another process for every notification in it, which with
50 of them was all the work an idle Sheen did (`core/looks.rs`). If reading ever stops working, the icon of the app
is shown instead.

The same text can say where a click leads. A page of the web or of the settings of Windows is opened. Any other address would start some program with words
that came with a message, and what only the sender understands is not guessed at. Then the app
comes forward instead. A message never puts a window away, as a click on the icon does.

## Uninstalling

Windows has a list of apps and a list of uninstallers, and nothing that ties one to the other. `core/removal.rs` does, by the name without its
version, the program the entry shows as its icon, and the folder. A folder that holds several entries proves nothing, and two entries that fit equally
well are none. Then, and for everything without an entry, the menu leads to *Installed apps* in the settings of Windows.

Packages are removed by Windows directly, games by Steam, and the rest by their own uninstaller. Quite a few of those ask nothing, so Sheen does, and
names what the entry says: “Git”, not the “Git Bash” that was clicked. As uninstallers copy themselves elsewhere and end at once, the end of the
process means nothing. An app counts as gone when its entry is, and only then do its pins go.

## Updating

`shell/update.rs` does it, `core/release.rs` reads what GitHub says. Sheen looks for a new version 40 seconds after it starts and every six hours, and tells about each
version once. It never installs anything by itself.

A release counts if it is neither a draft nor a preview, its number is higher, and it has a file `sheen.exe` in our repository with a
SHA-256 sum. The sum is the one GitHub works out for every uploaded file, and nothing is run before it matches. It guards against a broken download, not
against somebody who can publish releases here; that would take a signature.

A running program cannot be overwritten, but it can be renamed. So:

1. The download goes next to the program as `sheen.new.exe`, and has to answer `--version` with `Sheen x.y.z`, the version it was announced as.
   A file for another processor, or one that a virus scanner took away, fails here, while nothing has changed yet.
2. The program is renamed to `sheen.old.exe`, the new one to `sheen.exe`.
3. `sheen.old.exe --handover` waits for the running copy to end, starts the new one and watches it for 20 seconds. If it ends badly or has no
   windows by then, the names are changed back, the old version starts, and says what happened.
4. The new copy deletes `sheen.old.exe` once that is over.

So two things have to stay as they are, because older versions rely on them: the name of the file in a release, and the answer to `--version`.

GitHub answers “not found” for a repository that is not public. In that case Sheen asks `gh`, GitHub's own command line tool, if it is installed;
it signs in by itself, and Sheen never sees a token.

## Files

In `%LOCALAPPDATA%\Sheen` (or the folder in `SHEEN_HOME`):

| | |
|---|---|
| `config.toml` | settings; a wrong value falls back alone, an unreadable file is kept as `config.broken.toml` |
| `todos.json`, `events.json`, `stash.json`, `screen.json` | your data |
| `stash` | the pictures that were copied |
| `moods.json` | the mood that is on, how each looks, and where the windows were: programs and places, no titles |
| `looks` | the wallpapers of the moods that were used |
| `taskbar.txt` | there only while the taskbar is hidden |
| `starling.json` | the key this dock has for Starling; pairing again makes a new one |
| `runs` | long commands that go on, or have just ended |
| `timer.json` | there only during an update: the timer that was running |
| `update.json` | which version ran last, and which one you have been told about |
| `crash.txt` | the last panic, if there was one; it is not sent anywhere |

Every file is written next to the old one and then swapped in, so a power cut leaves either the old or the new version.

## Trying things

- `tools/windows-desktop.ps1` drives a real desktop with the mouse, checks the island, the dock and the installation, and keeps a picture of
  each step. GitHub runs it for `main` and for branches named `try/…`; the pictures are under `pictures` there:
  `gh run download -n pictures`. It installs Sheen for the current user, so do not run it on a computer in use. That computer has no
  graphics card, so glass looks solid there.
- `tools/windows-views.ps1` paints every panel, dark and light. GitHub keeps them under `pictures/views`.
- `sheen --try` starts beside the taskbar and takes no keys.
- `sheen --render <view> out.png [light] [pl|ru] [scale=1.5] [wall=picture.jpg]` paints one view with made-up data and no window: `bar`, `home`,
  `shelf`, `start`, `search`, `clips`, `clips-pictures`, `shot`, `quick`, `wifi`, `sound`, `weather`, `switcher`, `settings-look`, `widget-ai`, `widget-music`, `widget-computer`, `agents`, `agents-unpaired`, `pill-timer`, `update`, `updating`…
- `sheen --render layers <folder> <view>…` takes views apart: the content without the glass, icons on their own, and `layers.json` with where it all goes.
  Views can have a value there, such as `pill-volume:0.4` or `search:timer 10`.
- `SHEEN_HOME` is the data folder. Two copies with different folders can run at once.
- `SHEEN_SCREEN=1` uses that monitor only, counted from 0; `1,2` uses both. `SHEEN_TEST=1` is for automatic checks: the program takes neither the focus nor the clipboard.
- `cargo run -p sheen-platform --example probe -- <part>` prints what the platform layer sees.

## Left out on purpose

- Updates that install themselves: a shell should not restart in the middle of something.
- Replacing Win+Tab and virtual desktops: Windows has no public interface for them.
