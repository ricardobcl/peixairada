// What differs between a Mac and Linux, for the server, the holder and the harness alike: where the state lives, when a
// process started, which shell stands in. One place, so a check of `process.platform` elsewhere is only for a feature one
// of them has and the other has not. Linux's desktop (its notifications, dialogs, inhibitors) is server/linux/.
// It imports nothing of the board's: lib/ and server/env.mjs both read it.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const IS_MAC = process.platform === 'darwin';
export const IS_LINUX = process.platform === 'linux';

/** What the server's own words call the machine it runs on; the page's are put right as it is served (page-linux.mjs). */
export const COMPUTER = IS_MAC ? 'Mac' : 'computer';

/** The first of these files there is, else the last: a spawn of it then says what is missing. */
export const firstThere = files => files.find(file => existsSync(file)) || files.at(-1);

/** The folder the board keeps its state in: Application Support on a Mac, the XDG state folder elsewhere. XDG says a
 *  relative one is to be ignored. */
export function stateDir(env = process.env, platform = process.platform) {
  if (platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'peixAIrada');
  const xdg = env.XDG_STATE_HOME;

  return join(xdg?.startsWith('/') ? xdg : join(homedir(), '.local', 'state'), 'peixairada');
}

/** The shell for a login shell that is neither zsh nor bash, or is gone: every Mac has /bin/zsh, a Linux often bash alone. */
export const FALLBACK_SHELL = IS_MAC
  ? '/bin/zsh'
  : firstThere(['/bin/zsh', '/usr/bin/zsh', '/bin/bash', '/usr/bin/bash', '/bin/sh']);

/** The longest path a Unix socket is listened on at: sun_path less its NUL. */
export const SOCK_PATH_MAX = IS_MAC ? 103 : 107;

/** Where the server's log is read, in words for a person. */
export const SERVER_LOG = IS_LINUX ? 'journalctl --user -u peixairada' : '~/Library/Logs/peixairada.log';

export const squash = text =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim();

/** A process's start in clock ticks since boot, from the text of /proc/<pid>/stat: its field 22. Counted from the last
 *  `)`, since the second field is the program's name as it is, spaces and brackets of its own too. */
export function statStart(stat) {
  const fields = stat
    .slice(stat.lastIndexOf(')') + 1)
    .trim()
    .split(/\s+/);

  return /^\d+$/.test(fields[19] || '') ? fields[19] : null; // the first of them is field 3
}

function startsFromProc(pids) {
  const out = new Map();

  for (const pid of pids) {
    try {
      const start = statStart(readFileSync(`/proc/${Number(pid)}/stat`, 'utf8'));

      if (start) out.set(Number(pid), start);
    } catch {
      // no such process: not in the map
    }
  }

  return out;
}

const PS_BIN = process.env.PS_BIN || '/bin/ps';
const PS_ENV = { ...process.env, LC_ALL: 'C', TZ: 'UTC' };

function startsFromPs(pids) {
  let out;

  try {
    out = execFileSync(PS_BIN, ['-o', 'pid=', '-o', 'lstart=', '-p', pids.join(',')], {
      encoding: 'utf8',
      env: PS_ENV,
      timeout: 5000,
    });
  } catch (error) {
    if (error.status !== 1) {
      console.error(`[peixairada] ps did not answer (${error.code || error.signal || `exit ${error.status}`})`);
      return null;
    }

    out = String(error.stdout || ''); // a pid not there, the rest still printed
  }

  return new Map(
    out
      .split('\n')
      .map(line => /^\s*(\d+)\s+(\S.*)$/.exec(line))
      .filter(Boolean)
      .map(match => [Number(match[1]), squash(match[2])]),
  );
}

/** When each of `pids` started, as Claude Code writes an entry's procStart on this system: on Linux the ticks of
 *  /proc/<pid>/stat, elsewhere `ps -o lstart=` with LC_ALL=C and TZ=UTC (2026-10-14 — in the server's own locale an en_GB
 *  Mac read "Wed 14 Oct" against "Wed Oct 14": Take over answered 409 and Done left the claude running). One ps for all
 *  of them; a pid gone is not in the map. Null when ps gave no answer: too slow, killed, not started — its exit 1 is
 *  one, a pid not there. */
export const askStarts = pids => (IS_LINUX ? startsFromProc(pids) : startsFromPs(pids));

/** The same, none known when ps gave no answer. */
export const procStarts = pids => askStarts(pids) || new Map();

/** One process's, or undefined: what a fixture or a fake writes for itself. */
export const procStartOf = pid => procStarts([pid]).get(Number(pid));
