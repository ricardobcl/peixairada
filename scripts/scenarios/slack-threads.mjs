// A Slack thread in the chat that links it (2026-12-24). Settings › Slack is off at first, and a link a link. Switched
// on, the message with the link has a row under it — the thread's first words, who and where, how many answered, when
// Claude read it —, the link says where it goes, and a press unfolds the thread: what people wrote as text, their own
// tags and addresses inert. A thread read again moves the row's count; the switch off takes it all back.
import { appendFileSync } from 'node:fs';
import { searchSaid, threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

const READ = 'mcp__claude_ai_Slack__slack_read_thread';
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };

export default async function (ctx) {
  const at = minutes => new Date(Date.now() - 3_600_000 + minutes * 60_000);

  const thread = [
    { who: 'Noor Haddad', at: at(0), text: 'Refund stuck since *Friday*, see <https://acme.example/r/1|the refund>' },
    { who: 'Ana Prado', at: at(4), text: 'Looking :eyes: <img src=x onerror="window.hit=1"> `acme/widgets#12`' },
    { who: 'Noor Haddad', at: at(9), text: '```\nrefund 1: stuck\n```\n<javascript:window.hit=1|press here>' },
  ];

  const url = `https://acme.slack.com/archives/${place.id}/p${tsOf(at(0)).replace('.', '')}`;
  const cwd = process.cwd();

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    { cwd, at: new Date(Date.now() - 30_000), title: 'Refunds', prompt: `check ${url}`, reply: `Read ${url}, on it.` },
  ]);

  const tell = (name, input, result) =>
    appendFileSync(
      chat.file,
      `${toolLines({ id: chat.id, cwd, name, input, result })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  tell('mcp__claude_ai_Slack__slack_search_public', { query: 'refund' }, searchSaid([{ ...thread[0], place }]));
  tell(READ, { channel_id: place.id, message_ts: tsOf(at(0)) }, threadSaid(thread));
  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${chat.id}"]')`, { what: 'its card' });
  await ctx.openChat(chat.id);

  const link = `document.querySelector('#log .msg.user .text a')`;
  const row = `document.querySelector('#log .msg.user > .slk')`;

  await ctx.waitFor(`!!${link}`, { what: 'your message' });
  ctx.assert.equal(await ctx.evaluate(`${link}.textContent`), url, 'off: the address as you wrote it');
  ctx.assert.equal(await ctx.evaluate(`!!${row}`), false);

  // Settings › Slack, on
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stSlack').click()`);
  await ctx.settle();

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#slackNeeds')?.textContent || ''`),
    /^Needs the Slack connector on in your Claude \(claude\.ai › Connectors\)/,
    'what it needs, before it is on',
  );

  await ctx.shot('1-settings');
  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.evaluate(`document.querySelector('#settingsClose').click()`);
  await ctx.waitFor(`!!${row}?.querySelector('b')`, { what: 'the row under it' });

  ctx.assert.equal(await ctx.evaluate(`${link}.textContent`), 'the thread in #payments');
  ctx.assert.equal(await ctx.evaluate(`${link}.getAttribute('href')`), url);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#log .msg.assistant .text a').textContent`),
    'the thread in #payments',
    'in Claude’s words too',
  );

  ctx.assert.equal(
    await ctx.evaluate(`${row}.querySelector('.slkt b').textContent`),
    'Refund stuck since Friday, see the refund',
  );

  ctx.assert.match(
    await ctx.evaluate(`${row}.querySelector('small').textContent`),
    /^Noor Haddad in #payments · 2 answers · as read at /,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#log .msg.assistant .slk').length`),
    0,
    'under yours alone',
  );

  await ctx.settle();
  await ctx.shot('2-row');

  // unfolded: three messages, nothing of theirs run or loaded
  await ctx.evaluate(`${row}.querySelector('.slkrow').click()`);
  await ctx.waitFor(`${row}.querySelectorAll('.slkw').length === 3`, { what: 'the thread in the chat' });

  const said = await ctx.evaluate(
    `(box => ({ img: box.querySelectorAll('img').length, hit: window.hit ?? null, links: [...box.querySelectorAll('a')].map(a => a.getAttribute('href')), bold: box.querySelector('.slkx b').textContent, second: box.querySelectorAll('.slkx')[1].textContent, code: box.querySelector('.slkcode').textContent }))(${row}.querySelector('.slkmsgs'))`,
  );

  ctx.assert.deepEqual(said, {
    img: 0,
    hit: null,
    links: ['https://acme.example/r/1'],
    bold: 'Friday',
    second: 'Looking 👀 <img src=x onerror="window.hit=1"> acme/widgets#12',
    code: 'refund 1: stuck',
  });

  await ctx.settle();
  await ctx.shot('3-unfolded');

  // a later answer read by Claude: the count, and the thread in sight
  tell(
    READ,
    { channel_id: place.id, message_ts: tsOf(at(0)) },
    threadSaid([...thread, { who: 'Ana Prado', at: at(20), text: 'Fixed' }]),
  );

  await ctx.waitFor(`/3 answers/.test(${row}.querySelector('small').textContent)`, { what: 'the count' });
  await ctx.waitFor(`${row}.querySelectorAll('.slkw').length === 4`, { what: 'the answer in the thread' });

  // folded, and off again
  await ctx.evaluate(`${row}.querySelector('.slkrow').click()`);
  ctx.assert.equal(await ctx.evaluate(`${row}.querySelector('.slkmsgs').hidden`), true);
  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.waitFor(`!${row} && ${link}.textContent === ${JSON.stringify(url)}`, { what: 'the link a link again' });

  return { said };
}
