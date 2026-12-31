// ---- goals: which chat holds one, which is a part of one (2026-12-29, server/goal/) --------------------------------------
// The stream says every goal whole, where each of its parts stands with it: the page works none of that out. One goal is
// one card, its main chat's (goal/card.js); beside that chat its sheet (goal/sheet.js), and a part over the sheet
// (goal/part.js). A part is a chat all the same: ⌥⌘K and ⇧⌘F find it, its question counts, a banner of its own calls you.
const GOAL_ICON =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 14.25V2M4 2.5h8.5l-2.25 3 2.25 3H4"/></svg>';

const goalsIn = new Map(); // chat id → { goal, part }, part null for the main chat
const goalFresh = new Set(); // the goals with a plan you have not seen: their sheet opens with their chat

/** The goals as the stream has them. `first`: the snapshot's, no news in it. */
function goalsNews(goals, first = false) {
  const had = new Map(state.goals.map(goal => [goal.id, goal]));

  state.goals = goals || [];
  goalsIn.clear();

  for (const goal of state.goals) {
    goalsIn.set(goal.chat, { goal, part: null });
    for (const part of goal.parts) if (part.chat) goalsIn.set(part.chat, { goal, part });
    if (first) continue;
    if (goal.planAt !== had.get(goal.id)?.planAt) goalFresh.add(goal.id);
    goalMoved(goal, had.get(goal.id));
  }

  if (first) return;
  renderBoardSoon();
  const session = state.sessions.get(state.current);

  if (!session || !(goalsIn.has(session.id) || [...had.values()].some(goal => goal.chat === session.id))) return;
  renderHead(session);
  syncTerm(session);
  renderFoot(session);
}

/** The goal a chat holds, while it can hold one. */
const goalHeld = id => (at => (at && !at.part && !at.goal.still ? at.goal : null))(goalsIn.get(id));

/** The goal and the part a chat is, while its goal's card stands for it. */
const partOfGoal = id => (at => (at?.part && !at.goal.still ? at : null))(goalsIn.get(id));

/** Whether what a chat asks is yours to hear: it is on the list, or a part whose goal is neither muted nor put away. */
function heardFrom(session) {
  const main = state.sessions.get(partOfGoal(session.id)?.goal.chat);

  return main ? onBoard(session) && !main.muted && !asleep(main) : visible(session);
}

const PART_RANKS = { ask: 'asking', yours: 'ready', work: 'working' };

/** The rank of a chat with a goal: the most pressing of its own and its parts'. */
function goalRank(session, own) {
  const goal = own !== 'snoozed' && own !== 'done' && goalHeld(session.id);

  if (!goal) return own;

  return goal.parts
    .map(part => PART_RANKS[part.move.k])
    .reduce((most, rank) => (rank && RANK[rank] < RANK[most] ? rank : most), own);
}

/** The newest word of a chat with a goal: its own, or one of its parts'. */
function goalWordAt(session, own) {
  const goal = goalHeld(session.id);

  if (!goal) return own;

  return goal.parts
    .map(part => state.sessions.get(part.chat))
    .reduce((latest, chat) => (chat && ownWordAt(chat) > latest ? ownWordAt(chat) : latest), own);
}

const goalDone = goal => goal.parts.filter(part => part.move.k === 'over').length;
const goalParts = goal => goal.parts.filter(part => part.move.k !== 'cut');

/** Whether something in a goal waits on you: a part that asks, one at your move, a plan not started. */
const goalCalls = goal => goalParts(goal).some(part => ['ask', 'yours', 'plan'].includes(part.move.k));

/** What a part asks you, to the letter as far as the board has it. */
function partAsks(part) {
  if (part.move.trust) return part.move.said;
  const chat = state.sessions.get(part.chat);

  return chat ? (asking(chat) ? askWords(chat) : chat.closing || '') : '';
}

/** A press on a goal, sent; what came of it wrong said at `at`. True when it went. */
async function goalDo(goal, does, body = {}, at = null) {
  try {
    await api('POST', `/api/goal/${goal.id}/${does}`, body);
    return true;
  } catch (error) {
    note(at || $('#goalv'), sentence(error.message), true);
    return false;
  }
}
