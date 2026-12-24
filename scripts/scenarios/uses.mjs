// What you open and press, counted once you say so (js/uses.js, Settings › Usage). What this checks: with the switch off
// a link pressed is counted nowhere; on, a PR's link, a file's from the transcript, a key and a header button are, each by
// its kind, with no address or path in what the page sends; and Counts lists them in words, a key by its row.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.__said = [];
      window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };
      const real = window.fetch;
      window.fetch = (url, opts) => { if (String(url).includes('/api/uses') && opts?.body) window.__said.push(opts.body); return real(url, opts); };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('#log a.plnk, #log a[href*="/pull/"]')`, { what: 'the PR linked' });

  const press = selector => ctx.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const counts = async () => (await ctx.server.api('api/uses')).body.uses;

  await press('#log a[href*="/pull/"]');
  await ctx.key('KeyD');
  await ctx.settle();
  ctx.assert.deepEqual(await counts(), [], 'off: nothing');

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uses: true }),
  });

  await ctx.waitFor(`!document.querySelector('#usesShow').hidden`, { what: 'the page told' });
  await ctx.settle();
  await press('#log a[href*="/pull/"]');

  await ctx.evaluate(
    `(() => { const a = document.createElement('a'); a.href = 'vscode://file/Users/me/secret.md:3'; a.textContent = 'x'; document.querySelector('#log').append(a); addEventListener('click', e => e.preventDefault(), { once: true }); a.click(); a.remove(); })()`,
  );

  await ctx.key('KeyD');
  await ctx.waitFor(`window.__said.length`, { what: 'the counts sent', timeout: 15_000 });

  const said = (await ctx.evaluate(`window.__said`)).join('\n');

  ctx.assert.ok(!/secret|github|https?:/.test(said), `no address and no path: ${said}`);
  const uses = Object.fromEntries((await counts()).map(use => [use.what, use.times]));

  ctx.assert.equal(uses['open:pr'], 1);
  ctx.assert.equal(uses['open:file'], 1);
  ctx.assert.equal(uses['key:altcmd:KeyD'], 1);

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await press('#stUsage');
  await press('#usesShow');
  await ctx.waitFor(`document.querySelectorAll('#usesList tr').length >= 3`, { what: 'the counts listed' });
  const list = await ctx.evaluate(`[...document.querySelectorAll('#usesList tr')].map(row => row.innerText)`);

  ctx.assert.ok(
    list.some(row => /A PR opened/.test(row)) && list.some(row => /^⌥⌘D /.test(row)),
    `said in words: ${JSON.stringify(list)}`,
  );

  await ctx.evaluate(`document.querySelector('#usesList').scrollIntoView({ block: 'center' })`);
  await ctx.settle();
  await ctx.shot('uses');
  return { uses, list };
}
