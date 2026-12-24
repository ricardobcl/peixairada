// The replies that only report, in one banner (2026-12-24, server/gather.mjs). Off, each rings as it comes. On, it goes out
// quiet and a banner says them together a while after the first, less those read or gone on with since; a question and a
// turn that failed ring at once. Switched off, what was unsaid is said then.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { apiErrorLines, makeFixture, replyLines } from '../scripts/fixture.mjs';

const { gatheredSaid } = await import('../server.mjs');

test('the banner’s words', () => {
  const names = ['Refunds', 'Ledger', 'Fees', 'Limits', 'Cards'];
  const held = names.map(name => ({ at: '', name, project: 'widgets', snippet: `${name} done.` }));

  assert.deepEqual(gatheredSaid(held), {
    heading: '5 chats finished',
    title: 'None of them asks you anything.',
    snippet: 'Refunds · Ledger · Fees and 2 more',
  });

  assert.equal(gatheredSaid(held.slice(0, 2)).snippet, 'Refunds · Ledger');

  assert.deepEqual(gatheredSaid(held.slice(0, 1)), {
    heading: 'Claude replied · widgets',
    title: 'Refunds',
    snippet: 'Refunds done.',
  });
});

test('replies that ask nothing are said together', { timeout: 50_000 }, async () => {
  const dir = tmpDir('peix-gather-');
  const cwd = tmpDir('peix-gather-cwd-');
  const claudeDir = join(dir, 'claude');

  const { chats } = makeFixture(
    claudeDir,
    ['One', 'Two', 'Three', 'Four'].map(title => ({ cwd, title, prompt: `do ${title}`, reply: 'On it.' })),
  );

  const srv = await startTestServer({ claudeDir, env: { GATHER_MS: '2500' } });
  const got = [];
  const stream = await fetch(`${srv.url}events?key=${srv.key}`);
  const reader = stream.body.getReader();

  void (async () => {
    const dec = new TextDecoder();
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) return;
      const parts = (buf + dec.decode(value, { stream: true })).split('\n\n');

      buf = parts.pop();

      for (const part of parts) {
        const match = /^event: alert\ndata: (.*)$/s.exec(part);

        if (match) got.push(JSON.parse(match[1]));
      }
    }
  })().catch(() => {}); // the stream's end, as the test's

  const write = (chat, lines) => appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

  const says = (chat, text) => write(chat, replyLines({ id: chat.id, cwd, text, at: new Date() }));

  const next = async (count, what) => {
    await waitFor(() => got.length >= count, { what });
    return got.at(-1);
  };

  const turn = async gather => {
    const { status, body } = await srv.api('api/notifications', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gather }),
    });

    assert.deepEqual([status, body.on, body.gather], [200, true, gather]);
  };

  try {
    const [one, two, three, four] = chats;

    says(one, 'Done with it.');
    assert.equal((await next(1, 'as ever')).quiet, false);

    await turn(true);
    says(one, 'Done with the next.');
    assert.equal((await next(2, 'one, quiet')).quiet, true);
    says(two, 'The tests pass.');
    says(three, 'Pushed.');
    await next(4, 'three, quiet');
    says(four, 'It is ready.\n\nShould I open the PR?');
    const asks = await next(5, 'a question');

    assert.deepEqual([asks.sessionId, asks.quiet], [four.id, false], 'rings at once');
    assert.equal((await srv.post(`api/sessions/${three.id}/seen`, {})).status, 200);
    const both = await next(6, 'the banner');

    assert.deepEqual(
      [both.kind, both.heading, both.snippet, both.chat, both.quiet],
      ['gathered', '2 chats finished', 'One · Two', null, false],
      'less the one read',
    );

    // a turn that failed
    write(one, apiErrorLines({ id: one.id, cwd, text: 'API Error: 529 Overloaded' }));
    assert.equal((await next(7, 'an error')).quiet, false);

    // read, all of them: no banner
    says(two, 'And the docs.');
    await next(8, 'quiet again');
    await srv.post(`api/sessions/${two.id}/seen`, {});
    await sleep(3000);
    assert.equal(got.length, 8);

    // switched off with one unsaid
    says(three, 'Merged by ana.');
    await next(9, 'quiet');
    await turn(false);
    const last = await next(10, 'said then');

    assert.deepEqual(
      [last.kind, last.title, last.chat, last.snippet],
      ['gathered', 'Three', three.id, 'Merged by ana.'],
    );

    says(three, 'And the branch is gone.');
    assert.deepEqual([(await next(11, 'as ever again')).kind, got[10].quiet], ['reply', false]);
  } finally {
    await reader.cancel().catch(() => {}); // closed already
    await srv.stop();
  }
});
