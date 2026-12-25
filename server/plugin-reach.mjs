// Which plugins of a repo a move of its clone leaves as they are (2026-12-21): one update of thirteen plugins ended all
// their processes, a tunnel in use among them, for a change to one. A plugin runs on when nothing changed in its folder,
// nor in any folder it reaches by a `../` in its files, nor in those these reach. Told from the text, so on the side of
// a start: a `..` that names no folder (`'..'`, joined to what follows), one that leads to a file at the top, a path
// put together as it runs, a folder's own parent asked for (`dirname(ctx.dir)`) — each reaches everything.
import { posix } from 'node:path';
import { git } from './plugin-git.mjs';

const ALL = '*';
const PARENT = 'dirname\\([^)]*(dirname|[dD]ir)'; // the parent of a folder, not of this file
const WORD = '[^[:space:]\'"`(),;]*';

/** The folder at the top that `file` is in, ALL for a file at the top itself. */
const topOf = (file, top) => {
  const [first, ...rest] = file.slice(top.length).split('/');

  return rest.length ? first : ALL;
};

/** Where a word with a `..` in it leads from `file`: a folder at the top, ALL, or null for nowhere in the repo, and for
 *  a word that is no path. */
export function leadsTo(file, word, top = '') {
  if (new RegExp(PARENT).test(word)) return ALL;
  const parts = word.split('/');

  if (!parts.includes('..')) return null;
  if (/[$*{\\]/.test(word) || ['..', ''].includes(parts.at(-1))) return ALL;
  const target = posix.normalize(posix.join(posix.dirname(file), word));

  if (target.startsWith('../')) return null; // out of the clone: no move of it changes that
  return target.startsWith(top) ? topOf(target, top) : ALL;
}

/** The names of `plugins` ({name, folder}) that a change to the files `changed` does not reach, by the words with a `..`
 *  found in the repo, `refs` ({file, word}). Pure. */
export function runOn(plugins, changed, refs, top = '') {
  if (changed.includes(`${top}package.json`)) return []; // how every .js under it is read
  const moved = new Set(changed.map(file => topOf(file, top)));
  const reach = new Map();

  for (const { file, word } of refs) {
    const from = topOf(file, top);
    const to = leadsTo(file, word, top);

    if (to) reach.set(from, (reach.get(from) || new Set()).add(to));
  }

  return plugins
    .filter(({ folder }) => {
      const seen = new Set([topOf(folder, top)]);

      for (const one of seen) for (const next of reach.get(one) || []) seen.add(next); // a Set walks what is added to it
      return !seen.has(ALL) && ![...seen].some(one => moved.has(one));
    })
    .map(plugin => plugin.name);
}

/** The words with a `..`, and the parents asked for, in a commit's files under `top`. */
async function wordsAt(clone, sha, top) {
  // the marks a person's own git settings add (grep.lineNumber, grep.column, color.grep) read as another word
  const found = await git(
    [
      'grep',
      '--no-line-number',
      '--no-column',
      '--no-color',
      '-IozE',
      '-e',
      `${WORD}\\.\\.${WORD}`,
      '-e',
      PARENT,
      sha,
      '--',
      top || '.',
      ':(exclude)*.md',
    ],
    { cwd: clone },
  ).catch(error => {
    if (error.code === 1) return ''; // nothing matched
    throw error;
  });

  return found
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const [file, word] = line.split('\0');

      return { file: file.slice(sha.length + 1), word };
    });
}

/** The plugins that run on over a move of the clone from one commit to another, `was` and `will` those of each. */
export async function runOnOver(clone, { to, was, will, files, top }) {
  const same = will.filter(plugin => was.some(other => other.name === plugin.name && other.folder === plugin.folder));

  return same.length ? runOn(same, files, await wordsAt(clone, to, top), top) : [];
}
