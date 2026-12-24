// A page beside a chat, looked at for its Claude, in the real shell (PageLook.swift, 2026-12-24): from the strip's button and
// from the tab's menu, which had lowered the page a moment before, the picture is the page's own by its pixels and the
// errors are those it met, its first script's included; the address loses what signs anyone in. One thing pointed at in it
// is told by its test id and its words, the page never hearing that click; Esc on the page leaves it. On a tab behind it
// is looked at as well. A page in the store of your own logins is refused by the shell itself, whatever is asked of it;
// so is a plugin's not opened as one that may be looked at, and one gone to another site.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

const GREEN = [0, 170, 68];

export default async function (ctx) {
  const site = createServer((req, res) => {
    res.setHeader('content-type', req.url === '/gone.js' ? 'text/plain' : 'text/html');
    if (req.url === '/gone.js') res.statusCode = 404;

    res.end(
      `<!doctype html><title>acme</title><script>undefinedThing()</script><script src="/gone.js"></script><body style="margin:0;background:rgb(${GREEN})"><form style="position:absolute;left:40px;top:60px"><h2>Transfer</h2><button type="button" data-testid="send-button" style="width:140px;height:40px"><span>Send</span></button></form><script>document.querySelector('button').onclick = () => (window.sent = true);</script><script>console.error('no total', { page: 2 }); Promise.reject(new Error('nobody caught it'))</script></body>`,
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
        const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight }), at = canvas.getContext('2d', { willReadFrequently: true });
        const middle = () => [...at.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data];
        at.drawImage(image, 0, 0);
        // a canvas sometimes reads as empty just after it is drawn on, the picture itself whole: drawn again
        for (let turn = 0; turn < 20 && !middle()[3]; turn++) { await new Promise(done => setTimeout(done, 50)); at.drawImage(image, 0, 0); }
        const ink = middle().slice(0, 3);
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

    // ---- one thing in it, pointed at
    await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: 'the page up once more' });

    const waits = on =>
      ctx.until(
        `!!document.querySelector('.ptab.on .nav[data-nav="point"].on') === ${on}`,
        `waiting for a click: ${on}`,
      );

    await ctx.js(`document.querySelector('.ptab.on .nav[data-nav="point"]').click(); return true`);
    await waits(true);

    const at = await waitFor(
      () =>
        ctx.page(
          key,
          `if (!document.documentElement.lastElementChild.matches('div')) return null; const r = document.querySelector('span').getBoundingClientRect(); return { x: r.left + 4, y: r.top + 4 }`,
        ),
      { what: 'the page waiting' },
    );

    await ctx.page(
      key,
      `for (const name of ['pointermove', 'pointerdown', 'pointerup', 'click']) document.querySelector('span').dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, clientX: ${at.x}, clientY: ${at.y} })); return true`,
    );

    await ctx.until(`document.querySelector('#give').open`, 'the sheet with it');

    const thing = await ctx.js(`const image = document.querySelector('#givePics img'); await image.decode();
      const said = { text: document.querySelector('#giveText').value, width: image.naturalWidth, height: image.naturalHeight };
      document.querySelector('#give').close(); return said`);

    ctx.assert.match(
      thing.text,
      /app\?token=…: the button “Send” \(test id send-button, <button>\), in the form “Transfer”, at 40, \d+, 140 × 40 px\.\n@/,
    );

    ctx.assert.ok(
      thing.width < first.width && thing.height < first.height / 2,
      `a cut: ${thing.width} × ${thing.height}`,
    );

    ctx.assert.equal(await ctx.page(key, 'return window.sent === true'), false, 'the page never heard it');
    await waits(false);

    // …and left with Esc, as the shell hands it over from the page
    await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: 'the page up after it' });
    await ctx.js(`document.querySelector('.ptab.on .nav[data-nav="point"]').click(); return true`);
    await waits(true);
    await ctx.key('Escape');
    await waits(false);

    ctx.assert.equal(
      await ctx.js(`return peix.state().halves.includes(${JSON.stringify(key)})`),
      true,
      'its tab stays',
    );

    await ctx.page(key, `document.querySelector('button').click(); return true`);
    ctx.assert.equal(await ctx.page(key, 'return window.sent === true'), true, 'a click is the page’s again');

    // ---- what the shell refuses by itself
    const look = asked =>
      ctx.js(`return new Promise(done => { const was = window.peixPageLook;
        window.peixPageLook = (seq, error, got) => { if (seq !== 999001) return was(seq, error, got); window.peixPageLook = was; window.__png = got?.png; done(error || 'given'); };
        window.webkit.messageHandlers.hub.postMessage({ type: 'pageLook', seq: 999001, key: ${JSON.stringify(asked)} }); })`);

    ctx.assert.equal(await look(key), 'given');

    // on a tab behind, as a shared one is looked at: the page still
    await ctx.js(`document.querySelector('.ptab[data-tab="chat"]').click(); return true`);
    await ctx.key('KeyE');
    await waitFor(async () => !(await ctx.win()).panes[key]?.up, { what: 'the page behind another' });
    ctx.assert.equal(await look(key), 'given');

    const behind =
      await ctx.js(`const image = new Image(); image.src = 'data:image/png;base64,' + window.__png; await image.decode();
      const at = Object.assign(document.createElement('canvas'), { width: 9, height: 9 }).getContext('2d');
      at.drawImage(image, image.naturalWidth / 2, image.naturalHeight / 2, 9, 9, 0, 0, 9, 9); return [...at.getImageData(4, 4, 1, 1).data].slice(0, 3)`);

    ctx.assert.ok(
      behind.every((channel, index) => Math.abs(channel - GREEN[index]) <= 24),
      `its own colour from behind: ${behind}`,
    );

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
