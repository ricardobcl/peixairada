// A chat's icon and colour (2026-12-11, round XXXIV; server/looks.mjs). Its own, set on the board (PUT
// /api/sessions/:id/look): a colour #rrggbb, an icon one emoji whole — joiners, skin tone and all — or one character,
// never a control or bidi mark; an icon '' is none on purpose, null lets go; each key leaves the other; both kept over a
// restart. An emoji at a title's start is its icon, off the title. Settings' Icons from titles (PUT /api/auto-icons)
// gives the rest the one their title's words call for, the words GET …/look lists. Claude Code's /color (an
// `agent-color` line) is `promptColor`. The icon starts the chat's alerts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines } from '../scripts/fixture.mjs';

const call = (srv, method, path, body) =>
  srv.api(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const summaryOf = async (srv, id) => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);

const lookOf = async (srv, id) => {
  const chat = await summaryOf(srv, id);

  return { color: chat.color, icon: chat.icon, iconFrom: chat.iconFrom, title: chat.title };
};

/** The `alert` events of the stream, once its snapshot is in. */
async function alerts(url, key) {
  const res = await fetch(`${url}events?key=${key}`);

  assert.ok(res.ok, `the event stream: ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const got = [];
  const { promise: snapshot, resolve } = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

  (async () => {
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) break;
      buf += dec.decode(value, { stream: true });
      let index;

      while ((index = buf.indexOf('\n\n')) >= 0) {
        const match = /^event: (\w+)\ndata: (.*)$/s.exec(buf.slice(0, index));

        buf = buf.slice(index + 2);
        if (match?.[1] === 'snapshot') resolve();
        if (match?.[1] === 'alert') got.push(JSON.parse(match[2]));
      }
    }
  })().catch(() => {}); // cancelled at the end: nothing more to read

  await snapshot;
  return { got, stop: () => reader.cancel().catch(() => {}) };
}

test(
  "a chat's own colour and icon: what the route answers is what the summary and the state file say",
  { timeout: 60_000 },
  async () => {
    const fx = makeFixture(tmpDir('peix-fx-'), [
      { cwd: '/Users/test/widgets', title: 'One', prompt: 'go', reply: 'went' },
      { cwd: '/Users/test/widgets', title: 'Two', prompt: 'go', reply: 'went' },
    ]);

    const [id, other] = fx.chats.map(chat => chat.id);
    const srv = await startTestServer({ claudeDir: fx.dir });
    const state = () => JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8'));

    try {
      assert.deepEqual(await lookOf(srv, id), { color: null, icon: null, iconFrom: null, title: 'One' });

      assert.deepEqual((await call(srv, 'PUT', `api/sessions/${id}/look`, { color: ' #2F7FD8 ' })).body, {
        ok: true,
        color: '#2f7fd8',
        icon: null,
        iconFrom: null,
        title: 'One',
      });

      const coder = '👩🏽‍💻';

      assert.deepEqual(
        (await call(srv, 'PUT', `api/sessions/${id}/look`, { icon: `${coder}🔥 and more` })).body,
        { ok: true, color: '#2f7fd8', icon: coder, iconFrom: 'own', title: 'One' },
        'the first emoji whole, the colour standing',
      );

      assert.deepEqual(await lookOf(srv, id), { color: '#2f7fd8', icon: coder, iconFrom: 'own', title: 'One' });

      assert.deepEqual(
        await lookOf(srv, other),
        { color: null, icon: null, iconFrom: null, title: 'Two' },
        'that chat alone',
      );

      assert.deepEqual(state().chatLooks, { [id]: { color: '#2f7fd8', icon: coder } });

      for (const [body, error] of [
        [{ color: 'blue' }, 'a colour is #rrggbb'],
        [{ color: '#12345' }, 'a colour is #rrggbb'],
        [{ color: 7 }, 'a colour is #rrggbb'],
        [{ icon: '‮' }, 'an icon is one emoji or character'],
        [{ icon: '\u0007x' }, 'an icon is one emoji or character'],
        [{ icon: 7 }, 'an icon is one emoji or character'],
      ]) {
        assert.deepEqual(await call(srv, 'PUT', `api/sessions/${id}/look`, body), {
          status: 400,
          ok: false,
          body: { error },
        });
      }

      assert.equal((await call(srv, 'PUT', 'api/sessions/nobody/look', { icon: '⭐' })).status, 404);
      assert.equal((await srv.api('api/sessions/nobody/look')).status, 404);
      await srv.restart();

      assert.deepEqual(
        await lookOf(srv, id),
        { color: '#2f7fd8', icon: coder, iconFrom: 'own', title: 'One' },
        'over a restart',
      );

      await call(srv, 'PUT', `api/sessions/${id}/look`, { color: '' });
      assert.equal((await lookOf(srv, id)).color, null, 'the colour off, the icon kept');
      await call(srv, 'PUT', `api/sessions/${id}/look`, { icon: '' });
      assert.deepEqual(await lookOf(srv, id), { color: null, icon: null, iconFrom: 'none', title: 'One' }, 'No icon');
      assert.deepEqual(state().chatLooks, { [id]: { icon: '' } }, 'kept as none on purpose');
      await call(srv, 'PUT', `api/sessions/${id}/look`, { icon: null });
      assert.deepEqual(state().chatLooks, {}, 'let go: nothing left, nothing kept');
    } finally {
      await srv.stop();
    }
  },
);

test(
  "a title's own emoji, Icons from titles, and No icon over both; the title's words; /color",
  { timeout: 60_000 },
  async () => {
    const fx = makeFixture(tmpDir('peix-fx-'), [
      { cwd: '/Users/test/widgets', title: 'Fix the login bug', prompt: 'go', reply: 'went' },
      {
        cwd: '/Users/test/widgets',
        title: 'Plain words here',
        prompt: 'go',
        reply: 'went',
        lines: id => [{ type: 'agent-color', agentColor: 'purple', sessionId: id }],
      },
      {
        cwd: '/Users/test/widgets',
        title: 'Shades',
        prompt: 'go',
        reply: 'went',
        lines: id => [
          { type: 'agent-color', agentColor: 'red', sessionId: id },
          { type: 'agent-color', agentColor: 'default', sessionId: id },
        ],
      },
    ]);

    const [fix, plain, shades] = fx.chats.map(chat => chat.id);
    const srv = await startTestServer({ claudeDir: fx.dir });

    try {
      assert.deepEqual((await srv.api(`api/sessions/${fix}/look`)).body, { hints: ['🩹', '🔑', '🐛'] });
      assert.deepEqual((await srv.api(`api/sessions/${plain}/look`)).body, { hints: [] });

      assert.equal((await summaryOf(srv, plain)).promptColor, 'purple', "Claude Code's /color");
      assert.equal((await summaryOf(srv, shades)).promptColor, null, '/color default lets it go');
      assert.equal((await summaryOf(srv, fix)).promptColor, null);

      const renamed = await call(srv, 'PUT', `api/sessions/${plain}/title`, { title: '🐛 Login loop' });

      assert.deepEqual(
        [renamed.body.title, renamed.body.icon, renamed.body.iconFrom, renamed.body.boardTitle],
        ['Login loop', '🐛', 'title', '🐛 Login loop'],
        "the title's emoji is its icon, off the title; the board keeps the title as typed",
      );

      await call(srv, 'PUT', `api/sessions/${plain}/title`, { title: '🐛' });

      assert.deepEqual(
        await lookOf(srv, plain),
        { color: null, icon: null, iconFrom: null, title: '🐛' },
        'an emoji alone stays the title',
      );

      await call(srv, 'PUT', `api/sessions/${plain}/title`, { title: '🐛 Login loop' });

      assert.equal((await lookOf(srv, fix)).icon, null, 'Icons from titles is off at first');
      assert.equal((await srv.api('api/sessions')).body.autoIcons, false);
      assert.equal((await call(srv, 'PUT', 'api/auto-icons', { on: 'yes' })).status, 400);
      assert.deepEqual((await call(srv, 'PUT', 'api/auto-icons', { on: true })).body, { ok: true, on: true });
      assert.equal((await srv.api('api/sessions')).body.autoIcons, true);

      assert.deepEqual(await lookOf(srv, fix), {
        color: null,
        icon: '🩹',
        iconFrom: 'auto',
        title: 'Fix the login bug',
      });

      assert.deepEqual((await lookOf(srv, plain)).iconFrom, 'title', "the title's own beats Icons from titles");
      await srv.restart();
      assert.equal((await lookOf(srv, fix)).iconFrom, 'auto', 'the switch over a restart');

      await call(srv, 'PUT', `api/sessions/${fix}/look`, { icon: '' });
      await call(srv, 'PUT', `api/sessions/${plain}/look`, { icon: '' });

      assert.deepEqual(await lookOf(srv, fix), {
        color: null,
        icon: null,
        iconFrom: 'none',
        title: 'Fix the login bug',
      });

      assert.deepEqual(
        await lookOf(srv, plain),
        { color: null, icon: null, iconFrom: 'none', title: '🐛 Login loop' },
        'No icon: the title as written',
      );
    } finally {
      await srv.stop();
    }
  },
);

test("a chat's icon starts its alerts' title", { timeout: 30_000 }, async () => {
  const fx = makeFixture(tmpDir('peix-fx-'), [
    { cwd: '/Users/test/widgets', title: 'Ship it', prompt: 'go', reply: 'went' },
  ]);

  const chat = fx.chats[0];
  const srv = await startTestServer({ claudeDir: fx.dir });
  let feed;

  try {
    await call(srv, 'PUT', `api/sessions/${chat.id}/look`, { icon: '🚀' });
    feed = await alerts(srv.url, srv.key);

    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd: chat.cwd, text: 'shipped', at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

    await waitFor(() => feed.got.length === 1, { what: "the chat's alert" });
    assert.equal(feed.got[0].title, '🚀 Ship it');
  } finally {
    feed?.stop();
    await srv.stop();
  }
});
