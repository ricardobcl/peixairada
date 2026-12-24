// A file shown in the Finder: selected in its folder's window (`open -R`), never opened, so nothing of it runs.
import { lstatSync } from 'node:fs';
import { isAbsolute, normalize } from 'node:path';
import { findBin } from './bins.mjs';
import { execFileP } from './env.mjs';

/** A path shown in the Finder. @returns {Promise<{ ok?: true, code?: number, error?: string }>} */
export async function showInFinder(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) return { code: 400, error: 'which file?' };
  const file = normalize(path);

  if (!lstatSync(file, { throwIfNoEntry: false })) return { code: 404, error: `${file} is not there` };
  const bin = findBin('open', 'a file cannot be shown in the Finder');

  if (!bin) return { code: 503, error: 'macOS’s open was not found' };

  try {
    await execFileP(bin, ['-R', file], { timeout: 10_000 });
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
