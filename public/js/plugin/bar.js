// ---- the bar of a tab, lent to a plugin (API 12: handle.bar(box, spec)) ----------------------------------------------
// The board's own row (tab-bar.js) in a box of the plugin's, so its tab looks as the board's do. The plugin gives plain
// fields; what folds, the ··· and its menu are the board's. It ends with its tab or its place (extKeep).

/** A button as the plugin gives it: its words escaped where they are drawn, its glyph SVG shapes alone. */
const extBarItem = (name, item) => ({
  id: extText(item.id, 40),
  t: extText(item.t, 80),
  ic: item.ic ? `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${extIcon(item.ic)}</svg>` : '',
  bare: !!item.bare && !!item.ic,
  menu: !!item.menu,
  tip: extText(item.tip, 300),
  key: extText(item.key, 12),
  ...(item.on === undefined ? {} : { on: !!item.on }),
  off: typeof item.off === 'string' ? extText(item.off, 200) : !!item.off || typeof item.fn !== 'function',
  tone: item.tone === 'production' ? 'production' : '',
  fn: at => {
    const { left, bottom } = at.getBoundingClientRect();

    extCall(name, `bar: ${item.id}`, () => item.fn({ at: [left, bottom + 4] }));
  },
});

function extBarSpec(name, given) {
  const items = list => (Array.isArray(list) ? list : []).filter(item => item && item.id).slice(0, 24);

  return {
    title: extText(given?.title, 200),
    ic: given?.ic ? `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${extIcon(given.ic)}</svg>` : '',
    mono: !!given?.mono,
    tip: extText(given?.tip, 300),
    sub: extText(given?.sub, 300),
    lead: items(given?.lead).map(item => extBarItem(name, item)),
    items: items(given?.items).map(item => extBarItem(name, item)),
    more: extRowsOf(name, given?.more, () => $('#ctxm')._at?.slice(0, 2)),
  };
}

/** handle.bar: `{set(spec), close()}`. */
function extBar(name, box, given) {
  const bar = tabBar(extBox('bar', box), extBarSpec(name, given), 'plugin');

  return Object.freeze({ set: spec => bar.set(extBarSpec(name, spec)), close: extKeep(box, bar.close) });
}
