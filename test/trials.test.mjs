// What is on trial (server/trials.mjs): a new board starts with none of it, and nothing of a part that is off is left —
// no tool lent to a Claude, no route that answers, no clock's word —; one from before the switches keeps on what it has
// used, told by what that left behind; a switch is kept over a restart, and what it turns off lets go at once.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const NONE = { goals: false, talk: false, pages: false, lunch: false, space: false, kinds: false };
const LUNCH = { on: true, at: '13:00', days: [0, 1, 2, 3, 4, 5, 6], places: [{ name: 'Tasca', instagram: 'tasca' }] };

const chatIn = () =>
  makeFixture(tmpDir('peix-trials-'), [{ cwd: tmpDir(), title: 'A chat', prompt: 'go', reply: 'went' }]);

/** What a page is told as it comes. */
async function snapshot(srv) {
  const ends = new AbortController();
  const answer = await fetch(`${srv.url}events?page=page-one-of-one&key=${srv.key}`, { signal: ends.signal });
  let text = '';

  for await (const chunk of answer.body.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    if (text.includes('\n\n')) break;
  }

  ends.abort();
  return JSON.parse(/^data: (.*)$/m.exec(text)[1]);
}

const switched = (srv, body) =>
  srv.api('api/trials', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const stateOf = srv => JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8'));

const lentIn = srv =>
  JSON.parse(readFileSync(join(srv.dir, 'claude-mod', 'board.json'), 'utf8')).tools.map(one => one.name);

test('a new board has none of it, and a part switched off lets go', { timeout: 90_000 }, async context => {
  const fixture = chatIn();
  const [chat] = fixture.chats;

  const srv = await startTestServer({
    claudeDir: fixture.dir,
    fake: true,
    env: { TRIALS: undefined, FAKE_VERSION: '2.1.358 (Claude Code)' },
  });

  context.after(() => srv.stop());
  const lunchPut = JSON.stringify({ lunch: LUNCH });

  await srv.api('api/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: lunchPut });
  const snap = await snapshot(srv);

  assert.deepEqual(snap.trials, NONE);
  assert.deepEqual(stateOf(srv).trials, NONE, 'said once, and kept');
  assert.equal(snap.fish.talk, null, 'the fish has what waits alone');
  assert.ok(Array.isArray(snap.fish.waits));
  assert.equal(snap.lunch.on, false, 'a lunch in the setup looks at nothing');

  assert.equal((await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 80, rows: 24 })).status, 201);
  assert.deepEqual(lentIn(srv), [], 'no tool of a goal is lent');

  const repo = { do: 'goal', goal: 'repo', args: { repo: 'acme/widgets' } };

  const shut = async (path, body) => {
    const { status, body: said } = await srv.post(path, body);

    assert.equal(status, 409, path);
    assert.match(said.error, /off: Settings › Experimental/, path);
  };

  const share = { chat: chat.id, page: 'page-one-of-one' };

  await shut(`api/sessions/${chat.id}/goal`);
  await shut('api/fish/ask', { text: 'what waits?' });
  await shut('api/shares', share);
  await shut('api/loops', { loop: repo });
  await shut('api/loops/understand', { say: 'review every PR of widgets' });
  assert.equal((await srv.api('api/fish/talk')).status, 409);
  assert.equal((await srv.post('api/fish/said', { keys: [] })).status, 200, 'what waits is said all the same');

  // on, each by its own switch
  assert.equal((await switched(srv, { chat: true })).status, 400, 'no such part');
  assert.deepEqual((await switched(srv, { goals: true })).body.trials, { ...NONE, goals: true });
  await waitFor(() => lentIn(srv).includes('goal_plan'), { what: 'the tools lent to the chat at work' });
  await switched(srv, { talk: true, pages: true, lunch: true });
  const on = await snapshot(srv);

  assert.deepEqual([on.fish.talk.asking, on.lunch.on], [false, true]);
  const { body: shared } = await srv.post('api/shares', share);

  assert.ok(shared.id);
  assert.deepEqual(stateOf(srv).trials, { ...NONE, goals: true, talk: true, pages: true, lunch: true });

  // off again: the tools are taken back, and what was shared is not
  await switched(srv, { goals: false, pages: false });
  await waitFor(() => !lentIn(srv).length, { what: 'the tools taken back' });
  const token = { 'x-peix-share': '0'.repeat(64) };

  assert.equal((await srv.api(`api/shares/${shared.id}/look`, { headers: token })).status, 404);
  assert.throws(() => readFileSync(join(srv.dir, 'shares', shared.id)), /ENOENT/, 'its leave is gone');
  await srv.restart();
  assert.deepEqual((await snapshot(srv)).trials, { ...NONE, talk: true, lunch: true }, 'kept as you left them');
});

test('a board from before the switches keeps what it has used', { timeout: 90_000 }, async context => {
  const fixture = chatIn();
  const srv = await startTestServer({ claudeDir: fixture.dir, env: { TRIALS: undefined } });

  context.after(() => srv.stop());

  /** The board as it was before them, with this left behind, started again: what it has on. */
  const after = async leave => {
    const { trials: _none, ...before } = stateOf(srv);

    before.tracking = { uses: true }; // what is counted, while it is
    before.favChats = {};

    await srv.restart(() => {
      const db = new DatabaseSync(join(srv.dir, 'db', 'board.db'));

      db.exec("DELETE FROM uses; DELETE FROM goals; DELETE FROM kept WHERE name = 'fish:talk'");
      const setup = {};

      leave({ db, setup, before });
      db.close();
      writeFileSync(join(srv.dir, 'state.json'), JSON.stringify(before));
      writeFileSync(join(srv.dir, 'config.json'), JSON.stringify(setup));
    });

    return (await snapshot(srv)).trials;
  };

  const use = (db, what) => db.prepare("INSERT INTO uses VALUES ('2026-12-30', ?, 'else', 1, 0)").run(what);

  assert.deepEqual(await after(() => {}), NONE, 'nothing used');

  const over = { id: 'one', chat: 'x', parts: [], decisions: [], moves: [], over: { at: new Date().toISOString() } };

  assert.deepEqual(
    await after(({ db }) => db.prepare('INSERT INTO goals VALUES (?, ?, 0)').run('one', JSON.stringify(over))),
    { ...NONE, goals: true },
    'a goal, though it ended',
  );

  assert.deepEqual(
    await after(({ setup }) => (setup.fish = { prs: true })),
    { ...NONE, talk: true },
    'turned on by hand',
  );

  assert.deepEqual(await after(({ setup }) => (setup.fish = null)), NONE, 'and off by hand');
  assert.deepEqual(await after(({ db }) => use(db, 'fish:ask')), { ...NONE, talk: true });
  assert.deepEqual(await after(({ db }) => use(db, 'fish:open')), NONE, 'its box opened is no question asked');

  assert.deepEqual(
    await after(({ db }) => db.prepare("INSERT INTO kept VALUES ('fish:talk', ?, 0)").run('[{"role":"fish"}]')),
    { ...NONE, talk: true },
  );

  assert.deepEqual(await after(({ db }) => use(db, 'press:sharePage')), { ...NONE, pages: true });
  assert.deepEqual(await after(({ setup }) => (setup.lunch = LUNCH)), { ...NONE, lunch: true });
  assert.deepEqual(await after(({ before }) => (before.favChats = { x: '2026-12-01' })), { ...NONE, space: true });
  assert.deepEqual(await after(({ db }) => use(db, 'key:altcmd:KeyX')), { ...NONE, space: true });

  // the older kinds of loops: one that is on keeps them; one switched off is kept in the setup, not shown and not run
  const clock = { id: 'counts', name: 'Counts', do: 'shell', cmd: 'true', cwd: srv.dir, when: { cron: '0 9 * * 1' } };
  const kind = { id: 'widgets', do: 'goal', goal: 'repo', args: { repo: 'acme/widgets' } };
  const loopsNow = async () => (await srv.api('api/loops')).body.loops.map(loop => loop.id);

  assert.deepEqual(await after(({ setup }) => (setup.loops = [clock, kind])), { ...NONE, kinds: true });
  assert.deepEqual(await loopsNow(), ['counts', 'widgets']);
  const refused = await switched(srv, { kinds: false });

  assert.deepEqual([refused.status, refused.body.error.includes('switch it off first')], [409, true]);

  assert.deepEqual(await after(({ setup }) => (setup.loops = [clock, { ...kind, on: false }])), NONE);
  assert.deepEqual(await loopsNow(), ['counts']);
  await switched(srv, { kinds: true });
  assert.deepEqual(await loopsNow(), ['counts', 'widgets'], 'there again, as it was');
  assert.equal((await switched(srv, { kinds: false })).status, 200, 'and away, none being on');

  // a table its boot could not make, for a lock say: the board is up all the same, and asks again at the next start
  assert.deepEqual(
    await after(({ db, before }) => {
      before.favChats = { x: '2026-12-01' };
      db.exec('DROP TABLE goals');
    }),
    {},
  );

  assert.ok(!stateOf(srv).trials, 'not settled by half');

  await srv.restart(() => {
    const db = new DatabaseSync(join(srv.dir, 'db', 'board.db'));

    db.exec("DELETE FROM migrations WHERE name = 'goals'");
    db.close();
  });

  assert.deepEqual((await snapshot(srv)).trials, { ...NONE, space: true });

  // …and a setup that does not read: whether there is a lunch or a loop of yours is in it
  const config = join(srv.dir, 'config.json');

  assert.deepEqual(await after(({ setup }) => (setup.lunch = LUNCH)), { ...NONE, lunch: true });
  const { trials: _settled, ...unsettled } = stateOf(srv);
  const whole = readFileSync(config, 'utf8');

  await srv.restart(() => {
    writeFileSync(join(srv.dir, 'state.json'), JSON.stringify(unsettled));
    writeFileSync(config, whole.slice(0, -2));
  });

  assert.deepEqual((await snapshot(srv)).trials, {});
  await srv.restart(() => writeFileSync(config, whole));
  assert.deepEqual((await snapshot(srv)).trials, { ...NONE, lunch: true });
});

test('the words say the Claude Code that goals and a plugin’s tool need', () => {
  const from = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const oldest = /const OLDEST = \[([\d, ]+)\]/.exec(from('server/slack/inchat.mjs'))[1].split(', ').join('.');
  const row = from('public/index.html').match(/for="trialGoals".*?<\/small>/)[0];

  const under = (file, head) =>
    from(file)
      .split(new RegExp(`^#+ ${head}$`, 'm'))[1]
      .split(/^#+ /m)[0];

  const says = `Claude Code ${oldest} or later`;

  assert.ok(row.includes(says), 'Settings › Experimental');
  assert.ok(under('docs/GUIDE.md', 'A goal and its parts').replace(/\s+/g, ' ').includes(says));
  assert.ok(under('docs/PLUGINS.md', 'A tool for Claude').includes(says));
});
