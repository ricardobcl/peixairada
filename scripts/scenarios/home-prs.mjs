// Home with nothing asking and PRs waiting (2026-12-31), on the made-up GitHub of scripts/pr-desk.mjs: the reviews and the
// fix that stand in no row of Home are a line of it, which opens PRs on Your turn, and a caught up Home is said of the
// chats alone; once nothing waits there, it is all caught up again.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();
const REPLIES = ['acme/widgets#61', 'acme/widgets#58'];

export const meta = { ...desk.meta, fixture: 'auto' };

export default async function (ctx) {
  const { assert } = ctx;

  const text = selector =>
    ctx.evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim() || ''`);

  const brief = async () => [await text('#home .hhead'), await text('#home .hbrief')];
  const until = (test, what) => ctx.waitFor(test, { what, timeout: 20_000 });
  const line = `document.querySelector('#home [data-go="prs"]')`;
  const rows = async () => (await ctx.server.api('api/prs/desk')).body.rows;

  await ctx.server.api('api/prs/desk?read=open');
  await ctx.key('Digit0');
  await until(line, 'the line');

  // what wants a reply is the button's: put away, none is left to offer
  for (const url of REPLIES.map(prUrl)) await ctx.server.post('api/prs/away', { url });

  await until(`!document.querySelector('#home .sitgo')`, 'no reply wanted');
  const waits = (await rows()).filter(row => row.tab === 'yours' && !row.old && !row.away);
  const count = step => waits.filter(row => row.group === step).length;

  assert.deepEqual([count('review'), count('fix'), count('merge')], [2, 1, 1]);

  // the fix's checks may be read after the reviews
  await until(
    `/2 reviews and 1 fix wait on you in PRs\\./.test(document.querySelector('#home .hbrief').innerText.replace(/\\s+/g, ' '))`,
    'both, in the line',
  );

  assert.equal((await brief())[0], 'Your chats are all caught up');
  await ctx.settle();
  await ctx.shot('home');

  await ctx.evaluate(`${line}.click()`);
  await until(`!document.querySelector('#prs').hidden && document.querySelector('#pplist [data-url]')`, 'PRs, open');
  await ctx.key('Digit0');

  for (const { url } of waits) await ctx.server.post('api/prs/away', { url });
  await until(`!${line}`, 'nothing left');
  assert.equal((await brief())[0], 'All caught up');
}
