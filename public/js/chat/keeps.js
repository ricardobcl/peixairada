// ---- a chat that keeps going (2026-12-27, server/keep/keeps.mjs) --------------------------------------------------------
// Two lines at its foot (foot.js has the row): what it keeps at, what it may do by itself, Stop; and under it what wakes
// it, or what stands in the way. A question of its own takes the first line and leaves the second, which has Stop then: it
// goes on meanwhile. On its card, a line of what it did last. There is nothing to fill in: your words began it.
const KEEP_MAY = [
  ['ask', 'asks before it posts'],
  ['post', 'posts, but asks before it approves'],
  ['all', 'posts and approves'],
];

/** What it did last that was more than nothing, in words. */
function keepLast(keep) {
  const last = keep.rounds.findLast(round => round.out !== 'quiet');

  if (!last) return keep.rounds.length ? 'nothing new yet' : 'nothing has moved yet';
  if (last.out === 'ask') return 'asked you';
  const { approved = [], changes = [], said = 0 } = last.did || {};

  return (
    [
      approved.length && `approved ${keepNames(approved)}`,
      changes.length && `asked for changes on ${keepNames(changes)}`,
      !approved.length && !changes.length && said && `wrote ${said} comment${said === 1 ? '' : 's'}`,
    ]
      .filter(Boolean)
      .join(', ') || 'found something'
  );
}

/** "a#1", "a#1 and a#2", "a#1 and 3 more". */
const keepNames = labels => (labels.length < 3 ? labels.join(' and ') : `${labels[0]} and ${labels.length - 1} more`);

const keepClock = time => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The second line: what wakes it, or why nothing does. */
function keepWakes(session, keep, asked) {
  if (keep.looking) return `Looking now: ${keep.looking}`;
  if (keep.hold) return `Won’t look by itself: ${keep.hold}`;
  if (keep.due) return 'It moved. Looks in a moment';
  if (asked) return 'It still wakes when another PR moves. The question waits for you.';
  const moves = keep.of === 1 ? `${keep.what} moves` : 'one of them moves';

  if (keep.clock) {
    const wakes = `Its own clock wakes it at ${keepClock(keep.clock)}`;

    return keep.of ? `${wakes}, and the board when ${moves}` : wakes;
  }

  if (!keep.of) {
    return keep.whole ? 'Wakes when a PR opens there. No tokens in between.' : 'Nothing of its PRs is open now.';
  }

  if (keep.watch) return `Its own watch wakes it when ${moves}, and the board if that misses one`;
  return `Wakes when ${moves}${keep.whole ? ', or a new one opens' : ''}. No tokens in between.`;
}

const keepStopBtn = () =>
  footBtn('keepstop', 'Stop', { tip: 'It keeps going no more. Say “continue”, and it goes on' });

/** The first line, when nothing else has it. */
const keepRowHtml = keep =>
  `<span class="t" role="status"><b>Keeps going</b><span title="${esc(keep.what)}">${esc(keep.what)}</span></span><label class="kmay"><span class="vh">What it may do by itself</span><select id="keepMay" title="What it may do by itself, with nobody here">${KEEP_MAY.map(([may, words]) => `<option value="${may}"${may === keep.may ? ' selected' : ''}>${words}</option>`).join('')}</select></label><span class="knever" title="${keep.ungated ? 'Its Claude was started before the board could refuse it: it is only told so, till the chat is opened anew' : 'Refused by the board, whatever it is told'}">${keep.ungated ? 'told never to merge' : 'never merges'}</span>${keepStopBtn()}`;

/** The second line. `own`: the first is something else's, so Stop stands here. */
const keepUnderHtml = (session, keep, own) =>
  `<span class="kunder"><span class="kw">${ticks(esc(keepWakes(session, keep, own && !!session.closing)))}</span>${own ? keepStopBtn() : ''}</span>`;

/** Stopped, till you say something else there: how it goes on. */
const keepOffHtml = () =>
  `<span class="t" role="status"><b>Stopped</b><span>Say “continue” and it goes on, with all it knows.</span></span>${footBtn('keepgo', 'Continue', { tip: 'It keeps going: what moved meanwhile is one look' })}`;

const keepOffShown = session =>
  !!session?.keep && !session.keep.on && !(Date.parse(session.lastUserAt) > Date.parse(session.keep.off) + 1000);

/** On, off, or what it may do alone. */
async function setKeep(session, body, el) {
  try {
    const { keep, untold } = await api('POST', `/api/sessions/${session.id}/keep`, body);

    session.keep = keep;
    if (untold) note(el, `Stopped here. What its Claude set to wake it was not told: ${untold}`, true);
  } catch (error) {
    note(el, error.message, true);
  }

  $('#waitline')._drawn = null;
  renderFoot(state.sessions.get(state.current));
  renderBoard();
}

$('#waitline').addEventListener('change', event => {
  const session = state.sessions.get(state.current);

  if (event.target.id !== 'keepMay' || !session) return;
  event.target.blur();
  void setKeep(session, { may: event.target.value }, event.target);
});

/** On its card: that it keeps going, and what it did last. */
function keptHtml(session) {
  const { keep } = session;

  if (!keep?.on || session.done) return '';

  return `<div class="state kept" title="${esc(`Keeps going: ${keep.what}`)}">${LP_GLYPH.loop}<span class="vh">Keeps going: ${esc(keep.what)}. Last: </span><span class="q">${esc(keep.looking ? `looking: ${keep.looking}` : keepLast(keep))}</span></div>`;
}
