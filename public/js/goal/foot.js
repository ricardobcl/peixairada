// ---- a part's question at the main chat's foot (2026-12-29) ----------------------------------------------------------------
// What a part asks comes to you where you are: at the foot of the chat that holds the goal, to the letter with its age,
// the longest wait first. One in Claude Code's own dialog is read off that part's drawer, as the sitting does, and answered
// by its number while its screen still shows it; one a reply ends on, by a yes where a yes answers it. What is too long for
// a row, or wants words, is answered in the sitting. Yours to the main chat itself comes before it (foot.js).
const GF_SHORT = 28; // characters of an answer that is a button here
const GF_READ_MS = 500;
const GF_AGE = 24; // px its age may still grow by, beside its words

// chat id → what was drawn of it last, and what came of your press: `{ mark, ask }`, with `why` where it went wrong. Each
// is of one question, and says nothing of the next. `words` is the question in the row, `tight` the one that had no room
// there beside its answers, `width` the row's
const gft = {
  minis: new Map(),
  timer: 0,
  drawn: new Map(),
  sent: new Map(),
  wrong: new Map(),
  words: '',
  tight: '',
  width: 0,
};

/** Which question a part asks, by when it was asked: whether to trust the folder has the part's own start. */
const partMark = chat =>
  String(
    asking(chat)
      ? askedAt(chat)
      : Date.parse(chat.closingAt || chat.lastReplyAt || goalsIn.get(chat.id)?.part?.move.at || 0),
  );

/** The parts of the open chat's goal that ask you, the longest wait first. */
function partsAsking(session) {
  const goal = goalHeld(session.id);

  return (goal?.parts || [])
    .filter(part => part.move.k === 'ask')
    .map(part => ({ goal, part, chat: state.sessions.get(part.chat) }))
    .filter(({ chat }) => chat && sit.left.get(`chat:${chat.id}`) !== partMark(chat))
    .filter(({ part, chat }) => part.move.trust || asking(chat) || (chat.closing && !chat.foot?.yes))
    .sort((left, right) => Number(partMark(left.chat)) - Number(partMark(right.chat)));
}

/** What its drawer's screen asks, while it can be answered from here. */
function partScreen(chat) {
  const term = asking(chat) && spDrawer(chat);
  const mini = term && gft.minis.get(term.id);
  const ask = mini ? spAskOf(spScreen(mini.xt)) : null;

  return ask && { mini, ask };
}

/** What was kept of the question a part asks now, null for one of another. */
function ofThis(kept, chat, ask) {
  const one = kept.get(chat.id);

  return one && one.mark === partMark(chat) && (!ask || !one.ask || sameAsk(one.ask, ask)) ? one : null;
}

const partShort = ask => !ask.many && ask.opts.every(option => option.t.length <= GF_SHORT) && ask.opts.length <= 4;

/** A plan that waits for your Start, its sheet out of sight. */
function footPlanHtml(session) {
  const count = goalHeld(session.id)?.parts.filter(part => part.move.k === 'plan').length;

  if (!count || placeOf(session).includes(GOAL_KEY)) return '';
  return `<span class="t" role="status"><b>A plan of ${count} ${count === 1 ? 'part' : 'parts'}</b> <span>Nothing starts before you say so</span></span><button type="button" class="btn main" data-part="plan">Read it</button>`;
}

function footPartHtml(session) {
  const [first, ...rest] = partsAsking(session);

  if (!first) return footPlanHtml(session);
  const { part, chat } = first;

  // its own screen alone has that one, and the answer is typed there
  if (part.move.trust) {
    return `<span class="t" role="status"><b>${esc(part.title)}</b> <span>${esc(part.move.said)}</span></span><time data-at="${esc(part.move.at)}"></time><button type="button" class="btn main" data-part="open">Open it</button>`;
  }

  const read = partScreen(chat);
  const sent = ofThis(gft.sent, chat, read?.ask);
  const wrong = ofThis(gft.wrong, chat, read?.ask)?.why;

  gft.drawn.set(chat.id, { mark: partMark(chat), ask: read?.ask || null });
  const words = (gft.words = (read && read.ask.q) || partAsks(part) || 'a question');
  const said = `<span class="t" role="status"><b>${esc(part.title)} asks</b> <span${wrong ? ' class="no"' : ''} title="${esc(words)}">${wrong ? esc(wrong) : ticks(esc(words.replaceAll('\n', ' ')))}</span></span><time data-at="${esc(new Date(Number(partMark(chat))).toISOString())}"></time>`;

  if (sent && !wrong) return `${said}<span class="wq">sent</span>`;

  const fits = words !== gft.tight;

  const answers =
    fits && read && partShort(read.ask) && !read.ask.about
      ? read.ask.opts
          .filter(option => !askWants(read.ask, option.k))
          .map(
            option =>
              `<button type="button" class="btn" data-part="key" data-k="${option.k}" title="${esc(option.d || option.t)}"><kbd>${option.k}</kbd> ${esc(option.t)}</button>`,
          )
          .join('')
      : fits && chat.foot?.ask
        ? '<button type="button" class="btn main" data-part="yes" title="Types “yes” into it">Yes</button>'
        : '';

  return `${said}${answers}<button type="button" class="btn${answers ? '' : ' main'}" data-part="answer">${answers ? 'Say more…' : 'Answer…'}</button><button type="button" class="btn" data-part="open">Open it</button>${rest.length ? `<span class="wq" title="${esc(rest.map(one => one.part.title).join(', '))}">+${rest.length}</span>` : ''}`;
}

/** Whether the question just drawn is cut short beside its answers. It is then the sitting's to answer, which has it whole. */
function partCut(box) {
  const words = box.querySelector('[data-part="key"], [data-part="yes"]') && box.querySelector('.t > span:not(.no)');

  if (!words) return false;
  const cut = words.getBoundingClientRect().right > words.parentElement.getBoundingClientRect().right - GF_AGE;

  if (cut) gft.tight = gft.words;
  return cut;
}

// another width, and what fits beside its answers is another
new ResizeObserver(([{ contentRect, target }]) => {
  if (!contentRect.width || contentRect.width === gft.width) return;
  gft.width = contentRect.width;
  gft.tight = '';
  if (!target.querySelector('[data-part]')) return;
  partCut(target);
  renderFoot(state.sessions.get(state.current));
}).observe($('#waitline'));

/** The drawers of the parts that ask, read while the main chat is open; the others let go. */
function footPartRead(session) {
  for (const { chat } of session ? partsAsking(session) : []) {
    const term = asking(chat) && spDrawer(chat);

    if (term) mountMini(gft.minis, spMiniHost(), term);
  }

  sweepMinis(gft.minis);
  clearInterval(gft.timer);
  gft.timer = gft.minis.size ? window.setInterval(() => renderFoot(state.sessions.get(state.current)), GF_READ_MS) : 0;
}

async function partYes({ chat }, drawn) {
  try {
    await api('POST', `/api/sessions/${chat.id}/say`, { text: 'yes', at: chat.lastReplyAt, by: 'foot' });
  } catch (error) {
    gft.wrong.set(chat.id, { ...drawn, why: sentence(error.message) });
  }
}

$('#waitline').addEventListener('click', event => {
  const button = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-part]'));
  const session = state.sessions.get(state.current);

  if (button?.dataset.part === 'plan') return goalOpen(session);
  const [first] = button && session ? partsAsking(session) : [];

  if (!first) return;
  const { goal, part, chat } = first;
  const act = button.dataset.part;

  if (act === 'open') return partOpen(goal, part.n);
  if (act === 'answer') return partAnswer(goal, part.n);
  gft.wrong.delete(chat.id);
  const drawn = gft.drawn.get(chat.id); // the question you read: the screen may have gone on to the next

  if (act === 'key') {
    const read = partScreen(chat);

    const why =
      read && drawn?.ask
        ? askPress(read.mini, drawn.ask, Number(button.dataset.k))
        : 'It asks something else now: nothing was sent';

    if (why) gft.wrong.set(chat.id, { mark: partMark(chat), ask: read?.ask || null, why });
    else gft.sent.set(chat.id, drawn);
  } else if (drawn?.mark !== partMark(chat)) {
    gft.wrong.set(chat.id, { mark: partMark(chat), ask: null, why: 'It asks something else now: nothing was sent' });
  } else {
    gft.sent.set(chat.id, drawn);
    void partYes(first, drawn).then(() => renderFoot(state.sessions.get(state.current)));
  }

  renderFoot(session);
});
