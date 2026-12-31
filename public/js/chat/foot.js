// ---- the open chat's foot (2026-12-24, server/foot.mjs) ------------------------------------------------------------------
// One row under the chat, over the resume bar, and one thing in it at a time: its reply cut off, and when it goes on; the
// standing yes about to answer its last one; the question that ended on, with Yes, the longer yes you usually give (`more`), Always… and Not now; for a heavy
// chat, what makes it lighter; a schedule of its from before the board kept them; else what it keeps at (keeps.js, a second line of its own), on whom it waits (waitline.js),
// or that a launcher started its Claude without the board's gate. An answer is typed into the chat as you would type
// it, for the reply you read alone. Not now leaves it for this page's life, a question in the sitting too.
//   · The row stands through the turn an answer begins, saying what you said, so the drawer over it is resized when a
//     question first comes and not at every answer.
const foot = {
  row: '', // the chat whose question has the row, through the turn that answers it
  going: null, // an answer on its way: { id, at, words }, and `till` for a /compact, which may leave no word of yours
  wrong: new Map(), // chat → why its answer did not go
  light: new Map(), // chat → the tokens it held as you put its offer aside
  bare: new Set(), // the drawers without the board's gate you were told of
};

const COMPACT_MS = 5 * 60_000; // a compaction that takes longer did not happen
const LIGHT_MORE = 100_000; // tokens more, before a heavy chat put aside says so again

const footMark = session => String(Date.parse(session.lastReplyAt));

/** The question at a chat's foot, unless you left it. */
const footAsk = session =>
  (session.foot?.ask && sit.left.get(`chat:${session.id}`) !== footMark(session) && session.foot.ask) || null;

/** What you said to it, while Claude is at it: null when the row is not a question's. */
function footAnswered(session) {
  const { going } = foot;
  const busy = (session.status === 'working' || session.status === 'needs-input') && !session.closing; // its agents alone at work: what it asked stands

  if (going?.id === session.id) {
    const over = going.till && ((!busy && !session.foot?.heavy?.tokens) || Date.now() > going.till); // compacted, or it never was

    if (going.at === session.lastReplyAt && !(session.lastUserAt > going.at) && !over) return going.words;
    foot.going = null;
  }

  return busy && foot.row === session.id ? session.saidForYou || session.lastPrompt || '' : null;
}

const footBtn = (act, words, { main = false, tip = '' } = {}) =>
  `<button type="button" class="btn${main ? ' main' : ''}" data-foot="${act}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(words)}</button>`;

const sentence = words => `${words[0].toUpperCase()}${words.slice(1)}`;

function footAskHtml(session, ask) {
  const wrong = foot.wrong.get(session.id);

  return `<span class="t" role="status"><b>It asks you</b> <span${wrong ? ' class="no"' : ''} title="${esc(session.closing)}">${wrong ? esc(wrong) : ticks(esc(session.closing))}</span></span>${footBtn('yes', 'Yes', { main: true, tip: 'Types “yes” into the chat' })}${ask.more ? footBtn('more', sentence(ask.more), { tip: `Types “${ask.more}”, as you often do` }) : ''}${ask.always ? footBtn('always', 'Always…', { tip: 'Let ones like this be answered for you' }) : ''}${footBtn('left', 'Not now')}`;
}

/** Always… unfolded: the sentence, and its two buttons (loops/outbox.js). */
const footAlwaysHtml = ask =>
  `${alwaysHtml(ask.always)}${footBtn('alwaysyes', 'Always, and yes to this one', { main: true })}${footBtn('alwaysno', 'Back')}`;

/** What a heavy chat's foot offers, unless you put it aside and it has not grown much since. */
function footHeavy(session) {
  const heavy = session.foot?.heavy;
  const aside = foot.light.get(session.id);

  return heavy && !(!heavy.wrong && aside <= heavy.tokens && heavy.tokens < aside + LIGHT_MORE) ? heavy : null;
}

/** A heavy chat: how much each turn reads again, and what makes it less (server/heavy.mjs). */
function footHeavyHtml(session, { tokens, pr, wrong: undone }) {
  const wrong = foot.wrong.get(session.id) || (undone && `The review was not asked for: ${undone}`);
  const review = pr && `Review ${pr.label} in a sub-agent`;

  return `<span class="t" role="status"><b>${tokens ? `${Math.round(tokens / 1000)}k tokens here` : 'Compacted'}</b> <span${wrong ? ' class="no"' : ''}>${wrong ? esc(wrong) : 'Every turn reads them all again'}</span></span>${tokens ? footBtn('compact', 'Compact', { tip: 'Types /compact into the chat' }) : ''}${pr ? footBtn('review', review, { tip: 'Types it into the chat: a sub-agent that starts fresh, given the PR and none of this' }) : ''}${tokens && pr ? footBtn('both', 'Both', { tip: 'Compacts, then asks for the review' }) : ''}${tokens && trialOn('goals') && !goalsIn.has(session.id) ? footBtn('goal', 'Make it a goal', { tip: 'Its Claude lays out what is still open as parts, each a chat that starts light; you read the plan first' }) : ''}${tokens && goalHeld(session.id) ? footBtn('clear', 'Clear it', { tip: 'Types /clear: it goes on from the goal’s sheet, its past left behind' }) : ''}${footBtn('light', 'Not now')}`;
}

const CUT = {
  slept: ['The Mac slept in the middle of the reply', 'it goes on once you are back'],
  lost: ['The connection dropped in the middle of the reply', 'it goes on once that is back'],
};

/** A reply cut off (server/pickup.mjs): when it goes on by itself, what it waits for, or yours to go on with. */
function footCutHtml(session, { why, waits, goes }) {
  const wrong = foot.wrong.get(session.id);
  const [what, once] = CUT[why];

  return `<span class="t" role="status"><b>${goes ? `Goes on <span class="outgo" data-goes="${esc(goes)}" data-own></span>` : 'Cut off'}</b> <span${wrong ? ' class="no"' : ''}>${wrong ? esc(wrong) : `${what}${waits && !goes ? `: ${once}` : ''}`}</span></span>${footBtn('go', waits ? 'Go on now' : 'Go on', { main: !waits, tip: 'Types “continue” into the chat' })}${footBtn('cut', 'Not now')}`;
}

/** A launcher that starts claude its own way (server/terminals/launchers.mjs): what the board holds elsewhere runs here. */
const footBareHtml = ({ task }) =>
  `<span class="t" role="status"><b>The board’s gate is not in this chat</b> <span title="${esc(`Its Taskfile does not hand on what the board gives: {{.CLI_ARGS}} after claude, in task ${task}, would`)}">${esc(`kubectl runs unasked: task ${task} starts Claude without it`)}</span></span>${footBtn('bare', 'OK')}`;

/** A schedule from before the board kept them, gone with its Claude: the board's from now on, or let go
 *  (server/wakes-kept.mjs). */
function footOldWakeHtml(session) {
  const { at, what, recurring } = session.wakeKept;
  const wrong = foot.wrong.get(session.id);

  return `<span class="t" role="status"><b>Was set to wake</b> <span${wrong ? ' class="no"' : ''} title="${esc(what)}">${esc(wrong || `${what} · ${recurring ? 'next ' : ''}${wakeWhen(at)}`)}</span></span>${footBtn('wakekeep', 'Wake it then', { tip: 'It ended with its Claude. The board opens the chat at that time and types it' })}${footBtn('wakeleave', 'Let it go')}`;
}

/** A standing yes on its way: to what, and in how long. */
const footYesHtml = (session, yes) =>
  `<span class="t" role="status"><b>Yes goes <span class="outgo" data-goes="${esc(yes.goes)}"></span></b> <span title="${esc(session.closing)}">${ticks(esc(session.closing))}</span></span>${outBtns(yes.id)}`;

function renderFoot(session) {
  if (session && session.id !== state.current) return;
  const box = $('#waitline');
  const id = session?.id || '';

  // your words for the wait, being written
  if (box.dataset.id === id && ['waitWords', 'keepMay'].includes(document.activeElement?.id)) return;
  if (foot.row !== id) foot.row = '';
  box.dataset.id = id;
  footPartRead(session);
  const keeps = !!session?.keep?.on && !session.done;
  const said = session ? footAnswered(session) : null;
  const own = foot.going?.id === id || !session?.saidForYou; // your words, or the board's for you
  const cutOff = said === null ? session?.foot?.cut : null;
  const yes = said === null ? session?.foot?.yes : null;
  const ask = session && said === null ? footAsk(session) : null;
  const always = !!ask?.always && alwaysAt(`chat:${id}`, ask.always);
  const heavy = session && said === null && !yes && !ask ? footHeavy(session) : null;
  const part = session && !cutOff && !yes && !ask ? footPartHtml(session) : ''; // a part's of its goal, after the chat's own (goal/foot.js)

  if (cutOff || ask || yes || heavy) foot.row = id;
  else if (said === null) foot.row = '';
  box.classList.toggle('sentence', always);
  box.classList.toggle('keeps', keeps);

  let html = '';

  let bare = false; // nothing else has the first line of one that keeps going

  if (cutOff) html = footCutHtml(session, cutOff);
  else if (yes) html = footYesHtml(session, yes);
  else if (ask) html = always ? footAlwaysHtml(ask) : footAskHtml(session, ask);
  else if (said !== null && (!(session.wait || keeps) || foot.going?.id === id)) {
    html = `<span class="t" role="status"><b>${own ? 'You said' : 'Said for you'}</b> <span>“${ticks(esc(said))}”</span></span>`;
  } else if (part) html = part;
  else if (session?.wakeKept?.old) html = footOldWakeHtml(session);
  else if (heavy) html = footHeavyHtml(session, heavy);
  else if (keeps) {
    bare = true;
    html = keepRowHtml(session.keep);
  } else if (keepOffShown(session)) html = keepOffHtml();
  else if (session?.wait) html = waitHtml(session.wait);
  else if (session?.terminal?.ungated && !foot.bare.has(session.terminal.id)) html = footBareHtml(session.terminal);

  if (keeps) html += keepUnderHtml(session, session.keep, !bare); // it goes on meanwhile (keeps.js)

  box.hidden = !html;
  const drew = !!html && setHtml(box, html);

  if (yes || cutOff) fillGoes(box);
  if (html) fillAges(box);
  if (drew && part && partCut(box)) return renderFoot(session); // once more, without the answers it has no room for

  // the blanks as they are, which is what is given
  if (always) for (const pick of box.querySelectorAll('select')) pick.value = alwaysField(pick.dataset.f);
}

/** An answer typed into the open chat. */
async function footSay(session, words) {
  const { id, lastReplyAt: at } = session;

  foot.wrong.delete(id);
  foot.going = { id, at, words };
  renderFoot(session);

  try {
    await api('POST', `/api/sessions/${id}/say`, { text: words, at, by: 'foot' });
    sit.left.set(`chat:${id}`, String(Date.parse(at))); // till the board says so itself
  } catch (error) {
    foot.going = null;
    foot.wrong.set(id, sentence(error.message));
  }

  renderFoot(state.sessions.get(state.current));
}

/** One of the ways to a lighter chat, typed into it. */
async function footLighten(session, body) {
  const { id, lastReplyAt: at } = session;

  foot.wrong.delete(id);

  foot.going = body.compact
    ? { id, at, words: '/compact', till: Date.now() + COMPACT_MS }
    : { id, at, words: `review ${session.foot.heavy.pr.label} in a sub-agent` };

  renderFoot(session);

  try {
    await api('POST', `/api/sessions/${id}/lighten`, body);
  } catch (error) {
    foot.going = null;
    foot.wrong.set(id, sentence(error.message));
  }

  renderFoot(state.sessions.get(state.current));
}

/** A reply cut off: gone on with now, or left as it is. */
async function footCut(session, go) {
  const { id, lastReplyAt } = session;

  foot.wrong.delete(id);
  if (go) foot.going = { id, at: lastReplyAt, words: 'continue' };
  renderFoot(session);

  try {
    await api('POST', `/api/sessions/${id}/pickup`, { go, at: session.foot.cut.at });
  } catch (error) {
    if (go) foot.going = null;
    foot.wrong.set(id, sentence(error.message));
  }

  renderFoot(state.sessions.get(state.current));
}

/** Your answer on an old schedule. */
async function footOldWake(session, keep) {
  foot.wrong.delete(session.id);

  try {
    await api('POST', `/api/sessions/${session.id}/old-wake`, { keep });
  } catch (error) {
    foot.wrong.set(session.id, sentence(error.message));
    renderFoot(state.sessions.get(state.current));
  }
}

/** Always, and yes to this one. */
async function footAlways(session) {
  try {
    await alwaysGive();
  } catch (error) {
    return note($('#waitline'), error.message, true);
  }

  void lpLoad();
  await footSay(session, 'yes');
}

$('#waitline').addEventListener('change', event => {
  const { f: name } = event.target.dataset;

  if (name?.startsWith('always:')) alwaysField(name, event.target.value);
});

$('#waitline').addEventListener('mousedown', event => {
  if (event.target.closest('[data-foot], [data-out-act]')) event.preventDefault(); // the keys stay where they were
});

$('#waitline').addEventListener('click', event => {
  const out = event.target.closest('[data-out-act]');

  if (out) return void outAct(out.dataset.id, out.dataset.outAct, out);
  const act = event.target.closest('[data-foot]')?.dataset.foot;
  const session = state.sessions.get(state.current);

  if (!act || !session) return;
  if (act === 'keepstop' || act === 'keepgo') return void setKeep(session, { on: act === 'keepgo' }, event.target);
  if (act === 'yes') return void footSay(session, 'yes');
  if (act === 'more' && session.foot?.ask?.more) return void footSay(session, session.foot.ask.more);

  if (act === 'always' || act === 'alwaysno') {
    alwaysOpen(`chat:${session.id}`, act === 'always' ? session.foot?.ask?.always : null);
    return renderFoot(session);
  }

  if (act === 'alwaysyes') return void footAlways(session);
  if ((act === 'go' || act === 'cut') && session.foot?.cut) return void footCut(session, act === 'go');
  if (act === 'wakekeep' || act === 'wakeleave') return void footOldWake(session, act === 'wakekeep');
  if (act === 'compact' || act === 'review') return void footLighten(session, { [act]: true });
  if (act === 'both') return void footLighten(session, { compact: true, review: true });

  if (act === 'light') {
    foot.light.set(session.id, session.foot?.heavy?.tokens || 0);
    foot.wrong.delete(session.id);
    return renderFoot(session);
  }

  if (act === 'goal') {
    const { id, lastReplyAt: at } = session;

    foot.going = { id, at, words: 'make this a goal' };
    renderFoot(session);

    void goalBegin(session, $('#waitline')).then(went => {
      if (!went) foot.going = null;
      renderFoot(state.sessions.get(state.current));
    });

    return;
  }

  if (act === 'clear') {
    void goalDo(goalHeld(session.id), 'say', { n: 0, text: '/clear' }, $('#waitline'));
    return;
  }

  if (act === 'bare') {
    foot.bare.add(session.terminal?.id);
    return renderFoot(session);
  }

  if (act === 'left') {
    sit.left.set(`chat:${session.id}`, footMark(session));
    renderFoot(session);
  }
});
