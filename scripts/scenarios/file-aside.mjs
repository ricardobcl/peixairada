// A page, a PDF or a video in a file's tab (file/page.js, server/aside.mjs), the app's bridge faked: an HTML file is a
// view of the app's over the tab, under its bar, at an address that is not the board's; written again it is loaded
// again, Source puts its text there instead, Allow gives it a new address and the old one ends, and so does closing the
// tab; written after the server started again, it has an address of the new one. Then the page itself, in this browser: one that tries every way out it has reaches nothing — no picture, style,
// script, request, socket, form, frame, window or address of its own — nor the files beside it, until Allow; and then
// reads those files no more than before. A PDF and a video have a view too, and no Allow.
import { createServer } from 'node:http';
import { createSocket } from 'node:dgram';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', csp: false }; // what the page tries is refused by its policy, out loud

const cwd = join(realpathSync(tmpDir('peix-file-aside-')), 'storefront');

/** @param {string} file @param {string | Buffer} text */
const put = (file, text) => {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), text);
};

/** A page that tries to say `words` to `out`, a way at a time, and turns green once it has tried them all. */
const nosy = (out, stun) => `<!doctype html><title>Report</title>
<link rel="stylesheet" href="assets/look.css"><link rel="stylesheet" href="${out}/css"><link rel="prefetch" href="${out}/prefetch">
<body><img src="${out}/img"><iframe src="${out}/frame"></iframe><form id="form" action="${out}/form" method="post"><input name="a" value="1"></form>
<script src="${out}/script"></script><script type="module" src="assets/module.js"></script>
<script>
const said = [];
const tries = {
  beside: () => fetch('data.js').then(answer => answer.text()).then(text => said.push('read:' + text.length)),
  board: () => fetch('BOARD/api/alive', { mode: 'no-cors' }).then(() => said.push('board')),
  up: () => said.push('parent:' + parent.document.title),
  store: () => said.push('store:' + localStorage.length),
  fetch: () => fetch('${out}/fetch', { mode: 'no-cors' }),
  xhr: () => { const ask = new XMLHttpRequest(); ask.open('GET', '${out}/xhr'); ask.send(); },
  beacon: () => navigator.sendBeacon('${out}/beacon', 'x'),
  socket: () => new WebSocket('${out}/ws'.replace('http', 'ws')),
  events: () => new EventSource('${out}/events'),
  worker: () => { new Worker(URL.createObjectURL(new Blob(["importScripts('${out}/worker')"]))).onerror = event => event.preventDefault(); },
  picture: () => { new Image().src = '${out}/late'; },
  window: () => window.open('${out}/window'),
  top: () => { top.location = '${out}/top'; },
  rtc: () => { const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${stun}' }] }); peer.createDataChannel('x'); return peer.createOffer().then(offer => peer.setLocalDescription(offer)); },
};
(async () => {
  for (const [name, attempt] of Object.entries(tries)) {
    try { await Promise.race([attempt(), new Promise(done => setTimeout(done, 400))]); } catch (error) { said.push(name + ' refused'); }
  }
  await new Promise(done => setTimeout(done, 700));
  new Image().src = '${out}/said?' + encodeURIComponent(said.join());
  document.body.style.background = window.acmeModule && getComputedStyle(document.body).fontWeight === '700' ? 'rgb(0, 170, 68)' : 'rgb(200, 0, 0)';
  setTimeout(() => {
    document.querySelector('#form').submit(); // the last two leave the page, where they may
    setTimeout(() => { location = '${out}/away'; }, 500); // from here: due at once on a page held up, it called the form off
  }, 1500);
})();
</script>`;

export default async function (ctx) {
  const out = {};
  const heard = [];

  const canary = createServer((req, res) => {
    heard.push(req.url);
    res.setHeader('access-control-allow-origin', '*');
    res.end('');
  });

  canary.on('upgrade', (req, socket) => {
    heard.push(req.url);
    socket.destroy();
  });

  const stun = createSocket('udp4');

  stun.on('message', () => heard.push('/stun'));
  await new Promise(done => canary.listen(0, '127.0.0.1', () => done(true)));
  await new Promise(done => stun.bind(0, '127.0.0.1', () => done(true)));

  try {
    const at = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (canary.address()).port}`;

    put('report/index.html', nosy(at, stun.address().port).replace('BOARD', ctx.url.replace(/\/$/, '')));
    put('report/assets/look.css', 'body { font-weight: 700 }');
    put('report/assets/module.js', 'window.acmeModule = true;');
    put('report/data.js', 'const secret = 1;');
    put('report/paper.pdf', '%PDF-1.4\n%%EOF\n');
    put('report/film.mp4', Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0, 0]));

    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Report',
        prompt: 'where?',
        reply: 'See report/index.html, report/paper.pdf and report/film.mp4.',
        at: new Date(),
      },
    ]);

    const { id } = chats[0];

    const press = words =>
      ctx.evaluate(
        `[...document.querySelectorAll('#log a[href]')].find(link => link.textContent === ${JSON.stringify(words)}).click()`,
      );

    // ---- in a browser, which has no view to lay over a tab: a window, at a press
    await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, {
      what: 'the card, in a browser',
    });

    await ctx.openChat(id);
    await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length === 3`, { what: 'the paths found' });
    await press('report/index.html');
    await ctx.waitFor(`/window of its own/.test(document.querySelector('.fview')?.textContent)`, { what: 'said so' });
    await ctx.settle();
    await ctx.shot('browser');

    const opened = () =>
      ctx.evaluate(`(() => {
        const was = window.open;
        let asked = null;

        window.open = (...all) => { asked = all; return null; };
        [...document.querySelectorAll('.fview button')].find(at => at.textContent.trim() === 'Open')?.click();
        window.open = was;
        return asked;
      })()`);

    const first = await opened();

    ctx.assert.notEqual(new URL(first[0]).port, new URL(ctx.url).port, 'not the board’s address');
    ctx.assert.deepEqual(first.slice(1), ['_blank', 'noopener']);
    ctx.assert.equal((await fetch(first[0])).status, 200);

    // …allowed, and written again: Open has the address it has now, and the one before is over
    let last = first[0];

    const anew = async what => {
      for (let tries = 0; tries < 100 && ((await opened())?.[0] ?? last) === last; tries++) await ctx.sleep(50);
      const [now] = await opened();

      ctx.assert.notEqual(now, last, `${what}: a new address`);
      ctx.assert.equal((await fetch(now)).status, 200, `${what}: and it is there`);
      ctx.assert.equal((await fetch(last)).status, 404, `${what}: the one before is not`);
      last = now;
    };

    await ctx.evaluate(
      `[...document.querySelectorAll('.fview:not([hidden]) .fvhead button')].find(at => at.textContent.trim() === 'Allow the internet').click()`,
    );

    await anew('allowed');

    writeFileSync(
      join(cwd, 'report/index.html'),
      `${nosy(at, stun.address().port).replace('BOARD', ctx.url.replace(/\/$/, ''))}<!-- once more -->`,
    );

    await anew('written again');
    await ctx.evaluate(`document.querySelector('.ptab[data-tab^="file:"] .x').click()`);

    // ---- and in the app
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(new URL(ctx.url).origin)}) { window.__posts = []; window.PEIX_CAN = ['shut']; window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m); if (m.type === 'pageCookies') setTimeout(() => window.peixPageReady(m.seq, null)); } } } }; }`,
    });

    await ctx.reload();
    await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
    await ctx.openChat(id);
    await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length === 3`, { what: 'the paths found' });

    const bar = label =>
      ctx.evaluate(
        `[...document.querySelectorAll('.fview:not([hidden]) .fvhead button')].find(at => at.textContent.trim() === ${JSON.stringify(label)}).click()`,
      );

    const pane = `window.__posts.filter(said => said.type === 'pane').at(-1)?.panes.find(one => /^ghk/.test(one.key))`;
    const address = async () => (await ctx.evaluate(`${pane}.key`)).replace(/^ghk\d+:/, '');
    const status = async url => (await fetch(url)).status;

    // ---- a page: a view over the tab, under its bar
    await press('report/index.html');
    await ctx.waitFor(`!!${pane}`, { what: 'the view over the tab' });
    await ctx.settle();

    out.place = await ctx.evaluate(`(() => {
      const box = document.querySelector('.fvpage').getBoundingClientRect(), at = ${pane};
      return { same: Math.abs(box.left - at.left) < 2 && Math.abs(box.top - at.top) < 2 && Math.abs(box.height - at.height) < 2, under: at.top > document.querySelector('.fvhead').getBoundingClientRect().bottom - 2 };
    })()`);

    ctx.assert.deepEqual(out.place, { same: true, under: true });
    const shut = await address();

    ctx.assert.notEqual(new URL(shut).port, new URL(ctx.url).port, 'not the board’s address');
    ctx.assert.equal(await status(shut), 200);
    await ctx.shot('page');

    // ---- written again, loaded again; its text in its place, and back
    put('report/more.txt', 'x');

    writeFileSync(
      join(cwd, 'report/index.html'),
      `${nosy(at, stun.address().port).replace('BOARD', ctx.url.replace(/\/$/, ''))}<!-- again -->`,
    );

    await ctx.waitFor(`window.__posts.some(said => said.type === 'nav' && said.what === 'reload')`, {
      what: 'the reload',
    });

    await bar('Source');

    await ctx.waitFor(`document.querySelector('.fview .flt')?.textContent.includes('again') && !${pane}`, {
      what: 'its text, and no view',
    });

    await bar('Source');
    await ctx.waitFor(`!!${pane}`, { what: 'the page again' });
    const still = await address();

    ctx.assert.equal(await status(shut), 404, 'its first address ended');

    // ---- allowed: another address, and the one before it over
    await bar('Allow the internet');
    await ctx.waitFor(`!!${pane} && !${pane}.key.endsWith(${JSON.stringify(still)})`, { what: 'a new address' });
    const open = await address();

    ctx.assert.equal(await status(still), 404);
    await ctx.shot('allowed');
    await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);

    await ctx.send('Emulation.setDeviceMetricsOverride', {
      width: 900,
      height: 760,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await ctx.settle();
    await ctx.shot('narrow');

    // ---- the server started again, and the page written again: another address, as the one it had is nobody's now
    const old = await address();

    await ctx.server.restart();

    await ctx.waitFor(`document.querySelector('#rail .rlogo').dataset.link === 'on'`, {
      what: 'the server back',
    });

    await ctx.settle();

    writeFileSync(
      join(cwd, 'report/index.html'),
      `${nosy(at, stun.address().port).replace('BOARD', ctx.url.replace(/\/$/, ''))}<!-- after -->`,
    );

    await ctx.waitFor(`!!${pane} && !${pane}.key.endsWith(${JSON.stringify(old)})`, {
      what: 'an address of the new server',
    });

    const { status: after } = await fetch(await address());

    ctx.assert.equal(after, 200);

    // ---- a PDF and a video: a view, no Allow; closed, the address ends
    await press('report/film.mp4');

    await ctx.waitFor(
      `/film/.test(document.querySelector('.fvhead').textContent) && !!${pane} && !${pane}.key.endsWith(${JSON.stringify(open)})`,
      { what: 'the video' },
    );

    ctx.assert.ok(!(await ctx.evaluate(`document.querySelector('.fvhead').textContent`)).includes('Allow'));
    await press('report/paper.pdf');
    await ctx.waitFor(`/paper\\.pdf$/.test(${pane}?.key || '')`, { what: 'the PDF' });
    const paper = await address();

    await ctx.evaluate(`document.querySelector('.ptab[data-tab^="file:"] .x').click()`);

    await ctx.waitFor(
      `window.__posts.some(said => said.type === 'nav' && said.what === 'end' && said.key.endsWith('paper.pdf'))`,
      { what: 'the view let go' },
    );

    for (let tries = 0; tries < 50 && (await status(paper)) !== 404; tries++) await ctx.sleep(40);
    ctx.assert.equal(await status(paper), 404, 'the address ended with its tab');

    // ---- the page itself, every way out tried
    const mint = async net =>
      (await ctx.server.post(`api/sessions/${id}/aside`, { path: join(cwd, 'report/index.html'), net })).body.url;

    const run = async (url, { last = '', scripts = true } = {}) => {
      heard.length = 0;
      await ctx.send('Page.navigate', { url });

      for (let tries = 0; scripts; tries++) {
        await ctx.sleep(100);
        const png = (await ctx.send('Page.captureScreenshot', { format: 'png' })).result?.data;

        const [red, green] = await ctx.evaluate(`(async () => {
          const bytes = Uint8Array.from(atob('${png}'), char => char.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const pen = new OffscreenCanvas(1, 1).getContext('2d');
          pen.drawImage(bitmap, -bitmap.width + 30, -bitmap.height + 30);
          return [...pen.getImageData(0, 0, 1, 1).data];
        })()`);

        if (red < 40 && green > 140) break;
        ctx.assert.ok(tries < 80, `the page never turned green (${red}, ${green}): its style and its module beside it`);
      }

      // the last two leave the page: until the one that can has, else for as long as they would take
      for (let tries = 0; tries < (last ? 100 : 26) && !heard.includes(last); tries++) await ctx.sleep(100);

      return [...heard].sort();
    };

    // Firefox cannot be told to shut WebRTC: the page is there, and its scripts wait for Allow
    out.shut = await run(await mint(false), { scripts: !ctx.firefox });
    ctx.assert.deepEqual(out.shut, [], 'nothing reached');
    out.open = await run(await mint(true), { last: '/form' });

    // whether WebRTC gets anywhere from here at all, asked of a page nothing holds back: not in a container under docker
    await ctx.send('Page.navigate', { url: ctx.url });
    heard.length = 0;

    await ctx.evaluate(`(async () => {
      const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${stun.address().port}' }] });

      peer.createDataChannel('x');
      await peer.setLocalDescription(await peer.createOffer());
      await new Promise(done => setTimeout(done, 1500));
      peer.close();
    })()`);

    out.rtc = heard.includes('/stun');

    for (const way of ['/img', '/css', '/script', '/fetch', '/xhr', '/late', '/form', ...(out.rtc ? ['/stun'] : [])]) {
      ctx.assert.ok(out.open.includes(way), `${way}, once allowed`);
    }

    const words = decodeURIComponent(out.open.find(one => one.startsWith('/said')) || '');

    ctx.assert.match(words, /beside refused/, 'the files beside it are never its to read');
    ctx.assert.match(words, /up refused/, 'nor our page round it');
    ctx.assert.match(words, /store refused/, 'and it keeps nothing');
    return out;
  } finally {
    canary.close();
    stun.close();
  }
}
