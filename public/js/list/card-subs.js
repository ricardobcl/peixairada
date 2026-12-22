// ---- what a card adds through its slots (2026-12-12): its checklist's fill, its branches as rows -------------------
// A working chat's own checklist (TodoWrite's, the server's `todo`) fills its state glyph as a pie (.plan, --gp); the
// chats branched from it, that it went on as, that its Claude started or that you made from an agent of it are rows under it
// on the agents' tree line, each with its PR, opening that chat.
// Both are card slots (card.js), so the card's markup carries them and a change redraws the card.

// a working chat's own checklist, as how full its glyph is
const planOn = session => session.status === 'working' && !!session.todo;

cardSlot('class', session => (planOn(session) ? ' plan' : ''));

cardSlot('style', session =>
  planOn(session) ? `;--gp:${Math.round((session.todo.done / session.todo.total) * 100)}%` : '',
);

// the chats under one, by the server's links (out): what a row says of it, and its title in words
const SUB_KINDS = {
  continued: ['went on', 'Went on as'],
  branch: ['branch', 'Its branch'],
  launch: ['started', 'A chat its Claude started'],
  agent: ['from an agent', 'Made from an agent of it'],
};

/** The chats of `kinds` under this one, once each: [link, chat], those off the board left out. */
function subsOf(session, kinds = Object.keys(SUB_KINDS)) {
  const by = new Map();

  for (const kind of kinds) {
    for (const link of session.links || []) {
      const chat = link.dir === 'out' && link.k === kind && !by.has(link.id) && state.sessions.get(link.id);

      if (chat && visible(chat)) by.set(link.id, [link, chat]);
    }
  }

  return [...by.values()];
}

/** The chats its Claude started or that you made from its agents: its Sub-agents tab lists them too. */
const agKids = session => subsOf(session, ['launch', 'agent']);

/** The PR a chat is on: the one its card would number. */
const subPr = chat => mxLead(chat, matrixPrs(chat).shown).pr;

/** The chats under this one, each a row on the agents' tree line that opens it. */
function cardBranches(session) {
  const subs = subsOf(session);

  if (!subs.length) return '';

  return `<div class="gsub">${subs
    .map(
      ([link, chat]) =>
        `<button type="button" class="gsr" data-chat="${esc(chat.id)}" title="${esc(`${SUB_KINDS[link.k][1]} — open it`)}"><i class="gpst" data-rank="${esc(rankOf(chat))}"></i><span>${esc(chat.title || '')}</span>${subPr(chat) ? pchip(chat, subPr(chat)) : ''}<small>${SUB_KINDS[link.k][0]}</small></button>`,
    )
    .join('')}</div>`;
}

cardSlot('under', cardBranches);

// a branch's row opens that chat, not the card it is on
document.getElementById('slist').addEventListener(
  'click',
  event => {
    const sub = /** @type {Element} */ (event.target).closest('.gsr[data-chat]');

    if (!sub) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    openSession(sub.dataset.chat, { locate: true });
  },
  true,
);
