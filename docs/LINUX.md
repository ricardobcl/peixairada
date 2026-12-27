# peixAIrada on Linux

The board runs on Linux as a service of yours, in your browser: Firefox, Chrome or Chromium. The Mac app (`mac/`) has
no Linux counterpart: the page is the whole of it. Made and checked on Fedora 45 with GNOME on Wayland; what it uses is
`/proc`, systemd and the freedesktop services, so other distributions should do. Two have
been tried, by the unit tests and the real service and no desktop: Debian 13 in a container, Ubuntu 24.04 and 26.04 in
a virtual machine.

## Install

You need Node 22.16, or 24 and later, a C++ compiler, make and Python (npm compiles the terminals' module, which ships no Linux
binary), and Claude Code, signed in. From the checkout, in the shell you use every day:

```sh
scripts/doctor.sh         # what is missing, and the dnf or apt command that installs it
make install              # the packages, and the service, started at login on 127.0.0.1:7331
scripts/service.sh open   # the board in your browser, with its key
```

`scripts/service.sh` is `scripts/launchd.sh` by another name: `install`, `restart`, `status`, `logs`, `open`, `print`,
`uninstall`. The unit is `~/.config/systemd/user/peixairada.service`, and `print` shows it before anything is written.
It takes this shell's `PATH` and its `node`: install again after switching Node versions. With no systemd, `npm start`
runs the board by hand.

It starts with your desktop session where that reaches systemd's `graphical-session.target`, as GNOME's and KDE's do.
Elsewhere (Xfce, MATE, i3, plain Sway, over ssh) it starts as you log in, and takes the display from systemd's
environment once it needs one: a session that sets none there wants `systemctl --user import-environment DISPLAY
WAYLAND_DISPLAY XAUTHORITY` in its startup file.

On a machine you use over ssh alone, systemd ends the board and its drawers a few seconds after your last logout. `loginctl
enable-linger` keeps them.

`install` also puts peixAIrada among your desktop's programs. Its launcher does what `scripts/service.sh open` does, and
starts the board first if it was stopped. It wears the icon you pick in
*Settings › Appearance*.

The board's state is in `$XDG_STATE_HOME/peixairada` (`~/.local/state/peixairada`), its setup in
`~/.config/peixairada`. `scripts/service.sh uninstall` leaves both.

**What each optional program adds**

| Program | Adds |
|---|---|
| `xdg-open` | `scripts/service.sh open`, and links opened from the board: one for Slack's app goes to your browser, whose Slack page hands it on |
| `zenity` | installing a plugin: the board asks you outside the page, and without it refuses |
| `secret-tool` | a Jira token kept in your keyring |
| systemd 253 | a drawer with a memory group of its own: before it, one that runs out can take the board too |
| `systemd-inhibit` | keeping the computer awake, the lid closed too |
| `lsof` | background commands known to have ended; VS Code Web; a worktree of the board's removed once it is done |
| `bwrap` and `pasta` | loops with a goal, and Claude's Review and Fix on a PR: the sandbox their rounds run in (packages `bubblewrap` and `passt`) |
| `flock` | a second server kept off the first one's state (`util-linux`: every distribution has it) |

## Notifications

Your desktop shows an alert once, by one of two:

- **A tab allowed to**: turn *Settings › General › Notifications* off and on again, and the browser asks. A press on one
  brings that tab to the front, at the chat.
- **The board itself**, while no such tab is open. A press opens the chat in a new tab.

GNOME lists the second under peixAIrada in *Settings › Notifications*, and the first under your browser. Do Not Disturb
holds both. Restarting the board takes its own away.

## Keys

Super is the desktop's, so the board's keys go by Ctrl, Alt and Shift. The page, its tips and its *Keyboard shortcuts*
already say them this way; [the guide](GUIDE.md#keys) lists the Mac's, which read here as:

| On a Mac | On Linux |
|---|---|
| ⌥⌘ and a key | Ctrl+Alt and it |
| ⌥⌘⇧ and a key | Ctrl+Alt+Shift and it |
| ⌘ and a key | Ctrl+Shift and it |
| ⇧⌘ and a key | Alt+Shift and it |
| ⌥⌘ and an arrow | Alt+Shift and it |
| ⌥⌘⇧ and an arrow | Ctrl+Shift and it (outside a text box) |
| ⌘T · ⌘W | Ctrl+Alt+Shift+T · Ctrl+Alt+W: the plain ones are the browser's. ⌥⌘⇧T is Ctrl+Alt+Shift+H, and ⌥⌘W has no key |
| ⌃⌘← ⌃⌘→ · ⌃⌥⌘T | Ctrl+Alt+[ and ] · Ctrl+Alt+Shift+O |
| ⌘⏎ · ⌘-click · ⌃⌘F | Ctrl+⏎ · Ctrl-click · F11 |

But for F11, the browser's own full screen, none of these is a key Firefox or Chrome keeps for itself, nor one of GNOME's
defaults. A key your desktop has taken never reaches the page. Ctrl+Alt+T is a terminal on Ubuntu, for one: free it in
the desktop's keyboard settings, or use the board's own buttons.

## The sandbox a goal's round runs in

A loop with a goal, Claude's Review and Fix on a PR, a loop read from a sentence, and what the board asks of Slack each
start a claude that nobody watches, on words others wrote. On a Mac it runs in macOS's sandbox; here in one made of
`bubblewrap` and `pasta`, neither of which needs root. A round in it

- sees none of the board's state (its key, tokens, drawers) but the folders rounds work in, and can only read the setup;
- has the internet, and nothing on this computer or by its name: not the board's port, nor a database or a server you run
  here. A test in a round that needs one fails;
- has a `/run` and a `/tmp` of its own, so no session bus, `systemd --user`, podman, docker or display: each would start
  a program outside. Your ssh and gpg agents are let in, to sign and to fetch, and `~/.gnupg` is read there, not
  written: its settings name programs the agent starts. A socket elsewhere is covered if something
  listens on it as the round starts, and not one made later;
- sees none of your other programs, nor Claude Code's list of them.

The rest of your files are open to it, as they are on a Mac, and a computer on your own network is in its reach.

The board tries the sandbox as it starts. Where it does not start, or does not hold, all of the above is refused with the
reason, never run without it. It is tried again once a minute when asked for. Usual reasons:

- **A program is missing**: `scripts/doctor.sh` says which package.
- **AppArmor, on Ubuntu 24.04**, keeps user namespaces from a program with no profile that allows them: the reason
  names it. The two commands below, from the board's folder, let `bwrap` and `pasta` have them. That goes for every
  program that starts these two, so it gives up a part of what Ubuntu holds back. Ubuntu 26.04 lets
  them by itself.

  ```sh
  sudo install -m 644 linux/apparmor/peixairada-box /etc/apparmor.d/
  sudo apparmor_parser -r /etc/apparmor.d/peixairada-box
  ```

- **The board runs in a container**, or with `NoNewPrivileges` in its unit: there it cannot start.
- **`HOST` is not this computer's own address**: a board on your network would be in a round's reach.

## What is not there

- The app and what only it does: the Dock badge, the notch, web pages in the pane, answering from a notification.
- Installing Zed from the board. One already installed is found.
- KDE's `kdialog` for the question before a plugin: `zenity` asks it there too. In `kdialog`'s questions Enter presses
  the yes, and with the buttons changed round a yes would be exit code 1, which a program that failed can give as well.

## When something is off

- **The page asks for the key and the button does nothing**: a browser from Snap or Flatpak may not read hidden
  folders, where the page that carries the key is written. Use one from your distribution's packages for the board.
- **The server ends as it draws a chat's icon**: Node without its language data. On Fedora it is a package of its own,
  `nodejs26-full-i18n`; `scripts/doctor.sh` looks for it.
- **`npm ci` fails to compile**: a compiler under another name is given as `CXX=g++-16 CC=gcc-16 make install`.
- **Anything else**: `scripts/service.sh logs`.

## Hacking

`scripts/linux.sh` runs the checks in a Fedora container (podman or docker), as CI does. It copies the working tree in,
mounts nothing, and gives the container no way out to the internet:

```sh
scripts/linux.sh check
scripts/linux.sh test [test/<file>...]       # SHARD=1/2 for a part
scripts/linux.sh scenarios [<name>...]       # OUT=<folder> for the pictures; BROWSER=firefox for Firefox
scripts/linux.sh box                         # a goal's round in its sandbox, for real
scripts/linux.sh service                     # the unit, for real, in a booted Fedora (podman alone)
```

A Linux's code is in files of its own (`lib/platform.mjs`, `server/linux/`, `lib/page-linux.mjs`,
`public/js/linux-keys.js`, `scripts/systemd.sh`). A test of what only one system has says so with `ON_MAC` or
`ON_LINUX` (`lib/testserver.mjs`), a scenario with `meta.mac`. The page's source stays a Mac's, and is put in Linux's
words as it is served.

## Open

- A window of its own, with a tray and keys that work anywhere, is not here yet.
