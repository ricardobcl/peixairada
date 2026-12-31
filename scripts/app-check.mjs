#!/usr/bin/env node
// The app as mac/build.sh made it, before anybody opens it (2026-12-31): the server in its bundle, on the Node and the
// packages the bundle carries, gives the page and holds a drawer. What only a build shows: a file it did not copy, a
// package pruned that the server or a drawer's holder imports, a signature that will not let node-pty load. The window is
// `npm run shell`'s. On a made-up ~/.claude and the fake claude.
//   mac/build.sh build && node scripts/app-check.mjs [<path to the .app>]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holderRows } from '../lib/framewatch.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from './fixture.mjs';

const built = resolve(process.argv[2] || fileURLToPath(new URL('../mac/build/peixAIrada.app', import.meta.url)));

if (!existsSync(join(built, 'Contents', 'MacOS', 'peixAIrada'))) {
  console.error(`no app at ${built}: mac/build.sh build makes it`);
  process.exit(2);
}

// out of the checkout, whose node_modules Node would find up the folders for one the bundle lacks
const app = join(realpathSync(tmpDir('peix-app-')), basename(built)); // real: the server boots where it is what was run

execFileSync('/bin/cp', ['-cR', built, app]);
const cwd = realpathSync(tmpdir());
const fixture = defaultFixture(tmpDir('peix-fixture-'), { cwdA: cwd, cwdB: cwd });
const srv = await startTestServer({ app, claudeDir: fixture.dir, fake: true });

try {
  const page = await fetch(srv.url);
  const html = await page.text();

  assert.equal(page.status, 200);
  assert.match(html, /<title>peixAIrada<\/title>/);

  // every script and style the page names is in the bundle
  for (const [, path] of html.matchAll(/(?:src|href)="\/?([\w./-]+\.(?:js|css))"/g)) {
    assert.equal((await fetch(srv.url + path)).status, 200, path);
  }

  const { status, body } = await srv.post(`api/sessions/${fixture.chats[0].id}/terminal`, { cols: 100, rows: 30 });

  assert.equal(status, 201, JSON.stringify(body));

  await waitFor(async () => (await holderRows(srv, body.terminal.id)).rows.some(row => row.includes('❯')), {
    what: 'a prompt in the drawer',
  });

  console.log(`ok: ${built} gives the page and holds a drawer`);
} catch (error) {
  console.error(`FAILED: ${error.stack || error}\n${srv.logText().slice(-2000)}`);
  process.exitCode = 1;
} finally {
  await srv.stop();
}
