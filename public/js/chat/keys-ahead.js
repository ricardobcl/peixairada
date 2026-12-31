// ---- the first keys of a new chat (2026-12-31) --------------------------------------------------------------------------
// Its terminal comes once its folder was asked how it starts claude and the server has started it: a tenth of a second
// after the press, or more. The chat you leave had the keys till then, so the first letters stood in its prompt, or
// answered what it asked. They are the new chat's: kept from the press, and typed as its socket opens, before the keys
// that come after. If it does not start they are said.
let ahead = null; // { from, id, keys }: the chat left, the new terminal once there is one, each key as it came

function aheadOf(from = state.current) {
  if (!ahead || ahead.id || ahead.from !== from) ahead = { from, id: null, keys: [] };
}

/** Whether what a terminal was given is kept for the new chat. What a terminal says by itself stays its own. */
function aheadHolds(tm, data) {
  if (!ahead || (ahead.id ? tm.id !== ahead.id : state.current !== ahead.from)) return false;
  if (!data.replace(SAYS_ITSELF, '')) return false;
  ahead.keys.push(data);
  return true;
}

// a letter with the keys on no terminal: none was open, or the picker still has them, its choice made
addEventListener(
  'keydown',
  event => {
    if (!ahead || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!ahead.id && state.current !== ahead.from) return;
    const at = document.activeElement;
    const key = event.key === 'Backspace' ? '\x7f' : event.key;

    if (key.length !== 1 || at?.closest('.xterm') || (boxKeeps(at) && !(pick.cloning && at === $('#pickq')))) return;
    event.preventDefault();
    event.stopPropagation();
    ahead.keys.push(key);
  },
  true,
);

/** The new chat's socket is open. */
function aheadTyped(tm) {
  if (!ahead || ahead.id !== tm.id) return;
  const { keys } = ahead;

  ahead = null;
  for (const key of keys) termSend(tm, key);
}

/** No new chat to type them into, or not for minutes: the words, for what says so. */
function aheadLost() {
  const keys = ahead?.keys || [];

  ahead = null;
  return keys.length ? ` Not typed: ${keptShort(keys, false, 200)}` : '';
}
