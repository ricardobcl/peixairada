// A file off a page beside a chat: kept for a press of yours, over nothing, and said; one nobody asked for is not.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep } from '../../lib/testserver.mjs';

export default async function ({ ask, page, wait, chats, home, log }) {
  const site = createServer((req, res) => {
    const file = /^\/file\/(.+)$/.exec(req.url)?.[1];

    if (req.url === '/moved') return res.writeHead(302, { location: '/file/moved.txt' }).end();

    if (file) {
      // of a kind the engine shows, but for its header
      res.writeHead(200, { 'content-type': 'text/plain', 'content-disposition': `attachment; filename="${file}"` });
      return res.end(file);
    }

    res.setHeader('content-type', 'text/html');

    // what a check has a page run counts as a press of yours: the page's own clock does it instead
    res.end(`<title>a page</title><body><a id="link" href="/file/link.txt">a file</a>
      <script>setInterval(() => { const next = window.todo; window.todo = null; next?.(); }, 50)</script>`);
  });

  await new Promise(resolve => site.listen(0, '127.0.0.1', () => resolve(null)));

  const root = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}`;
  const post = message => page(`void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify(message)})`);
  const dir = join(home, 'Downloads');

  const kept = () =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter(name => !name.endsWith('.wkdownload'))
          .sort()
      : [];

  const key = `gh:${root}/page`;
  const itself = js => page(`void (window.todo = () => { ${js} })`, key);
  const refused = () => (log().match(/not asked for, not saved/g) || []).length;

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(home, 'config', 'user-dirs.dirs'), 'XDG_DOWNLOAD_DIR="$HOME/Downloads"\n');

  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));

  await page(`void document.addEventListener('peix-hub', ({ detail }) => {
    const { type, id } = JSON.parse(detail);
    if (type === 'pane' && id === ${JSON.stringify(chats[0].id)}) window.placed = true;
  })`);

  await page(`void (location.hash = ${JSON.stringify(chats[0].id)})`);
  await wait('the board’s own word on its pages', () => page('!!window.placed'));

  await post({
    type: 'pane',
    id: chats[0].id,
    keys: [key],
    panes: [{ key, left: 500, top: 120, width: 600, height: 400 }],
    focus: key,
    lowered: false,
  });

  await wait('the page', async () => (await page('document.title', key)) === 'a page');

  // the page's own doing: by a load, by a link its script presses, and by one in a frame
  for (const [what, js] of [
    ['a load', 'location.href = "/file/load.txt"'],
    ['a script’s press', 'document.querySelector("#link").click()'],
    [
      'a saved link',
      'Object.assign(document.createElement("a"), { href: "/file/saved.txt", download: "saved.txt" }).click()',
    ],
    ['a frame', 'document.body.append(Object.assign(document.createElement("iframe"), { src: "/file/frame.txt" }))'],
  ]) {
    const before = refused();

    await itself(js);
    await wait(`${what}, refused`, () => refused() > before);
  }

  await sleep(300);
  assert.deepEqual(kept(), [], 'a file nobody asked for was saved');
  assert.equal(await page('document.title', key), 'a page', 'and its page was lost');

  // yours: an address you typed, one that sends you on, and a press on the page a moment ago
  await post({ type: 'nav', what: 'go', key, url: `${root}/file/typed.txt` });
  await wait('the one typed', () => kept().includes('typed.txt'));
  await post({ type: 'nav', what: 'go', key, url: `${root}/moved` });
  await wait('the one it was sent on to', () => kept().includes('moved.txt'));

  await ask('pressed', { key });
  await itself('document.querySelector("#link").click()');
  await wait('the one pressed for', () => kept().includes('link.txt'));

  // over nothing
  await post({ type: 'nav', what: 'go', key, url: `${root}/file/typed.txt` });
  await wait('a second one beside it', () => kept().includes('typed (1).txt'));
  assert.equal(readFileSync(join(dir, 'typed.txt'), 'utf8'), 'typed.txt');
  assert.deepEqual(kept(), ['link.txt', 'moved.txt', 'typed (1).txt', 'typed.txt']);

  site.closeAllConnections();
  site.close();
}
