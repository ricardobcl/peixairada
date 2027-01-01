// A CLI that is not on this Mac: what the board says of it is something to do. It named a variable to set, which the login
// agent never hears of. Each is taken off the board's own record of where they are, not off the Mac.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { IS_LINUX } from '../lib/platform.mjs';
import { tmpDir } from '../lib/testserver.mjs';

const tmp = tmpDir('peix-missing-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.CONFIG_FILE = join(tmp, 'config.json');
process.env.TERMS_DIR = join(tmp, 'terms');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';

await import('../server.mjs');
const { binCache } = await import('../server/bins.mjs');
const { spawnTerm } = await import('../server/terminals/spawn.mjs');
const { ensureVsWeb } = await import('../server/vsweb.mjs');
const { gh } = await import('../server/prs/gh.mjs');

for (const name of ['claude', 'code', 'gh', 'task']) binCache.set(name, { path: null, at: Date.now() });

test('a tool that is missing is said with how to have it, and no variable', async () => {
  const said = {
    claude: (await spawnTerm({ cwd: tmp })).error,
    task: (await spawnTerm({ cwd: tmp, task: 'chat' })).error,
    code: (await ensureVsWeb()).error,
    gh: await gh(['api', 'user']).catch(error => error.message),
  };

  assert.match(
    said.claude,
    IS_LINUX ? /Install it .*scripts\/systemd\.sh install/ : /Install it .*scripts\/launchd\.sh install/,
  );

  assert.match(said.task, IS_LINUX ? /taskfile\.dev/ : /brew install go-task/);
  assert.match(said.code, /install it \(code\.visualstudio\.com\)/);
  assert.match(said.gh, IS_LINUX ? /cli\.github\.com.* gh auth login/ : /brew install gh && gh auth login/);
  for (const words of Object.values(said)) assert.doesNotMatch(words, /_BIN\b/);
});
