// The weekly figures (scripts/assess.mjs): what a week's transcripts, log and saved PRs come to; a week kept past its
// transcripts; a change held to the weeks either side of it; a trial held to the days each part was used; and nothing quoted of a chat in no folder.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';
import { judge } from '../scripts/assess.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/assess.mjs', import.meta.url));

/** Last week's Tuesday at `hour`:`minute`, as the transcripts and the log write a time. */
function tuesday(hour, minute = 0) {
  const date = new Date();

  date.setDate(date.getDate() - ((date.getDay() + 6) % 7) - 6);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

const dayBefore = (iso, days) => {
  const date = new Date(iso);

  date.setDate(date.getDate() - days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
};

let made = 0;

const said = (at, text, more = {}) => ({
  type: 'user',
  uuid: `line-${++made}`,
  timestamp: at,
  origin: { kind: 'human' },
  promptSource: 'typed',
  message: { role: 'user', content: text },
  ...more,
});

const reply = (at, text) => ({
  type: 'assistant',
  uuid: `line-${++made}`,
  timestamp: at,
  message: { role: 'assistant', model: 'fixture-1', stop_reason: 'end_turn', content: [{ type: 'text', text }] },
});

function mac() {
  const dir = tmpDir('peix-assess-');
  const claude = join(dir, 'claude');
  const project = join(claude, 'projects', '-work-widgets');
  const state = join(dir, 'state', 'state.json');

  mkdirSync(project, { recursive: true });
  mkdirSync(join(dir, 'state'));
  writeFileSync(state, '{}');

  const chat = (name, lines) =>
    writeFileSync(join(project, `${name}.jsonl`), lines.map(line => `${JSON.stringify(line)}\n`).join(''));

  const run = (...args) =>
    spawnSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        CLAUDE_DIR: claude,
        STATE_FILE: state,
        DB_FILE: join(dir, 'none.db'),
        CONFIG_FILE: join(dir, 'config.json'),
        APP_LOG: join(dir, 'app.log'),
      },
    });

  return {
    dir,
    state,
    chat,
    run,
    weeks: () => JSON.parse(readFileSync(join(dir, 'state', 'assess', 'weeks.json'), 'utf8')),
  };
}

test('a week’s figures, off its transcripts, log and PRs', () => {
  const { dir, state, chat, run, weeks } = mac();
  const cwd = '/work/widgets';

  const lines = [
    said(tuesday(10), 'look at the build', { cwd }),
    reply(tuesday(10, 5), 'It fails on a missing file. Want me to push the fix?'),
    said(tuesday(10, 25), 'yes', { cwd }),
    reply(tuesday(10, 30), 'Pushed. It is green.'),
    said(
      tuesday(11),
      'check again\n\n[peixAIrada typed this: widgets#12 moved. If nothing here needs me, begin your answer with “Nothing new”.]',
      { cwd },
    ),
    reply(tuesday(11, 1), 'Nothing new.'),
  ];

  chat('one', lines);
  chat('two', [...lines, said(tuesday(12), 'check again', { cwd })]); // a /branch: the lines it copied count once
  chat('own', [said(tuesday(13), 'the family matter', { cwd: join(dir, 'state', 'no folder') })]);

  writeFileSync(
    join(dir, 'app.log'),
    [
      `${tuesday(10, 5)} alert: kind=reply project=widgets focused=false quiet=false`,
      `${tuesday(10, 30)} alert: kind=reply project=widgets focused=false quiet=true`,
      `${tuesday(10, 40)} pane: gh:https://github.com/acme/widgets/pull/12 focus=-`,
      `${tuesday(10, 41)} pane: hidden focus=- pages=1`,
      '',
    ].join('\n'),
  );

  const opened = { k: 'opened', w: 'sam', a: tuesday(8) };
  const round = { from: tuesday(9), end: tuesday(11), how: 'answered' };

  writeFileSync(
    state,
    JSON.stringify({ prLogs: { pr: { ev: [opened, { k: 'review', a: tuesday(11) }], r: [round] } } }),
  );

  const { stdout, stderr, status } = run();

  assert.equal(status, 0, stderr);
  const week = Object.values(weeks()).at(-1);

  assert.equal(week.days, 1);
  assert.equal(week.words, 4, 'the board’s own words are none of yours, and a copy’s are said once');
  assert.equal(week.goes, 1);
  assert.equal(week.goWait, 20);
  assert.equal(week.again, 1);
  assert.equal(week.looks, 1);
  assert.equal(week.looksNothing, 100);
  assert.equal(week.banners, 1, 'a quiet one rang for nobody');
  assert.equal(week.prVisits, 1);
  assert.equal(week.prHours, 2);
  assert.equal(week.firstReview, 3);
  assert.equal(week.tokens, null, 'no database, no figure');
  assert.match(stdout, /\| push \| 1 \| 1 \| 0 \| 0 \|/);
  assert.doesNotMatch(stdout, /family/, 'a chat in no folder is counted, never quoted');
  assert.equal(statSync(join(dir, 'state', 'assess', 'weeks.json')).mode & 0o777, 0o600);
});

test('a week is kept past its transcripts, and a change is held to it', () => {
  const { dir, chat, run, weeks } = mac();
  const old = dayBefore(tuesday(10), 1 + 7 * 9);

  mkdirSync(join(dir, 'state', 'assess'));
  writeFileSync(join(dir, 'state', 'assess', 'weeks.json'), JSON.stringify({ [old]: { days: 5, goWait: 42 } }));
  chat('one', [said(tuesday(10), 'look at the build', { cwd: '/work/widgets' })]);

  const wrong = run('--change', 'foot-yes', '--moves', 'speed', '--want', 'down', '--what', 'A yes at the foot');

  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /--moves is one of/);

  const on = dayBefore(tuesday(10), 14);

  assert.equal(
    run('--change', 'foot-yes', '--on', on, '--moves', 'goWait', '--want', 'down', '--what', 'A yes at the foot')
      .status,
    0,
  );

  const { stdout } = run();

  assert.equal(weeks()[old].goWait, 42);
  assert.match(stdout, /\*\*foot-yes\*\* .* Before: 42\. After: –\. too early: 0 whole weeks since\./);
  run('--drop', 'foot-yes');
  assert.match(run().stdout, /None is followed yet/);
});

test('a trial is held to the days each part was used, and says so only once over', () => {
  const { dir, chat, run } = mac();
  const db = new DatabaseSync(join(dir, 'none.db'));

  chat('one', [said(tuesday(10), 'look at the build', { cwd: '/work/widgets' })]);
  db.exec('CREATE TABLE uses (day TEXT, what TEXT, place TEXT, times INTEGER, failed INTEGER)');
  const use = db.prepare("INSERT INTO uses VALUES (?, ?, 'else', ?, 0)");
  const day = back => dayBefore(new Date().toISOString(), back);

  for (const back of [12, 9, 8, 5, 4]) use.run(day(back), 'fish:open', 1); // the first is before it
  use.run(day(8), 'fish:ask', 9); // many on one day is one day
  db.close();

  const trial = (...more) =>
    run(
      '--trial',
      'fish',
      '--on',
      day(10),
      '--uses',
      'fish:open',
      '--uses',
      'fish:ask',
      '--what',
      'Its parts.',
      ...more,
    );

  assert.match(trial().stderr, /--on and --until are days/);
  assert.equal(trial('--until', day(0)).status, 0);
  assert.match(run().stdout, /\*\*fish\*\* .* Not over: say nothing of it/);
  assert.equal(trial('--until', day(3)).status, 0);

  assert.match(
    run().stdout,
    /fish:open on 4 \(4×\), fish:ask on 1 \(9×\)\. Over\. .*which to take out: fish:ask\. They decide\./,
  );

  run('--drop', 'fish');
  assert.doesNotMatch(run().stdout, /On trial/);
});

test('the plugins’ places over every day kept, not the last week alone', () => {
  const { dir, chat, run } = mac();
  const db = new DatabaseSync(join(dir, 'none.db'));

  chat('one', [said(tuesday(10), 'look at the build', { cwd: '/work/widgets' })]);
  db.exec('CREATE TABLE uses (day TEXT, what TEXT, place TEXT, times INTEGER, failed INTEGER)');
  const use = db.prepare('INSERT INTO uses VALUES (?, ?, ?, ?, 0)');
  const day = back => dayBefore(new Date().toISOString(), back);

  use.run(day(40), 'place:devices-list', 'rail', 1);
  use.run(day(39), 'place:devices-list', 'menu', 2);
  use.run(day(39), 'place:devices-list', 'launcher', 1);
  use.run(day(1), 'place:queues-topics', 'menu', 9);
  use.run(day(1), 'tab:devices-screen', 'else', 1);
  use.run(day(1), 'tab:file', 'words', 5);
  db.close();

  assert.match(
    run().stdout,
    new RegExp(
      `places and tabs opened since ${day(40)}: devices-list on 2 days \\(4×\\), queues-topics on 1 day \\(9×\\), devices-screen beside a chat on 1 day \\(1×\\)\\.`,
    ),
  );
});

test('moved only when it leaves the weeks before it', () => {
  const start = new Date('2026-11-02T00:00:00').getTime();

  const weeks = values =>
    values.map((goWait, index) => {
      const from = new Date(start);

      from.setDate(from.getDate() + index * 7);
      return { from: from.getTime(), whole: true, figures: { goWait } };
    });

  const change = { on: '2026-11-18', moves: 'goWait', want: 'down' }; // in the third week, which is on neither side
  const say = values => judge(change, weeks(values)).said;

  assert.match(say([6, 9, 1, 2]), /too early/);
  assert.match(say([6, 9, 1, 7, 8]), /no move/);
  assert.equal(say([6, 9, 1, 2, 3]), 'moved as wanted');
  assert.equal(say([6, 9, 1, 12, 14]), 'moved the wrong way');
  assert.match(judge({ ...change, on: '2026-11-03' }, weeks([6, 9])).said, /nothing to hold it to/);
});
