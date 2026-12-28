// A chat's Slack threads while its terminal is over the transcript (2026-12-24): the header's mark opens them in a dialog.
// What this checks, in a chat that runs in a drawer: the thread it came from unfolded, as its Claude read it, over the
// terminal, and the one not read said as such, with no fold; what its Claude reads next is there at once; a PR's link in it
// opens the PR, and Open in Slack the thread; ⌥ goes to Slack at once; esc shuts it; Slack switched off shuts it too.
import { appendFileSync } from 'node:fs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };

export default async function (ctx) {
  const { assert } = ctx;
  const cwd = process.cwd();
  const start = Date.now() - 3_600_000;
  const at = minutes => new Date(start + minutes * 60_000);
  const linkTo = (channel, ts) => `https://acme.slack.com/archives/${channel}/p${ts.replace('.', '')}`;
  const url = linkTo(place.id, tsOf(at(0)));
  const other = linkTo('C0GENERAL11', tsOf(at(1)));

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    { cwd, at: new Date(Date.now() - 30_000), title: 'Refunds', prompt: `check ${url} and ${other}`, reply: 'On it.' },
  ]);

  const thread = [
    { who: 'Noor Haddad', at: at(0), text: 'Refund stuck since Friday' },
    { who: 'Ana Prado', at: at(4), text: 'Looking: https://github.com/acme/repo-a/pull/12' },
  ];

  const reads = messages =>
    appendFileSync(
      chat.file,
      `${toolLines({
        id: chat.id,
        cwd,
        name: 'mcp__claude_ai_Slack__slack_read_thread',
        input: { channel_id: place.id, message_ts: tsOf(at(0)) },
        result: threadSaid(messages, { place }),
      })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const setup = slack =>
    ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slack }),
    });

  const open = `document.querySelector('#slksdlg').open`;
  const box = index => `document.querySelectorAll('#slksdlg .slk')[${index}]`;

  const mark = (more = '') =>
    ctx.evaluate(
      `document.querySelector('#shead .slkmk').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1${more} }))`,
    );

  reads(thread);
  await setup({ open: 'side' });
  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${chat.id}"]')`, { what: 'its card' });
  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.waitFor(`!!document.querySelector('#shead .slkmk')`, { what: 'the mark in the header' });
  await ctx.evaluate(`window.open = url => { (window.opened ||= []).push(url); }`);
  await ctx.settle();

  await mark();
  await ctx.waitFor(`${open} && ${box(0)}.querySelectorAll('.slkw').length === 2`, { what: 'the thread, unfolded' });

  const said = await ctx.evaluate(
    `({ title: document.querySelector('#slksT').textContent, boxes: document.querySelectorAll('#slksdlg .slk').length, first: ${box(0)}.querySelector('.slkt').innerText, words: [...${box(0)}.querySelectorAll('.slkx')].map(el => el.textContent), unread: ${box(1)}.querySelector('.slkt').innerText, folds: !!${box(1)}.querySelector('button.slkrow'), inLog: !!document.querySelector('#log .slk.on') })`,
  );

  assert.equal(said.title, 'Its Slack threads');
  assert.equal(said.boxes, 2);
  assert.match(said.first, /^Refund stuck since Friday\s+Noor Haddad in #payments · 1 answer · as read at/);

  assert.deepEqual(
    said.words,
    thread.map(({ text }) => text),
  );

  assert.match(said.unread, /Not read by Claude in this chat/);
  assert.equal(said.folds, false, 'nothing to unfold');
  assert.equal(said.inLog, false, 'the transcript’s own row stays folded');
  assert.equal(await ctx.evaluate(`(window.opened || []).length`), 0, 'nothing opened');
  await ctx.settle();
  await ctx.shot('1-thread');

  // read again by its Claude: there at once
  reads([...thread, { who: 'Ana Prado', at: at(20), text: 'Fixed' }]);
  await ctx.waitFor(`${box(0)}.querySelectorAll('.slkw').length === 3`, { what: 'the new answer' });

  // folded, unfolded
  await ctx.evaluate(`${box(0)}.querySelector('.slkrow').click()`);
  assert.equal(await ctx.evaluate(`${box(0)}.querySelector('.slkmsgs').hidden`), true);
  assert.equal(await ctx.evaluate(`document.activeElement === ${box(0)}.querySelector('.slkrow')`), true, 'by a key');
  await ctx.evaluate(`${box(0)}.querySelector('.slkrow').click()`);
  assert.equal(await ctx.evaluate(`${box(0)}.querySelectorAll('.slkw').length`), 3);

  // to Slack, from the thread; ⌥ at once
  await ctx.evaluate(`${box(0)}.querySelector('[data-slks="go"]').click()`);
  assert.equal(await ctx.evaluate(open), false, 'shut by it');
  assert.deepEqual(await ctx.evaluate(`window.opened`), [url]);
  await mark(', altKey: true');
  assert.equal(await ctx.evaluate(open), false, '⌥: no dialog');

  // a PR named in it is the board's to show
  await mark();
  await ctx.waitFor(`!!${box(0)}?.querySelector('.slkx a')`, { what: 'the PR’s link' });
  await ctx.evaluate(`${box(0)}.querySelector('.slkx a').click()`);
  assert.equal(await ctx.evaluate(open), false, 'shut by the link too');

  await mark();
  await ctx.waitFor(open, { what: 'it open again' });
  await setup(null);
  await ctx.waitFor(`!${open}`, { what: 'it shut with Slack off' });

  return { said, opened: await ctx.evaluate(`window.opened`) };
}
