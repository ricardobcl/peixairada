// The pages beside a chat: laid where the board says, loaded once, their loads said, their stores apart, and gone for a dialog.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { sleep } from '../../lib/testserver.mjs';

export default async function ({ ask, page, wait, chats, shot }) {
  const asked = [];

  const site = createServer((req, res) => {
    asked.push({ url: req.url, cookie: req.headers.cookie || '' });
    if (req.url === '/never') return; // a page that does not come
    res.setHeader('content-type', 'text/html');
    if (req.url === '/set') res.setHeader('set-cookie', 'seen=1; Max-Age=600');

    res.end(`<title>${req.url}</title><body style="background:#eef"><a id="next" href="/next">next</a><h1>${req.url}</h1>
      <p>${'A page beside a chat. '.repeat(200)}</p>`);
  });

  await new Promise(resolve => site.listen(0, '127.0.0.1', () => resolve(null)));

  const { port } = /** @type {import('node:net').AddressInfo} */ (site.address());
  const root = `http://127.0.0.1:${port}`;
  const post = message => page(`void window.webkit.messageHandlers.hub.postMessage(${JSON.stringify(message)})`);
  const pages = async () => (await ask('state')).pages;

  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));

  // the board says once that this chat has no page, after its transcript came: said later than the places below, it would
  // take them away
  await page(`void document.addEventListener('peix-hub', ({ detail }) => {
    const { type, id } = JSON.parse(detail);
    if (type === 'pane' && id === ${JSON.stringify(chats[0].id)}) window.placed = true;
  })`);

  await page(`void (location.hash = ${JSON.stringify(chats[0].id)})`);
  await wait('the chat', async () => (await ask('state')).title.includes('Two PRs'));
  await wait('the board’s own word on its pages', () => page('!!window.placed'));

  // what the page would post, so the check holds the window to the bridge and not to one way of opening a tab
  const place = (key, more = {}) => ({
    type: 'pane',
    id: chats[0].id,
    keys: [key],
    panes: [{ key, left: 500, top: 120, width: 600, height: 400 }],
    focus: key,
    lowered: false,
    ...more,
  });

  // what the page is told of a load
  await page(
    'void (window.told = [], window.was = window.peixPaneLoad, window.peixPaneLoad = (...said) => { told.push(said); was(...said); })',
  );

  const key = `gh:${root}/set`;

  await post(place(key));
  await wait('the page', async () => (await pages())[0]?.visible);

  const [first] = await pages();

  assert.deepEqual(first.box, [500, 120, 600, 400], 'not where the board put it');
  assert.equal(await page('document.title', key), '/set');

  assert.deepEqual(
    await page('[innerWidth, innerHeight, devicePixelRatio]', key),
    [600, 400, 1],
    'what the page has for a window',
  );

  await wait('its load said', () => page('told.some(([, what]) => what === "done")'));

  assert.deepEqual(await page('[...new Set(told.map(([, what]) => what))].filter(what => what !== "progress")'), [
    'start',
    'up',
    'done',
  ]);

  await post({ type: 'nav', what: 'keys', key }); // the board's to say, once there is something to have them
  await wait('the keys', async () => (await ask('state')).focus === key);
  await shot('beside');

  // find on it: a box of the window's, on the board's word, counted
  await ask('find', { key });
  await wait('the box', async () => (await ask('find', { key })).on === key);
  await ask('find', { key, word: 'beside a chat' });
  await wait('its count', async () => (await ask('find', { key })).said === '200');
  const { right, top } = await ask('find', { key });

  assert.deepEqual([right, top], [500 + 600 - 14, 120 + 8], 'in the page’s corner');
  await shot('find');

  // no bridge in it
  assert.equal(await page('!!window.webkit?.messageHandlers?.hub', key), false, 'a page beside a chat has the bridge');

  // moved: the same view, nothing loaded
  const before = asked.length;

  await post(place(key, { panes: [{ key, left: 700, top: 200, width: 300, height: 300 }] }));
  await wait('it moved', async () => (await pages())[0]?.box[0] === 700);
  assert.equal(asked.length, before, 'a move loaded it again');

  // a video's full screen: all of it, till Esc, and its place again
  const big = async () => (await page('innerWidth', key)) === 1400 && (await ask('state')).full;
  const small = async () => (await page('innerWidth', key)) === 600 && !(await ask('state')).full;

  await post(place(key));
  await wait('back in its place', small);
  await page('void document.documentElement.requestFullscreen()', key);
  await wait('the whole screen', big);
  assert.equal((await ask('find', { key })).on, null, 'the find box is left over it');
  await post(place(key, { panes: [{ key, left: 400, top: 120, width: 600, height: 400 }] }));
  await sleep(300);
  assert.ok(await big(), 'the board’s word on its place took the screen from it');
  await shot('full');
  assert.equal(await ask('key', { number: 1 }), true, 'Esc is the board’s, not the video’s');
  await wait('its place again', small);
  assert.deepEqual((await pages())[0].box, [400, 120, 600, 400], 'not where the board last said');

  // and gone from under it, the screen is given back
  await page('void document.documentElement.requestFullscreen()', key);
  await wait('the whole screen again', big);
  await post(place(key, { panes: [], focus: null, lowered: true }));
  await wait('the window as it was', async () => !(await ask('state')).full);
  await post(place(key));
  await wait('and the page', small);

  // lowered for a dialog, and back
  await post(place(key, { panes: [], focus: null, lowered: true }));
  await wait('it went', async () => (await pages()).length === 0);
  await wait('the board has the keys', async () => (await ask('state')).focus === 'board');
  await post(place(key));
  await wait('it is back', async () => (await pages())[0]?.visible);
  assert.equal(asked.length, before, 'a dialog loaded it again');

  // this computer's pages share a store of their own; one opened logged in shares nothing
  const other = `gh:${root}/other`;

  await post(place(other));
  await wait('the other', async () => (await pages())[0]?.uri?.endsWith('/other'));
  await wait('…asked for', () => asked.some(({ url }) => url === '/other'));
  assert.equal(asked.find(({ url }) => url === '/other').cookie, 'seen=1');

  const logged = `ghk:${root}/logged`;
  const cookies = [{ name: 'token', value: 'abc', path: '/', httpOnly: true }];

  await page('void (window.ready = null, window.peixPageReady = (seq, error) => (ready = [seq, error]))');
  await post({ type: 'pageCookies', seq: 7, key: logged, url: `${root}/logged`, cookies });
  await wait('the cookies set', () => page('window.ready'));
  assert.deepEqual(await page('window.ready'), [7, null]);
  await post(place(logged));
  await wait('the logged-in page', () => asked.some(({ url }) => url === '/logged'));
  assert.equal(asked.find(({ url }) => url === '/logged').cookie, 'token=abc');

  await post({
    type: 'pageCookies',
    seq: 8,
    key: logged,
    url: `${root}/logged`,
    cookies: [{ name: 'a b', value: '', path: '/' }],
  });

  await wait('a bad one refused', () => page('window.ready[0] === 8 && window.ready[1]'));

  // one that cannot be had says why, with nothing of the engine's over the tab
  const shut = createServer().listen(0, '127.0.0.1');

  await once(shut, 'listening');
  const nobody = /** @type {any} */ (shut.address()).port; // nobody's once closed, and none a browser refuses by its number

  shut.close();
  const nowhere = `gh:http://127.0.0.1:${nobody}/`;

  await post(place(nowhere));

  await wait('why', () =>
    page(`told.some(([key, what, value]) => key.includes(":${nobody}/") && what === "failed" && value.why)`),
  );

  assert.ok(
    (await pages()).every(({ visible }) => !visible),
    'an empty view over the words',
  );

  // no address but the web's is a page
  await post(place('gh:file:///etc/passwd'));
  await wait('nothing shown', async () => (await pages()).length === 0);

  site.closeAllConnections();
  site.close();
}
