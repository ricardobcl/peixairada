// What a new version is tried on before it is kept (2026-12-31): a copy of your state and setup in a private temp folder,
// so one that cannot start on them is not taken. Less what acts on this Mac or names an outside service: the trial shows
// that the server reads your files and stays up, and does nothing for you. Its transcripts' folder is empty and every
// CLI a fake (lib/testserver.mjs), so each chat the state names is gone there, as one will be here some day.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONFIG_FILE, STATE_FILE } from './env.mjs';

// the trees the board made and may remove, the Mac kept awake, an app's build to follow, the updates
const NOT_TRIED = ['worktrees', 'awake', 'appBuild', 'selfUpdate', 'pluginAuto', 'lost'];
// the setup's keys that only describe; the loops come too, each off and all paused
const SETUP_TRIED = ['roots', 'quick', 'projects', 'colors'];

const objectIn = file => {
  const value = JSON.parse(readFileSync(file, 'utf8'));

  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${file} holds no object`);
  return value;
};

function setupTried() {
  let setup = {};

  try {
    setup = objectIn(CONFIG_FILE);
  } catch {
    // none, or one that does not read: said where the setup is read, and the trial goes by the defaults
  }

  return {
    ...Object.fromEntries(SETUP_TRIED.filter(key => key in setup).map(key => [key, setup[key]])),
    ...(Array.isArray(setup.loops) && { loops: setup.loops.map(loop => ({ ...loop, on: false })) }),
    loopRules: { paused: true },
  };
}

/** The folder with the copy, for whoever asks to remove; null when there is no state to copy, or it can't be. */
export function tryoutFolder() {
  let dir = null;

  try {
    const state = objectIn(STATE_FILE);

    for (const key of NOT_TRIED) delete state[key];
    dir = mkdtempSync(join(tmpdir(), 'peix-try-')); // 0700
    writeFileSync(join(dir, 'state.json'), JSON.stringify(state), { mode: 0o600 });
    writeFileSync(join(dir, 'config.json'), JSON.stringify(setupTried()), { mode: 0o600 });
    return dir;
  } catch (error) {
    if (dir) rmSync(dir, { recursive: true, force: true });

    if (error.code !== 'ENOENT') {
      console.error(`[peixairada] update: tried on an empty state, yours not copied — ${error.message}`);
    }

    return null;
  }
}
