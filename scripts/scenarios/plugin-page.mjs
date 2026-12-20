// A plugin's page, opened logged in (2026-12-20, API 4: plugins.js's handle.openPage). In a browser, a new window without
// the cookies. Through the app's bridge, faked here: the cookies go to the shell first (`pageCookies`, every field said)
// and the tab opens only on the shell's word that they are set (peixPageReady) — named as the plugin says, over a
// reload too —; the shell's refusal is the promise's; the page opened again is the same tab, its cookies sent again.
// An address not https (nor http on this Mac's own names), a cookie that cannot be one, a chat not there: refused, the
// reason never the value. The value is nowhere but the message to the shell: no storage, no server log.
// A logged-in page's tab key is `ghk:<url>`, a plain one's `gh:<url>`: the shell keeps a store per logged-in key, so a
// plain open of the same page never lands in it, nor a logged-in one in a plain view. The shell's half — the store, the
// load after — is scripts/shell-checks/page-cookies.mjs.
export const meta = { server: true, fixture: 'auto' };

const SECRET = 'acme-s3cret-value';

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const out = {};

  const open = (url, opts) =>
    ctx.evaluate(
      `window.__acme.openPage(${JSON.stringify(chat.id)}, ${JSON.stringify(url)}, ${JSON.stringify(opts)}).then(r => r, e => ({ error: e.message }))`,
    );

  const register = `window.__acme = window.peix.ext.register('acme-pages', {})`;

  // ---- in a browser: a window, no cookies
  await ctx.openChat(chat.id);

  await ctx.evaluate(
    `${register}; window.__opened = []; window.open = (...args) => { window.__opened.push(args); return null; }`,
  );

  out.browser = await open('https://admin.acme.dev/home', { cookies: [{ name: 'acme_session', value: SECRET }] });
  ctx.assert.deepEqual(out.browser, { shown: 'window' });
  ctx.assert.deepEqual(await ctx.evaluate(`window.__opened`), [['https://admin.acme.dev/home', '_blank', 'noopener']]);

  // ---- refused, either way
  const refusals = [
    ['http://admin.acme.dev/', {}, /https, or http on localhost/],
    ['javascript:alert(1)', {}, /https, or http on localhost/],
    ['not an address', {}, /not an address/],
    ['https://who:pw@admin.acme.dev/', {}, /a login in it/],
    [
      'https://admin.acme.dev/',
      { cookies: [{ name: 'acme_session', value: `${SECRET};Domain=acme.dev` }] },
      /cookie 1: its value/,
    ],
    [
      'https://admin.acme.dev/',
      { cookies: [{ name: 'acme_session', value: `${SECRET}\r\nX: y` }] },
      /cookie 1: its value/,
    ],
    ['https://admin.acme.dev/', { cookies: [{ name: 'acme session', value: SECRET }] }, /cookie 1: its name/],
    [
      'https://admin.acme.dev/',
      {
        cookies: [
          { name: 'a', value: 'b' },
          { name: 'c', value: 'd', sameSite: 'lax' },
        ],
      },
      /cookie 2: sameSite/,
    ],
    ['https://admin.acme.dev/', { cookies: [{ name: 'a', value: 'x'.repeat(4096) }] }, /cookie 1: over 4096/],
    [
      'https://admin.acme.dev/',
      { cookies: Array.from({ length: 21 }, (_, at) => ({ name: `c${at}`, value: 'v' })) },
      /20 cookies at most/,
    ],
    ['https://admin.acme.dev/', { cookies: [{ name: 'a', value: 'b', path: 'nope' }] }, /cookie 1: its path/],
  ];

  for (const [url, opts, said] of refusals) {
    const { error } = await open(url, opts);

    ctx.assert.match(error || '', said, `${url} ${JSON.stringify(opts).slice(0, 80)}`);
    ctx.assert.ok(!error.includes(SECRET), 'the reason never carries the value');
  }

  out.noChat = await ctx.evaluate(
    `window.__acme.openPage('no-such-chat', 'https://admin.acme.dev/').then(r => r, e => e.message)`,
  );

  ctx.assert.match(out.noChat, /no chat no-such-chat/);
  ctx.assert.equal((await ctx.evaluate(`window.__opened`)).length, 1, 'no window for any of them');

  // ---- through the app: the bridge, before the page's script runs — inApp is read once, at load
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.evaluate(register);
  const page = 'https://admin.acme.dev/home';
  const key = `ghk:${page}`; // a logged-in page's key: never a plain tab's, nor the other way
  const posts = type => ctx.evaluate(`window.__posts.filter(m => m.type === ${JSON.stringify(type)})`);
  const tabsOn = () => ctx.evaluate(`[...document.querySelectorAll('.ptab')].map(tab => tab.dataset.tab)`);
  const paneKeysPosted = () => posts('pane').then(all => all.flatMap(post => post.keys));

  await ctx.evaluate(
    `window.__pending = window.__acme.openPage(${JSON.stringify(chat.id)}, ${JSON.stringify(page)}, { title: 'Admin', cookies: [{ name: 'acme_session', value: ${JSON.stringify(SECRET)}, httpOnly: true, sameSite: 'Lax' }, { name: 'acme_theme', value: 'dark', path: '/home', expires: 4102444800000 }] }).then(r => (window.__done = r), e => (window.__done = { error: e.message })); 0`,
  );

  await ctx.waitFor(`window.__posts.some(m => m.type === 'pageCookies')`, { what: 'the cookies to the shell' });
  const [asked] = await posts('pageCookies');

  ctx.assert.deepEqual(
    { ...asked, seq: typeof asked.seq },
    {
      type: 'pageCookies',
      seq: 'number',
      key,
      url: page,
      cookies: [
        {
          name: 'acme_session',
          value: SECRET,
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'Lax',
          expires: null,
        },
        {
          name: 'acme_theme',
          value: 'dark',
          path: '/home',
          secure: true,
          httpOnly: false,
          sameSite: null,
          expires: 4102444800000,
        },
      ],
    },
  );

  await ctx.sleep(300);
  ctx.assert.equal(await ctx.evaluate(`window.__done ?? null`), null, 'not settled before the shell answers');
  ctx.assert.ok(!(await tabsOn()).includes(key), 'no tab before the cookies are set');
  ctx.assert.ok(!(await paneKeysPosted()).includes(key), 'and nothing for the shell to load');

  await ctx.evaluate(`window.peixPageReady(${asked.seq}, null)`);
  await ctx.waitFor(`window.__done`, { what: 'openPage settled' });
  ctx.assert.deepEqual(await ctx.evaluate(`window.__done`), { shown: 'tab' });

  await ctx.waitFor(`[...document.querySelectorAll('.ptab')].some(tab => tab.dataset.tab === ${JSON.stringify(key)})`, {
    what: 'its tab',
  });

  ctx.assert.ok((await paneKeysPosted()).includes(key), 'the shell asked to show it');
  ctx.assert.equal(await ctx.evaluate(`window.peix.state().halves.includes(${JSON.stringify(key)})`), true, 'in front');

  // another page in front of it, with no cookies: no word to the shell first; the first, behind, wears its title
  const other = 'http://127.0.0.1:9/other';

  ctx.assert.deepEqual(await open(other, {}), { shown: 'tab' });
  ctx.assert.equal((await posts('pageCookies')).length, 1, 'no cookies, nothing asked');
  const label = `[...document.querySelectorAll('.ptab')].find(tab => tab.dataset.tab === ${JSON.stringify(key)})?.textContent.trim()`;

  await ctx.waitFor(`${label} === 'Admin'`, { what: 'the title on its tab' });

  // kept over a reload
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`${label} === 'Admin'`, { what: 'the title after a reload' });
  await ctx.evaluate(register);

  // the same page again: the same tab, its cookies sent again; the shell's refusal is the plugin's
  await ctx.evaluate(
    `window.__done = null; window.__acme.openPage(${JSON.stringify(chat.id)}, ${JSON.stringify(page)}, { cookies: [{ name: 'acme_session', value: 'v2' }] }).then(r => (window.__done = r), e => (window.__done = { error: e.message })); 0`,
  );

  await ctx.waitFor(`window.__posts.some(m => m.type === 'pageCookies')`, { what: 'the cookies again' });
  const [again] = await posts('pageCookies');

  ctx.assert.equal(again.key, key, 'the tab it has at that page');
  await ctx.evaluate(`window.peixPageReady(${again.seq}, 'not a page the app opens with cookies')`);
  await ctx.waitFor(`window.__done`, { what: 'the refusal' });

  ctx.assert.deepEqual(await ctx.evaluate(`window.__done`), {
    error: 'openPage: not a page the app opens with cookies',
  });

  ctx.assert.equal((await tabsOn()).filter(tab => tab === key).length, 1, 'one tab still');

  // the same page opened plain, as a link would: a tab of its own, never the logged-in one (its view, its store)
  ctx.assert.deepEqual(await open(page, {}), { shown: 'tab' });
  out.plain = await ctx.evaluate(`window.peix.state().halves`);
  ctx.assert.ok(out.plain.includes(`gh:${page}`), `a plain key in front: ${out.plain}`);
  ctx.assert.deepEqual((await tabsOn()).filter(tab => tab.endsWith(page)).sort(), [`gh:${page}`, key].sort(), 'both');

  // the value: nowhere but the message to the shell
  const stored = await ctx.evaluate(`JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href])`);

  ctx.assert.ok(!stored.includes(SECRET), 'not in the storage nor the address');
  ctx.assert.ok(!ctx.server.logText().includes(SECRET), "not in the server's log");
  await ctx.shot('page-tab');
  return out;
}
