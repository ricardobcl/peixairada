// The box a goal loop's round runs in (2026-12-26): macOS's own sandbox, over the claude and all it starts. The gate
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

/** Why no goal runs here, or '': a Linux has no box yet, and a round with none has only the gate that reads its words.
 *  LOOP_BOX=off is the tests', whose claude is a fake. */
export const noBox = () =>
  process.platform === 'darwin' || process.env.LOOP_BOX === 'off'
    ? ''
    : 'goals are off on Linux: there is no sandbox for their rounds yet';

/** Throws where no goal runs (noBox). */
export function needBox() {
  const why = noBox();

  if (why) throw new Error(why);
}

/** A round's command inside the box; bare only where noBox lets one run without. @returns {[string, string[]]} */
export const boxed = (bin, args) =>
  process.platform === 'darwin' ? ['/usr/bin/sandbox-exec', ['-p', boxRules(), bin, ...args]] : [bin, args];
