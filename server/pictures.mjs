// Pictures of a page beside a chat, for its Claude (2026-12-24): the app takes one, the board's page hands its bytes over
// (PUT /api/pictures), and Claude is given its path. Kept beside the state file, this user's alone, for a day.
import { randomBytes } from 'node:crypto';
import { readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { STATE_FILE } from './env.mjs';
import { privateDir } from './key.mjs';

const PICTURES_DIR = join(dirname(STATE_FILE), 'pictures');
const KEEP_MS = 24 * 3600_000;
const NAME = /^page-[\d-]+-[0-9a-f]{8}\.png$/;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const PICTURE_MAX = 16 * 1024 * 1024;

/** The pictures past their day gone; only what this module named is ever removed. */
export function sweepPictures(now = Date.now()) {
  let names;

  try {
    names = readdirSync(PICTURES_DIR);
  } catch {
    return 0; // none was ever taken
  }

  let gone = 0;

  for (const name of names.filter(one => NAME.test(one))) {
    const file = join(PICTURES_DIR, name);

    try {
      if (now - statSync(file).mtimeMs < KEEP_MS) continue;
      unlinkSync(file);
      gone++;
    } catch {
      // gone meanwhile, by hand or by another sweep
    }
  }

  return gone;
}

/** A picture's bytes kept, a PNG and nothing else: its path. */
export function keepPicture(bytes) {
  if (!bytes.subarray(0, PNG.length).equals(PNG)) throw new Error('not a picture the app takes');
  const at = new Date();
  const two = number => String(number).padStart(2, '0');

  const when = [at.getFullYear(), at.getMonth() + 1, at.getDate(), at.getHours(), at.getMinutes(), at.getSeconds()]
    .map(two)
    .join('-');

  const file = join(privateDir(PICTURES_DIR), `page-${when}-${randomBytes(4).toString('hex')}.png`);

  writeFileSync(file, bytes, { mode: 0o600, flag: 'wx' });
  sweepPictures();
  return file;
}
