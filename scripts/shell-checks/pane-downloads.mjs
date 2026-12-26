// A file a page beside a chat gives you to save (2026-12-26, Downloads.swift): a link to an archive, one sent to be saved
// though WebKit could show it, one with a `download`, one the page's script makes. At a press of yours it goes to
// Downloads, marked as downloaded, and the page you were on stays; its name never leaves that folder nor takes another
// file's place. With no press nothing is saved. Either way it is said.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

const FILES = {
  '/kit.zip': ['application/zip', 'attachment; filename="kit.zip"', 'PK'],
  '/orders': ['text/csv', 'attachment; filename="orders.csv"', 'id,total'],
  '/up': ['application/zip', 'attachment; filename="../../../.zshrc"', 'up'],
  '/notes.txt': ['text/plain', '', 'words'],
};

const PAGE = `<!doctype html><title>acme</title><a id=zip href=/moved>zip</a> <a id=csv href=/orders>csv</a> <a id=up href=/up>up</a>
<a id=text href=/notes.txt download>text</a> <a id=cut href=/cut>cut</a> <a id=made>made</a><script>
document.querySelector('#made').onclick = event => {
  if (event.target.href) return;
  event.preventDefault();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['made here']));
  link.download = 'made.txt';
  link.click();
};</script>`;

export default async function (ctx) {
  const site = createServer((req, res) => {
    const [type, sent, body] = FILES[req.url] || [];

    if (req.url === '/moved') setTimeout(() => res.writeHead(302, { location: '/kit.zip' }).end(), 1500);
    else if (req.url === '/cut') {
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': 1000 });
      res.write('PK');
      setTimeout(() => res.destroy(), 300);
    } else if (type) {
      res.writeHead(200, { 'content-type': type, ...(sent ? { 'content-disposition': sent } : {}) }).end(body);
    } else res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));
  const folder = join(ctx.home, 'Downloads');

  mkdirSync(folder, { recursive: true });

  try {
    const [chat] = ctx.fixture.chats;
    const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}/page`;

    await ctx.board();
    await ctx.openChat(chat.id);
    await ctx.link(url);
    const { key } = await ctx.halfOf(url);

    await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: 'the page up' });
    const click = id => ctx.page(key, `document.querySelector('#${id}').click(); return true`);
    const says = words => ctx.until(`${words}.test(document.querySelector('.note')?.textContent || '')`, `${words}`);

    const stays = async () =>
      ctx.assert.equal(await ctx.page(key, `return location.pathname`), '/page', 'the page you were on stays');

    // by itself: nothing, and said
    for (const id of ['made', 'csv', 'zip']) {
      await ctx.js(`document.querySelector('.note')?.remove(); return true`);
      await click(id);
      await says(/A file from 127\.0\.0\.1, not asked for, was not saved/);
      await stays();
    }

    ctx.assert.deepEqual(readdirSync(folder), []);

    // at your press
    const press = async (id, file, words) => {
      await ctx.ask('gesture', { key });
      await click(id);
      await waitFor(() => readdirSync(folder).includes(file), { what: file });
      await says(new RegExp(`Saved ${file.replaceAll('.', '\\.')}`));
      ctx.assert.equal(readFileSync(join(folder, file), 'utf8'), words);
      await stays();
    };

    await press('zip', 'kit.zip', 'PK');
    await press('zip', 'kit 2.zip', 'PK');
    await press('csv', 'orders.csv', 'id,total');
    await press('text', 'notes.txt', 'words');
    await press('made', 'made.txt', 'made here');
    await press('up', '_.._.._.zshrc', 'up');

    ctx.assert.match(
      execFileSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', join(folder, 'kit.zip')], { encoding: 'utf8' }),
      /;peixAIrada;/,
      'macOS knows it came from the web',
    );

    await ctx.shot('saved');

    // one that breaks off says so, and leaves nothing half there
    await ctx.ask('gesture', { key });
    await click('cut');
    await says(/was not saved: /);
    const files = readdirSync(folder).sort();

    // a tab opened on a file has no page to go back to: it says what it is, and Retry there saves it
    await ctx.link(url.replace('/page', '/kit.zip'));
    await ctx.until(`/file to download/.test(document.querySelector('.gwait')?.innerText || '')`, 'what the tab is');
    ctx.assert.deepEqual(readdirSync(folder).sort(), files);
    await ctx.js(`document.querySelector('.gwait [data-w="retry"]').click(); return true`);
    await waitFor(() => readdirSync(folder).includes('kit 3.zip'), { what: 'saved, on Retry' });
    ctx.assert.deepEqual(files, ['_.._.._.zshrc', 'kit 2.zip', 'kit.zip', 'made.txt', 'notes.txt', 'orders.csv']);
    return { files };
  } finally {
    site.closeAllConnections();
    site.close();
  }
}
