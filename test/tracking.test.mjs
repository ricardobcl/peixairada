// What the board tracks of your usage (2026-12-01): every kind off until you turn it on — nothing counted, nothing
// kept, the transcripts there all the same. Turned on, the counts come from what is on disk; a chat's name and its
// project each only while their own switch is on; the choice kept in the state file; a switch turned off deletes what
// it kept (2026-12-01); Forget empties it all. No reply's folder; its model a switch again, turned on filled in for
// the replies kept already (2026-12-01).
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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

  writeFileSync(
    main,
    `${reply(30, 'r1', 10)}\n${JSON.stringify({ type: 'ai-title', sessionId: CHAT, aiTitle: 'Tracking test' })}\n`,
  );

  const dir = tmpDir('peix-track-state-');
  let srv = await startTestServer({ claudeDir, dir, keep: true });

  const put = body =>
    srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const rows = () => {
    const db = new DatabaseSync(join(dir, 'db', 'board.db'), { readOnly: true });

    try {
      return {
        replies: db
          .prepare('SELECT id FROM replies ORDER BY id')
          .all()
          .map(row => row.id),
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

  const models = () => {
    const db = new DatabaseSync(join(dir, 'db', 'board.db'), { readOnly: true });

    try {
      return Object.fromEntries(
        db
          .prepare('SELECT id, model FROM replies ORDER BY id')
          .all()
          .map(row => [row.id, row.model]),
      );
    } finally {
      db.close();
    }
  };

  // what the database's files hold, the WAL's too (2026-12-03): a deleted row is gone from the disk, not left free
  const onDisk = text =>
    ['board.db', 'board.db-wal'].some(name => {
      try {
        return readFileSync(join(dir, 'db', name)).includes(text);
      } catch {
        return false;
      }
    });

  const columns = () => {
    const db = new DatabaseSync(join(dir, 'db', 'board.db'), { readOnly: true });

    try {
      return db
        .prepare('SELECT name FROM pragma_table_info(?)')
        .all('replies')
        .map(row => row.name);
    } finally {
      db.close();
    }
  };

  try {
    const first = (await srv.api('api/tracking')).body;

    assert.deepEqual(
      first.tracking,
      { usage: false, tokens: false, names: false, projects: false, model: false, uses: false },
      'all off: six switches',
    );

    assert.deepEqual(first.kept, { points: 0, replies: 0, models: 0, chats: 0, names: 0, projects: 0, uses: 0 });

    // where it is kept (2026-12-01), for the pane to say and link: the file in db/ beside the state, its folder
    assert.deepEqual(
      first.db,
      { file: join(dir, 'db', 'board.db'), dir: join(dir, 'db'), shown: join(dir, 'db') },
      'no home in a test: the path as is',
    );

    assert.equal(statSync(join(dir, 'db')).mode & 0o777, 0o700, 'its folder made, this user’s alone');

    const off = (await srv.api('api/tokens')).body;

    assert.equal(off.ready, false);
    assert.match(off.off, /not tracked/);
    assert.deepEqual(off.chats, {});

    // a `since` held within the last year and not past now (2026-12-03)
    const held = async since => Date.parse((await srv.api(`api/tokens?since=${since}`)).body.since);

    assert.ok((await held(1)) >= Date.now() - 367 * 86_400_000, 'a year back at the most');
    assert.ok((await held(Date.now() + 86_400_000)) <= Date.now(), 'never ahead');
    assert.equal((await put({ tokens: 'yes' })).status, 400, 'a switch is true or false');
    assert.equal((await put({ cwd: true })).status, 400, "a reply's folder: no switch");

    // tokens alone: counted, and nothing of the details
    assert.equal((await put({ tokens: true })).status, 200);

    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 10, { what: 'the counts' });

    assert.deepEqual(rows(), { replies: ['r1'], chats: 0, about: [] }, 'no name or project');
    assert.equal(onDisk('-tmp-b'), false, 'nor its folder in the read positions (2026-12-03)');

    assert.deepEqual(
      columns(),
      ['id', 'chat', 'at', 'input', 'cache_write', 'cache_read', 'output', 'model'],
      'no folder column; the model back, its own step',
    );

    // a reply's model (2026-12-01): off, none kept; turned on, the reply kept already gets its own — the transcript read
    // again from its start, counted once all the same, the counts ready throughout
    assert.deepEqual(models(), { r1: null }, 'no model while its switch is off');
    assert.equal((await put({ model: true })).status, 200);
    assert.equal((await srv.api('api/tokens')).body.ready, true, 'the counts whole while the models are filled in');
    await waitFor(() => models().r1 === 'claude-opus-5', { what: "the kept reply's model" });
    assert.equal((await srv.api('api/tokens')).body.chats[CHAT][3], 10, 'read twice, counted once');
    assert.equal((await srv.api('api/tracking')).body.kept.models, 1);

    // a chat's name and project on: the chat gets its row
    await put({ names: true, projects: true });
    appendFileSync(main, `${reply(1, 'r2', 20)}\n`);
    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 30, { what: 'the next reply' });
    await waitFor(() => rows().chats === 1, { what: 'the chat kept' });

    assert.deepEqual(rows().replies, ['r1', 'r2']);
    assert.deepEqual(models(), { r1: 'claude-opus-5', r2: 'claude-opus-5' }, 'a new reply with its model');

    // how often to ask (2026-12-01): 2 minutes at first; one of the choices, else refused
    assert.equal(first.poll, 2);
    assert.equal((await put({ poll: 7 })).status, 400, 'not one of the choices');
    assert.equal((await put({ poll: 1 })).status, 400, 'two minutes at the least (2026-12-03)');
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
      uses: false,
    });

    assert.equal((await srv.api('api/tracking')).body.poll, 5, 'the interval too');

    // a chat's name and its project, a switch each (2026-12-01): one off empties its own, both off the row goes
    const [chat] = rows().about;

    assert.ok(chat?.title && chat?.dir, `the chat kept with its name and project: ${JSON.stringify(chat)}`);

    // the model off: every reply's model deleted, its counts and its chat's name and project kept
    const modelOff = (await put({ model: false })).body.kept;

    assert.deepEqual([modelOff.models, modelOff.replies], [0, 2], 'model off: the models gone, the counts kept');
    assert.deepEqual(models(), { r1: null, r2: null });
    assert.deepEqual(rows().about, [{ title: chat.title, dir: chat.dir }], "a chat's name and project untouched");

    // what each would delete, said before it does (2026-12-01): the page asks with these
    const keptNow = (await srv.api('api/tracking')).body.kept;

    assert.deepEqual([keptNow.names, keptNow.projects], [1, 1], 'a name and a project kept');
    const namesOff = (await put({ names: false })).body.kept;

    assert.deepEqual([namesOff.names, namesOff.projects], [0, 1], 'counted again: no name, the project');
    assert.deepEqual(rows().about, [{ title: null, dir: chat.dir }], 'names off: its name gone, its project kept');
    await put({ names: true, projects: false });
    await waitFor(() => rows().about[0]?.title === chat.title, { what: 'its name noted again' });
    assert.deepEqual(rows().about, [{ title: chat.title, dir: null }], 'projects off: its project gone, its name kept');
    await put({ names: false });
    assert.equal(rows().chats, 0, 'both off: no row left');
    assert.equal(onDisk(chat.title), false, 'its name off the disk too, the WAL checkpointed');
    assert.equal(rows().replies.length, 2, 'the replies still counted');

    // the plan usage's points: one kept, then its switch off
    const write = new DatabaseSync(join(dir, 'db', 'board.db'));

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

    // the tokens off: every reply, chat and read position deleted — its model, a chat's name and project with them;
    // on again, counted again from the transcripts
    await put({ names: true, projects: true, model: true });
    await waitFor(() => rows().about[0]?.title && rows().about[0]?.dir, { what: 'the chat noted again' });
    await waitFor(() => Object.values(models()).every(Boolean), { what: 'the models filled in again' });

    const tokensOff = (await put({ tokens: false })).body;

    assert.deepEqual(
      tokensOff.kept,
      { points: 0, replies: 0, models: 0, chats: 0, names: 0, projects: 0, uses: 0 },
      'tokens off: all gone, the models, names and projects too',
    );

    // and their switches off with them (2026-12-01): a detail asked for without the tokens stays off; on again, each
    // detail off till asked for
    const allOff = { usage: false, tokens: false, names: false, projects: false, model: false, uses: false };

    assert.deepEqual(tokensOff.tracking, allOff, 'the tokens off: names, projects and model off too');
    assert.equal(onDisk('claude-opus-5'), false, 'the models off the disk too');

    assert.deepEqual(rows(), { replies: [], chats: 0, about: [] });
    assert.equal((await put({ names: true })).body.tracking.names, false, 'a detail without the tokens: off');
    assert.deepEqual((await put({ tokens: true })).body.tracking, { ...allOff, tokens: true }, 'on again: details off');
    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 30, { what: 'counted again' });

    // forgotten: nothing kept — and, tracked still, the transcripts read again from their start
    await put({ tokens: false });
    const forgot = (await srv.post('api/tracking/forget', {})).body;

    assert.deepEqual(forgot.kept, { points: 0, replies: 0, models: 0, chats: 0, names: 0, projects: 0, uses: 0 });
    assert.deepEqual((await srv.api('api/tokens')).body.chats, {});

    // counted again, then a board stopped before its delete (2026-12-03): what its state file has off is deleted at the
    // next boot, a usage point too
    await put({ tokens: true, names: true });
    await waitFor(async () => (await srv.api('api/tokens')).body.chats[CHAT]?.[3] === 30, { what: 'counted again' });
    await waitFor(() => rows().chats === 1, { what: 'the chat kept' });

    // a state file with the details on and the tokens off (2026-12-01): read so, the details are off
    await srv.stop();
    const stateFile = join(dir, 'state.json');
    const later = JSON.parse(readFileSync(stateFile, 'utf8'));

    writeFileSync(
      stateFile,
      JSON.stringify({ ...later, tracking: { ...allOff, names: true, projects: true, model: true } }),
    );

    const left = new DatabaseSync(join(dir, 'db', 'board.db'));

    try {
      left
        .prepare('INSERT INTO usage_samples (window, resets_at, at, percent, joined) VALUES (?, ?, ?, ?, ?)')
        .run('seven_day', now + 86_400_000, now, 12.5, 0);
    } finally {
      left.close();
    }

    srv = await startTestServer({ claudeDir, dir, keep: true });
    assert.deepEqual((await srv.api('api/tracking')).body.tracking, allOff, 'no detail on without the tokens');

    assert.deepEqual(
      (await srv.api('api/tracking')).body.kept,
      { points: 0, replies: 0, models: 0, chats: 0, names: 0, projects: 0, uses: 0 },
      'what is off deleted at the boot',
    );

    assert.equal(onDisk(chat.title), false, 'and off the disk');
  } finally {
    await srv.stop();
  }
});

test('the plan is asked for at your yes: a new board waits for it, one from before the switch goes on', async context => {
  const srv = await startTestServer({ claudeDir: tmpDir('peix-plan-') });

  context.after(() => srv.stop());

  const put = plan =>
    srv.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plan }),
    });

  const planNow = async () => (await srv.api('api/tracking')).body.plan;

  assert.equal(await planNow(), false, 'a new board');
  await srv.restart();
  assert.equal(await planNow(), false, 'and still, started again');
  assert.equal((await put('yes')).status, 400);
  assert.equal((await put(true)).body.plan, true);
  await srv.restart();
  assert.equal(await planNow(), true, 'your yes is kept');
  await put(false);

  await srv.restart(() => {
    const file = join(srv.dir, 'state.json');
    const { plan, ...before } = JSON.parse(readFileSync(file, 'utf8'));

    assert.equal(plan, false);
    writeFileSync(file, JSON.stringify(before));
  });

  assert.equal(await planNow(), true, 'a state file from before the switch');
});
