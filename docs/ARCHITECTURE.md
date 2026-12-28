# Architecture

One look on two desktops. Each has a shell of its own, because GNOME and Windows let a dock in by
entirely different doors; what needs neither is shared.

| Folder | What it holds |
| --- | --- |
| `crates/core` | Settings, dates, search, sums, limits and other rules, without a desktop |
| `crates/helper` | What the dock knows of Starling, Perch and Roost, and what it can ask of them |
| `crates/motion`, `crates/shapes` | Springs, colours and rectangles |
| `windows/` | The Windows shell: `platform` (Windows itself), `compose` (glass and text), `shell` (views and the loop) |
| `linux/extension` | The GNOME Shell extension |
| `design/` | What both show: the wallpapers |

The Linux dock runs `crates/helper` as a program beside it; the Windows shell will use it as a library. It uses no
other crate. Details: [Linux](LINUX.md), [Windows](WINDOWS.md).

## The helper

`feed.rs` is the whole interface between the helper and a dock: `News` is what a dock shows, `Ask` is what it can ask for.

| Module | What it owns |
| --- | --- |
| `lib.rs` | `Helper`: the threads, one for each program, and doing what is asked |
| `feed.rs` | What goes in and out |
| `starling/` | `mod.rs`: the lasting connection and the answers. `pass.rs`: pairing, the key, tickets. `view.rs`: what the events add up to |
| `perch.rs`, `roost.rs` | One adapter each |
| `sight.rs`, `socket.rs` | Whether the dock can be seen; WebSockets with limits |
| `main.rs` | The same as a program: lines of JSON on standard input and output |

What holds:

- **Starling gives every device full rights.** So the dock keeps to two things by itself: looking, and answering a
  question with yes or no.
- **Starling proves itself before each connection,** with the key it showed at pairing. Another program at its address
  gets nothing.
- **The dock's key** is made on this computer and lies in `~/.local/share/sheen/starling.json`, which only its owner can
  read. Removing the dock under Devices in Starling ends it.
- **Only the dock can ask the helper.** They talk over a pipe, not the session bus, so no other program can press Allow.
- **Perch and Roost are asked only while the dock can be seen.** Starling stays connected.
- **Without encryption only on this computer.** A Starling elsewhere is reached over https.

## Decisions

| Decision | Why |
| --- | --- |
| A full fork of Smooth 0.6.0, with its history | The look, the AI parts and the layout all change, so following the original would cost more than it gives. Its authors stay named |
| GPL-3.0 for the repository | Smooth's code is under it. `motion`, `shapes` and `compose` stay under MIT or Apache-2.0 |
| Agents and limits come from Starling only | One source for all accounts. So nothing reads the files of T3 Code, Claude or Codex |
| One helper for both desktops, and it isn't part of the desktop's process | A stuck connection can't freeze the desktop, and no key is in there |
| The helper reads Starling's JSON itself, not with Starling's crates | The two are released apart. It passes over what it doesn't know, so a newer Starling still works |
| No price or token is worked out here | Starling counts them; two counts would differ |
