// The board in its window: loaded with its key, in Linux's words, the bridge the page's alone.
import assert from 'node:assert/strict';

export default async function ({ ask, page, wait, chats, shot }) {
  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));
  assert.equal(await page('document.documentElement.dataset.os'), 'linux');
  assert.equal(await page('window.peix.state().inApp ?? !!window.webkit.messageHandlers.hub'), true);

  // no one but the page's own main frame has the bridge
  const framed = await page(`(() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const has = !!frame.contentWindow.webkit?.messageHandlers?.hub;
    frame.remove();
    return has;
  })()`);

  assert.equal(framed, false, 'a frame has the bridge');

  await page(`void (location.hash = ${JSON.stringify(chats[0].id)})`);
  await wait('the chat’s name on the window', async () => (await ask('state')).title.includes('Two PRs mentioned'));
  await shot('chat');

  // Settings: no full screen to pick, there is one; About says what the window is
  assert.equal(await page(`document.querySelector('#fsRow').hidden`), true, 'the Mac’s full screens');
  await page(`void window.webkit.messageHandlers.hub.postMessage({ type: 'details' })`);
  await wait('About’s details', () => page(`/the app: linux.app, GTK [\\s\\S]*window: /.test(window.peix.details())`));

  // the view shows the board, whatever a script asks
  await page('void (location.href = "https://example.invalid/")');
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.match(await page('location.href'), /^http:\/\/127\.0\.0\.1:/);

  // its page crashed: loaded again by itself, but one that goes on crashing waits for a press
  const back = () => wait('the list again', () => page('!!document.querySelector("#slist > .card")'));

  await page('void (window.before = true)');
  await ask('crash');
  await wait('a new page', () => page('!window.before'));
  await back();
  await ask('crash');
  await wait('it says so', async () => (await ask('state')).page === 'why');
  await new Promise(resolve => setTimeout(resolve, 6000)); // past the window's next look at the server
  assert.equal((await ask('state')).page, 'why', 'loaded once more by itself');
  await ask('again');
  await wait('the board, at a press', async () => (await ask('state')).page === 'board');
  await back();
}
