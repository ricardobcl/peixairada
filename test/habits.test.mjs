// What you repeat by hand, and a loop's last week (2026-12-24, server/loops/habits.mjs, week.mjs): which words count, two
// ways of saying one thing; then a server whose chats have a week of them. One offer, the oftenest; its week played
// back; Never, which outlives a restart and the same thing in other words; the next only the day after; a yes that makes
// the loop. The week of a clock's loop, an environment rebase by what merged, a review loop by its PRs' history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import './env.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { chatLines, makeFixture } from '../scripts/fixture.mjs';

const { alike, rebaseWords } = await import('../server.mjs');

test('the words of a habit', () => {
  const typed = [
    'rebase it',
    'now rebase onto main and push',
    'faz rebase disto',
    'the database is down',
    `${'x'.repeat(301)} rebase`,
  ];

  assert.equal(rebaseWords(typed.map(text => ({ text }))).length, 3);
  assert.ok(alike('check the failing jobs of the night', 'Check the failing jobs last night'));
  assert.ok(!alike('check the failing jobs of the night', 'write the weekly report of the team'));
  assert.ok(!alike('yes', ''));
});

const DAY = 86_400_000;

/** A chat that a week of your words went into. */
const chat = (cwd, words, more = {}) => ({
  cwd,
  prompt: words[0].text,
  reply: 'Done.',
  at: new Date(words[0].at + 60_000),
  ...more,

  lines: id =>
    words
      .slice(1)
      .flatMap(({ text, at }) => chatLines({ id, cwd, prompt: text, reply: 'Done.', at: new Date(at + 60_000) })),
});

/** `days` ago at `hour`, never in the future. */
const when = (days, hour, minute = 0) => {
  const date = new Date(Date.now() - days * DAY);

  date.setHours(hour, minute, 0, 0);
  return date.getTime();
};

const pr = number => `https://github.com/acme/widgets/pull/${number}`;

/** A checkout of acme/widgets with a merge on two of the last days. */
function repo() {
  const cwd = join(tmpDir('peix-habit-'), 'widgets');

  execFileSync('git', ['init', '-q', '-b', 'main', cwd]);

  for (const days of [20, 4, 2]) {
    const date = new Date(when(days, 3)).toISOString();

    execFileSync(
      'git',
      [
        '-C',
        cwd,
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@t',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-q',
        '--allow-empty',
        '-m',
        'a merge',
      ],
      {
        env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date },
      },
    );
  }

  execFileSync('git', ['-C', cwd, 'update-ref', 'refs/remotes/origin/main', 'main']);
  execFileSync('git', ['-C', cwd, 'remote', 'add', 'origin', 'https://github.com/acme/widgets.git']);
  return cwd;
}

test('one offer a day off your own words, its week played back, and an answer that stays', async () => {
  const claudeDir = tmpDir('peix-habits-');
  const dir = tmpDir('peix-habits-state-');
  const cwd = repo();

  makeFixture(claudeDir, [
    chat(cwd, [
      { text: `rebase ${pr(11)}`, at: when(5, 10) },
      { text: `rebase ${pr(12)} too`, at: when(4, 11) },
      { text: `rebase ${pr(11)} again`, at: when(2, 12) },
      { text: `now rebase ${pr(13)}`, at: when(1, 9) },
      { text: `now rebase ${pr(13)} please`, at: when(1, 9, 5) },
    ]),
    // the same words on three days, near nine
    chat(cwd, [
      { text: 'list the jobs that failed overnight', at: when(5, 9) },
      { text: 'list the jobs that failed last night, overnight', at: when(3, 9, 20) },
      { text: 'list the jobs that failed overnight please', at: when(1, 8, 50) },
    ]),
  ]);

  const env = { HABITS_MS: '100', LOOPS_TICK_MS: '100' };
  let srv = await startTestServer({ claudeDir, dir, keep: true, env });
  const loops = async () => (await srv.api('api/loops')).body;
  const offered = what => waitFor(async () => (await loops()).habit, { what });

  try {
    const offer = await offered('an offer');

    assert.equal(offer.kind, 'rebase');
    assert.equal(offer.says, 'You typed “rebase” 5 times in the last week, for 3 PRs');
    assert.deepEqual(offer.loop, { do: 'goal', goal: 'rebase', args: {} });

    const { status, body: week } = await srv.post('api/loops/week', { loop: offer.loop });

    assert.equal(status, 200, JSON.stringify(week));
    assert.equal(week.days.length, 7);

    // the two of one PR minutes apart are one
    assert.deepEqual(
      week.days.map(({ runs }) => runs.map(({ name }) => name)),
      [[], ['widgets#11'], ['widgets#12'], [], ['widgets#11'], ['widgets#13'], []],
    );

    assert.equal(week.said, 'It would have run 4 times: all asked for by hand.');

    assert.equal(
      (await loops()).loops.some(loop => loop.goal === 'rebase'),
      false,
      'nothing was made for it',
    );

    assert.equal((await srv.post('api/loops/habits/never', {})).status, 200);
    assert.equal((await loops()).habit, null);
    assert.equal((await srv.post('api/loops/habits/yes', {})).status, 409);
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal((await loops()).habit, null, 'one a day');
    await srv.stop();

    // the next day, by its own file: never stands, and the next one comes up
    const file = join(dir, 'loops.json');

    await waitFor(() => existsSync(file), { what: 'kept' });
    const kept = JSON.parse(readFileSync(file, 'utf8'));

    assert.deepEqual(
      kept.habits.never.map(({ kind }) => kind),
      ['rebase'],
    );

    kept.habits.day = 0;
    writeFileSync(file, JSON.stringify(kept));
    srv = await startTestServer({ claudeDir, dir, keep: true, env });
    const next = await offered('the next');

    assert.equal(next.kind, 'words');
    assert.match(next.says, /^You typed “list the jobs.*” on 3 days in the last week, around 09:00, in widgets$/);
    assert.equal(next.loop.do, 'read');
    assert.match(next.loop.when.cron, /^0 9 \* \* (?:1-5|\*)$/);
    const yes = await srv.post('api/loops/habits/yes', {});

    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal((await loops()).loops.find(loop => loop.id === yes.body.loop.id).on, true);
    assert.equal((await loops()).habit, null);
  } finally {
    await srv.stop();
  }
});

test('the week of a clock, of an environment rebase, of a review; what has none says why', async () => {
  const cwd = repo();
  const dir = tmpDir('peix-week-');

  const event = (kind, who, at, more = {}) => ({
    id: `${kind}:${at}`,
    k: kind,
    w: who,
    a: new Date(at).toISOString(),
    ...more,
  });

  writeFileSync(
    join(dir, 'state.json'),
    JSON.stringify({
      prLogs: {
        [pr(21)]: {
          ev: [
            event('opened', 'ana', when(4, 10)),
            event('ask', null, when(4, 10, 2)),
            event('review', '', when(4, 12), { s: 'CHANGES_REQUESTED' }),
            event('push', 'ana', when(2, 10)),
            event('push', 'ana', when(2, 10, 5)),
          ],
          r: [],
          v: 1,
        },
        [pr(22)]: {
          ev: [
            event('opened', '', when(5, 10)),
            event('review', 'ana', when(3, 10), { s: 'CHANGES_REQUESTED' }),
            event('ci', null, when(1, 10), { s: 'fail' }),
          ],
          r: [],
          v: 1,
        },
      },
    }),
  );

  const srv = await startTestServer({ dir });

  try {
    const week = async body => {
      const { status, body: got } = await srv.post('api/loops/week', body);

      assert.equal(status, 200, JSON.stringify(got));
      return { ...got, runs: got.days.map(({ runs }) => runs.map(({ s, name }) => `${s} ${name}`)) };
    };

    const goal = (kind, args, more = {}) => ({ loop: { do: 'goal', goal: kind, args, ...more } });
    const env = await week(goal('env', {}, { cwd, when: { cron: '0 0 * * *' } }));

    assert.equal(env.runs.flat().filter(run => run === 'done widgets').length, 2, 'the two days something merged');
    assert.match(env.said, /^It would have run 7 times: 2 with branches to rebase, 5 with nothing to do\.$/);

    const review = await week(goal('repo', { repo: 'acme/widgets' }));

    assert.deepEqual(review.runs.flat(), ['ask widgets#21', 'ask widgets#21'], 'opened, then pushed to');

    assert.deepEqual((await week(goal('repo', { repo: 'acme/widgets', asks: 'need' }))).runs.flat(), [
      'done widgets#21',
      'done widgets#21',
    ]);

    assert.deepEqual((await week(goal('mine', {}))).runs.flat(), ['ask widgets#22', 'ask widgets#22']);
    assert.equal((await week({ auto: 'early' })).said, 'It would have run once: read, and waiting for you.');
    assert.equal((await week({ auto: 'looks' })).runs.flat().length, 4);

    const slack = await week(
      goal(
        'slack',
        { who: [{ id: 'C0PAY', name: 'payments-dev', kind: 'channel' }] },
        { when: { cron: '*/15 9-18 * * *' } },
      ),
    );

    assert.equal(slack.runs[0][0], 'run 40 looks at Slack', 'many a day are a count');
    assert.match((await week({ id: 'away-asker' })).note, /is not kept/);
    assert.match((await week({ id: 'morning-catch' })).said, /^It would have run \d times/);
    assert.equal((await srv.post('api/loops/week', { loop: { do: 'goal', goal: 'nothing' } })).status, 400);
  } finally {
    await srv.stop();
  }
});
