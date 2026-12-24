// A plugin's page opened logged in (2026-12-20, the page's handle.openPage → the bridge's `pageCookies`): the cookies
// set in a store of the page's own before its view loads — the site's very first request carries them, an HttpOnly
// one unseen by its script —, and nowhere else: not in the board's view, nor in a page of the same host opened the
// plain way (the default store). A new window of that site's own, ⇧⌘-clicked, is made in the same store; the page
// opened again with another value loads again with it. The site is a throwaway server here that says what it was sent.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  const heard = []; // every request the site had: its path and its Cookie header

  const site = createServer((req, res) => {
    heard.push({ path: req.url, cookie: req.headers.cookie || '' });
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><title>acme</title><body style="background:#00ff00">acme</body>');
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}`;
    const [, plain] = ctx.fixture.chats;

    const first = path =>
      waitFor(() => heard.find(request => request.path === path), { what: `the site asked for ${path}` });

    const loaded = key =>
      ctx.page(
        key,
        `await new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r)); return document.cookie`,
      );

    await ctx.board();
    await ctx.openChat(plain.id);
    const page = `${base}/app`;

    const opened = await ctx.js(
      `window.__acme = window.peix.ext.register('acme-pages', {}); return await window.__acme.openPage(${JSON.stringify(plain.id)}, ${JSON.stringify(page)}, { title: 'Acme', cookies: [{ name: 'acme_session', value: 'one', httpOnly: true }, { name: 'acme_seen', value: 'yes' }] })`,
    );

    ctx.assert.deepEqual(opened, { shown: 'tab' });
    const { key } = await ctx.halfOf(page);
    const app = await first('/app');

    ctx.assert.match(app.cookie, /(^|; )acme_session=one(;|$)/, `its first request, logged in: ${app.cookie}`);
    ctx.assert.match(app.cookie, /(^|; )acme_seen=yes(;|$)/);
    ctx.assert.equal(await loaded(key), 'acme_seen=yes', "the HttpOnly one is not the page's script's");
    ctx.assert.match(ctx.appLog(), /pane: 2 cookies set for 127\.0\.0\.1, then ghk:\S+\/app loads/);
    ctx.assert.ok(!ctx.appLog().includes('acme_session'), 'no cookie in the log');

    ctx.assert.ok(
      !(await ctx.js(`return document.cookie`)).includes('acme_'),
      "not in the board's view, whose host is the same",
    );

    // the same host, opened the plain way: the store this Mac's pages share, without them
    await ctx.link(`${base}/plain`);
    const { key: plainKey } = await ctx.halfOf(`${base}/plain`);

    ctx.assert.equal((await first('/plain')).cookie, '', 'a page of this Mac’s opened plainly sends none');
    ctx.assert.equal(await loaded(plainKey), '');

    // a new window of the site's own, from the logged-in page: in its store
    await ctx.openChat(plain.id);

    await ctx.js(
      `return window.__acme.openPage(${JSON.stringify(plain.id)}, ${JSON.stringify(page)}, { cookies: [{ name: 'acme_session', value: 'one', httpOnly: true }] }).then(() => true)`,
    );

    await ctx.halfOf(page);
    ctx.assert.equal(await ctx.ask('policy', { key, url: `${base}/next`, mods: ['cmd', 'shift'] }), 'cancel');
    await ctx.halfOf(`${base}/next`);
    ctx.assert.match((await first('/next')).cookie, /(^|; )acme_session=one(;|$)/, 'its new window, logged in too');

    // opened again with another value: loaded again, with it
    await ctx.js(
      `return window.__acme.openPage(${JSON.stringify(plain.id)}, ${JSON.stringify(page)}, { cookies: [{ name: 'acme_session', value: 'two', httpOnly: true }] }).then(said => said.shown)`,
    );

    const again = await waitFor(
      () => heard.find(request => request.path === '/app' && request.cookie.includes('acme_session=two')),
      { what: 'the page loaded again with the new value' },
    );

    ctx.assert.equal(heard.filter(request => request.path === '/app').length >= 2, true);
    return { first: app.cookie, again: again.cookie, paths: heard.map(request => request.path) };
  } finally {
    site.close();
  }
}
