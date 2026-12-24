// A web page over a box of a plugin's own tab, in the real shell (2026-12-24, API 12): beside the chat, over its box by
// the window's pixels; it comes with no keys and has them at its tab's; a menu lowers it; its tab closed, its view and
// its login go, so the same address asked again starts from nothing.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';
import { inkOf } from '../../lib/paneplace.mjs';

export const meta = {};

const GREEN = '00aa44';

export default async function (ctx) {
  const heard = [];

  const site = createServer((req, res) => {
    heard.push(req.headers.cookie || '');
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><title>acme</title><body style="background:#${GREEN}"></body>`);
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}/app`;
    const [chat] = ctx.fixture.chats;

    await ctx.board();

    await ctx.js(`window.__runner = window.peix.ext.register('runner', { tabs: [{ kind: 'app', title: 'The app', icon: '',
      mount: el => { el.innerHTML = '<div style="display:flex;flex-direction:column;height:100%"><p>a bar</p><div class="web" style="flex:1"></div></div>'; return {}; } }] });
      return true`);

    await ctx.openChat(chat.id);

    const open = async value => {
      await ctx.js(`await window.__runner.openTab(${JSON.stringify(chat.id)}, 'app'); return true`);
      await ctx.js(`document.querySelector('.ptab[data-tab="chat"]').click(); return true`);

      return ctx.js(
        `const page = await window.__runner.pageIn(document.querySelector('.xtab .web'), ${JSON.stringify(url)}, { cookies: [{ name: 'sid', value: ${JSON.stringify(value)}, httpOnly: true }] }); return page.shown`,
      );
    };

    const ours = async () => Object.entries((await ctx.win()).panes).filter(([key]) => key.endsWith(url));
    const upNow = async () => (await ours()).filter(([, pane]) => pane.up).map(([key]) => key);

    ctx.assert.equal(await open('first'), 'tab');
    await waitFor(async () => (await upNow()).length === 1, { what: 'the page up' });
    await ctx.settle();

    const box = await ctx.js(
      `const r = document.querySelector('.xtab .web').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }`,
    );

    await waitFor(
      async () => {
        const { zoom } = await ctx.win();

        await ctx.ask('shot');
        const across = await ctx.ask('runs', { down: false, at: (box.top + box.height / 2) * zoom });

        const run = across
          .filter(one => one.c.every((channel, index) => Math.abs(channel - inkOf(GREEN)[index]) <= 24))
          .sort((left, right) => right.len - left.len)[0];

        return run && Math.abs(run.at - box.left * zoom) <= 3 && Math.abs(run.len - box.width * zoom) <= 14;
      },
      { what: 'the page over its box, by its pixels', timeout: 10_000 },
    );

    ctx.assert.match(ctx.appLog(), /pane: ghk\d+:http\S+ focus=- /, 'it came with no keys');
    await ctx.js(`document.querySelector('.ptab[data-tab="x:runner:app"]').click(); return true`);
    await waitFor(() => /pane: \S+ focus=ghk\d+:/.test(ctx.appLog()), { what: 'the keys at its tab' });
    await ctx.shot('tab-page');

    await ctx.js(`window.__runner.menu([{ t: 'A row', fn() {} }], [300, 200]); return true`);
    await waitFor(async () => !(await upNow()).length, { what: 'down under a menu' });
    await ctx.js(`document.querySelector('#ctxm').close(); return true`);
    await waitFor(async () => (await upNow()).length === 1, { what: 'up after it' });
    ctx.assert.equal(heard.length, 1, 'nothing loaded again');

    await ctx.js(`document.querySelector('.ptab[data-tab="x:runner:app"] .x').click(); return true`);
    await waitFor(async () => !(await ours()).length, { what: 'its view gone with its tab' });
    await open('second');
    await waitFor(() => heard.length === 2, { what: 'the page again' });
    ctx.assert.match(heard[1], /(^|; )sid=second(;|$)/, "none of the first login's");
    ctx.assert.ok(!heard[1].includes('first'));
    return { loads: heard.length };
  } finally {
    site.close();
  }
}
