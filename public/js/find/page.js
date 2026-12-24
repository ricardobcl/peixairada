// ---- find on a page in the pane (2026-12-21) --------------------------------------------------------------------------
// A page of the web is a native view, so ⌘F over one is the app's: a bar of its own (mac/Sources/FindBar.swift), in this
// box's place and dress, on the board's one word. The app asks for both as it comes up, and says each word typed in it.
/** A token's colour as the app takes it: red, green, blue and alpha, 0 to 255, whatever it was written as. */
function tokenRgba(names, where = document.body) {
  const probe = document.createElement('i');
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

  where.append(probe);

  const read = names.map(name => {
    probe.style.color = `var(${name})`;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = getComputedStyle(probe).color;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  });

  probe.remove();
  return read;
}

/** The app's bar comes up: the box here goes, one at a time. The word, and the box's look: what is behind it, its edge,
 * its ink, the quieter one, a miss's. */
window.peixFindBar = () => {
  findShut({ keys: false });

  const [raise, edge, ink, muted, miss] = tokenRgba(['--g-raise', '--g-edge', '--ink', '--muted', '--needs']);

  return { word: find.word, dark: document.documentElement.dataset.theme === 'dark', raise, edge, ink, muted, miss };
};

window.peixFindWord = word => {
  find.word = String(word);
};
