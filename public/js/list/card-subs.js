// ---- what a card adds through its slots (2026-12-12): its checklist's fill, its branches as rows -------------------
// A working chat's own checklist (TodoWrite's, the server's `todo`) fills its state glyph as a pie (.plan, --gp); the
// chats branched from it, or that it went on as, are rows under it on the agents' tree line, each opening that chat.
// Both are card slots (card.js), so the card's markup carries them and a change redraws the card.

// a working chat's own checklist, as how full its glyph is
const planOn = session => session.status === 'working' && !!session.todo;

cardSlot('class', session => (planOn(session) ? ' plan' : ''));

cardSlot('style', session =>
  planOn(session) ? `;--gp:${Math.round((session.todo.done / session.todo.total) * 100)}%` : '',
);

/** The chats branched from this one, or that it went on as (the server's links, out), each a row on the agents' tree
 *  line that opens it. */
function cardBranches(session) {
  const subs = (session.links || [])
    .filter(link => link.dir === 'out' && (link.k === 'branch' || link.k === 'continued'))
    .map(link => [link, state.sessions.get(link.id)])
    .filter(([, chat]) => chat && visible(chat));

  if (!subs.length) return '';

  return `<div class="gsub">${subs
    .map(
      ([link, chat]) =>
        `<button type="button" class="gsr" data-chat="${esc(chat.id)}" title="${esc(`${link.k === 'branch' ? 'Its branch' : 'Went on as'} — open it`)}"><i class="gpst" data-rank="${esc(rankOf(chat))}"></i><span>${esc(chat.title || '')}</span><small>${link.k === 'branch' ? 'branch' : 'went on'}</small></button>`,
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
