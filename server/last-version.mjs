// What the board decided and was told, as another version of it left it (2026-12-31): copied to `before-<this version>/`
// beside the state file as this one first starts on it, before anything is saved — an update's first start, whoever made
// the update, and a step back to an older version. It is what to put back when this version is to be left. The last two
// such folders are kept, this user's alone.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONFIG_FILE, STATE_FILE } from './env.mjs';

const KEPT = 2;
const FOLDER = /^before-\d+\.\d+\.\d+$/;

// the state, the setup and the loops: what the board learned (db/) is not in it, nor the key
const FILES = {
  'state.json': STATE_FILE,
  'config.json': CONFIG_FILE,
  'loops.json': join(dirname(STATE_FILE), 'loops.json'),
};

const madeAt = dir => statSync(dir).mtimeMs;

function copy(file, to) {
  let body;

  try {
    body = readFileSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    rmSync(to, { force: true }); // none now: nor is one of an earlier time beside the others
    return;
  }

  try {
    writeFileSync(`${to}.tmp`, body, { mode: 0o600 });
    renameSync(`${to}.tmp`, to);
  } catch (error) {
    rmSync(`${to}.tmp`, { force: true });
    throw error;
  }
}

/** The files as they stand, kept for `version`, which starts on them; a failure is said and stops nothing. */
export function keepBefore(version) {
  const beside = dirname(STATE_FILE);
  const dir = join(beside, `before-${version}`);

  if (!FOLDER.test(`before-${version}`)) return;

  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const [name, file] of Object.entries(FILES)) copy(file, join(dir, name));

    const others = readdirSync(beside)
      .filter(name => FOLDER.test(name) && join(beside, name) !== dir)
      .map(name => join(beside, name))
      .sort((left, right) => madeAt(right) - madeAt(left));

    for (const old of others.slice(KEPT - 1)) {
      for (const name of Object.keys(FILES)) rmSync(join(old, name), { force: true });
      rmdirSync(old); // refused with anything else in it
    }

    console.log(`[peixairada] another version kept the state last: as it left it, it is in ${dir}`);
  } catch (error) {
    console.error(`[peixairada] the state another version left is not copied whole to ${dir} — ${error.message}`);
  }
}
