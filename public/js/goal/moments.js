// ---- a goal's moments (2026-12-29) -------------------------------------------------------------------------------------
// What happens to a goal is seen as it happens, once: a chat made a goal has its plate stamped on, a part done has its bar
// pop as it turns gold, and a goal reached has a light pass over its card, its plate and its sheet's head, its bars in turn.
// That one is played again where you were away, the first time you open its chat with the keys in the window, which is
// when the board is told you saw it: the status bar's fish is gold till then (swimAt). Nothing of it goes on.
const GOAL_EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)'; // tokens.css's --ease-out

const gm = {
  made: new Set(), // goals new since the last play, by id
  done: new Map(), // …with parts done since → their numbers
  won: new Set(), // …reached
  told: new Set(), // the reachings the board was told you saw
  frame: 0,
};

/** A goal as it was and as it is: what of it is to be seen. */
function goalMoved(goal, had) {
  if (!had) gm.made.add(goal.id);
  if (had && goal.reached && !had.reached && !goal.seen) gm.won.add(goal.id);

  const over = goal.parts
    .filter(part => part.move.k === 'over')
    .filter(part => ((was = null) => was && was.move.k !== 'over')(had?.parts.find(one => one.n === part.n)))
    .map(part => part.n);

  if (over.length) gm.done.set(goal.id, [...(gm.done.get(goal.id) || []), ...over]);
  goalPlaySoon();
}

/** Two frames on: the card, the header and the sheet are drawn as they are now. */
function goalPlaySoon() {
  if (gm.frame || !(gm.made.size || gm.done.size || gm.won.size)) return;

  gm.frame = requestAnimationFrame(() => {
    gm.frame = requestAnimationFrame(() => {
      gm.frame = 0;
      for (const goal of state.goals) goalPlay(goal);
      for (const kind of [gm.made, gm.done, gm.won]) kind.clear();
    });
  });
}

function goalPlay(goal) {
  const made = gm.made.has(goal.id);
  const won = gm.won.has(goal.id);
  const done = gm.done.get(goal.id) || [];

  if (REDUCED.matches || !(made || won || done.length)) return;
  const card = document.querySelector(`#slist > .card[data-id="${goal.chat}"]`);
  const head = state.current === goal.chat ? document.querySelector('#shead .glplate') : null;
  const score = gsh.id === goal.id ? document.querySelector('#goalv:not([hidden]) .glscore') : null;

  noteMotion(goal.chat, won ? 'goal-won' : made ? 'goal-made' : 'goal-part');
  if (made) for (const plate of [card?.querySelector('.glplate'), head]) plate && goalStamp(plate);
  if (won) for (const place of [card, head, score]) place && goalSheen(place);
  const parts = goalParts(goal);

  for (const place of [card, score]) {
    place?.querySelectorAll('.gltrack i').forEach((bar, index) => {
      if (won) goalPop(bar, index * 70);
      else if (done.includes(parts[index]?.n)) goalPop(bar);
    });
  }
}

const goalStamp = plate =>
  plate.animate(
    [
      { transform: 'scale(2.1) rotate(-7deg)', opacity: 0, easing: GOAL_EASE },
      { transform: 'scale(.93)', opacity: 1, offset: 0.55, easing: GOAL_EASE },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 500, id: 'goal-made' },
  );

const goalPop = (bar, delay = 0) =>
  bar.animate(
    [
      { transform: 'scale(.2, 1)', easing: GOAL_EASE },
      { transform: 'scale(1.06, 2.1)', offset: 0.6, easing: GOAL_EASE },
      { transform: 'none' },
    ],
    { duration: 620, delay, fill: 'backwards', id: 'goal-part' },
  );

/** One light over a place, on a veil of its own that goes with it. */
function goalSheen(place) {
  const veil = html2el('<i class="glsheen" aria-hidden="true"><b></b></i>');
  const gone = () => veil.remove();

  place.append(veil);

  veil.firstElementChild
    .animate([{ transform: 'translateX(-130%) skewX(-18deg)' }, { transform: 'translateX(330%) skewX(-18deg)' }], {
      duration: 1150,
      delay: 150,
      fill: 'both',
      easing: 'cubic-bezier(0.3, 0, 0.3, 1)',
      id: 'goal-won',
    })
    .finished.then(gone, gone);
}

/** The goals reached whose chat you have not opened since, but for those you quieted. */
const goalsWon = () =>
  state.goals.filter(goal => {
    const main = state.sessions.get(goal.chat);

    return goal.reached && !goal.seen && !goal.still && main && !main.muted && !asleep(main);
  });

/** The open chat's goal, reached: you see it now, and the board is told. */
function goalSeen() {
  const goal = goalHeld(state.current);

  if (!goal?.reached || goal.seen || gm.told.has(goal.reached)) return;
  if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
  gm.told.add(goal.reached);
  gm.won.add(goal.id);
  goalPlaySoon();
  api('POST', `/api/goal/${goal.id}/seen`).catch(() => gm.told.delete(goal.reached)); // said again at your next look
}

for (const event of ['focus', 'visibilitychange']) window.addEventListener(event, goalSeen, true);
