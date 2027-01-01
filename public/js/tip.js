// A control's name under the pointer (2026-12-12, night; #tip): whatever carries a `title` — or a button with an
// `aria-label` and no words of its own — says it in the board's own box instead of the system's yellow one: the
// name, what it does on a second line (the title's part after its first dash), and its keys as keycaps (the title's
// last word, when it is a key: `· ⌘,`, `(⌥⌘K)`, `· esc`). The markup keeps writing `title`: it is taken off the
// element only while the pointer is on it (data-tip; the system's tooltip would come too) and given back as the
// pointer leaves, so whatever reads a title reads it. It waits TIP_IN the first time and comes at once while one was
// just up; a press, a key, a scroll put it away till the pointer leaves. A popover, so it stands over a modal dialog;
// in the app never over a pane's page, which would cover it (paneRects). peix.tip() says what it shows.
const TIP_LINKS = ':is(#log, #agv, .fvdoc) a[href]';
const TIP_AT = `[title], [data-tip], :is(button, [role="button"])[aria-label], ${TIP_LINKS}`; // a link says where it goes (click.js)
const TIP_IN = 450;
const TIP_WARM = 400;
const TIP_GAP = 7;
const TIP_NAME_MAX = 40;
const TIP_MODS = /^[\u2303\u2325\u21e7\u2318]+/u; // ⌃⌥⇧⌘, by number: lib/page-linux.mjs rewrites the glyphs

const TIP_NAMED = /^(?:(?:Ctrl|Alt|Shift)\+)+/;

// the key a title ends with: modifiers and a key after a dot, a comma, a dash or in brackets; a bare one after a dot or a dash
const TIP_KEYS =
  /\s*(?:[·,—]\s*|\()((?:[\u2303\u2325\u21e7\u2318]+|(?:(?:Ctrl|Alt|Shift)\+)+)(?:esc|space|tab|[^\s)]{1,3}))\)?$|\s*[·—]\s*(esc|tab|space|[⏎←→↑↓]|[A-Z])$/u;

const tip = {
  el: null,
  anchor: null,
  rect: null, // where it is said, when that is not the anchor's own box
  took: false,
  named: false,
  timer: 0,
  wentAt: 0,
  text: '',
  side: '',
  watch: null,
  tick: 0,
};

/** A title in its parts: `{name, more, keys}` — the keys one string per keycap. */
function tipParts(said) {
  const text = said.trim();
  const found = text.match(TIP_KEYS);
  const key = found ? found[1] || found[2] : '';
  const rest = found ? text.slice(0, found.index) : text;
  const mods = key.match(TIP_MODS)?.[0] || '';
  const named = key.match(TIP_NAMED)?.[0] || ''; // Linux's: Ctrl+Alt+

  const keys = named
    ? [...named.split('+').slice(0, -1), key.slice(named.length)]
    : key
      ? [...mods, key.slice(mods.length)].filter(Boolean)
      : [];

  const dash = rest.indexOf(' — ');

  if (dash > 0 && dash <= TIP_NAME_MAX) return { name: rest.slice(0, dash), more: rest.slice(dash + 3), keys };

  const line = rest.indexOf('\n');

  if (line > 0 && line <= TIP_NAME_MAX) return { name: rest.slice(0, line), more: rest.slice(line + 1), keys };
  return rest.length <= TIP_NAME_MAX ? { name: rest, more: '', keys } : { name: '', more: rest, keys };
}

/** What an element would say: its title (taken or not), else a wordless button's label. */
function tipSaid(el) {
  const said = el.dataset.tip ?? el.getAttribute('title');

  if (el.matches(TIP_LINKS)) return linkSaid(el, said);
  if (said !== null) return said;

  const label = el.getAttribute('aria-label') || '';

  return el.textContent.trim() ? '' : label;
}

/** The title off the element while the pointer is on it — the system's tooltip would come beside this one —, its name
 *  kept for a reader where the title was all it had. */
function tipTake(el) {
  const said = el.getAttribute('title');

  if (said === null) return;
  el.dataset.tip = said;
  el.removeAttribute('title');
  tip.took = true;

  if (!el.hasAttribute('aria-label') && !el.textContent.trim() && said) {
    el.setAttribute('aria-label', said);
    tip.named = true;
  }
}

function tipGive() {
  const el = tip.anchor;

  tip.watch?.disconnect();
  clearInterval(tip.tick);
  if (!el) return;

  if (tip.took && el.dataset.tip !== undefined) {
    if (!el.hasAttribute('title')) el.setAttribute('title', el.dataset.tip);
    delete el.dataset.tip;
  }

  if (tip.named) el.removeAttribute('aria-label');
  tip.anchor = tip.rect = null;
  tip.took = tip.named = false;
}

/** Where it stands: under the control (over it in the window's lower half, beside it on the rail), the first of
 *  those that is in the window and over no pane page. */
function tipPlace(el, anchor) {
  const box = tip.rect || anchor.getBoundingClientRect();
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const within = (value, room) => Math.max(6, Math.min(value, room - 6));
  const left = within(box.left + box.width / 2 - width / 2, innerWidth - width);
  const top = within(box.top + box.height / 2 - height / 2, innerHeight - height);

  const spots = {
    below: [left, box.bottom + TIP_GAP],
    above: [left, box.top - TIP_GAP - height],
    right: [box.right + TIP_GAP, top],
    left: [box.left - TIP_GAP - width, top],
  };

  const order = anchor.closest('#rail')
    ? ['right', 'below', 'above', 'left']
    : box.top > innerHeight / 2
      ? ['above', 'below', 'right', 'left']
      : ['below', 'above', 'right', 'left'];

  const fits = side =>
    spots[side][0] >= 6 &&
    spots[side][1] >= 6 &&
    spots[side][0] + width <= innerWidth - 6 &&
    spots[side][1] + height <= innerHeight - 6;

  const panes = paneRects();

  const clear = side =>
    !panes.some(
      pane =>
        pane.left < spots[side][0] + width &&
        spots[side][0] < pane.left + pane.width &&
        pane.top < spots[side][1] + height &&
        spots[side][1] < pane.top + pane.height,
    );

  const side = order.find(way => fits(way) && clear(way)) || order.find(fits) || order[0];

  tip.side = el.dataset.side = side;
  Object.assign(el.style, { left: `${Math.round(spots[side][0])}px`, top: `${Math.round(spots[side][1])}px` });
}

function tipShow() {
  const anchor = tip.anchor;

  clearTimeout(tip.timer);
  if (!anchor?.isConnected) return tipLeave();

  // its own panel is up and says it: a press redraws the status bar, and the new button under the pointer has no press to go by
  if (anchor.matches('[aria-haspopup][aria-expanded="true"]')) return tipHide();

  const said = tipSaid(anchor);

  if (!said.trim()) return tipHide();

  const el = (tip.el ||= Object.assign(document.createElement('div'), {
    id: 'tip',
    role: 'tooltip',
    popover: 'manual',
  }));

  if (!el.isConnected) document.body.append(el);

  const parts = tipParts(said);

  const html = `${parts.name || parts.keys.length ? `<div class="tn">${parts.name ? `<span>${esc(parts.name)}</span>` : ''}${parts.keys.length ? `<span class="tk">${parts.keys.map(key => `<kbd>${esc(key)}</kbd>`).join('')}</span>` : ''}</div>` : ''}${parts.more ? `<div class="td">${esc(parts.more)}</div>` : ''}`;

  if (el._drawn !== html) el.innerHTML = el._drawn = html;
  tip.text = said;

  // shown again, so it is the top layer's last: a dialog opened since would be over it
  if (el.matches(':popover-open')) el.hidePopover();
  el.classList.toggle('warm', Date.now() - tip.wentAt < TIP_WARM);
  el.showPopover();
  tipPlace(el, anchor);
}

function tipHide() {
  clearTimeout(tip.timer);

  if (tip.el?.matches(':popover-open')) {
    tip.el.hidePopover();
    tip.wentAt = Date.now();
  }
}

/** Words of a place that is no element: a link on a terminal, over `el`, at `rect`. */
function tipAt(el, rect, said) {
  if (!said || !HTMLElement.prototype.showPopover) return;
  tipLeave();
  el.dataset.tip = said;
  Object.assign(tip, { anchor: el, rect });
  tip.timer = setTimeout(tipShow, TIP_IN);
}

function tipOff() {
  if (!tip.rect) return;
  delete tip.anchor?.dataset.tip;
  tipLeave();
}

function tipLeave() {
  tipHide();
  tipGive();
}

function tipOver(event) {
  if (event.pointerType === 'touch' || !HTMLElement.prototype.showPopover) return;

  const anchor = event.target.closest?.(TIP_AT);

  if (anchor === tip.anchor) return;

  const warm = tip.el?.matches(':popover-open') || Date.now() - tip.wentAt < TIP_WARM;

  tipLeave();
  if (!anchor || event.buttons) return;
  tip.anchor = anchor;
  tipTake(anchor);

  // a title written while the pointer is on it (a redraw's, "Link copied") is taken too, and said when it is news
  tip.watch ||= new MutationObserver(() => {
    const el = tip.anchor;

    if (!el?.hasAttribute('title')) return;
    tipTake(el);
    if (el.dataset.tip !== tip.text) tipShow();
  });

  tip.watch.observe(anchor, { attributes: true, attributeFilter: ['title'] });

  // the control redrawn or gone from under a pointer at rest: no pointer event says so
  tip.tick = setInterval(() => {
    if (!tip.anchor?.isConnected || !tip.anchor.matches(':hover')) tipLeave();
  }, 500);

  if (warm) tipShow();
  else tip.timer = setTimeout(tipShow, TIP_IN);
}

document.addEventListener('pointerover', tipOver, { passive: true });
document.documentElement.addEventListener('pointerleave', tipLeave, { passive: true });

for (const kind of ['pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(kind, tipHide, { capture: true, passive: true });
}

document.addEventListener('scroll', tipHide, { capture: true, passive: true });
window.addEventListener('blur', tipLeave);
