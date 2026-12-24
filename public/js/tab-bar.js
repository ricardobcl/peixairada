// ---- the bar of a tab (2026-12-24) ----------------------------------------------------------------------------------
// One row under the strip, with one shape of button, for every tab the board or a plugin draws (handle.bar, API 12):
// what the tab shows (`title`), what picks it (`lead`), what there is to say of it (`sub`), what can be done (`items`)
// and the rest behind its ··· (`more`). Short of room it gives way in one order: `sub`, a part between two ` · ` at a
// time from the last; the title, down to BAR_TITLE; `items` from the last back, then `lead`, into the ···. What went is
// the first thing in that menu, so nothing is ever out of reach.
const BAR_TITLE = 96; // px a title keeps before a button folds
const BAR_PART = 120; // …and the first part of `sub`, cut rather than dropped
const BAR_GAP = 6; // tab-bar.css's gap

/**
 * A button of a bar. `bare`: its glyph alone, `t` said on a hover and in the menu. `menu`: a press opens one (a caret).
 * `on`: one that stays pressed. `off`: true, or the words why not. `fn` gets the button pressed, the ··· for one that
 * folded. The board's own may dress theirs (`html`, `cls`, `data`, `hue`), and leave one that folds to `more` (`said`).
 * @typedef {{ id: string, t: string, ic?: string, bare?: boolean, menu?: boolean, tip?: string, key?: string,
 *   on?: boolean, off?: boolean | string, tone?: string, fn?: (at: HTMLElement, event?: MouseEvent) => unknown,
 *   html?: string, cls?: string, data?: Record<string, string>, hue?: string, said?: boolean }} BarItem
 */
/**
 * `sub`: words, its parts between ` · `; the board's own may give each part's markup. `mono`: a branch, a file. `more`:
 * the menu's rows (ctxRow's), or what makes them as it opens.
 * @typedef {{ title?: string, ic?: string, mono?: boolean, tip?: string, sub?: string | string[], lead?: BarItem[],
 *   items?: BarItem[], more?: any[] | (() => any[]) }} BarSpec
 */

const tabBarTip = item =>
  [typeof item.off === 'string' && item.off ? item.off : item.tip || (item.bare ? item.t : ''), item.key]
    .filter(Boolean)
    .join(' · ');

function tabBarItemHtml(item) {
  const tip = tabBarTip(item);

  const attrs = [
    `class="tbb${item.bare ? ' bare' : ''}${item.cls ? ` ${item.cls}` : ''}"`,
    `data-bar="${esc(item.id)}"`,
    item.on !== undefined && `aria-pressed="${!!item.on}"`,
    item.off && 'aria-disabled="true"',
    item.menu && 'aria-haspopup="menu"',
    item.bare && `aria-label="${esc(item.t)}"`,
    item.tone && `data-tone="${esc(item.tone)}"`,
    item.hue && `style="--h:${esc(item.hue)}"`,
    ...Object.entries(item.data || {}).map(([key, value]) => `data-${key}="${esc(value)}"`),
    tip && `title="${esc(tip)}"`,
  ].filter(Boolean);

  return `<button type="button" ${attrs.join(' ')}>${item.ic || ''}${item.bare ? '' : item.html || `<span>${esc(item.t)}</span>`}${item.menu ? `<i class="tbc" aria-hidden="true">${ICON.down}</i>` : ''}</button>`;
}

const tabBarParts = sub => (Array.isArray(sub) ? sub : sub ? String(sub).split(' · ').map(esc) : []);
const tabBarWords = html => unesc(html.replace(/<[^>]+>/g, ''));

function tabBarHtml({ title, ic, mono, tip, sub, lead, items }) {
  return `${
    title || ic
      ? `<span class="tbt${mono ? ' mono' : ''}" title="${esc(tip || title || '')}">${ic || ''}<b>${esc(title || '')}</b></span>`
      : ''
  }${lead.map(tabBarItemHtml).join('')}<span class="tbs">${tabBarParts(sub)
    .map(part => `<span>${part}</span>`)
    .join(
      '',
    )}</span>${items.map(tabBarItemHtml).join('')}${tabBarItemHtml({ id: '···', t: 'More', bare: true, menu: false, ic: ICON.more, data: { more: '' } })}`;
}

/** Each part's width with all the room it could want, read once a drawing. */
function tabBarMeasure(bar) {
  const wide = el => el.getBoundingClientRect().width;

  bar.el.classList.add('sizing');

  bar.sizes = {
    title: bar.title ? wide(bar.title) : 0,
    parts: bar.parts.map(wide),
    lead: bar.lead.map(wide),
    items: bar.items.map(wide),
    more: wide(bar.more),
  };

  bar.el.classList.remove('sizing');
}

const tabBarSum = (sizes, count) => sizes.slice(0, count).reduce((sum, size) => sum + size + BAR_GAP, 0);

/** What fits, by the order above; out of sight nothing can be measured, and it is looked at again as it comes back. */
function tabBarFit(bar) {
  const { el, spec } = bar;

  if (!el.clientWidth) return;
  if (!bar.sizes) tabBarMeasure(bar);

  const { sizes } = bar;
  const style = getComputedStyle(el);
  const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const always = typeof spec.more === 'function' || !!spec.more?.length;
  const small = Math.min(sizes.title, BAR_TITLE);

  const fits = ({ title, parts, items, lead }) => {
    const hidden = parts < sizes.parts.length || items < sizes.items.length || lead < sizes.lead.length;
    const first = parts ? Math.min(sizes.parts[0], BAR_PART) + tabBarSum(sizes.parts.slice(1), parts - 1) : 0;

    return (
      (title ? title + BAR_GAP : 0) +
        tabBarSum(sizes.lead, lead) +
        first +
        BAR_GAP +
        tabBarSum(sizes.items, items) +
        (always || hidden ? sizes.more : -BAR_GAP) <=
      room
    );
  };

  const now = { title: sizes.title, parts: sizes.parts.length, items: sizes.items.length, lead: sizes.lead.length };

  while (now.parts && !fits(now)) now.parts--;
  if (!fits(now)) now.title = small;
  while (now.items && !fits(now)) now.items--;
  while (now.lead && !fits(now)) now.lead--;

  const show = (els, count) => els.forEach((part, index) => part.toggleAttribute('hidden', index >= count));
  const had = el.contains(document.activeElement) ? document.activeElement : null;

  show(bar.parts, now.parts);
  show(bar.items, now.items);
  show(bar.lead, now.lead);
  bar.folded = { parts: now.parts, items: now.items, lead: now.lead };

  bar.more.toggleAttribute(
    'hidden',
    !always && now.parts === bar.parts.length && now.items === bar.items.length && now.lead === bar.lead.length,
  );

  if (had?.hasAttribute('hidden')) bar.more.focus({ preventScroll: true });
}

/** What folded, then the tab's own rows. */
function tabBarRows(bar) {
  const { spec, folded } = bar;

  const row = item => ({
    t: item.t,
    ...(item.on === undefined ? {} : { on: !!item.on, check: true }),
    ...(typeof item.off === 'string' && item.off ? { sub: item.off } : {}),
    off: !!item.off,
    k: item.key || '',
    fn: () => tabBarPress(bar, item, bar.more),
  });

  const words = tabBarParts(spec.sub).slice(folded.parts).map(tabBarWords).join(' · ');

  const groups = [
    words ? [{ info: words }] : [],
    [...spec.lead.slice(folded.lead), ...spec.items.slice(folded.items)].filter(item => !item.said).map(row),
    (typeof spec.more === 'function' ? spec.more() : spec.more) || [],
  ].filter(rows => rows.length);

  return groups.flatMap((rows, index) => (index && !groups[index - 1][0].info ? [{ hr: true }, ...rows] : rows));
}

/** A button's menu, under it; a second press only shuts it. */
function tabBarMenu(at, rows, from) {
  if (ctxJustShut(from)) return;
  const rect = at.getBoundingClientRect();

  if (at.matches('[data-more]')) ctxUnder(rows, at, from);
  else ctxShow(rows, rect.left, rect.bottom + 4, from);
}

function tabBarPress(bar, item, at, event) {
  if (item.off) {
    if (typeof item.off === 'string') note(at, item.off);
    return;
  }

  const id = item.id.replace(/[^A-Za-z].*$/, ''); // `pr:<url>` counts as pr: no address is kept
  const name = bar.who === 'plugin' ? 'pluginBar' : `${bar.who}${id.charAt(0).toUpperCase()}${id.slice(1)}`;

  if (/^[a-z][A-Za-z]{1,24}$/.test(name)) used(`press:${name}`);
  item.fn?.(at, event);
}

/**
 * A tab's bar, drawn in `box`. `who`: the tab it is of, for the counts of what is pressed and a screen reader.
 * @param {HTMLElement} box
 * @param {BarSpec} given
 * @param {string} [who]
 * @returns {{ el: HTMLElement, set: (spec: BarSpec) => void, close: () => void }}
 */
function tabBar(box, given, who = 'tab') {
  const el = document.createElement('div');

  /** @type {any} */
  const bar = { el, who, spec: null, sizes: null, folded: { parts: 0, items: 0, lead: 0 } };

  el.className = 'tbar';
  el.setAttribute('role', 'toolbar');
  el.setAttribute('aria-label', `${who.charAt(0).toUpperCase()}${who.slice(1)}`);

  const set = spec => {
    bar.spec = { ...spec, lead: spec.lead || [], items: spec.items || [] };

    const was = el.contains(document.activeElement)
      ? /** @type {HTMLElement} */ (document.activeElement).dataset.bar
      : null;

    if (setHtml(el, tabBarHtml(bar.spec))) {
      const leads = bar.spec.lead.length;
      const buttons = [...el.querySelectorAll('.tbb')];

      Object.assign(bar, {
        title: el.querySelector('.tbt'),
        parts: [...el.querySelectorAll('.tbs > span')],
        lead: buttons.slice(0, leads),
        items: buttons.slice(leads, -1),
        more: buttons.at(-1),
        sizes: null,
      });

      if (was) buttons.find(button => button.dataset.bar === was)?.focus({ preventScroll: true });
    }

    tabBarFit(bar);
  };

  el.addEventListener('click', event => {
    const button = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('.tbb'));

    if (!button) return;
    if (button === bar.more) return tabBarMenu(button, tabBarRows(bar), `bar:${who}`);
    const at = [...bar.lead, ...bar.items].indexOf(button);

    tabBarPress(bar, [...bar.spec.lead, ...bar.spec.items][at], button, event);
  });

  const sight = new ResizeObserver(() => tabBarFit(bar));

  box.append(el);
  set(given);
  sight.observe(el);

  document.fonts?.ready.then(() => {
    bar.sizes = null;
    tabBarFit(bar);
  }); // measured in another face till Inter is in

  return {
    el,
    set,
    close: () => {
      sight.disconnect();
      el.remove();
    },
  };
}
