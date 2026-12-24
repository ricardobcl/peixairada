// What the two boxes that open anything (⌥⌘L's and a new tab's, public/js/pickers/open-box.js) ask of this Mac: the file
// a typed path names and those of the chat's repo by their name (paths.mjs), and the newest files in Downloads. Names
// alone: what is in a file is its tab's to read (files.mjs, told what was offered here), or the editor's.
import { readdir, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { gitTopOf } from './drift.mjs';
import { DOWNLOADS_DIR } from './env.mjs';
import { neverWhy, offer, realOr } from './files.mjs';
import { filesLike, pathsOf } from './paths.mjs';

const FOUND_MAX = 12;
const NEWEST_MAX = 60; // of Downloads, the ones a word is looked for in
const HALF_DOWN = /\.(?:crdownload|download|part|partial|tmp)$/i;

/**
 * The files a typed text means, best first: what it is as a path, then those of the repo with its words in theirs.
 * `line` is the one after a colon, `ref` the branch a file is on alone. None that a tab would show to nobody.
 * @returns {Promise<{ path: string, rel: string, line: number | null, exact?: boolean, folder?: boolean, ref?: string }[]>}
 */
export async function filesFor(session, text) {
  const [, typed, lineSaid] = /^(.*?)(?::(\d{1,7})(?::\d+)?)?$/s.exec(String(text || '').trim());

  if (!typed || typed.length > 1000 || /[\0\n]/.test(typed)) return [];
  const line = Number(lineSaid) || null;
  const bases = [session.cwd, session.cwd && gitTopOf(session.cwd)].filter(base => base?.startsWith('/'));
  const top = bases.at(-1);
  const found = new Map();

  const put = (path, more = {}) => {
    const real = realOr(path);

    if (found.has(path) || neverWhy(real)) return;
    const rel = top && path.startsWith(`${top}/`) ? relative(top, path) : path;

    if (rel === path) offer(session.id, [real]); // outside the repo; a link in it still leads nowhere out of it
    found.set(path, { path, rel, line, ...more });
  };

  // a word alone is a folder only where the chat stands, and leads as a file only there or by a name with its ending
  const word = !typed.includes('/') && typed !== '~';
  const here = path => bases.some(base => path === resolve(base, typed));
  const [named, folder] = (await pathsOf(session, word ? [typed, `./${typed}/`] : [typed])).answers;

  if (named?.kind === 'several') for (const file of named.files) put(file.path);
  else if (named?.kind === 'branch') put(named.path, { ref: named.ref, exact: true });
  else if (named?.kind === 'folder') put(named.path, { folder: true, exact: true });
  else if (named) put(named.path, !word || typed.includes('.') || here(named.path) ? { exact: true } : {});

  if (folder?.kind === 'folder' && here(folder.path)) put(folder.path, { folder: true, exact: true });

  if (typed.length > 1 && !/^[~/]/.test(typed)) {
    const words = typed.replace(/^\.\//, '').toLowerCase().split(/\s+/).filter(Boolean);

    for (const path of await filesLike(session, words, FOUND_MAX)) put(path);
  }

  return [...found.values()].slice(0, FOUND_MAX);
}

let reading = null; // one read of Downloads at a time: macOS may be asking you about it meanwhile

/** The newest files in Downloads, the last to land first, none half there. macOS may refuse it: `refused`, and nothing
 *  is said of it on the page. */
export function newestDownloads() {
  reading ||= (async () => {
    let names;

    try {
      names = (await readdir(DOWNLOADS_DIR, { withFileTypes: true })).filter(
        entry => entry.isFile() && !entry.name.startsWith('.') && !HALF_DOWN.test(entry.name),
      );
    } catch (error) {
      return { files: [], refused: error.code !== 'ENOENT' };
    }

    const files = await Promise.all(
      names.map(async ({ name }) => {
        const path = join(DOWNLOADS_DIR, name);

        try {
          const { birthtimeMs, mtimeMs } = await stat(path);

          return { path, name, at: Math.round(Math.max(birthtimeMs, mtimeMs)) };
        } catch {
          return null; // gone between the two reads
        }
      }),
    );

    const newest = files
      .filter(Boolean)
      .sort((left, right) => right.at - left.at)
      .slice(0, NEWEST_MAX);

    offer(
      null,
      newest.map(file => realOr(file.path)),
    );

    return { files: newest };
  })().finally(() => {
    reading = null;
  });

  return reading;
}
