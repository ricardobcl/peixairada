// A link pasted on the list (2026-12-24, server/paste.mjs): which links are one; a PR's into the chat it lives on, typed
// or resumed, with your words before it, else a new chat in its checkout; a thread's to the chat you gave it to, not to
// one that only listed it, and a new thread's to that channel's last folder; nothing begun before its time, nor after an
// Undo; what could not go said, and tried again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { takenInLine } from '../scripts/fixture.mjs';
import { git } from '../scripts/pr-desk.mjs';

const { linkIn } = await import('../server.mjs');

const PR = 'https://github.com/acme/widgets/pull/12';
const THREAD = 'https://acme.slack.com/archives/C0RATES01/p1797334385083489';

test('which pasted words are a link of the board’s to send', () => {
  assert.equal(linkIn(`  ${PR}/files#diff-1 `).url, PR);
  assert.equal(linkIn('https://GitHub.com/Acme/Widgets/pull/12')?.url ?? PR, PR);
  assert.equal(linkIn(PR).label, 'widgets#12');
  assert.deepEqual(linkIn(THREAD).stamps, ['1797334385083489']);

  assert.deepEqual(
    linkIn(THREAD.replace('acme.', 'acme.enterprise.')).stamps,
    ['1797334385083489'],
    'a workspace’s other form',
  );

  assert.deepEqual(linkIn(`${THREAD}?thread_ts=1797330000.000100&cid=C0RATES01`).stamps, [
    '1797334385083489',
    '1797330000000100',
  ]);

  for (const none of ['', 'review', `see ${PR}`, `${PR}\n${PR}`, 'https://github.com/acme/widgets', '/pull/12', null]) {
    assert.equal(linkIn(none), null, String(none));
  }
});

test('where a link goes, and that nothing goes before its time', async () => {
  const root = realpathSync(tmpDir('peix-paste-'));
  const claude = join(root, 'claude');
  const widgets = join(root, 'widgets');
  const gadgets = join(root, 'gadgets');
  const projects = join(claude, 'projects', 'p');

  for (const dir of [widgets, gadgets, projects]) mkdirSync(dir, { recursive: true });
  git(widgets, 'init', '-q');
  git(widgets, 'remote', 'add', 'origin', 'https://github.com/acme/widgets.git');

  const at = min => new Date(Date.now() - min * 60_000).toISOString();

  const chat = (id, cwd, min, ...lines) =>
    writeFileSync(
      join(projects, `${id}.jsonl`),
      `${lines
        .map((line, index) =>
          JSON.stringify({
            ...line,
            uuid: `${id}-${index}`,
            sessionId: id,
            cwd,
            timestamp: at(min),
            isSidechain: false,
          }),
        )
        .join('\n')}\n`,
    );

  const you = text => ({ type: 'user', message: { role: 'user', content: text } });

  const claudeSays = text => ({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' },
  });

  chat(
    '11111111-aaaa-4aaa-8aaa-000000000001',
    gadgets,
    60,
    you('what is new?'),
    takenInLine({ id: '11111111-aaaa-4aaa-8aaa-000000000001', cwd: gadgets, text: `check ${THREAD}` }), // given while it worked
    claudeSays('A draft is ready.'),
  );

  chat('11111111-aaaa-4aaa-8aaa-000000000002', widgets, 5, you('what is new on Slack?'), claudeSays(`This: ${THREAD}`));

  const srv = await startTestServer({
    claudeDir: claude,
    fake: true,
    env: { PASTE_HOLD_MS: '700' },
  });

  const paste = text => srv.post('api/paste', { text, cwd: '' });
  const line = async () => (await srv.api('api/loops')).body.outbox;
  const chats = async () => (await srv.api('api/sessions')).body.sessions;

  try {
    await waitFor(async () => (await chats()).length === 2, { what: 'both chats' });
    assert.equal((await paste('good morning')).status, 400);

    // the thread: to the chat you gave it to, though another named it since
    const sent = await paste(THREAD);

    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    let [out] = await line();

    assert.deepEqual(
      [out.paste, out.words, out.to],
      ['slack', 'check, and draft a reply', '11111111-aaaa-4aaa-8aaa-000000000001'],
    );

    assert.equal((await paste(THREAD)).status, 409, 'once');
    assert.equal((await srv.post(`api/outbox/${out.id}/stop`, {})).status, 200);
    await sleep(900);
    assert.deepEqual(await line(), []);

    assert.equal(
      (await chats()).some(one => one.alive),
      false,
      'undone, nothing began',
    );

    // another thread of that channel: a new chat, in that channel's folder
    await paste('https://acme.slack.com/archives/C0RATES01/p1797999999000100');
    [out] = await line();
    assert.deepEqual([out.to, out.cwd], [null, gadgets]);
    await srv.post(`api/outbox/${out.id}/stop`, {});

    // a PR no chat has: a new one in its checkout, begun with your word for it
    await srv.api('api/auto', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paste: { pr: 'review, high effort' } }),
    });

    await paste(PR);
    [out] = await line();
    assert.deepEqual([out.words, out.to, out.cwd], ['review, high effort', null, widgets]);
    assert.equal((await chats()).length, 2);

    const begun = await waitFor(async () => (await chats()).find(one => one.alive), { what: 'a new chat' });

    assert.equal(begun.cwd, widgets);
    assert.deepEqual(await line(), []);

    await waitFor(
      async () => (await chats()).find(one => one.id === begun.id)?.lastPrompt === 'review, high effort widgets#12',
      {
        what: 'its first words',
      },
    );

    // …and again: into that chat, typed
    await waitFor(
      async () => (await chats()).find(one => one.id === begun.id)?.prs?.some(pr => pr.url === PR && pr.home),
      {
        what: 'the PR on it',
      },
    );

    await paste(PR);
    [out] = await line();
    assert.equal(out.to, begun.id);
    assert.equal((await srv.post(`api/outbox/${out.id}/send`, {})).status, 200);
    assert.equal((await chats()).length, 3, 'no other chat');
  } finally {
    await srv.stop();
  }
});
