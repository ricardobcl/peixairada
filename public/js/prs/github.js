// ---- GitHub's page of the open PR (2026-12-28), on a tab of the PR beside Overview and Changes ----------------------
// In the app the PR's number opens it here, as a PR's link does in a chat: the pane's web view over #ppwebin, for as long
// as its tab is in front, with a browser's buttons on a bar of its own. ⌥ held, in a browser, and with GitHub left to
// the browser in Settings, it is the browser's as before. The PR's foot stays under the page, so what it asks is one
// press away; what a press says is on Overview, which comes back for it. The page has the keys from the press that opens
// it, or a click in it, till a press on the board; esc is a step back to Overview.
const PP_OVER = ['gh', 'claude']; // the tabs that stand where Overview and Changes do
const PP_WEB = 'pp:'; // its key: never a chat's tab's (`gh:`), which may show the same page beside it

const ppWeb = {
  up: null, // the key last posted
  bar: null,
};

const ppWebHere = url => inApp && inBoard(url);
const ppWebKey = () => (pp.on && pp.view === 'gh' && pp.sel ? PP_WEB + pp.sel : null);
const ppWebKeys = () => !!xp.keys?.startsWith(PP_WEB);

/** The PR's page: here, or in the browser. */
function ppWebOpen(url, event) {
  used('open:pr');
  if (!ppWebHere(url) || event?.altKey) return ppOut(url);
  pp.view = 'gh';
  ppDraw();
  ppWebTake(ppWebKey());
}

/** The keys to the page, out of the chat beside it. */
function ppWebTake(key) {
  ppc.keys = false;
  xp.keys = key;
  repostPane();
}

/** What was said of a press is on Overview: it comes back in front of the page, or of its chat. */
function ppWebAside(url) {
  if (url === pp.sel && PP_OVER.includes(pp.view)) pp.view = 'about';
}

const ppWebNav = what => () => post({ type: 'nav', what, key: ppWebKey() });

function ppWebBar(key) {
  const address = paneUrl(key);

  /** @type {BarSpec} */
  const spec = {
    sub: [`<span title="${esc(address)}">${urlHtml(address)}</span>`],
    lead: [
      { id: 'back', t: 'Back', ic: ICON.back, bare: true, fn: ppWebNav('back') },
      { id: 'forward', t: 'Forward', ic: ICON.forward, bare: true, fn: ppWebNav('forward') },
      { id: 'reload', t: 'Reload', ic: ICON.reload, bare: true, fn: ppWebNav('reload') },
    ],
    items: [
      { id: 'out', t: 'Open this page in your browser', ic: ICON.external, bare: true, fn: ppWebNav('external') },
    ],
  };

  if (ppWeb.bar) ppWeb.bar.set(spec);
  else ppWeb.bar = tabBar($('#ppwebbar'), spec, 'page');
}

/** The tab's box as the view says, and the shell told when its page came or went. */
function ppWebDraw() {
  const key = ppWebKey();

  $('#ppweb').hidden = !key;
  if (key) ppWebBar(key);
  if (key === ppWeb.up) return;
  ppWeb.up = key;
  if (ppWebKeys()) xp.keys = null; // the page's before: another has none till it is pressed
  repostPane();
}

/** Its page over its box: none while a narrow window shows the list. */
function ppWebPanes() {
  const key = ppWebKey();
  const rect = $('#ppwebin').getBoundingClientRect();

  if (!key || rect.width < 1 || rect.height < 1) return [];

  return [
    {
      key,
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
  ];
}

/** ⌘W and esc: the chat beside, when the keys are in it, else back to Overview, then the chat beside; the list with the
 *  keys. False with none of them there. */
function ppShut() {
  if (ppcMode() === 'side' && (ppc.keys || !PP_OVER.includes(pp.view))) {
    ppcAside();
    return true;
  }

  if (!pp.on || !PP_OVER.includes(pp.view)) return false;
  pp.view = 'about';
  ppDraw();
  $('#pplist').focus({ preventScroll: true });
  return true;
}

const PP_PAGES = {
  panes: ppWebPanes,
  kept: () => [ppWebKey()].filter(Boolean),
  keys: () => (ppWebKeys() ? xp.keys : null),
  pressed: ppWebTake,

  // a new window it asks for: the same view, its way back on the bar; ⌘ held, or off the board's sites, the browser
  open(key, url, behind) {
    if (key !== ppWebKey() || !(behind || !inBoard(url))) return false;
    ppOut(url);
    return true;
  },

  moved: key => key === ppWebKey() && ppWebBar(key),
  shut: ppShut,
};

if (inApp) new ResizeObserver(() => ppWebKey() && repostPane()).observe($('#ppwebin')); // the page follows its place
