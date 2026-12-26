// Gone fishing (2026-11-01, round XIX's M4): a quiet you choose, with a sign in the lane. What this checks: the bar's
// right-click starts it, the lane's name saying the fish rests till when; replies and PR moves come in without a sound or
// a banner (quiet to the app), still counted; a question and a branch moved ring as ever; it outlives a reload; the
// sign's click ends it, and the catch is one line and one banner; and its time running out does the same by itself. A
// plugin's alerts are held whole, over the reload too (2026-12-26): quiet as they come, then named in the catch, each
// with a banner of its own, buttons and all, the last word of one id alone; one about a snoozed chat is counted nowhere.
import { appendFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();

  const posts = type =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === '${type}'))`).then(JSON.parse);

  const sign = () => ctx.evaluate(`document.querySelector('#sbSwim .fsign')?.textContent ?? null`);

  ctx.assert.equal(await sign(), null, 'no sign at rest');
  const laneSaid = () => ctx.evaluate(`document.querySelector('#sbSwim').getAttribute('aria-label')`);

  ctx.assert.match(await laneSaid(), /^(\d+|Nothing) at work — the fish (swims at their pace|potters at half pace)$/);

  // the bar's right-click has the row
  await ctx.evaluate(
    `document.querySelector('#sbRight').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 600, clientY: 880 }))`,
  );

  await ctx.waitFor(
    `[...document.querySelectorAll('#ctxm button')].some(b => /Go fishing, 25 min/.test(b.textContent))`,
    { what: 'the row in the menu' },
  );

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => /Go fishing/.test(b.textContent)).click()`,
  );

  await ctx.waitFor(`document.querySelector('#sbSwim .fsign')`, { what: 'the sign' });
  ctx.assert.equal(await sign(), 'GONE FISHING');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#sbSwim').classList.contains('rest')`),
    true,
    'the fish rests',
  );

  // the lane says so in words, whatever is at work (it said "nothing at work" before, two chats working or not)
  ctx.assert.match(
    await laneSaid(),
    /^(\d+|Nothing) at work — gone fishing till \d\d:\d\d, so the fish potters at half pace$/,
  );

  // it holds a reply and a PR's move, and lets a question ring
  const [chat] = ctx.fixture.chats;

  const alert = (kind, id = chat.id) =>
    ctx.evaluate(`window.peix.alert({ kind: '${kind}', sessionId: '${id}', project: 'p', title: 't', snippet: '' })`);

  await alert('reply');
  await alert('pr');
  await alert('needs-input');
  const told = (await posts('alert')).map(post => [post.kind, post.quiet]);

  ctx.assert.deepEqual(
    told,
    [
      ['reply', true],
      ['pr', true],
      ['needs-input', false],
    ],
    'quiet to the app but for the question',
  );

  // a plugin's: held, one id's last word alone
  const plugin = (id, heading, more = {}) =>
    ctx.evaluate(
      `window.peix.alert(${JSON.stringify({ kind: 'plugin', plugin: 'deploy', id, heading, title: '', snippet: '', sessionId: '', actions: [], ...more })})`,
    );

  const banners = async () =>
    (await posts('alert')).filter(post => post.kind === 'plugin').map(post => [post.heading, post.quiet]);

  await plugin('dev', 'acme-dev is down');
  await plugin('dev', 'acme-dev is up again');
  await plugin('login', 'Your login ends in 5 min', { actions: [{ id: 'renew', title: 'Renew' }] });

  ctx.assert.deepEqual(
    await banners(),
    [
      ['acme-dev is down', true],
      ['acme-dev is up again', true],
      ['Your login ends in 5 min', true],
    ],
    'nothing said yet',
  );

  // …and one about a snoozed chat, quiet as the server sends it, on no count
  const other = ctx.fixture.chats[1];
  const until = new Date(Date.now() + 3_600_000).toISOString();

  ctx.assert.equal((await ctx.server.post(`api/sessions/${other.id}/snooze`, { until })).status, 200);
  await ctx.waitFor(`!!window.peix.session('${other.id}').snooze`, { what: 'the chat snoozed' });
  await plugin('snoozed', 'Deployed', { sessionId: other.id, quiet: true });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.card[data-id="${other.id}"] .badge')?.textContent ?? null`),
    null,
    'a snoozed chat counted nowhere',
  );

  // it outlives a reload
  await ctx.reload();
  await ctx.waitFor(`document.querySelector('#sbSwim .fsign')`, { what: 'the sign after a reload' });

  // a reply lands; the sign's click comes back, and the catch says so
  appendFileSync(
    chat.file,
    `${replyLines({ id: chat.id, cwd: chat.cwd, text: 'Done, have a look.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`window.__posts.filter(m => m.type === 'state').pop().replied.some(r => r.id === '${chat.id}')`, {
    what: 'the reply in',
    timeout: 15000,
  });

  await ctx.evaluate(`document.querySelector('#sbSwim .fsign').click()`);
  await ctx.waitFor(`document.querySelector('#sbSwim .lnews')`, { what: 'the catch' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#sbSwim .lnews').textContent`),
    'The catch:1 landed·nothing asked·acme-dev is up again·Your login ends in 5 min',
  );

  ctx.assert.deepEqual(
    (await posts('alert')).filter(post => post.kind === 'plugin').map(post => [post.heading, post.quiet, post.hash]),
    [
      ['acme-dev is up again', false, 'deploy:dev'],
      ['Your login ends in 5 min', false, 'deploy:login'],
    ],
    'each said now, as itself',
  );

  ctx.assert.deepEqual((await posts('alert')).find(post => post.hash === 'deploy:login').actions, [
    { id: 'renew', title: 'Renew' },
  ]);

  await ctx.shot('catch');

  ctx.assert.equal(await sign(), null, 'the sign gone');
  const banner = (await posts('alert')).findLast(post => post.heading === 'The catch');

  ctx.assert.deepEqual(
    [banner.heading, banner.title],
    ['The catch', '1 landed · nothing asked'],
    'one banner, if the app is behind',
  );

  // time up, by itself
  await ctx.evaluate(`window.peixFishing(true, 0.005)`);
  await ctx.waitFor(`document.querySelector('#sbSwim .fsign')`, { what: 'the sign again' });
  await ctx.waitFor(`!document.querySelector('#sbSwim .fsign')`, { what: 'the time up', timeout: 4000 });
  ctx.assert.equal((await banners()).length, 2, 'what was held is said once');

  // names longer than the lane give way; what is said first, and how many more, do not
  await ctx.evaluate(`window.peixFishing(true)`);
  for (const id of ['a', 'b', 'c', 'd']) await plugin(id, `${id} ${'a deploy that goes on '.repeat(5)}`);
  await ctx.evaluate(`window.peixFishing(false)`);

  const fits = await ctx.evaluate(
    `(el => ({ words: el.textContent, over: el.scrollWidth - el.clientWidth, first: el.firstElementChild.getBoundingClientRect().left - el.getBoundingClientRect().left }))(document.querySelector('#sbSwim .lnews'))`,
  );

  ctx.assert.match(fits.words, /^The catch:.*·1 more$/);
  ctx.assert.ok(fits.over <= 0 && fits.first >= 0, `inside the lane: ${JSON.stringify(fits)}`);
  await ctx.shot('catch-long');
  return 'ok';
}
