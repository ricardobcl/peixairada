// A page beside a chat, looked at for its Claude, in the real shell (PageLook.swift, 2026-12-24): from the strip's button and
// from the tab's menu, which had lowered the page a moment before, the picture is the page's own by its pixels and the
// errors are those it met, its first script's included; the address loses what signs anyone in. A page in the store of
// your own logins is refused by the shell itself, whatever is asked of it; so is a plugin's not opened as one that may
// be looked at, and one gone to another site.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

const GREEN = [0, 170, 68];

export default async function (ctx) {
  const site = createServer((req, res) => {
    res.setHeader('content-type', req.url === '/gone.js' ? 'text/plain' : 'text/html');
    if (req.url === '/gone.js') res.statusCode = 404;

    res.end(
      `<!doctype html><title>acme</title><script>undefinedThing()</script><script src="/gone.js"></script><body style="margin:0;background:rgb(${GREEN})"><script>console.error('no total', { page: 2 }); Promise.reject(new Error('nobody caught it'))</script></body>`,
    );
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const { port } = /** @type {import('node:net').AddressInfo} */ (site.address());
    const url = `http://localhost:${port}/app?token=hunter2hunter2`;
    const [chat] = ctx.fixture.chats;

    await ctx.board();
    await ctx.openChat(chat.id);
    await ctx.link(url);
    const { key } = await ctx.halfOf(url);

    // pressed at once, the page still on its way: it is waited for
    /** The sheet as it opened: its words, and its picture's middle and size. */
    const sheet = async from => {
      await ctx.until(`document.querySelector('#give').open`, 'the sheet');

      const said = await ctx.js(`const image = document.querySelector('#givePics img'); await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight }), at = canvas.getContext('2d');
        at.drawImage(image, 0, 0);
        const ink = [...at.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data].slice(0, 3);
        const text = document.querySelector('#giveText').value;
        document.querySelector('#give').close();
        return { text, ink, width: canvas.width, height: canvas.height }`);

      ctx.assert.ok(
        said.ink.every((channel, index) => Math.abs(channel - GREEN[index]) <= 24),
        `the page's own colour, ${from}: ${said.ink}`,
      );

      return said;
    };

    await ctx.js(`document.querySelector('.ptab.on .nav[data-nav="give"]').click(); return true`);
    const first = await sheet('from its button');

    ctx.assert.ok(Math.max(first.width, first.height) <= 1568 && first.width > 200, `${first.width} × ${first.height}`);
    ctx.assert.match(first.text, /app\?token=… \(acme\)/);
    ctx.assert.doesNotMatch(first.text, /hunter2/);
    ctx.assert.match(first.text, /undefinedThing/, "its first script's");
    ctx.assert.match(first.text, /did not load: http:\/\/localhost:\d+\/gone\.js/);
    ctx.assert.match(first.text, /no total \{"page":2\}/);
    ctx.assert.match(first.text, /nobody caught it/);

    // ---- from the menu, the page down under it as the row is pressed
    await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: 'the page up again' });

    await ctx.js(`const tab = document.querySelector('.ptab.on.pane'), box = tab.getBoundingClientRect();
      tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.top + 8 })); return true`);

    await waitFor(async () => !(await ctx.win()).panes[key]?.up, { what: 'down under the menu' });
    await ctx.js(`document.querySelector('#ctxm button').click(); return true`);
    await sheet('from the menu');

    // ---- what the shell refuses by itself
    const look = asked =>
      ctx.js(`return new Promise(done => { const was = window.peixPageLook;
        window.peixPageLook = (seq, error, got) => { if (seq !== 999001) return was(seq, error, got); window.peixPageLook = was; done(error || 'given'); };
        window.webkit.messageHandlers.hub.postMessage({ type: 'pageLook', seq: 999001, key: ${JSON.stringify(asked)} }); })`);

    ctx.assert.equal(await look(key), 'given');
    ctx.assert.match(await look('gh:https://github.com/acme/widgets/pull/12'), /no picture of this page/);
    ctx.assert.match(await look('gh:http://localhost:1/none'), /no picture of this page/);

    await ctx.js(`window.__runner = window.peix.ext.register('runner', { tabs: [{ kind: 'app', title: 'The app', icon: '',
      mount: el => { el.innerHTML = '<div class="web" style="height:100%"></div>'; return {}; } }] }); return true`);

    const plugin = async looks => {
      await ctx.js(`await window.__runner.openTab(${JSON.stringify(chat.id)}, 'app');
        window.__mine = await window.__runner.pageIn(document.querySelector('.xtab .web'), ${JSON.stringify(url)}, { looks: ${looks} }); return true`);

      const own = await waitFor(
        async () => Object.entries((await ctx.win()).panes).find(([each, pane]) => /^ghk/.test(each) && pane.up)?.[0],
        { what: "the plugin's page up" },
      );

      await waitFor(async () => (await ctx.page(own, 'return document.title')) === 'acme', { what: 'it in' });
      return own;
    };

    ctx.assert.match(await look(await plugin(false)), /no picture of this page/);
    await ctx.js(`window.__mine.close(); return true`);
    const own = await plugin(true);

    ctx.assert.equal(await look(own), 'given');
    await ctx.page(own, `location.href = 'http://127.0.0.1:${port}/app'; return true`);

    await waitFor(async () => /another site/.test(await look(own)), { what: 'refused once it is another site' });
    return { width: first.width, height: first.height };
  } finally {
    site.close();
  }
}
