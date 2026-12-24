// ---- the open chat's foot (2026-12-24, server/foot.mjs) ------------------------------------------------------------------
// One row under the chat, over the resume bar, and one thing in it at a time: the question its last reply ended on, with
// Yes, the longer yes you usually give (`more`) and Not now; else on whom it waits (waitline.js). An answer is typed into
// the chat as you would type it, for the reply you read alone. Not now leaves it for this page's life, here and in the
// sitting.
//   · The row stands through the turn an answer begins, saying what you said, so the drawer over it is resized when a
//     question first comes and not at every answer.
const foot = {
  row: '', // the chat whose question has the row, through the turn that answers it
  going: null, // an answer on its way: { id, at, words }
  wrong: new Map(), // chat → why its answer did not go
};

const footMark = session => String(Date.parse(session.lastReplyAt));

/** The question at a chat's foot, unless you left it. */
const footAsk = session =>
  (session.foot?.ask && sit.left.get(`chat:${session.id}`) !== footMark(session) && session.foot.ask) || null;

/** What you said to it, while Claude is at it: null when the row is not a question's. */
function footAnswered(session) {
  const { going } = foot;

  if (going?.id === session.id && going.at === session.lastReplyAt) return going.words;
  const busy = session.status === 'working' || session.status === 'needs-input';

  return busy && foot.row === session.id ? session.lastPrompt || '' : null;
}

const footBtn = (act, words, { main = false, tip = '' } = {}) =>
  `<button type="button" class="btn${main ? ' main' : ''}" data-foot="${act}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(words)}</button>`;

const sentence = words => `${words[0].toUpperCase()}${words.slice(1)}`;

function footAskHtml(session, ask) {
  const wrong = foot.wrong.get(session.id);

  return `<span class="t" role="status"><b>It asks you</b> <span${wrong ? ' class="no"' : ''} title="${esc(session.closing)}">${wrong ? esc(wrong) : ticks(esc(session.closing))}</span></span>${footBtn('yes', 'Yes', { main: true, tip: 'Types “yes” into the chat' })}${ask.more ? footBtn('more', sentence(ask.more), { tip: `Types “${ask.more}”, as you often do` }) : ''}${footBtn('left', 'Not now')}`;
}

function renderFoot(session) {
  if (session && session.id !== state.current) return;
  const box = $('#waitline');
  const id = session?.id || '';

  // your words for the wait, being written
  if (box.dataset.id === id && document.activeElement?.id === 'waitWords') return;
  if (foot.row !== id) foot.row = '';
  box.dataset.id = id;
  const said = session ? footAnswered(session) : null;
  const ask = session && said === null ? footAsk(session) : null;

  if (ask) foot.row = id;
  else if (said === null) foot.row = '';

  const html = ask
    ? footAskHtml(session, ask)
    : said !== null && !session.wait
      ? `<span class="t" role="status"><b>You said</b> <span>“${ticks(esc(said))}”</span></span>`
      : session?.wait
        ? waitHtml(session.wait)
        : '';

  box.hidden = !html;
  if (html) setHtml(box, html);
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

$('#waitline').addEventListener('mousedown', event => {
  if (event.target.closest('[data-foot]')) event.preventDefault(); // the keys stay where they were
});

$('#waitline').addEventListener('click', event => {
  const act = event.target.closest('[data-foot]')?.dataset.foot;
  const session = state.sessions.get(state.current);

  if (!act || !session) return;
  if (act === 'yes') return void footSay(session, 'yes');
  if (act === 'more' && session.foot?.ask?.more) return void footSay(session, session.foot.ask.more);

  if (act === 'left') {
    sit.left.set(`chat:${session.id}`, footMark(session));
    renderFoot(session);
  }
});
