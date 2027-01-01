// The app's Info.plist as build.sh writes it: what macOS lets the shell load. A page beside a chat opens over plain http
// as in any browser (2026-12-31); what is not a page of a view's, the shell's own requests, does so on this Mac alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('a page over plain http may open in the app; the shell itself asks by http only here', ctx => {
  if (process.platform !== 'darwin') return ctx.skip('macOS’s own tools');

  const build = readFileSync(new URL('../mac/build.sh', import.meta.url), 'utf8');
  const [, plist] = /<<PLIST\n([\s\S]*?)\nPLIST\n/.exec(build);
  const read = execFileSync('plutil', ['-convert', 'json', '-o', '-', '-'], { input: plist, encoding: 'utf8' });

  assert.deepEqual(JSON.parse(read).NSAppTransportSecurity, {
    NSAllowsArbitraryLoadsInWebContent: true,
    NSAllowsLocalNetworking: true,
  });
});
