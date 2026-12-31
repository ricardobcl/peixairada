// The status bar's fish as an agent (2026-12-24): who has waited on you, by working time (fish/model.mjs); what its
// Claude is told of the board and what of its answer is kept (fish/brief.mjs); and the server's half of its line and its
// talk (fish/waits.mjs, talk.mjs): off, nothing of it answers; said once, over a restart; a question at a time, kept; no
// words of its go anywhere but by a press.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { alive, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines } from '../scripts/fixture.mjs';
import { prDesk, prUrl } from '../scripts/pr-desk.mjs';
import { answerOf, askWords, boardWords, folderNames, onList } from '../server/fish/brief.mjs';
import { cleanFish, fishOf, inHours, waitedOn, workedMs } from '../server/fish/model.mjs';
import { unseenOut } from '../server/terminals/typable.mjs';

const at = (day, hour, minute = 0) => new Date(2026, 0, day, hour, minute).getTime(); // the 5th is a Monday
const HOUR = 3600_000;

test('working time: the days’ hours alone, nights and weekends worth nothing', () => {
  assert.equal(workedMs(at(5, 10), at(5, 12)), 2 * HOUR);
  assert.equal(workedMs(at(5, 7), at(5, 10)), HOUR / 2, 'from 09:30');
  assert.equal(workedMs(at(5, 18), at(6, 10)), HOUR, 'the evening’s end and the morning’s start');
  assert.equal(workedMs(at(9, 17, 30), at(12, 10, 30)), 2 * HOUR, 'Friday to Monday');
  assert.equal(workedMs(at(10, 9), at(11, 20)), 0, 'a weekend');
  assert.equal(workedMs(at(6, 9), at(5, 9)), 0, 'not come yet');
  assert.ok(workedMs(0, at(5, 9)) > 0, 'an old date ends');
});

test('when a review is said: Monday to Friday, half past nine to half past six', () => {
  assert.equal(inHours(at(5, 9, 29)), false);
  assert.equal(inHours(at(5, 9, 30)), true);
  assert.equal(inHours(at(9, 18, 29)), true, 'Friday, to the last minute');
  assert.equal(inHours(at(9, 18, 30)), false);
  assert.equal(inHours(at(10, 12)), false, 'Saturday');
  assert.equal(inHours(at(11, 12)), false, 'Sunday');
});

const row = (number, more = {}) => ({
  url: `https://github.com/acme/widgets/pull/${number}`,
  repo: 'acme/widgets',
  number,
  title: 'One',
  author: 'joel',
  tab: 'yours',
  group: 'review',
  looked: true,
  why: 'joel asked you',
  chat: null,
  claude: null,
  ...more,
});

test('who has waited: reviews asked of you two working hours ago, the longest first, nothing put away', () => {
  const asked = { 1: at(5, 11), 2: at(5, 10), 3: at(5, 13), 4: null, 5: at(5, 10, 30) };
  const askedAt = url => (when => (when ? new Date(when).toISOString() : ''))(asked[url.split('/').at(-1)]);

  for (const other of [6, 7, 8, 9, 10, 11]) asked[other] = at(5, 10);

  const rows = [
    row(1),
    row(2),
    row(3),
    row(4),
    row(5, { group: 'reply' }),
    row(6, { away: true }),
    row(7, { claude: { state: 'work' } }),
    row(8, { group: 'reply', mine: true }),
    row(9, { author: 'renovate', bot: true }),
    row(10, { group: 'reply', state: 'draft' }),
    row(11, { group: 'reply', checks: 'fail' }),
  ];

  const waits = waitedOn(rows, askedAt, at(5, 14));

  assert.deepEqual(
    waits.map(one => one.number),
    [2, 5, 1],
    'one whose author wrote to you since too; not your own, a bot’s, a draft, nor one whose checks fail',
  );

  assert.equal(waits[0].name, 'widgets#2');

  assert.notEqual(
    waits[0].key,
    waitedOn(rows, () => new Date(at(5, 9)).toISOString(), at(5, 14))[1].key,
    'asked again, another wait',
  );
});

test('its switch, as the setup keeps it', () => {
  assert.deepEqual(cleanFish(null), { fish: null });
  assert.deepEqual(cleanFish({}), { fish: { prs: true, back: true } });
  assert.deepEqual(cleanFish({ prs: false, model: 'x' }), { fish: { prs: false, back: true } });
  assert.deepEqual(fishOf({}), { prs: true, back: true }, 'never set: on, with both its lines');
  assert.equal(fishOf({ fish: null }), null, 'turned off, it stays off');
  assert.ok(cleanFish('on').error);
});

const chat = (id, more = {}) => ({
  id,
  title: `Chat ${id}`,
  aiTitle: `Chat ${id}`,
  project: 'widgets',
  status: 'idle',
  lastReplyAt: new Date(at(5, 9)).toISOString(),
  prs: [],
  lastUserAt: new Date(at(5, 8)).toISOString(),
  ...more,
});

const board = more => ({ chats: [], rows: [], folders: [], plan: [], settings: [], keys: [], places: [], ...more });

test('the board in words: states and names, never your prompt or what was asked', () => {
  const { text, things } = boardWords(
    board({
      chats: [
        chat('one', {
          status: 'needs-input',
          statusSince: new Date(at(5, 9, 48)).toISOString(),
          ask: { text: 'Drop the secret table?' },
          prs: [{ label: 'gitlab.example/one/-/merge_requests/3', repo: null, number: null }],
        }),
        chat('two', {
          title: 'my secret prompt',
          aiTitle: null,
          lastPrompt: 'my secret prompt',
          lastReply: 'a secret reply',
        }),
      ],
      rows: [row(7, { at: new Date(at(5, 9)).toISOString() })],
      settings: [{ id: 'notifyOn', name: 'General › Notifications', say: 'When a chat finishes' }],
    }),
    at(5, 10),
  );

  assert.match(
    text,
    /c1 “Chat one” in widgets: asks the user something, for 12 min.*merge_requests\/3/,
    'a PR of any site',
  );

  assert.match(text, /c2 “A chat with no title yet”/);
  assert.match(text, /p1 widgets#7 “One” by joel: waits on the user, joel asked you, 1 h/);
  assert.match(text, /s1 General › Notifications: When a chat finishes/);
  assert.doesNotMatch(text, /secret/);
  assert.equal(things.get('c1').id, 'one');

  const kept = chat('three', {
    closing: 'Drop the secret table?',
    closingAt: new Date(at(5, 8)).toISOString(),
    lastReplyAt: new Date(at(5, 9, 30)).toISOString(),
  });

  const later = boardWords(board({ chats: [kept] }), at(5, 10)).text;

  assert.match(later, /: asked the user something 2 h ago, not answered yet; .* say more since, 30 min ago/);
  assert.doesNotMatch(later, /secret/);

  assert.match(
    askWords(
      text,
      [
        { role: 'user', text: 'Hi' },
        { role: 'fish', text: 'Hello.' },
        { role: 'fish', text: 'This?', propose: { chat: 'one', name: 'Chat one', words: 'Go on', end: 'dropped' } },
      ],
      'So?',
    ),
    /User: Hi\nYou: Hello\.\nYou: This\? \[You offered this message for the chat “Chat one”: “Go on” \(the user dropped it\)\][\s\S]*The user says now:\nSo\?$/,
  );
});

test('who waits on you is told as the board counts it: nothing muted, put away, folded or in Claude’s hands', () => {
  const asks = { alive: true, status: 'needs-input', statusSince: new Date(at(5, 9)).toISOString() };
  const put = { label: 'widgets#2', url: row(2).url, step: { why: 'joel asked you' } };

  const { text } = boardWords(
    board({
      chats: [
        chat('one', { ...asks, muted: true }),
        chat('two', asks),
        chat('three', { prs: [put], tasks: [{ id: 'build' }] }),
        chat('four', { closing: 'Shall I?' }),
        chat('five', { closing: 'Shall I?', snooze: { until: '' } }),
      ],
      rows: [
        row(1, { tab: 'theirs' }),
        row(2, { away: true }),
        row(3, { old: true }),
        row(4, { claude: { state: 'work' } }),
        row(5),
      ],
    }),
    at(5, 10),
  );

  assert.match(
    text,
    /On the user now: 2 chats asking something, 1 PR waiting\./,
    'a reply that ends on a question too',
  );

  assert.match(text, /“Chat three”.*1 thing of its still running in the background/);
  assert.match(text, /“Chat one”.*muted by the user/);
  assert.doesNotMatch(text, /“Chat two”.*muted/);
  assert.match(text, /“Chat three”.*PRs: widgets#2$/m, 'no word there that it waits');

  assert.deepEqual(
    text.match(/^p\d+ .*$/gm).map(said => said.replace(/^p\d+ (\S+) .*joel: (.*), joel asked you.*$/, '$1 $2')),
    [
      'widgets#5 waits on the user',
      'widgets#2 put away by the user',
      'widgets#3 folded, no news in two weeks',
      'widgets#4 Claude is at it',
      'widgets#1 waits on others',
    ],
  );
});

test('a board too long to tell whole: who asks is told first, and what was left out is said', () => {
  const many = Array.from({ length: 45 }, (_, index) => chat(`idle ${index}`));

  const { text } = boardWords(
    board({
      chats: [
        ...many,
        chat('at work', { status: 'working' }),
        chat('closing', { closing: 'Shall I?' }),
        chat('asks', { alive: true, status: 'needs-input' }),
      ],
      rows: Array.from({ length: 33 }, (_, index) => row(index + 1, { tab: index < 32 ? 'theirs' : 'yours' })),
    }),
    at(5, 10),
  );

  assert.deepEqual(
    [1, 2, 3, 4].map(place => text.match(new RegExp(`^c${place} “Chat (.*?)”`, 'm'))[1]),
    ['asks', 'closing', 'at work', 'idle 0'],
  );

  assert.match(text, /CHATS, 48 not done,.*\n(c.*\n){40}…and 8 more, not listed\n/);
  assert.match(text, /PULL REQUESTS, 33 open.*\np1 widgets#33 .*\n(p.*\n){29}…and 3 more, not listed$/);

  const waiting = Array.from({ length: 34 }, (_, index) => row(index + 1, { tab: index < 33 ? 'yours' : 'theirs' }));
  const all = boardWords(board({ rows: waiting }), at(5, 10)).text;

  assert.match(all, /33 PRs waiting/);

  assert.match(
    all,
    /PULL REQUESTS, 34 open.*\n(p.* waits on the user.*\n){33}…and 1 more, not listed$/,
    'none that waits',
  );
});

test('a chat the list does not show is not told of', () => {
  const now = at(5, 10);
  const old = new Date(now - 31 * 24 * HOUR).toISOString();

  assert.equal(onList({ lastActivity: old }, now), false, 'no word in a month');
  assert.equal(onList({ lastActivity: old, alive: true }, now), true);
  assert.equal(onList({ lastActivity: new Date(now).toISOString() }, now), true);
  assert.equal(onList({ lastActivity: new Date(now).toISOString(), removed: true }, now), false);
  assert.equal(onList({ lastActivity: new Date(now).toISOString(), runOf: { shown: false } }, now), false);
  assert.equal(onList({ alive: true }, now), true, 'an empty one of yours');
  assert.equal(onList({ alive: true, entrypoint: 'claude-vscode' }, now), false);
});

test('what does not show: the server writes it out as the page does, and a title told to Claude has none', () => {
  const give = readFileSync(new URL('../public/js/chat/give.js', import.meta.url), 'utf8');

  const pageOut = new Function(
    `${give.slice(give.indexOf('const UNSEEN ='), give.indexOf('/** @type {{ id: string, settle'))}; return unseenOut;`,
  )();

  for (const text of [
    'plain\r\nlines\rand\ttabs',
    'a\u202eb\u2066c\u200fd\u061ce',
    'tags \u{e0063}\u{e007f}, \u200b\ufeff\u00ad\u2028\ufff9',
    '👩‍💻 ❤️ 1️⃣ 👍🏽 x\u200dy ❤️\ufe0f 👩‍\u200d💻',
    '\x00\x1b[31m\x7f\x9b',
  ]) {
    assert.equal(unseenOut(text), pageOut(text).text, JSON.stringify(text));
  }

  const { text } = boardWords(
    board({ chats: [chat('one', { title: 'Tidy\u{e0072}\u{e0075}\u202e\r\nup 👩‍💻' })] }),
    at(5, 10),
  );

  assert.match(text, /“Tidy up 👩‍💻”/);
});

test('two folders of one name are told apart, by no more than it takes', () => {
  assert.deepEqual(
    [...folderNames(['/code/wallet', '/code/mono/apps/wallet', '/code/widgets', '/code/widgets', '/x/apps/wallet'])],
    [
      ['/code/wallet', 'code/wallet'],
      ['/code/mono/apps/wallet', 'mono/apps/wallet'],
      ['/code/widgets', 'widgets'],
      ['/x/apps/wallet', 'x/apps/wallet'],
    ],
  );

  assert.deepEqual([...folderNames(['/a/b', '/x/a/b']).values()], ['a/b', 'x/a/b'], 'one the end of the other');
});

test('an answer points only at what it was given, and its words are plain', () => {
  const { things } = boardWords(board({ chats: [chat('one')], folders: [{ name: 'widgets', cwd: '/code/widgets' }] }));

  assert.deepEqual(answerOf({ say: ' Yes. ', show: 'c1' }, things), {
    text: 'Yes.',
    show: { kind: 'chat', id: 'one', name: 'Chat one' },
  });

  assert.deepEqual(answerOf({ say: 'Yes.', show: '/etc/passwd' }, things), { text: 'Yes.' });
  assert.throws(() => answerOf({ show: 'c1' }, things), /nothing/);

  // what it names between quotes is a press from it: a thing of the board's alone, three at most, never a folder
  const say = '“Chat one” is done, “widgets” is a folder and “Chat ten” is none of yours.';

  assert.deepEqual(answerOf({ say }, things), {
    text: say,
    names: [{ name: 'Chat one', kind: 'chat', id: 'one' }],
  });

  // a name that several have: the one it shows; two of a kind and none shown, a press would open either
  const same = boardWords(
    board({
      chats: [chat('one', { title: 'Bump the deps' }), chat('two', { title: 'Bump the deps' }), chat('three')],
      rows: [row(61, { title: 'Chat three' })],
    }),
  ).things;

  const idOf = (kind, id) => [...same].find(([, thing]) => thing.kind === kind && thing.id === id)[0];
  const named = (words, show) => answerOf({ say: `“${words}” is ready.`, show }, same).names?.map(one => one.id);

  assert.deepEqual(named('Bump the deps', idOf('chat', 'two')), ['two']);
  assert.deepEqual(named('Bump the deps', idOf('chat', 'one')), ['one']);
  assert.equal(named('Bump the deps'), undefined);
  assert.deepEqual(named('Chat three'), ['three'], 'a chat before a PR of its title');
  assert.deepEqual(named('Chat three', idOf('pr', row(61).url)), [row(61).url]);

  const many = boardWords(board({ chats: ['one', 'two', 'three', 'four'].map(id => chat(id)) })).things;
  const all = [...many.values()].map(thing => `“${thing.name}”`).join(', ');

  assert.equal(answerOf({ say: all }, many).names.length, 3);

  assert.deepEqual(answerOf({ say: 'Send it?', propose: { to: 'c1', words: 'go\u001b[A on\nnow' } }, things).propose, {
    chat: 'one',
    name: 'Chat one',
    where: 'widgets',
    at: chat('one').lastReplyAt,
    asked: chat('one').lastUserAt,
    words: 'go⟨U+001B⟩[A on\nnow',
  });

  assert.equal(
    answerOf({ say: 'So?', propose: { to: 'c1', words: ' Look\u{e0072}\u{e006d}\u200b at \u202eit\t👩‍💻 ❤️ ' } }, things)
      .propose.words,
    'Look⟨U+E0072⟩⟨U+E006D⟩⟨U+200B⟩ at ⟨U+202E⟩it  👩‍💻 ❤️',
    'what does not show is written out: what is read is what goes',
  );

  assert.deepEqual(answerOf({ say: 'So?', propose: { to: 'f1', words: 'go' } }, things).propose, {
    cwd: '/code/widgets',
    name: 'widgets',
    words: 'go',
  });

  assert.deepEqual(
    answerOf({ say: 'So?', propose: { to: 'c9', words: 'go' } }, things).propose,
    { cwd: null, name: '', words: 'go' },
    'no such chat: a new one, said so',
  );

  const long = words => answerOf({ say: 'So?', propose: { to: 'c1', words } }, things);

  assert.equal(long('a'.repeat(20_000)).text, 'So?');
  assert.equal(long('a'.repeat(20_000)).propose.words.length, 20_000, 'whole');
  assert.match(long('a'.repeat(20_001)).text, /^So\? .*its end is missing/);
});

test('the server: off, nothing; its waits said once; a question at a time; words sent by a press alone', async () => {
  const desk = prDesk();
  const claudeDir = tmpDir('peix-fish-claude-');
  const dir = tmpDir('peix-fish-');

  const { chats } = makeFixture(claudeDir, [
    { title: 'Tidy the staging alerts', cwd: dir, prompt: 'Tidy them', reply: 'Tidied.' },
  ]);

  const boot = port =>
    startTestServer({
      claudeDir,
      dir,
      port,
      keep: true,
      fake: true,
      env: { ...desk.env, DESK_MS: '1000', FISH_WAITED_MS: '0', FISH_TICK_MS: '200' },
    });

  let srv = await boot(null);

  const send = async (path, body, method = 'POST') => {
    const answer = await srv.api(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    return { status: answer.status, ...answer.body };
  };

  /** A page on the board: what its stream last said of the fish. */
  const page = async () => {
    const stop = new AbortController();
    const seen = { fish: null, close: () => stop.abort() };
    const answer = await fetch(`${srv.url}events?key=${srv.key}`, { signal: stop.signal });

    (async () => {
      let held = '';

      for await (const chunk of answer.body.pipeThrough(new TextDecoderStream())) {
        held += chunk;
        const events = held.split('\n\n');

        held = events.pop();

        for (const event of events) {
          const match = event.match(/^event: (fish|snapshot)\ndata: (.*)$/);

          if (match) seen.fish = match[1] === 'fish' ? JSON.parse(match[2]) : JSON.parse(match[2]).fish;
        }
      }
    })().catch(() => {}); // closed, or the server gone

    return seen;
  };

  const talk = async () => (await srv.api('api/fish/talk')).body;

  const answers = reads =>
    writeFileSync(srv.env.FAKEREADER_FILE, JSON.stringify({ reads, fail: 'Break', hold: 'Hold on', lost: 'Far away' }));

  const settled = () =>
    waitFor(
      async () => {
        const now = await talk();

        return !now.asking && now;
      },
      { what: 'an answer', timeout: 10_000 },
    );

  try {
    assert.equal((await send('api/config', { fish: null }, 'PUT')).status, 200);
    assert.equal((await send('api/fish/ask', { text: 'Hi' })).status, 409, 'off');
    assert.equal((await send('api/config', { fish: {} }, 'PUT')).status, 200);
    let seen = await page();

    await waitFor(() => seen.fish?.waits.length === 2, { what: 'the two that wait', timeout: 8000 });
    const waits = seen.fish.waits;

    assert.deepEqual(waits.map(one => one.url).sort(), [prUrl('acme/bravo#18'), prUrl('acme/widgets#72')]);

    assert.deepEqual(
      waits.map(one => one.said),
      [false, false],
    );

    await send('api/fish/said', { keys: [waits[0].key, 'not one'] });
    await waitFor(() => seen.fish.waits[0].said, { what: 'one said' });

    // …and stays said, though none waits for a while
    await send('api/config', { fish: { prs: false } }, 'PUT');
    await waitFor(() => seen.fish.waits.length === 0, { what: 'none counted' });
    await send('api/fish/said', { keys: ['another'] });
    await send('api/config', { fish: {} }, 'PUT');
    await waitFor(() => seen.fish.waits.length === 2, { what: 'the two again' });

    assert.deepEqual(
      seen.fish.waits.map(one => one.said),
      [true, false],
    );

    assert.equal(seen.fish.hours, true, 'with no wait asked for, at any hour');

    // one whose author wrote to you as well is a `reply` in PRs, and waits no less; one a bot opened does not wait
    const before = desk.read();

    desk.write(prs => {
      const { author } = prs['acme/bravo#18'];

      prs['acme/bravo#18'].comments = { nodes: [{ author, createdAt: desk.iso(5) }] };
      prs['acme/widgets#72'].author = { ...prs['acme/widgets#72'].author, login: 'renovate', __typename: 'Bot' };
      for (const key of ['acme/bravo#18', 'acme/widgets#72']) prs[key].updatedAt = desk.iso(0);
    });

    await waitFor(() => seen.fish.waits.length === 1, { what: 'the bot’s gone', timeout: 8000 });
    assert.equal(seen.fish.waits[0].url, prUrl('acme/bravo#18'));

    desk.write(prs => {
      for (const key of ['acme/bravo#18', 'acme/widgets#72']) prs[key] = { ...before[key], updatedAt: desk.iso(-1) };
    });

    await waitFor(() => seen.fish.waits.length === 2, { what: 'both once more', timeout: 8000 });

    // a question at a time, and what an answer is about by the board's own id
    answers({
      'Do it': { say: 'Shall I?', propose: { to: 'c1', words: 'Tidy it again' } },
      'Run it': { say: 'Like this.', propose: { to: 'c1', words: ' !rm -r build' } },
      'Who is it?': { say: 'The staging one.', show: 'c1' },
    });

    assert.equal((await send('api/fish/ask', { text: ' ' })).status, 409);
    const long = await send('api/fish/ask', { text: 'word '.repeat(1000) });

    assert.equal(long.status, 409);
    assert.equal(long.error, 'it is 4,999 characters, and I read 4,000 at most');
    assert.deepEqual((await talk()).said, [], 'none of it asked');

    const asked = await send('api/fish/ask', {
      text: 'Who is it?',
      page: { settings: [{ id: 'x' }, null, 3], keys: 'no' },
    });

    assert.equal(asked.asking, true);
    assert.equal((await send('api/fish/ask', { text: 'And?' })).status, 409, 'one at a time');
    assert.equal((await send('api/fish/over', {})).status, 409, 'nor started over meanwhile');
    const first = await settled();

    assert.deepEqual(
      first.said.map(one => [one.role, one.text]),
      [
        ['user', 'Who is it?'],
        ['fish', 'The staging one.'],
      ],
    );

    assert.equal(first.said[1].show.name, 'Tidy the staging alerts');

    // words for a chat: nothing goes till they are sent, and once
    const spawned = async () => (await srv.api('api/terminals')).body.terminals.length;

    const replies = async text => {
      const lines = replyLines({ id: chats[0].id, cwd: dir, text, at: new Date() });

      appendFileSync(chats[0].file, lines.map(line => `${JSON.stringify(line)}\n`).join(''));

      await waitFor(
        async () => (await srv.api('api/sessions')).body.sessions.some(session => session.lastReply?.includes(text)),
        { what: `the reply “${text}”` },
      );
    };

    // …never as a command of Claude Code's: that would run
    await send('api/fish/ask', { text: 'Run it' });
    const command = (await settled()).said.at(-1);

    assert.equal(command.propose.words, '!rm -r build');
    assert.match((await send('api/fish/send', { id: command.id })).error, /command/);
    assert.equal(await spawned(), 0);

    // …nor into a chat that has gone on since: told where it stands, a second press sends them to it as it stood then
    await send('api/fish/ask', { text: 'Do it' });
    const { id } = (await settled()).said.at(-1);

    await replies('Shall I delete the staging database?');
    const gone = await send('api/fish/send', { id });

    assert.equal(gone.status, 409);
    assert.match(gone.error, /gone on since/);
    assert.equal((await send('api/fish/send', { id })).status, 409, 'nor by the same press again');
    await replies('And the backups too?');
    const again = await send('api/fish/send', { id, seen: gone.now });

    assert.equal(again.status, 409, 'gone on once more');
    assert.notDeepEqual(again.now, gone.now);

    assert.equal(await spawned(), 0);
    assert.equal((await send('api/fish/send', { id: 'nope' })).status, 409);
    const sent = await send('api/fish/send', { id, seen: again.now });

    assert.equal(sent.status, 200, sent.error);
    assert.equal(await spawned(), 1);
    assert.equal(sent.said.at(-1).propose.end, 'sent');
    assert.equal((await send('api/fish/send', { id })).status, 409, 'once');

    // with no network it is said so at once, and a question that is out can be stopped
    await send('api/fish/ask', { text: 'Far away' });
    assert.match((await settled()).said.at(-1).text, /cannot reach the network/);
    await send('api/fish/ask', { text: 'Hold on' });
    const stopped = await send('api/fish/stop', {});

    assert.equal(stopped.asking, false);

    assert.deepEqual(
      stopped.said.slice(-2).map(one => one.text),
      ['Hold on', 'Stopped.'],
    );

    assert.equal((await send('api/fish/stop', {})).status, 200, 'with none out, nothing');

    // one that fails says so, and is no part of what is sent next
    await send('api/fish/ask', { text: 'Break' });
    assert.equal((await settled()).said.at(-1).bad, true);

    // started over, taken back
    const whole = (await talk()).said.length;

    assert.deepEqual((await send('api/fish/over', {})).said, []);
    assert.equal((await send('api/fish/over', { undo: true })).said.length, whole);

    // over a restart: what was said stays said, the talk stays, and a question it cut off is told
    writeFileSync(srv.env.FAKEREADER_FILE, JSON.stringify({ hold: 'Hold on' })); // the "Break" above is in what it is sent
    await send('api/fish/ask', { text: 'Hold on' });
    seen.close();
    const { port } = srv;

    const reader = await waitFor(
      () => {
        const all = execFileSync('ps', ['-Ao', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n');

        const its = all
          .map(row => row.trim().split(/\s+/))
          .find(row => row[1] === String(srv.proc.pid) && /fakereader/.test(row.join(' ')));

        return its && Number(its[0]);
      },
      { what: 'its reader at work' },
    );

    await srv.stop();
    await waitFor(() => !alive(reader), { what: 'the reader ended with its server: nobody is there to hear it' });
    srv = await boot(port);
    assert.match((await talk()).said.at(-1).text, /restarted/);
    seen = await page();
    await waitFor(() => seen.fish?.waits.length === 2, { what: 'the waits again', timeout: 8000 });

    assert.deepEqual(
      seen.fish.waits.map(one => one.said),
      [true, false],
    );

    seen.close();

    // a board that said some before the rest were counted: all that wait by then are only counted
    await srv.stop();
    const db = new DatabaseSync(join(dir, 'db', 'board.db'));

    db.exec("DELETE FROM kept WHERE name = 'fish:from'");
    db.close();
    srv = await boot(port);
    seen = await page();
    await waitFor(() => seen.fish?.waits.length === 2, { what: 'the waits once more', timeout: 8000 });

    assert.deepEqual(
      seen.fish.waits.map(one => one.said),
      [true, true],
    );

    seen.close();

    await send('api/config', { fish: { prs: false } }, 'PUT');
    assert.equal(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')).fish.prs, false);
  } finally {
    await srv.stop();
  }
});
