# Architecture

One look on two desktops. Each has a shell of its own, because GNOME and Windows let a dock in by
entirely different doors; what needs neither is shared.

| Folder | What it holds |
| --- | --- |
| `crates/core` | Settings, dates, search, sums, limits and other rules, without a desktop |
| `crates/motion`, `crates/shapes` | Springs, colours and rectangles |
| `windows/` | The Windows shell: `platform` (Windows itself), `compose` (glass and text), `shell` (views and the loop) |
| `linux/extension` | The GNOME Shell extension |
| `design/` | What both show: the wallpapers |

The Linux dock does not use the crates yet. Details: [Linux](LINUX.md), [Windows](WINDOWS.md).

## Decisions

| Decision | Why |
| --- | --- |
| A full fork of Smooth 0.6.0, with its history | The look, the AI parts and the layout all change, so following the original would cost more than it gives. Its authors stay named |
| GPL-3.0 for the repository | Smooth's code is under it. `motion`, `shapes` and `compose` stay under MIT or Apache-2.0 |
| Agents and limits come from Starling only | One source for all accounts. So nothing reads the files of T3 Code, Claude or Codex |
