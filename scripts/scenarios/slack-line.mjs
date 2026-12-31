// A Slack message drafted in a chat that runs in a drawer (2026-12-24): the drawer is over the transcript, and the draft's
// box with it, so the last draft has a line under it — where it goes, its words, Send…, Copy, ×. What this checks: none for
// a draft of days ago, nor with Slack off; the newest one's as it comes, the screen refitted over it and nothing slid;
// Copy has every word and leaves the keys with the claude; Send… shows the whole of it with its second press ready, and
// nothing is sent by the first; × puts it away over a reload, and leaves it in ···; the next draft has its own; one with
// files says how many, on the line and in the box, and opens in Slack in place of Send….
import { appendFileSync } from 'node:fs';
import { toolLines } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

const WHOLE = 'was the retry, fixed\nthe PR is merged, can you try again?';

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const { assert } = ctx;

  const drafted = (message, channel, name, at = new Date(), files = {}) =>
    appendFileSync(
      chat.file,
      `${toolLines({
        id: chat.id,
        cwd: chat.cwd,
        name: 'mcp__claude_ai_Slack__slack_send_message_draft',
        input: { channel_id: channel, message, ...files },
        result: JSON.stringify({
          channel_link: `https://acme.slack.com/archives/${channel}`,
          channel_info: { channel_id: channel, name, is_dm: false },
        }),
        at,
      })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const shown = `!document.querySelector('#slkline').hidden`;
  const says = `document.querySelector('#slkline').innerText.replace(/\\s+/g, ' ')`;
  const press = act => ctx.evaluate(`document.querySelector('#slkline [data-line="${act}"]').click()`);

  const drafts = count =>
    ctx.waitFor(`(window.peix.session('${chat.id}').slackDrafts || []).length === ${count}`, {
      what: `${count} drafts`,
    });

  const rows = () =>
    ctx
      .evaluate(
        `JSON.stringify(['#groups', '#slkline'].map(sel => (box => [Math.round(box.top), Math.round(box.bottom)])(document.querySelector(sel).getBoundingClientRect())))`,
      )
      .then(JSON.parse);

  drafted('of days ago', 'C0GENERAL11', 'general', new Date(Date.now() - 3 * 86_400_000));
  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.settle();
  assert.equal(await ctx.evaluate(shown), false, 'Slack off: no line');

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slack: {} }),
  });

  await drafts(1);
  assert.equal(await ctx.evaluate(shown), false, 'a draft of days ago has none');

  const before = await ctx.peix('term()');

  drafted(WHOLE, 'C0PAYMENTS1', 'payments');

  await ctx.waitFor(`${shown} && /^Draft to #payments was the retry, fixed the PR/.test(${says})`, {
    what: 'its line',
  });

  await ctx.settle();

  await ctx.waitFor(`window.peix.term().rows < ${before.rows}`, { what: 'the screen refitted' });
  const term = await ctx.fitted();
  const [groups, line] = await rows();

  assert.equal(groups[1], line[0], 'right under the drawer');
  assert.ok(term.screen.h <= term.body.h + 0.5, 'the screen fits over it');
  await ctx.waitPrompt();
  await ctx.shot('1-line');

  // Copy: every word of it, and the keys stay with the claude
  await ctx.evaluate(
    `(() => { window.copied = []; navigator.clipboard.writeText = async text => void window.copied.push(text); document.querySelector('#termBody textarea').focus(); })()`,
  );

  const at = JSON.parse(
    await ctx.evaluate(
      `JSON.stringify((box => [box.x + box.width / 2, box.y + box.height / 2])(document.querySelector('#slkline [data-line="copy"]').getBoundingClientRect()))`,
    ),
  );

  for (const type of ['mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
  }

  await ctx.waitFor(`window.copied.length === 1`, { what: 'the copy' });
  assert.equal(await ctx.evaluate(`window.copied[0]`), WHOLE);
  assert.equal(await ctx.evaluate(`!!document.activeElement.closest('#termBody')`), true, 'the keys are the claude’s');

  // Send…: the whole of it in the dialog, the second press ready, and nothing sent yet
  await press('send');

  await ctx.waitFor(
    `document.querySelector('#slkdlg').open && !!document.querySelector('#slkdlg [data-do="send"]') && document.querySelector('#slkdlg textarea').value === ${JSON.stringify(WHOLE)}`,
    { what: 'the box, asking once more' },
  );

  assert.match(await ctx.evaluate(`document.querySelector('#slkdlg .slkdf').innerText`), /goes to #payments as you/);
  await ctx.settle();
  await ctx.shot('2-send');

  assert.equal(
    await ctx.evaluate(
      `(draft => !!(draft.sent || draft.sending))(window.peix.session('${chat.id}').slackDrafts.at(-1))`,
    ),
    false,
    'the first press sends nothing',
  );

  // its words edited there are the line's
  await ctx.evaluate(
    `(area => { area.value = 'fixed, try again'; area.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#slkdlg textarea'))`,
  );

  await ctx.evaluate(`document.querySelector('#slkdClose').click()`);
  await ctx.waitFor(`/^Draft to #payments fixed, try again/.test(${says})`, { what: 'the edit on the line' });

  // ×: gone at once, over a reload too; the draft is still in ···
  await press('away');
  assert.equal(await ctx.evaluate(shown), false, 'gone at the press');

  await ctx.waitFor(`window.peix.session('${chat.id}').slackDrafts.at(-1).away === true`, {
    what: 'kept by the server',
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitPrompt();
  await drafts(2);
  assert.equal(await ctx.evaluate(shown), false, 'and stays away');
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  assert.equal(await ctx.evaluate(`!!document.querySelector('#slackDraftBtn')`), true, 'still in ···');
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);

  drafted('one more', 'C0PAYMENTS1', 'payments');
  await ctx.waitFor(`${shown} && /^Draft to #payments one more/.test(${says})`, { what: 'the next one’s line' });

  drafted('here is the screenshot', 'C0PAYMENTS1', 'payments', new Date(), { file_ids: ['F0ONE000001', 'F0TWO0002'] });

  await ctx.waitFor(`/^Draft to #payments, with 2 files here is the screenshot Open in Slack Copy/.test(${says})`, {
    what: 'the files, on the line',
  });

  await ctx.settle();
  await ctx.shot('3-files');
  await press('open');
  const foot = `document.querySelector('#slkdlg .slkdf')`;

  await ctx.waitFor(`/Send it from Slack: its files go from there alone/.test(${foot}?.innerText)`, {
    what: 'its box',
  });

  assert.deepEqual(
    await ctx.evaluate(`[...${foot}.querySelectorAll('button')].map(button => button.textContent)`),
    ['Copy', 'Open in Slack'],
    'no Send…',
  );

  assert.match(await ctx.evaluate(`document.querySelector('#slkdlg .slkdh').innerText`), /with 2 files/);
  await ctx.settle();
  await ctx.shot('4-files-box');
  await ctx.evaluate(`document.querySelector('#slkdClose').click()`);

  // Home: no line
  await ctx.key('Digit0');
  await ctx.waitFor(`window.peix.state().current === null`, { what: 'Home' });
  assert.equal(await ctx.evaluate(shown), false, 'nothing open, no line');

  return { rows: [before.rows, term.rows] };
}
