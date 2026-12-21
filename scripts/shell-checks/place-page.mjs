// A web page inside a plugin's place, in the real shell (2026-12-21, handle.pageIn → `pageCookies` and the pane): over its
// box by the window's pixels, its first request with its cookies; the place shut and it is down, opened again it is up
// with nothing loaded again; a second login of the same address is a view in a store of its own, without the first's.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';
import { inkOf } from '../../lib/paneplace.mjs';

export const meta = {};

const BLUE = '0000ff';

export default async function (ctx) {
  const heard = [];

  const site = createServer((req, res) => {
    heard.push({ path: req.url, cookie: req.headers.cookie || '' });
    res.setHeader('content-type', 'text/html');

    res.end(
      `<!doctype html><title>acme</title><body style="background:#${BLUE}"><script>localStorage.seen = (localStorage.seen || '') + 'x'</script></body>`,
    );
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}/app`;

    await ctx.board();

    await ctx.js(`window.__admin = window.peix.ext.register('admin', { places: [{ id: 'home', title: 'Admin', area: 'main', icon: '',
      open: el => { el.innerHTML = '<div style="display:grid;grid-template-columns:240px 1fr;height:100%"><p>people</p><div class="web"></div></div>'; } }] });
      window.__admin.openPlace('home'); return true`);

    const open = (name, value) =>
      ctx.js(
        `const page = await window.__admin.pageIn(document.querySelector('#xmain .web'), ${JSON.stringify(url)}, { cookies: [{ name: 'sid', value: ${JSON.stringify(value)}, httpOnly: true }] }); window[${JSON.stringify(name)}] = page; return page.shown`,
      );

    const shown = async () =>
      Object.entries((await ctx.win()).panes)
        .filter(([key, pane]) => pane.up && key.endsWith(url))
        .map(([key]) => key);

    ctx.assert.equal(await open('__one', 'first'), 'place');
    const asked = await waitFor(() => heard.find(request => request.path === '/app'), { what: 'its first request' });

    ctx.assert.match(asked.cookie, /(^|; )sid=first(;|$)/);
    await waitFor(async () => (await shown()).length === 1, { what: 'the page up' });
    const [key] = await shown();

    const box = await ctx.js(
      `const r = document.querySelector('#xmain .web').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }`,
    );

    const ink = inkOf(BLUE);
    let run = null;

    await waitFor(
      async () => {
        const { zoom } = await ctx.win();

        await ctx.ask('shot');
        const across = await ctx.ask('runs', { down: false, at: (box.top + box.height / 2) * zoom });

        run = across
          .filter(one => one.c.every((channel, index) => Math.abs(channel - ink[index]) <= 24))
          .sort((left, right) => right.len - left.len)[0];

        return run && Math.abs(run.at - box.left * zoom) <= 3 && Math.abs(run.len - box.width * zoom) <= 14;
      },
      { what: 'the page over its box, by its pixels', timeout: 10_000 },
    );

    const seen = page => ctx.page(page, `return localStorage.seen`);

    ctx.assert.equal(await seen(key), 'x');
    await ctx.js(`window.__admin.closePlace(); return true`);
    await waitFor(async () => !(await shown()).length, { what: 'the place shut: down' });

    await ctx.js(
      `window.__admin.openPlace('home'); window.__one.put(document.querySelector('#xmain .web')); return true`,
    );

    await waitFor(async () => (await shown()).length === 1, { what: 'opened again: up' });
    ctx.assert.equal(heard.filter(request => request.path === '/app').length, 1, 'nothing loaded again');

    await ctx.js(`window.__one.close(); return true`);
    ctx.assert.equal(await open('__two', 'second'), 'place');
    await waitFor(() => heard.some(request => /sid=second/.test(request.cookie)), { what: 'the second login' });

    const [next] = await waitFor(async () => (await shown()).some(one => one !== key) && (await shown()), {
      what: 'its view',
    });

    ctx.assert.notEqual(next, key);
    ctx.assert.equal(await seen(next), 'x', "nothing of the first's storage");
    ctx.assert.ok(!ctx.appLog().includes('second'), 'no cookie in the log');
    await ctx.shot('place-page');
    return { ink: run };
  } finally {
    site.close();
  }
}
