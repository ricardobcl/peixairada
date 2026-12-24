// ---- a program's own picture, in a plugin's place or its tab (API 11, 2026-12-23) ----------------------------------------
// `handle.surfaceIn(box, …)`: over `box`, an element of its `main` place or of a tab of its (API 12), what a program of the plugin's draws — a
// simulator's screen, a video, a map —, as the app itself shows it: a surface the two share, so a change is on the
// window's next frame and nothing is coded, sent or drawn by the page. The app opens a port for it; the plugin's page
// hands its `name` and its `word` to its program, by the plugin's server part, never in a program's arguments, and the
// program joins with them (mac/Sources/Surface.h). A click, a drag, a scroll, a key over it goes to that program; Esc
// and what has ⌘ stay the board's. It is one of the plugins' pages (`xPages`), so it goes where its box
// goes and is lowered for a dialog: its box then has its last picture, drawn by the page. It ends as its place shuts or
// its tab closes:
// the program may stay, and join the next one. The app alone, and one that can (`PEIX_CAN`): a plugin has another way to
// show it, for a browser and an older app.
const SURFACE_WAIT_MS = 5000;
const STILL_MS = 200; // the still is let go once the picture is over it again
const surfaces = new Map(); // key → what hears of it

/** The app's word on a picture: open (its name and word), shown, still, up, paste, gone, refused. */
window.peixSurface = (key, what, detail) => surfaces.get(key)?.(what, detail);

/** handle.surfaceIn: {name, word, put, close}, once the app has a port for it. */
function extSurfaceIn(name, box, opts = {}) {
  if (!(box instanceof HTMLElement)) return Promise.reject(new Error('surfaceIn: a box of its place, or of its tab'));

  if (!inApp || !window.PEIX_CAN?.includes('surface')) {
    return Promise.reject(
      new Error(`surfaceIn: ${inApp ? 'an app older than the board: update it' : 'only in the app'}`),
    );
  }

  const key = `srf${++xPageSeq}:${name}`;
  const page = { name, box, onUrl: null, surface: true };
  const tell = hook => typeof opts?.[hook] === 'function' && extCall(name, `surfaceIn: ${hook}`, () => opts[hook]());

  let faded = 0;

  const close = extKeep(box, () => {
    clearTimeout(faded);
    surfaces.delete(key);
    if (!xPages.delete(key)) return;
    xPageSight?.unobserve(page.box);
    page.box.style.removeProperty('background');
    if (xp.keys === key) xp.keys = null;
    repostPane(); // out of the keys it names, which is its end in the app
  });

  return new Promise((resolve, reject) => {
    const refused = why => {
      clearTimeout(late);
      close();
      reject(new Error(`surfaceIn: ${why}`));
    };

    const late = setTimeout(() => refused('the app did not answer'), SURFACE_WAIT_MS);

    surfaces.set(key, (what, detail) => {
      if (what === 'refused') return refused('the app opened none: four at once at most');
      if (what === 'shown') return tell('onShow');
      if (what === 'gone') return tell('onEnd');
      if (what === 'paste') return tell('onPaste');
      if (what === 'still' || what === 'up') clearTimeout(faded);
      if (what === 'still') return page.box.style.setProperty('background', `url(${detail}) 0 0 / 100% 100% no-repeat`);
      if (what === 'up') return (faded = setTimeout(() => page.box.style.removeProperty('background'), STILL_MS));
      if (what !== 'open') return;
      clearTimeout(late);
      const [port, word] = detail.split(' ');

      xPageFollow(page.box);
      postPane.last = null; // the app had none to place when this was said before
      repostPane();

      resolve(
        Object.freeze({
          name: port,
          word,
          put: next => {
            if (!xPages.has(key) || !(next instanceof HTMLElement)) return;
            if (next !== page.box) xPageSight?.unobserve(page.box);
            page.box = next;
            xPageFollow(next);
            repostPane();
          },
          close,
        }),
      );
    });

    xPages.set(key, page); // named before it is there: the app ends what no message names
    post({ type: 'surface', key });
  });
}
