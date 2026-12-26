// A closed tab's page (2026-12-26): its sound stops at once, and the page is let go of after a minute (two seconds here),
// its scripts and its calls with it. ⇧⌘T before that has the page itself back, what was typed in it too, and playing;
// after, its address. A page another chat has a tab on stays, and a file on its way is saved all the same.
import { createServer } from 'node:http';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, waitFor } from '../../lib/testserver.mjs';

export const meta = {};

/** Ten seconds of a low tone, as a WAV. The page plays it muted: nothing is heard on this Mac. */
function tone() {
  const rate = 8000;
  const data = Buffer.alloc(rate * 10);

  for (let at = 0; at < data.length; at++) data[at] = 128 + Math.round(20 * Math.sin((at * 2 * Math.PI * 220) / rate));
  const head = Buffer.alloc(44);

  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

export default async function (ctx) {
  mkdirSync(join(ctx.home, 'Downloads'), { recursive: true });
  const seen = { calls: 0 };
  let finish = null;

  const site = createServer((req, res) => {
    if (req.url === '/call') {
      seen.calls++;
      return res.end('ok');
    }

    if (req.url === '/tone.wav') {
      res.setHeader('content-type', 'audio/wav');
      return res.end(tone());
    }

    if (req.url === '/slow.zip') {
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': 4 });
      res.write('PK');
      finish = () => res.end('ok');
      return;
    }

    res.setHeader('content-type', 'text/html');

    res.end(
      `<!doctype html><title>acme</title><body><input id="note"><audio id="tone" loop src="/tone.wav"></audio><a id="zip" href="/slow.zip">zip</a>
       <script>setInterval(() => fetch('/call'), 100)</script></body>`,
    );
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}/song`;
    const [one, two] = ctx.fixture.chats;
    const there = async key => !!(await ctx.win()).panes[key];
    const up = key => waitFor(async () => (await ctx.win()).panes[key]?.up, { what: 'the page up' });
    const playing = key => ctx.page(key, `return !document.querySelector('#tone').paused`);

    await ctx.board();
    await ctx.ask('going', { after: 2 });
    await ctx.openChat(one.id);
    await ctx.link(url);
    const { key } = await ctx.halfOf(url);

    await up(key);
    await ctx.page(key, `document.querySelector('#note').value = 'half a thought'; return true`);

    await ctx.page(
      key,
      `const tone = document.querySelector('#tone'); tone.muted = true; await tone.play().catch(() => {}); return true`,
    );

    await waitFor(() => playing(key), { what: 'its sound' });

    // closed: silent, still there, and back as it was
    const close = () => ctx.js(`document.querySelector('.ptab[data-tab="${key}"] .x').click(); return true`);

    await close();
    await waitFor(async () => !(await playing(key)), { what: 'its sound stopped' });
    await ctx.js(`window.peixKey('KeyT', 'cmdshift'); return true`);
    await ctx.halfOf(url);
    await sleep(2500);
    ctx.assert.equal(await ctx.page(key, `return document.querySelector('#note').value`), 'half a thought');
    ctx.assert.equal(await playing(key), true, 'playing again');

    // a file on its way as the tab closes
    await ctx.ask('gesture', { key });
    await ctx.page(key, `document.querySelector('#zip').click(); return true`);
    await waitFor(() => finish, { what: 'the file on its way' });

    // closed for good: let go of, and nothing of it runs on
    await close();
    await waitFor(async () => !(await there(key)), { what: 'the page let go of' });
    await sleep(500);
    const calls = seen.calls;

    await sleep(1000);
    ctx.assert.equal(seen.calls, calls, 'no call from it any more');
    finish();
    await waitFor(() => existsSync(join(ctx.home, 'Downloads/slow.zip')), { what: 'the file saved' });

    // another chat has a tab on it: it stays
    await ctx.link(url);
    await up(key);
    await ctx.openChat(two.id);
    await ctx.link(url);
    await ctx.halfOf(url);
    await close();
    await sleep(3000);
    ctx.assert.equal(await there(key), true, 'the other chat has it');
    return { calls };
  } finally {
    site.closeAllConnections();
    site.close();
  }
}
