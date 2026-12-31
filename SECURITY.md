# Security

The board reads your chats, types into terminals and, at your press, writes to GitHub as you. A hole in it matters.

## Reporting a hole

Tell it privately: this repository's **Security** tab › **Report a vulnerability**. Only its maintainer reads that. If
the button is not there, open an issue saying only that you have found a hole and want a private way to send it. Issues
are public: leave out what it is.

Say which version it is (Settings › About › Copy details), what somebody could do with it, and how you saw it. One
person looks after the board, so an answer can take some days.

**The newest release gets the fix**, as a release of its own. Older ones do not.

## What counts

- Reading a chat, typing into a terminal or changing a setting **without the board's key**: from a web page, another
  account, a container, or anything else that reaches the port.
- The key getting out: into a page, a log, a command line, a plugin's page.
- Words in a chat, a file, a pull request, a ticket or a Slack message that the board runs, or draws as a page of its own.
- An update or a plugin taken without the signature or the yes it needs.
- Something in the table below getting past what holds it.

Known, and not a hole: a program already running as you can read the key, as it can your other files. A plugin you
installed runs as you. A server you moved off `127.0.0.1` sends its key over your network unencrypted. What a browser
tab can meet while the board is down is in [the guide](docs/GUIDE.md#install-in-full).

## What runs without you

What Claude reads, a pull request or a file, can hold words meant to steer it. So a limit here is a refusal by the
board, by Claude Code or by macOS, not a line in a prompt; where there is none, the table says so.

| | At first | What holds it | What does not |
|---|---|---|---|
| **A chat that keeps going** | where you asked for it | a hook the board starts its Claude with refuses a merge, and what you have not let it post or approve | a script that does it inside is not seen; a Claude started elsewhere is only told |
| **A chat that looks again** | off | the board types your own words into it; Claude Code's permissions are the chat's | nothing more than in any chat |
| **A reply cut off goes on** | on | the board types *continue*, after a sleep or a lost connection alone | the same |
| **A standing yes** (*Always*) | none | only the kind of thing and the place you gave it for, after a wait in the outbox; never a merge or a Slack message | what was written is Claude's: read it while it waits |
| **Claude on a pull request**: reads, reviews, fixes | at your press; before you open one, off | macOS's sandbox keeps the board, its key, its drawers and your setup out of its reach; its `gh` only reads, its `git` cannot push | the rest of your files are there to read |
| **A loop by the clock** | off | its Claude has the tools you gave it, asks nothing and is refused the rest, with `git push`, `gh` and the web always | a script you let it run is not read; a loop that is a command of yours runs as you |
| **A goal's parts** (on trial) | off | each is a chat like yours, with Claude Code's permissions, and starts after your *Start* | nothing more than in any chat |
| **A plugin** | none | your yes in the Mac's own dialog, and the keys its repo names, for its updates | once in, it has your files and your logins |
| **The board's update** | off by itself | only a commit signed by a key in `.github/allowed_signers` | |

Settings › Loops › *Pause every loop* keeps the board from beginning any of these but the last two; a run already going
finishes.
