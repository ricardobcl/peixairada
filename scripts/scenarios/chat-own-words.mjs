// A chat's words are its own from the click on (transcript.js, logWaits). Another chat opened kept the last one's words
// under its name until its own came, and one whose words did not come read "No messages yet". What this checks, the
// answer held or refused by the page's fetch: the last chat's words are gone at the click and the log says it is reading;
// the chat's own come once answered; a refusal is said with its reason and asked again by its button; no answer at all is
// said too; what the stream brings meanwhile stands under that line; and the timeline had nothing of the last chat's.
import { appendFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const [one, two] = ctx.fixture.chats;
  const log = () => ctx.evaluate(`document.querySelector('#log').innerText`);
  const open = id => ctx.evaluate(`document.querySelector('#slist > .card[data-id="${id}"]').click()`);

  await ctx.openChat(one.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length > 0`, { what: 'the first chat' });
  out.first = await ctx.evaluate(`document.querySelector('#log .msg .text').innerText`);

  // the second chat's words: held till let go, then refused, then unanswered, then as they are
  await ctx.evaluate(`(() => {
    const real = window.fetch; window.__mode = 'hold'; window.__hold = new Promise(r => { window.__release = r; });
    window.fetch = async (url, o) => {
      if (!String(url).includes(${JSON.stringify(`/api/sessions/${two.id}/messages`)})) return real(url, o);
      if (window.__mode === 'refuse') return new Response('{"error":"its transcript could not be read"}', { status: 500, headers: { 'content-type': 'application/json' } });
      if (window.__mode === 'gone') throw new TypeError('Failed to fetch');
      const r = await real(url, o);
      if (window.__mode === 'hold') { const body = await r.text(); await window.__hold; return new Response(body, { status: r.status, headers: r.headers }); }
      return r;
    };
  })()`);

  await open(two.id);
  ctx.assert.ok(!(await log()).includes(out.first), "the first chat's words are gone at the click");
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#log .msg')`), null);

  await ctx.waitFor(`document.querySelector('#log > .empty')?.innerText === 'Reading this chat…'`, {
    what: 'the wait',
  });

  await ctx.evaluate(`window.__release()`);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length > 0`, { what: 'its own words' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#log > .empty')`), null, 'and the line is gone');
  out.second = await log();

  await open(one.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length > 0`, { what: 'the first again' });
  await ctx.evaluate(`window.__mode = 'refuse'`);
  await open(two.id);
  await ctx.waitFor(`document.querySelector('#log > .empty [data-log="again"]')`, { what: 'the refusal' });
  out.refused = await log();
  ctx.assert.match(out.refused, /This chat did not load: its transcript could not be read/);
  await ctx.shot('refused');

  // a reply pushed meanwhile stands under it
  const text = 'A reply the stream brought.';

  appendFileSync(
    two.file,
    `${replyLines({ id: two.id, cwd: two.cwd, text, at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(
    `document.querySelector('#log > .empty.part ~ .msg')?.innerText.includes(${JSON.stringify(text)})`,
    {
      what: 'the reply under the line',
    },
  );

  ctx.assert.match(await log(), /What came before did not load/);
  await ctx.shot('part');

  // asked again: nothing answers, then the chat itself
  const again = () => ctx.evaluate(`document.querySelector('[data-log="again"]').click()`);

  await ctx.evaluate(`window.__mode = 'gone'`);
  await again();

  await ctx.waitFor(`document.querySelector('#log').innerText.includes('server did not answer')`, {
    what: 'no answer',
  });

  await ctx.evaluate(`window.__mode = 'real'`);
  await again();
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length > 1`, { what: 'the whole chat' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#log > .empty')`), null);
  ctx.assert.ok((await log()).includes(text), 'the reply among its words');
  return out;
}
