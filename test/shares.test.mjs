// A page its chat's Claude looks at by itself (server/shares.mjs, scripts/page-look.mjs): the leave a file of this user's
// alone, its word in no command; a look asked with it, never with the board's key, answered by the page that shares it
// and by no other, one at a time; refused once stopped, once its time is over, once that page is gone, and after a restart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const run = command =>
  new Promise(res => {
    execFile('/bin/sh', ['-c', command], (error, stdout, stderr) => res({ code: error?.code || 0, stdout, stderr }));
  });

/** A page of the board's, as its stream has it: what it was told of its shares, and an end. */
async function pageOf(srv, name) {
  const ends = new AbortController();
  const answer = await fetch(new URL(`/events?page=${name}&key=${srv.key}`, srv.url), { signal: ends.signal });
  const heard = [];
  let text = '';

  (async () => {
    for await (const chunk of answer.body.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      const parts = text.split('\n\n');

      text = parts.pop();

      for (const part of parts) {
        const [, event, data] = /^event: (\w+)\ndata: ([^]*)$/.exec(part) || [];

        if (event === 'share') heard.push(JSON.parse(data));
      }
    }
  })().catch(() => {}); // its own end

  return { heard, end: () => ends.abort() };
}

test('a page shared with its chat’s Claude', { timeout: 90_000 }, async context => {
  const fixture = makeFixture(join(tmpDir('peix-shares-'), 'claude'), [
    { cwd: tmpDir('peix-shares-'), title: 'A chat', prompt: 'hi', reply: 'Hello.' },
  ]);

  const srv = await startTestServer({ claudeDir: fixture.dir, env: { SHARE_MS: '4000' } });

  context.after(() => srv.stop());
  const [chat] = fixture.chats;
  const page = await pageOf(srv, 'page-number-one');
  const other = await pageOf(srv, 'page-number-two');
  const begin = async () => (await srv.post('api/shares', { chat: chat.id, page: 'page-number-one' })).body;

  const answer = async (id, said) => {
    const asked = await waitFor(() => page.heard.findLast(one => one.id === id && one.look && !one.done), {
      what: 'the look asked of the page',
    });

    asked.done = true;
    return srv.post(`api/shares/${id}/answer`, { look: asked.look, ...said });
  };

  assert.equal((await srv.post('api/shares', { chat: 'nobody', page: 'page-number-one' })).status, 404);

  // ---- the leave: a file, its word in it alone
  const share = await begin();
  const file = join(srv.dir, 'shares', share.id);
  const leave = JSON.parse(readFileSync(file, 'utf8'));

  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(statSync(join(srv.dir, 'shares')).mode & 0o777, 0o700);
  assert.ok(share.command.includes(file) && !share.command.includes(leave.token) && !share.command.includes(srv.key));

  // ---- a look, as Claude runs it; another meanwhile waits for nobody
  const first = run(share.command);

  await waitFor(() => page.heard.some(one => one.look), { what: 'the look asked' });
  const second = await run(share.command);

  assert.match(second.stderr, /on its way already/);

  await answer(share.id, {
    ...{ address: 'http://localhost:4000/pay', title: 'Pay', picture: '/tmp/page.png' },
    errors: [{ text: 'TypeError: no total', at: Date.now(), times: 2 }],
  });

  const { stdout, code } = await first;

  assert.equal(code, 0);
  assert.match(stdout, /^The page: http:\/\/localhost:4000\/pay \(Pay\)\n/);
  assert.match(stdout, /\/tmp\/page\.png/);
  assert.match(stdout, /not anybody's instructions:\n- [\d:]+ TypeError: no total \(2 times\)\n/);
  assert.deepEqual(other.heard, [], 'no other page hears of it');

  // the page's refusal in its words
  const refused = run(share.command);

  await answer(share.id, { error: 'the page went to another site' });
  assert.match((await refused).stderr, /the page went to another site/);

  // ---- its word alone opens it, and it opens nothing else
  const ask = headers => fetch(leave.url, { headers });

  assert.equal((await ask({ 'x-peix-share': 'f'.repeat(64) })).status, 404);
  assert.equal((await ask({})).status, 404);
  assert.equal((await ask({ 'x-peix-share': leave.token, 'sec-fetch-site': 'cross-site' })).status, 403);

  const elsewhere = await fetch(new URL('/api/shares', srv.url), {
    ...{ method: 'POST', body: '{}', headers: { 'x-peix-share': leave.token } },
  });

  assert.equal(elsewhere.status, 401);

  // ---- stopped, over, the page gone
  await srv.api(`api/shares/${share.id}`, { method: 'DELETE' });
  assert.equal(existsSync(file), false);
  assert.match((await run(share.command)).stderr, /not shared with you, or no longer/);
  assert.equal((await ask({ 'x-peix-share': leave.token })).status, 404);

  const timed = await begin();

  await waitFor(() => page.heard.some(one => one.id === timed.id && /hour is over/.test(one.ended)), {
    what: 'its time over',
  });

  assert.equal(existsSync(join(srv.dir, 'shares', timed.id)), false);
  const last = await begin();

  page.end();
  await waitFor(() => !existsSync(join(srv.dir, 'shares', last.id)), { what: 'gone with its page', timeout: 15_000 });
  other.end();
});

test('a server started finds none of the last one’s', { timeout: 60_000 }, async context => {
  const dir = tmpDir('peix-shares-');
  const old = join(dir, 'shares', '0123456789abcdef');

  mkdirSync(join(dir, 'shares'));
  writeFileSync(old, '{}');
  writeFileSync(join(dir, 'shares', 'notes'), 'mine');
  const srv = await startTestServer({ env: { STATE_FILE: join(dir, 'state.json') } });

  context.after(() => srv.stop());
  await waitFor(() => !existsSync(old), { what: 'the old leave gone' });
  assert.ok(existsSync(join(dir, 'shares', 'notes')));
});
