// The last word to the thread a chat came from (2026-12-24): its PR merged, the foot of the chat offers a line for the
// thread; a press writes it into a draft's box, to edit and send by two presses. From the header's ··· the same in a
// dialog, for a chat whose drawer is over its transcript. Put away, it is gone for good.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { tsOf } from '../fakes/slackwords.mjs';
import { makeFixture, prLinkLine } from '../fixture.mjs';

const dir = tmpDir('peix-slack-last-');
const plan = `${dir}/plan.json`;
const prs = `${dir}/prs.json`;
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const LINE = 'merged, the retry waits longer now';

writeFileSync(plan, JSON.stringify([{ match: 'pull requests, all merged', answer: { line: LINE }, ms: 700 }]));

writeFileSync(
  prs,
  JSON.stringify(
    Object.fromEntries(
      [1, 2].map(number => [`acme/widgets#${number}`, { state: 'MERGED', title: 'Retry', author: { login: 'me' } }]),
    ),
  ),
);

export const meta = {
  server: true,
  fixture: 'auto',
  env: {
    LOOP_BIN: fileURLToPath(new URL('../fakes/fakeloop.mjs', import.meta.url)),
    FAKELOOP_PLAN: plan,
    FAKEGH_PRS: prs,
  },
};

export default async function (ctx) {
  const links = [90, 80].map(minutes => {
    const ts = tsOf(new Date(Date.now() - minutes * 60_000)).replace('.', '');

    return `https://acme.slack.com/archives/${place.id}/p${ts}`;
  });

  const {
    chats: [chat, other],
  } = makeFixture(
    ctx.fixture.dir,
    links.map((url, index) => ({
      cwd: process.cwd(),
      at: new Date(Date.now() - 60_000 * (index + 1)),
      title: ['Refunds', 'Limits'][index],
      prompt: `check ${url}`,
      reply: 'Opened the PR.',
      lines: id => [prLinkLine({ id, url: `https://github.com/acme/widgets/pull/${index + 1}` })],
    })),
  );

  const text = sel => `document.querySelector('${sel}')?.textContent || ''`;
  const press = sel => ctx.evaluate(`document.querySelector('${sel}').click()`);

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slack: {} }),
  });

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${chat.id}"]')`, { what: 'the cards' });
  await ctx.openChat(chat.id);
  await ctx.waitFor(`/^Its PR is merged/.test(${text('#log > .slklast')})`, { what: 'the offer', timeout: 20_000 });

  ctx.assert.equal(
    await ctx.evaluate(
      `document.querySelector('#log > .slklast').previousElementSibling.matches('.msg, .turn, .foot')`,
    ),
    true,
    'after the last message',
  );

  await ctx.settle();
  await ctx.shot('1-offer');
  await press('#log > .slklast [data-last="write"]');
  await ctx.waitFor(`/^Writing/.test(${text('#log > .slklast')})`, { what: 'that it is being written' });
  await ctx.waitFor(`document.querySelector('#log .slklast .slkdt')?.value === '${LINE}'`, { what: 'the line' });
  await ctx.settle();
  await ctx.shot('2-written');
  ctx.assert.equal(await ctx.evaluate(`/Slack did not take/.test(${text('#log .slklast')})`), false);
  await press('#log .slklast [data-do="sure"]');
  await ctx.waitFor(`/It goes to .* as you/.test(${text('#log .slklast .slkdf')})`, { what: 'the second press asked' });

  // the other chat's, from ···, in the dialog; put away, it shuts and is not offered again
  await ctx.openChat(other.id);
  await ctx.waitFor(`/^Its PR is merged/.test(${text('#log > .slklast')})`, { what: 'its own offer' });
  await press('#shead .hmore');
  await ctx.waitFor(`!!document.querySelector('#slackLastBtn')`, { what: 'the row' });
  await press('#slackLastBtn');
  await ctx.waitFor(`/^Its PR is merged/.test(${text('#slkdlg[open] .slklast')})`, { what: 'the dialog' });
  await ctx.settle();
  await ctx.shot('3-dialog');
  await press('#slkdlg .slklast [data-last="no"]');
  await ctx.waitFor(`!document.querySelector('#slkdlg').open`, { what: 'the dialog shut' });
  await ctx.waitFor(`!document.querySelector('#log > .slklast')`, { what: 'the offer gone' });
}
