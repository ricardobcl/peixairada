// Home with nothing to do, a chat come back opens (2026-12-05; homeWatch). Two chats in one folder over the fixture's
// two. What is checked: the last chat to do ticked goes home; a reply landing in a done chat opens it, located; ticked
// again, home; a reply while a box has the keys waits for the box to let them go (2026-12-07); ↩ on a done card opens
// that chat; and home with a chat still to do (⌥⌘0 from it) opens nothing when another chat's reply lands.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFixture, replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

const byTitle = title =>
  `[...document.querySelectorAll('#slist > .card')].find(c => c.querySelector('.title').textContent === ${JSON.stringify(title)})`;

const atHome = `!window.peix.state().current && !!document.querySelector('#home') && location.hash === ''`;

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-home-wants', 'wants-repo');
  const minutesAgo = minutes => new Date(Date.now() - minutes * 60_000);

  const [alpha, beta] = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Alpha', prompt: 'one', reply: 'done one', at: minutesAgo(10) },
    { cwd, title: 'Beta', prompt: 'two', reply: 'done two', at: minutesAgo(20) },
  ]).chats;

  const [twoPrs, plain] = ctx.fixture.chats;
  const opened = id => `window.peix.state().current === ${JSON.stringify(id)}`;

  const reply = (chat, text) =>
    appendFileSync(chat.file, `${JSON.stringify(replyLines({ id: chat.id, cwd: chat.cwd, text })[0])}\n`);

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 4`, {
    what: "the two chats and the fixture's two",
  });

  // ---- every chat done but the open one; its ✓ goes home ----
  for (const chat of [beta, twoPrs, plain]) await ctx.server.post(`/api/sessions/${chat.id}/done`, { done: true });
  await ctx.openChat(alpha.id);

  await ctx.waitFor(`[${[beta, twoPrs, plain].map(chat => `window.peix.session('${chat.id}').done`)}].every(Boolean)`, {
    what: 'the rest done',
  });

  await ctx.evaluate(`${byTitle('Alpha')}.querySelector('.act').click()`);
  await ctx.waitFor(`${atHome} && window.peix.session('${alpha.id}').done`, { what: 'home, everything done' });
  await ctx.settle();

  // ---- a reply lands in a done chat: it opens, its card located ----
  reply(beta, 'one more thing');
  await ctx.waitFor(`${opened(beta.id)} && location.hash === '#${beta.id}'`, { what: 'Beta opened by its reply' });
  await ctx.waitFor(`!!${byTitle('Beta')}?.classList.contains('active')`, { what: 'Beta the active card' });
  out.replyOpened = await ctx.evaluate(`window.peix.state().current`);
  await ctx.shot('reply-opened');

  // ---- ticked again: home ----
  await ctx.settle();
  await ctx.evaluate(`${byTitle('Beta')}.querySelector('.act').click()`);
  await ctx.waitFor(`${atHome} && window.peix.session('${beta.id}').done`, { what: 'home again' });
  await ctx.settle();

  // ---- a box with the keys: the reply's chat waits, and opens once the box lets them go (2026-12-07) ----
  await ctx.evaluate(
    `document.body.insertAdjacentHTML('beforeend', '<input id="boxprobe">'); document.querySelector('#boxprobe').focus()`,
  ); // a box that is not a dialog's, as the people chat's is

  await ctx.waitFor(`document.activeElement === document.querySelector('#boxprobe')`, {
    what: 'a box, empty, with the keys',
  });

  reply(twoPrs, 'a word while you type');
  await ctx.waitFor(`!window.peix.session('${twoPrs.id}').done`, { what: 'Two PRs mentioned back from done' });
  await ctx.sleep(600);
  ctx.assert.ok(await ctx.evaluate(atHome), 'nothing opens under your hands');

  await ctx.evaluate(`document.querySelector('#boxprobe').remove()`);
  await ctx.waitFor(opened(twoPrs.id), { what: 'Two PRs mentioned opened, the box gone' });
  await ctx.settle();
  await ctx.evaluate(`${byTitle('Two PRs mentioned')}.querySelector('.act').click()`);
  await ctx.waitFor(`${atHome} && window.peix.session('${twoPrs.id}').done`, { what: 'home once more' });
  await ctx.settle();

  // ---- ↩ on a done card: that chat opens ----
  await ctx.evaluate(`${byTitle('Alpha')}.querySelector('.act[data-act="reopen"]').click()`);
  await ctx.waitFor(opened(alpha.id), { what: 'Alpha opened by its ↩' });
  out.reopenOpened = await ctx.evaluate(`window.peix.state().current`);

  // ---- home with a chat still to do: another's reply opens nothing ----
  await ctx.settle();
  await ctx.key('Digit0');
  await ctx.waitFor(atHome, { what: 'home by ⌥⌘0, Alpha still to do' });
  reply(plain, 'news for the plain chat');
  await ctx.waitFor(`!window.peix.session('${plain.id}').done`, { what: 'Plain chat back from done' });
  await ctx.sleep(600);
  ctx.assert.ok(await ctx.evaluate(atHome), 'with Alpha still to do, home stays home');
  out.stayedHome = true;
  await ctx.shot('stayed-home');

  return out;
}
