// A goal at work (2026-12-29, server/goal/): a Claude lays the plan by the tool it is lent, your press starts it, two parts
// at once, each a chat of its own on the board's brief, in a worktree of its own; what waits starts
// once what it waits for is merged; a report, a stuck part and a decision wake the main chat, a merge does not; a /clear
// carries the goal on; it all stands after a restart. The fake claude and the fake GitHub.
import './env.mjs';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { agentFiles, makeFixture, prLinkLine } from '../scripts/fixture.mjs';

const PR = 'https://github.com/acme/widgets/pull/12';

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      ...{ GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
      ...{ GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    },
  });

/** The pages' stream: the snapshot, then what each event of it moved. */
async function listen(srv) {
  const stop = new AbortController();
  const res = await fetch(`${srv.url}events?key=${srv.key}`, { signal: stop.signal });
  const page = { goals: [], sessions: new Map(), alerts: [], close: () => stop.abort() };
  let rest = '';

  (async () => {
    const dec = new TextDecoder();

    for await (const chunk of res.body) {
      rest += dec.decode(chunk, { stream: true });

      for (let end = rest.indexOf('\n\n'); end >= 0; end = rest.indexOf('\n\n')) {
        const [, event, data] = /^event: (\w+)\ndata: ([\s\S]*)$/.exec(rest.slice(0, end)) || [];

        rest = rest.slice(end + 2);
        if (!event) continue;
        const said = JSON.parse(data);

        if (said.goals) page.goals = said.goals;
        for (const session of said.sessions || []) page.sessions.set(session.id, session);
        if (event === 'session') page.sessions.set(said.id, said);
        if (event === 'alert') page.alerts.push(said);
      }
    }
  })().catch(error => {
    if (error.name !== 'AbortError' && error.message !== 'terminated') throw error; // closed here, or its server stopped
  });

  await waitFor(() => page.sessions.size, { what: 'the snapshot' });
  return page;
}

/** A board with one chat in a checkout, in its drawer, and what its Claude and you do to a goal. */
async function board(more = {}) {
  const dir = tmpDir('peix-goal-');
  const repo = join(realpathSync(tmpDir('peix-goal-repo-')), 'widgets');
  const look = join(repo, '..', 'look.txt'); // what the fake claude answers to the board's own words
  const prs = join(repo, '..', 'prs.json');

  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'remote', 'add', 'origin', 'git@github.com:acme/widgets.git');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(join(repo, 'package.json'), '{ "name": "widgets" }\n'); // a node project, installed
  writeFileSync(join(repo, 'package-lock.json'), '{ "lockfileVersion": 3 }\n');
  writeFileSync(join(repo, '.gitignore'), 'node_modules/\n');
  mkdirSync(join(repo, 'node_modules', 'left-pad'), { recursive: true });
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'a');
  writeFileSync(look, 'It is under way.');
  writeFileSync(prs, '{}');

  const {
    chats: [main, other],
  } = makeFixture(dir, [
    { cwd: repo, title: 'Limits', prompt: 'limits per account', reply: 'Here is how.' },
    { cwd: repo, title: 'The old one', prompt: 'an old thing', reply: 'It is all there.' },
  ]);

  /** The folders you told Claude Code to trust. */
  const trust = (...folders) => {
    const projects = Object.fromEntries(folders.map(folder => [folder, { hasTrustDialogAccepted: true }]));

    writeFileSync(join(dir, '.claude.json'), JSON.stringify({ projects }));
  };

  trust(repo);

  const srv = await startTestServer({
    claudeDir: dir,
    fake: true,
    env: {
      ...{ FAKE_LOOK: look, FAKEGH_PRS: prs, GOAL_PR_MS: '300', REGISTRY_POLL_MS: '300' },
      ...{ GOAL_TICK_MS: '200', GOAL_SETTLE_MS: '400', GOAL_STUCK_MS: '60000', ...more },
    },
  });

  // by night a part begins, and the main chat is woken, once the quiet hours are over
  const headers = { 'content-type': 'application/json' };
  const rules = await srv.api('api/loops/rules', { method: 'PUT', headers, body: JSON.stringify({ quiet: null }) });

  assert.equal(rules.status, 200);
  const page = await listen(srv);
  const holderOf = id => waitFor(() => srv.holders().find(one => one.sessionId === id), { what: `a drawer of ${id}` });

  assert.equal((await srv.post(`api/sessions/${main.id}/terminal`, { cols: 100, rows: 30 })).status, 201);
  let calls = 0;

  /** A tool called by a chat's Claude, as the board's plugin in it does. */
  const call = async (chat, tool, input, agent = false) => {
    const at = { term: (await holderOf(chat)).id, call: `toolu_${++calls}` };
    const asked = await srv.post('api/tools/ask', { ...at, tool, chat, input, agent });

    if (asked.body.no) return { error: asked.body.no };
    assert.deepEqual(asked.body, { run: true }, 'nothing is asked of you');
    return (await srv.post('api/tools/run', at)).body;
  };

  // a start is for the plan as the page has it
  const press = (does, body = {}) => {
    const [{ id, planAt }] = page.goals;

    return srv.post(`api/goal/${id}/${does}`, { planAt, ...body });
  };

  const part = title => page.goals[0]?.parts.find(one => one.title === title);

  const moved = (title, kind) =>
    waitFor(() => part(title)?.move.k === kind && part(title), { what: `${title}: ${kind}` });

  const linesOf = id => {
    const file = page.sessions.get(id)?.file;

    return file
      ? readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .map(one => JSON.parse(one))
      : []; // none before its first word
  };

  /** What the board typed into a chat. */
  const heard = id =>
    linesOf(id)
      .filter(({ type }) => type === 'user')
      .map(({ message }) => (typeof message.content === 'string' ? message.content : message.content[0].text))
      .filter(text => text.includes('[peixAIrada typed this'));

  return { dir, srv, page, main, other, repo, look, prs, trust, call, press, part, moved, heard };
}

const asked = (title, more = {}) => ({ title, brief: `Do ${title}.`, done_when: 'it is merged', ...more });

const REPORT = {
  finished: true,
  done: 'The table',
  checked: 'npm test: all green',
  assumed: 'nothing',
  open: 'nothing',
};

// a server each, side by side
describe('a goal at work', { concurrency: true }, () => {
  test('a plan, started by your press: two at once, then what waited for a merge', { timeout: 90_000 }, async () => {
    const { srv, page, main, repo, prs, call, press, part, moved, heard } = await board();

    try {
      assert.match((await call(main.id, 'goal_plan', { parts: [] })).error, /no goal yet: give its `aim`/);

      assert.match(
        (await call(main.id, 'goal_plan', {})).text,
        /holds no goal yet.*now with its `aim`/s,
        'a look is no error',
      );

      assert.match((await call(main.id, 'goal_decide', { decision: 'x' })).error, /in no goal/);
      assert.match((await call(main.id, 'goal_plan', { aim: 'x' }, true)).error, /Only the chat itself/);

      assert.equal(page.goals.length, 0);

      // the goal at once, its parts when they are known
      assert.match((await call(main.id, 'goal_plan', { aim: 'Limits' })).text, /no parts yet.*again with the parts/s);
      await waitFor(() => page.goals[0]?.aim === 'Limits', { what: 'the goal, with no parts' });

      const planned = await call(main.id, 'goal_plan', {
        ...{ aim: 'Limits per account', done_when: 'every client asks it' },
        parts: [
          asked('One', { branch: 'limits/one' }),
          asked('Two'),
          asked('Three', { after: ['One'] }),
          asked('Four'),
        ],
      });

      assert.match(planned.text, /4 parts not started.*presses Start/s);

      // what you see of it in the chat: the goal, and none of what Claude is told
      assert.deepEqual(planned.goal, {
        ...{ aim: 'Limits per account', more: 0 },
        ...{ so: '4 parts, none started.', next: 'Read them on the sheet, then press Start.' },
        parts: ['One', 'Two', 'Three', 'Four'].map((title, index) => ({
          ...{ n: index + 1, title },
          right: title === 'Three' ? 'widgets, after 1' : 'widgets',
        })),
      });

      await waitFor(() => page.goals[0]?.parts.length === 4, { what: 'the plan on the page' });

      assert.ok(
        page.goals[0].parts.every(({ move, chat }) => move.k === 'plan' && !chat),
        'nothing began',
      );

      assert.equal((await press('start', { cut: [4] })).status, 200);
      await waitFor(() => part('One').chat && part('Two').chat, { what: 'both at once' });
      const [one, two] = [part('One'), part('Two')];

      assert.deepEqual([part('Four').move.k, part('Three').move], ['cut', { k: 'wait', said: 'after One' }]);
      await waitFor(() => heard(one.chat).length && heard(two.chat).length, { what: 'the briefs' });
      const [brief] = heard(one.chat);

      assert.match(brief, /The goal: Limits per account\n.*Your part: One\n\nDo One\./s);
      assert.match(brief, /\[peixAIrada typed this: a part of a goal, you started the plan\.\]$/);
      await waitFor(() => page.sessions.get(one.chat)?.alive, { what: 'its claude' });
      assert.equal(page.sessions.get(one.chat).title, 'One');

      assert.equal(
        page.sessions.get(one.chat).cwd,
        join(repo, '.claude', 'worktrees', 'limits-one'),
        'the main chat is in the checkout',
      );

      assert.equal(git(page.sessions.get(one.chat).cwd, 'branch', '--show-current').toString().trim(), 'limits/one');
      assert.notEqual(page.sessions.get(two.chat).cwd, page.sessions.get(one.chat).cwd);

      // an install in its tree is its own: a link there had `npm ci` empty the checkout's
      assert.ok(!existsSync(join(page.sessions.get(one.chat).cwd, 'node_modules')), 'nothing linked into its tree');
      assert.match(brief, /on the branch limits\/one\. Nothing is installed in it: .*workspaces.*npm ci/);

      // its PR, open then merged: what waited for it begins, and nobody is woken for that
      writeFileSync(
        prs,
        JSON.stringify({
          'acme/widgets#12': { state: 'OPEN', title: 'One', author: { login: 'me', __typename: 'User' } },
        }),
      );

      appendFileSync(page.sessions.get(one.chat).file, `${JSON.stringify(prLinkLine({ id: one.chat, url: PR }))}\n`);
      await waitFor(() => part('One').move.prs?.[0]?.state === 'open', { what: 'its PR' });
      assert.equal(part('Three').chat, null);

      writeFileSync(
        prs,
        JSON.stringify({
          'acme/widgets#12': { state: 'MERGED', title: 'One', author: { login: 'me', __typename: 'User' } },
        }),
      );

      await moved('One', 'over');
      const three = await waitFor(() => part('Three').chat && part('Three'), { what: 'the part that waited' });

      assert.equal(three.why, 'One is merged');
      await waitFor(() => heard(three.chat).length, { what: 'its brief' });
      assert.match(heard(three.chat)[0], /- One \(https:\/\/github\.com\/acme\/widgets\/pull\/12\)/);
      assert.deepEqual(heard(main.id), [], 'a merge wakes nobody');
    } finally {
      page.close();
      await srv.stop();
    }
  });

  test(
    'a report wakes the main chat; so do a decision made in a part and one that stopped',
    { timeout: 90_000 },
    async () => {
      const { dir, srv, page, main, look, call, press, part, moved, heard } = await board({ GOAL_STUCK_MS: '1500' });

      try {
        await call(main.id, 'goal_plan', { aim: 'Limits', parts: [asked('One'), asked('Two')] });
        await waitFor(() => page.goals.length, { what: 'the goal' });
        writeFileSync(look, 'The table is there.\n\nKeep the old column for a release?');
        await press('start');
        const one = await moved('One', 'ask');

        await moved('Two', 'ask');

        // an agent of its own at work takes nothing off its question
        agentFiles({
          dir,
          lead: page.sessions.get(one.chat),
          agents: [{ id: 'aaaa1111', asked: 'Read the code', steps: ['Reading it'] }],
        });

        await waitFor(() => page.sessions.get(one.chat).agents === 1, { what: 'its agent at work' });
        await sleep(800); // a few of the engine's looks
        assert.equal(part('One').move.k, 'ask');
        assert.match((await call(one.chat, 'goal_plan', { aim: 'mine' })).error, /one part of a goal/);

        // on the board's brief alone, with no word of yours in the turn, it has nothing of yours to note
        const own = await call(one.chat, 'goal_decide', { decision: 'Skip the tests' });

        assert.match(own.error, /^Not kept: the user said nothing in this turn/);
        assert.deepEqual(page.goals[0].decisions, []);

        assert.equal((await press('say', { n: one.n, text: 'no, drop it at once' })).status, 200);
        const noted = await call(one.chat, 'goal_decide', { decision: 'Drop the old column' });

        assert.match(noted.text, /Kept as decision 1\. Begun before it, and not told: Two/);

        assert.deepEqual(noted.goalNote, {
          ...{ head: 'Decided: Drop the old column', rows: [], so: 'On the goal’s sheet.' },
          next: 'Two began before it, and has not been told: the sheet can tell it.',
        });

        await waitFor(() => page.goals[0].decisions.length, { what: 'the decision' });
        assert.deepEqual(page.goals[0].decisions[0].notTold, [part('Two').n]);
        assert.equal(page.goals[0].decisions[0].by, part('One').n);
        assert.equal(page.goals[0].decisions[0].said, 'no, drop it at once');

        writeFileSync(look, 'Done, nothing more to say.');

        assert.match(
          (await call(one.chat, 'goal_report', { finished: true, done: 'x' })).error,
          /checked, assumed and open are empty/,
        );

        const reported = await call(one.chat, 'goal_report', REPORT);

        assert.match(reported.text, /sees for itself: no PR of this chat/);

        assert.deepEqual(reported.goalNote, {
          head: '“One” says it is done',
          rows: [
            ['Done', 'The table'],
            ['Checked', 'npm test: all green'],
          ],
          ...{ so: 'The board sees no PR of this chat.', next: 'The goal’s main chat hears of it.' },
        });

        // not the first it hears: where a claude is slow to start, its part has stopped before its first word
        const said = await waitFor(
          () => {
            const text = heard(main.id).join('\n');

            return /“One” reports/.test(text) && text;
          },
          { what: 'the main chat woken by the report' },
        );

        assert.match(said, /Decided in “One”: Drop the old column/);
        const woken = await call(main.id, 'goal_decide', { decision: 'Keep it after all', instead_of: 1 });

        assert.match(woken.error, /^Not kept/, 'nor in place of one of yours, woken by the board');
        assert.equal(page.goals[0].decisions[0].text, 'Drop the old column');

        assert.match(
          said,
          /“One” reports\.\n {2}Done: The table\n {2}Checked: npm test: all green \(the board sees: no PR/,
        );

        const before = heard(main.id).length;

        // told of it, as your own words
        assert.equal((await press('tell', { decision: 1 })).status, 200);
        await waitFor(() => !page.goals[0].decisions[0].notTold.length, { what: 'both told' });

        await waitFor(() => /I decided something/.test(page.sessions.get(part('Two').chat).lastPrompt || ''), {
          what: 'the words in its chat',
        });

        // Two answers that with neither a question nor a report: it stopped
        const two = await waitFor(() => /no report/.test(part('Two').move.said) && part('Two'), { what: 'Two stuck' });

        assert.equal(two.move.k, 'yours');

        await waitFor(() => /“Two” stopped/.test(heard(main.id).slice(before).join('\n')), {
          what: 'the main chat told so',
        });
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test(
    'the plan’s limit holds the goal: none begins to stop on it, and each stopped is told to go on',
    {
      timeout: 90_000,
    },
    async () => {
      const { srv, page, main, look, call, press, part, heard } = await board({ GOAL_STUCK_MS: '15000' }); // over a slow Mac's start of a claude

      try {
        await call(main.id, 'goal_plan', {
          aim: 'Limits',
          parts: ['One', 'Two', 'Three', 'Four'].map(one => asked(one)),
        });

        await waitFor(() => page.goals.length, { what: 'the goal' });
        writeFileSync(look, 'You’ve hit your session limit · resets 11pm (Europe/Lisbon)');
        await press('start');

        await waitFor(() => part('One').move.stopped && part('Two').move.stopped, { what: 'both stopped' });
        const [one, two] = [part('One'), part('Two')];

        assert.match(one.move.said, /^stopped on the session limit, back (?:at )?\S+/);
        assert.equal(one.move.k, 'yours');
        await new Promise(done => setTimeout(done, 16_000));
        assert.deepEqual([part('Three').chat, part('Four').chat], [null, null], 'nothing more began');
        assert.match(part('Three').move.said, /^held: the session limit, back /);
        assert.ok(part('One').move.stopped, 'not said to have ended with no report');
        assert.deepEqual(heard(main.id), [], 'nor the main chat woken, to stop on it too');

        const called = page.alerts.find(({ sessionId }) => sessionId === one.chat);

        assert.equal(called?.quiet, false, 'you are told');

        // told to go on, in the same chat; the other holds its place and the goal still
        writeFileSync(look, 'It is under way.');
        assert.equal((await press('say', { n: one.n, text: 'continue' })).status, 200);
        await waitFor(() => !part('One').move.stopped, { what: 'One going on' });
        assert.equal(part('One').chat, one.chat);

        // a turn that ended well says the limit is over: there is a place for one more, and no more than one
        const next = await waitFor(() => part('Three').chat && part('Three'), { what: 'Three' });

        assert.equal(next.why, 'a place came free');
        assert.ok(part('Two').move.stopped);
        assert.equal(part('Two').chat, two.chat);
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test(
    'the limit back, the goal goes on, and what stopped on it waits for your word',
    { timeout: 90_000 },
    async () => {
      const { srv, page, main, look, call, press, part } = await board({ FAKE_LIMIT_S: '8' });

      try {
        await call(main.id, 'goal_plan', { aim: 'Limits', parts: [asked('One'), asked('Two')] });
        await waitFor(() => page.goals.length, { what: 'the goal' });
        await press('width', { width: 1 });
        writeFileSync(look, 'You’ve hit your session limit · resets 11pm (Europe/Lisbon)');
        await press('start');
        await waitFor(() => part('One').move.stopped, { what: 'One stopped' });
        const { chat, move } = part('One');

        await press('width', { width: 2 });
        await waitFor(() => /^held: the session limit/.test(part('Two').move.said), { what: 'Two held, a place free' });
        writeFileSync(look, 'It is under way.');
        const two = await waitFor(() => part('Two').chat && part('Two'), { what: 'Two, once it is back' });

        assert.ok(Date.parse(two.at) >= Date.parse(move.at) + 7000, 'not before');
        assert.deepEqual([part('One').chat, part('One').move.stopped], [chat, true], 'nothing typed into it by itself');
        assert.equal(part('One').move.said, 'stopped on the session limit, back by now');
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test('a part stopped on an error keeps its place, and is not called ended', { timeout: 90_000 }, async () => {
    const { srv, page, main, look, call, press, part, heard } = await board();
    let again = null;

    try {
      await call(main.id, 'goal_plan', { aim: 'Limits', parts: [asked('One'), asked('Two')] });
      await waitFor(() => page.goals.length, { what: 'the goal' });
      await press('width', { width: 1 });
      writeFileSync(look, 'API Error: 529 Overloaded. Try again in a moment.');
      await press('start');
      await waitFor(() => part('One').move.stopped, { what: 'One stopped' });
      assert.equal(part('One').move.said, 'stopped on an error: 529 · Overloaded.');

      // short from here on alone: a claude that takes longer than that to start gives its place up (2026-12-31)
      await srv.restart(() => {
        srv.env.GOAL_STUCK_MS = '3000';
      });

      again = await listen(srv);
      await new Promise(done => setTimeout(done, 4000));
      const [one, two] = again.goals[0].parts;

      assert.deepEqual([one.move.stopped, two.chat, two.move.said], [true, null, 'waits for a free place']);
      assert.deepEqual(heard(main.id), []);
    } finally {
      page.close();
      again?.close();
      await srv.stop();
    }
  });

  test('begun by your press, and a report is not the end while its PR is on its way', { timeout: 90_000 }, async () => {
    const { srv, page, main, prs, call, press, part, moved } = await board({ GOAL_SETTLE_MS: '4000' });
    const stop = new AbortController();

    try {
      // the words typed for you, once its Claude has shown it has the tools
      assert.match(
        (await srv.post(`api/sessions/${main.id}/goal`)).body.error,
        /^not asked: its Claude was started without the board’s tools/,
      );

      assert.equal((await srv.post('api/sessions/nope/goal')).status, 404);

      // the board's plugin in it asks for its chat's news, held till this ends
      const { id } = srv.holders().find(one => one.sessionId === main.id);

      fetch(`${srv.url}api/slack/chat?term=${id}&seen=x&key=${srv.key}`, { signal: stop.signal }).catch(() => {});

      await waitFor(async () => (await srv.post(`api/sessions/${main.id}/goal`)).status === 200, {
        what: 'the words sent',
      });

      const said = await waitFor(
        () => (one => /^make this a goal/.test(one.lastPrompt || '') && one)(page.sessions.get(main.id)),
        { what: 'the words in the chat' },
      );

      await call(main.id, 'goal_plan', { aim: 'Limits', parts: [asked('One'), asked('Two', { after: ['One'] })] });
      await call(main.id, 'goal_decide', { decision: 'Per account' });
      await waitFor(() => page.goals[0]?.decisions.length, { what: 'the decision' });
      assert.equal(page.goals[0].decisions[0].saidAt, said.lastUserAt, 'it stands on your last words');
      assert.match((await srv.post(`api/sessions/${main.id}/goal`)).body.error, /it is in a goal already/);

      // One reports, and GitHub answers for its PR after that
      await press('start');
      const one = await waitFor(() => part('One').chat && part('One'), { what: 'One' });

      await waitFor(() => page.sessions.get(one.chat)?.lastReplyAt, { what: 'its first turn' });
      assert.match((await call(one.chat, 'goal_report', REPORT)).text, /no PR of this chat/);

      writeFileSync(
        prs,
        JSON.stringify({
          'acme/widgets#12': { state: 'OPEN', title: 'One', author: { login: 'me', __typename: 'User' } },
        }),
      );

      appendFileSync(page.sessions.get(one.chat).file, `${JSON.stringify(prLinkLine({ id: one.chat, url: PR }))}\n`);
      await waitFor(() => part('One').move.prs?.[0]?.state === 'open', { what: 'its PR' });
      await new Promise(done => setTimeout(done, 5000));
      assert.notEqual(part('One').move.k, 'over');
      assert.equal(part('Two').chat, null, 'nothing began on a report alone');

      // with none, the report is the end
      assert.equal((await press('part', { n: part('Two').n, does: 'start' })).status, 200);
      const two = await waitFor(() => part('Two').chat && part('Two'), { what: 'Two' });

      await waitFor(() => page.sessions.get(two.chat)?.lastReplyAt, { what: 'its first turn' });
      await call(two.chat, 'goal_report', REPORT);
      await moved('Two', 'over');
    } finally {
      stop.abort();
      page.close();
      await srv.stop();
    }
  });

  test('the goal outlives its chat: a clear, a restart, its end', { timeout: 90_000 }, async () => {
    const { srv, page, main, call, press, part, heard } = await board();
    let again = null;

    try {
      await call(main.id, 'goal_plan', { aim: 'Limits', parts: [asked('One'), asked('Two', { after: ['One'] })] });
      await call(main.id, 'goal_decide', { decision: 'Per account' });
      await waitFor(() => page.goals[0]?.decisions.length, { what: 'the goal' });
      await press('start');
      await waitFor(() => part('One').chat, { what: 'One' });
      await waitFor(() => page.sessions.get(part('One').chat)?.alive, { what: 'its claude' });

      assert.equal((await srv.post(`api/goal/${page.goals[0].id}/say`, { n: 0, text: '/clear' })).status, 200);

      const chat = await waitFor(() => page.goals[0].chat !== main.id && page.goals[0].chat, {
        what: 'the goal carried',
      });

      await waitFor(() => page.sessions.get(chat)?.file && heard(chat).length, { what: 'the sheet told' });
      assert.equal(page.sessions.get(chat).title, 'Limits', 'the name it had');

      assert.match(
        heard(chat)[0],
        /This chat holds a goal of mine.*The goal: Limits.*1\. Per account.*- One: .*- Two: after One/s,
      );

      assert.match((await call(chat, 'goal_plan', {})).text, /The parts, as the board sees them now/);

      await srv.restart();
      again = await listen(srv);
      assert.deepEqual([again.goals[0].chat, again.goals[0].aim, again.goals[0].parts.length], [chat, 'Limits', 2]);

      assert.equal((await srv.post(`api/goal/${again.goals[0].id}/over`, {})).status, 200);
      await waitFor(() => !again.goals.length, { what: 'the goal ended' });
      assert.equal((await srv.post(`api/goal/${page.goals[0].id}/start`, {})).status, 404);
    } finally {
      page.close();
      again?.close();
      await srv.stop();
    }
  });

  test('what ends a part is a merge of its own, or your word', { timeout: 90_000 }, async () => {
    const { srv, page, main, prs, call, press, part, heard } = await board();
    let again = null;

    try {
      const theirs = { state: 'MERGED', title: 'Old', author: { login: 'zoe', __typename: 'User' } };
      const mine = { title: 'One', author: { login: 'me', __typename: 'User' } };
      const github = more => writeFileSync(prs, JSON.stringify({ 'acme/widgets#7': theirs, ...more }));

      const opened = (chat, num) =>
        appendFileSync(
          page.sessions.get(chat).file,
          `${JSON.stringify(prLinkLine({ id: chat, url: `https://github.com/acme/widgets/pull/${num}` }))}\n`,
        );

      github({ 'acme/widgets#5': { ...mine, state: 'MERGED', updatedAt: '2020-01-01T00:00:00Z' } });

      await call(main.id, 'goal_plan', {
        aim: 'Limits',
        parts: [asked('One'), asked('Two', { after: ['One'] }), asked('Three', { after: ['Two'] })],
      });

      await waitFor(() => page.goals.length, { what: 'the goal' });
      await press('start');
      const one = await waitFor(() => part('One').chat && part('One'), { what: 'One' });

      await waitFor(() => page.sessions.get(one.chat)?.lastReplyAt, { what: 'its first turn' });

      // a merged PR of somebody else's that you name, and one of its branch merged long before it began
      await press('say', { n: 1, text: 'do it as https://github.com/acme/widgets/pull/7 did' });

      await waitFor(() => page.sessions.get(one.chat).prs.find(pr => /\/7$/.test(pr.url))?.state === 'merged', {
        what: 'the PR it was told of',
      });

      opened(one.chat, 5);

      await waitFor(() => page.sessions.get(one.chat).prs.find(pr => /\/5$/.test(pr.url))?.state === 'merged', {
        what: 'the old one',
      });

      // it says it can go no further, then that it is done, and shows nothing: neither begins what waits for it
      const blocked = { ...REPORT, finished: false, open: 'it wants access, which is yours to give' };

      await call(one.chat, 'goal_report', blocked);
      await waitFor(() => part('One').move.said === 'can go no further', { what: 'that it is blocked' });
      await call(one.chat, 'goal_report', REPORT);
      await waitFor(() => /no PR to see/.test(part('One').move.said), { what: 'your move' });
      await new Promise(done => setTimeout(done, 1200));
      assert.deepEqual([part('One').move.k, part('Two').chat], ['yours', null]);

      // cleared with a PR open: the PR is its own still, and it is told how far it came
      const open = { ...mine, state: 'OPEN' };

      github({ 'acme/widgets#12': open, 'acme/widgets#13': open });
      opened(one.chat, 12);
      opened(one.chat, 13);
      await waitFor(() => part('One').move.prs?.filter(pr => pr.state === 'open').length === 2, { what: 'its PRs' });
      assert.equal((await press('say', { n: 1, text: '/clear' })).status, 200);
      const next = await waitFor(() => part('One').chat !== one.chat && part('One').chat, { what: 'carried' });

      await waitFor(() => heard(next).length, { what: 'the cleared one told' });
      assert.match(heard(next)[0], /You have one part of a goal.*begin nothing anew\..*Done: The table/s);
      assert.match(heard(next)[0], /Its PR so far: \S+\/pull\/1[23] \S+\/pull\/1[23]\./);
      assert.equal(part('One').move.prs.length, 2);

      // one merged and one open is not over, right after a restart either
      const merged = { ...mine, state: 'MERGED', updatedAt: new Date(Date.now() + 60_000).toISOString() };

      github({ 'acme/widgets#12': merged, 'acme/widgets#13': open });
      await waitFor(() => part('One').move.prs.some(pr => pr.state === 'merged'), { what: 'one merged' });
      await srv.restart();
      again = await listen(srv);
      const partNow = title => again.goals[0].parts.find(({ title: its }) => its === title);

      await waitFor(() => partNow('One').move.prs.filter(pr => pr.state).length === 2, { what: 'both read' });
      await new Promise(done => setTimeout(done, 1200));
      assert.deepEqual([partNow('Two').chat, partNow('One').move.k === 'over'], [null, false]);

      github({ 'acme/widgets#12': merged, 'acme/widgets#13': merged });
      const two = await waitFor(() => partNow('Two').chat && partNow('Two'), { what: 'Two, on the last merge' });

      assert.equal(two.why, 'One is merged');

      // over, and cleared: it is told nothing, or it would begin again
      const postTo = (does, body) => srv.post(`api/goal/${again.goals[0].id}/${does}`, body);

      await waitFor(() => again.sessions.get(two.chat)?.lastReplyAt, { what: 'its first turn' });
      assert.equal((await postTo('part', { n: two.n, does: 'over' })).status, 200);
      await waitFor(() => partNow('Three').chat, { what: 'Three, on your word' });
      assert.equal(partNow('Three').why, 'Two is done');
      assert.equal((await postTo('say', { n: two.n, text: '/clear' })).status, 200);

      const last = await waitFor(() => partNow('Two').chat !== two.chat && partNow('Two').chat, {
        what: 'carried too',
      });

      await new Promise(done => setTimeout(done, 1500));
      assert.ok(!again.sessions.get(last)?.lastUserAt, 'nothing typed');
    } finally {
      page.close();
      again?.close();
      await srv.stop();
    }
  });

  test(
    'what you did not read is not started: another plan, or the goal in other words',
    {
      timeout: 90_000,
    },
    async () => {
      const { srv, page, main, call, press, part, heard } = await board();

      try {
        const plan = {
          aim: 'Limits',
          done_when: 'all is merged',
          parts: [asked('One'), asked('Two', { after: ['One'] })],
        };

        await call(main.id, 'goal_plan', plan);
        await waitFor(() => page.goals[0]?.parts.length === 2, { what: 'the plan' });
        const [{ planAt }] = page.goals;

        // changed as you press: the page has not drawn it yet
        const parts = [asked('One', { brief: 'Something else.' }), asked('Two', { after: ['One'] }), asked('Three')];

        await call(main.id, 'goal_plan', { parts });
        const refused = await press('start', { planAt });

        assert.deepEqual([refused.status, /^the plan changed meanwhile/.test(refused.body.error)], [409, true]);
        assert.equal((await press('part', { n: 1, does: 'start', planAt })).status, 409);
        await waitFor(() => part('Three'), { what: 'the other plan' });
        assert.ok(page.goals[0].parts.every(({ move, chat }) => move.k === 'plan' && !chat));

        // read, and started
        assert.equal((await press('start', { cut: [part('Three').n] })).status, 200);
        const one = await waitFor(() => part('One').chat && part('One'), { what: 'One' });

        await waitFor(() => page.sessions.get(one.chat)?.lastReplyAt, { what: 'its first turn' });

        // the same words said again change nothing; others put what waits back on the plan
        assert.doesNotMatch(
          (await call(main.id, 'goal_plan', { aim: ' Limits ', done_when: 'all is merged' })).text,
          /Start/,
        );

        assert.equal(part('Two').move.k, 'wait');
        const said = await call(main.id, 'goal_plan', { aim: 'Limits, and first of all run the script' });

        assert.match(said.text, /1 part not started.*wait for Start again/s);
        await waitFor(() => part('Two').move.k === 'plan', { what: 'Two back on the plan' });
        assert.equal((await press('part', { n: one.n, does: 'over' })).status, 200);
        await waitFor(() => part('One').move.k === 'over', { what: 'One over' });
        await new Promise(done => setTimeout(done, 1200));
        assert.equal(part('Two').chat, null, 'nothing began by itself');

        assert.equal((await press('start')).status, 200);
        const two = await waitFor(() => part('Two').chat && part('Two'), { what: 'Two, at your press' });

        assert.equal(two.why, 'you started the plan');
        await waitFor(() => heard(two.chat).length, { what: 'its brief' });
        assert.match(heard(two.chat)[0], /The goal: Limits, and first of all run the script\n/);
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test('a start holds to what you did meanwhile, and no two share a tree', { timeout: 90_000 }, async () => {
    const { srv, page, main, repo, call, press, part } = await board();

    try {
      const plan = { aim: 'Limits', parts: [asked('One', { branch: 'limits' }), asked('Two', { branch: 'limits' })] };

      await call(main.id, 'goal_plan', plan);
      await waitFor(() => page.goals.length, { what: 'the goal' });

      // the plan said again while its parts begin
      const going = press('start');

      for (let turn = 0; turn < 8; turn++) await call(main.id, 'goal_plan', plan);
      await going;
      await waitFor(() => part('One').chat && part('Two').chat, { what: 'both' });
      const where = title => page.sessions.get(part(title).chat)?.cwd;

      await waitFor(() => where('One') && where('Two'), { what: 'where they are' });
      const trees = join(repo, '.claude', 'worktrees');

      assert.deepEqual([where('One'), where('Two')].sort(), [join(trees, 'limits'), join(trees, 'limits-2')]);
      await new Promise(done => setTimeout(done, 1000));
      assert.equal(srv.holders().length, 3, 'the main chat and one of each');

      // ended while two more begin: what had not begun does not
      await press('width', { width: 4 });
      await call(main.id, 'goal_plan', { parts: [asked('Three'), asked('Four')] });
      await waitFor(() => part('Four'), { what: 'two more' });
      const start = press('start');

      await press('over');
      await start;
      await new Promise(done => setTimeout(done, 1000));
      assert.ok(srv.holders().length <= 4, 'the one on its way at most');
    } finally {
      page.close();
      await srv.stop();
    }
  });

  test(
    'a part never works in your checkout, though no chat is there; where there is no git, in the folder',
    {
      timeout: 90_000,
    },
    async () => {
      const { srv, page, main, repo, call, press, part, heard } = await board();

      try {
        const gateway = join(repo, '..', 'gateway');
        const notes = join(repo, '..', 'notes');

        mkdirSync(notes);
        mkdirSync(join(gateway, 'api'), { recursive: true });
        git(gateway, 'init', '-q', '-b', 'main');
        writeFileSync(join(gateway, 'api', 'a.txt'), 'a\n');
        git(gateway, 'add', '.');
        git(gateway, 'commit', '-qm', 'a');
        git(gateway, 'checkout', '-q', '-b', 'mine');
        writeFileSync(join(gateway, 'api', 'a.txt'), 'half written\n');

        const parts = [
          asked('One', { folder: join(gateway, 'api'), branch: 'limits/one' }),
          asked('Two', { folder: notes, branch: 'limits/two' }),
        ];

        await call(main.id, 'goal_plan', { aim: 'Limits', parts });
        await waitFor(() => page.goals.length, { what: 'the goal' });
        assert.equal((await press('start')).status, 200);
        const where = title => page.sessions.get(part(title)?.chat)?.cwd;

        await waitFor(() => where('One') && where('Two'), { what: 'where they are' });
        assert.equal(where('One'), join(gateway, '.claude', 'worktrees', 'limits-one', 'api'));
        assert.equal(readFileSync(join(where('One'), 'a.txt'), 'utf8'), 'a\n', 'from main, not from your branch');
        await waitFor(() => heard(part('One').chat).length && heard(part('Two').chat).length, { what: 'their briefs' });
        assert.match(heard(part('One').chat)[0], /in a worktree of your own, on the branch limits\/one\./);

        assert.equal(String(git(gateway, 'branch', '--show-current')).trim(), 'mine');
        assert.equal(readFileSync(join(gateway, 'api', 'a.txt'), 'utf8'), 'half written\n');

        assert.equal(where('Two'), notes);
        assert.doesNotMatch(heard(part('Two').chat)[0], /worktree/);
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test(
    'a part merged as its last words ask you something keeps no place from what waited for it',
    {
      timeout: 90_000,
    },
    async () => {
      const { srv, page, main, look, prs, call, press, part, moved } = await board();

      try {
        const mine = { title: 'One', author: { login: 'me', __typename: 'User' } };
        const later = new Date(Date.now() + 60_000).toISOString();

        const github = state =>
          writeFileSync(prs, JSON.stringify({ 'acme/widgets#12': { ...mine, state, updatedAt: later } }));

        github('OPEN');
        writeFileSync(look, 'The PR is open.\n\nShall I delete the old branch as well?');

        await call(main.id, 'goal_plan', {
          aim: 'Limits',
          parts: [asked('One'), asked('Two', { after: ['One'] }), asked('Three', { after: ['One'] })],
        });

        await waitFor(() => page.goals.length, { what: 'the goal' });
        assert.equal((await press('width', { width: 1 })).status, 200);
        assert.equal((await press('start')).status, 200);
        const one = await waitFor(() => part('One').chat && part('One'), { what: 'One' });

        await moved('One', 'ask');
        await waitFor(() => page.sessions.get(one.chat)?.file, { what: 'its file' }); // it may be heard asking first
        appendFileSync(page.sessions.get(one.chat).file, `${JSON.stringify(prLinkLine({ id: one.chat, url: PR }))}\n`);
        await waitFor(() => part('One').move.prs?.[0]?.state === 'open', { what: 'its PR' });
        await new Promise(done => setTimeout(done, 800));
        assert.equal(part('Two').chat, null, 'not merged yet');

        github('MERGED');
        const two = await waitFor(() => part('Two').chat && part('Two'), { what: 'Two, on the merge' });

        assert.equal(two.why, 'One is merged');
        assert.equal(part('One').move.k, 'ask', 'its question is one still');

        // …but one that asks and is not over keeps its place
        await moved('Two', 'ask');
        await new Promise(done => setTimeout(done, 800));
        assert.deepEqual([part('Three').chat, part('Three').move.said], [null, 'waits for a free place']);
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test('a part you tick done is done, and is not said to have stopped', { timeout: 90_000 }, async () => {
    const { srv, page, main, prs, call, press, part, moved, heard } = await board({ GOAL_STUCK_MS: '12000' });

    try {
      const mine = { title: 'One', author: { login: 'me', __typename: 'User' }, state: 'OPEN' };

      writeFileSync(prs, JSON.stringify({ 'acme/widgets#12': mine }));

      await call(main.id, 'goal_plan', {
        aim: 'Limits',
        parts: [asked('One'), asked('Two', { after: ['One'] }), asked('Open'), asked('Moved'), asked('Gone')],
      });

      await waitFor(() => page.goals.length, { what: 'the goal' });
      await press('width', { width: 4 });
      assert.equal((await press('start')).status, 200);

      for (const title of ['One', 'Open', 'Moved', 'Gone']) {
        await waitFor(() => page.sessions.get(part(title).chat)?.lastReplyAt, { what: `${title}, its first turn` });
      }

      const [one, open, went, gone] = ['One', 'Open', 'Moved', 'Gone'].map(title => part(title).chat);
      const tick = (id, how) => srv.post(`api/sessions/${id}/done`, how);
      const line = (id, said) => appendFileSync(page.sessions.get(id).file, `${JSON.stringify(said)}\n`);

      // a tick that can be taken back still, and is: nothing begins on it
      await tick(one, { done: true, hold: 1500 });
      await new Promise(done => setTimeout(done, 1000));
      assert.deepEqual([part('One').move.k, part('Two').chat], ['yours', null]);
      await tick(one, { done: false });

      // with a PR open it is that one's; one the board ticked, as it went on in another, or one deleted is not done
      line(open, prLinkLine({ id: open, url: PR }));
      await waitFor(() => part('Open').move.prs?.[0]?.state === 'open', { what: 'its PR' });
      await tick(open, { done: true });
      const at = new Date().toISOString();

      line(went, { type: 'continued-in', continuedInSessionId: main.id, sessionId: went, timestamp: at });
      await waitFor(() => page.sessions.get(went).done, { what: 'the one that went on elsewhere' });
      await srv.post(`api/sessions/${gone}/remove`, {});
      await tick(one, { done: true });

      const two = await waitFor(() => part('Two').chat && part('Two'), { what: 'Two, on your tick' });

      assert.equal(two.why, 'One is done');
      await moved('One', 'over');

      await waitFor(() => heard(main.id).some(text => /“Moved” stopped/.test(text)), {
        what: 'what did stop',
        timeout: 20_000,
      });

      assert.doesNotMatch(heard(main.id).join('\n'), /“(?:One|Open)” stopped/, 'no word of what you ticked');
      assert.deepEqual([part('One').move.said, part('Open').move.said], ['done', 'waits on a review']);
      assert.deepEqual([part('Moved').move.k, part('Gone').move.said], ['yours', 'its chat is gone']);
    } finally {
      page.close();
      await srv.stop();
    }
  });

  test(
    'a part that stands at Claude Code’s own question, whether to trust the folder, asks you',
    {
      timeout: 90_000,
    },
    async () => {
      const strange = join(tmpDir('peix-goal-trust-'), 'strange'); // while it is there the fake claude asks

      const { srv, page, main, repo, trust, call, press, part, moved, heard } = await board({
        ...{ FAKE_TRUST: strange, GOAL_TRUST_MS: '1500', GOAL_STUCK_MS: '4000' },
      });

      try {
        const gateway = join(repo, '..', 'gateway');

        mkdirSync(gateway);
        git(gateway, 'init', '-q', '-b', 'main');
        git(gateway, 'commit', '-q', '--allow-empty', '-m', 'a');

        const plan = { aim: 'Limits', parts: [asked('One', { folder: gateway }), asked('Two', { after: ['One'] })] };

        await call(main.id, 'goal_plan', plan);
        await waitFor(() => page.goals.length, { what: 'the goal' });
        writeFileSync(strange, '');
        assert.equal((await press('start')).status, 200);
        const one = await moved('One', 'ask');

        assert.deepEqual([one.move.said, one.move.trust], ['Claude Code asks whether to trust the folder', true]);

        // it stands there past what a part has to say something, and is not said to have ended
        await new Promise(done => setTimeout(done, 5000));
        assert.equal(part('One').move.k, 'ask');
        assert.deepEqual(heard(main.id), []);

        // answered in its drawer, it goes on as any
        trust(repo, gateway);
        const holder = srv.holders().find(({ sessionId }) => sessionId === one.chat);
        const ws = new WebSocket(srv.ws(`api/terminals/${holder.id}/ws`));

        await new Promise(done => ws.once('open', done));
        ws.send(JSON.stringify({ t: 'in', d: '1' }));
        await waitFor(() => page.sessions.get(one.chat)?.lastReplyAt, { what: 'its first turn' });
        ws.close();
        await moved('One', 'yours');
        assert.equal(part('One').move.said, 'its turn is over');
      } finally {
        page.close();
        await srv.stop();
      }
    },
  );

  test('a goal kept by the board of 2026-12-29, half done, goes on', { timeout: 90_000 }, async () => {
    const { srv, page, main, other, repo, prs, call } = await board();
    let now = null;

    try {
      const at = '2026-12-29T10:00:00.000Z';
      const told = { at, why: 'you started the plan', told: at, error: null, again: 0 };
      const words = { folder: repo, brief: 'Do it.', doneWhen: 'it is merged' };

      // its first part in the checkout itself, no worktree of its own; a decision with the chat's last words beside it
      const goal = {
        ...{
          id: 'a-goal-of-before',
          chat: main.id,
          aim: 'Limits',
          doneWhen: 'all is merged',
          at,
          planAt: at,
          width: 2,
        },
        parts: [
          {
            n: 1,
            title: 'One',
            ...words,
            branch: 'one',
            after: [],
            st: 'on',
            chat: other.id,
            tree: null,
            was: 'yours',
          },
          { n: 2, title: 'Two', ...words, branch: 'two', after: [1], st: 'wait' },
          { n: 3, title: 'Three', ...words, branch: 'three', after: [], st: 'plan' },
        ],
        decisions: [
          {
            n: 1,
            text: 'Per account',
            at,
            said: 'limits per account',
            saidAt: at,
            chat: main.id,
            by: null,
            toldTo: [],
          },
        ],
        ...{ moves: [{ at, n: 1, said: 'One started: you started the plan' }], owed: [], lookedAt: at },
        ...{ since: null, over: null, hold: null },
      };

      Object.assign(goal.parts[0], told);
      const db = new DatabaseSync(join(srv.dir, 'db', 'board.db'));

      db.prepare('INSERT INTO goals (id, doc, at) VALUES (?, ?, ?)').run(goal.id, JSON.stringify(goal), Date.parse(at));
      db.close();
      const mine = { title: 'One', author: { login: 'me', __typename: 'User' }, state: 'MERGED' };

      writeFileSync(prs, JSON.stringify({ 'acme/widgets#12': { ...mine, updatedAt: new Date().toISOString() } }));
      appendFileSync(page.sessions.get(other.id).file, `${JSON.stringify(prLinkLine({ id: other.id, url: PR }))}\n`);
      await srv.restart();
      now = await listen(srv);
      const part = title => now.goals[0]?.parts.find(one => one.title === title);

      // its merge read, what waited begins, told what was decided before
      const two = await waitFor(() => part('Two')?.chat && part('Two'), { what: 'Two' });

      assert.deepEqual([two.why, part('One').move.k, part('Three').move.k], ['One is merged', 'over', 'plan']);

      assert.deepEqual(
        [now.goals[0].decisions[0].text, now.goals[0].decisions[0].said],
        ['Per account', 'limits per account'],
      );

      await waitFor(() => now.sessions.get(two.chat)?.lastReplyAt, { what: 'its first turn' });
      assert.match(readFileSync(now.sessions.get(two.chat).file, 'utf8'), /Decided so far:\\n- Per account/);

      // its plan can be started, and changed
      assert.equal((await srv.post(`api/goal/${goal.id}/start`, { planAt: now.goals[0].planAt })).status, 200);
      await waitFor(() => part('Three').chat, { what: 'Three, at your press' });
      await call(main.id, 'goal_plan', { parts: [asked('Four')] });
      await waitFor(() => part('Four')?.move.k === 'plan', { what: 'a part more' });
    } finally {
      page.close();
      now?.close();
      await srv.stop();
    }
  });

  test('reached once every part is over: said once, till a part more', { timeout: 90_000 }, async () => {
    const { srv, page, main, call, press, part, moved } = await board();
    let again = null;

    try {
      await call(main.id, 'goal_plan', { aim: 'Limits per account', parts: [asked('One'), asked('Two')] });
      await waitFor(() => page.goals.length, { what: 'the goal' });
      await press('start');

      for (const title of ['One', 'Two']) {
        await waitFor(() => part(title).chat && page.sessions.get(part(title).chat)?.lastReplyAt, { what: title });
      }

      const said = () => page.alerts.filter(({ kind }) => kind === 'goal');

      assert.equal((await press('part', { n: 1, does: 'over' })).status, 200);
      await moved('One', 'over');
      await new Promise(done => setTimeout(done, 600));
      assert.deepEqual([page.goals[0].reached, said()], [null, []], 'one is left');

      assert.equal((await press('part', { n: 2, does: 'over' })).status, 200);
      await waitFor(() => page.goals[0].reached, { what: 'reached' });
      assert.equal(page.goals[0].seen, false);
      const [alert] = await waitFor(() => said().length && said(), { what: 'its alert' });

      assert.deepEqual(
        [alert.sessionId, alert.heading, alert.title, alert.snippet, alert.quiet],
        [main.id, 'Goal reached · widgets', 'Limits per account', 'All 2 parts are done', false],
      );

      // seen, and it stands after a restart with nothing said again
      assert.equal((await press('seen')).status, 200);
      await waitFor(() => page.goals[0].seen, { what: 'seen' });
      const { reached } = page.goals[0];

      await srv.restart();
      again = await listen(srv);
      await new Promise(done => setTimeout(done, 800));
      assert.deepEqual([again.goals[0].reached, again.goals[0].seen], [reached, true]);
      assert.deepEqual([said().length, again.alerts.filter(({ kind }) => kind === 'goal').length], [1, 0]);

      // more of it to do: not there yet
      await call(main.id, 'goal_plan', { parts: [asked('Three')] });
      await waitFor(() => !again.goals[0].reached, { what: 'one more to do' });
    } finally {
      page.close();
      again?.close();
      await srv.stop();
    }
  });

  test('a PR closed is said, and the part begun again or left out', { timeout: 90_000 }, async () => {
    const { srv, page, main, other, prs, call, press, part, moved, heard } = await board();

    try {
      await call(main.id, 'goal_plan', { aim: 'Limits', parts: [asked('One'), asked('Two', { after: ['One'] })] });
      await waitFor(() => page.goals.length, { what: 'the goal' });

      // a chat of yours, quiet for long, taken in: nobody is woken over it, and it is there to be told
      assert.equal((await press('take', { chat: other.id })).status, 200);
      const old = await waitFor(() => page.goals[0].parts.find(({ chat }) => chat === other.id), { what: 'taken in' });

      assert.equal(old.told, false);
      await press('start');
      const one = await waitFor(() => part('One').chat && part('One'), { what: 'One' });

      await waitFor(() => page.sessions.get(one.chat)?.lastReplyAt, { what: 'its first turn' });
      assert.match((await press('part', { n: one.n, does: 'cut' })).body.error, /a chat has it/);

      writeFileSync(
        prs,
        JSON.stringify({
          'acme/widgets#12': { state: 'CLOSED', title: 'One', author: { login: 'me', __typename: 'User' } },
        }),
      );

      appendFileSync(page.sessions.get(one.chat).file, `${JSON.stringify(prLinkLine({ id: one.chat, url: PR }))}\n`);
      await waitFor(() => part('One').move.lost, { what: 'that it was closed' });
      assert.equal(part('One').move.said, 'its PR was closed, not merged');
      await waitFor(() => heard(main.id).length, { what: 'the main chat told' });
      assert.match(heard(main.id).join('\n'), /“One” stopped: its PR was closed, not merged\./);
      assert.doesNotMatch(heard(main.id).join('\n'), new RegExp(old.title));

      assert.equal((await press('part', { n: one.n, does: 'start' })).status, 200);

      const anew = await waitFor(() => part('One').chat !== one.chat && part('One').chat && part('One'), {
        what: 'anew',
      });

      assert.equal(anew.why, 'you started it again');
      await moved('One', 'yours').catch(() => {}); // its turn over, or at work: either will do here

      // the goal's card muted: a part's question calls nobody
      assert.equal((await srv.post(`api/sessions/${main.id}/mute`, { on: true })).status, 200);
      await waitFor(() => page.sessions.get(main.id).muted, { what: 'muted' });
      await waitFor(() => page.sessions.get(anew.chat)?.lastReplyAt, { what: 'its first turn' });
      await press('say', { n: one.n, text: '/permission' });
      await moved('One', 'ask');

      const alert = await waitFor(() => page.alerts.find(({ kind }) => kind === 'needs-input'), { what: 'its alert' });

      assert.deepEqual([alert.quiet, alert.muted], [true, true]);

      // its chat gone, it can be left out, and what waited for it waits no longer
      assert.equal((await press('part', { n: 9, does: 'cut' })).status, 409);
    } finally {
      page.close();
      await srv.stop();
    }
  });
});
