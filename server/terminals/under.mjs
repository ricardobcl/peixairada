// The rows kept under a block of a reply, for what a press on it answers (2026-12-28). In a drawer Claude's terminal covers
// the transcript: the page lays the answer over it (public/js/chat/answers.js), on rows the board's plugin in that claude
// keeps in the message itself (lib/claude-mod/hooks/under.mjs). This stands between the two: which message, where in its
// words, how many rows. Nothing of the answer comes here, and what is kept goes with the page that asked.
const KEEPS_MAX = 20; // a drawer
const NR_MAX = 250; // what a row's mark can say (laid.mjs)
const ROWS_MAX = 200;
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

const within = (value, least, most) => Number.isInteger(value) && value >= least && value <= most;

const goodKeep = keep =>
  UUID.test(keep?.uuid) &&
  within(keep.nr, 1, NR_MAX) &&
  within(keep.rows, 1, ROWS_MAX) &&
  within(keep.wide, 10, 500) &&
  within(keep.size, 1, 1e7) &&
  within(keep.cut, 1, keep.size) &&
  /^#[\da-f]{6}$/.test(keep.ground);

/** All a page has under a drawer's messages, each time one changes. The last page that has any is the one drawn for. */
export function underTold(term, ws, said) {
  const keeps = (Array.isArray(said) ? said : [])
    .filter(goodKeep)
    .slice(-KEEPS_MAX)
    .map(({ uuid, nr, rows, wide, size, cut, ground }) => ({ uuid, nr, rows, wide, size, cut, ground }))
    .sort((left, right) => left.cut - right.cut);

  if (keeps.length) term.under = { ws, keeps };
  else if (term.under?.ws === ws) term.under = null;
}

/** For the plugin's news. */
export const underNews = term => term.under?.keeps || [];
