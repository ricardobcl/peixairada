// Loops with a goal (2026-12-14): said in words, seen as a whole, answered where they ask. The box — a template's blank
// typed over, one PR's address read with no claude, a sentence read by one, what is missing asked, its fields by hand —;
// a loop's page: its sentence, what it never does, a question with its points to the letter, one reworded, one dropped,
// what is posted; a box keeping its words and the keys through the stream's news; the overview by what each thing needs;
// one row over the chat list, on Home and in the title however many questions, the chats behind them off the list;
// what it remembers; a chat begun with "review" and a PR's link: the offer under its header, taken. Stills of each.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-goal-scene-');
const file = name => join(dir, name);
const tell = (name, value) => writeFileSync(file(name), JSON.stringify(value));
const PR = number => `https://github.com/acme/widgets/pull/${number}`;

const pr = (title, author, more = {}) => ({
  state: 'OPEN',
  title,
  author: { login: author },
  headRefOid: 'aaa1',
  headRefName: 'a-branch',
  ...more,
});

const PRS = {
  'acme/widgets#12': pr('Retry declined refunds', 'noor'),
  'acme/widgets#31': pr('Bump the rates client', 'sam'),
  'acme/widgets#40': pr('Cache the rate table', 'ana'),
  'acme/widgets#41': pr('New export button', 'ana', { isDraft: true }),
  'acme/widgets#42': pr('Round the fees once', 'noor'),
  'acme/widgets#43': pr('Log the rate source', 'sam'),
  'acme/gears#7': pr('Drop the v1 schema', 'sam'),
};

const PLAN = [
  { match: 'watch someone', answer: { kind: 'slack', missing: 'Who is that on Slack?' } },
  {
    match: 'sentence',
    answer: { kind: 'repo', repo: 'acme/widgets', effort: 'high' },
    ms: 300,
  },
  {
    match: `^Review ${PR(12)}`,
    answer: {
      state: 'post',
      said: 'Round 1: 2 of 7 findings held up.',
      dropped: ['`refund.ts:80` The mutex is released in a finally, so nothing leaks.'],
      notes: ['Leave naming alone in this repo.'],
    },
    review: {
      commit_id: 'aaa1',
      event: 'REQUEST_CHANGES',
      body: 'Two things on the retry path.',
      comments: [
        {
          path: 'src/refund.ts',
          line: 112,
          side: 'RIGHT',
          body: 'A retry after a timeout refunds twice: the second call has no idempotency key.\n\n```suggestion\nawait refund(id, { key })\n```',
        },
        { path: 'src/refund.ts', line: 140, side: 'RIGHT', body: 'A declined card is retried forever.' },
      ],
    },
  },
  {
    match: `^Review ${PR(31)}`,
    answer: { state: 'post', said: 'Round 1: five findings, none held up.' },
    review: { commit_id: 'aaa1', event: 'APPROVE', body: '' },
  },
  {
    match: `^Review ${PR(40)}`,
    answer: {
      state: 'ask',
      said: 'The table never expires.',
      question: 'Is a stale rate for up to an hour fine here?',
      choices: ['Yes, leave it', 'No, ask for an expiry'],
    },
  },
  {
    match: `^Review ${PR(42)}`,
    answer: { state: 'post', said: 'Round 1: nothing held up.' },
    review: { commit_id: 'aaa1', event: 'APPROVE', body: '' },
  },
  { match: '^Review https', answer: { state: 'wait', said: 'CI is red. Looks again when that changes.' } },
  { match: "a loop's", answer: { state: 'wait', said: 'Posted before. Waits for sam to push.' } },
];

tell('prs.json', PRS);
tell('plan.json', PLAN);
tell('runs.json', {});

export const meta = {
  server: true,
  fixture: 'auto',
  env: {
    LOOP_BIN: fileURLToPath(new URL('../fakes/fakeloop.mjs', import.meta.url)),
    FAKELOOP_PLAN: file('plan.json'),
    FAKEGH_PRS: file('prs.json'),
    FAKEGH_RUNS: file('runs.json'),
    FAKEGH_POSTED: file('posted'),
    LOOPS_TICK_MS: '200',
    LOOP_PR_MS: '300',
    LOOP_SETTLE_MS: '50',
    LOOP_LIST_MS: '500',
  },
  prefs: { lanesShut: [] },
};

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};
  const sel = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => ctx.evaluate(`${sel(selector)}.click()`);
  const type = text => ctx.send('Input.insertText', { text });

  const press = async (code, windowsVirtualKeyCode) => {
    const text = code === 'Enter' ? '\r' : undefined; // a form is sent by the character, not the key

    for (const kind of [text ? 'keyDown' : 'rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type: kind, key: code, code, windowsVirtualKeyCode, text });
    }
  };

  const textOf = selector => ctx.evaluate(`${sel(selector)}?.textContent || ''`);

  const row = title =>
    `[...document.querySelectorAll('#lppage .lgi')].find(one => one.querySelector('.lgt b').textContent === ${JSON.stringify(title)})`;

  const inRow = (title, selector) => `${row(title)}?.querySelector(${JSON.stringify(selector)})`;

  const posted = () =>
    existsSync(file('posted'))
      ? readFileSync(file('posted'), 'utf8')
          .trim()
          .split('\n')
          .map(line => JSON.parse(line))
      : [];

  const send = (path, method, body) =>
    ctx.server.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  await send('api/loops/rules', 'PUT', { quiet: null });

  // Loops opens on its sentences, and the box at their foot is the way to say what another should do: a PR's address in it
  // is read at once, with no claude
  await ctx.evaluate('window.peix.loops()');
  await ctx.waitFor(`!!${sel('#lppage .lpsayf input')}`, { what: 'the sentences' });
  await ctx.settle();
  await ctx.shot('empty');
  await ctx.evaluate(`${sel('#lppage .lpsayf input')}.focus()`);
  await type(`Review ${PR(12)} at xhigh effort until it’s ready to approve.`);
  await press('Enter', 13);
  await ctx.waitFor(`!!${sel('#lppage .lgunder')}`, { what: 'what was understood' });
  out.under = await textOf('#lppage .lgunder');

  assert.match(
    out.under,
    /^GoalReview widgets#12 at xhigh effort until it’s ready to approve\..*GitHub, when the PR changes.*At xhigh effort.*Before it posts/,
  );

  await click('#lppage [data-box="hand"]');
  await ctx.waitFor(`${sel('#lppage [data-h="url"]')}?.value === ${JSON.stringify(PR(12))}`, { what: 'its fields' });
  await ctx.settle();
  await ctx.shot('box');

  await ctx.evaluate(
    `(() => { const pick = ${sel('#lppage [data-h="effort"]')}; pick.value = 'max'; pick.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );

  await ctx.waitFor(`/at max effort/.test(document.getElementById('lgSay').value)`, {
    what: 'the sentence follows its fields',
  });

  // what it asks you is a field of a review's (2026-12-16): the sentence stays as it is, what it understood follows
  const asks = value =>
    ctx.evaluate(
      `(() => { const pick = ${sel('#lppage [data-h="asks"]')}; pick.value = ${JSON.stringify(value)}; pick.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    );

  out.asks = await ctx.evaluate(
    `[...${sel('#lppage [data-h="asks"]')}.options].map(one => one.value + ': ' + one.text)`,
  );

  assert.deepEqual(out.asks, [
    'post: Before it posts, and when it’s ready',
    'approve: Only before it approves, or when it needs you',
    'need: Only when it needs you',
  ]);

  const said = await ctx.evaluate(`document.getElementById('lgSay').value`);

  await asks('need');
  await ctx.waitFor(`/Only when it needs you/.test(${sel('#lppage .lgunder')}?.textContent)`, { what: 'it asks less' });
  assert.equal(await ctx.evaluate(`document.getElementById('lgSay').value`), said, 'the sentence as it was');
  assert.match(await textOf('#lppage .lgunder'), /Alone.*posts its reviews and replies, and approves/);
  await ctx.settle();
  await ctx.shot('box-asks');
  await asks('post');
  await ctx.waitFor(`/Before it posts/.test(${sel('#lppage .lgunder')}?.textContent)`, { what: 'as it was' });

  // its runs a day (2026-12-16): Settings' till it has its own; typed, and Save pressed at once, it is kept
  const cap = value =>
    ctx.evaluate(
      `(() => { const box = ${sel('#lppage [data-h="perDay"]')}; box.value = ${JSON.stringify(value)}; box.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    );

  assert.equal(await ctx.evaluate(`${sel('#lppage [data-h="perDay"]')}.placeholder`), '20, as every loop');
  await cap('40');
  await click('#lppage [data-box="start"]');

  // its page: the sentence, what it never does, the question with its points to the letter
  await ctx.waitFor(`!!${sel('#lppage .lgq')}`, { what: 'its question', timeout: 15000 });
  out.page = await textOf('#lppage .lgtop');
  assert.match(out.page, /widgets#12.*Never: merges, pushes\. At most 40 a day, its own/);

  assert.deepEqual(
    await ctx.evaluate(`[...document.querySelectorAll('#lppage .lgtop [data-ls]')].map(box => box.value)`),
    ['max', 'post'],
    'its sentence’s blanks',
  );

  // its own let go in its Edit: Settings' again
  await click('#lppage [data-page-act="edit"]');
  await ctx.waitFor(`${sel('#lppage [data-h="perDay"]')}?.value === '40'`, { what: 'its own, in its fields' });
  await cap('');
  await click('#lppage [data-box="start"]');

  await ctx.waitFor(`/At most 20 a day, as every loop/.test(${sel('#lppage .lgtop')}?.textContent)`, {
    what: 'Settings’ again',
  });

  await ctx.waitFor(`!!${sel('#lppage .lgq')}`, { what: 'its question, still' });
  out.ask = await textOf('#lppage .lgq');

  assert.match(
    out.ask,
    /Post these 2 points and request changes\?[\s\S]*src\/refund\.ts:112[\s\S]*idempotency key[\s\S]*Post all 2/,
  );

  assert.ok(await ctx.evaluate(`!!${sel('#lppage .lgp .codebox')}`), 'a comment as GitHub would show it');
  await ctx.settle();
  await ctx.shot('question');

  // one point reworded, one dropped; the words typed outlive the stream's news, and so do the keys
  await click('#lppage .lgi [data-lg="edit"][data-point="c0"]');
  await ctx.waitFor(`document.activeElement.dataset?.f?.startsWith('point:')`, { what: 'the point’s box, focused' });
  await ctx.evaluate(`document.activeElement.select()`);
  await type('It refunds twice after a timeout. Pass a key.');

  await send('api/loops/widgets12/notes', 'PUT', {
    notes: [{ text: 'Leave naming alone in this repo.' }, { text: 'No nits.' }],
  });

  await ctx.waitFor(`document.querySelectorAll('#lppage .lgnotes li').length === 2`, { what: 'the news drawn' });

  out.typed = await ctx.evaluate(
    `({ words: document.activeElement.value, at: document.activeElement.dataset.f?.split(':')[0] })`,
  );

  assert.deepEqual(out.typed, { words: 'It refunds twice after a timeout. Pass a key.', at: 'point' });
  await click('#lppage .lgi [data-lg="drop"][data-point="c1"]');

  await ctx.waitFor(`${sel('#lppage .lgq .btn.main')}?.textContent === 'Post 1'`, {
    what: 'the button counts what is left',
  });

  await click('#lppage [data-lg="dropped"]');
  await ctx.settle();
  await ctx.shot('edited');

  // a second loop, by a sentence claude reads: every PR of a repo
  await send('api/loops', 'POST', { loop: { do: 'goal', goal: 'pr', args: { url: PR(31) } } });
  await click('#lpNew');
  await ctx.waitFor(`document.activeElement.id === 'lgSay'`, { what: 'the box' });
  await type('keep an eye on everything open in widgets');
  await press('Enter', 13);

  await ctx.waitFor(
    `/Review every open PR in acme\\/widgets at high effort/.test(${sel('#lppage .lgunder')}?.textContent)`,
    {
      what: 'the sentence read',
    },
  );

  await ctx.settle();
  await ctx.shot('read');
  await click('#lppage [data-box="start"]');
  await ctx.waitFor(`/every open PR/.test(${sel('#lppage .lgtop h2')}?.textContent)`, { what: 'the repo’s loop' });

  // what is missing is asked, under the words
  await click('#lpNew');
  await ctx.waitFor(`document.activeElement.id === 'lgSay'`, { what: 'the box again' });
  await type('watch someone');
  await press('Enter', 13);
  await ctx.waitFor(`/Who is that on Slack/.test(${sel('#lppage .lgmiss')}?.textContent)`, { what: 'the question' });
  assert.ok(await ctx.evaluate(`!${sel('#lppage [data-box="start"]')}`), 'nothing to start yet');
  await ctx.settle();
  await ctx.shot('missing');

  // every sentence: who asks says so, and the button there opens the sitting on that loop
  await click('#lpAll');

  await ctx.waitFor(
    `document.querySelectorAll('#lppage [data-ls-ask]').length === 3 && !!${sel('#lppage .lpstop [data-go="sit"]')}`,
    { what: 'three that ask, and all of them in one sitting', timeout: 15000 },
  );

  out.lines = await ctx.evaluate(`[...document.querySelectorAll('#lppage .lpwk')].map(line => line.textContent)`);

  assert.ok(
    out.lines.some(line => /waiting on somebody.*In the last week: \d+ rounds on \d+ PRs/.test(line)),
    out.lines.join('\n'),
  );

  await ctx.settle();
  await ctx.shot('overview');
  await click('#lppage [data-ls-ask]');
  await ctx.waitFor(`document.getElementById('sit').open`, { what: 'the sitting' });
  await ctx.evaluate(`document.getElementById('sit').close()`);

  // out of Loops: the chats behind them are off the list, a row per loop that asks stands over it, and is counted once
  await ctx.evaluate('window.peix.loops()');

  await ctx.waitFor(
    `document.querySelectorAll('#lpasks .lgar').length === 3 && document.querySelectorAll('#home .hitem[data-k="loop"]').length === 3`,
    { what: 'the loops that ask, over the list and on Home' },
  );

  out.list = await ctx.evaluate(`({
    asks: [...document.querySelectorAll('#lpasks .lgar b')].map(one => one.textContent).sort(),
    cards: [...document.querySelectorAll('#slist > .card')].filter(card => /widgets#/.test(card.querySelector('.title')?.textContent)).length,
    title: document.title,
    dot: !${sel('#rail [data-place="loops"] .rdot')}.hidden,
    home: [...document.querySelectorAll('#home .hitem[data-k="loop"] .ht')].map(one => one.textContent).sort(),
    head: document.querySelector('#home .hhead').textContent,
    offer: document.querySelector('#home .sitgo').textContent,
  })`);

  const asking = (await ctx.server.api('api/loops')).body.loops.filter(loop =>
    loop.work?.items.some(item => item.state === 'ask'),
  );

  assert.deepEqual(out.list.asks, asking.map(loop => loop.name).sort());
  assert.deepEqual(out.list.home, out.list.asks);
  const questions = asking.flatMap(loop => loop.work.items.filter(item => item.state === 'ask')).length;

  assert.ok(questions > asking.length, 'one of them asks more than one thing');
  assert.equal(out.list.head, `${questions} things want you`, 'Home counts what is asked, as its button does');
  assert.equal(out.list.offer, `Answer the ${questions} that ask you`);
  assert.equal(out.list.cards, 0);
  assert.ok(out.list.title.startsWith(`(${asking.length}) `), out.list.title);
  assert.ok(out.list.dot);
  await ctx.settle();
  await ctx.shot('list');

  // the row opens the sitting on it, what you wrote still there; its head goes to the loop's page, where the answer posts
  // it, and nothing else
  await ctx.evaluate(`document.querySelector('#lpasks [data-loop="widgets12"]').click()`);
  await ctx.waitFor(`${sel('#sit .lgq .btn.main')}?.textContent === 'Post 1'`, { what: 'your draft of it' });
  await click('#sit [data-sit="go"]');
  await ctx.waitFor(`${sel('#lppage .lgq .btn.main')}?.textContent === 'Post 1'`, { what: 'the same on its page' });
  await click('#lppage .lgq .btn.main');
  await ctx.waitFor(`/Posted/.test(${inRow('widgets#12', '.lgs')}?.textContent)`, { what: 'what came of it' });

  const [sent] = posted();

  assert.equal(sent.body.event, 'REQUEST_CHANGES');

  assert.deepEqual(
    sent.body.comments.map(one => one.body),
    ['It refunds twice after a timeout. Pass a key.'],
  );

  // opened: its rounds, its chat
  await ctx.evaluate(`${inRow('widgets#12', '.lgt')}.click()`);
  await ctx.waitFor(`/Round 1/.test(${inRow('widgets#12', '.lgrs')}?.textContent)`, { what: 'its rounds' });
  await ctx.settle();
  await ctx.shot('rounds');
  await ctx.evaluate(`${inRow('widgets#12', '[data-lg="chat"]')}.click()`);

  await ctx.waitFor(`/This chat is the loop widgets#12’s/.test(${sel('#keepline')}.textContent)`, {
    what: 'its chat, saying whose it is',
  });

  await ctx.settle();
  await ctx.shot('chat');

  // a chat begun with "review" and a PR's link: an offer under its header, and a row of its menu
  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: ctx.fixture.chats[0]?.cwd || process.cwd(),
      prompt: 'review https://github.com/acme/gears/pull/7',
      reply: 'Two findings, both posted.',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const { id } = chats[0];

  await ctx.waitFor(`window.peix.session(${JSON.stringify(id)})?.prs?.[0]?.state === 'open'`, {
    what: 'the chat and its PR',
    timeout: 20000,
  });

  await ctx.openChat(id);
  await ctx.waitFor(`/Keep at gears#7\\?/.test(${sel('#keepline')}.textContent)`, { what: 'the offer' });
  assert.ok(await ctx.evaluate(`!!document.getElementById('keepAtBtn')`), 'the menu’s row');
  await ctx.settle();
  await ctx.shot('offer');
  await click('#keepline [data-keep="go"]');

  await ctx.waitFor(`/Keeps going/.test(${sel('#waitline')}.textContent)`, {
    what: 'its foot, saying that it keeps going',
  });

  await ctx.waitFor(`${sel('#keepline')}.hidden`, { what: 'the offer taken' }); // drawn a moment after the foot

  assert.ok(
    await ctx.evaluate(`!!document.querySelector('#slist > .card[data-id="${id}"] .kept')`),
    'on the list, saying so',
  );

  assert.equal(await ctx.evaluate(`document.querySelectorAll('.note.err').length`), 0, 'nothing was refused');
  return out;
}
