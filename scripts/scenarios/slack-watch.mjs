// New replies in the thread a chat came from (2026-12-24, Settings › Slack, off at first): "2 new replies" on its card, in
// words and never red, the card no taller; beside its mark in the header; gone once you open the thread.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { makeFixture } from '../fixture.mjs';

const looks = `${tmpDir()}/looks.json`;
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { cards: 'compact', cardsEven: true },
  env: {
    READER_BIN: fileURLToPath(new URL('../fakes/fakereader.mjs', import.meta.url)),
    FAKEREADER_FILE: looks,
    SLACK_WATCH_MS: '400',
    AWAY_MS: '999999999',
  },
};

export default async function (ctx) {
  const root = { who: 'Noor Haddad', at: ago(90), text: 'Refund stuck' };
  const replies = [9, 6].map(minutes => ({ who: 'Ana Prado', at: ago(minutes), text: 'any news?' }));
  const url = `https://acme.slack.com/archives/${place.id}/p${tsOf(root.at).replace('.', '')}`;

  writeFileSync(
    looks,
    JSON.stringify({
      looks: [
        {
          match: 'watch of',
          answer: { read: true },
          calls: [
            {
              name: 'mcp__claude_ai_Slack__slack_read_thread',
              input: { channel_id: place.id, message_ts: tsOf(root.at), oldest: '1.000000' },
              result: threadSaid([root, ...replies], { place }),
              failed: false,
            },
          ],
        },
      ],
    }),
  );

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    { cwd: process.cwd(), at: ago(30), title: 'Refunds', prompt: `check ${url}`, reply: 'On it' },
  ]);

  const card = `document.querySelector('#slist > .card[data-id="${chat.id}"]')`;
  const word = `${card}?.querySelector('.xund[data-key="thread"]')?.textContent`;

  const send = (path, body) =>
    ctx.server.api(path, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  await send('api/loops/rules', { quiet: null });
  await send('api/config', { slack: { open: 'side' } });
  await ctx.evaluate(`window.open = url => { (window.opened ||= []).push(url); }`);
  await ctx.waitFor(`${word} === 'a Slack thread'`, { what: 'its thread on the card' });
  await ctx.settle();
  const height = await ctx.evaluate(`${card}.getBoundingClientRect().height`);

  // the switch, with what it costs beside it
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="slack"]').click()`);
  await ctx.waitFor(`!document.querySelector('#slackWatch').disabled`, { what: 'the switch' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#slackWatch').checked`), false, 'off at first');
  ctx.assert.match(await ctx.evaluate(`document.querySelector('#slackWatchSay').textContent`), /a cent or two/);
  await ctx.evaluate(`document.querySelector('#slackWatch').click()`);

  await ctx.waitFor(`/Last looked .*, at 1 thread$/.test(document.querySelector('#slackWatchSay').textContent)`, {
    what: 'when it last looked',
  });

  await ctx.settle();
  await ctx.shot('1-settings');
  await ctx.evaluate(`document.querySelector('#settingsClose').click()`);

  await ctx.waitFor(`/^2 new replies · /.test(${word})`, { what: 'the words on the card' });
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(`${card}.getBoundingClientRect().height`), height, 'the card is as tall');

  ctx.assert.equal(
    await ctx.evaluate(`!!${card}.querySelector('.xund[data-key="thread"]').closest('.wrong, .bad')`),
    false,
    'never red',
  );

  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('#shead .slkmk .slkn')?.textContent === '2 new'`, { what: 'the header' });
  await ctx.settle();
  await ctx.shot('2-card-and-header');

  // opened, they are seen
  await ctx.evaluate(`document.querySelector('#shead .slkmk').click()`);
  await ctx.waitFor(`${word} === 'a Slack thread'`, { what: 'its replies seen' });
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#shead .slkn')`), false);

  return { ok: true };
}
