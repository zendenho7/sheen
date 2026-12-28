# Sheen

A floating glass desktop for Ubuntu and Windows 11, for one who works with agents and local models.

> **Status:** early. On Linux, the dock and its Spotify tile are built, and tried in a test desktop
> with a stand-in for Spotify. The Windows shell is [Smooth](https://github.com/fursonek/smooth) 0.6.0
> under a new name, without its readers for T3 Code, Claude and Codex; it still has Smooth's look and
> icon. Tiles for Starling, Perch Studios and Roost are not built yet.

## On Ubuntu

It needs GNOME 50, as in Ubuntu 26.04.

```console
$ linux/tools/switch install
$ linux/tools/switch on        # the first time, then log out and in
$ linux/tools/switch off       # Ubuntu's dock again, at once
```

After a crash of the desktop, GNOME may switch all added extensions off, and then there is no dock.
Either command brings one back.

If the desktop misbehaves, press Ctrl+Alt+F3, log in, run `linux/tools/switch off` there, and log in again.

- **Apps:** a click opens an app or brings it forward, and minimises it when it is in front. The
  middle button, or Ctrl and a click, opens another window. A right click has the rest.
- **Music:** play and next are on the tile. A click elsewhere on it opens the panel, with the cover,
  the place in the song, shuffle, repeat and volume. Without Spotify it follows another player.
- The dock keeps its room free, so windows end above it. It hides for full screen and in the overview.

The wallpapers in `design/wallpapers/` are drawn for it, one for dark and one for light:

```console
$ gsettings set org.gnome.desktop.background picture-uri-dark "file://$PWD/design/wallpapers/plumage-dark.webp"
$ gsettings set org.gnome.desktop.background picture-uri "file://$PWD/design/wallpapers/plumage-light.webp"
```

## On Windows 11

There is no download yet. [Build it](CONTRIBUTING.md#building), then start it beside your taskbar, which hides nothing and
takes no keys:

```console
> sheen.exe --try
> sheen.exe --install     # copy it to your programs
> sheen.exe --restore     # bring the Windows taskbar back
```

## More

[Docs](docs/README.md) · [Changes](CHANGELOG.md)

Sheen is free software under the [GPL 3.0](LICENSE). The Windows shell and the shared crates are the work of
[fursonek and the contributors of Smooth](https://github.com/fursonek/smooth), changed here since December 2026.
Sheen is not connected with them, GNOME or Microsoft.
