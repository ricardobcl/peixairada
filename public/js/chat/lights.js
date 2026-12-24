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

// The row's bare parts: the frame's ground, the list's and Space's empty top, the list bar's and the toolbar's own
// ground. A press on any of them within the row, and on nothing of the page's, is the title bar's.
const BAR_BARE =
  '#main, #sessions, #gbar, #gbar > .grow, #chat, #shead, #shead > h2, #space, #space .sphd, #space .sphd > h1';

document.addEventListener('mousedown', event => {
  const target = event.target;

  if (!state.lights || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.clientY > TOP_ROW || !(target instanceof Element)) return;
  if (target !== document.documentElement && target !== document.body && !target.matches(BAR_BARE)) return;
  event.preventDefault(); // no selection, no focus moved: the window's
  post({ type: 'bar', clicks: event.detail });
});
