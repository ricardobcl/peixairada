// A chat that keeps going (2026-12-27, server/keep/, chat/keeps.js). What this checks: words of yours begin it, and its
// foot says at what, what it may do by itself and what wakes it, on two lines whatever has the first; the level changed
// there; its card on the list, saying so and what it did last; a question of its own over the line that goes on, with Stop;
// a PR opened meanwhile is looked at under it; Stop, and how it goes on; the offer for a chat begun with "review"
// makes it keep going, on the list; ⌥⌘Z, the list narrowed to those that do.
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { lookText } from '../../server/transcript/text.mjs';
import { makeFixture, replyLines } from '../fixture.mjs';

const dir = tmpDir('peix-keeps-');
const files = { prs: join(dir, 'prs.json'), look: join(dir, 'look') };
const iso = ago => new Date(Date.now() - ago).toISOString().replace(/\.\d{3}Z$/, 'Z');
const user = login => ({ login, __typename: 'User' });
const HOUR = 3_600_000;

const pr = (oid, more = {}) => ({
  state: 'OPEN',
  title: 'Retry declined refunds',
  author: user('noor'),
  createdAt: iso(5 * HOUR),
  updatedAt: iso(0),
  headRefOid: oid,
  headRefName: 'retry',
  ...more,
});

const mine = (oid, state, ago = 0) => ({
  viewerLatestReview: { submittedAt: iso(ago), state, commit: { oid } },
  reviews: { nodes: [{ author: user('me'), state, submittedAt: iso(ago), url: 'https://x' }] },
});

const gh = prs => writeFileSync(files.prs, JSON.stringify({ 'acme/repo-a#13': { state: 'MERGED' }, ...prs }));

gh({ 'acme/repo-a#12': pr('aaa1', mine('aaa1', 'CHANGES_REQUESTED', HOUR)) });

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  prefs: { cards: 'compact', cardsEven: true },
  env: {
    FAKEGH_PRS: files.prs,
    FAKE_LOOK: files.look,
    PR_WATCH_MS: '300',
    PR_TTL_MS: '1',
    REGISTRY_POLL_MS: '300',
    WAITS_TICK_MS: '100',
    WAIT_SETTLE_MS: '400',
    KEEP_REPO_MS: '300',
  },
};

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const { assert } = ctx;
  const card = `#slist > .card[data-id="${two.id}"]`;
  const text = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`);
  const height = () => ctx.evaluate(`document.querySelector('#waitline').getBoundingClientRect().height`);

  const says = (what, sel, words) =>
    ctx.waitFor(`document.querySelector(${JSON.stringify(sel)})?.textContent.includes(${JSON.stringify(words)})`, {
      what,
      timeout: 15_000,
    });

  const write = lines => appendFileSync(two.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  const claude = words => write(replyLines({ id: two.id, cwd: two.cwd, text: words, at: new Date() }));

  const you = words =>
    write([
      {
        type: 'user',
        uuid: `you-${Date.now()}`,
        sessionId: two.id,
        cwd: two.cwd,
        timestamp: new Date().toISOString(),
        message: { role: 'user', content: words },
      },
    ]);

  await ctx.server.api('api/loops/rules', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quiet: null, usageLine: null }),
  });

  await ctx.openChat(two.id);
  you('keep reviewing all open or draft PRs in repo-a, and post your reviews');
  await says('its foot', '#waitline .t', 'every open or draft PR in repo-a');
  claude('Posted: 2 points on repo-a#12.');
  await says('what wakes it, a new one too', '#waitline .kw', 'or a new one opens');
  assert.equal(await ctx.evaluate(`document.querySelector('#keepMay').value`), 'post', 'the level your words said');
  assert.equal(await text('#waitline .knever'), 'never merges', 'no claude runs: the next one is refused it');
  await says('its card', `${card} .kept .q`, 'nothing has moved yet');
  await ctx.settle();
  const tall = await height();

  await ctx.shot('keeps');

  await ctx.evaluate(
    `(sel => { sel.value = 'all'; sel.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#keepMay'))`,
  );

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)}).keep.may === 'all'`, { what: 'the level changed' });

  claude('Both are answered.\n\nShall I resolve the old thread on repo-a#12?');
  await says('its question', '#waitline .t', 'It asks you');
  await says('which stops nothing', '#waitline .kw', 'It still wakes when another PR moves');
  await ctx.settle();
  assert.equal(await height(), tall, 'as high with a question over it');
  await ctx.shot('asks');

  writeFileSync(files.look, 'I posted two points on repo-a#14.');

  gh({
    'acme/repo-a#12': pr('aaa1', mine('aaa1', 'CHANGES_REQUESTED', HOUR)),
    'acme/repo-a#14': pr('ccc1', { title: 'Refund twice' }),
  });

  await ctx.waitFor(`document.querySelector('#log .msg.looks')`, {
    what: 'the board’s words, under the question',
    timeout: 15_000,
  });

  assert.equal(await text('#log .msg.looks .lookwhy'), 'repo-a#14: new, by noor'.replace(/^/, '1 of 2 PRs moved. '));
  await says('what it did', `${card} .kept .q`, 'found something');

  gh({
    'acme/repo-a#12': pr('aaa1', mine('aaa1', 'CHANGES_REQUESTED', HOUR)),
    'acme/repo-a#14': pr('ccc1', { title: 'Refund twice', ...mine('ccc1', 'CHANGES_REQUESTED') }),
  });

  await says('what it did, by GitHub', `${card} .kept .q`, 'asked for changes on repo-a#14');
  await ctx.settle();
  await ctx.shot('did');

  // ⌥⌘Z: the list narrowed to them, each card with what it keeps at and what wakes it next, and every chat again
  const cards = () => ctx.evaluate(`[...document.querySelectorAll('#slist > .card')].map(el => el.dataset.id)`);
  const all = await cards();

  assert.ok(all.length > 1);
  assert.equal(await ctx.evaluate(`!!document.querySelector('.card .kmore')`), false);
  await ctx.key('KeyZ');
  await says('what it keeps at', `${card} .kmore b`, 'every open or draft PR in repo-a');
  await says('what wakes it next', `${card} .kmore span`, 'or a new one opens');
  assert.deepEqual(await cards(), [two.id], 'and no other');
  await says('what it did last', `${card} .kept .q`, 'asked for changes on repo-a#14');

  assert.ok(
    await ctx.evaluate(`document.querySelector('#rail [data-place="loops"]').classList.contains('on')`),
    'the rail’s arrow lit',
  );

  assert.match(await text('#gbar'), /^Chats1.*Keeps going/, 'said in the list’s bar');

  await ctx.settle();
  await ctx.shot('narrowed');
  await ctx.key('KeyZ');
  await ctx.waitFor(`!document.querySelector('.card .kmore')`, { what: 'every chat again' });
  assert.deepEqual((await cards()).length, all.length);

  await ctx.evaluate(`document.querySelector('#waitline [data-foot="keepstop"]').click()`);
  await says('stopped', '#waitline .t', 'Stopped');
  assert.ok(await ctx.evaluate(`!document.querySelector('${card} .kept')`), 'its card says so no more');
  await ctx.settle();
  await ctx.shot('stopped');
  await ctx.evaluate(`document.querySelector('#waitline [data-foot="keepgo"]').click()`);
  await says('and on', '#waitline .t', 'Keeps going');

  // a chat begun with "review" and a PR's link: an offer under its header, and it stays on the list
  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: two.cwd,
      prompt: 'review https://github.com/acme/repo-a/pull/14',
      reply: 'Two findings, both posted.',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const { id } = chats[0];

  await ctx.waitFor(`window.peix.session(${JSON.stringify(id)})?.prs?.[0]?.state === 'open'`, {
    what: 'the chat and its PR',
    timeout: 20_000,
  });

  // while another chat is open: its rounds, said where you left off, folded in the transcript, a mark each on its card
  await ctx.openChat(id);
  const offered = await text('#keepline');

  for (const term of (await ctx.server.terminals()).filter(one => one.exited === null)) {
    await ctx.server.api(`api/terminals/${term.id}`, { method: 'DELETE' });
  }

  let at = Date.now();

  for (const [index, answer] of [
    'Nothing new.',
    'Nothing new.',
    'Two points on repo-a#12.',
    'Nothing new.',
  ].entries()) {
    const prompt = lookText('check again', `repo-a#12: noor pushed (${index})`, 1, 'This chat keeps going by itself.');

    write([
      {
        type: 'user',
        uuid: `look-${index}`,
        sessionId: two.id,
        cwd: two.cwd,
        timestamp: new Date((at += 40)).toISOString(),
        message: { role: 'user', content: prompt },
      },
      ...replyLines({ id: two.id, cwd: two.cwd, text: answer, at: new Date((at += 40)) }),
    ]);
  }

  await ctx.waitFor(`document.querySelectorAll('${card} .kmarks i').length === 5`, { what: 'its rounds on the card' });

  assert.deepEqual(
    JSON.parse(
      await ctx.evaluate(
        `JSON.stringify([...document.querySelectorAll('${card} .kmarks i')].map(mark => mark.className))`,
      ),
    ),
    ['did', 'quiet', 'quiet', 'did', 'quiet'],
    'a mark a round',
  );

  await ctx.openChat(two.id);
  await says('since you were here', '#waitline .kw', '4 rounds');

  assert.match(
    await text('#waitline .kw'),
    /^Since \d\d:\d\d: 4 rounds, 3 with nothing for you\. Its question waits on you\.$|^Since \d\d:\d\d: 4 rounds, 3 with nothing for you\. Nothing waits on you\.$/,
  );

  await ctx.waitFor(`document.querySelector('#log .qrounds')`, { what: 'the folded rounds' });

  const folded = () =>
    ctx.evaluate(
      `JSON.stringify([[...document.querySelectorAll('#log .qrounds')].map(line => line.textContent), [...document.querySelectorAll('#log .msg.looks')].filter(row => row.offsetParent).length])`,
    );

  assert.deepEqual(JSON.parse(await folded()), [['2 rounds with nothing for you'], 3], 'the newest one stays');
  await ctx.settle();
  await ctx.shot('since');
  await ctx.evaluate(`document.querySelector('#log .qrounds').click()`);
  assert.equal(JSON.parse(await folded())[1], 5, 'opened');
  return { tall, offered };
}
