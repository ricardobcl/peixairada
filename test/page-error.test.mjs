// The page's word for the log (2026-12-19, page-errors.js): POST /api/page-error is a line in the server's log for a throw,
// a promise nobody caught or a drawer put right, then one for its stack and one a drawer. The page's own words, so never
// a line of their making, a control character, the board's key or a ticket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, waitFor } from '../lib/testserver.mjs';

test("the page's errors are lines in the log", { timeout: 60_000 }, async () => {
  const srv = await startTestServer();

  try {
    const lines = () =>
      srv
        .logText()
        .split('\n')
        .filter(line => /\[peixairada\] (the page| {2})/.test(line));

    const say = body => srv.post('api/page-error', body);

    assert.deepEqual(
      (
        await say({
          kind: 'error',
          message: 'TypeError: undefined is not an object',
          where: '/vendor/xterm.js:2:41766',
          stack: '_innerWrite@/vendor/xterm.js:2:41766 ← @/vendor/xterm.js:2:41900',
          drawers: ['half 0: drawer abc-123 (claude), grid 120x40, refits 0'],
        })
      ).body,
      { ok: true },
    );

    assert.equal(
      (
        await say({
          kind: 'rejection',
          message: `half 1: stuck\n[peixairada] forged\u2028[peixairada] forged too ws://x/api/terminals/a/ws?key=${srv.key}&tkn=2 ${srv.key} #ticket=9\u202e`,
          stack: 42,
          drawers: ['one\r\n[peixairada] forged', { not: 'a line' }, 'two'],
        })
      ).status,
      200,
    );

    await waitFor(() => lines().length >= 6, { what: 'six lines in the log' });
    const [error, stack, drawer, odd, one, two] = lines();

    assert.match(
      error,
      /\[peixairada\] the page \(error\): TypeError: undefined is not an object at \/vendor\/xterm\.js:2:41766$/,
    );

    assert.match(
      stack,
      /\[peixairada\] {3}stack: _innerWrite@\/vendor\/xterm\.js:2:41766 ← @\/vendor\/xterm\.js:2:41900$/,
    );

    assert.match(drawer, /\[peixairada\] {3}half 0: drawer abc-123 \(claude\), grid 120x40, refits 0$/);

    assert.match(
      odd,
      /\[peixairada\] the page \(rejection\): half 1: stuck \[peixairada\] forged \[peixairada\] forged too /,
    );

    assert.match(one, /\[peixairada\] {3}one \[peixairada\] forged$/, 'a drawer that is no string is no line');
    assert.match(two, /\[peixairada\] {3}two$/);
    assert.doesNotMatch(srv.logText(), /^\S* ?\[peixairada\] forged/m, 'no line of their making');
    assert.doesNotMatch(srv.logText(), /key=|tkn=|ticket=|\u202e/, 'no key, token or ticket, nor a control character');
    assert.ok(!srv.logText().includes(srv.key), "the board's key nowhere");

    const bare = await fetch(`${srv.url}api/page-error`, { method: 'POST', body: '{}' });

    assert.equal(bare.status, 401, 'keyed, as every route');
  } finally {
    await srv.stop();
  }
});
