---
name: release
description: Cut a release of peixAIrada — draft its notes from the commits and docs/DECISIONS.md since the last release, have Ricardo edit them, then commit, tag, push and publish it on GitHub. Use when asked to release, cut or ship a release, or to write release notes for the board.
---

# Cutting a release

A release (decided 2026-11-27, docs/DECISIONS.md) is the signed commit that sets `package.json`'s version to the next
minor (0.2, 0.3…), or to the next major (1.0) when he asks for one, and puts its notes at the top of `CHANGELOG.md`,
tagged `v0.N.0` and published on GitHub from the same notes. Every board on *Releases* (Settings › Updates & access › Follow, the default) takes the newest release and shows its notes:
in Settings before it updates, in What's new after. The notes are for the people who use the board, not for the code.

## 1. Gather

In the main checkout, on `main`, with nothing staged:

```sh
node scripts/release.mjs                 # since the last release
node scripts/release.mjs --since <date>  # a narrower start, e.g. the first release
node scripts/release.mjs --major         # for a major: the next one is 1.0, not 0.N
```

It prints the last release and the next version, the `DECISIONS.md` entries since, and every commit since with the part
it touches (`page`, `server`, `app`, `deps`, or `notes` for docs, tests and the harness). Read the decision entries that
matter: they say what each feature is and how it ended up. Use the commit list to catch what has no entry.

## 2. Draft

Write the notes as markdown in the scratchpad, sections in this order, only those with something in them:

```markdown
### New

- **Space** (⌥⌘X) shows every chat as a node with its agents around it. …

### Changed

### Security

### Fixed
```

- **One line per feature**, however many commits built it. Bold its name the first time. A feature reworked several
  times in the range is described as it stands at the end, never as a history.
- **Each bullet on one line of the file**, however long: a board on an older release draws every line's end as a break.
  12 000 characters in all at most, which `cut` holds.
- **What a person can now do, and where**: the key, the Settings pane, the menu. Plain sentences, present tense.
- **Leave out the work behind the board**: refactors, the harness, lint and format, tests, docs, notes. Leave out file,
  function and route names, commit hashes, and the board's internal words for things (`prefs.*`, lanes' code names).
- **Fixes people would notice** by name; the rest as "and about N smaller fixes".
- **Security**: say what was fixed in a word and whether the user has to do anything. Never how it could be exploited.
- **No names of people, the org or its repos** (CLAUDE.md's rule): "a colleague", `acme` stand-ins. No thanks.
- **A setting that changes what people see by default** goes first under Changed, saying how to get the old way back.

## 3. Edit with Ricardo

Show him the whole draft in the chat and ask for changes. Apply them and show it again. **Do not cut until he says it
is good**: pushing a release is what every other board will take.

## 4. Look at what CI cannot

On the commit to be released, the screen awake, one after the other. What fails is fixed before the cut, or said to
Ricardo with what it means for a user; none is passed over in silence.

```sh
gh run list --branch main --limit 6       # ci green on that very commit, which `cut` asks for, and the last night's `real`
npm run shell                             # the app's window, every check: 0 passed, 3 could not look
npm run perf -- --runs 3                  # what the board costs in WebKit, against its ceilings
npm run scenarios -- -real --no-skip      # on the newest Claude Code: run `claude update` before
node scripts/shapes.mjs                   # the kinds of line Claude Code writes that nobody has looked at
```

- **A new kind of line**: look at what the board does with it, then `--keep`; a change to `scripts/shapes.json` lands first.
- **The version of Claude Code it was looked at on** goes in the notes, as their last line.
- **What the board runs on**: `npm outdated`, and for `ws`, `node-pty`, `@xterm/headless`, its two addons, `dompurify` and
  `marked` the release notes since the version pinned. A security fix is taken before the cut; the rest can wait.
- **An install from nothing** is the night's `real`: when `mac/`, the Makefile, `scripts/launchd.sh` or a dependency changed since
  the last release, its `app` job is green on them. No Mac but Ricardo's own is waited for.

## 5. Cut and publish

```sh
node scripts/release.mjs cut <notes.md>   # CHANGELOG.md, package.json and the lock's version; one signed commit
                                          # "Release 0.N"; a signed tag v0.N.0. A major takes --major here too
node scripts/release.mjs publish          # pushes main and the tag to origin, then gh release create from the notes
```

`cut` refuses a staged change or a change to the three files it writes; the release commit holds the release alone.
Both refuse code without a green `ci` run (`cut` asks for HEAD's, `publish` for that of the commit under the release's): push
first, leave main alone and wait for the run, since a push cancels the one before it. `--without-ci`, on each, goes on
with none: only when Ricardo says so.
`publish` refuses a release commit no key in `.github/allowed_signers` signed (no board would take it), and pushes
`main` as it is: every commit on it until the release goes out with it. Say what was published and link the GitHub
release (`gh release view v0.N.0 --web` opens it; its URL is in `gh release view v0.N.0 --json url`).
