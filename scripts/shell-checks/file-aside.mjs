// A page of a file's in the real shell (2026-12-24: file/page.js, server/aside.mjs): over its tab's box, its style and
// its module from beside it; every way out it tries reaches nothing — a picture, a request, a socket, a peer connection,
// which only the view itself can hold back (pageCookies' `shut`), another address —, until Allow, when the same page
// reaches them; a PDF and its address, and the view gone with the tab.
import { createServer } from 'node:http';
import { createSocket } from 'node:dgram';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitFor } from '../../lib/testserver.mjs';
import { inkOf } from '../../lib/paneplace.mjs';

export const meta = {};

const GREEN = '00aa44';

export default async function (ctx) {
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
  await new Promise(up => canary.listen(0, '127.0.0.1', () => up(true)));
  await new Promise(up => stun.bind(0, '127.0.0.1', () => up(true)));

  try {
    const out = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (canary.address()).port}`;
    const [chat] = ctx.fixture.chats;

    await ctx.board();
    await ctx.openChat(chat.id);
    const dir = await ctx.js(`return window.peix.session(${JSON.stringify(chat.id)}).cwd`);

    mkdirSync(join(dir, 'report'), { recursive: true });
    writeFileSync(join(dir, 'report', 'module.js'), 'window.acmeModule = true;');

    writeFileSync(
      join(dir, 'report', 'index.html'),
      `<!doctype html><title>Report</title><body><img src="${out}/img"><script type="module" src="module.js"></script><script>
      const tries = [
        () => fetch('${out}/fetch', { mode: 'no-cors' }),
        () => new WebSocket('${out}/ws'.replace('http', 'ws')),
        () => { const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${stun.address().port}' }] }); peer.createDataChannel('x'); return peer.createOffer().then(offer => peer.setLocalDescription(offer)); },
        () => { top.location = '${out}/top'; },
      ];
      (async () => {
        for (const attempt of tries) try { await attempt(); } catch {}
        await new Promise(done => setTimeout(done, 1200));
        if (window.acmeModule) document.body.style.background = '#${GREEN}';
        setTimeout(() => { location = '${out}/away'; }, 2500);
      })();
      </script>`,
    );

    const green = async what => {
      await waitFor(
        async () => {
          await ctx.ask('shot');
          const { zoom } = await ctx.win();

          const box = await ctx.js(
            `const r = document.querySelector('.fvpage').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }`,
          );

          const across = await ctx.ask('runs', { down: false, at: (box.top + box.height / 2) * zoom });

          return across.some(
            one =>
              one.c.every((channel, index) => Math.abs(channel - inkOf(GREEN)[index]) <= 24) &&
              one.len > (box.width * zoom) / 2,
          );
        },
        { what, timeout: 12_000 },
      );
    };

    // ＋ › Its files, then its rows
    await ctx.js(`document.querySelector('#plusBtn').click(); return true`);

    await ctx.js(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.trim().startsWith('Its files')).click(); return true`,
    );

    for (const path of [join(dir, 'report'), join(dir, 'report', 'index.html')]) {
      const row = `document.querySelector('.fvrow[data-go="${path}"]')`;

      await waitFor(() => ctx.js(`return !!${row}`), { what: `the row of ${path}` });
      await ctx.js(`${row}.click(); return true`);
    }

    await green('the page over its box, its module run');
    await ctx.shot('file-aside');
    await new Promise(done => setTimeout(done, 3200)); // its last way out: going there
    ctx.assert.deepEqual(heard, [], 'nothing reached');

    await ctx.js(
      `[...document.querySelectorAll('.fvhead button')].find(at => at.textContent.trim() === 'Allow the internet').click(); return true`,
    );

    await waitFor(() => heard.includes('/img') && heard.includes('/fetch') && heard.includes('/stun'), {
      what: 'the same page, allowed',
      timeout: 12_000,
    });

    await ctx.js(`document.querySelector('.ptab[data-tab^="file:"] .x').click(); return true`);

    await waitFor(async () => !Object.keys((await ctx.win()).panes).some(key => key.startsWith('ghk')), {
      what: 'its view gone with its tab',
    });

    return { reached: [...new Set(heard)].sort() };
  } finally {
    canary.close();
    stun.close();
  }
}
