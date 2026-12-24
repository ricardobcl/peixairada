// ---- the open chat's foot (2026-12-24, server/foot.mjs) ------------------------------------------------------------------
// One row under the chat, over the resume bar, and one thing in it at a time: the standing yes about to answer its last
// reply; the question that ended on, with Yes, the longer yes you usually give (`more`), Always… and Not now; for a heavy
// chat, what makes it lighter; else on whom it waits (waitline.js). An answer is typed into the chat as you would type
// it, for the reply you read alone. Not now leaves it for this page's life, a question in the sitting too.
//   · The row stands through the turn an answer begins, saying what you said, so the drawer over it is resized when a
//     question first comes and not at every answer.
const foot = {
  row: '', // the chat whose question has the row, through the turn that answers it
  going: null, // an answer on its way: { id, at, words }, and `till` for a /compact, which may leave no word of yours
  wrong: new Map(), // chat → why its answer did not go
  light: new Map(), // chat → the tokens it held as you put its offer aside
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
  const busy = session.status === 'working' || session.status === 'needs-input';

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

  return `<span class="t" role="status"><b>${tokens ? `${Math.round(tokens / 1000)}k tokens here` : 'Compacted'}</b> <span${wrong ? ' class="no"' : ''}>${wrong ? esc(wrong) : 'Every turn reads them all again'}</span></span>${tokens ? footBtn('compact', 'Compact', { tip: 'Types /compact into the chat' }) : ''}${pr ? footBtn('review', review, { tip: 'Types it into the chat: a sub-agent that starts fresh, given the PR and none of this' }) : ''}${tokens && pr ? footBtn('both', 'Both', { tip: 'Compacts, then asks for the review' }) : ''}${footBtn('light', 'Not now')}`;
}

/** A standing yes on its way: to what, and in how long. */
const footYesHtml = (session, yes) =>
  `<span class="t" role="status"><b>Yes goes <span class="outgo" data-goes="${esc(yes.goes)}"></span></b> <span title="${esc(session.closing)}">${ticks(esc(session.closing))}</span></span>${outBtns(yes.id)}`;

function renderFoot(session) {
  if (session && session.id !== state.current) return;
  const box = $('#waitline');
  const id = session?.id || '';

  // your words for the wait, being written
  if (box.dataset.id === id && document.activeElement?.id === 'waitWords') return;
  if (foot.row !== id) foot.row = '';
  box.dataset.id = id;
  const said = session ? footAnswered(session) : null;
  const yes = said === null ? session?.foot?.yes : null;
  const ask = session && said === null ? footAsk(session) : null;
  const always = !!ask?.always && alwaysAt(`chat:${id}`, ask.always);
  const heavy = session && said === null && !yes && !ask ? footHeavy(session) : null;

  if (ask || yes || heavy) foot.row = id;
  else if (said === null) foot.row = '';
  box.classList.toggle('sentence', always);

  let html = '';

  if (yes) html = footYesHtml(session, yes);
  else if (ask) html = always ? footAlwaysHtml(ask) : footAskHtml(session, ask);
  else if (said !== null && (!session.wait || foot.going?.id === id)) {
    html = `<span class="t" role="status"><b>You said</b> <span>“${ticks(esc(said))}”</span></span>`;
  } else if (heavy) html = footHeavyHtml(session, heavy);
  else if (session?.wait) html = waitHtml(session.wait);

  box.hidden = !html;
  if (html) setHtml(box, html);
  if (yes) fillGoes(box);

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
    await api('POST', `/api/sessions/${id}/say`, { text: words, at });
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
  if (act === 'yes') return void footSay(session, 'yes');
  if (act === 'more' && session.foot?.ask?.more) return void footSay(session, session.foot.ask.more);

  if (act === 'always' || act === 'alwaysno') {
    alwaysOpen(`chat:${session.id}`, act === 'always' ? session.foot?.ask?.always : null);
    return renderFoot(session);
  }

  if (act === 'alwaysyes') return void footAlways(session);
  if (act === 'compact' || act === 'review') return void footLighten(session, { [act]: true });
  if (act === 'both') return void footLighten(session, { compact: true, review: true });

  if (act === 'light') {
    foot.light.set(session.id, session.foot?.heavy?.tokens || 0);
    foot.wrong.delete(session.id);
    return renderFoot(session);
  }

  if (act === 'left') {
    sit.left.set(`chat:${session.id}`, footMark(session));
    renderFoot(session);
  }
});
