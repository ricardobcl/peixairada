// A Slack message the chat's Claude drafted (2026-12-24): its call is a box in the chat — to whom, in which thread, the
// words to edit and copy —, an earlier draft of the same place folded. Send… says where it goes and as whom, and a second
// press sends the words as edited, once, through a small claude; the box then says so, or, its server started again as it
// went, that it may have gone. The same box opens from the
// properties and from ···, where a reply can be asked for too. Switched off, the calls are calls again.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { makeFixture, toolLines } from '../fixture.mjs';

const dir = tmpDir('peix-slack-drafts-');
const plan = `${dir}/plan.json`;
const log = `${dir}/loop.log`;

writeFileSync(plan, '[]');

export const meta = {
  server: true,
  fixture: 'auto',
  env: {
    LOOP_BIN: fileURLToPath(new URL('../fakes/fakeloop.mjs', import.meta.url)),
    FAKELOOP_PLAN: plan,
    FAKELOOP_LOG: log,
  },
};

const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };

export default async function (ctx) {
  const at = minutes => new Date(Date.now() - 3_600_000 + minutes * 60_000);
  const ts = tsOf(at(0));
  const url = `https://acme.slack.com/archives/${place.id}/p${ts.replace('.', '')}`;
  const cwd = process.cwd();

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    { cwd, at: new Date(Date.now() - 30_000), title: 'Refunds', prompt: `check ${url}`, reply: 'On it.' },
  ]);

  const tell = (name, input, result) =>
    appendFileSync(
      chat.file,
      `${toolLines({ id: chat.id, cwd, name: `mcp__claude_ai_Slack__${name}`, input, result })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const took = JSON.stringify({
    channel_link: `https://acme.slack.com/archives/${place.id}`,
    channel_info: { channel_id: place.id, name: place.name, is_dm: false },
  });

  tell(
    'slack_read_thread',
    { channel_id: place.id, message_ts: ts },
    threadSaid(
      [
        { who: 'Noor Haddad', at: at(0), text: 'Refund stuck since Friday' },
        { who: 'Ana Prado', at: at(4), text: 'Looking' },
      ],
      { place },
    ),
  );

  const drafted = message => tell('slack_send_message_draft', { channel_id: place.id, thread_ts: ts, message }, took);

  drafted('was the retry, fixed');
  drafted('was the retry, fixed\nthe PR is merged, can you try again?');
  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${chat.id}"]')`, { what: 'its card' });
  await ctx.openChat(chat.id);

  await ctx.waitFor(`document.querySelector('#log').textContent.includes('send message draft')`, {
    what: 'the calls, while Slack is off',
  });

  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.waitFor(`document.querySelectorAll('#log .slkd textarea').length === 2`, { what: 'the two boxes' });

  const box = at => `document.querySelectorAll('${at} .slkd')`;
  const last = `[...${box('#log')}].at(-1)`;
  const press = (where, act) => ctx.evaluate(`${where}.querySelector('[data-do="${act}"]').click()`);
  const says = where => ctx.evaluate(`${where}.querySelector('.slkdf').innerText`);

  await ctx.waitFor(`${last}.querySelector('.slkt b')?.textContent === 'Draft to #payments'`, {
    what: 'where it goes',
  });

  ctx.assert.equal(
    await ctx.evaluate(`${last}.querySelector('.slkt small').textContent`),
    'in the thread “Refund stuck since Friday”',
  );

  ctx.assert.equal(
    await ctx.evaluate(`${last}.querySelector('textarea').value`),
    'was the retry, fixed\nthe PR is merged, can you try again?',
  );

  ctx.assert.equal(await ctx.evaluate(`${box('#log')}[0].classList.contains('old')`), true, 'the earlier one folded');
  ctx.assert.equal(await ctx.evaluate(`getComputedStyle(${box('#log')}[0].querySelector('textarea')).display`), 'none');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#log').innerText.includes('channel_link')`),
    false,
    'the tool’s own answer is not a line beside it',
  );

  await ctx.settle();
  await ctx.shot('1-box');

  // edited, by hand
  await ctx.evaluate(
    `(area => { area.focus(); area.value = 'was the retry, fixed now'; area.dispatchEvent(new Event('input', { bubbles: true })); })(${last}.querySelector('textarea'))`,
  );

  ctx.assert.match(await says(last), /Edited here, not in Slack/);

  // the edit is still there after a reload
  await ctx.reload();
  await ctx.openChat(chat.id);

  await ctx.waitFor(`${last}?.querySelector('textarea')?.value === 'was the retry, fixed now'`, {
    what: 'the edit after a reload',
  });

  // Send… asks once more, and typing takes the yes back
  await press(last, 'sure');
  ctx.assert.match(await says(last), /goes to #payments as you.*Sent using @Claude/s);
  await ctx.settle();
  await ctx.shot('2-sure');

  await ctx.evaluate(
    `(area => { area.value += '!'; area.dispatchEvent(new Event('input', { bubbles: true })); })(${last}.querySelector('textarea'))`,
  );

  ctx.assert.equal(await ctx.evaluate(`!!${last}.querySelector('[data-do="send"]')`), false);

  // refused by Slack's side: the reason in the box, the words kept
  writeFileSync(
    plan,
    JSON.stringify([{ match: 'slack_send_message', answer: { sent: false, trouble: 'no connector here' } }]),
  );

  await press(last, 'sure');
  await press(last, 'send');

  await ctx.waitFor(`/Not sent: no connector here/.test(${last}.querySelector('.slkno')?.textContent)`, {
    what: 'why not',
  });

  ctx.assert.equal(await ctx.evaluate(`${last}.querySelector('textarea').value`), 'was the retry, fixed now!');

  // sent, from the properties' own box
  const link = `https://acme.slack.com/archives/${place.id}/p1798020000000100?thread_ts=${ts}&cid=${place.id}`;

  const goes = ms =>
    writeFileSync(
      plan,
      JSON.stringify([
        {
          match: 'slack_send_message',
          answer: { sent: true },
          ms,
          calls: [
            {
              name: 'mcp__claude_ai_Slack__slack_send_message',
              input: { channel_id: place.id, message: 'was the retry, fixed now!', thread_ts: ts },
              result: JSON.stringify({ message_link: link }),
            },
          ],
        },
      ]),
    );

  // the board's server starting again as it goes: said as it is, at once and once the server is back
  const runs = () => readFileSync(log, 'utf8').trim().split('\n').length;
  const before = runs();

  goes(4000);
  await press(last, 'sure');
  await press(last, 'send');
  await waitFor(() => runs() === before + 1, { what: 'its claude' });
  await ctx.server.restart();

  await ctx.waitFor(
    `/^It may have gone: the board did not answer/.test(${last}?.querySelector('.slkno')?.textContent)`,
    {
      what: 'that it may have gone',
    },
  );

  await ctx.reload();
  await ctx.openChat(chat.id);

  await ctx.waitFor(
    `/^It may have gone: the board did not hear the end/.test(${last}?.querySelector('.slkno')?.textContent)`,
    { what: 'the same from the server started since' },
  );

  await press(last, 'sure');
  ctx.assert.match(await says(last), /Send it again/);

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('.gpitem[data-draft] small').textContent`),
    /^may have gone$/,
    'in the properties too',
  );

  await ctx.settle();
  await ctx.shot('may-have-gone');
  await press(last, 'unsure');
  goes(600);
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);

  await ctx.waitFor(
    `document.querySelector('#hmenu').open && !!document.querySelector('#slackDraftBtn') && !!document.querySelector('#slackReplyBtn')`,
    {
      what: 'the menu’s rows',
    },
  );

  await ctx.settle();
  await ctx.shot('3-menu');
  await ctx.evaluate(`document.querySelector('#slackDraftBtn').click()`);

  await ctx.waitFor(`document.querySelector('#slkdlg').open && !!document.querySelector('#slkdlg .slkt b')`, {
    what: 'the box in its dialog',
  });

  const own = `document.querySelector('#slkdlg .slkd')`;

  await ctx.settle();
  await ctx.shot('4-dialog');
  await press(own, 'sure');
  await press(own, 'send');
  await ctx.waitFor(`/On its way/.test(${own}.querySelector('.slkdf').textContent)`, { what: 'on its way' });
  await ctx.waitFor(`/^Sent /.test(${own}.querySelector('.slkdf').textContent)`, { what: 'sent' });
  ctx.assert.equal(await ctx.evaluate(`${own}.querySelector('textarea').readOnly`), true);

  ctx.assert.equal(
    await ctx.evaluate(`${own}.querySelector('textarea').value`),
    'was the retry, fixed now!',
    'the words that went',
  );

  await ctx.evaluate(`document.querySelector('#slkdClose').click()`);

  await ctx.waitFor(`${last}.querySelector('.slkt b').textContent === 'Sent to #payments'`, {
    what: 'in the chat too',
  });

  await ctx.settle();
  await ctx.shot('5-sent');
  ctx.assert.equal(runs(), 3, 'one claude a press');

  // off: the calls are calls
  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.waitFor(`document.querySelectorAll('#log .slkd').length === 0`, { what: 'no boxes' });
}
