// ---- what a plugin is lent to draw with (API 9, 2026-12-22): kept while its place or its tab is ----------------------
// A row of choices, an editor, a JSON tree: each is the board's, drawn in a box of the plugin's. It ends as its place
// shuts, as its tab closes, or by the plugin's own `close()`, so none outlives what it was drawn in.
/** @type {Set<{box: HTMLElement, root: Element | null, close: () => void}>} */
const extKept = new Set();

/** The place or the tab a box is in: the open place for one not yet put anywhere. */
const extRoot = box =>
  /** @type {HTMLElement | null} */ (
    box.closest('#xmain, #xlist, .xtab, .fview') || document.querySelector(':is(#xmain, #xlist)[data-place]')
  );

/** What the board lends in `box`, kept until the function handed back is called: by the plugin, or as the box goes. */
function extKeep(box, close) {
  const kept = {
    box,
    root: extRoot(box),
    close: () => {
      if (extKept.delete(kept)) close();
    },
  };

  extKept.add(kept);
  return kept.close;
}

/** All that was lent in `root`, a place's box or a tab's, let go of. */
function extLetGo(root) {
  for (const kept of [...extKept]) if (kept.root === root || root.contains(kept.box)) kept.close();
}

/** The box a plugin hands over, or a throw naming the call that wanted one. */
function extBox(what, box) {
  if (!(box instanceof HTMLElement)) throw new Error(`${what}: a box to draw in, an element of its place or its tab`);
  return box;
}
