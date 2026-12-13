// ---- the drawers drawn on the GPU (2026-12-12): Settings › Terminal › Draw on the GPU, on at first (2026-12-13) -----
// xterm's own renderer writes each row into the page as text, which WebKit lays out anew at every repaint — 10 ms of a
// frame for a full screen while Claude streams, against 2 with its WebGL addon. What that costs: some 40 MB more a
// terminal, a cell cut to whole device pixels, so another number of columns, and no text of it in the page (screenRows).
// For the column's terminals alone, never the tiles' small pictures (mountMini): WebKit keeps 16 WebGL contexts a page
// and, past them, takes back for good the one that drew longest ago. So at most GPU_MAX of them, the rest drawn as
// before; and a terminal keeps its own as long as the page, since one let go counts until the garbage is collected.
const GPU_MAX = 8;
const gpu = { here: /** @type {boolean | null} */ (null), lost: false };

/** Whether this browser has WebGL 2: asked once, of a canvas of its own — the addon that finds none leaves its
 *  listeners on the terminal behind. */
const gpuHere = () => (gpu.here ??= !!document.createElement('canvas').getContext('webgl2'));

/** A canvas given a new size is empty, and xterm draws it on the next frame: in a body's own ResizeObserver, which runs
 *  after this frame's callbacks, that is one empty frame on the screen. So the draw it has asked for is done at once (and
 *  as a drawer's held frames go, holdFrames) — never while they are held, its renderer still the old size; nor by an
 *  xterm whose insides are not these, which draws on its next frame as before. */
const drawNow = xt => {
  const renders = xt._core?._renderService;
  const draw = renders?._renderDebouncer?._innerRefresh;

  if (renders?._isPaused === false && typeof draw === 'function') draw.call(renders._renderDebouncer);
};

/** A drawer drawn as the setting says. Its cells change size with its renderer: whoever calls refits it. */
function wearGpu(tm) {
  const on = !!prefs.termGpu && !tm.gpuLost && gpuHere();

  if (!tm.xt || on === !!tm.gpu) return;

  if (!on) {
    tm.gpuSized.dispose();
    tm.gpu.dispose(); // xterm draws as text again, with a renderer of its own making
    tm.gpu = tm.gpuSized = null;
    return exactGlyphs(tm.xt);
  }

  if (terms.filter(other => other.gpu).length >= GPU_MAX) return;
  const addon = new WebglAddon.WebglAddon();

  // The context taken away, and not given back in 3 s (the addon waits for that itself): as text, until the page loads
  // again or the switch is turned. Tried again at once, it would take another's.
  addon.onContextLoss(() => {
    tm.gpuLost = gpu.lost = true;
    wearGpu(tm);
    fitTerm(tm);
    termGpuSay();
  });

  try {
    tm.xt.loadAddon(addon);
    tm.gpu = addon;
    tm.gpuSized = tm.xt.onResize(() => drawNow(tm.xt)); // after xterm's own, which sizes the canvas
  } catch (error) {
    tm.gpuLost = gpu.lost = true; // a context it could not set up: the renderer it had stays
    console.warn(`a drawer on the GPU: ${error.message}`);
  }
}

function termGpuSay() {
  const here = !prefs.termGpu || gpuHere();

  $('#termGpuSay').textContent = !here
    ? 'This browser has no WebGL 2 — the drawers are drawn as text'
    : prefs.termGpu && gpu.lost
      ? 'The GPU let one go — that drawer is drawn as text until the board is opened again'
      : 'On at first: lighter on the Mac while Claude writes, and its boxes join up. Off for a font with no file in the Fonts folders (the GPU draws a stand-in, its icons blank), for some 40 MB less a terminal, or if a drawer tears';
}

$('#termGpu').addEventListener('change', event => {
  prefs.termGpu = event.target.checked;
  savePrefs();
  gpu.lost = false;

  for (const tm of terms) {
    tm.gpuLost = false;
    wearGpu(tm);
    fitTerm(tm);
  }

  termGpuSay();
});

$('#termGpu').checked = !!prefs.termGpu;
termGpuSay();
