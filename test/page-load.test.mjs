// The page loads (2026-10-14): a throwaway server with a chat or two and headless Chrome — window.peix is there once the
// first snapshot is drawn, and nothing threw on the way. check-page only compiles the script; a `const` read before its
// line compiles and kills the live board at load, which only `npm run verify` caught, by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { CHROME, launchChrome } from '../lib/cdp.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';

test(
  'the board loads: window.peix, the snapshot drawn, no exception',
  { timeout: 60_000, skip: !existsSync(CHROME) && `no Chrome at ${CHROME}` },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const srv = await startTestServer({ claudeDir: fx.dir });
    let cdp = null;

    try {
      cdp = await launchChrome({ key: srv.key });

      await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `document.addEventListener('securitypolicyviolation', e => console.error('CSP violation: ' + e.effectiveDirective + ' ' + e.blockedURI))`,
      });

      await cdp.send('Page.navigate', { url: srv.url });
      // drawn, or something threw — whichever first: a page that died at load never draws
      const drawn = 'window.peix?.state().snapshots > 0 && document.querySelectorAll("#slist > .card").length === 2';

      await waitFor(async () => cdp.exceptions.length || (await cdp.evaluate(drawn).catch(() => false)), {
        timeout: 20_000,
        what: 'the first snapshot drawn',
      });

      assert.deepEqual(cdp.exceptions, [], 'no exception at load');

      assert.deepEqual(
        cdp.console.filter(line => /CSP violation/.test(line)),
        [],
        "nothing the page's policy refused",
      );

      assert.equal(await cdp.evaluate('typeof window.peix'), 'object');
    } finally {
      await cdp?.close();
      await srv.stop();
    }
  },
);

// The page's policy (2026-11-06): its two inline blocks and its import map (2026-12-22) by their hashes, worked out from the page served — so the board
// runs under it (the test above), and nothing else inline would.
test('the page is served with its policy: its own inline scripts by hash, nothing else', async () => {
  const srv = await startTestServer({});

  try {
    const response = await fetch(srv.url);
    const csp = response.headers.get('content-security-policy') || '';
    const html = await response.text();

    const { createHash } = await import('node:crypto');

    const blocks = [...html.matchAll(/<script(?: type="importmap")?>([\s\S]*?)<\/script>/g)];
    const want = blocks.map(match => `'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);

    assert.equal(want.length, 3, 'the page has its two inline blocks and its import map');

    // the editor's modules by name: this server's own files, each served
    const { imports } = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]);

    for (const [name, url] of Object.entries(imports)) {
      assert.match(url, /^\/vendor\/cm-[\w-]+\.js\?[\d.]+$/, name);
      const file = await fetch(new URL(url, srv.url));

      assert.equal(file.status, 200, url);
      assert.match(file.headers.get('content-type'), /javascript/, url);
      await file.arrayBuffer();
    }

    const script = csp.split(/;\s*/).find(directive => directive.startsWith('script-src '));

    assert.equal(
      script,
      `script-src 'self' ${want.join(' ')}`,
      'script-src: the vendored files and those three, no unsafe-inline, no eval',
    );

    for (const directive of [
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      "default-src 'self'",
    ]) {
      assert.ok(csp.includes(directive), directive);
    }

    assert.match(
      csp,
      new RegExp(`connect-src 'self' ws://${new URL(srv.url).host.replace(/[.[\]]/g, '\\$&')}`),
      'its stream and sockets: this server',
    );
  } finally {
    await srv.stop();
  }
});
