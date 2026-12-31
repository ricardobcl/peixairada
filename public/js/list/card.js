/** The card's Jira tickets (2026-10-08): chips in their status category's colour, the first — the branch's, else the
 *  last one named — on top; a stack as the PRs are since 2026-10-11 (a chip and a count before). */
const ticketTip = ticket =>
  `${ticket.key} — ${ticket.summary}\n${ticket.status}${ticket.type ? ` · ${ticket.type}` : ''}${ticket.assignee ? ` · ${ticket.assignee.me ? 'yours' : ticket.assignee.name}` : ' · unassigned'}${ticket.branch ? "\nthe chat's branch" : ''}`;

function cardTickets(session) {
  const tickets = session.tickets || [];

  if (!tickets.length) return '';
  return chipStack(
    tickets,
    (ticket, style) =>
      `<a class="ctk"${style} data-cat="${esc(ticket.cat)}" data-url="${esc(ticket.url)}" title="${esc(ticketTip(ticket))}">${esc(ticket.key)}</a>`,
    ' ttks',
  );
}

// The labels beside the project's name (2026-12-18, Card labels, trimmed): words, no box, a dot before each. A
// launcher (`task production-workload`) says its first word, whole in its tooltip and in ⌥⌘O; a worktree its mark, the
// branch in its tooltip (the branch took up to 45% of the row); a tie to another chat nothing on the card, the header's
// ··· and the right-click menu list it (linkMenuHtml). Each is a part of the card's (CARD_PART), to leave out.
const launcherWord = env => env.split(/[-_ ]/)[0] || env;

// A card's slots (2026-12-12): what a part outside the core adds to a card, each a function of the chat and how it is
// drawn (`view`: its slot among the `of` pinned, the filter's `why`) that returns markup — `class` (class names,
// each led by a space), `style` (declarations, each led by a semicolon), `mark` (a glyph in
// the top row, after the worktree's), `why` (a row under the title), `row` (what shares the row a PR's move has, right before it: `view.move` says there is one), `under` (rows after the agents').
// What it returns is the card's markup, so it must not move with the clock or a tool call, or the card's node is made
// again each time (drawCards keeps a node whose markup is unchanged).
const CARD_SLOTS = { class: [], style: [], mark: [], why: [], row: [], under: [] };

function cardSlot(at, html) {
  CARD_SLOTS[at].push(html);
}

const slotHtml = (at, session, view) => CARD_SLOTS[at].map(html => html(session, view) || '').join('');

function cardHtml(session, slot = null, why = null, of = 0, found = null) {
  // `slot`: its place among the `of` pinned, when drawn there (2026-11-24); `why`: what the list's filter says of it (2026-12-12);
  // `found`: ⌘F's (listFound), whose word on it takes the place of the card's own lines
  const hit = found?.why(session) || '';
  const color = chatColor(session);
  const un = state.unread.get(session.id) || 0;

  // a turn cut off has no reply: the one before answers other words
  const showReply = session.lastReply && session.status !== 'working' && session.stopped?.why !== 'cut';
  // Which of the two words is the older, for the cog's *medium* cards: Claude's reply is the last word once it came
  // after your last touch — a prompt, an answer, an Escape; before that it is the previous turn's, and yours leads.
  const replyLast = showReply && String(session.lastReplyAt || '') >= String(session.lastUserAt || '');
  const older = who => (session.lastPrompt && showReply && (who === 'you') === replyLast ? ' older' : '');

  // ⌥-click on any card's button deletes it from the board (2026-11-04, removeChat): a chat at work has no ✓, and only ⌥
  // brings its ✕, which asks once more for what it would end. A watching chat's ✓ says what Done would end, once armed by a
  // first click (tickGate, 2026-10-31)
  const ends = !session.done && canTick(session) ? watchEnds(session) : '';
  const armed = ends && armedOn(session.id);
  const delEnds = delArmedOn(session.id) && removeEnds(session);

  const act = delEnds
    ? `<button class="act armed del" data-act="del" title="${esc(`Deleting it ends ${delEnds}. Click again to delete it from the board`)}">${ICON.forget}<span class="aw">ends ${esc(delEnds)}</span></button>`
    : session.done
      ? `<button class="act" data-act="reopen" title="${session.forGood ? 'Done for good — its PRs no longer bring it back. Untick to bring it back' : 'Untick — bring it back'}. ${DEL_TIP}"><span class="tk rv">↩</span>${ICON.forget}</button>`
      : armed
        ? `<button class="act armed" data-act="done" title="${esc(`Done ends ${endsIts(session, ' — ')}. Click ✓ again to tick it done`)}">${ICON.tick}${ICON.forget}<span class="aw">ends ${esc(ends)}</span></button>`
        : canTick(session)
          ? `<button class="act" data-act="done" title="${ends ? esc(`Tick as done — it ends ${endsIts(session)}, so it asks once more`) : session.prs?.length ? 'Tick as done — it comes back on new activity, or when one of its PRs comes round to you' : 'Tick as done — it comes back on new activity'}. ${DEL_TIP}">${ICON.tick}${ICON.forget}</button>`
          : `<button class="act del" data-act="del" title="${DEL_TIP}">${ICON.forget}</button>`;

  // The ✓ / ↩ and the PR chips end the top row — the project name's height; the F for Fable (2026-09-27) and the
  // age stand beside the title since 2026-09-28, where there is more room.
  const fable = onFable(session)
    ? `<span class="fable" title="on Fable — ${esc(session.model)}, the model Claude last answered with">${ICON.fable}</span>`
    : '';

  // Where it runs, when that is news: a drawer here is the norm and says nothing (2026-09-23); a CLI elsewhere — a
  // terminal's mark since 2026-10-12, its tooltip saying where and that ⌥⌘C takes it over; *CLI* before —, VS
  // Code running it too, still do. VS Code's own chat wore its logo here until 2026-09-28 — the chat header's ···
  // still says it (*VS Code's chat*).
  const where =
    !session.alive || inVsCode(session)
      ? ''
      : (session.terminal && session.terminal.exited === null
          ? ''
          : `<span class="chip elsewhere" title="${attachable(session) ? 'Running in the background — ⌥⌘C opens it here' : `${session.live?.entrypoint === 'cli' ? 'Running in a terminal outside the board' : 'Running outside the board'} — ⌥⌘C takes it over here`}">${ICON.term}</span>`) +
        (hasRival(session)
          ? rivalsIn(session, 'vs')
            ? `<span class="chip vsc" title="VS Code runs Claude on this chat too — open it to end it">VS Code too</span>`
            : `<span class="chip rival" title="Another claude runs on this chat too — open it to end it">a second claude</span>`
          : '');

  // A goal's card shows none of its chat's PRs (2026-12-30): beside its plate and its bars they read as the goal's, and
  // are not. The plate has the squares' place; a PR that needs you has the line once nothing in the goal does.
  const goal = goalHeld(session.id);
  const prs = !goal || !goalCalls(goal);

  const moveLine =
    (prs && listFilter() !== FILTERS.keeps && moveHtml(session)) ||
    keptHtml(session) ||
    (prs && (lookedHtml(session) || answeredHtml(session))) ||
    '';

  const view = { slot, of, why, move: !!moveLine };
  const beside = slotHtml('row', session, view);

  // Pinned and snooze (2026-11-24, round XXX): pinned, said to a reader, and its place in Pinned only's section, its
  // title in line with every other row's (2026-12-14: a number before it pushed it out), ticked there it stays dimmed
  // (D2); snoozed, when it wakes (W1); back from one, till opened (H2); and the two marks, card parts (A5, S5): the pin
  // at rest on a pinned card (2026-12-16), else both under the pointer. The pin is the top line's first, drawn in the
  // gutter over the state glyph (2026-12-17); the moon stays with the ✓
  const inSec = slot != null;
  const slept = asleep(session);
  const fresh = freshReply(session); // its edge says it, the words too

  const zz =
    (slept
      ? `<span class="snz" title="${esc(`Snoozed ${snoozeSay(session.snooze)} — a question from it or a word of yours wakes it sooner`)}">${ICON.moon}<span>${esc(snoozeSay(session.snooze))}</span></span>`
      : '') +
    (back(session)
      ? `<span class="lback" title="${esc(`Back from a snooze${session.wokeWhy ? `: ${session.wokeWhy}` : ''} — till you open it`)}">back</span>`
      : '') +
    (session.wakeKept
      ? `<span class="snz wkheld" title="${esc(`${session.wakeKept.recurring ? `Its schedule (${session.wakeKept.cron})` : 'Its reminder'}${session.wakeKept.what ? `: ${session.wakeKept.what}` : ''}. ${session.wakeKept.old ? 'It ended with its Claude: open the chat to have it again' : session.wakeKept.hold ? `Not while ${session.wakeKept.hold}` : 'No Claude runs here, so the board tells it then'}`)}">${ICON.wake}<span>${session.wakeKept.old ? 'was set to wake' : `wakes ${esc(wakeWhen(session.wakeKept.at))}`}</span></span>`
      : '');

  const pin = `<button type="button" class="ax pin${inPrio(session) ? ' on' : ''}" title="${inPrio(session) ? 'Unpin this chat' : 'Pin this chat — the list bar’s pin shows the pinned alone, in your order'} · ⌥⌘I">${ICON.prio}</button>`;

  const marks = asking(session)
    ? ''
    : `<button type="button" class="ax zz${slept ? ' on' : ''}" title="${slept ? 'Wake it now' : 'Snooze it… · ⌥⌘S'}">${ICON.moon}</button>`;

  return `<div class="card ${hit ? 'whyd ' : ''}${session.status} ${roomy(session) ? 'roomy' : ''} ${watching(session) ? 'watching' : ''} ${asking(session) ? 'asking' : ''} ${moveLine ? 'rowmove' : ''} ${session.done ? `done${session.forGood ? ' forgood' : ''}` : !session.alive ? 'gone' : ''} ${session.id === state.current ? 'active' : ''} ${color === BLACK ? 'black' : ''}${inSec ? ` inprio${session.done ? ' pdone' : ''}` : ''}${slept ? ' slept' : ''}${fresh ? ' newreply' : ''}${slotHtml('class', session, view)}" data-id="${esc(session.id)}" data-rank="${rankOf(session)}" style="${repoStyle(color)}${slotHtml('style', session, view)}">
      <div class="top"><span class="vh">${inSec ? `Pinned, ${ordinal(slot + 1)} of ${of || slot + 1}: ` : inPrio(session) ? 'Pinned: ' : ''}${esc(LANES[rankOf(session)]?.[0] || '')}${fresh ? ', a new reply' : ''}${watching(session) && rankOf(session) !== 'watching' ? ', watching' : ''}${stoppedSaid(session) ? `, stopped: ${esc(stoppedSaid(session))}` : ''} — </span>${pin}${projSaid(session) ? `<span class="repo" title="${esc(session.cwd || '')}"><i class="psq"></i>${projIcon(session.project)}${esc(session.project)}</span>` : ''}${agentTag(session, 'chip runas')}${muteChip(session)}${session.env ? `<span class="chip env" title="started with \`task ${esc(session.env)}\` in ${esc(session.cwd || 'its folder')} — ⌥⌘O lists this chat under it">${esc(launcherWord(session.env))}</span>` : ''}${session.worktree ? `<span class="chip wtb" title="${esc(`in the worktree ${session.worktree.name} of ${session.project}${session.worktree.branch ? `, on ${session.worktree.branch}` : ''}`)}">${ICON.branch}<span class="vh">in a worktree, on ${esc(session.worktree.branch || session.worktree.name)}</span></span>` : ''}${slotHtml('mark', session, view)}${peerMark(session)}<span class="grow"></span>${where}${marks}${act}${cardTickets(session)}${goal ? goalPlate(session) : cardMatrix(session)}</div>
      <div class="trow"><div class="title">${chatIcon(session)}${ticks(esc(session.title))}</div>${zz}${agOn(session) ? '<button type="button" class="chip agents" hidden></button>' : ''}${driftMark(session)}<span class="otk"></span>${session.lastActivity || session.startedAt ? '<span class="time"></span>' : ''}${fable}${un ? `<span class="badge" aria-label="${un} unread">${rn(`un:${session.id}`, un)}</span>` : ''}</div>
      ${hit}${keptMoreHtml(session)}${slotHtml('why', session, view)}${moveLine ? '' : beside}${liveSlot(session)}${agOn(session) ? '<div class="agl" hidden></div>' : ''}${slotHtml('under', session, view)}
      ${session.lastPrompt ? `<div class="snip you${older('you')}"><b title="You">${ICON.you}</b>${ticks(esc(session.lastPrompt))}</div>` : ''}
      ${showReply ? `<div class="snip claude${older('claude')}"><b title="Claude">${ICON.claude}</b>${ticks(esc(session.lastReply))}</div>` : ''}
      ${stopHtml(session)}${asking(session) ? askHtml(session) : ''}${moveLine ? beside + moveLine : MOVE_SLOT}${goal ? '' : pipsHtml(session)}<i class="rg" aria-hidden="true"></i>
    </div>`;
}

// The card's live line (2026-10-11): what is happening now, filled after the render (fillLive) — never in the markup,
// so a new event or a new tool call keeps the card's node, and the ring on it. A turn at work: the tool it called last
// and what for (the server's `doing`), flipping to the next like a split-flap board. Else a monitor's: its newest
// event, rolled in, the watching light blipping once per event.
// A wake-up is the line's when nothing else says more — no tool at work, no event — and then at every card size, as
// the reason the chat is Watching (2026-10-31, round XIII): `wakes at 14:30 · in 52 min`.
const wakeSaid = session =>
  !!session.wake && !(session.status === 'working' && session.doing) && !(session.tasks || []).some(task => task.last);

const liveSlot = session =>
  session.alive && !session.done && (session.status === 'working' || watching(session) || session.wake)
    ? `<div class="state live${wakeSaid(session) ? ' wake' : ''}${agWhoOn(session) && !(agEven() && (moveHtml(session) || answeredHtml(session))) ? ' agwho' : ''}"></div>`
    : ''; // same height: folded, a move keeps the card's one line
