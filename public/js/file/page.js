// ---- a page, a PDF or a video in a file's tab (2026-12-24) ----------------------------------------------------------
// Not drawn by the board: the app's own web view over the tab, at an address of another listener with nothing of the
// board's on it (server/aside.mjs), so a script that never ends holds up nothing here. Cut off from the internet until
// Allow is pressed for this file; the address is made anew then, and ends with the tab. A page written again is loaded
// again. In a browser, which has no such view, it opens in a window of its own at your press.
const isPage = path => /\.html?$/i.test(path);
const isAside = tab => !tab.ref && (isPage(tab.path) || /\.(?:pdf|mp4|m4v|mov|webm)$/i.test(tab.path));

/** Whether this browser can be told to shut a page in whole, WebRTC and all: Chrome from 152 on. In another its scripts
 *  wait for Allow (server/aside.mjs, `runs`). */
const shutsIn = inApp || Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1]) >= 152;

function pageView(tab) {
  const { body } = tab;
  const box = document.createElement('div');
  let url = null;
  let page = null;
  let turn = 0;
  let since = null; // the server its address is of: another has none of the names of the one before it (2026-12-31)

  const ask = more => api('POST', `/api/sessions/${tab.sid}/aside`, more);

  const letGo = () => {
    page?.close();
    page = null;
  };

  async function load() {
    const mine = ++turn;

    since = pageSince;
    letGo();
    if (box.parentNode !== body) body.replaceChildren(box); // words stood in its place

    try {
      const given = await ask({ path: tab.path, said: tab.said, net: !!tab.net, app: inApp, was: url });

      ({ url } = given);
      if (mine !== turn || !box.isConnected) return void ask({ was: given.url }).catch(() => {}); // closed meanwhile: its name goes too

      if (!inApp) {
        return fileSays(
          tab,
          `${isPage(tab.path) ? 'It is a page: it opens in a window of its own, cut off from the board' : 'It opens in a window of its own'}.${isPage(tab.path) && !tab.net && !shutsIn ? ' This browser cannot cut a page’s scripts off from the internet, so they run once you allow it.' : ''}`,
          button('Open', () => window.open(url, '_blank', 'noopener')),
        );
      }

      const shut = isPage(tab.path) && !tab.net;

      if (shut && !window.PEIX_CAN?.includes('shut')) {
        throw new Error('This app is older than the board and cannot cut a page off: update it');
      }

      const made = await extPageIn('file', box, url, { shut });

      if (mine !== turn) return made.close();
      page = made;
    } catch (error) {
      if (mine !== turn) return;
      used('open:file', { failed: true });

      fileSays(
        tab,
        `${error.message.replace(/^\w+: /, '').replace(/[.]$/, '')}.`,
        button('Look again', () => fileDraw(tab)),
      );
    }
  }

  box.className = 'fvpage';
  body.replaceChildren(box);
  body.classList.add('paged');
  load();

  return {
    aside: true,
    update: () => (page && since === pageSince ? page.nav('reload') : load()),
    allow() {
      tab.net = !tab.net;
      load();
      fileBarDraw(tab);
    },
    close() {
      turn++;
      letGo();
      if (url) ask({ was: url }).catch(() => {}); // the server away: the name went with it
    },
  };
}
