// Git in a plugin's clone (server/plugin-sources.mjs, plugin-updates.mjs): run with your gh login, so a private repo
// answers; a commit said, and whether it is signed as its repo asks.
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
