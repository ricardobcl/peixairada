// The box a goal loop's round runs in (2026-12-26): macOS's own sandbox, over the claude and all it starts; on Linux one
// that keeps the same from it (../../linux/box.mjs). The gate
// (lib/loopgate/) reads a command's words, and a shell has more ways to name a file or an address than words can list.
// This goes by the file and the port themselves, however they are named:
//   · the board: its port, every socket in its state folder and its drawers', its key, its drawers' folder
//   · what the board does without asking: nothing in its state folder nor its setup is written, or moved aside, but the
//     folders rounds work in
// All else is as it was: the gate, and Claude Code's permissions, go on saying what a round may do. Claude Code's own
// sandbox cannot start inside this one: with it switched on in your settings a round's commands are refused.
import { realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { CLAUDE_DIR, CONFIG_FILE, PORT, SCRATCH_DIR, STATE_FILE } from '../../env.mjs';
import { KEY_FILE } from '../../key.mjs';
import { linuxBox, linuxNoBox, tryBox } from '../../linux/box.mjs';
import { TERMS_DIR } from '../../terminals/terms.mjs';
import { VSWEB_TOKEN_FILE } from '../../vsweb.mjs';
import { REVIEWS_DIR } from '../../worktrees.mjs';
import { LOOPS_DIR } from '../store.mjs';

/** A path as the sandbox knows it: its links followed, its letters as on disk, as far as it is there. */
function real(path) {
  try {
    return realpathSync.native(path);
  } catch {
    return dirname(path) === path ? path : join(real(dirname(path)), basename(path));
  }
}

const above = path => (dirname(path) === path ? [] : [dirname(path), ...above(dirname(path))]);

/** The sandbox's rules, in its own words: the last that fits a thing decides. */
export function boxRules() {
  const state = real(dirname(STATE_FILE));
  const terms = real(TERMS_DIR);
  const setup = [...new Set([CONFIG_FILE, real(CONFIG_FILE)])];
  const each = (kind, paths) => paths.map(path => `(${kind} ${JSON.stringify(path)})`).join(' ');
  const open = [LOOPS_DIR, SCRATCH_DIR, REVIEWS_DIR, CLAUDE_DIR].map(real); // the last is inside it in a test alone
  const parents = [...new Set([state, terms, ...setup].flatMap(above))];

  return [
    '(version 1)',
    '(allow default)',
    `(deny file-write* ${each('subpath', [state])} ${each('literal', setup)})`,
    `(allow file-write* ${each('subpath', open)})`,
    `(deny file-write-unlink ${each('literal', parents)})`, // moved aside, a folder is not the one named above
    `(deny file-read* file-write* ${each('subpath', [terms])} ${each('literal', [KEY_FILE, VSWEB_TOKEN_FILE].map(real))})`,
    `(deny network-outbound (remote ip "*:${PORT}") ${each('subpath', [state, terms])})`,
  ].join('\n');
}

const onMac = process.platform === 'darwin';
const bare = () => process.env.LOOP_BOX === 'off'; // the tests', whose claude is a fake

/** The board's folders, as the Linux box takes them. */
const rooms = () => {
  const state = real(dirname(STATE_FILE));
  const claude = real(CLAUDE_DIR);

  return {
    state,
    terms: real(TERMS_DIR),
    setup: [...new Set([dirname(real(CONFIG_FILE)), real(dirname(CONFIG_FILE))])],
    open: [...[LOOPS_DIR, SCRATCH_DIR, REVIEWS_DIR].map(real), ...(claude.startsWith(`${state}/`) ? [claude] : [])],
    key: KEY_FILE,
    real,
    above,
  };
};

/** Why no goal runs here, or '': a round with no box would have only the gate that reads its words. A Mac has one. */
export const noBox = () => (onMac || bare() ? '' : linuxNoBox(rooms()));

/** The box tried once as the board starts, where it is one that may not hold. */
export const lookAtBox = async () => {
  if (!onMac && !bare()) await tryBox(rooms());
};

/** Throws where no goal runs (noBox). */
export function needBox() {
  const why = noBox();

  if (why) throw new Error(why);
}

/** A round's command inside the box, in `cwd`, its stdin, stdout and stderr the `files` a Linux's opens by itself; bare only for the tests' fake. @returns {[string, string[]]} */
export function boxed(bin, args, cwd, files) {
  if (onMac) return ['/usr/bin/sandbox-exec', ['-p', boxRules(), bin, ...args]];
  return bare() ? [bin, args] : linuxBox(rooms(), cwd, bin, args, files);
}
