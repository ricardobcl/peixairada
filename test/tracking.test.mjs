// What the board tracks of your usage (2026-12-01): every kind off until you turn it on — nothing counted, nothing
// kept, the transcripts there all the same. Turned on, the counts come from what is on disk; a reply's model and folder
// and a chat's name each only while their own switch is on; the choice kept in the state file; a switch turned off
// deletes what it kept (2026-12-01); Forget empties it all.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const CHAT = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const now = Date.now();

const reply = (minutes, id, output) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: new Date(now - minutes * 60_000).toISOString(),
    cwd: '/tmp/b',
    sessionId: CHAT,
    message: {
      id,
      role: 'assistant',
      model: 'claude-opus-5',
      content: [{ type: 'text', text: 'ok' }],
      usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3, output_tokens: output },
    },
  });

test('off by default; turned on, counted from the transcripts; each detail only with its switch; forgotten', async () => {
  const claudeDir = tmpDir('peix-track-');
  const slug = join(claudeDir, 'projects', '-tmp-b');
  const main = join(slug, `${CHAT}.jsonl`);

  mkdirSync(slug, { recursive: true });
  writeFileSync(main, `${reply(30, 'r1', 10)}\n`);

  const dir = tmpDir('peix-track-state-');
  let srv = await startTestServer({ claudeDir, dir, keep: true });

  const put = body =>
    srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const rows = () => {
    const db = new DatabaseSync(join(dir, 'board.db'), { readOnly: true });

    try {
      return {
        replies: db
          .prepare('SELECT id, model, cwd FROM replies ORDER BY id')
          .all()
          .map(row => ({ ...row })),
        chats: db.prepare('SELECT COUNT(*) AS n FROM chats').get().n,
        about: db
          .prepare('SELECT title, dir FROM chats')
          .all()
          .map(row => ({ ...row })),
      };
    } finally {
      db.close();
    }
  };

  try {
    const first = (await srv.api('api/tracking')).body;

    assert.deepEqual(
      first.tracking,
      { usage: false, tokens: false, names: false, projects: false, model: false, cwd: false },
      'all off',
    );

    assert.deepEqual(first.kept, { points: 0, replies: 0, chats: 0 });

    const off = (await srv.api('api/tokens')).body;

    assert.equal(off.ready, false);
    assert.match(off.off, /not tracked/);
    assert.deepEqual(off.chats, {});
    assert.equal((await put({ tokens: 'yes' })).status, 400, 'a switch is true or false');

    // tokens alone: counted, and nothing of the details
    assert.equal((await put({ tokens: true })).status, 200);

    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 10, { what: 'the counts' });

    assert.deepEqual(
      rows(),
      { replies: [{ id: 'r1', model: null, cwd: null }], chats: 0, about: [] },
      'no model, folder or name',
    );

    // the details on: the next reply carries them, and the chat gets its name and project
    await put({ names: true, projects: true, model: true, cwd: true });
    appendFileSync(main, `${reply(1, 'r2', 20)}\n`);
    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 30, { what: 'the next reply' });
    await waitFor(() => rows().chats === 1, { what: 'the chat kept' });

    assert.deepEqual(rows().replies, [
      { id: 'r1', model: null, cwd: null },
      { id: 'r2', model: 'claude-opus-5', cwd: '/tmp/b' },
    ]);

    // how often to ask (2026-12-01): 2 minutes at first; one of the choices, else refused
    assert.equal(first.poll, 2);
    assert.equal((await put({ poll: 7 })).status, 400, 'not one of the choices');
    assert.equal((await put({ poll: '5' })).status, 400, 'minutes, a number');
    assert.equal((await put({ poll: 5 })).body.poll, 5);

    // the choice outlives a restart
    await srv.stop();
    srv = await startTestServer({ claudeDir, dir, keep: true });

    assert.deepEqual((await srv.api('api/tracking')).body.tracking, {
      usage: false,
      tokens: true,
      names: true,
      projects: true,
      model: true,
      cwd: true,
    });

    // a state file from before the split (2026-12-01): its one `chats` switch is both
    await srv.stop();
    const stateFile = join(dir, 'state.json');
    const saved = JSON.parse(readFileSync(stateFile, 'utf8'));
    const { names, projects, ...others } = saved.tracking;

    assert.deepEqual([names, projects], [true, true], 'saved as two');
    writeFileSync(stateFile, JSON.stringify({ ...saved, tracking: { ...others, chats: true } }));
    srv = await startTestServer({ claudeDir, dir, keep: true });
    const migrated = (await srv.api('api/tracking')).body.tracking;

    assert.deepEqual(
      [migrated.names, migrated.projects, 'chats' in migrated],
      [true, true, false],
      'the one switch is both',
    );

    assert.equal((await srv.api('api/tracking')).body.poll, 5, 'the interval too');

    // a switch turned off deletes what it kept (2026-12-01): a detail its own, the rest untouched
    await put({ model: false });

    assert.deepEqual(
      rows().replies,
      [
        { id: 'r1', model: null, cwd: null },
        { id: 'r2', model: null, cwd: '/tmp/b' },
      ],
      'the model off: no model kept, the folder still',
    );

    await put({ cwd: false });

    assert.deepEqual(
      rows().replies.map(row => row.cwd),
      [null, null],
      'the folder off: none kept',
    );

    // a chat's name and its project, a switch each (2026-12-01): one off empties its own, both off the row goes
    const [chat] = rows().about;

    assert.ok(chat?.title && chat?.dir, `the chat kept with its name and project: ${JSON.stringify(chat)}`);
    await put({ names: false });
    assert.deepEqual(rows().about, [{ title: null, dir: chat.dir }], 'names off: its name gone, its project kept');
    await put({ names: true, projects: false });
    await waitFor(() => rows().about[0]?.title === chat.title, { what: 'its name noted again' });
    assert.deepEqual(rows().about, [{ title: chat.title, dir: null }], 'projects off: its project gone, its name kept');
    await put({ names: false });
    assert.equal(rows().chats, 0, 'both off: no row left');
    assert.equal(rows().replies.length, 2, 'the replies still counted');

    // the plan usage's points: one kept, then its switch off
    const write = new DatabaseSync(join(dir, 'board.db'));

    try {
      write
        .prepare('INSERT INTO usage_samples (window, resets_at, at, percent, joined) VALUES (?, ?, ?, ?, ?)')
        .run('seven_day', now + 86_400_000, now, 12.5, 0);
    } finally {
      write.close();
    }

    await put({ usage: true });
    assert.equal((await srv.api('api/tracking')).body.kept.points, 1, 'a usage point kept');
    assert.equal((await put({ usage: false })).body.kept.points, 0, 'plan usage off: its points deleted');

    // the tokens off: every reply, chat and read position deleted; on again, counted again from the transcripts
    assert.deepEqual(
      (await put({ tokens: false })).body.kept,
      { points: 0, replies: 0, chats: 0 },
      'tokens off: all gone',
    );

    assert.deepEqual(rows(), { replies: [], chats: 0, about: [] });
    await put({ tokens: true });
    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 30, { what: 'counted again' });

    // forgotten: nothing kept — and, tracked still, the transcripts read again from their start
    await put({ tokens: false });
    const forgot = (await srv.post('api/tracking/forget', {})).body;

    assert.deepEqual(forgot.kept, { points: 0, replies: 0, chats: 0 });
    assert.deepEqual((await srv.api('api/tokens')).body.chats, {});
  } finally {
    await srv.stop();
  }
});
