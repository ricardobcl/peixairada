// How the board's own claude -p signs in where it has none of your settings (runReader, server/lunch.mjs): what
// ~/.claude/settings.json signs in or routes by, and nothing else of it; a helper in no process's arguments; and where
// claude has no login, the words for it. The claude is a script that answers with what it was given.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

const dir = tmpDir('peix-login-');
const claudeDir = join(dir, 'claude');
const bin = join(dir, 'claude.mjs');

mkdirSync(claudeDir);

Object.assign(process.env, {
  STATE_FILE: join(dir, 'state.json'),
  CLAUDE_DIR: claudeDir,
  READER_BIN: bin,
  USAGE: 'off',
  NOTIFY: 'off',
});

delete process.env.CLAUDE_CONFIG_DIR;

const answers = line =>
  writeFileSync(
    bin,
    `#!${process.execPath}
process.stdin.resume().on('end', () => console.log(JSON.stringify({ type: 'result', ...${line} })));
`,
  );

answers('{ structured_output: { env: process.env, args: process.argv.slice(2) } }');
chmodSync(bin, 0o755);

const { runReader } = await import('../server/lunch.mjs');
const settings = given => writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify(given));
const ask = () => runReader({ content: [{ type: 'text', text: 'hi' }], schema: { type: 'object' } });

after(() => rmSync(dir, { recursive: true, force: true }));

test('a reader signs in as your settings do, and takes nothing else of them', async () => {
  settings({
    env: { ANTHROPIC_API_KEY: 'sk-lab', CLAUDE_CODE_USE_BEDROCK: 1, https_proxy: 'http://127.0.0.1:9', MY_SECRET: 'x' },
    permissions: { allow: ['*'] },
  });

  const { env, args } = await ask();

  assert.deepEqual(
    [env.ANTHROPIC_API_KEY, env.CLAUDE_CODE_USE_BEDROCK, env.https_proxy, env.MY_SECRET],
    ['sk-lab', '1', 'http://127.0.0.1:9', undefined],
  );

  assert.ok(!args.includes('--settings') && !args.join(' ').includes('sk-lab'), 'no key in its arguments');
});

test('a helper goes by a file of yours alone, gone with it', async () => {
  settings({ apiKeyHelper: 'echo sk-lab', permissions: { allow: ['*'] } });

  const { args } = await ask();
  const file = args[args.indexOf('--settings') + 1];

  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { apiKeyHelper: 'echo sk-lab' });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(!args.join(' ').includes('sk-lab'));

  settings({});
  assert.ok(!(await ask()).args.includes('--settings'));
  assert.ok(!existsSync(file));
});

test('with no login it says which ones the board uses, not to run /login alone', async () => {
  answers(`{ is_error: true, result: 'Not logged in · Please run /login' }`);
  await assert.rejects(ask(), /settings\.json signs in with, and no key your shell exports$/);
});
