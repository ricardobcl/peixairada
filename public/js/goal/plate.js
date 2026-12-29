// ---- what a goal wears (2026-12-29) ----------------------------------------------------------------------------------------
// A plate in the ink with a flag on it, on its card and beside its title, a press on either its sheet; its parts as one
// track of bars. A shape and not a colour tells a goal: a metallic gold is Clauding's yellow to the eye. Gold says one
// thing, what is done, so the plate is gold once every part is.
const goalFlag = cls =>
  `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 14.5V2"/><path class="cloth" d="M3.5 2.5h9.5l-2.6 3.2 2.6 3.2H3.5z"/></svg>`;

const GOAL_FLAG = goalFlag('glflag');

/** Whether every part of a goal is done: what is gold of it all is, then. */
const goalWon = goal => goalParts(goal).length > 0 && goalDone(goal) === goalParts(goal).length;

/** How much of a goal is done, in the words of its plate; nothing with no parts. */
const goalCount = goal =>
  goalWon(goal) ? 'Reached' : goalParts(goal).length ? `${goalDone(goal)} of ${goalParts(goal).length}` : '';

/** Its parts as one track, a bar each by whose move it is; the words are said beside it. */
const goalTrack = goal =>
  goalParts(goal).length
    ? `<span class="gltrack" aria-hidden="true">${goalParts(goal)
        .map(part => `<i data-k="${part.move.k}"></i>`)
        .join('')}</span>`
    : '';

/** How many repos a goal is worked on in, its main chat's among them. */
const goalRepos = goal =>
  new Set(
    [goal.chat, ...goalParts(goal).map(part => part.chat)]
      .map(id => projDir(state.sessions.get(id)?.cwd))
      .filter(Boolean),
  ).size;

/** The head of a goal's sheet: how much is done, large, beside the goal itself, over its track. */
function goalScore(goal) {
  const all = goalParts(goal).length;

  return `<header class="glscore palette-dark${goalWon(goal) ? ' won' : ''}"><div><p class="glnum"><b>${goalDone(goal)}</b> ${all ? `of ${all}` : 'parts'}<span class="vh">${all ? ` ${all === 1 ? 'part' : 'parts'} done` : ''}</span></p><div><h2>${ticks(esc(goal.aim))}</h2>${goal.doneWhen ? `<p>Reached when ${ticks(esc(goal.doneWhen))}</p>` : ''}</div></div>${goalTrack(goal)}</header>`;
}

/** The plate of the goal a chat holds, on its card, or beside its title (`head`). */
function goalPlate(session, head = false) {
  const goal = goalHeld(session.id);

  if (!goal) return '';
  const count = goalCount(goal) || (head ? 'no parts yet' : '');
  const tag = head ? 'button' : 'span';

  return `<${tag}${head ? ' type="button"' : ''} class="glplate${head ? ' big' : ''}${goalWon(goal) ? ' won' : ''}" title="${esc(`A goal: ${goal.aim}\nOpen its sheet`)}">${GOAL_FLAG}<span>Goal</span>${count ? `<em>${count}</em>` : ''}</${tag}>`;
}

const PLATE_TITLE = 90; // the title's room before its goal's plate gives any of its own

/** Beside a title cut short, the plate gives its count, then its place: ··· has a row for the sheet whatever. */
function fitPlate(plate, title) {
  if (!title) return; // its box, while you rename the chat
  const room = title.clientWidth;
  const lacks = Math.min(title.scrollWidth, PLATE_TITLE) - room;

  if (lacks <= 0) return;
  const count = plate.querySelector('em')?.offsetWidth || 0;

  plate.dataset.fit = lacks > count ? '2' : '1';
}

$('#shead').addEventListener('click', event => {
  const session = /** @type {Element} */ (event.target).closest('.glplate') && state.sessions.get(state.current);

  if (session) goalOpen(session);
});
