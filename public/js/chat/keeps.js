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

/** The second line: what wakes it, or why nothing does. */
function keepWakes(session, keep, asked) {
  if (keep.looking) return `Looking now: ${keep.looking}`;
  if (keep.hold) return `Won’t look by itself: ${keep.hold}`;
  if (keep.due) return 'It moved. Looks in a moment';
  const since = keepSinceSaid(session, keep);

  if (since) return since;
  if (asked) return 'It still wakes when another PR moves. The question waits for you.';
  const [next, free] = keepNext(keep);

  return `${next}${free ? `${next.endsWith('.') ? '' : '.'} No tokens in between.` : ''}`;
}

/** What wakes it next, and whether waiting for that costs nothing. @returns {[string, boolean?]} */
function keepNext(keep) {
  const moves = keep.of === 1 ? `${keep.what} moves` : 'one of them moves';

  if (keep.loop) return keep.clock ? [`Wakes ${wakeWhen(keep.clock)}`, true] : ['Its loop is off.'];

  if (keep.clock) {
    const wakes = `Its own clock wakes it ${wakeWhen(keep.clock)}`;

    return [keep.of ? `${wakes}, and the board when ${moves}` : wakes];
  }

  if (!keep.of) {
    return keep.whole ? ['Wakes when a PR opens there', true] : ['Nothing of its PRs is open now.'];
  }

  if (keep.watch) return [`Its own watch wakes it when ${moves}, and the board if that misses one`];
  return [`Wakes when ${moves}${keep.whole ? ', or a new one opens' : ''}`, true];
}

const keepStopBtn = () =>
  footBtn('keepstop', 'Stop', { tip: 'It keeps going no more. Say “continue”, and it goes on' });

const keepMayHtml = keep =>
  `<label class="kmay"><span class="vh">What it may do by itself</span><select id="keepMay" title="What it may do by itself, with nobody here">${KEEP_MAY.map(([may, words]) => `<option value="${may}"${may === keep.may ? ' selected' : ''}>${words}</option>`).join('')}</select></label>`;

/** The first line, when nothing else has it. A loop's chat has no level: it only says. */
const keepRowHtml = keep =>
  `<span class="t" role="status"><b>Keeps going</b><span title="${esc(keep.what)}">${esc(keep.what)}</span></span>${keep.loop ? '' : keepMayHtml(keep)}<span class="knever" title="${keep.ungated ? 'Its Claude was started before the board could refuse it: it is only told so, till the chat is opened anew' : 'Refused by the board, whatever it is told'}">${keep.ungated ? 'told never to merge' : 'never merges'}</span>${keepStopBtn()}`;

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

// ---- since you were here, and the rounds that found nothing ----
// What its rounds came to since you last had the chat open, counted, in the second line till you say something there; and
// in the transcript the rounds with nothing for you, each run of them one line that a press opens. The newest stays.
const keepSince = new Map(); // chat → when you last had it open, as it was opened now
const keepOpened = new Set(); // the runs of quiet rounds you opened, by the first one's end

/** Before the chat is marked seen: what came since is counted from here. */
function keepLeftAt(session) {
  if (session?.keep?.on && session.id !== state.current && session.seenAt) keepSince.set(session.id, session.seenAt);
}

/** "Since Friday 18:46: 14 rounds, approved a#1 and 2 more, 10 with nothing for you. Nothing waits on you.", or ''. */
function keepSinceSaid(session, keep) {
  const since = keepSince.get(session.id);

  if (!since || session.lastUserAt > since) return '';
  const rounds = keep.rounds.filter(round => round.end > since);

  if (!rounds.length) return '';
  const all = kind => [...new Set(rounds.flatMap(round => round.did?.[kind] || []))];
  const quiet = rounds.filter(round => round.out === 'quiet').length;
  const count = `${rounds.length}${rounds.length === keep.rounds.length && rounds.length >= 40 ? ' or more' : ''} round${rounds.length === 1 ? '' : 's'}`;

  const said = [
    count,
    all('approved').length && `approved ${keepNames(all('approved'))}`,
    all('changes').length && `asked for changes on ${keepNames(all('changes'))}`,
    quiet && (quiet === rounds.length ? 'nothing for you' : `${quiet} with nothing for you`),
  ].filter(Boolean);

  return `Since ${new Date(since).toDateString() === new Date().toDateString() ? '' : `${dayOf(since)} `}${hhmm(since)}: ${said.join(', ')}. ${session.closing ? 'Its question waits on you.' : 'Nothing waits on you.'}`;
}

/** The transcript's rounds that found nothing, folded: hidden where they stand, each run under a line of its own. */
function foldRounds() {
  const log = $('#log');
  const rounds = state.sessions.get(state.current)?.keep?.rounds || [];
  const quiet = rounds.slice(0, -1).filter(round => round.out === 'quiet');
  const key = [log.dataset.sid, logFrom(), state.entries.length, quiet.at(-1)?.end, quiet.length].join('|');

  if (foldRounds.drawn === key && foldRounds.first === log.firstElementChild) return;
  for (const line of log.querySelectorAll(':scope > .qrounds')) line.remove();
  let round = null; // the quiet one the row in hand is of
  let line = null; // the line its run is under
  let count = 0;

  const say = () => {
    if (line) line.textContent = `${count} round${count === 1 ? '' : 's'} with nothing for you`;
    line = null;
    count = 0;
  };

  for (const row of [...log.children]) {
    const { ts } = /** @type {HTMLElement} */ (row).dataset;

    // a row with no time of its own (a run of tool calls) is of the round it stands in
    const of = row.matches('.sysline.day, .slklast, .peerq, .presence, .lognew')
      ? null
      : ts
        ? quiet.find(one => one.at <= ts && ts <= one.end) || null
        : round;

    if (of && !line) {
      line = html2el(`<button type="button" class="sysline qrounds" data-q="${esc(of.end)}"></button>`);
      row.before(line);
    }

    if (of && of !== round) count++;
    if (!of) say();
    row.classList.toggle('qr', !!of);
    if (of) row.classList.toggle('qropen', keepOpened.has(line.dataset.q));
    if (line) line.setAttribute('aria-expanded', String(keepOpened.has(line.dataset.q)));
    round = of;
  }

  say();
  foldRounds.drawn = key;
  foldRounds.first = log.firstElementChild;
}

foldRounds.drawn = '';
foldRounds.first = /** @type {Element | null} */ (null);

/** A message gone to that is folded away: its run opened. */
function keepUnfold(message) {
  if (!message.matches('.qr')) return;
  let line = message;

  while (line && !line.matches('.qrounds')) line = line.previousElementSibling;
  if (!line) return;
  keepOpened.add(line.dataset.q);
  foldRounds.drawn = '';
  foldRounds();
}

$('#log').addEventListener('click', event => {
  const line = /** @type {Element} */ (event.target).closest('.qrounds');

  if (!line) return;
  const { q: run } = /** @type {HTMLElement} */ (line).dataset;

  if (!keepOpened.delete(run)) keepOpened.add(run);
  foldRounds.drawn = '';
  foldRounds();
});

const KEEP_MARKS = 12;
const KEEP_OUT = { did: 'did something', quiet: 'found nothing', ask: 'asked you' };

/** Its last rounds, a mark each: it did something, found nothing, or asked you. */
function keepMarks({ rounds }) {
  const last = rounds.slice(-KEEP_MARKS);

  const said = Object.keys(KEEP_OUT)
    .map(out => [last.filter(round => round.out === out).length, KEEP_OUT[out]])
    .filter(([count]) => count)
    .map(([count, words]) => `${count} ${words}`)
    .join(', ');

  return last.length
    ? `<span class="kmarks" title="${esc(`Its last rounds: ${said}`)}">${last.map(round => `<i class="${round.out}"></i>`).join('')}<span class="vh">. Its last rounds: ${esc(said)}</span></span>`
    : '';
}

/** On its card with the list narrowed to them (FILTERS.keeps): what it keeps at, and what wakes it next. */
function keptMoreHtml(session) {
  const { keep } = session;

  if (!keep?.on || listFilter() !== FILTERS.keeps) return '';

  const next = keep.looking
    ? 'At it now'
    : keep.hold
      ? `Held: ${keep.hold}`
      : keep.due
        ? 'It moved: looks in a moment'
        : keepNext(keep)[0];

  return `<div class="kmore"><b title="${esc(keep.what)}">${esc(keep.what)}</b><span title="${esc(next)}">${ticks(esc(next))}</span></div>`;
}

/** On its card: that it keeps going, and what it did last. */
function keptHtml(session) {
  const { keep } = session;

  if (!keep?.on || (session.done && listFilter() !== FILTERS.keeps)) return '';

  return `<div class="state kept" title="${esc(`Keeps going: ${keep.what}`)}">${LP_GLYPH.loop}<span class="vh">Keeps going: ${esc(keep.what)}. Last: </span><span class="q">${esc(keep.looking ? `looking: ${keep.looking}` : keepLast(keep))}</span>${keepMarks(keep)}</div>`;
}
