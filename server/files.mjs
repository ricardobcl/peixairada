// A file beside the chat: what its tab shows (public/js/file/), read here and never written. **Which files:** those under
// the chat's folder, its repo, the repo's worktrees, what the chat's own tools were given, and what a path in its words
// is (named), and what a box offered you (`offer`: open-box.mjs's answers, and the rows of a folder of those once its
// list is open), which this server remembers and no page can claim. The path is followed to where it really is first, and
// that is what is judged, so a link in a repo opens nothing outside it. **Never** Claude Code's key files, its shell
// snapshots and history, nor the board's own state folder. **A file that holds secrets by its name or its text** — an
// .env, a private key — is said to be one and sent only once asked for with `show`. A page asks again with the tag it
// has, and hears `same` until the file changed.
import { constants, createReadStream, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { agentsDir } from './agents/subagents.mjs';
import { beforeWord } from './before.mjs';
import { findBin } from './bins.mjs';
import { gitTopOf } from './drift.mjs';
import { CLAUDE_DIR, SCRATCH_DIR, STATE_FILE } from './env.mjs';
import { mainOf, pathsOf } from './paths.mjs';
import { REVIEWS_DIR } from './worktrees.mjs';

const TEXT_MAX = 2e6; // past it a file says its size, and its end is what is offered
const END_MAX = 1e6; // the end of a log, or of a file that large
const MARK = 4096; // the bytes before a place in a log it is known again by
const RAW_MAX = 64e6;
const LIST_MAX = 3000; // the names of a folder

/** A branch, as git allows one, that is no option of git's and no range. */
export const REF_NAME = /^(?!-)(?!.*\.\.)[^\s~^:?*[\\\p{Cc}]{1,200}$/u;

export const inside = (path, dir) => path === dir || path.startsWith(dir === '/' ? dir : `${dir}/`);

/** Where a path really is, in the disk's own letters: it finds a name in another case, or an accent in its other form, and
 *  `reach` judges by the disk's too. */
export const realOr = path => {
  try {
    return realpathSync.native(path);
  } catch {
    return path; // not there, so nothing is in it
  }
};

/** A refusal, with the status it goes out as. */
export const no = (status, why) => Object.assign(new Error(why), { status });

// ---- which files -----------------------------------------------------------------------------------------------------
const CLAUDES_OWN =
  /^(?:sessions\/.*\.key|shell-snapshots(?:\/.*)?|history\.jsonl|\.credentials\.json|teams\/[^/]+\/inboxes(?:\/.*)?)$/i;

/** Why a file is shown to nobody, or null. */
export function neverWhy(real) {
  const claude = realOr(CLAUDE_DIR);
  const state = realOr(dirname(STATE_FILE));

  if (inside(real, claude) && CLAUDES_OWN.test(relative(claude, real))) {
    return 'This file is Claude Code’s own, not shown here';
  }

  if (inside(real, state) && ![SCRATCH_DIR, REVIEWS_DIR].some(dir => inside(real, realOr(dir)))) {
    return 'This is the board’s own folder, not shown here';
  }

  return null;
}

/** The folders a chat's files are in: its own, its repo's, and each worktree of it. */
export function rootsOf(session) {
  const folders = [session.cwd, session.startedIn].filter(folder => folder?.startsWith('/'));
  const roots = new Set(folders);

  for (const folder of folders) {
    const top = gitTopOf(folder);

    if (!top) continue;
    const main = mainOf(top);
    const trees = join(main, '.git', 'worktrees');

    roots.add(top).add(main);

    try {
      for (const name of readdirSync(trees)) {
        roots.add(dirname(readFileSync(join(trees, name, 'gitdir'), 'utf8').trim()));
      }
    } catch {
      // no worktree of it, or one half made
    }
  }

  return [...roots].map(realOr);
}

const named = new Map(); // chat → the real paths its words name, found once

/** Whether a word stands in a chat's transcript, or in one of its agents'. */
async function saidIn(session, word) {
  const want = JSON.stringify(word).slice(1, -1);
  let agents = [];

  try {
    agents = (await readdir(agentsDir(session)))
      .filter(name => name.endsWith('.jsonl'))
      .map(name => join(agentsDir(session), name));
  } catch {
    // it has none
  }

  for (const file of [session.file, ...agents].filter(Boolean)) {
    let tail = '';

    try {
      for await (const chunk of createReadStream(file, { encoding: 'utf8', highWaterMark: 1 << 20 })) {
        const text = tail + chunk;

        if (text.includes(want)) return true;
        tail = text.slice(-want.length);
      }
    } catch {
      // gone since: it is in none of the others either, or it is
    }
  }

  return false;
}

/** The real paths a word of the chat's is, taken from now on; none when the chat never said it. */
async function nameIt(session, word, roots) {
  const had = named.get(session.id) || new Set();

  named.set(session.id, had);
  if (!(await saidIn(session, word))) return had;
  const [said] = (await pathsOf(session, [word])).answers;
  const plain = text => text.normalize('NFC').toLowerCase(); // as the disk compares names
  const end = plain(word.replace(/^file:\/\//, '').replace(/^~?(?:\.{0,2}\/)*/, '')).replace(/\/+$/, '');

  for (const path of said?.files?.map(file => file.path) || (said?.path ? [said.path] : [])) {
    const real = realOr(path);

    if (real === '/' || inside(homedir(), real)) continue; // a folder all of yours is in names nothing
    if (roots.some(root => inside(real, root)) || plain(real).endsWith(`/${end}`)) had.add(real);
  }

  return had;
}

const OFFERED_MAX = 400; // of a chat, and of Downloads: past them the first offered is forgotten
/** @type {Map<string | null, Set<string>>} */
const offered = new Map(); // chat, null for Downloads → real paths; one ending in a slash is a folder whose list was opened

/** The real paths a box answered a chat with, or Downloads' (null): opened wherever they are, until this server ends. */
export function offer(who, paths) {
  const had = offered.get(who) || new Set();

  for (const path of paths) {
    had.delete(path); // the last again
    had.add(path);
  }

  for (const path of [...had].slice(0, -OFFERED_MAX)) had.delete(path);
  offered.set(who, had);
}

/** A chat's own go with it to the one its process moved to (/clear), as its tabs do. */
export function carryOffered(from, to) {
  if (offered.has(from)) offer(to, offered.get(from));
}

const isOffered = (session, real) =>
  [session.id, null].some(who => offered.get(who)?.has(real) || offered.get(who)?.has(`${dirname(real)}/`));

/** Where a path really is, once the chat may see it. */
export async function reach(session, path, said) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.includes('\0')) throw no(400, 'Which file?');
  let real;

  try {
    real = await realpath(resolve(path));
  } catch {
    throw no(404, 'It is not there any more');
  }

  const never = neverWhy(real);

  if (never) throw no(403, never);
  const roots = rootsOf(session);
  const within = dirs => [...dirs].some(dir => inside(real, dir));

  if (within(roots) || session.touched.has(path) || session.touched.has(real) || within(named.get(session.id) || [])) {
    return real;
  }

  if (isOffered(session, real)) return real;

  if (typeof said === 'string' && said && within(await nameIt(session, said, roots))) return real;
  const link = roots.some(root => inside(realOr(dirname(resolve(path))), root)); // in the folder, and out of it: no box opens that

  throw Object.assign(no(403, 'It is outside the chat’s folder, and neither of you has named it'), { unnamed: !link });
}

// ---- what is covered -------------------------------------------------------------------------------------------------
/** @type {[RegExp, string][]} */
const SECRET_NAMES = [
  [
    /^\.(?:env|dev\.vars)(?!.*\.(?:example|sample|template|dist|defaults?)$)(?:\..+)?$|^\.envrc$|\.env$/i,
    'An environment file',
  ],
  [/^id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?$|\.(?:pem|key|p12|pfx|jks|keystore|ppk|kdbx|p8)$/i, 'A key'],
  [
    /^\.(?:netrc|npmrc|yarnrc\.yml|pypirc|pgpass|git-credentials|htpasswd|my\.cnf|vault-token|claude\.json)$|^(?:credentials|secrets?)(?:\.\w+)?$|^kubeconfig(?:(?:\..+)?\.(?:ya?ml|json))?$|\.tf(?:vars|state(?:\.backup)?)$|^service-account.*\.json$/i,
    'A file of credentials',
  ],
  // …or by a word of its name
  [
    /^(?!.*\b(?:example|sample|template)\b)(?:.*[^a-z])?(?:credentials?|secrets?)(?:[^a-z].*)?\.(?:json|ya?ml|toml)$/i,
    'A file of credentials',
  ],
];

const SECRET_PATHS = /\/(?:\.kube\/config|\.docker\/config\.json|\.aws\/credentials|gh\/hosts\.yml)$/i;

/** @type {[RegExp, string][]} */
const SECRET_TEXTS = [
  [/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/, 'It has a private key in it'],
  // GitHub's, AWS's and Slack's, by how each begins, and a login's that gives new ones
  [
    /\b(?:gh[oprsu]_[A-Za-z0-9]{36}|github_pat_\w{36}|AKIA[0-9A-Z]{16}\b|xox[a-z]-[\w-]{20})|"refresh_token"\s*:\s*"[^"\s]{20}/,
    'It has a token in it',
  ],
];

/** What a file is that is shown only when asked for, or null. */
export function coveredWhy(path, text = '') {
  const name = basename(path);

  return (
    SECRET_NAMES.find(([like]) => like.test(name))?.[1] ||
    (SECRET_PATHS.test(path) ? 'A file of credentials' : null) ||
    SECRET_TEXTS.find(([like]) => like.test(text))?.[1] ||
    null
  );
}

// ---- reading it ------------------------------------------------------------------------------------------------------
/** Bytes as text, null for what is no text. */
export function textIn(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes.subarray(0, 8000).includes(0)) return null;

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // a letter a tool cut by its bytes, in a text whose other letters are whole: that one is lost, not all of them
    const text = new TextDecoder().decode(bytes);
    const lost = text.split('\ufffd').length - 1;

    if ((text.match(/[^\x00-\x7f]/gu)?.length || 0) - lost > lost) return text;
    return new TextDecoder('windows-1252').decode(bytes); // an older text's bytes, each a letter
  }
}

/** A stretch of a file, by the real path and no link of it. */
async function bytesOf(real, from, to) {
  const handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);

  try {
    if (!(await handle.stat()).isFile()) throw no(403, 'It is no file');
    const bytes = Buffer.alloc(Math.max(0, to - from));
    let got = 0;

    while (got < bytes.length) {
      const { bytesRead } = await handle.read(bytes, got, bytes.length - got, from + got);

      if (!bytesRead) break;
      got += bytesRead;
    }

    return bytes.subarray(0, got);
  } finally {
    await handle.close();
  }
}

const tagOf = stats => `${stats.ino}-${stats.size}-${stats.mtimeMs}`; // not rounded: two writes of one size can share a millisecond

/** A log's bytes, less a letter their end cuts in two: it is read while it is written, and one half letter had all of
 *  it taken for an older encoding (textIn). The next read begins with it. */
function wholeLetters(bytes) {
  let lead = bytes.length - 1;

  while (lead > bytes.length - 4 && (bytes[lead] & 0xc0) === 0x80) lead--; // the bytes that follow a letter's first
  const long = [0xc0, 0xe0, 0xf0].filter(least => bytes[lead] >= least).length + 1;

  return long > 1 && lead + long > bytes.length ? bytes.subarray(0, lead) : bytes;
}

const markOf = bytes => createHash('sha1').update(bytes.subarray(-MARK)).digest('hex');

/** The end of a file, from the start of a line: `skipped` bytes are before it, `end` is where it stops, `mark` what
 *  stands before that. */
async function endOf(real, stats) {
  const from = Math.max(0, stats.size - END_MAX);
  const bytes = wholeLetters(await bytesOf(real, from, stats.size));
  const cut = from ? bytes.indexOf(10) + 1 : 0;

  return { bytes: bytes.subarray(cut), skipped: from + cut, end: from + bytes.length, mark: markOf(bytes) };
}

/** What a log had written to it past the place a page read to, or null: it is another file by now, or the same one
 *  written over from its start (`npm test > test.log` again), which keeps its number and may be as long. */
async function writtenSince(real, stats, after) {
  if (after?.ino !== String(stats.ino) || after.end >= stats.size || stats.size - after.end >= END_MAX) return null;
  const back = Math.min(MARK, after.end);
  const bytes = await bytesOf(real, after.end - back, stats.size);

  if (markOf(bytes.subarray(0, back)) !== after.mark) return null;
  const whole = wholeLetters(bytes);

  return { text: textIn(whole.subarray(back)) || '', end: after.end - back + whole.length, mark: markOf(whole) };
}

/** @returns {Promise<FileSaid>} */
async function folderOf(real) {
  const entries = await readdir(real, { withFileTypes: true });

  const rows = await Promise.all(
    entries.slice(0, LIST_MAX).map(async entry => {
      if (entry.name === '.git') return null;
      const link = entry.isSymbolicLink();
      let folder = entry.isDirectory();
      let size = null;

      try {
        const stats = await stat(join(real, entry.name));

        folder = stats.isDirectory();
        if (!folder) ({ size } = stats);
      } catch {
        // a link to nothing: its name alone
      }

      return { name: entry.name, folder, ...(size === null ? {} : { size }), ...(link ? { link } : {}) };
    }),
  );

  const kept = rows.filter(Boolean);

  kept.sort(
    (left, right) =>
      Number(right.folder) - Number(left.folder) || left.name.localeCompare(right.name, 'en', { numeric: true }),
  );

  return { kind: 'folder', entries: kept, more: Math.max(0, entries.length - LIST_MAX) };
}

/** Its text, unless it is covered or no text. @returns {FileSaid} */
function shown(path, bytes, show) {
  const text = /\.(?:pdf|mp4|m4v|mov|webm)$/i.test(path) ? null : textIn(bytes); // a small PDF may be all letters
  const covered = show ? null : coveredWhy(path, text || '');

  if (covered) return { kind: 'covered', why: covered };
  return text === null ? { kind: 'binary' } : { kind: 'text', text };
}

/** A blob of a branch: its size first, then what is asked of it. */
function blobOf(top, ref, path, max) {
  const git = findBin('git', 'a file on a branch is not read');

  if (!git) return Promise.reject(no(500, 'There is no git here to read a branch with'));

  const run = args =>
    new Promise((res, rej) => {
      execFile(
        git,
        ['-C', top, ...args],
        { encoding: 'buffer', maxBuffer: RAW_MAX + 1e6, timeout: 20_000 },
        (error, stdout) => (error ? rej(no(404, `It is not on ${ref} any more`)) : res(stdout)),
      );
    });

  return run(['rev-parse', '--verify', '--end-of-options', `${ref}:${path}`]).then(async out => {
    const oid = out.toString().trim();
    const size = Number((await run(['cat-file', '-s', oid])).toString());

    return { oid, size, bytes: size > max ? null : await run(['cat-file', 'blob', oid]) };
  });
}

/** The repo a path of the chat's is in and its place there, for a branch's file. */
function placeOf(session, path) {
  const roots = rootsOf(session)
    .filter(root => inside(resolve(path), root) || inside(realOr(dirname(path)), root))
    .sort((left, right) => right.length - left.length);

  for (const root of roots) {
    const top = gitTopOf(root);

    if (top && inside(resolve(path), top)) return { top, place: relative(top, resolve(path)) };
  }

  throw no(403, 'It is outside the chat’s repo');
}

/**
 * What a file is, for its tab: `tag` names it as it is now, `end`, `ino` and `mark` where a log's next read goes on.
 * @typedef {{ kind?: 'text' | 'more' | 'folder' | 'binary' | 'large' | 'covered', same?: boolean, path?: string,
 *   ref?: string, tag?: string, size?: number, at?: number, text?: string, why?: string, ino?: string, skipped?: number,
 *   end?: number, mark?: string, more?: number, before?: string, entries?: { name: string, folder: boolean, size?: number, link?: boolean }[] }} FileSaid
 */

/**
 * `end` asks for the file's end alone, `after` for what was written past a place in it; `seen` is the tag the page has;
 * `base` asks for its text `before` what was done to it since your last word too.
 * @param {{ session: any, path: string, ref?: string | null, said?: string | null, show?: boolean, end?: boolean,
 *   seen?: string | null, base?: boolean, after?: { ino: string, end: number, mark: string } | null }} asked
 * @returns {Promise<FileSaid>}
 */
export async function fileOf({
  session,
  path,
  ref = null,
  said = null,
  show = false,
  end = false,
  seen = null,
  base = false,
  after = null,
}) {
  if (ref) {
    if (!REF_NAME.test(ref)) throw no(400, 'Which branch?');
    const { top, place } = placeOf(session, path);
    const { oid, size, bytes } = await blobOf(top, ref, place, TEXT_MAX);
    const about = { path, ref, tag: oid, size };

    if (seen === oid) return { same: true };
    return bytes ? { ...about, ...shown(path, bytes, show) } : { ...about, kind: 'large' };
  }

  const real = await reach(session, path, said);
  const stats = await stat(real);
  const about = { path, tag: tagOf(stats), size: stats.size, at: stats.mtimeMs };

  if (stats.isDirectory()) {
    const list = await folderOf(real);

    if (isOffered(session, real)) offer(session.id, [`${real}/`]); // its rows are yours to press
    const tag = createHash('sha1').update(JSON.stringify(list.entries)).digest('hex');

    return seen === tag ? { same: true } : { ...about, tag, ...list };
  }

  if (!stats.isFile()) throw no(403, 'It is no file');
  if (seen === about.tag) return { same: true };

  if (end) {
    const more = await writtenSince(real, stats, after);

    if (more) return { ...about, kind: 'more', ...more };
    const { bytes, ...last } = await endOf(real, stats);

    return { ...about, ino: String(stats.ino), ...last, ...shown(real, bytes, show) };
  }

  if (stats.size > TEXT_MAX) {
    const covered = show ? null : coveredWhy(real);
    const text = textIn(await bytesOf(real, 0, 8000)) !== null;

    return { ...about, ...(covered ? { kind: 'covered', why: covered } : { kind: text ? 'large' : 'binary' }) };
  }

  const now = shown(real, await bytesOf(real, 0, stats.size), show);
  const before = base && now.kind === 'text' ? await beforeWord(session, [path, real], now.text) : null;

  return { ...about, ...now, ...(before !== null && { before }) };
}

// ---- a picture -------------------------------------------------------------------------------------------------------
export const PICTURES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  heic: 'image/heic',
};

/** A picture's bytes and what they are, for an `<img>` alone. */
export async function pictureOf({ session, path, ref = null, said = null }) {
  const type = PICTURES[/\.(\w+)$/.exec(String(path))?.[1].toLowerCase()];

  if (!type) throw no(415, 'It is no picture');

  if (ref) {
    if (!REF_NAME.test(ref)) throw no(400, 'Which branch?');
    const { top, place } = placeOf(session, path);
    const { bytes } = await blobOf(top, ref, place, RAW_MAX);

    if (!bytes) throw no(413, 'It is too large to show');
    return { type, bytes };
  }

  const real = await reach(session, path, said);
  const { size } = await stat(real);

  if (size > RAW_MAX) throw no(413, 'It is too large to show');
  return { type, bytes: await bytesOf(real, 0, size) };
}
