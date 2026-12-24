// ---- a window's lights in its top left corner (2026-11-27; one spot whatever is open since 2026-12-23) ------------------
// In the app's window the title bar shows nothing: it is clear over the page, and its three lights sit on the board's
// top row, as Chrome keeps them in its tab strip (mac/Sources/Lights.swift). The shell says whether they are on the page
// and how big, in this page's px (peixLights: in a window; null filled — the fill's come down with the menu bar — and in
// macOS's full screen, with its own bar); the page says where (`lights`), and it is always the same spot: over the rail's
// top and past it, level with the chat's toolbar. So every row that can stand there makes room, in one file (lights.css);
// a plugin's sheet by --lights-room. A press on the top row where nothing of the page's takes it is the title bar's
// (`bar`): a drag moves the window, a double-click does what macOS's title bar does. A browser has none of it.
const LIGHTS_AT = { x: 13, y: 29 }; // the first light's left, and the three's middle
const LIGHTS_UNDER = 4; // the room under them, before the list
const TOP_ROW = 51; // the top row's foot: the chat's toolbar's

window.peixLights = box => {
  const root = document.documentElement;

  state.lights = box && Number(box.w) > 0 ? { w: Number(box.w), h: Number(box.h) || 0, at: LIGHTS_AT } : null;
  root.toggleAttribute('data-lights', !!state.lights);
  if (!state.lights) return;
  root.style.setProperty('--lights-end', `${LIGHTS_AT.x + state.lights.w}px`);
  root.style.setProperty('--lights-foot', `${Math.ceil(LIGHTS_AT.y + state.lights.h / 2 + LIGHTS_UNDER)}px`);
  post({ type: 'lights', ...LIGHTS_AT });
};

// What takes a press of its own, or a menu's, a dialog's or the timeline's. The rest says so by its cursor.
const TAKES_PRESS =
  'a, button, input, select, textarea, label, summary, iframe, canvas, dialog, [popover], [contenteditable], [draggable="true"], [role="tablist"], [role="menu"], [role="listbox"], [role="separator"], #tline, .xterm';

/** Whether an element's own words are under a point. */
function onWords(el, left, top) {
  const range = document.createRange();

  return [...el.childNodes].some(node => {
    if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return false;
    range.selectNodeContents(node);

    return [...range.getClientRects()].some(
      box => left >= box.left && left <= box.right && top >= box.top && top <= box.bottom,
    );
  });
}

/** Whether a press is the title bar's: on the top row — in Space, its whole bar —, and on neither a control nor a word. */
function onBar(event) {
  const { target, clientX, clientY } = event;

  if (!state.lights || !(target instanceof Element)) return false;
  if (clientY > TOP_ROW && !target.closest('#space .sphd')) return false;
  if (target.closest(TAKES_PRESS)) return false;
  if (!['auto', 'default'].includes(getComputedStyle(target).cursor)) return false;

  const past = clientX - target.getBoundingClientRect().left - target.clientLeft;

  if (target.scrollHeight > target.clientHeight && target.clientWidth && past >= target.clientWidth) return false; // its scrollbar
  return !onWords(target, clientX, clientY);
}

document.addEventListener('mousedown', event => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !onBar(event)) return;
  event.preventDefault(); // no selection, no focus moved: the window's
  post({ type: 'bar', clicks: event.detail });
});
