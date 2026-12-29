// ---- projects ----------------------------------------------------------------------
// A project is a folder — the registry cwd, which is the stable repo path — or a name you gave to
// a set of folders (multi-repo work, an investigation). A chat lives in its folder and in every
// custom project that claims that folder. "ALL" is the flat list, newest first.
const ALL = 'all';
const inFolder = (cwd, folder) => !!cwd && (cwd === folder || cwd.startsWith(`${folder.replace(/\/$/, '')}/`));
// A chat in a worktree inside a repo, `<repo>/.claude/worktrees/<name>`, is the repo's (2026-10-13): a folder project
// is keyed by the repo, so its pins, its hiding, its name and its chats are the repo's — a named project took it by
// its prefix already (inFolder), and its colour by the repo's name (colorKey). Its branch is a chip on its card.
const projDir = cwd => (cwd ? cwd.replace(/\/\.claude\/worktrees\/[^/]+(?:\/.*)?$/, '') : cwd);

const inProject = (session, project) =>
  project.key === ALL ||
  (project.custom
    ? project.cwds.some(folder => inFolder(session.cwd, folder))
    : (projDir(session.cwd) || '?') === project.key);

const scopedOn = session => !!session.cwd && prefs.project !== ALL && inProject(session, projectStub(prefs.project)); // the list narrowed to what holds this chat, a folder or a named set

const REPO_FUN =
  '<svg class="fun" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.75 2.5h12.5a.5.5 0 0 1 .38.82L10 8.9v4.35a.5.5 0 0 1-.28.45l-2.5 1.2A.5.5 0 0 1 6.5 14.45V8.9L1.37 3.32a.5.5 0 0 1 .38-.82Z" /></svg>';

const projectStub = key =>
  key === ALL
    ? { key }
    : key.startsWith('c:')
      ? { key, custom: true, cwds: state.projects.find(project => `c:${project.id}` === key)?.cwds || [] }
      : { key };

// The same rules as the lane board had: empty live panels and stale chats older than 30 days hide unless asked.
// Taken off the board by ⌥⌘N's ✕ (2026-09-22): the key is a folder's cwd or `c:<id>`, the pins' own spelling, and the
// server keeps the list (state.json), so every browser and the app agree. It takes the row out of every picker (and,
// while there was one, the projects column) — the chats themselves are untouched and still show under ALL, because
// hiding a folder is tidying an index, not throwing work away. The cog is the way back.
const isHidden = key => state.hidden.includes(key);

// A pinned project leads ⌥⌘P's and ⌥⌘N's lists, in the order pinned, and a pinned folder stays in them with no chat on
// the board (projectList). Same keys as the hidden, kept by the server as a whole list each time (PUT /api/pins), so
// every browser and the app agree. Set from a card's menu, the launcher, the open chat's properties and the pin beside
// a name in ⌥⌘P.
const projPinned = key => state.pins.includes(key);

function pinProject(key, name, on, anchor = null) {
  const was = state.pins;
  const said = on ? `${name} pinned: first in ⌥⌘P and ⌥⌘N` : `${name} unpinned`;

  state.pins = [...was.filter(pin => pin !== key), ...(on ? [key] : [])];
  renderBoard();
  $('#prioSay').textContent = said;
  if (anchor) note(anchor, said);

  api('PUT', '/api/pins', { pins: state.pins }).catch(error => {
    state.pins = was;
    renderBoard();
    note(anchor || $('#slist'), `Not ${on ? 'pinned' : 'unpinned'}: ${error.message}`, true);
  });
}

// A live chat with no transcript yet is a card too, when it is yours to type into (2026-09-27): the
// drawer's — ＋, or /clear, which gives the process a new id and an empty chat — and a claude in a terminal
// elsewhere. VS Code's empty panels stay hidden: it mounts one per tab it restores, and none of them was ever asked
// anything. The card's time and place are the chat's start (`startedAt`, the server's), until a first word lands.
// Ticked done, an empty chat is gone at once (2026-09-27): Done ends its claude, and there is nothing in it to read
// or resume. The server's copy, for what the fish is told: onList (server/fish/brief.mjs). Change both.
/** Whether a chat is on the board: found, asked after, told to the fish. */
function onBoard(session) {
  if (session.removed) return false; // deleted from the board (2026-11-04): only ⌥⌘K, typed, finds it
  if (session.runOf && !session.runOf.shown) return false; // a loop's run (2026-12-14): its loop's page has it
  if (!session.lastActivity) return session.alive && !session.done && !inVsCode(session);

  if (!session.alive && !session.done && Date.now() - new Date(session.lastActivity).getTime() > STALE_MAX_AGE_MS) {
    return false;
  }

  return true;
}

/** Whether it has a card of its own (2026-12-29): a goal's part has not, its goal's card stands for it (goal/state.js). */
const visible = session => onBoard(session) && !partOfGoal(session.id);

// One order everywhere: the chat whose last *word* is newest first — yours or Claude's, whichever came later
// (2026-09-27; your last touch alone before, so a reply landing did not move a card). Yours is a prompt, an answer to
// its question, an interrupt; Claude's is the reply that ends a turn — not each tool call on the way, so a clauding
// card does not climb with every step. A session whose tail held neither (boot reads only the end of a long
// transcript) falls back to its last activity, not the bottom.
// A PR come round to you is a word too (2026-09-28): the chat rises to the top of its group, under today's line, from
// when the board learnt of the move (the server's turn.movedAt) — the server's copy agrees. At the PR's home alone.
// Not on a chat done for good (2026-10-11): its PRs are forgotten.
// A snooze ended by itself is one too (2026-11-24, round XXX's H1: the server's `wokeAt`): back at the top of its lane.
const movedAt = session =>
  session.forGood
    ? ''
    : (session.prs || []).reduce(
        (latest, pr) => (callsYou(pr) && pr.turn.movedAt > latest ? pr.turn.movedAt : latest),
        '',
      );

// Kept per summary (a new object with every update): the sort asked it twice a comparison, a thousand times a render.
const words = new WeakMap();

const ownWordAt = session => {
  let at = words.get(session);

  if (at === undefined) {
    const user = String(session.lastUserAt || '');
    const reply = String(session.lastReplyAt || '');
    const moved = movedAt(session);

    at = (user > reply ? user : reply) || String(session.lastActivity || '') || String(session.startedAt || '');
    if (moved > at) at = moved;
    if (String(session.wokeAt || '') > at) at = String(session.wokeAt);
    words.set(session, at);
  }

  return at;
}; // an empty chat: its start

const wordAt = session => goalWordAt(session, ownWordAt(session)); // a goal's card: its parts' too, past what is kept

const byWord = (left, right) => {
  const leftAt = wordAt(left);
  const rightAt = wordAt(right);

  return leftAt < rightAt ? 1 : leftAt > rightAt ? -1 : 0;
}; // ISO strings: no collation needed

const timeTip = session =>
  !session.lastActivity
    ? session.startedAt
      ? `started ${rel(session.startedAt)} ago · no messages yet`
      : ''
    : `last activity ${rel(session.lastActivity)} ago${session.lastUserAt ? ` · you last wrote ${rel(session.lastUserAt)} ago` : ''}${session.lastReplyAt ? ` · Claude last replied ${rel(session.lastReplyAt)} ago` : ''}${movedAt(session) ? ` · a PR came round to you ${rel(movedAt(session))} ago` : ''}`;

// Three states since 2026-09-20, and done is *only* the tick (asked later that day; the first cut folded
// stale into done): a chat with no live process is ready — resume it and it carries on. The dot still says
// stale in grey and the card is dimmed a touch, so you know a resume is coming before you click. Clauding
// is working; ready is everything else, a pending question included (the card still says *asking you*).
// The server keeps the finer statuses for notifications and the app's badge.
const bucket = session => (session.done ? 'done' : session.status === 'working' ? 'working' : 'ready');
// The two states that live *inside* a bucket and the card draws its edge from: a question waiting on your answer
// (still a ready chat — the filters see 'ready'), and a monitor or background command of its own still running.
const asking = session => session.alive && !session.done && session.status === 'needs-input';
// A muted chat keeps its card's truth, the red edge too, and calls you on nothing else (2026-11-02): not the Dock, the
// title, the menu bar, the bar's red or the lines of news.
const askingLoud = session => asking(session) && !session.muted;
