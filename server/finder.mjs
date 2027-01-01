// A file shown in the Finder: selected in its folder's window (`open -R`), never opened, so nothing of it runs. On Linux
// the desktop's own file manager does it (linux/desktop.mjs).
import { lstatSync } from 'node:fs';
import { isAbsolute, normalize } from 'node:path';
import { findBin } from './bins.mjs';
import { execFileP } from './env.mjs';
import { showArgs } from './linux/desktop.mjs';
import { IS_LINUX } from '../lib/platform.mjs';

/** A path shown in the Finder. @returns {Promise<{ ok?: true, code?: number, error?: string }>} */
export async function showInFinder(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) return { code: 400, error: 'which file?' };
  const file = normalize(path);

  if (!lstatSync(file, { throwIfNoEntry: false })) return { code: 404, error: `${file} is not there` };
  const [name, args] = IS_LINUX ? ['busctl', showArgs(file)] : ['open', ['-R', file]];
  const bin = findBin(name, 'a file cannot be shown in its folder');

  if (!bin) return { code: 503, error: `${name} was not found` };

  try {
    await execFileP(bin, args, { timeout: 10_000 });
    return { ok: true };
  } catch (error) {
    return {
      code: 500,
      error: String(error.stderr || error.message)
        .trim()
        .split('\n')[0],
    };
  }
}
