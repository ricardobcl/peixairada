// Git in a plugin's clone (server/plugin-sources.mjs, plugin-updates.mjs): run with your gh login, so a private repo
// answers; a commit said, whether it is signed as its repo asks, and the plugins it holds — read from the commit itself,
// nothing checked out.
import { execFileP } from './env.mjs';
import { findBin } from './bins.mjs';
import { signedIn, updateEnv } from './update.mjs';

const SIGNERS = '.github/allowed_signers';

export function git(args, { cwd = null, timeout = 120_000 } = {}) {
  const bin = findBin('git', 'a plugin cannot come from GitHub');

  if (!bin) return Promise.reject(new Error('git is not installed'));
  const gh = findBin('gh', 'a private repo is cloned with your gh login');

  // gh's login answers git's ask for a password — the clone's alone, never the global config
  const auth = gh
    ? ['-c', 'credential.helper=', '-c', `credential.helper=!${JSON.stringify(gh)} auth git-credential`]
    : [];

  return execFileP(bin, [...auth, ...(cwd ? ['-C', cwd] : []), ...args], {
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

/** Whether the commit asks to be signed — its repo names keys — and by whom it is: null where it does not ask. */
export async function signedOf(clone, sha, listAt) {
  const named = await git(['cat-file', '-e', `${listAt}:${SIGNERS}`], { cwd: clone }).then(
    () => true,
    () => false,
  );

  return named ? signedIn(clone, sha, listAt) : null;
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
