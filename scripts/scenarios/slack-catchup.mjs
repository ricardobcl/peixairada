// Home's Slack catch-up (2026-12-24): off, no block. On, three picks and what a look costs; pressed, the board's count,
// the haiku, and a row a message — who, what, why it is there, where —, what was left out behind its count. Slack's
// words are text. A row starts a chat on its thread, `check <link>` its first prompt: in the folder the thread is about,
// or in one you pick; the row then has its chat.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { searchSaid, tsOf } from '../fakes/slackwords.mjs';

const dir = tmpDir('peix-slack-catchup-');
const looks = `${dir}/looks.json`;
const prs = `${dir}/prs.json`;

writeFileSync(looks, '{}');
writeFileSync(prs, JSON.stringify({ 'acme/widgets#1': { state: 'MERGED', title: 'Retry' } }));

for (const name of ['widgets', 'gadgets']) {
  mkdirSync(`${dir}/roots/${name}/.git`, { recursive: true });
  writeFileSync(`${dir}/roots/${name}/.git/config`, `[remote "origin"]\n\turl = https://github.com/acme/${name}.git\n`);
}

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { FAKEREADER_FILE: looks, FAKEGH_PRS: prs },
};

const SEARCH = 'mcp__claude_ai_Slack__slack_search_public_and_private';
const payments = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const direct = { id: 'D0ANAPRADO1', kind: 'dm', name: 'Ana Prado' };

export default async function (ctx) {
  const at = minutes => new Date(Date.now() - minutes * 60_000);

  const said = [
    { who: 'Noor Haddad', at: at(50), place: payments, text: 'can you review https://github.com/acme/widgets/pull/1?' },
    { who: 'Noor Haddad', at: at(40), place: payments, text: 'https://github.com/acme/widgets/issues/9 is stuck' },
    { who: 'Ana Prado', at: at(12), place: direct, text: 'lunch moved?' },
  ];

  const linkOf = message => `https://acme.slack.com/archives/${message.place.id}/p${tsOf(message.at).replace('.', '')}`;

  const row = (message, kind, wants, what) => ({ kind, wants, what, link: linkOf(message) });

  writeFileSync(
    looks,
    JSON.stringify({
      looks: [
        {
          match: 'catch-up',
          ms: 700,
          answer: {
            items: [
              row(said[0], 'waits_on_you', 'review', 'a review of the retry'),
              row(said[1], 'waits_on_you', 'answer', 'the stuck refund <img src=x onerror="window.hit=1">'),
              row(said[2], 'asks_you', 'answer', 'whether lunch moved'),
            ],
            haiku: 'a refund sits still\nsomebody asks about lunch\nthe tide will bring both',
          },
          calls: [{ name: SEARCH, input: { query: 'to:me' }, result: searchSaid(said) }],
        },
      ],
    }),
  );

  /** A chat in that folder that came from that message's thread. */
  const began = (name, message, what) =>
    waitFor(
      async () =>
        (await ctx.server.api('api/sessions')).body.sessions.some(
          session =>
            session.cwd?.endsWith(`/roots/${name}`) &&
            session.slack?.[0]?.key === `${message.place.id}:${tsOf(message.at)}`,
        ),
      { what, timeout: 20_000 },
    );

  const block = `document.querySelector('#home .hslack')`;

  await ctx.waitFor(`!!${block}`, { what: 'Home' });
  ctx.assert.equal(await ctx.evaluate(`${block}.children.length`), 0, 'off: no block');

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slack: {}, roots: [{ dir: `${dir}/roots`, org: 'acme' }] }),
  });

  await ctx.waitFor(`!!${block}.querySelector('[data-range="hour"]')`, { what: 'its picks' });
  ctx.assert.equal(await ctx.evaluate(`!!${block}.querySelector('[data-range="since"]')`), false, 'never looked yet');
  await ctx.evaluate(`${block}.scrollIntoView({ block: 'center' })`);
  await ctx.settle();
  await ctx.shot('1-picks');

  await ctx.evaluate(`${block}.querySelector('[data-range="today"]').click()`);
  await ctx.waitFor(`/is reading your Slack/.test(${block}.textContent)`, { what: 'the look under way' });
  await ctx.waitFor(`${block}.querySelectorAll('.hsl').length === 2`, { what: 'its rows' });

  const drawn = await ctx.evaluate(
    `(box => ({ line: box.querySelector('.hsln b').textContent, haiku: box.querySelector('.hslh').innerText, rows: [...box.querySelectorAll('.hslm')].map(row => row.innerText.replace(/\\s+/g, ' ')), acts: [...box.querySelectorAll('.hsl > .btn')].map(button => button.textContent), img: box.querySelectorAll('img').length, hit: window.hit ?? null }))(${block})`,
  );

  ctx.assert.match(drawn.line, /^1 waits on you, 1 asks you, of 3 messages since /);
  ctx.assert.equal(drawn.haiku, 'a refund sits still\nsomebody asks about lunch\nthe tide will bring both');

  ctx.assert.match(
    drawn.rows[0],
    /^Noor Haddad the stuck refund <img src=x onerror="window.hit=1"> to you or your group · #payments · /,
  );

  ctx.assert.match(drawn.rows[1], /^Ana Prado whether lunch moved a direct message · \d+m$/);
  ctx.assert.deepEqual(drawn.acts, ['Start a chat in widgets', 'Start a chat…']);
  ctx.assert.deepEqual([drawn.img, drawn.hit], [0, null]);
  await ctx.evaluate(`${block}.scrollIntoView({ block: 'center' })`);
  await ctx.settle();
  await ctx.shot('2-read');

  await ctx.evaluate(`${block}.querySelector('[data-slk="left"]').click()`);

  ctx.assert.match(
    await ctx.evaluate(`${block}.querySelector('.hsl.done').innerText.replace(/\\s+/g, ' ')`),
    /^Noor Haddad a review of the retry merged · /,
  );

  await ctx.settle();
  await ctx.shot('3-left-out');

  // a chat in the folder the thread is about, its first words the thread's link
  await ctx.evaluate(`document.querySelectorAll('#home .hsl > .btn')[0].click()`);

  await began('widgets', said[1], 'the chat on the thread');

  // Home again: the row has its chat, and the other asks where
  await ctx.key('Digit0');

  await ctx.waitFor(`${block}?.querySelector('.hsl > .btn')?.textContent === 'Its chat'`, {
    what: 'its chat on the row',
  });

  await ctx.evaluate(`document.querySelectorAll('#home .hsl > .btn')[1].click()`);

  await ctx.waitFor(
    `document.querySelector('#pick').open && /where\\?/.test(document.querySelector('#pickq').placeholder)`,
    {
      what: 'the picker',
    },
  );

  await ctx.fill('#pickq', 'gadgets');
  await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow').length >= 1`, { what: 'the folder' });
  await ctx.settle();
  await ctx.shot('4-where');

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await began('gadgets', said[2], 'the chat in the folder picked');

  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.key('Digit0');
  await ctx.waitFor(`${block}?.children.length === 0`, { what: 'no block once off' });
}
