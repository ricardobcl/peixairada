// Git in a plugin's clone (server/plugin-sources.mjs, plugin-updates.mjs): run with your gh login, so a private repo
// answers; a commit said, the keys its repo signs with, and the plugins it holds — read from the commit itself, nothing
// checked out.
import { createHash } from 'node:crypto';
import { execFileP } from './env.mjs';
import { findBin } from './bins.mjs';
import { updateEnv } from './update.mjs';

const SIGNERS = '.github/allowed_signers';

/** A command whose files others cannot write, for `ownWhy` refuses a plugin they could: Ubuntu's are your group's too.
 *  @returns {[string, string[]]} */
export const byYouAlone = (bin, args) => ['/bin/sh', ['-c', 'umask go-w; exec "$0" "$@"', bin, ...args]];

export function git(args, { cwd = null, timeout = 120_000 } = {}) {
  const bin = findBin('git', 'a plugin cannot come from GitHub');

  if (!bin) return Promise.reject(new Error('git is not installed'));
  const gh = findBin('gh', 'a private repo is cloned with your gh login');

  // gh's login answers git's ask for a password — the clone's alone, never the global config
  const auth = gh
    ? ['-c', 'credential.helper=', '-c', `credential.helper=!${JSON.stringify(gh)} auth git-credential`]
    : [];

  // no word of a signature before a commit, whatever the user's git says: its output is read by place
  const all = [...auth, '-c', 'log.showSignature=false', ...(cwd ? ['-C', cwd] : []), ...args];

  return execFileP(...byYouAlone(bin, all), {
    env: updateEnv(),
    timeout,
    maxBuffer: 8 << 20,
  }).then(result => result.stdout.trim());
}

/** A commit of a clone: its sha, subject and date. */
export async function commitOf(clone, ref = 'HEAD') {
  const [sha, subject, at] = (await git(['log', '-1', '--format=%H%x00%s%x00%cI', ref], { cwd: clone })).split('\0');

  return { sha, subject, at };
}

// ---- the keys a repo signs with -------------------------------------------------------------------------------------
/** The keys a commit's repo says it signs with (`.github/allowed_signers`), a line each — or null when it names none: no
 *  such file, or no key in it. Asked of the tree first, so that git failing is a throw and never "it names none". */
export async function keysAt(clone, sha) {
  if (!(await paths(['ls-tree', '-z', '--name-only', sha, '--', SIGNERS], clone)).length) return null;

  const lines = (await git(['show', `${sha}:${SIGNERS}`], { cwd: clone }))
    .split('\n')
    .map(line => line.trim().replace(/\s+/g, ' '))
    .filter(line => line && !line.startsWith('#'));

  return lines.length ? [...new Set(lines)] : null;
}

/** A line of the list, as said: whose key, and its fingerprint's start. */
function keyWords(line) {
  const blob = / ((?:sk-)?(?:ssh|ecdsa)-\S+) (\S+)/.exec(line)?.[2];
  const print = blob && createHash('sha256').update(Buffer.from(blob, 'base64')).digest('base64').slice(0, 10);

  return `${line.split(' ')[0].slice(0, 80)}${print ? ` (SHA256:${print}…)` : ''}`;
}

/** What becomes of the keys from one list to another, each null or its lines: {added, gone, none, first}, as said
 *  — `none` when the new one names no key, `first` when the old one did not —, or null when they are the same. */
export function keysChange(was, will) {
  const added = (will || []).filter(line => !was?.includes(line)).map(keyWords);
  const gone = (was || []).filter(line => !will?.includes(line)).map(keyWords);

  return added.length || gone.length ? { added, gone, none: !will, first: !was } : null;
}

/** The paths a git command answers, NUL-ended. */
const paths = (args, clone) => git(args, { cwd: clone }).then(out => out.split('\0').filter(Boolean));

/** The plugins a commit holds, as the loader would find them in the folder `under` of the clone ('' its top): a
 *  plugin.json there, or one in each folder of it. Each {folder, name, version, api}, its name its folder's where its
 *  manifest does not read. */
export async function pluginsAt(clone, sha, under = '') {
  const top = under ? `${under}/` : '';

  const found = (await paths(['ls-tree', '-r', '-z', '--name-only', sha], clone))
    .filter(file => file.startsWith(top) && /^(?:[^./][^/]*\/)?plugin\.json$/.test(file.slice(top.length)))
    .map(file => file.slice(0, -'plugin.json'.length));

  return Promise.all(
    (found.includes(top) ? [top] : found).map(async folder => {
      const said = { folder, name: folder.split('/').at(-2) || null, version: null, api: null };

      try {
        const manifest = JSON.parse(await git(['show', `${sha}:${folder}plugin.json`], { cwd: clone }));

        return {
          folder,
          name: typeof manifest.name === 'string' ? manifest.name.slice(0, 40) : said.name,
          version: typeof manifest.version === 'string' ? manifest.version.slice(0, 40) : null,
          api: manifest.api ?? null,
        };
      } catch {
        return said; // no JSON object: the loader refuses it with its own words
      }
    }),
  );
}

/** The files that differ between two commits of a clone. */
export const filesBetween = (clone, from, to) => paths(['diff', '--name-only', '--no-renames', '-z', from, to], clone);
