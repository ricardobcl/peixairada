// ---- a PR's next step (2026-12-14): the server's prStep, said one way on every surface ------------------------------
// reply · fix · review · merge · wait · draft · done — the first that holds (server/prs/step.mjs), with its reason
// (`pr.step.why`). A square wears its step's colour and mark, a card's line and the header's chip its word, the
// properties and the PRs place group by it. What needs you of a chat's PRs is the four first, on the chat the PR lives
// on (`pr.home`, the server's ties); a review asked a first time, of a PR you never touched, is the PRs place's alone.
const STEP_ORDER = ['reply', 'fix', 'review', 'merge', 'wait', 'draft', 'done'];
const STEP_NEEDS = ['reply', 'fix', 'review', 'merge'];
const ROUND_STEPS = ['reply', 'review']; // a round of yours, which can be let go; a fix or a merge is GitHub's word

const STEP_SAY = {
  reply: 'Reply',
  fix: 'Fix',
  review: 'Review',
  merge: 'Merge',
  wait: 'Waiting',
  draft: 'Draft',
  done: 'Done',
};

// what each asks of you, for a reader and a title
const STEP_MEANS = {
  reply: 'someone wrote after your last word, or a thread waits on you',
  fix: 'its checks fail, it conflicts, or it is behind its base',
  review: 'your review is asked, or it was pushed since you reviewed it',
  merge: 'approved, its checks not failing, nothing in its way',
  wait: 'nobody waits on you',
  draft: 'still a draft',
  done: 'merged or closed',
};

// the marks, strokes on a 12 px grid as the tab strip's are: a turned arrow, a cross, an eye's ring, a tick
const STEP_MARK = {
  reply: '<path d="M9.5 9V6.5a1.5 1.5 0 0 0-1.5-1.500H3M5 3 3 5l2 2"/>',
  fix: '<path d="m3.500 3.500 5 5M8.500 3.500l-5 5"/>',
  review: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="6" r=".6" fill="currentColor" stroke="none"/>',
  merge: '<path d="M2.800 6.300 5 8.500 9.200 3.800"/>',
};

const stepIcon = kind =>
  STEP_MARK[kind]
    ? `<svg class="sti" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${STEP_MARK[kind]}</svg>`
    : '';

/** A PR's step as the server said it; before it has (a row kept from before, no look yet), what its state and turn say. */
const stepK = pr =>
  pr.step?.k ||
  (pr.state === 'merged' || pr.state === 'closed'
    ? 'done'
    : pr.state === 'draft'
      ? 'draft'
      : pr.state === 'open'
        ? pr.turn?.you
          ? pr.turn.mine
            ? 'reply'
            : 'review'
          : 'wait'
        : '');

const stepWhy = pr => pr.step?.why || (pr.turn?.you ? pr.turn.why : '') || '';

/** Whether a PR needs you on this chat: at home here, its step one of yours, and the board not looking at it first. */
const needsYou = pr =>
  pr.home !== false && !pr.held && STEP_NEEDS.includes(stepK(pr)) && !(stepK(pr) === 'review' && !pr.turn?.you);

/** When a PR's step came: the move to you, else GitHub's last word on it. A turn that is nobody's move is stamped with
 *  the moment the board first looked, which says nothing of the PR. */
const stepAt = pr => String((pr.turn?.you && pr.turn.movedAt) || pr.updated || '');

const byStep = (left, right) =>
  STEP_ORDER.indexOf(stepK(left)) - STEP_ORDER.indexOf(stepK(right)) || stepAt(right).localeCompare(stepAt(left));

// A draw asks this of every chat several times over — its card's line, its counts, the number by its squares, the
// rail's mark, home —, and a board of hundreds draws many times a second: kept per list of PRs, which a chat's
// summary replaces whole and nothing on the page edits. Read it, never sort or change it in place.
const needKept = new WeakMap();
const NONE = Object.freeze([]);

/** The chat's PRs that need you, the most pressing first: by step, then the newest move. None on a ticked chat. */
function needing(session) {
  if (session.done || !session.prs?.length) return NONE;
  let kept = needKept.get(session.prs);

  if (!kept) needKept.set(session.prs, (kept = Object.freeze(session.prs.filter(needsYou).sort(byStep))));
  return kept;
}

/** …counted by step, in the steps' order: [[step, how many]…], the ones with none left out. */
const stepCounts = prs =>
  STEP_ORDER.map(kind => [kind, prs.filter(pr => stepK(pr) === kind).length]).filter(([, count]) => count);

/** The PR a click on a chat's line goes to in the timeline: the one it names, when its step is a round with a move to
 *  show — a reply to a word or a push, a review asked again. A fix or a merge has none, nor a thread alone: the
 *  properties at that step then (prsShow). */
function moveOf(session, step) {
  const pr = needing(session).find(entry => stepK(entry) === step);

  return pr && ROUND_STEPS.includes(step) && pr.turn?.you ? pr : null;
}

/** A step's word as a tag, in its colour. */
const stepTag = (kind, cls = 'stg') =>
  `<b class="${cls}" data-step="${kind}">${stepIcon(kind)}${STEP_SAY[kind] || kind}</b>`;

/** Counts by step as a row of small buttons — a card's line, the header past eight PRs: each opens the properties at
 *  its step (gpShowStep). */
const stepCountsHtml = (prs, marks = false) =>
  stepCounts(prs)
    .map(
      ([kind, count]) =>
        `<button type="button" class="stc" data-step="${kind}" title="${esc(`${count} to ${STEP_SAY[kind].toLowerCase()} — ${STEP_MEANS[kind]}\nclick: list them`)}">${marks ? stepIcon(kind) : ''}<b>${count}</b>${marks ? `<span class="vh"> to ${STEP_SAY[kind].toLowerCase()}</span>` : ` ${STEP_SAY[kind].toLowerCase()}`}</button>`,
    )
    .join('');
