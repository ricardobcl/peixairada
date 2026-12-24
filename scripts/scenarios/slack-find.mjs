// A Slack thread's link pasted in the launcher, or in ⌥⌘K's box, brings up the chat that has it (2026-12-24): the one
// that came from it first, the one you named it in after it, then those whose transcript alone names it, once the server
// has read them; each says which it is. ⏎ before that answer waits for it. A thread no chat has says so. A thread's
// first words find its chat too. Off, a link is what it was: letters.
import { appendFileSync } from 'node:fs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', env: { TAIL_BYTES: '4000', HEAD_BYTES: '200' } };

const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };

export default async function (ctx) {
  const at = new Date(Date.now() - 7_200_000);

  const link = (minutes, query = '') =>
    `https://acme.slack.com/archives/${place.id}/p${tsOf(new Date(at.getTime() + minutes * 60_000)).replace('.', '')}${query}`;

  const cwd = process.cwd();
  const ago = minutes => new Date(Date.now() - minutes * 60_000);
  const filler = 'filler '.repeat(2000);

  const {
    chats: [came, , middle, only],
  } = makeFixture(ctx.fixture.dir, [
    { cwd, at: ago(50), title: 'Refunds', prompt: `check ${link(0)}`, reply: 'On it' },
    {
      cwd,
      at: ago(20),
      title: 'Later named',
      prompt: 'hello',
      reply: 'hello',
      lines: id => [
        ...replyLines({ id, cwd, text: 'hello', at: ago(30) }),
        {
          type: 'user',
          sessionId: id,
          uuid: `u-${id}`,
          cwd,
          timestamp: ago(20).toISOString(),
          message: { role: 'user', content: `like ${link(0)}` },
        },
      ],
    },
    {
      cwd,
      at: ago(10),
      title: 'In its middle',
      prompt: 'go',
      reply: 'ok',
      lines: id => [
        ...replyLines({ id, cwd, text: filler, at: ago(12) }),
        ...replyLines({ id, cwd, text: `From ${link(4, `?thread_ts=${tsOf(at)}&cid=${place.id}`)}.`, at: ago(12) }),
        ...replyLines({ id, cwd, text: filler, at: ago(11) }),
        { type: 'ai-title', sessionId: id, aiTitle: 'In its middle' },
        ...replyLines({ id, cwd, text: 'done', at: ago(10) }),
      ],
    },
    {
      cwd,
      at: ago(9),
      title: 'Its middle alone',
      prompt: 'go',
      reply: 'ok',
      lines: id => [
        ...replyLines({ id, cwd, text: filler, at: ago(12) }),
        ...replyLines({ id, cwd, text: `From ${link(30)}.`, at: ago(12) }),
        ...replyLines({ id, cwd, text: filler, at: ago(11) }),
        { type: 'ai-title', sessionId: id, aiTitle: 'Its middle alone' },
        ...replyLines({ id, cwd, text: 'done', at: ago(9) }),
      ],
    },
  ]);

  appendFileSync(
    came.file,
    `${toolLines({
      id: came.id,
      cwd,
      name: 'mcp__claude_ai_Slack__slack_read_thread',
      input: { channel_id: place.id, message_ts: tsOf(at) },
      result: threadSaid([{ who: 'Noor Haddad', at, text: 'Chargeback stuck since *Friday*' }], { place }),
    })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`!!window.peix.session('${only.id}') && !!window.peix.session('${middle.id}')`, {
    what: 'the chats',
  });

  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.waitFor(`window.peix.session('${came.id}').slack?.[0].title`, { what: 'the thread' });

  const rows = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkrow.chat')].map(row => [row.querySelector('.n').firstChild.textContent, row.querySelector('.cur.ids')?.textContent])`,
    );

  const said = () => ctx.evaluate(`document.querySelector('#picklist .none')?.textContent ?? null`);

  const answered = () =>
    ctx.waitFor(`!(document.querySelector('#picklist .none')?.textContent || '').startsWith('reading')`, {
      what: 'the answer',
    });

  const all = [
    ['Refunds', 'came from it'],
    ['Later named', 'you named it'],
    ['In its middle', 'named in its transcript'],
  ];

  for (const key of ['KeyL', 'KeyK']) {
    await ctx.key(key);
    await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the box' });
    await ctx.fill('#pickq', link(0));
    ctx.assert.deepEqual((await rows()).slice(0, 2), all.slice(0, 2), 'the known at once');
    await answered();
    ctx.assert.deepEqual(await rows(), all, key);
    if (key === 'KeyL') await ctx.shot('1-launcher');

    // a thread no chat has
    await ctx.fill('#pickq', link(55));
    await answered();
    ctx.assert.deepEqual([await rows(), await said()], [[], 'no chat has this Slack thread']);

    // ⏎ before the answer
    await ctx.fill('#pickq', link(30));

    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`window.peix.state().current === '${only.id}' && !document.querySelector('#pick').open`, {
      what: 'the chat',
    });

    await ctx.evaluate(`location.hash = '#${middle.id}'`);
    await ctx.waitFor(`window.peix.state().current === '${middle.id}'`, { what: 'another chat' });
  }

  // by the thread's words
  await ctx.key('KeyK');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the box' });
  await ctx.fill('#pickq', 'chargeback');

  ctx.assert.deepEqual(
    (await rows()).map(row => row[0]),
    ['Refunds'],
  );

  return { all };
}
