// ---- a window's lights on the board's own top row (2026-11-27) ----------------------------------------------------------
// In the app's window the title bar shows nothing: it is clear over the page, and its three lights sit on the board's
// top row, as Chrome keeps them in its tab strip (mac/Sources/Lights.swift). The shell says whether they are on the page
// and how big, in this page's px (peixLights: in a window; null filled — the fill's come down with the menu bar — and in
// macOS's full screen, with its own bar); the page says where — the first one's left, the three's middle, level with the
// chat's toolbar (`lights`) — and what lies there makes room, no more than it must: the list starts under them, its
// project's tab moved along beside them (#sessions.lpad); the list hidden, the toolbar's own left (#chat.lpad); Space in
// the list's place, its bar's (#space.lpad). A press on that row where nothing of the page's takes it is the title bar's
// (`bar`): a drag moves the window, a double-click does what macOS's title bar does. A browser has none of it.
const LIGHTS_IN = 13; // the first light's left, from the edge of what holds them
const LIGHTS_GAP = 12; // the room past the last
const LIGHTS_UNDER = 4; // …and under them, before the list

window.peixLights = box => {
  state.lights = box && Number(box.w) > 0 ? { w: Number(box.w), h: Number(box.h) || 0 } : null;
  document.documentElement.toggleAttribute('data-lights', !!state.lights);
  layoutLights();
};

/** The toolbar's own row's middle: its box less its border and padding (the notch lowers it by its top padding). */
function rowMiddle(el) {
  const rect = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const above = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
  const below = (parseFloat(cs.borderBottomWidth) || 0) + (parseFloat(cs.paddingBottom) || 0);

  return { rect, mid: rect.top + (above + rect.height - below) / 2 };
}

/** Where the lights go and the room for them, as the board stands: every read, then every write. */
function layoutLights() {
  const lights = state.lights;
  const main = $('#main');
  const list = $('#sessions');
  const chat = $('#chat');
  const space = $('#space');

  const where = !lights
    ? null
    : main.classList.contains('space')
      ? 'space'
      : main.classList.contains('lhide')
        ? 'head'
        : 'list';

  const head = where ? rowMiddle($('#shead')) : null;
  const sphd = where === 'space' ? space.querySelector('.sphd') : null;
  const title = sphd ? rowMiddle(sphd.querySelector('h1') || sphd) : null;
  const holder = where === 'space' ? sphd.getBoundingClientRect() : where === 'head' ? head.rect : null;

  let at = null;

  if (where) {
    const left = (holder ? holder.left : 0) + LIGHTS_IN;
    const mid = title ? title.mid : head.rect.height ? head.mid : 29.5;
    const row = where === 'space' ? holder.bottom : head.rect.bottom;

    at = {
      x: Math.round(left * 4) / 4,
      y: Math.round(mid * 4) / 4,
      row,
      room: LIGHTS_IN + lights.w + LIGHTS_GAP,
      under: Math.ceil(mid + lights.h / 2 + LIGHTS_UNDER),
    };
  }

  list.classList.toggle('lpad', where === 'list');
  chat.classList.toggle('lpad', where === 'head');
  space.classList.toggle('lpad', where === 'space');

  if (at) {
    const el = { list, head: chat, space }[where];

    el.style.setProperty('--lights-room', `${at.room}px`);
    if (where === 'list') el.style.setProperty('--lights-row', `${at.under}px`); // the project's tab, when shown, is taller
  }

  const was = layoutLights.at;

  layoutLights.at = at;
  if (at && (!was || was.x !== at.x || was.y !== at.y)) post({ type: 'lights', x: at.x, y: at.y });
}

new ResizeObserver(() => layoutLights()).observe($('#shead')); // the list hidden or shown, Space, the notch: the toolbar moves

// The row's bare parts: the frame's ground, the list's and Space's empty top, the list bar's, the toolbar's and the
// project tab's own ground. A press on any of them within the row, and on nothing of the page's, is the title bar's.
const BAR_BARE =
  '#main, #sessions, #gbar, #gbar > .grow, #stitle, #chat, #shead, #shead > h2, #space, #space .sphd, #space .sphd > h1';

document.addEventListener('mousedown', event => {
  const at = layoutLights.at;
  const target = event.target;

  if (!at || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.clientY > at.row || !(target instanceof Element)) return;
  if (target !== document.documentElement && target !== document.body && !target.matches(BAR_BARE)) return;
  event.preventDefault(); // no selection, no focus moved: the window's
  post({ type: 'bar', clicks: event.detail });
});
