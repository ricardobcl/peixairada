// ---- render: both lists ------------------------------------------------------------
// A lane folds (2026-10-11, later; three state chips filtered the list before): its head is a toggle, its cards hidden
// and its count kept — prefs.lanesShut, Done and Idle shut to begin with.
const laneShut = lane => (prefs.lanesShut || []).includes(lane);

/** What the stream says, drawn once a frame (2026-10-03): a gh batch is a burst of `session` events in one task, and
 *  each drew the whole list. A frame, or 100 ms where there are no frames (a hidden window: the badge still follows). */
function renderBoardSoon() {
  if (renderBoardSoon.t) return;

  const run = () => {
    renderBoard();
    if (phaseAnims.queued) phaseAnims(true);
  }; // in the frame already: the new nodes' rings phased before it paints

  renderBoardSoon.raf = requestAnimationFrame(run);
  renderBoardSoon.t = setTimeout(run, 100);
}

function renderBoard() {
  cancelAnimationFrame(renderBoardSoon.raf);
  clearTimeout(renderBoardSoon.t);
  renderBoardSoon.t = 0;

  if (renderBoard.held) {
    renderBoard.owed = true;
    cdMark();
    return;
  } // a card in the hand (2026-11-02): the list stands still under it, drawn once it is let go

  const every = projectList();

  // a project gone from the board lets go — once the board has heard its chats: a draw before the first snapshot (the
  // window shown, its visibilitychange, as WebKit sends it at the app's launch) has none, and took the one in view
  if (state.snapshots && !every.some(project => project.key === prefs.project)) prefs.project = ALL;
  const cur = every.find(project => project.key === prefs.project) || every[0];

  // a filter over every project's chats (its `scope`, 2026-12-12) is drawn from them all
  renderSessionList((listFilter()?.scope === 'all' && every.find(project => project.key === ALL)) || cur);
  renderHidden();
  lgAsksDraw(); // the loops that ask, over the list (2026-12-14)
  outDraw(); // …and what goes without you (2026-12-23)
  spSoon(); // Space (⌥⌘X) draws every chat, whatever narrows the list

  const wants = wanting();
  const total = wants.needs.length + wants.replied.length + wants.loops.length; // what wants you, as the Dock counts it (2026-10-12; the alerts this page saw before)

  document.title = `${total ? `(${total}) ` : ''}peixAIrada`;
  if (inApp && state.snapshots) postState(); // nothing heard yet is not nothing waiting: the app takes back the banners of what is over
  renderBar();
  emit('board:drawn');
  rollSoon();
  homeWatch(cur); // home with nothing to do: a chat come back opens (2026-12-05)

  if (!newsDone.asked) {
    newsDone.asked = setTimeout(() => {
      newsDone.asked = 0;
      newsSoon();
    });
  } // what's new, once the board is quiet (2026-11-24)
}

// The app's badge and status menu, from the board's own state (2026-09-27): the shell's bridge used to open a second
// SSE stream and keep its own copy of every session for four counts, three of which it only logged. What it needs is
// the chats waiting on you; posted when that changes.
// The open chat, for the window (2026-09-27, night): its project, title and folder go to the shell whenever the
// header is drawn anew, and nothing when the column is empty — the window's title (⌘Tab, Mission Control, the
// Window menu) and its represented folder (the title bar's proxy icon and ⌘-click path) follow.
// only what changed (2026-10-10): a header drawn anew for another reason — the +n −n coming in — names the same window
const postChat = session => {
  if (!inApp) return;

  const message = {
    type: 'chat',
    project: session ? projSaid(session) : '',
    title: session ? `${iconOf(session) ? `${iconOf(session)} ` : ''}${session.title || ''}` : '', // its icon first (P1)
    cwd: session?.cwd || '',
  };

  const sig = JSON.stringify(message);

  if (sig === postChat.last) return;
  postChat.last = sig;
  post(message);
};

postChat.last = null;

// …and what wants you, one meaning for the Dock's badge (2026-10-12; it counted the alerts that came while the app was in
// the back): the chats asking you and the ones with a new reply — the fish in the menu bar counts and lists the questions
// alone (2026-11-25).
// what asks is what the list and the bar call asking (2026-10-14; any live claude waiting before, a chat ticked done too)
// How long a chat has been asking: the registry's moment, else the status's. Questions are served longest wait first
// (2026-11-01, round XIX's S4; newest first before, which favours whoever pinged last), and the bar says the longest.
const askedAt = session =>
  (session.live?.status === 'waiting' && session.live.statusAt) ||
  Date.parse(session.statusSince || wordAt(session) || '') ||
  Date.now();

const byWait = (left, right) => askedAt(left) - askedAt(right);

const waitWord = ms => {
  const minutes = Math.floor(ms / 60_000);

  return minutes < 1 ? '' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h`;
};

// Not a snoozed chat (2026-11-24, round XXX's W4). Pinned only held the rest but its questions till 2026-12-16.
const quietNow = session => asleep(session);

/** Why a chat wants you, or null (2026-12-12) — one meaning for the Dock's badge, the page's title and whatever lists
 *  what wants you: `k` is `ask` (a question), `move` (a PR that needs you), `back` (from a snooze) or `reply` (one since
 *  you last looked), the first that holds; `rank` their order, `at` since when (ISO), `prs` the ones that need you,
 *  the most pressing first (`pr`). Never a chat
 *  ticked done, muted or out of sight; nor, but for its question, one snoozed or out of focus. */
function wantsWhy(session) {
  if (!session || !heardFrom(session) || session.done || session.muted) return null;
  if (asking(session)) return { k: 'ask', rank: 0, at: new Date(askedAt(session)).toISOString() };
  if (session.runOf?.waits) return { k: 'loop', rank: 1, at: session.lastReplyAt || '' }; // a loop's run that waits on you (2026-12-14)
  if (quietNow(session)) return null;

  // its PRs that need you (2026-12-14, by step; the one at your move before): a reply, a review — and a fix, unless
  // Claude is at work here, which is likely on it. One ready to merge asks nothing: home's own section says it.
  const prs = session.forGood
    ? []
    : needing(session).filter(pr => stepK(pr) !== 'merge' && (stepK(pr) !== 'fix' || session.status !== 'working'));

  if (prs.length) {
    const [pr] = prs;

    return { k: 'move', rank: 1, at: pr.turn?.movedAt || pr.turn?.at || pr.updated || '', pr, prs };
  }

  if (partOfGoal(session.id)) return null; // a part's plain reply is its goal's to weigh
  if (back(session)) return { k: 'back', rank: 2, at: session.wokeAt };
  if (replied(session)) return { k: 'reply', rank: 3, at: session.lastReplyAt || '' };
  return null;
}

// the badge counts the questions and the new replies; a PR at your move is no count (2026-11-25), though it is a reason
const wanting = () => {
  const whys = [...state.sessions.values()].map(session => [session, wantsWhy(session)]).filter(([, why]) => why);

  return {
    needs: whys.filter(([, why]) => why.k === 'ask').map(([session]) => session),
    replied: whys
      .filter(([session, why]) => why.k !== 'ask' && why.k !== 'loop' && replied(session))
      .map(([session]) => session)
      .sort(byWord),
    // a loop's run that waits on you (2026-12-14): its chat's, else the run alone — counted as a reply is, once
    loops: [
      ...whys
        .filter(([, why]) => why.k === 'loop')
        .map(([session]) => ({ id: session.id, project: projSaid(session), title: session.runOf.name })),
      ...lpWaiting()
        .filter(run => !run.session)
        .map(run => ({ id: `loop:${run.id}`, project: '', title: run.name })),
      ...lgAsking().map(loop => ({ id: `goal:${loop.id}`, project: '', title: loop.name })), // once, however many it asks
    ],
  };
};

function postState() {
  const wants = wanting();
  const brief = session => ({ id: session.id, project: projSaid(session), title: session.title });

  const needs = [...wants.needs].sort(byWait).map(session => ({ ...brief(session), since: String(askedAt(session)) }));
  const replies = [...wants.replied.map(brief), ...wants.loops];

  const mutes = [...state.sessions.values()].filter(session => session.muted).map(session => session.id); // the app takes back what it still holds for one (a snooze)
  const sig = JSON.stringify([needs, replies, mutes]);

  if (sig === postState.last) return;
  postState.last = sig;
  post({ type: 'state', needs, replied: replies, mutes });
}
