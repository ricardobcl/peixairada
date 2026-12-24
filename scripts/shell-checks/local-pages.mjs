// A page of this Mac's own — a dev server, a report — reads nothing of VS Code Web's (`isLocalPage`, `localStore`). A
// cookie has no port: the editor's token, set at 127.0.0.1 with no HttpOnly, was a script's to read on any page there
// that opened in the pane, and with it the editor and its terminal. What this checks, with the fake serve-web and its
// cookie: the editor's own view has it and a page on another port of 127.0.0.1 does not, nor sends it; two such pages
// share a store; the editor's view, sent to one, stays where it is while the page gets a tab of its own, without it; and
// a link from one out to the web is a tab of its own too.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  const heard = [];

  const site = createServer((req, res) => {
    heard.push({ path: req.url, cookie: req.headers.cookie || '' });
    res.setHeader('content-type', 'text/html');
    if (req.url === '/one') res.setHeader('set-cookie', 'acme_dev=1');
    res.end('<!doctype html><title>acme</title><body>acme</body>');
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}`;
    const [two] = ctx.fixture.chats;

    const first = path =>
      waitFor(() => heard.find(request => request.path === path), { what: `the site asked for ${path}` });

    const cookies = key =>
      ctx.page(
        key,
        `await new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r)); return document.cookie`,
      );

    await ctx.board();
    await ctx.openChat(two.id);
    await ctx.key('KeyE');

    const ide = await ctx.until(
      `peix.state().halves.find(k => (k || '').startsWith('ide:'))`,
      'the editor on a tab',
      20_000,
    );

    // its view is asked before its page is in: waited for
    await waitFor(async () => /vscode-tkn=/.test(await cookies(ide)), { what: "the editor's view with its token" });

    await ctx.link(`${base}/one`);
    const { key } = await ctx.halfOf(`${base}/one`);

    ctx.assert.equal((await first('/one')).cookie, '', 'another port is sent nothing of it');
    await waitFor(async () => (await cookies(key)) === 'acme_dev=1', { what: 'its own cookie, and no other' });

    await ctx.link(`${base}/two`);
    await ctx.halfOf(`${base}/two`);
    ctx.assert.equal((await first('/two')).cookie, 'acme_dev=1', 'two such pages share a store');

    // the editor's view sent to one: a tab of its own
    ctx.assert.equal(await ctx.ask('policy', { key: ide, url: `${base}/three` }), 'cancel', 'not in the editor’s view');
    const { key: third } = await ctx.halfOf(`${base}/three`);

    ctx.assert.ok(!(await cookies(third)).includes('vscode-tkn'), 'without the token there either');
    ctx.assert.match(await cookies(ide), /vscode-tkn=/, "the editor's view where it was");

    // a link from such a page out to the web: a tab of its own, in the web's store
    const out = 'http://acme.invalid/docs';

    await ctx.ask('gesture', { key }); // a press of yours, as the monitors mark one

    await ctx.page(
      key,
      `const a = document.createElement('a'); a.href = ${JSON.stringify(out)}; a.textContent = 'x'; document.body.append(a); a.click(); return true`,
    );

    await ctx.halfOf(out);
    ctx.assert.equal(await ctx.page(key, 'return location.pathname'), '/one', 'the page it was on, where it was');
    return { heard };
  } finally {
    site.close();
  }
}
