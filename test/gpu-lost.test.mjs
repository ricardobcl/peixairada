// A drawer's GPU context let go (2026-12-13, term-gpu.js): the page says so through POST /api/gpu-lost, and the server's
// log has one line for it — given back, or given up on and tried again or not. The drawer by its id and nothing else the
// body brings: a body of anything else is still a line, and never a key, a token or a second line of its making.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, waitFor } from '../lib/testserver.mjs';

test('a GPU context let go is a line in the log', { timeout: 60_000 }, async () => {
  const srv = await startTestServer();

  try {
    const lines = () =>
      srv
        .logText()
        .split('\n')
        .filter(line => line.includes('the GPU let go'));

    const say = body => srv.post('api/gpu-lost', body);

    assert.deepEqual((await say({ term: 'abc-123', kind: 'claude', back: 812 })).body, { ok: true });
    assert.equal((await say({ term: 'abc-123', kind: 'shell', losses: 2, again: 30_000 })).status, 200);
    assert.equal((await say({ term: 'abc-123', kind: 'claude', losses: 3, again: 0 })).status, 200);

    assert.equal(
      (await say({ term: 'x key=secret\n[peixairada] forged', kind: 'tkn=1', losses: 'many', back: -5 })).status,
      200,
    );

    await waitFor(() => lines().length >= 4, { what: 'four lines in the log' });
    const [back, again, done, odd] = lines();

    assert.match(back, /drawer abc-123 \(claude\): the GPU let go of its context, given back after 812 ms$/);

    assert.match(
      again,
      /drawer abc-123 \(zsh\): the GPU let go of its context for good \(loss 2\): as text, tried again at an attach from 30 s on$/,
    );

    assert.match(done, /drawer abc-123 \(claude\): .* for good \(loss 3\): as text until the board is opened again$/);
    assert.match(odd, /drawer \? \(claude\): the GPU let go of its context for good \(loss \?\)/);
    assert.doesNotMatch(srv.logText(), /key=|tkn=|forged/, 'nothing of the body but what is checked');

    const bare = await fetch(`${srv.url}api/gpu-lost`, { method: 'POST', body: '{}' });

    assert.equal(bare.status, 401, 'keyed, as every route');
  } finally {
    await srv.stop();
  }
});
