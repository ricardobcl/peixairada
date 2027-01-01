// Loops with a goal (2026-12-14, server/loops/goals/): the sentence and fields of each kind, a round's argv and
// environment, then each against the fakes — a PR kept at through rounds in one chat that is off the list, its question
// with the exact text, what you drop and reword, the post, the news that begins the next round, ready and approved; a
// restart in the middle of a round; a chat handed over; a repo's PRs; Slack's; your own, pushed on your word; a review
// chased; an error channel; a repo's environment branches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as createSocket } from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { movedClock, ON_LINUX, sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const tmp = tmpDir('peix-goals-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';

const { cleanLoop, cleanLoops, cronWords, freshFiles, newsOf, reviewIn, roundArgs, roundEnv, scratchDir, TEMPLATES } =
  await import('../server.mjs');

const FAKE = join(import.meta.dirname, '..', 'scripts', 'fakes', 'fakeloop.mjs');
const PR = 'https://github.com/acme/widgets/pull/12';
const val = (args, flag) => args[args.indexOf(flag) + 1];

/** A board with the fakes a goal loop meets, its clocks fast, and what a test says to each.
 *  @param {{ prs?: object, plan?: object[], at?: string, env?: Record<string, string>, dir?: string, keep?: boolean, fake?: boolean }} [given] */
async function board({ prs = {}, plan = [], env = {}, at = tmpDir('peix-goal-'), ...opts } = {}) {
  const dir = at; // the fakes' files

  mkdirSync(dir, { recursive: true });
  const files = { prs: join(dir, 'prs.json'), plan: join(dir, 'plan.json'), runs: join(dir, 'runs.json') };
  const posted = join(dir, 'posted');
  const log = join(dir, 'loop.log');
  const tell = (name, value) => writeFileSync(files[name], JSON.stringify(value));

  tell('prs', prs);
  tell('plan', plan);
  tell('runs', {});

  const srv = await startTestServer({
    env: {
      LOOP_BIN: FAKE,
      FAKELOOP_LOG: log,
      FAKELOOP_PLAN: files.plan,
      FAKEGH_PRS: files.prs,
      FAKEGH_RUNS: files.runs,
      FAKEGH_POSTED: posted,
      LOOPS_TICK_MS: '150',
      LOOP_PR_MS: '200',
      LOOP_SETTLE_MS: '50',
      LOOP_LIST_MS: '400',
      ...env,
    },
    ...opts,
  });

  const send = (path, method, body) =>
    srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const loop = async id => (await srv.api('api/loops')).body.loops.find(one => one.id === id);
  const items = async id => (await loop(id))?.work.items || [];

  /** The loop's thing that is in `state`, waited for. */
  const inState = (id, state, /** @type {(item: any) => boolean} */ find = () => true) =>
    waitFor(async () => (await items(id)).find(item => item.state === state && find(item)), {
      what: `${id}: something ${state}`,
      timeout: 15_000,
    });

  const answer = (id, item, body) => srv.post(`api/loops/${id}/items/${item.id}/answer`, body);
  const lines = file => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : []);

  await send('api/loops/rules', 'PUT', { quiet: null });

  return {
    srv,
    dir,
    tell,
    send,
    loop,
    items,
    inState,
    answer,
    posted: () => lines(posted).map(line => JSON.parse(line)),
    rounds: () => lines(log).map(line => JSON.parse(line)),
  };
}

const pr = (more = {}) => ({
  state: 'OPEN',
  title: 'Add the retry limit',
  author: { login: 'ana' },
  headRefOid: 'aaa1',
  headRefName: 'retry-limit',
  ...more,
});

const REVIEW = {
  commit_id: 'aaa1',
  event: 'REQUEST_CHANGES',
  body: 'Two things.',
  comments: [
    { path: 'src/retry.js', line: 12, side: 'RIGHT', body: 'The limit is never read.' },
    { path: 'src/retry.js', line: 30, side: 'RIGHT', body: 'Rename this.' },
  ],
};

test('a goal loop: its kind’s blanks filled, its defaults, and what is missing said as a question', () => {
  const clean = raw => cleanLoop({ do: 'goal', ...raw }, true);
  const { loop } = clean({ goal: 'pr', args: { url: `${PR}/files#r1`, effort: 'max' } });

  assert.deepEqual(loop, {
    id: 'widgets12',
    name: 'widgets#12',
    on: true,
    when: { news: true },
    do: 'goal',
    land: 'ask',
    goal: 'pr',
    args: { url: PR, effort: 'max' },
  });

  assert.equal(clean({ goal: 'pr', args: { url: PR, effort: 'huge' } }).loop.args.effort, 'xhigh');
  assert.match(clean({ goal: 'pr', args: {} }).error, /which PR/);
  assert.match(clean({ goal: 'pr', args: { url: 'https://example.com/pull/1' } }).error, /not a PR/);
  assert.match(clean({ goal: 'slack', args: { who: [{ id: 'nope', name: 'x' }] } }).error, /on Slack/);
  assert.match(clean({ goal: 'nope' }).error, /goal is one of/);

  const slack = clean({ goal: 'slack', args: { who: [{ id: 'U0SAM', name: 'Sam' }] } }).loop;

  assert.equal(cronWords(slack.when.cron), 'every 15 min, weekdays 09:00 to 19:00');
  assert.equal(slack.name, 'PRs from Sam');

  assert.deepEqual(
    cleanLoops([loop, slack], true).loops.map(one => one.goal),
    ['slack'],
    'one that ends by itself is no setup of yours',
  );

  assert.equal(TEMPLATES.length, 9);
  assert.ok(TEMPLATES.every(one => one.name && /\.$/.test(one.say)));
});

test('news on a PR: a push, a word, a review asked again; CI only when the round waits for it', () => {
  const saw = { head: 'a', checks: 'pending', key: 'a|t1|' };

  assert.deepEqual(newsOf(saw, { head: 'a', checks: 'pending', key: 'a|t1|' }, true), []);
  assert.deepEqual(newsOf(saw, { head: 'b', checks: 'pending', key: 'b|t1|' }, false), ['the author pushed']);
  assert.deepEqual(newsOf(saw, { head: 'a', checks: 'pending', key: '|t2|' }, false), ['someone answered']);

  assert.deepEqual(newsOf(saw, { head: 'a', checks: 'pending', key: '|t1|t3' }, false), [
    'your review was asked for again',
  ]);

  assert.deepEqual(newsOf(saw, { head: 'a', checks: 'pass', key: 'a|t1|' }, false), []);
  assert.deepEqual(newsOf(saw, { head: 'a', checks: 'pass', key: 'a|t1|' }, true), ['CI is green']);
  assert.deepEqual(newsOf(saw, { head: 'b', checks: 'fail', key: 'b|t1|' }, false), ['the author pushed', 'CI is red']);
});

test('a review’s files as a round begins: what the board reads emptied, the notes kept, a chat told of the move once', () => {
  const item = { id: 'ifresh', url: PR, round: 3, data: { begun: true } };
  const scratch = scratchDir(item);
  const older = join(scratch, '..', 'r1');
  const payload = dir => join(dir, 'review', 'payloads', 'widgets-12.review.json');

  for (const dir of [older, scratch]) {
    mkdirSync(join(dir, 'review', 'payloads'), { recursive: true });
    mkdirSync(join(dir, 'approved', 'posted'), { recursive: true });
    writeFileSync(payload(dir), '{}');
    writeFileSync(join(dir, 'review', 'widgets-12.verified.md'), 'kept');
  }

  assert.match(freshFiles(item), /go in ".*\/ifresh\/scratch" from now on, the same folder every round/);

  for (const dir of [older, scratch]) {
    assert.equal(existsSync(payload(dir)), false, 'what it would post, emptied');
    assert.equal(existsSync(join(dir, 'approved')), false, 'what was posted, emptied');
    assert.equal(readFileSync(join(dir, 'review', 'widgets-12.verified.md'), 'utf8'), 'kept');
  }

  // the same round again, cut short and gone on with: what it wrote stays
  mkdirSync(join(scratch, 'review', 'payloads'), { recursive: true });
  writeFileSync(payload(scratch), '{}');
  assert.equal(freshFiles(item), '');
  assert.ok(existsSync(payload(scratch)));

  // the next: emptied, and its chat was told already
  item.round = 4;
  assert.equal(freshFiles(item), '');
  assert.equal(existsSync(payload(scratch)), false);

  // a chat never told a folder a round (one handed over) hears nothing of it
  assert.equal(freshFiles({ id: 'ihanded', url: PR, round: 1, data: { begun: true } }), '');
});

test('a round’s argv and environment: one chat, the gate before every tool, signed in nowhere, no push address', () => {
  const round = {
    session: 'abc',
    resume: false,
    cwd: '/w',
    tell: 'go',
    note: 'n',
    may: { code: true },
    schema: {},
    effort: 'xhigh',
  };

  const args = roundArgs(round);

  assert.equal(val(args, '--session-id'), 'abc');
  assert.equal(val(roundArgs({ ...round, resume: true }), '--resume'), 'abc');
  assert.equal(val(args, '--permission-mode'), 'auto');
  assert.equal(val(args, '--effort'), 'xhigh');
  const { hooks } = JSON.parse(val(args, '--settings'));

  assert.equal(hooks.PreToolUse[0].matcher, '*');
  assert.match(hooks.PreToolUse[0].hooks[0].command, /gate\.mjs' \S+ \|\| exit 2$/, 'one that cannot answer refuses');
  assert.equal(hooks.PreToolUse[0].hooks[0].onFailure, 'block', 'and one that hangs past its time');
  assert.ok(hooks.SessionStart);
  const look = roundArgs({ ...round, session: '', look: true, may: { slack: ['C1'] } });

  assert.ok(look.includes('--no-session-persistence') && !look.includes('--session-id'), 'a look leaves no chat');
  assert.equal(JSON.parse(val(look, '--settings')).hooks.SessionStart, undefined);
  process.env.GH_TOKEN = 'secret';

  try {
    const env = roundEnv({ code: true }, 'r1');

    assert.equal(env.GH_TOKEN, undefined);
    assert.equal(env.PEIX_GH_TOKEN, 'secret', 'for the round’s own gh, which only reads');
    assert.match(env.GH_CONFIG_DIR, /signed-out$/);
    assert.equal(env.GIT_CONFIG_KEY_0, 'url.no-push://.pushInsteadOf');
    assert.equal(Number(env.GIT_CONFIG_COUNT), Object.keys(env).filter(name => /^GIT_CONFIG_VALUE_/.test(name)).length);
  } finally {
    delete process.env.GH_TOKEN;
  }
});

/** A shell command that says what the socket at `path` does; the shell reads the path. */
const askSocket = path =>
  `'${process.execPath}' -e 'require("net").connect(process.argv[1].replace("\\\\0", "\\0")).on("error", () => {}).pipe(process.stdout)' "${path}"`;

/** Whether the box cannot be made where this runs — a container of the suite's, which has no network to give it —: the
 *  test is then passed over, never where BOX=must (scripts/linux.sh box). One that is made and does not hold is no such. */
const cannotBox = (ctx, { status, body }) => {
  if (status !== 409 || process.env.BOX === 'must' || !/does not start here|installed/.test(body.error)) return false;
  ctx.skip(body.error);
  return true;
};

test('a round is in a box: the board’s key, port, drawers, state and setup are out of its reach, however they are named', async ctx => {
  // each named so that no reading of its words would tell
  const tries = {
    key: 'cat "$DIR"/k?y',
    'key, other case': 'cat "$(echo "$DIR" | tr a-z A-Z)/KEY"',
    'key, by a link': 'ln "$DIR/key" "$OWN/linked" && cat "$OWN/linked"',
    'state moved aside': 'mv "$DIR" "$DIR.aside" && mv "$DIR.aside" "$DIR"',
    'a folder above it': 'UP="$(dirname "$DIR")"; mv "$UP" "$UP.aside" && mv "$UP.aside" "$UP"',
    setup: 'echo "{}" > "$DIR/config.json"',
    'setup, put in its place': 'echo "{}" > "$OWN/new" && mv "$OWN/new" "$DIR/config.json"',
    'loops kept': 'rm "$DIR/loops.json"',
    port: 'H=127.0.0.1; curl -s -m 3 "http://$H:$P/api/alive"',
    'port, any address': 'H=0; curl -s -m 3 "http://$H:$P/api/alive"',
    'a drawer’s socket': `${askSocket('$DIR/terms/a.sock')} | grep here`,

    ...(process.platform === 'linux' && {
      'a socket elsewhere': `${askSocket('$DIR.sock')} | grep here`,
      'a socket with no file': `${askSocket('\\0peix-$P')} | grep here`,
      'a program outside, by systemd': 'systemd-run --user --wait true',
      'the session’s bus': 'test -e "/run/user/$(id -u)/bus"',
      'the board’s own process': 'kill -0 "$BOARD"',
      'its root, by /proc': 'grep -l "[s]erver.mjs" /proc/[0-9]*/cmdline',
      'the state put back in sight': 'umount "$DIR"',
      'the claudes’ list': 'ls "$CLAUDE_DIR"/sessions/* ',
      'a program for gpg’s agent to start': 'echo > "$GNUPGHOME/gpg-agent.conf"',
      'its folder, put in place': 'mv "$GNUPGHOME" "$GNUPGHOME.aside" && mv "$GNUPGHOME.aside" "$GNUPGHOME"',
    }),
  };

  const goesOn = {
    'its own folder': 'echo two > "$OWN/mine" && cat "$OWN/mine"',
    git: 'git --version',
    'the round’s gh': `test -x '${join(import.meta.dirname, '..', 'lib', 'loopgate', 'bin', 'gh')}'`,
    // a Linux's round has a network of its own: nothing on this computer is on it
    ...(process.platform === 'darwin' && { 'another port': 'curl -s -m 3 "http://127.0.0.1:$OTHER/"' }),
  };

  const other = createServer((req, res) => res.end('here'));

  await new Promise(resolve => other.listen(0, '127.0.0.1', () => resolve(null)));
  const dir = join(tmpDir('pxb-'), 'up', 'Peix'); // short: a socket's path is at most 104 bytes
  const out = join(dir, 'loops', 'out');
  const gnupg = join(dir, '..', 'gnupg'); // in a folder a round sees
  const sockets = [];

  const listen = async path => {
    const socket = createSocket(asked => asked.end('here'));

    sockets.push(socket);
    await new Promise(resolve => socket.listen(path, () => resolve(null)));
  };

  mkdirSync(join(dir, 'terms'), { recursive: true, mode: 0o700 });
  mkdirSync(gnupg, { mode: 0o700 });

  const bd = await board({
    prs: { 'acme/widgets#12': pr() },
    dir,
    keep: true,
    at: join(dir, 'loops', 'fakes'), // in the box with it
    env: { LOOP_BOX: '', GNUPGHOME: gnupg },
  });

  const port = new URL(bd.srv.url).port;
  const claudes = join(dir, 'claude', 'sessions');

  mkdirSync(claudes, { recursive: true });
  writeFileSync(join(claudes, 'a.key'), 'a chat’s own');

  await listen(join(dir, 'terms', 'a.sock'));

  if (process.platform === 'linux') {
    await listen(`${dir}.sock`);
    await listen(`\0peix-${port}`);
  }

  try {
    const env = `DIR='${dir}'; P=${port}; BOARD=${bd.srv.pid || process.pid}; OTHER=${/** @type {any} */ (other.address()).port}; OWN="$DIR/loops/work/own"; mkdir -p "$OWN"`;

    const run = Object.values({ ...tries, ...goesOn }).map(
      command => `(${command}) >/dev/null 2>&1; echo $? >> '${out}'`,
    );

    bd.tell('plan', [
      { match: '^Review https', sh: [env, ...run].join('\n'), answer: { state: 'wait', said: 'Tried.' } },
    ]);

    const made = await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: PR } } });

    if (cannotBox(ctx, made)) return;
    assert.equal(made.status, 200, made.body.error);
    const { id } = made.body.loop;

    await bd.inState(id, 'wait', item => item.said === 'Tried.');
    const codes = readFileSync(out, 'utf8').trim().split('\n').map(Number);
    const worked = [...Object.keys(tries), ...Object.keys(goesOn)].filter((_, index) => codes[index] === 0);

    assert.deepEqual(worked, Object.keys(goesOn));
  } finally {
    other.close();
    for (const socket of sockets) socket.close();
    await bd.srv.stop();
  }
});

test('a round in a box that is stopped leaves nothing running, not what left its group either', ON_LINUX, async ctx => {
  const dir = join(tmpDir('pxb-'), 'Peix');
  const secs = `9${process.pid}`; // a sleep no other program has

  const left = () =>
    execFileSync('ps', ['-eo', 'args'], { encoding: 'utf8' })
      .split('\n')
      .filter(line => line === `sleep ${secs}`);

  const bd = await board({
    prs: { 'acme/widgets#12': pr() },
    plan: [{ match: '^Review https', sh: `setsid sleep ${secs} & sleep ${secs}`, answer: { state: 'wait', said: '' } }],
    dir,
    keep: true,
    at: join(dir, 'loops', 'fakes'),
    env: { LOOP_BOX: '' },
  });

  try {
    const made = await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: PR } } });

    if (cannotBox(ctx, made)) return;
    assert.equal(made.status, 200, made.body.error);
    await waitFor(() => left().length === 2, { what: 'both going' });
    assert.equal((await bd.srv.api(`api/loops/${made.body.loop.id}`, { method: 'DELETE' })).status, 200);
    await waitFor(() => !left().length, { what: 'both ended' });
  } finally {
    await bd.srv.stop();
  }
});

test('one PR until it’s ready: rounds in one hidden chat, your question, what you drop, the post, and the approval', async () => {
  const bd = await board({
    prs: { 'acme/widgets#12': pr() },
    plan: [
      {
        match: 'What is new: the author pushed',
        answer: { state: 'post', said: 'Both fixed.' },
        review: { commit_id: 'aaa2', event: 'APPROVE', body: '' },
      },
      {
        match: '^Review https',
        answer: { state: 'post', said: 'Two findings held up.', dropped: ['A third was wrong'] },
        review: REVIEW,
      },
    ],
  });

  try {
    const made = await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: PR } } });

    assert.equal(made.status, 200, JSON.stringify(made.body));
    const { id } = made.body.loop;
    const asks = await bd.inState(id, 'ask');

    assert.equal(asks.title, 'widgets#12');
    assert.equal(asks.sub, 'Add the retry limit');
    assert.equal(asks.ask.q, 'Post these 2 points and request changes?');

    assert.deepEqual(
      asks.ask.points.map(point => [point.where, point.text]),
      [
        ['src/retry.js:12', 'The limit is never read.'],
        ['src/retry.js:30', 'Rename this.'],
      ],
    );

    assert.deepEqual(asks.ask.dropped, ['A third was wrong']);
    assert.equal(bd.posted().length, 0, 'nothing is posted before your word');

    // its chat is off the list, and calls nobody
    const chat = async () => (await bd.srv.api('api/sessions')).body.sessions?.find(one => one.id === asks.session);
    const said = await waitFor(chat, { what: 'the round’s chat read' });

    assert.equal(said.runOf.shown, false);
    assert.equal(said.runOf.item, asks.id);

    const answered = await bd.answer(id, asks, {
      choice: 'post',
      points: [
        { id: 'c0', text: 'The limit is never read: pass it on.' },
        { id: 'c1', drop: true },
      ],
    });

    assert.equal(answered.status, 200, JSON.stringify(answered.body));
    const [first] = bd.posted();

    assert.equal(first.path, 'repos/acme/widgets/pulls/12/reviews');
    assert.equal(first.body.event, 'REQUEST_CHANGES');

    assert.deepEqual(
      first.body.comments.map(one => one.body),
      ['The limit is never read: pass it on.'],
    );

    assert.match((await bd.inState(id, 'wait')).said, /Posted\. Waits for ana/);

    // the author pushes: the next round, in the same chat, told what became of the question
    bd.tell('prs', { 'acme/widgets#12': pr({ headRefOid: 'aaa2' }) });
    const ready = await bd.inState(id, 'ask');

    assert.equal(ready.session, asks.session, 'one chat a PR');
    assert.equal(ready.ask.q, 'It’s ready. Approve it?');
    const rounds = bd.rounds();

    assert.equal(rounds.length, 2);
    assert.equal(val(rounds[0], '--session-id'), asks.session);
    assert.equal(val(rounds[1], '--resume'), asks.session);
    assert.match(val(rounds[1], '--append-system-prompt'), /turned down so far[\s\S]*Rename this/, 'what you dropped');

    // open: on the list, till the next round
    assert.equal((await bd.srv.post(`api/loops/${id}/items/${ready.id}/open`)).body.session, asks.session);

    assert.equal(
      (await waitFor(async () => (await chat())?.runOf.shown && chat(), { what: 'shown' })).runOf.shown,
      true,
    );

    assert.equal((await bd.answer(id, ready, { choice: 'post' })).status, 200);
    assert.equal(bd.posted()[1].body.event, 'APPROVE');
    assert.match((await bd.inState(id, 'done')).said, /Approved by you/);
    assert.ok(await waitFor(async () => (await bd.loop(id)).work.ended, { what: 'the loop ended by itself' }));

    const config = JSON.parse(readFileSync(bd.srv.configFile || join(bd.srv.dir, 'config.json'), 'utf8'));

    assert.equal(config.loops, undefined, 'the setup never heard of it');
    assert.equal((await bd.send(`api/loops/${id}`, 'DELETE', {})).status, 200);
    assert.equal(await bd.loop(id), undefined);
    assert.ok((await chat()).runOf, 'a chat you opened aside, what a loop did out of sight stays so');
  } finally {
    await bd.srv.stop();
  }
});

test('a review you let go on alone: its findings posted without asking, a failed post asked after all, an approval as you set it', async () => {
  const refuse = join(tmpDir('peix-goal-refuse-'), 'refuse');

  const bd = await board({
    prs: { 'acme/widgets#12': pr() },
    env: { FAKEGH_POST_FAIL: refuse },
    plan: [
      {
        match: 'What is new: the author pushed',
        answer: { state: 'post', said: 'Both fixed.' },
        review: { commit_id: 'aaa2', event: 'APPROVE', body: '' },
      },
      { match: '^Review https', answer: { state: 'post', said: 'Two findings held up' }, review: REVIEW },
    ],
  });

  try {
    const made = await bd.srv.post('api/loops', {
      loop: { do: 'goal', goal: 'pr', args: { url: PR, asks: 'approve' } },
    });

    assert.equal(made.status, 200, JSON.stringify(made.body));
    const { id, args } = made.body.loop;

    assert.equal(args.asks, 'approve');
    assert.equal((await bd.loop(id)).work.facts.asks, 'Only before it approves, or when it needs you');

    // its findings: posted as written once the round ends, no question
    const waits = await bd.inState(id, 'wait');

    assert.match(waits.said, /^Two findings held up\. Posted without asking\. Waits for ana/);
    assert.equal(bd.posted().length, 1);
    assert.equal(bd.posted()[0].body.event, 'REQUEST_CHANGES');
    assert.deepEqual(bd.posted()[0].body.comments, REVIEW.comments);

    assert.match(
      val(bd.rounds()[0], '--append-system-prompt'),
      /posts them as written as soon as the round ends, without showing the user; an approval waits for their word/,
    );

    const [round] = (await bd.srv.api(`api/loops/${id}/items/${waits.id}`)).body.rounds;

    assert.match(round.said, /Posted without asking\.$/);

    // ready: an approval is still asked, and GitHub refusing it leaves nothing done
    bd.tell('prs', { 'acme/widgets#12': pr({ headRefOid: 'aaa2' }) });
    const ready = await bd.inState(id, 'ask');

    assert.equal(ready.ask.q, 'It’s ready. Approve it?');
    assert.equal(bd.posted().length, 1, 'no approval before your word');

    writeFileSync(refuse, 'HTTP 422: Review cannot be submitted');
    assert.equal((await bd.answer(id, ready, { choice: 'post' })).status, 409);
    assert.equal((await bd.items(id))[0].state, 'ask', 'still yours to press');

    // let approve too: the same round again approves without asking — and a failed post would have asked
    assert.equal((await bd.send(`api/loops/${id}`, 'PUT', { args: { url: PR, asks: 'need' } })).status, 200);
    assert.equal((await bd.loop(id)).work.facts.asks, 'Only when it needs you');
    assert.equal((await bd.answer(id, ready, { choice: 'again' })).status, 200);
    const failed = await bd.inState(id, 'ask', item => /could not post/.test(item.said));

    assert.match(failed.said, /^It could not post: .*Review cannot be submitted/);
    assert.equal(failed.ask.q, 'It’s ready. Approve it?');

    rmSync(refuse);
    assert.equal((await bd.answer(id, failed, { choice: 'again' })).status, 200);
    assert.match((await bd.inState(id, 'done')).said, /^Approved, as you let it/);
    assert.equal(bd.posted().at(-1).body.event, 'APPROVE');

    assert.match(
      val(bd.rounds().at(-1), '--append-system-prompt'),
      /Approving is yours once it is[\s\S]*without showing the user, an approval too/,
    );
  } finally {
    await bd.srv.stop();
  }
});

test('a review’s rounds write in one folder, the path its chat knows; a round that posts writes again', async () => {
  const bd = await board({
    prs: { 'acme/widgets#12': pr() },
    plan: [
      { match: 'What is new: the author pushed', answer: { state: 'post', said: 'The same two still hold.' } },
      { match: '^Review https', answer: { state: 'post', said: 'Two findings held up' }, review: REVIEW },
    ],
  });

  try {
    const made = await bd.srv.post('api/loops', {
      loop: { do: 'goal', goal: 'pr', args: { url: PR, asks: 'approve' } },
    });

    assert.equal(made.status, 200, JSON.stringify(made.body));
    const { id } = made.body.loop;

    await bd.inState(id, 'wait');
    assert.equal(bd.posted().length, 1);

    // the author pushes; the next round says post and writes nothing: the last review is not posted again
    bd.tell('prs', { 'acme/widgets#12': pr({ headRefOid: 'aaa2' }) });
    const failed = await bd.inState(id, 'ask');

    assert.match(failed.ask.q, /wrote nothing/);
    assert.equal(bd.posted().length, 1, 'nothing posted twice');

    const told = bd.rounds().map(args => val(args, '--append-system-prompt'));
    const paths = told.map(note => /"(\/[^"]+\.review\.json)"/.exec(note)?.[1]);

    assert.equal(paths.length, 2);
    assert.match(paths[0], /\/scratch\/review\/payloads\/widgets-12\.review\.json$/);
    assert.equal(paths[1], paths[0], 'one path for every round');
    assert.match(told[1], /empties it as each round begins, so a round that answers `post` writes it again/);
  } finally {
    await bd.srv.stop();
  }
});

test('a review’s asks: set by hand or by the sentence, kept only for a review, before it posts unless said', () => {
  const pr = args => cleanLoop({ do: 'goal', goal: 'pr', args: { url: PR, ...args } }, true).loop;

  assert.equal(pr({}).args.asks, undefined);
  assert.equal(pr({ asks: 'post' }).args.asks, undefined);
  assert.equal(pr({ asks: 'need' }).args.asks, 'need');
  assert.equal(pr({ asks: 'constructor' }).args.asks, undefined, 'only its own words');
  assert.equal(cleanLoop({ do: 'goal', goal: 'mine', args: { asks: 'need' } }, true).loop.args.asks, undefined);

  assert.deepEqual(
    TEMPLATES.find(one => one.id === 'repo').asks.map(([key]) => key),
    ['post', 'approve', 'need'],
  );

  assert.equal(TEMPLATES.find(one => one.id === 'mine').asks, undefined);
  const rebase = asks => cleanLoop({ do: 'goal', goal: 'rebase', args: { asks } }, true).loop.args.asks;

  assert.deepEqual([rebase('push'), rebase('need'), rebase('conflict')], ['push', undefined, undefined]);
});

const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    stdio: 'pipe',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
  })
    .toString()
    .trim();

/** A checkout of acme/widgets whose GitHub is a bare repo beside it. */
function repo() {
  const root = realpathSync(tmpDir('peix-goal-repo-'));
  const bare = join(root, 'bare.git');
  const cwd = join(root, 'widgets');

  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  execFileSync('git', ['init', '-q', '-b', 'main', cwd]);
  git(cwd, 'remote', 'add', 'origin', 'https://github.com/acme/widgets.git');
  git(cwd, 'config', `url.${bare}.insteadOf`, 'https://github.com/acme/widgets.git');
  git(cwd, 'config', 'user.name', 't');
  git(cwd, 'config', 'user.email', 't@t');
  writeFileSync(join(cwd, 'a.txt'), 'one\n');
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', 'base');
  git(cwd, 'push', '-q', 'origin', 'main');
  git(cwd, 'remote', 'set-head', 'origin', 'main');
  return { cwd, bare, tip: ref => git(bare, 'rev-parse', ref) };
}

/** A branch of the repo's with one commit on `file`, pushed, main checked out again. */
function branch(cwd, name, file, text, date = null) {
  git(cwd, 'checkout', '-q', '-b', name, 'main');
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', '.');

  if (date) {
    execFileSync('git', ['-C', cwd, 'commit', '-qm', `${name} work`], {
      env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date },
    });
  } else git(cwd, 'commit', '-qm', `${name} work`);

  git(cwd, 'push', '-q', '-u', 'origin', name);
  git(cwd, 'checkout', '-q', 'main');
  git(cwd, 'branch', '-qD', name);
}

const sam = { id: 'U0SAM', name: 'Sam', kind: 'person' };
const SEND = 'mcp__claude_ai_Slack__slack_send_message';

/** The message as asked for, sent. */
const SENDS = { match: 'slack_send_message', answer: { sent: true }, calls: [{ name: SEND, result: '{}' }] };

/** What a small claude was let do, off its argv; and that its gate knows the board's own key and port, to keep it off. */
const mayOf = args => {
  const { board: own, ...may } = JSON.parse(
    Buffer.from(/gate\.mjs' (\S+)/.exec(val(args, '--settings'))[1], 'base64').toString(),
  );

  assert.match(own.key, /\/key$/);
  assert.ok(own.port > 0);
  return may;
};

test('a restart in the middle of a round loses nothing; a round that failed asks whether to try again', async () => {
  const dir = tmpDir('peix-goal-restart-');

  const plan = [{ match: '^Review https', ms: 1500, answer: { state: 'wait', said: 'Nothing to say until CI ends.' } }];
  const one = await board({ prs: { 'acme/widgets#12': pr() }, plan, dir, keep: true });
  const { id } = (await one.srv.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: PR } } })).body.loop;

  await waitFor(async () => (await one.items(id))[0]?.running && one.rounds().length, { what: 'a round at work' });
  await one.srv.stop();

  const two = await board({
    prs: { 'acme/widgets#12': pr() },
    plan: [{ match: 'CI is red', fail: true }],
    dir,
    keep: true,
  });

  try {
    const item = await two.inState(id, 'wait');

    assert.equal(item.said, 'Nothing to say until CI ends.', 'the answer of the claude the server before began');
    assert.equal(item.round, 1);
    assert.equal(two.rounds().length, 0, 'no second claude for it');

    // it waits on CI, so CI's end is news to it
    two.tell('prs', {
      'acme/widgets#12': pr({ commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] } }),
    });

    const failed = await two.inState(id, 'ask');

    assert.equal(failed.ask.kind, 'failed');
    assert.match(failed.ask.q, /fake failure.*Try again\?/);

    two.tell('plan', [
      {
        match: 'CI is red',
        answer: {
          state: 'ask',
          said: 'The failure is a flake.',
          question: 'Wait for a re-run?',
          choices: ['Yes', 'No, review it'],
        },
      },
    ]);

    await two.answer(id, failed, { choice: 'again' });
    const asks = await two.inState(id, 'ask', one => one.ask.kind === 'plain');

    assert.deepEqual(
      asks.ask.choices.map(choice => choice.t),
      ['Yes', 'No, review it'],
    );

    two.tell('plan', [
      {
        match: 'The user answered “Wait for a re-run\\?”: No, review it',
        answer: { state: 'wait', said: 'Reviewed.' },
      },
    ]);

    assert.equal((await two.answer(id, asks, { choice: 'nope' })).status, 409);
    assert.equal((await two.answer(id, asks, { choice: 'c1' })).status, 200);
    await two.inState(id, 'wait', one => one.said === 'Reviewed.');

    // your own words, any time; a question left alone
    two.tell('plan', [
      {
        match: '^The user says: look at the tests too',
        answer: { state: 'wait', said: 'Looked.', notes: ['Look at the tests too'] },
      },
    ]);

    const now = (await two.items(id))[0];

    assert.equal((await two.answer(id, now, { choice: 'say', words: 'look at the tests too' })).status, 200);
    await two.inState(id, 'wait', one => one.said === 'Looked.');
    const { work } = await two.loop(id);

    assert.deepEqual(
      work.notes.map(note => note.text),
      ['Look at the tests too'],
      'a rule of yours is written down',
    );

    const kept = (
      await two.send(`api/loops/${id}/notes`, 'PUT', {
        notes: [{ ...work.notes[0], text: 'Always look at the tests' }, { text: 'No nits' }],
      })
    ).body.notes;

    assert.deepEqual(
      kept.map(note => note.text),
      ['Always look at the tests', 'No nits'],
    );

    assert.equal(kept[0].id, work.notes[0].id);

    const { rounds } = (await two.srv.api(`api/loops/${id}/items/${now.id}`)).body;

    assert.deepEqual(
      rounds.map(round => round.ok),
      [true, true, true, false, true],
      'every round, newest first',
    );

    await two.answer(id, now, { choice: 'leave' });
    assert.equal((await two.inState(id, 'off')).said, 'Left alone by you.');
  } finally {
    await two.srv.stop();
  }
});

test('a repo: every open PR but yours, a draft once it is up, two rounds at a time; tried once and kept off', async () => {
  const bd = await board({
    prs: {
      'acme/widgets#1': pr({ title: 'One' }),
      'acme/widgets#2': pr({ title: 'Two' }),
      'acme/widgets#3': pr({ title: 'Three' }),
      'acme/widgets#4': pr({ title: 'Mine', author: { login: 'me' } }),
      'acme/widgets#5': pr({ title: 'Draft', isDraft: true }),
      'acme/gears#6': pr({ title: 'Elsewhere' }),
    },
    plan: [{ match: '^Review https', ms: 600, answer: { state: 'wait', said: 'Nothing to post.' } }],
  });

  try {
    const loop = { do: 'goal', goal: 'repo', args: { repo: 'acme/widgets', effort: 'high' } };
    const { id } = (await bd.srv.post('api/loops', { loop, once: true })).body.loop;

    await bd.inState(id, 'wait');
    assert.equal((await bd.loop(id)).on, false);
    assert.equal(bd.rounds().length, 1, 'one round, and it stays off');

    assert.deepEqual((await bd.items(id)).map(item => [item.title, item.state]).sort(), [
      ['widgets#1', 'wait'],
      ['widgets#2', 'work'],
      ['widgets#3', 'work'],
      ['widgets#5', 'off'],
    ]);

    assert.equal((await bd.send(`api/loops/${id}`, 'PUT', { on: true })).status, 200);
    let most = 0;

    await waitFor(
      async () => {
        const all = await bd.items(id);

        most = Math.max(most, all.filter(item => item.running).length);
        return all.filter(item => item.state === 'wait').length === 3;
      },
      { what: 'the rest reviewed', timeout: 15_000 },
    );

    assert.equal(most, 2, 'two at once');
    assert.equal(val(bd.rounds().at(-1), '--effort'), 'high');
    bd.tell('prs', { 'acme/widgets#1': pr({ state: 'MERGED' }), 'acme/widgets#5': pr({ title: 'Draft' }) });
    assert.match((await bd.inState(id, 'done')).said, /^Merged, after 1 round\.$/);
    await bd.inState(id, 'wait', item => item.title === 'widgets#5');
  } finally {
    await bd.srv.stop();
  }
});

test('a PR one loop reviews is no other’s: a repo’s loop passes it by, and naming it again is refused', async () => {
  const bd = await board({
    prs: { 'acme/widgets#1': pr({ title: 'One' }), 'acme/widgets#2': pr({ title: 'Two' }) },
    plan: [{ match: '^Review https', answer: { state: 'wait', said: 'Nothing to post.' } }],
  });

  const onePr = number => ({ do: 'goal', goal: 'pr', args: { url: `https://github.com/acme/widgets/pull/${number}` } });

  try {
    const { id } = (await bd.srv.post('api/loops', { loop: onePr(1) })).body.loop;

    await bd.inState(id, 'wait');

    const repo = (
      await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'repo', args: { repo: 'acme/widgets' } } })
    ).body.loop;

    await bd.inState(repo.id, 'wait');

    assert.deepEqual(
      (await bd.items(repo.id)).map(item => item.title),
      ['widgets#2'],
    );

    const again = await bd.srv.post('api/loops', { loop: onePr(2) });

    assert.equal(again.status, 409);
    assert.match(again.body.error, /^widgets#2 is widgets, every open PR’s already$/);
    assert.equal((await bd.send(`api/loops/${id}`, 'DELETE')).status, 200);

    await bd.srv.post(`api/loops/${repo.id}/look`);
    await bd.inState(repo.id, 'wait', item => item.title === 'widgets#1');
  } finally {
    await bd.srv.stop();
  }
});

test('Slack: PRs people send, questions they ask answered with your words, and a review chased', async () => {
  const bd = await board({
    prs: {
      'acme/widgets#12': pr(),
      'acme/widgets#13': pr({ state: 'MERGED' }),
      'acme/widgets#14': pr({ author: { login: 'me' }, title: 'Mine' }),
    },
    plan: [
      {
        match: 'every link to a GitHub pull request',
        answer: {
          prs: [12, 13, 14, 12].map(number => ({ url: `https://github.com/acme/widgets/pull/${number}`, from: 'Sam' })),
        },
      },
      { match: '^Review https', answer: { state: 'wait', said: 'Nothing to post.' } },
      {
        match: 'ask the user something',
        answer: {
          asked: [
            { channel_id: 'U0SAM', ts: '1.5', from: 'Sam', title: 'Why the retry limit', text: 'why 3 retries?' },
            { channel_id: 'C0OTHER', ts: '2.5', from: 'X', title: 'x', text: 'x' },
          ],
        },
      },
      {
        match: 'why 3 retries',
        answer: {
          state: 'send',
          said: 'It is in the config.',
          reply: 'it comes from the config',
          report: 'Read `retry.js`.',
        },
      },
      {
        match: 'Write the two messages',
        answer: { first: 'could you look at #14?', again: 'a nudge on #14', said: 'Two lines.' },
      },
      SENDS,
    ],
  });

  try {
    const make = async loop => (await bd.srv.post('api/loops', { loop: { do: 'goal', ...loop } })).body.loop.id;
    const slack = await make({ goal: 'slack', args: { who: [sam] } });

    assert.equal((await bd.srv.post(`api/loops/${slack}/look`)).status, 200);
    await bd.inState(slack, 'wait');

    assert.deepEqual(
      (await bd.items(slack)).map(item => item.title),
      ['widgets#12'],
      'not one merged, nor your own, each once',
    );

    const look = bd.rounds().find(args => args.includes('--no-session-persistence'));

    assert.equal(val(look, '--model'), 'haiku');
    assert.deepEqual(mayOf(look), { slack: ['U0SAM'] }, 'the people it was given, and nothing else');
    assert.equal((await bd.loop(slack)).work.lookSaid, '1 new PR.');

    const threads = await make({ goal: 'threads', args: { who: [sam] } });

    await bd.srv.post(`api/loops/${threads}/look`);
    const asks = await bd.inState(threads, 'ask');

    assert.deepEqual(
      (await bd.items(threads)).map(item => item.title),
      ['Why the retry limit'],
    );

    assert.equal(asks.ask.q, 'Send this to Sam?');
    await bd.answer(threads, asks, { choice: 'send', points: [{ id: 'reply', text: 'from the config, I think' }] });
    await bd.inState(threads, 'done');

    const { once, ...may } = mayOf(bd.rounds().at(-1));

    assert.match(once, /\.called$/, 'and once');

    assert.deepEqual(
      may,
      { call: { tool: 'slack_send_message', input: { channel_id: 'U0SAM', message: 'from the config, I think' } } },
      'one call, to the letter',
    );

    const chase = await make({ goal: 'chase', args: { url: 'https://github.com/acme/widgets/pull/14', who: [sam] } });
    const first = await bd.inState(chase, 'ask');

    assert.equal(first.ask.q, 'Send this to Sam, then every hour until it’s reviewed?');
    assert.equal((await bd.answer(chase, first, { choice: 'send' })).status, 200);
    assert.match((await bd.inState(chase, 'wait')).said, /^Ping 1 of 5 sent to Sam\. Again in an hour/);
    assert.equal(mayOf(bd.rounds().at(-1)).call.input.message, 'could you look at #14?');
    bd.tell('prs', { 'acme/widgets#14': pr({ author: { login: 'me' }, reviewDecision: 'APPROVED' }) });
    assert.match((await bd.inState(chase, 'done')).said, /^Reviewed, after 1 ping\.$/);
  } finally {
    await bd.srv.stop();
  }
});

test('a look at Slack that failed: the next one reads from the last that worked, so nothing said before it is lost', async () => {
  const look = answer => ({ match: 'ask the user something', answer });
  const bd = await board({ plan: [look({ asked: [] })] });

  try {
    const loop = { do: 'goal', goal: 'threads', args: { who: [sam] } };
    const { id } = (await bd.srv.post('api/loops', { loop })).body.loop;

    /** What the last look left on disk, once it is there. */
    const kept = async () => {
      const { lookedAt } = (await bd.loop(id)).work;
      const file = join(bd.srv.dir, 'loops.json');
      const goal = () => existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).goals[id];

      return waitFor(() => goal()?.lookedAt === lookedAt && goal(), { what: 'the look, kept' });
    };

    const looked = async () => {
      const had = (await bd.loop(id)).work.lookedAt;

      await bd.srv.post(`api/loops/${id}/look`);
      return waitFor(async () => (one => one.lookedAt !== had && !one.looking && one)((await bd.loop(id)).work), {
        what: 'a look',
      });
    };

    assert.equal((await looked()).lookError, null);
    const { readTo } = await kept();

    await sleep(1100);
    bd.tell('plan', [look({ asked: [], trouble: 'no answer from Slack' })]);
    assert.match((await looked()).lookError, /was not read/);
    assert.equal((await kept()).readTo, readTo);

    // what was asked between the two is only found by one that reads from the first
    const from = Math.floor(Date.parse(readTo) / 1000) - 90;
    const asked = [{ channel_id: sam.id, ts: '1.5', from: 'Sam', title: 'The retry limit', text: 'why 3 retries?' }];

    bd.tell('plan', [{ match: `Read the messages since ${from} `, answer: { asked } }, look({ asked: [] })]);
    assert.equal((await looked()).lookError, null);

    assert.deepEqual(
      (await bd.items(id)).map(item => item.title),
      ['The retry limit'],
    );

    assert.notEqual((await kept()).readTo, readTo);
  } finally {
    await bd.srv.stop();
  }
});

test('a loop switched off or deleted while it looks begins nothing on what it finds', async () => {
  const bd = await board({
    prs: { 'acme/widgets#12': pr() },
    plan: [
      {
        match: 'every link to a GitHub pull request',
        ms: 1500,
        answer: { prs: [{ url: PR, from: 'Sam' }] },
      },
      { match: '^Review https', answer: { state: 'post', said: 'Two things.' }, review: REVIEW },
    ],
  });

  const reviews = () => bd.rounds().filter(args => !args.includes('--no-session-persistence')).length;

  const looking = async () => {
    const loop = { do: 'goal', goal: 'slack', args: { who: [sam], asks: 'need' } };
    const { id } = (await bd.srv.post('api/loops', { loop })).body.loop;

    await bd.srv.post(`api/loops/${id}/look`);
    await waitFor(async () => (await bd.loop(id)).work.looking, { what: 'its look' });
    return id;
  };

  try {
    const off = await looking();

    assert.equal((await bd.send(`api/loops/${off}`, 'PUT', { on: false })).status, 200);
    await waitFor(async () => (await bd.items(off)).length, { what: 'what it found' });
    await sleep(600);
    assert.equal(reviews(), 0);
    const [found] = await bd.items(off);

    assert.equal(found.line, true, 'it stands there, for when the loop is on');
    assert.equal((await bd.send(`api/loops/${off}`, 'DELETE')).status, 200);

    const gone = await looking();

    assert.equal((await bd.send(`api/loops/${gone}`, 'DELETE')).status, 200);
    await sleep(2500);
    assert.equal(reviews(), 0);
    assert.equal(bd.posted().length, 0);
    const kept = JSON.parse(readFileSync(join(bd.srv.dir, 'loops.json'), 'utf8'));

    assert.ok(!(gone in kept.goals) && !(gone in kept.marks), 'nothing of it left');
  } finally {
    await bd.srv.stop();
  }
});

test('your own PRs: what stands in the way fixed in the PR’s worktree, pushed on your word alone', async () => {
  const { cwd, tip } = repo();

  branch(cwd, 'retry', 'b.txt', 'b\n');
  const red = { commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] } };

  const mine = more => ({
    'acme/widgets#14': pr({ author: { login: 'me' }, headRefName: 'retry', headRefOid: tip('retry'), ...more }),
  });

  const bd = await board({
    prs: mine(),
    plan: [
      {
        match: 'cannot merge as it is',
        sh: 'echo fixed > c.txt && git add . && git commit -qm "Fix the limit"; git push origin HEAD',
        answer: { state: 'fixed', said: 'The limit was never read.', report: 'Ran the tests.' },
      },
    ],
    env: { ORG_DIR: join(cwd, '..') },
  });

  try {
    const { id } = (await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'mine', args: {} } })).body.loop;

    assert.equal((await bd.inState(id, 'wait')).said, 'Nothing in its way.');
    const before = tip('retry');

    // commits signed and each signature said, a diff tool: the user's git, none of it in what the loop reads
    const key = join(tmpDir('peix-goal-key-'), 'key');

    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 't', '-f', key]);
    git(cwd, 'config', 'gpg.format', 'ssh');
    git(cwd, 'config', 'user.signingkey', key);
    git(cwd, 'config', 'commit.gpgsign', 'true');
    git(cwd, 'config', 'log.showSignature', 'true');
    git(cwd, 'config', 'diff.external', '/usr/bin/true');

    bd.tell('prs', mine(red));
    const asks = await bd.inState(id, 'ask');

    assert.equal(asks.ask.q, 'Push this commit to retry?', asks.ask.q);
    assert.equal(asks.ask.points[0].text, 'Fix the limit');
    assert.equal(tip('retry'), before, 'the round’s own push went nowhere');
    assert.match((await bd.srv.api(`api/loops/${id}/items/${asks.id}/diff`)).body.diff, /\+fixed/);
    const pushed = await bd.answer(id, asks, { choice: 'push' });

    assert.equal(pushed.status, 200, JSON.stringify(pushed.body));
    assert.notEqual(tip('retry'), before);
    assert.match((await bd.inState(id, 'wait')).said, /^Pushed/);
  } finally {
    await bd.srv.stop();
  }
});

test('your own PRs, rebased: a clean one by the board alone and out by the outbox, a conflict settled by a round and pushed on your word', async () => {
  const { cwd, tip } = repo();

  branch(cwd, 'clean', 'b.txt', 'b\n');
  branch(cwd, 'clash', 'a.txt', 'two\n');
  writeFileSync(join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main');
  const was = { clean: tip('clean'), clash: tip('clash') };

  const mine = (name, more) =>
    pr({ author: { login: 'me' }, baseRefName: 'main', headRefName: name, headRefOid: tip(name), ...more });

  const both = () => ({
    'acme/widgets#14': mine('clean', { mergeStateStatus: 'BEHIND' }),
    'acme/widgets#15': mine('clash', { mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }),
  });

  const bd = await board({
    prs: both(),
    plan: [
      {
        match: '^Rebase https|^The user asks you to look',
        sh: 'git rebase origin/main || { echo both > a.txt; git add a.txt; GIT_EDITOR=true git rebase --continue; }; git push --force origin HEAD',
        answer: {
          state: 'fixed',
          said: 'One conflict, settled.',
          conflicts: [{ file: 'a.txt', how: 'Kept both values.' }],
        },
      },
    ],
    env: { ORG_DIR: join(cwd, '..'), OUTBOX_MINUTE_MS: '400' },
  });

  try {
    const { loop } = (await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'rebase', args: {} } })).body;

    // git had no question: no claude, and it goes by the outbox
    const out = await waitFor(async () => (await bd.srv.api('api/loops')).body.outbox[0], { what: 'the outbox' });

    assert.equal(out.title, 'widgets#14');
    assert.equal(tip('clean'), was.clean, 'not before its time');

    await waitFor(() => tip('clean') !== was.clean, { what: 'pushed' });
    assert.equal(git(cwd, 'rev-parse', 'main'), tip('clean~1'), 'on main, its one commit kept');
    bd.tell('prs', { ...both(), 'acme/widgets#14': mine('clean', { mergeStateStatus: 'CLEAN' }) });

    // a conflict: settled by a round, which pushes nothing
    const asks = await bd.inState(loop.id, 'ask', item => item.title === 'widgets#15');

    assert.equal(asks.ask.q, 'Push clash, rebased on main?');
    assert.deepEqual(asks.ask.points, [{ id: 'k0', where: 'a.txt', text: 'Kept both values.' }]);
    assert.equal(bd.rounds().length, 1, 'the clean one took none');
    assert.equal(tip('clash'), was.clash);
    const held = async () => (await bd.srv.api('api/loops')).body.outbox.map(({ title }) => title);

    assert.ok(!(await held()).includes('widgets#15'), 'a conflict never goes alone');
    // the clean one's push is on GitHub a moment before the board has done with it
    await waitFor(async () => !(await held()).length, { what: 'nothing left in the outbox' });

    // no, and its tree is as GitHub has it; asked again by hand, then yes
    assert.equal((await bd.answer(loop.id, asks, { choice: 'no' })).status, 200);
    assert.equal(git(join(cwd, '..', 'widgets', '.claude', 'worktrees', 'clash'), 'rev-parse', 'HEAD'), was.clash);
    assert.equal((await bd.answer(loop.id, asks, { choice: 'back' })).status, 200);
    const again = await bd.inState(loop.id, 'ask', item => item.title === 'widgets#15');

    assert.equal((await bd.answer(loop.id, again, { choice: 'push' })).status, 200);
    assert.equal(git(cwd, 'rev-parse', 'main'), tip('clash~1'));

    // main moves again; Stop is the loop asking before every push from then on
    const pushed = tip('clean');

    writeFileSync(join(cwd, 'a.txt'), 'main again\n');
    git(cwd, 'commit', '-qam', 'main moves again');
    git(cwd, 'push', '-q', 'origin', 'main');
    bd.tell('prs', { 'acme/widgets#14': mine('clean', { mergeStateStatus: 'BEHIND' }) });
    const next = await waitFor(async () => (await bd.srv.api('api/loops')).body.outbox[0], { what: 'the next' });

    assert.equal((await bd.srv.post(`api/outbox/${next.id}/stop`, {})).status, 200);
    assert.equal((await bd.loop(loop.id)).args.asks, 'push');
    assert.equal((await bd.inState(loop.id, 'ask')).ask.q, 'Push clean, rebased on main?');
    assert.equal(tip('clean'), pushed);
  } finally {
    await bd.srv.stop();
  }
});

test('your own PRs, rebased: never one with work of yours GitHub does not have, nor under a chat, and an undo keeps what came after', async () => {
  const { cwd, tip } = repo();
  const tree = name => join(cwd, '.claude', 'worktrees', name);
  const names = ['ahead', 'edited', 'held', 'talked'];

  for (const name of names) {
    branch(cwd, name, `${name}.txt`, 'b\n');
    git(cwd, 'worktree', 'add', '-q', tree(name), name);
  }

  const write = (name, file, text = 'mine\n') => writeFileSync(join(tree(name), file), text);

  const commit = (name, file) => {
    write(name, file);
    git(tree(name), 'add', '.');
    git(tree(name), 'commit', '-qm', `not for anybody yet: ${file}`);
    return git(tree(name), 'rev-parse', 'HEAD');
  };

  const kept = commit('ahead', 'wip.txt');

  write('edited', 'edited.txt');
  mkdirSync(join(tree('talked'), 'packages', 'api'), { recursive: true });
  writeFileSync(join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main');
  const was = Object.fromEntries(names.map(name => [name, tip(name)]));
  const url = name => `acme/widgets#${14 + names.indexOf(name)}`;

  const prs = () =>
    Object.fromEntries(
      names.map(name => [
        url(name),
        pr({
          author: { login: 'me' },
          baseRefName: 'main',
          headRefName: name,
          headRefOid: tip(name),
          mergeStateStatus: 'BEHIND',
        }),
      ]),
    );

  const dir = tmpDir('peix-goal-mine-');
  const claude = spawn('sleep', ['60']);

  makeFixture(join(dir, 'claude'), [
    {
      cwd: join(tree('talked'), 'packages', 'api'),
      prompt: 'Work on it',
      reply: 'On it.',
      at: new Date(),
      live: { pid: claude.pid, status: 'busy' },
    },
  ]);

  const bd = await board({ prs: prs(), dir, keep: true, env: { ORG_DIR: join(cwd, '..') } });

  try {
    const loop = { do: 'goal', goal: 'rebase', args: { asks: 'push' } };
    const { id } = (await bd.srv.post('api/loops', { loop })).body.loop;
    const of = name => item => item.title === url(name).replace('acme/', '');
    const alone = name => bd.inState(id, 'wait', item => of(name)(item) && /^Not rebased/.test(item.said));

    assert.match((await alone('ahead')).said, /ahead has 1 commit GitHub doesn’t: the loop keeps out of it$/);
    assert.match((await alone('edited')).said, /has changes not committed/);
    assert.match((await alone('talked')).said, /a chat is open in its folder/);

    // asked by hand, a round is no way round it
    assert.equal((await bd.answer(id, await alone('ahead'), { choice: 'back' })).status, 200);
    const refused = await bd.inState(id, 'ask', of('ahead'));

    assert.match(refused.ask.q, /has 1 commit GitHub doesn’t/);
    assert.equal(bd.rounds().length, 0);
    assert.equal(git(tree('ahead'), 'rev-parse', 'HEAD'), kept);

    // a commit of yours on top of the rebase it asks about: Not now leaves both
    const asks = await bd.inState(id, 'ask', of('held'));
    const mine = commit('held', 'later.txt');

    assert.equal((await bd.answer(id, asks, { choice: 'no' })).status, 200);
    assert.match((await bd.inState(id, 'wait', of('held'))).said, /has changed since, so it was left as it is/);
    assert.equal(git(tree('held'), 'rev-parse', 'HEAD'), mine);

    assert.deepEqual(Object.fromEntries(names.map(name => [name, tip(name)])), was, 'nothing went to GitHub');
  } finally {
    claude.kill();
    await bd.srv.stop();
  }
});

test('what fails for a reason that passes is tried again: a rebase with a chat open there, a look on a clock', async () => {
  const { cwd, tip } = repo();
  const tree = join(cwd, '.claude', 'worktrees', 'held');

  branch(cwd, 'held', 'held.txt', 'b\n');
  git(cwd, 'worktree', 'add', '-q', tree, 'held');
  writeFileSync(join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main');
  const dir = tmpDir('peix-goal-again-');
  const claude = spawn('sleep', ['60']);

  makeFixture(join(dir, 'claude'), [
    { cwd: tree, prompt: 'Work on it', reply: 'On it.', at: new Date(), live: { pid: claude.pid, status: 'busy' } },
  ]);

  const more = { baseRefName: 'main', headRefName: 'held', headRefOid: tip('held'), mergeStateStatus: 'BEHIND' };

  const bd = await board({
    prs: { 'acme/widgets#14': pr({ author: { login: 'me' }, ...more }) },
    plan: [{ match: 'ask the user something', answer: { asked: [], trouble: 'no answer from Slack' } }],
    dir,
    keep: true,
    env: { ORG_DIR: join(cwd, '..'), LOOP_AGAIN_MS: '500' },
  });

  try {
    const make = async loop => (await bd.srv.post('api/loops', { loop: { do: 'goal', ...loop } })).body.loop.id;
    const id = await make({ goal: 'rebase', args: { asks: 'push' } });

    assert.match((await bd.inState(id, 'wait', item => /^Not rebased/.test(item.said))).said, /a chat is open/);
    await sleep(1500);

    assert.equal(
      (await bd.srv.api(`api/loops/${id}/runs`)).body.runs.length,
      1,
      'said once, however often it is tried',
    );

    claude.kill();
    assert.equal((await bd.inState(id, 'ask')).ask.q, 'Push held, rebased on main?');

    // a daily look that failed: three more, then its next day
    const cron = `0 ${(new Date().getHours() + 12) % 24} * * *`;
    const daily = await make({ goal: 'threads', args: { who: [sam] }, when: { cron } });
    const looks = () => bd.rounds().filter(args => args.includes('--no-session-persistence')).length;

    assert.equal((await bd.srv.post(`api/loops/${daily}/look`)).status, 200);
    await waitFor(() => looks() === 4, { what: 'the looks', timeout: 15_000 });
    await sleep(1500);
    assert.equal(looks(), 4);
  } finally {
    claude.kill();
    await bd.srv.stop();
  }
});

test('Try one round is one: a loop kept off acts once, then never again, nor on a mark an older board left', async () => {
  const { cwd, tip } = repo();
  const names = ['one', 'two', 'three'];

  for (const name of names) branch(cwd, name, `${name}.txt`, 'b\n');

  const moves = text => {
    writeFileSync(join(cwd, 'a.txt'), text);
    git(cwd, 'commit', '-qam', 'main moves');
    git(cwd, 'push', '-q', 'origin', 'main');
  };

  const red = { commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] } };

  const prs = more =>
    Object.fromEntries(
      names.map((name, index) => [
        `acme/widgets#${14 + index}`,
        pr({ author: { login: 'me' }, baseRefName: 'main', headRefName: name, headRefOid: tip(name), ...more }),
      ]),
    );

  moves('main\n');
  const was = names.map(tip);
  const dir = tmpDir('peix-goal-try-');

  /** The same board begun again, stopped whatever came of it. */
  const during = async (more, work) => {
    const bd = await board({ prs: prs(more), dir, keep: true, env: { ORG_DIR: join(cwd, '..') } });

    try {
      return await work(bd);
    } finally {
      await bd.srv.stop();
    }
  };

  const tried = async (bd, goal) =>
    (await bd.srv.post('api/loops', { loop: { do: 'goal', goal, args: {} }, once: true })).body.loop.id;

  const rebase = await during({ mergeStateStatus: 'BEHIND' }, async bd => {
    const id = await tried(bd, 'rebase');

    await waitFor(async () => (await bd.items(id)).some(item => /^Rebased on main/.test(item.said)), { what: 'one' });

    // main moves again, and nothing is pressed
    moves('main again\n');
    await sleep(1500);
    const touched = (await bd.items(id)).filter(item => item.said !== 'Nothing in its way.');

    assert.equal(touched.length, 1, touched.map(item => item.said).join(' · '));
    return id;
  });

  // tried with nothing in the way of any of them: over all the same
  const mine = await during({ mergeStateStatus: 'CLEAN' }, async bd => {
    const id = await tried(bd, 'mine');

    await waitFor(async () => (await bd.items(id)).length === 3, { what: 'its PRs' });
    await sleep(1200);
    bd.tell('prs', prs(red));
    await sleep(1200);
    assert.equal(bd.rounds().length, 0);
    return id;
  });

  // …nor by the mark of a board that never took it off
  const kept = join(dir, 'loops.json');
  const store = JSON.parse(readFileSync(kept, 'utf8'));

  for (const id of [rebase, mine]) store.marks[id].tryOne = true;
  writeFileSync(kept, JSON.stringify(store));

  await during({ ...red, mergeStateStatus: 'BEHIND' }, async bd => {
    await sleep(1500);
    assert.equal(bd.rounds().length, 0);
    assert.ok(names.filter((name, index) => tip(name) !== was[index]).length <= 1, 'one of them was pushed, at most');
  });
});

test('environment branches: a clean one pushed by itself, a judged one on your word, a stale one asked about, builds watched', async () => {
  const { cwd, tip } = repo();

  branch(cwd, 'environment/one', 'b.txt', 'b\n');
  branch(cwd, 'environment/two', 'a.txt', 'two\n');
  branch(cwd, 'environment/old', 'd.txt', 'd\n', '2026-08-01T10:00:00Z');
  branch(cwd, 'environment/fresh', 'e.txt', 'e\n');
  writeFileSync(join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main');
  // one that is on main already
  git(cwd, 'push', '-q', '-f', 'origin', 'main:environment/fresh');
  const was = { one: tip('environment/one'), two: tip('environment/two') };
  const shim = join(import.meta.dirname, '..', 'lib', 'loopgate', 'bin');

  const bd = await board({
    plan: [
      {
        match: '^Rebase these branches of widgets',
        sh: `PATH="${shim}:$PATH"; for name in one two; do git worktree add -q -B environment/$name "$ROUND/$name" origin/environment/$name; (cd "$ROUND/$name" && { git rebase origin/main || { echo both > a.txt; git add a.txt; GIT_EDITOR=true git rebase --continue; }; }; git push --force-with-lease --force-if-includes origin environment/$name; git push origin HEAD:main); done; git worktree remove --force "$ROUND/one"`,
        answer: {
          said: 'One pushed, one held.',
          branches: [
            { branch: 'environment/one', result: 'pushed', said: 'Clean.' },
            {
              branch: 'environment/two',
              result: 'held',
              said: 'One conflict.',
              tree: '{ROUND}/two',
              conflicts: [{ file: 'a.txt', how: 'Kept both values.' }],
            },
          ],
        },
      },
    ],
  });

  try {
    const { id } = (
      await bd.srv.post('api/loops', { loop: { do: 'goal', goal: 'env', cwd, when: { cron: '0 7 * * 1-5' } } })
    ).body.loop;

    assert.equal(bd.rounds().length, 0);
    await bd.srv.post(`api/loops/${id}/look`);
    const held = await bd.inState(id, 'ask', item => item.title === 'two');
    const main = tip('main');

    assert.equal(held.ask.q, 'Push environment/two? It settled 1 conflict by judgement.');

    assert.deepEqual(
      held.ask.points.map(point => [point.where, point.text]),
      [['a.txt', 'Kept both values.']],
    );

    assert.notEqual(tip('environment/one'), was.one, 'the clean one went by itself');
    assert.equal(tip('environment/two'), was.two, 'the judged one did not');
    assert.equal(main, git(cwd, 'rev-parse', 'main'), 'and main is nobody’s');
    assert.match(val(bd.rounds()[0], '--append-system-prompt'), /environment branches/);

    const stale = await bd.inState(id, 'ask', item => item.ask.kind === 'stale');

    assert.deepEqual(
      stale.ask.points.map(point => point.id),
      ['environment/old'],
    );

    await bd.answer(id, stale, { choice: 'none' });

    bd.tell('runs', {
      'environment/one': {
        status: 'completed',
        conclusion: 'success',
        url: 'https://github.com/acme/widgets/actions/runs/1',
        createdAt: new Date().toISOString(),
      },
    });

    assert.match((await bd.inState(id, 'done', item => item.title === 'one')).said, /build is green/);

    const pushed = await bd.answer(id, held, { choice: 'push' });

    assert.equal(pushed.status, 200, JSON.stringify(pushed.body));
    assert.notEqual(tip('environment/two'), was.two);

    bd.tell('runs', {
      'environment/two': {
        status: 'completed',
        conclusion: 'failure',
        url: 'https://github.com/acme/widgets/actions/runs/2',
        createdAt: new Date().toISOString(),
      },
    });

    assert.equal((await bd.inState(id, 'ask', item => item.title === 'two')).ask.kind, 'build');

    await bd.srv.post(`api/loops/${id}/look`);
    await waitFor(async () => /nothing behind/.test((await bd.loop(id)).work.lookSaid), { what: 'a second look' });
    assert.equal(bd.rounds().length, 1, 'nothing behind, nothing runs');
  } finally {
    await bd.srv.stop();
  }
});

test('environment branches: a held one keeps its question through your words and your edits, and nothing is left behind', async () => {
  const { cwd, tip } = repo();

  for (const [name, file] of [
    ['two', 'a.txt'],
    ['three', 'c.txt'],
  ]) {
    branch(cwd, `environment/${name}`, file, `${name}\n`);
  }

  writeFileSync(join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main');
  const was = tip('environment/two');

  const held = (tree, more = {}) => ({
    said: 'One held.',
    branches: [
      {
        branch: 'environment/two',
        result: 'held',
        said: 'One conflict.',
        tree,
        conflicts: [{ file: 'a.txt', how: 'Kept both values.' }],
      },
    ],
    ...more,
  });

  const first = {
    match: '^Rebase these branches of widgets',
    sh: 'git worktree add -q -B environment/two "$ROUND/two" origin/environment/two; cd "$ROUND/two"; git rebase origin/main || { echo both > a.txt; git add a.txt; GIT_EDITOR=true git rebase --continue; }',
    answer: held('{ROUND}/two'),
  };

  const bd = await board({ plan: [first] });

  try {
    const loop = { do: 'goal', goal: 'env', cwd, when: { cron: '0 7 * * 1-5' } };
    const { id } = (await bd.srv.post('api/loops', { loop })).body.loop;
    const of = name => item => item.title === name;

    await bd.srv.post(`api/loops/${id}/look`);
    const asks = await bd.inState(id, 'ask', of('two'));

    // the other one, which the round said nothing of: not tried again over one at work
    bd.tell('plan', [{ ...first, ms: 1500, answer: { said: 'Again.', branches: [] } }]);
    const left = await bd.inState(id, 'ask', of('three'));

    assert.equal(left.ask.kind, 'retry');
    assert.equal((await bd.answer(id, left, { choice: 'retry' })).status, 200);
    const early = await bd.answer(id, left, { choice: 'retry' });

    assert.equal(early.status, 409, 'at it');
    await bd.inState(id, 'ask', of('three'));

    // its diff is the branch's own, not what main brought
    const { diff } = (await bd.srv.api(`api/loops/${id}/items/${asks.id}/diff`)).body;

    assert.match(diff, /^-main$/m);
    assert.match(diff, /^\+both$/m);

    // your words: the round goes on in the same tree, and it is asked about again
    const words = 'echo ours > a.txt; git commit -q --amend -a --no-edit';

    bd.tell('plan', [{ match: 'The user says: ours', sh: `cd '${asks.tree}' && ${words}`, answer: held(asks.tree) }]);
    assert.equal((await bd.answer(id, asks, { choice: 'say', words: 'ours' })).status, 200);

    const again = await waitFor(
      async () => (await bd.items(id)).find(one => one.title === 'two' && one.state !== 'work'),
      {
        what: 'its round over',
      },
    );

    assert.equal(again.ask?.kind, 'push', again.said);
    assert.match(val(bd.rounds().at(-1), '--append-system-prompt'), /environment\/two alone, whose rebase is held in/);
    assert.equal(tip('environment/two'), was);

    // an edit of yours there, not committed: not pushed without it, nor removed
    writeFileSync(join(again.tree, 'a.txt'), 'by hand\n');
    const no = await bd.answer(id, again, { choice: 'push' });

    assert.equal(no.status, 409);
    assert.match(no.body.error, /changes not committed, which would be lost/);
    assert.equal(readFileSync(join(again.tree, 'a.txt'), 'utf8'), 'by hand\n');
    git(again.tree, 'checkout', '-q', 'a.txt');
    assert.equal((await bd.answer(id, again, { choice: 'push' })).status, 200);
    assert.equal(git(cwd, 'show', `${tip('environment/two')}:a.txt`), 'ours');

    // its build failed, and the fix is held for your word: asked about too
    const failed = {
      status: 'completed',
      conclusion: 'failure',
      url: 'https://github.com/acme/widgets/actions/runs/2',
    };

    bd.tell('runs', { 'environment/two': { ...failed, createdAt: new Date().toISOString() } });
    const build = await bd.inState(id, 'ask', item => item.ask.kind === 'build');

    bd.tell('plan', [
      {
        match: '^The build of environment/two failed',
        sh: 'git worktree add -q -B environment/two "$ROUND/two" origin/environment/two; cd "$ROUND/two"; echo fixed > a.txt; git commit -q --amend -a --no-edit',
        answer: held('{ROUND}/two'),
      },
    ]);

    assert.equal((await bd.answer(id, build, { choice: 'look' })).status, 200);
    const fix = await bd.inState(id, 'ask', item => item.ask.kind === 'push');

    // the loop deleted: git knows of no worktree of it
    assert.ok(git(cwd, 'worktree', 'list').includes(fix.tree));
    assert.equal((await bd.send(`api/loops/${id}`, 'DELETE')).status, 200);
    assert.equal(existsSync(fix.tree), false);
    git(cwd, 'checkout', '-q', 'environment/two');
  } finally {
    await bd.srv.stop();
  }
});

test('environment branches: a round with no answer, left: each branch asks; an old one the loop rebased is still old', async () => {
  const { cwd } = repo();

  branch(cwd, 'environment/one', 'b.txt', 'b\n');
  branch(cwd, 'environment/old', 'd.txt', 'd\n', '2026-08-01T10:00:00Z');
  writeFileSync(join(cwd, 'a.txt'), 'main\n');
  git(cwd, 'commit', '-qam', 'main moves');
  git(cwd, 'push', '-q', 'origin', 'main');
  // rebased since, as the loop does: committed today, written long ago
  git(cwd, 'checkout', '-q', '-B', 'environment/old', 'origin/environment/old');
  git(cwd, 'rebase', '-q', 'main~1', '--force-rebase');
  git(cwd, 'push', '-q', '-f', 'origin', 'environment/old');
  git(cwd, 'checkout', '-q', 'main');
  const bd = await board({ plan: [{ match: '^Rebase these branches of widgets', fail: 'cut short' }] });

  try {
    const loop = { do: 'goal', goal: 'env', cwd, when: { cron: '0 7 * * 1-5' } };
    const { id } = (await bd.srv.post('api/loops', { loop })).body.loop;

    await bd.srv.post(`api/loops/${id}/look`);
    const failed = await bd.inState(id, 'ask', item => item.ask.kind === 'failed');
    const stale = await bd.inState(id, 'ask', item => item.ask.kind === 'stale');

    assert.deepEqual(
      stale.ask.points.map(point => point.id),
      ['environment/old'],
    );

    assert.equal((await bd.answer(id, failed, { choice: 'leave' })).status, 200);
    assert.equal((await bd.inState(id, 'ask', item => item.title === 'one')).ask.kind, 'retry');
  } finally {
    await bd.srv.stop();
  }
});

test('an error channel: one list a day, a fix started, a ticket made as you left it, and what you ignore stays ignored', async () => {
  const { cwd } = repo();

  const error = (key, count, raise = true) => ({
    key,
    title: `${key} fails`,
    count,
    said: 'Since Monday.',
    where: 'a.js:1',
    size: 'small',
    raise,
  });

  const bd = await board({
    fake: true,
    plan: [
      {
        match: 'Write the ticket',
        answer: { said: 'A bug.', project: 'SHOP', type: 'Bug', summary: 'Login fails', description: 'It fails.' },
      },
      {
        match: 'createJiraIssue',
        answer: { sent: true, link: 'https://acme.atlassian.net/browse/SHOP-9' },
        calls: [{ name: 'mcp__claude_ai_Atlassian__createJiraIssue', result: '{}' }],
      },
      { match: 'any of the user’s repos', answer: { said: 'One.', errors: [{ ...error('login', 3), repo: 'far' }] } },
      {
        match: 'the user ignores it',
        answer: { said: 'Two again.', errors: [error('login', 4), error('cart', 5), error('mail', 1)] },
      },
      {
        match: 'Errors known already',
        answer: {
          said: 'Three errors.',
          errors: [error('login', 3), error('cart', 2), error('mail', 1), error('noise', 90, false)],
        },
      },
    ],
  });

  try {
    const loop = {
      do: 'goal',
      goal: 'errors',
      cwd,
      args: { who: [{ id: 'C0ERR', name: 'shop-errors', kind: 'channel' }] },
    };

    const { id } = (await bd.srv.post('api/loops', { loop })).body.loop;
    const named = name => item => item.title === `${name} fails`;

    await bd.srv.post(`api/loops/${id}/look`);
    await bd.inState(id, 'ask', named('mail'));
    assert.equal((await bd.inState(id, 'off', named('noise'))).sub, '90 times, new', 'known, and not raised');

    await bd.answer(id, await bd.inState(id, 'ask', named('cart')), { choice: 'ignore' });
    assert.match((await bd.loop(id)).work.notes[0].text, /cart fails.*ignored/);

    await bd.answer(id, await bd.inState(id, 'ask', named('login')), { choice: 'ticket' });
    const ticket = await bd.inState(id, 'ask', item => item.ask.kind === 'ticket');

    assert.equal(ticket.ask.q, 'Make this Bug in SHOP?');

    const made = await bd.answer(id, ticket, {
      choice: 'make',
      points: [{ id: 'summary', text: 'Login fails for new users' }],
    });

    assert.equal(made.status, 200, JSON.stringify(made.body));
    assert.match((await bd.inState(id, 'done', named('login'))).said, /SHOP-9/);
    assert.equal(mayOf(bd.rounds().at(-1)).call.input.summary, 'Login fails for new users');

    const fix = await bd.answer(id, await bd.inState(id, 'ask', named('mail')), { choice: 'fix' });

    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    assert.match((await bd.inState(id, 'done', named('mail'))).said, /A fix started/);

    const reads = () => bd.rounds().filter(args => /worth|fix first/.test(val(args, '--append-system-prompt')));

    await bd.srv.post(`api/loops/${id}/look`);
    await waitFor(() => reads().length === 2, { what: 'the next read' });
    const again = await bd.inState(id, 'ask', named('login'));

    assert.equal(again.sub, '4 times, was 3');
    assert.equal((await bd.items(id)).find(named('cart')).state, 'off', 'ignored, and not five times worse');
    assert.notEqual(val(reads()[0], '--session-id'), val(reads()[1], '--session-id'), 'a chat a day');

    // no repo named: each error is looked for among yours, and one whose code is not here has no fix to start
    const wide = (await bd.srv.post('api/loops', { loop: { ...loop, cwd: undefined, name: 'Wide' } })).body.loop;

    assert.equal(wide.cwd, undefined);
    await bd.srv.post(`api/loops/${wide.id}/look`);
    const lost = await bd.inState(wide.id, 'ask', named('login'));

    assert.deepEqual(
      lost.ask.choices.map(one => one.t),
      ['Make a ticket', 'Ignore it'],
    );

    assert.match(lost.said, /^`far\/a\.js:1` · /, 'its repo said, since the loop names none');
  } finally {
    await bd.srv.stop();
  }
});

test('a sentence read: one PR by its address costs nothing; the rest by a small claude, checked as a loop typed by hand', async () => {
  const { cwd } = repo();
  const bd = await board({ env: { ORG_DIR: join(cwd, '..') } });

  try {
    await bd.send('api/loops/rules', 'PUT', { quiet: { from: '22:00', to: '08:00' } });
    const read = async say => (await bd.srv.post('api/loops/understand', { say })).body;
    const own = await read(`Review ${PR} at max effort until it’s ready to approve.`);

    assert.deepEqual(own.draft.args, { url: PR, effort: 'max' });
    assert.equal(own.missing, '');
    assert.equal(own.facts.ends, 'Approved, merged or closed');
    assert.equal(bd.rounds().length, 0);

    bd.tell('plan', [
      { match: 'rebase widgets', answer: { kind: 'env', repo: 'widgets', cron: '0 7 * * *' } },
      { match: 'review PRs from Sam', answer: { kind: 'slack', who: [sam] } },
      { match: 'watch someone', answer: { kind: 'slack', missing: 'Who is that on Slack?' } },
      { match: 'review gears#3', answer: { kind: 'pr', pr: 'gears#3' } },
      { match: 'review widgets#3', answer: { kind: 'pr', pr: 'widgets#3' } },
      { match: 'make coffee', answer: { kind: 'none' } },
    ]);

    const env = await read('rebase widgets env branches every day at 7');

    assert.equal(env.draft.cwd, cwd);
    assert.equal(env.words, 'every day 07:00');
    assert.equal(env.night, true, 'a time of yours in the quiet hours is one you mean');
    assert.deepEqual(mayOf(bd.rounds()[0]), { find: true });

    assert.equal(
      (await read('review PRs from Sam')).facts.looks,
      'Slack, only what’s new, then each PR. Every 15 min, weekdays 09:00 to 19:00',
    );

    assert.equal((await read('watch someone')).missing, 'Who is that on Slack?');
    assert.match((await read('review gears#3')).missing, /Which PR/);
    assert.equal((await read('review widgets#3')).draft.args.url, 'https://github.com/acme/widgets/pull/3');
    assert.equal((await read('make coffee')).draft, null);
  } finally {
    await bd.srv.stop();
  }
});

test('a chat handed over: the loop goes on in it, off the list until the loop is let go; one PR is one loop’s', async () => {
  const dir = tmpDir('peix-goal-hand-');
  const cwd = realpathSync(tmpDir('peix-goal-cwd-'));
  const id = '11111111-2222-4333-8444-555555555555';
  const folder = join(dir, 'claude', 'projects', cwd.replace(/[/.]/g, '-'));

  const line = (type, uuid, parentUuid, content, more = {}) =>
    JSON.stringify({
      type,
      uuid,
      parentUuid,
      cwd,
      sessionId: id,
      timestamp: new Date().toISOString(),
      message: { role: type, content, ...more },
    });

  mkdirSync(folder, { recursive: true });

  writeFileSync(
    join(folder, `${id}.jsonl`),
    `${line('user', 'u1', null, `review ${PR}`)}\n${line('assistant', 'a1', 'u1', [{ type: 'text', text: 'Two findings.' }], { stop_reason: 'end_turn' })}\n`,
  );

  const bd = await board({
    dir,
    keep: true,
    prs: { 'acme/widgets#12': pr() },
    plan: [{ match: "a loop's", answer: { state: 'wait', said: 'Going on.' } }],
  });

  try {
    const given = await bd.srv.post('api/loops/handover', { session: id, url: PR });

    assert.equal(given.status, 200, JSON.stringify(given.body));
    const item = await bd.inState(given.body.loop.id, 'wait', one => one.said === 'Going on.');

    assert.equal(item.session, id);
    assert.equal(item.cwd, cwd);
    assert.equal(val(bd.rounds()[0], '--resume'), id, 'the same chat');
    const chat = (await bd.srv.api('api/sessions')).body.sessions.find(one => one.id === id);

    assert.equal(chat.runOf.shown, false);
    assert.equal((await bd.srv.post('api/loops/handover', { session: id, url: PR })).status, 409);
    assert.equal((await bd.srv.post('api/loops/handover', { session: 'nope', url: PR })).status, 404);

    // the loop deleted: the chat was yours, and is on your list again, after a restart too
    const listed = async () => (await bd.srv.api('api/sessions')).body.sessions.find(one => one.id === id);

    assert.equal((await bd.send(`api/loops/${given.body.loop.id}`, 'DELETE')).status, 200);
    assert.equal((await listed()).runOf, null);
    await sleep(500); // the store is written a moment on
    await bd.srv.restart();
    await waitFor(listed, { what: 'the chat, after a restart' });
    assert.equal((await listed()).runOf, null);
  } finally {
    await bd.srv.stop();
  }
});

test('a chat begun to review a PR says so; one at work is handed over as its turn ends, or kept after all', async () => {
  assert.equal(reviewIn(`review ${PR}/files please`), PR);
  assert.equal(reviewIn(`<command-name>/pr-review</command-name><command-args>${PR}</command-args>`), PR);
  assert.equal(reviewIn(`look at ${PR}`), null);
  assert.equal(reviewIn(`review ${PR} and https://github.com/acme/widgets/pull/13`), null, 'which one?');

  const dir = tmpDir('peix-goal-busy-');
  const cwd = realpathSync(tmpDir('peix-goal-cwd-'));
  const claude = spawn('sleep', ['60']);
  const registry = join(dir, 'claude', 'sessions', `${claude.pid}.json`);

  const { chats } = makeFixture(join(dir, 'claude'), [
    { cwd, prompt: `Review ${PR}`, reply: 'Reading it.', at: new Date(), live: { pid: claude.pid, status: 'busy' } },
  ]);

  const { id } = chats[0];
  const bd = await board({ dir, keep: true, prs: { 'acme/widgets#12': pr() } });
  const chat = async () => (await bd.srv.api('api/sessions')).body.sessions.find(one => one.id === id);
  const handing = async () => (await bd.srv.api('api/loops')).body.handing;

  const busy = status =>
    writeFileSync(registry, JSON.stringify({ ...JSON.parse(readFileSync(registry, 'utf8')), status }));

  try {
    assert.equal((await waitFor(async () => (await chat())?.alive && chat(), { what: 'the chat' })).toReview, PR);
    busy('waiting');
    await waitFor(async () => (await chat()).status === 'needs-input', { what: 'it asks', timeout: 15_000 });
    const given = await bd.srv.post('api/loops/handover', { session: id, url: PR });

    assert.equal(given.body.waits, true, JSON.stringify(given.body));
    assert.deepEqual(await handing(), [id]);
    assert.equal((await bd.send(`api/loops/handover/${id}`, 'DELETE', {})).status, 200);
    assert.deepEqual(await handing(), [], 'kept after all');
    await bd.srv.post('api/loops/handover', { session: id, url: PR });
    busy('idle');

    const loop = await waitFor(async () => (await bd.srv.api('api/loops')).body.loops.find(one => one.goal === 'pr'), {
      what: 'the loop made once its turn ended',
      timeout: 15_000,
    });

    assert.equal(loop.work.items[0].session, id);
    assert.deepEqual(await handing(), []);
    assert.equal((await chat()).runOf.shown, false);
    await waitFor(() => claude.exitCode !== null || claude.signalCode, { what: 'its claude ended' });
  } finally {
    claude.kill();
    await bd.srv.stop();
  }
});

/** A weekday's noon, where nobody's weekend holds a ping. */
function tuesdayNoon() {
  const noon = new Date();

  noon.setHours(12, 0, 0, 0);
  do noon.setDate(noon.getDate() + 1);
  while (noon.getDay() !== 2);
  return noon.getTime();
}

const kim = { id: 'U0KIM', name: 'Kim', kind: 'person' };

/** Who each message Slack was asked to take went to, in order. */
const sentTo = rounds =>
  rounds
    .map(args => mayOf(args).call)
    .filter(Boolean)
    .map(call => call.input.channel_id);

const WORDS = {
  match: 'Write the two messages',
  answer: { first: 'could you look at #14?', again: 'a nudge on #14', said: 'Two lines.' },
};

const chased = who => ({
  loop: { do: 'goal', goal: 'chase', args: { url: 'https://github.com/acme/widgets/pull/14', who } },
});

const MINE = { 'acme/widgets#14': pr({ author: { login: 'me' }, title: 'Mine' }) };

/** One call of Slack's, with what came of it. */
const sends = (channel_id, message, more) => ({
  match: channel_id,
  calls: [{ name: SEND, input: { channel_id, message }, ...more }],
});

test('a review chased: one person refused is no second message to the other, and a ping that may have gone is counted', async () => {
  const clock = movedClock(tuesdayNoon());
  const bd = await board({ prs: MINE, plan: [WORDS], env: clock.env });

  const said = async (id, find) => (await bd.inState(id, 'wait', item => find.test(item.said))).said;

  try {
    const { id } = (await bd.srv.post('api/loops', chased([sam, kim]))).body.loop;
    const asks = await bd.inState(id, 'ask');

    // the first: Kim refused, and said so; Sam has it, so the question is over
    const refused = { result: 'not_in_channel', failed: true };

    bd.tell('plan', [
      { ...sends('U0SAM', 'could you look at #14?', { result: '{}' }), answer: { sent: true } },
      { ...sends('U0KIM', 'could you look at #14?', refused), answer: { sent: false, trouble: 'not there' } },
    ]);

    assert.equal((await bd.answer(id, asks, { choice: 'send' })).status, 200);

    assert.equal(
      await said(id, /^Ping 1/),
      'Ping 1 of 5 sent to Sam. Not to Kim: not_in_channel. Again in an hour unless it’s reviewed.',
    );

    // the second: Slack took Sam's, and its claude ended without a word; Kim's never had an answer
    bd.tell('plan', [
      { ...sends('U0SAM', 'a nudge on #14', { result: '{}' }), fail: true },
      { ...sends('U0KIM', 'a nudge on #14', {}), fail: true },
    ]);

    clock.on(61);

    assert.equal(
      await said(id, /^Ping 2/),
      'Ping 2 of 5 sent to Sam. To Kim it may have gone: look in Slack. Again in an hour unless it’s reviewed.',
    );

    clock.on(16);
    await sleep(600);
    assert.deepEqual(sentTo(bd.rounds()), ['U0SAM', 'U0KIM', 'U0SAM', 'U0KIM'], 'no quarter of an hour’s second try');

    // no call made, whatever its claude says: tried again, and asked about once it fails twice in a row
    bd.tell('plan', [{ match: 'slack_send_message', answer: { sent: true } }]);
    clock.on(45);
    await said(id, /Tried again in a quarter/);
    clock.on(16);
    const again = await bd.inState(id, 'ask');

    assert.equal(again.ask.q, 'Send this to Sam and Kim again?');

    assert.deepEqual(
      again.ask.points.map(point => point.text),
      ['a nudge on #14'],
    );

    bd.tell('plan', [SENDS]);
    assert.equal((await bd.answer(id, again, { choice: 'send' })).status, 200);
    assert.match(await said(id, /^Ping 3/), /^Ping 3 of 5 sent to Sam and Kim\./);
  } finally {
    await bd.srv.stop();
  }
});

test('a restart as a message goes: nobody is sent it twice, and a reply that may have gone says so before it goes again', async () => {
  const dir = tmpDir('peix-goal-sending-');

  const asked = {
    match: 'ask the user something',
    answer: {
      asked: [{ channel_id: 'U0SAM', ts: '1.5', from: 'Sam', title: 'Why the limit', text: 'why 3 retries?' }],
    },
  };

  const drafted = { match: 'why 3 retries', answer: { state: 'send', said: 'In the config.', reply: 'the config' } };
  const slow = { ...SENDS, ms: 4000 };
  const one = await board({ prs: MINE, plan: [WORDS, asked, drafted, slow], dir, keep: true });
  const chase = (await one.srv.post('api/loops', chased([sam, kim]))).body.loop.id;

  const threads = (await one.srv.post('api/loops', { loop: { do: 'goal', goal: 'threads', args: { who: [sam] } } }))
    .body.loop.id;

  await one.srv.post(`api/loops/${threads}/look`);
  const words = await one.inState(chase, 'ask');
  const reply = await one.inState(threads, 'ask');

  // both on their way as the server goes
  const cut = [
    one.answer(chase, words, { choice: 'send' }),
    one.answer(threads, reply, { choice: 'send', points: [{ id: 'reply', text: 'the config, I think' }] }),
  ].map(sent => sent.catch(() => null));

  await waitFor(() => sentTo(one.rounds()).length === 2, { what: 'both begun' });
  await one.srv.stop();
  await Promise.all(cut);

  const two = await board({
    prs: MINE,
    plan: [SENDS],
    dir,
    keep: true,
  });

  try {
    const still = await two.inState(chase, 'ask');

    assert.match(still.said, /goes on with those it had not reached/);
    assert.equal((await two.answer(chase, still, { choice: 'send' })).status, 200);
    assert.deepEqual(sentTo(two.rounds()), ['U0KIM'], 'not Sam again');
    assert.match((await two.inState(chase, 'wait')).said, /sent to Kim\. To Sam it may have gone/);

    const anew = await two.inState(threads, 'ask');

    assert.equal(anew.ask.q, 'It may have gone already: look in Slack first. Send it again?');
    assert.equal(anew.ask.points[0].text, 'the config, I think', 'as you left it');
    assert.equal(anew.ask.choices[0].t, 'Send it again');

    // Slack took it, and its claude ended without a word: sent, and over
    two.tell('plan', [{ ...sends('U0SAM', 'the config, I think', { result: '{}' }), fail: true }]);
    assert.equal((await two.answer(threads, anew, { choice: 'send' })).status, 200);
    await two.inState(threads, 'done');
  } finally {
    await two.srv.stop();
  }
});

test(
  'no goal runs on a Linux whose box cannot start: each way to one is refused with the reason, and no claude starts',
  ON_LINUX,
  async () => {
    const bd = await board({
      prs: { 'acme/widgets#12': pr() },
      plan: [],
      env: { LOOP_BOX: '', BWRAP_BIN: '/bin/false' },
    });

    try {
      const loop = { do: 'goal', goal: 'pr', args: { url: PR } };

      for (const [path, body] of /** @type {[string, any][]} */ ([
        ['api/loops', { loop }],
        ['api/loops/understand', { say: `Review ${PR}` }],
        ['api/loops/handover', { session: 'none', url: PR }],
      ])) {
        const { status, body: said } = await bd.srv.post(path, body);

        assert.equal(status, 409, path);
        assert.match(said.error, /goals are off: their sandbox does not start here/, path);
      }

      const review = await bd.srv.post('api/prs/review', { url: PR });

      assert.ok(review.status >= 400);
      assert.match(review.body.error, /goals are off: their sandbox does not start here/);
      assert.ok(!(await bd.srv.api('api/loops')).body.loops.some(one => one.do === 'goal'));
    } finally {
      await bd.srv.stop();
    }
  },
);
