// A closed tab's page: silent at once, the same page if its tab is back in time, gone after a while if it is not.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { sleep } from '../../lib/testserver.mjs';

const CLOSED_S = 3;

export const meta = { app: { PEIX_CLOSED_S: String(CLOSED_S) } };

export default async function ({ ask, page, wait, chats }) {
  let loads = 0;

  const site = createServer((_req, res) => {
    loads++;
    res.setHeader('content-type', 'text/html');
    res.end('<title>a page</title><h1>A page beside a chat</h1>');
  });

  await new Promise(resolve => site.listen(0, '127.0.0.1', () => resolve(null)));

  const { port } = /** @type {import('node:net').AddressInfo} */ (site.address());
  const key = `gh:http://127.0.0.1:${port}/`;
  const post = message => page(`void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify(message)})`);

  const place = on =>
    post({
      type: 'pane',
      id: chats[0].id,
      keys: on ? [key] : [],
      panes: on ? [{ key, left: 500, top: 120, width: 600, height: 400 }] : [],
      focus: on ? key : null,
      lowered: false,
    });

  const close = async () => {
    await place(false);
    await post({ type: 'nav', what: 'closed', key });
    await wait('it is silent', async () => (await ask('kept', { key }))?.muted);
  };

  await place(true);
  await wait('the page', async () => (await page('document.title', key)) === 'a page');
  await page('void (window.typed = "half a word")', key);

  await close();
  await place(true);
  await wait('its sound again', async () => (await ask('kept', { key }))?.muted === false);
  await sleep(CLOSED_S * 1000 + 500);
  assert.equal(await page('window.typed', key), 'half a word', 'the page of a tab that came back was let go of');
  assert.equal(loads, 1);

  await close();
  await wait('it is gone', async () => (await ask('kept', { key })) === null);
  await place(true);
  await wait('loaded anew', () => loads === 2);

  site.closeAllConnections();
  site.close();
}
