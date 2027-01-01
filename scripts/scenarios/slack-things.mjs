// The Slack thread a chat came from is one of its things (2026-12-24), beside its PRs and tickets: on its card by its
// first words, in the row a PR's move and the plugins' words share, so the card is no taller; at a size with no such
// row, its mark in the top one; a chat put away says none; a card part, to leave out. In the header its mark, and a row
// in its list; in the properties a section; in the menus a row. Each opens the thread.
import { appendFileSync } from 'node:fs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { cards: 'compact', cardsEven: true } };

const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };

export default async function (ctx) {
  const at = new Date(Date.now() - 3_600_000);
  const url = `https://acme.slack.com/archives/${place.id}/p${tsOf(at).replace('.', '')}`;
  const other = `https://acme.slack.com/archives/C0RELEASES1/p${tsOf(at, 7).replace('.', '')}`;
  const cwd = process.cwd();
  const now = new Date(Date.now() - 30_000);

  const {
    chats: [chat, plain],
  } = makeFixture(ctx.fixture.dir, [
    { cwd, at: now, title: 'Refunds', prompt: `check ${url}, then ${other}`, reply: 'On it' },
    { cwd, at: now, title: 'No thread', prompt: 'hello', reply: 'hello' },
  ]);

  const read = toolLines({
    id: chat.id,
    cwd,
    at: now, // over before Done is pressed, however fast the machine
    name: 'mcp__claude_ai_Slack__slack_read_thread',
    input: { channel_id: place.id, message_ts: tsOf(at) },
    result: threadSaid(
      [
        { who: 'Noor Haddad', at, text: 'Refund stuck since *Friday*' },
        { who: 'Ana Prado', at: new Date(at.getTime() + 60_000), text: 'Looking' },
      ],
      { place },
    ),
  });

  appendFileSync(chat.file, `${read.map(line => JSON.stringify(line)).join('\n')}\n`);

  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  const seen = sel =>
    `(el => !!el && el.checkVisibility() && el.getBoundingClientRect().width > 0)(${card(chat.id)}.querySelector('${sel}'))`;

  await ctx.waitFor(`!!${card(chat.id)} && !!${card(plain.id)}`, { what: 'the cards' });
  await ctx.evaluate(`window.open = url => { (window.opened ||= []).push(url); }`);
  await ctx.settle();
  const height = () => ctx.evaluate(`${card(chat.id)}.getBoundingClientRect().height`);
  const before = await height();

  ctx.assert.equal(await ctx.evaluate(`!!${card(chat.id)}.querySelector('.xline, .slkmk')`), false, 'off: nothing');

  const setup = slack =>
    ctx.evaluate(
      `document.querySelector('#slackOn').checked !== ${slack} && document.querySelector('#slackOn').click()`,
    );

  await setup(true);
  await ctx.waitFor(seen('.xund[data-key="thread"]'), { what: 'its words on the card' });
  await ctx.evaluate(`document.querySelector('#slackOpenPick [data-open="side"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#slackOpenPick [data-open="side"]').getAttribute('aria-checked') === 'true'`,
    { what: 'its page, not its app' },
  );

  await ctx.settle();

  ctx.assert.equal(
    await ctx.evaluate(`${card(chat.id)}.querySelector('.xund').textContent`),
    'Refund stuck since Friday',
  );

  ctx.assert.equal(await height(), before, 'the card is as tall');
  ctx.assert.equal(await ctx.evaluate(seen('.slkmk')), false, 'the mark only where there is no row');
  await ctx.shot('1-card', { x: 0, y: 0, width: 560, height: 420 });

  // a press opens the chat and the thread
  await ctx.evaluate(`${card(chat.id)}.querySelector('.xund').click()`);
  await ctx.waitFor(`window.peix.state().current === '${chat.id}'`, { what: 'the chat' });
  ctx.assert.deepEqual(await ctx.evaluate(`window.opened`), [url]);

  // the header: one mark, the count, the list
  await ctx.waitFor(`document.querySelectorAll('#shead .slkmk').length === 1`, { what: 'its mark in the header' });

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#prToggle').getAttribute('aria-label')`),
    /^2 Slack threads/,
  );

  // its press shows the threads as read, and Slack from there (slack-show.mjs)
  await ctx.evaluate(`document.querySelector('#shead .slkmk').click()`);
  await ctx.waitFor(`document.querySelector('#slksdlg').open`, { what: 'the threads' });
  await ctx.evaluate(`document.querySelector('#slksdlg [data-slks="go"]').click()`);
  ctx.assert.equal(await ctx.evaluate(`window.opened.length`), 2);

  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  await ctx.evaluate(`document.querySelector('#slackBtn').click()`);
  ctx.assert.deepEqual(await ctx.evaluate(`window.opened`), [url, url, url], 'the card, the header, its menu');

  const rows = await ctx.evaluate(
    `[...document.querySelectorAll('#prlist .slkln')].map(row => [row.querySelector('.num').textContent, row.querySelector('.t').textContent, row.querySelector('.who').textContent])`,
  );

  ctx.assert.deepEqual(rows, [
    ['#payments', 'Refund stuck since Friday', '1 answer'],
    ['Slack', 'a Slack thread', ''],
  ]);

  // the properties
  const props = await ctx.evaluate(
    `[...document.querySelectorAll('#props h3[data-h="slack"] + .gplist .gpitem')].map(row => row.innerText.replace(/\\s+/g, ' ').trim())`,
  );

  ctx.assert.deepEqual(props, [
    'Refund stuck since Friday Noor Haddad · #payments · 1 answer',
    'a Slack thread not read by Claude here',
  ]);

  await ctx.settle();
  await ctx.shot('2-open');

  // compact alone has no such row: the mark, in the top one
  await ctx.evaluate(`document.querySelector('#cardsEven').click()`);
  await ctx.waitFor(seen('.top .slkmk'), { what: 'the mark' });
  ctx.assert.equal(await ctx.evaluate(seen('.xund')), false);
  await ctx.settle();
  await ctx.shot('3-compact', { x: 0, y: 0, width: 560, height: 420 });

  // a card part, to leave out
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stList').click()`);
  await ctx.waitFor(`!!document.querySelector('#cardLab [data-part="thread"]')`, { what: 'the part' });
  await ctx.evaluate(`document.querySelector('#cardLab [data-part="thread"]').click()`);
  await ctx.waitFor(`!${seen('.top .slkmk')}`, { what: 'none on the card' });
  await ctx.evaluate(`document.querySelector('#cardLab [data-part="thread"]').click()`);
  await ctx.evaluate(`document.querySelector('#settingsClose').click()`);

  // done: put away, it says nothing
  await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });
  await ctx.waitFor(`!${card(chat.id)}?.querySelector('.slkmk')`, { what: 'a done chat says none' });

  return { before, props };
}
