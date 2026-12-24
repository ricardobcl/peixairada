// The Linux desktop's part (server/linux/), each program a fake: what it is handed, and what is made of its answer.
import './env.mjs'; // first: the server's modules read where its state lives as they are imported
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tmpDir, waitFor } from '../lib/testserver.mjs';

const desktop = await import('../server/linux/desktop.mjs');
const FAKES = fileURLToPath(new URL('../scripts/fakes/', import.meta.url));

/** A program that is the shell script `body`, named by `knob` until the test ends. */
function fake(ctx, knob, body) {
  const file = join(tmpDir('peix-bin-'), 'tool');
  const had = process.env[knob];

  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  process.env[knob] = file;

  ctx.after(() => {
    if (had === undefined) delete process.env[knob];
    else process.env[knob] = had;
  });

  return file;
}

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

test('askDesktop: only its own button is a yes; its words cannot forge a line; no dialog program is a throw', async ctx => {
  const log = join(tmpDir('peix-ask-'), 'args');

  setEnv(ctx, 'ASK_LOG', log);
  fake(ctx, 'ZENITY_BIN', 'printf "%s\\n" "$@" > "$ASK_LOG"; exit "${ASK_CODE:-0}"');
  assert.equal(await desktop.askDesktop(['Install?', 'a\nb\u202ec\u0007'], 'Install', 5), true);
  const args = readFileSync(log, 'utf8');

  assert.match(args, /^--no-markup$/m);
  assert.match(args, /^--default-cancel$/m);
  assert.match(args, /^--text=Install\?\na bc $/m, 'a stranger’s newline is a space, a direction mark is gone');

  for (const code of ['1', '5', '255']) {
    process.env.ASK_CODE = code;
    assert.equal(await desktop.askDesktop(['x'], 'ok', 5), false, `exit ${code}`);
  }

  delete process.env.ASK_CODE;
  writeFileSync(process.env.ZENITY_BIN, '#!/nowhere/at/all\n');
  await assert.rejects(desktop.askDesktop(['x'], 'ok', 5), 'one that never ran is no answer');
});

test('readIdle: GNOME’s count, else logind’s hint, else unknown', async ctx => {
  const bin = fake(ctx, 'BUSCTL_BIN', '[ "$1" = --user ] && echo "t 754000"');

  assert.equal(await desktop.readIdle(), 754_000);
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = --user ] && exit 1\nprintf "b true\\nt 1000000000\\n"\n');
  assert.equal(await desktop.readIdle(1_600_000), 600_000);
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = --user ] && exit 1\nprintf "b false\\nt 0\\n"\n');
  assert.equal(await desktop.readIdle(), 0);
  writeFileSync(bin, '#!/bin/sh\nexit 1\n');
  assert.ok(Number.isNaN(await desktop.readIdle()));
});
