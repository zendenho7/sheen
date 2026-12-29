# Sheen

A floating glass desktop for Ubuntu and Windows 11, for one who works with agents and local models.

> **Status:** early. Ubuntu and Windows have the same dock and the same island. The Windows shell is made from
> [Smooth](https://github.com/fursonek/smooth) 0.6.0. GitHub runs every change on a Windows desktop,
> but nobody has worked with it on Windows for a day yet.

## On Ubuntu

It needs GNOME 50, as in Ubuntu 26.04, and [Rust](https://rustup.rs) to build its helper.

```console
$ linux/tools/switch update    # the first time: gets it, builds it, and makes the command `sheen`
$ sheen on                     # then log out and in, once
```

From then on:

```console
$ sheen update                 # the newest version, on your screen at once, without logging out
$ sheen off                    # Ubuntu's own dock and bar again, at once
$ sheen run cargo build        # any long command, followed on the island
```

The island also tells when there is a newer version, with a button to get it. If a new version does not start, the one before
stays. After a crash of the desktop, GNOME may switch all added extensions off; `sheen on` brings Sheen back.

If the desktop misbehaves, press Ctrl+Alt+F3, log in, run `sheen off` there, and log in again.

- **Apps:** a click opens an app or brings it forward, and minimises it when it is in front. The
  middle button, or Ctrl and a click, opens another window. A right click has the rest.
- **Music:** play and next are on the tile. A click elsewhere on it opens the panel, with the cover,
  the place in the song, shuffle, repeat and volume. Without Spotify it follows another player.
- **Agents:** who needs you, who works and who is done, from [Starling](docs/ARCHITECTURE.md#the-helper). Allow or deny
  what an agent asks right there, pick one of its answers, or write back in your own words. A click on an agent opens
  it in Starling. A question that is too long to read here is answered there.
- **Limits:** what is left of the account that runs out first. The panel has all accounts, and the tokens,
  requests and worth of what went through Starling's proxy today.
- **Local model:** how fast it writes and how full the graphics card is, from Perch Studios. Start or stop it there.
- **Moods:** Roost's modes, each with a wallpaper, a theme and an accent, and the windows you keep for it. Super, Alt and a number
  switches. Your windows are moved or minimised, never closed, and your own wallpaper comes back with Everyday. After you log in,
  *Bring back* opens the windows of the last session. A right click on the tile shows how busy and hot the computer is.
- **Sound:** scroll on an app to make only that one louder or softer.
- A tile is there only while its program is. With many apps open, the tiles fold to their pictures.
- **Showing it:** push the pointer against the bottom of any screen, and the dock slides in over your
  windows. It leaves a moment after the pointer does, and takes no room, so windows use the full
  height. It stays away on a screen that a program fills, in the overview, and while you drag something.
- **The island** floats at the top in place of GNOME's bar and tells one thing at a time: what just happened, then what
  waits for you, then what goes on, and else the time. Press it and it grows, with buttons: allow or deny an agent, play or
  skip, add five minutes to the timer, turn the microphone off. A login code in a message is one press away from the
  clipboard. At rest it leads to the search, the calendar, the quick settings and the timer, a dial that you turn.
- **Search** with Super and Space: apps, files, settings, sums like `12*8`, and `timer 10`.
- **What you copied** with Super and V: texts, links, colours, pictures and files. Enter pastes one where you were typing.
  It is forgotten when you log out, and passwords from a password manager are left out.
- **Meetings** show from five minutes before they begin, with a button to join, for the calendars in GNOME's Online Accounts.
- **Long commands:** put `sheen run` before one. The island shows how long it takes, how much is left once it has seen the
  command before, and whether it worked.
- **The shelf** keeps files at hand. Drag a file against the top of the screen and drop it there, and drag it out again
  anywhere. New screenshots and finished downloads are on it already.
- **Downloads** fill the bubble beside the island, from your browser and from Perch Studios.
- **Headphones** show when they connect, with their battery, and when it is low.
- **Over a window** the island is a thin line that lets every press through. Push the pointer against the top to see it
  whole, together with GNOME's bar and what other programs keep there.
- A screen with another one right below it has no dock, because the pointer passes through there.

**Pairing with Starling:** press the agents tile, then *Pair with Starling*. For a Starling on another computer, run
`starlingd pair` there and paste its https link. The dock is then listed under Devices in Starling, where you can
remove it.

The wallpapers in `design/wallpapers/` are drawn for it, one for dark and one for light:

```console
$ gsettings set org.gnome.desktop.background picture-uri-dark "file://$PWD/design/wallpapers/plumage-dark.webp"
$ gsettings set org.gnome.desktop.background picture-uri "file://$PWD/design/wallpapers/plumage-light.webp"
```

## On Windows 11

It is one file, [`sheen.exe`](https://github.com/zendenho7/sheen/releases/latest). Open it, and it asks: **Install** puts it into your own programs, without an administrator,
and starts it with Windows. **Only try it** leaves it beside your taskbar and changes nothing. Later versions come with a
button in the island. To remove it, use *Installed apps* in Windows.

The file is not signed, so Windows may say that it protected your PC. *More info*, then *Run anyway*, opens it; a computer
managed by a company may not allow that.

To try a build that is not released yet, `tools/share-windows` on the Ubuntu computer builds it and offers it to your other
computers over Tailscale.

- **The dock** comes when the pointer touches the bottom edge and leaves after it. **The island** is at the top. Over a window
  it is a thin line that lets every click through; push the pointer against the top to get it back.
- Smooth's bar with the pill in the middle is still there: switch off *Island at the top* under Settings → Island.
- If something goes wrong, `sheen.exe --restore` brings the Windows taskbar back.

## More

[Docs](docs/README.md) · [Changes](CHANGELOG.md)

Sheen is free software under the [GPL 3.0](LICENSE). The Windows shell and the shared crates are the work of
[fursonek and the contributors of Smooth](https://github.com/fursonek/smooth), changed here since December 2026.
The lens of the glass on Windows is from [Lumbak](https://github.com/Joansitoh/lumbak); see [THIRD-PARTY.md](THIRD-PARTY.md).
Sheen is not connected with them, GNOME or Microsoft.
