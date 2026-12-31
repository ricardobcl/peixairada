// What an alert says of what it asks: a reply with a Yes shows the question that yes answers, however long the reply over
// it, and one that ends on none, its start.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines } from '../scripts/fixture.mjs';

const write = (chat, lines) => appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

/** Each chat's last alert, off the stream: its kind, its words, whether it has a Yes. */
async function alerts(srv) {
  const got = new Map();
  const reader = (await fetch(`${srv.url}events?key=${srv.key}`)).body.getReader();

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
        const alert = match && JSON.parse(match[1]);

        if (alert) got.set(alert.sessionId, [alert.kind, alert.snippet, !!alert.yes]);
      }
    }
  })().catch(() => {}); // the stream's end, as the test's

  return {
    of: chat => waitFor(() => got.get(chat.id), { what: `the alert of ${chat.title}` }),
    stop: () => reader.cancel().catch(() => {}), // its server may be gone first
  };
}

test('a reply with a Yes shows its question', { timeout: 30_000 }, async () => {
  const dir = tmpDir('peix-fx-');
  const cwd = tmpDir('peix-alert-');
  const long = 'Nothing reads the old table any more. '.repeat(20);

  const {
    chats: [asks, reports],
  } = makeFixture(
    dir,
    ['It asks', 'It reports'].map(title => ({ cwd, title, prompt: 'go', reply: 'On it.' })),
  );

  const srv = await startTestServer({ claudeDir: dir });
  const said = await alerts(srv);
  const says = (chat, text) => write(chat, replyLines({ id: chat.id, cwd, text, at: new Date() }));

  try {
    says(asks, `${long}\n\nWant me to drop it in production?`);
    assert.deepEqual(await said.of(asks), ['reply', 'Want me to drop it in production?', true]);

    says(reports, long);
    const [kind, snippet, yes] = await said.of(reports);

    assert.match(snippet, /^Nothing reads the old table any more\./);
    assert.deepEqual([kind, yes], ['reply', false]);
  } finally {
    await said.stop();
    await srv.stop();
  }
});
