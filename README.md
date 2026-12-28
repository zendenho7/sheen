# Murmur

A floating glass dock for GNOME on Ubuntu, for one who works with agents and local models. Beside
your apps it has live tiles that open into panels. The first tile controls Spotify.

> **Status:** the dock and the music tile are built, and tried in a test desktop with a stand-in
> for Spotify. Tiles for agents (Starling), local models (Perch Studios) and modes (Roost) are not
> built yet.

## Use it

It needs GNOME 50, as in Ubuntu 26.04.

```console
$ tools/switch install
$ tools/switch on        # then log out and in
$ tools/switch off       # Ubuntu's dock again, at once
```

If the desktop misbehaves, press Ctrl+Alt+F3, log in, run `tools/switch off` there, and log in again.

- **Apps:** a click opens an app or brings it forward, and minimises it when it is in front. The
  middle button, or Ctrl and a click, opens another window. A right click has the rest.
- **Music:** play and next are on the tile. A click elsewhere on it opens the panel, with the cover,
  the place in the song, shuffle, repeat and volume. Without Spotify it follows another player.
- The dock keeps its room free, so windows end above it. It hides for full screen and in the overview.

The wallpapers in `wallpapers/` are drawn for it, one for dark and one for light:

```console
$ gsettings set org.gnome.desktop.background picture-uri-dark "file://$PWD/wallpapers/plumage-dark.webp"
$ gsettings set org.gnome.desktop.background picture-uri "file://$PWD/wallpapers/plumage-light.webp"
```

[How it works](docs/ARCHITECTURE.md)
