// The Linux desktop's part (server/linux/), each program a fake: what it is handed, and what is made of its answer.
import './env.mjs'; // first: the server's modules read where its state lives as they are imported
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tmpDir, waitFor } from '../lib/testserver.mjs';

const desktop = await import('../server/linux/desktop.mjs');
const FAKES = fileURLToPath(new URL('../scripts/fakes/', import.meta.url));

const setEnv = (ctx, name, value) => {
  const had = process.env[name];

  process.env[name] = value;

  ctx.after(() => {
    if (had === undefined) delete process.env[name];
    else process.env[name] = had;
  });
};

test('a tab with a secret: a page of this user’s alone is opened, the address in no argument; an old one is swept', async ctx => {
  const dir = tmpDir('peix-open-');
  const state = dirname(process.env.STATE_FILE);

  setEnv(ctx, 'XDG_OPEN_BIN', join(FAKES, 'fakexdgopen.mjs'));
  setEnv(ctx, 'FAKE_OPEN_LOG', join(dir, 'opened'));
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, `open-${'0'.repeat(16)}.html`), 'left by a server that died');
  writeFileSync(join(state, 'open-notes.html'), 'not the board’s');
  const url = 'http://127.0.0.1:7331/?a=1&b="><script>#ticket=s3cret';

  desktop.openSecretUrl(url);
  await waitFor(() => existsSync(join(dir, 'opened')), { what: 'the page opened' });
  const argv = readFileSync(join(dir, 'opened.argv'), 'utf8');
  const pages = readdirSync(state).filter(name => /^open-[0-9a-f]{16}\.html$/.test(name));

  assert.ok(!argv.includes('s3cret') && !argv.includes('7331'), argv);
  assert.equal(pages.length, 1, 'the old page gone, the new one there');
  assert.equal(statSync(join(state, pages[0])).mode & 0o777, 0o600);
  assert.ok(!readFileSync(join(state, pages[0]), 'utf8').includes('"><script'), 'the address is no markup');
  assert.ok(existsSync(join(state, 'open-notes.html')), 'only its own are swept');
  desktop.sweepOpenPages();
  assert.ok(!existsSync(join(state, pages[0])));
});
