// A tick the page drew before the server had it is held (2026-12-05, night): every summary that lands — a push, a
// snapshot, a fetch's answer — keeps the page's `done` till one carries it, else a push the server sent before it read
// the POST puts the card back, and home, with nothing else to do, opens the chat again. Kept TICK_HOLD_MS past the
// POST's answer at most: a chat ticked out of sight may never be pushed.
const ticking = new Map(); // chat id → { done, until, server }: `server` the server's own word, a refusal's to put back
const TICK_HOLD_MS = 1000;

function heldTick(session) {
  const held = session && ticking.get(session.id);

  if (!held) return session;

  if (!!session.done === held.done || performance.now() > held.until) ticking.delete(session.id);
  else {
    held.server = session.done;
    session.done = held.done;
  }

  return session;
}

const endsAsked = new Set(); // the chats being asked: a second press waits for the first's answer

const hasDrawers = session => !!drawerOf(session) || shellsOf(session).length > 0;

/** What else a chat's end would take, in words, asked of its drawers (server/terminals/ends.mjs). No answer is none: the
 *  press goes on by what the page knows. */
const askEnds = id =>
  api('GET', `/api/sessions/${id}/ends`).then(
    ({ draft, runs }) => [...(draft ? ['a draft of yours'] : []), ...runs.map(run => `${run} in its ${shName()}`)],
    () => [],
  );

/** Runs `go` with that: at once for a chat with no drawer here, or told already. */
function withEnds(id, go) {
  const session = state.sessions.get(id);

  if (!session || foundEnds.has(id) || !hasDrawers(session)) return go(foundEnds.get(id) || []);
  if (endsAsked.has(id)) return;
  endsAsked.add(id);

  askEnds(id).then(found => {
    endsAsked.delete(id);
    go(found);
  });
}

function tickDone(id, done, anchor, mark = null, forGood = false) {
  if (!done) return tickNow(id, false, anchor, mark);

  withEnds(id, found => {
    if (tickGate(id, mark || anchor, found)) tickNow(id, true, anchor, mark, forGood);
  });
}

function tickNow(id, done, anchor, mark = null, forGood = false) {
  const go = () => {
    // The page's copy first (2026-12-05): the card goes to Done with the move, not on the server's push a round trip and
    // its 80 ms later (schedulePush); the push says the same and draws nothing. Refused, it is put back.
    const session = state.sessions.get(id);
    const open = id === state.current;

    // a tick that can be taken back (2026-12-12): its line says for how long — asked while the card is still where it
    // stood, told what the move opened after it (`how.next`) —, and the server marks the chat done at once but ends its
    // claude and its drawer only after that, unless it is unticked first
    const how = { open, next: null };
    const hold = done ? undoHold(id, how) : 0;

    ticking.set(id, { done, until: Infinity, server: session?.done });
    if (done) lpOffer(session); // a loop of its own: Home asks for a day whether to keep it (loops.js)
    if (session) session.done = done;
    if (done) tickedAt.set(id, performance.now()); // its new node in an open Done lane dims over the slide (flareLanded)
    if (done && open && !prefs.space) moveOn(id); // Space has no list to move on to: any tick there leaves the chat open (2026-11-23; every one, 2026-11-24)
    how.next = open ? state.current : null;
    renderBoard();

    api('POST', `/api/sessions/${id}/done`, {
      done,
      ...(forGood && done ? { forGood } : {}),
      ...(hold ? { hold } : {}),
    }) // the card the click was on is redrawn by the move
      .then(() => {
        const held = ticking.get(id);

        if (held) held.until = performance.now() + TICK_HOLD_MS;
      })
      .catch(err => {
        const held = ticking.get(id);
        const now = state.sessions.get(id);

        ticking.delete(id);

        // the guess back to the server's word on whichever copy is current (2026-12-07): a push since replaced the one
        // ticked, and held the guess on it; a push that said the same as the guess left nothing to put back
        if (held && now && !!now.done === held.done) {
          now.done = held.server;
          renderBoard();
        }

        note(
          anchor.isConnected ? anchor : document.querySelector(`#slist > .card[data-id="${id}"]`),
          `Could not tick it: ${err.message}`,
          true,
        );
      });
  };

  if (!done || !mark || REDUCED.matches) return go();
  if (mark.classList.contains('tk')) return; // a second click while it draws
  mark.classList.add('tk');
  noteMotion(id, 'tick');
  lastTickAt = performance.now();
  mark.animate([{ scale: 0.7 }, { scale: 1 }], { duration: TICK_SPRING_MS, easing: SPRING, id: 'tick' });
  afterStroke(mark, go); // the open chat moves on with it: a move first would redraw the card, the mark with it
}

// The move waits for the mark's stroke to be whole (2026-12-14), not TICK_MS alone: on a page busy as the click lands
// the stroke's first frame comes late, and on the timer alone the card folded or moved with its ✓ still undrawn, to be
// drawn as it folded (tick-motion, on CI's runner and now and then here). TICK_MS at least, as before; TICK_MAX_MS at
// most, so a stroke that never runs holds nothing up. `go` runs once.
function afterStroke(mark, go) {
  let gone = false;

  const once = () => {
    if (gone) return;
    gone = true;
    go();
  };

  const stroke = mark
    .getAnimations({ subtree: true })
    .find(anim => anim instanceof CSSAnimation && anim.animationName === 'tkdraw');

  Promise.all([
    new Promise(resolve => setTimeout(resolve, TICK_MS)),
    stroke?.finished.catch(() => null), // cancelled, its node redrawn: nothing left to wait for
  ]).then(once);

  setTimeout(once, TICK_MAX_MS);
}

// ---- a tick's place says Done · Undo (2026-12-12), a delete's Deleted · Undo (2026-12-14) -------------------------
// Either is the server's at once, but what it ends — the chat's claude, its drawer — waits out the line (`hold`), so
// Undo gives back the chat as it was, still running.
const UNDO_MS = 4000;
const tickUndos = new Map(); // chat → the cards it stood between, whether it was the open one and what was opened for it, its timer

/** Where a chat being ticked or deleted stands, kept for its line; how long the server holds off its ends — none in
 *  Space, where no card shows it, or for a pinned card ticked, which stays where it is, dimmed.
 *  @param {string} id
 *  @param {{ open: boolean, next: string | null, gone?: { done: boolean } }} how — `next` filled in once the move is
 *    made; `gone`: deleted, and whether it was ticked */
function undoHold(id, how) {
  if (prefs.space) return 0;

  const card = document.querySelector(`#slist > .card[data-id="${CSS.escape(id)}"]`);

  if (!card || (card.classList.contains('inprio') && !how.gone)) return 0;

  let last = false; // the last of its lane: the next card is another's, under its own head

  const near = step => {
    for (let el = card[step]; el; el = el[step]) {
      if (el.matches('.card[data-id]')) return el.dataset.id;
      if (step === 'nextElementSibling' && el.matches('.lane')) last = true;
    }

    return null;
  };

  clearTimeout(tickUndos.get(id)?.timer);

  tickUndos.set(id, {
    before: near('nextElementSibling'),
    after: near('previousElementSibling'),
    last,
    how,
    timer: setTimeout(() => {
      tickUndos.delete(id);
      renderBoardSoon();
    }, UNDO_MS),
  });

  return UNDO_MS;
}

/** The list's items, with a line where each chat just ticked or deleted stood — once the server has it so, never both;
 *  where neither neighbour is left (the only card, a query's one match), at the top. */
function undoRows(items) {
  for (const [id, undo] of tickUndos) {
    const session = state.sessions.get(id);

    const { gone } = undo.how;

    if (gone ? !session?.removed : !session?.done || session.removed) continue;

    const next = items.findIndex(item => item.id === undo.before);
    const prev = items.findIndex(item => item.id === undo.after);
    let index = next >= 0 ? next : prev >= 0 ? prev + 1 : 0;

    if (next >= 0 && undo.last) {
      while (index > 0 && !items[index - 1].id) index--;
    } // at its own lane's end, not under the next one's head
    else if (next >= 0 && items[index - 1]?.key?.startsWith('day:')) {
      index--;
    } // over the next card's day, not under it

    items.splice(index, 0, {
      key: `undo:${id}`,
      html: `<div class="gsep gundo${gone ? ' gone' : ''}" data-undo="${esc(id)}" role="status"><i aria-hidden="true"></i><span><b>${gone ? 'Deleted' : 'Done'}</b>${esc(session.title || '')}</span><button type="button">Undo</button></div>`,
    });
  }
}

$('#slist').addEventListener(
  'click',
  event => {
    const undo = /** @type {Element} */ (event.target).closest('.gundo button')?.closest('.gundo');

    if (!undo) return;
    event.stopImmediatePropagation();
    event.preventDefault();

    const id = undo.dataset.undo;
    const was = tickUndos.get(id);
    const reopen = () => was?.how.open && state.current === was.how.next && openSession(id); // back to it, unless you have gone elsewhere since

    clearTimeout(was?.timer);
    if (was?.how.gone) return void undelete(id, was.how.gone, reopen);
    tickUndos.delete(id);
    tickDone(id, false, undo);
    reopen();
    renderBoard();
  },
  true,
);

/** A delete taken back: the line stays till the server has put the chat back, and its card comes as the line goes. */
async function undelete(id, gone, reopen) {
  const back = await restoreChat(id);
  const session = state.sessions.get(id);

  tickUndos.delete(id);

  if (back && session) {
    Object.assign(session, { removed: false, done: gone.done }); // the push that says so is a moment behind
    reopen();
  }

  renderBoard();
}

// Delete from the board (2026-11-04; ⌥-click on any card's button, a card's menu, ···, the launcher): whatever the chat is
// doing, its claude ended, its transcript left where it is. What it would interrupt asks once more, as a watching chat's ✓
// does; an idle or ended chat goes at once. ⌥⌘K, typed, finds it, and a word in it, a resume or Put it back brings it back.
const removeEnds = (session, found = foundEnds.get(session.id) || []) => {
  const turn = !session.alive ? '' : session.status === 'working' ? 'its turn' : asking(session) ? 'its question' : '';

  return turn ? [turn, ...found].join(' and ') : session.alive ? watchEnds(session, found) : found.join(' and ');
};

function removeGate(id, anchor, found) {
  const session = state.sessions.get(id);
  const ends = session && removeEnds(session, found);

  if (delArmedOn(id) || !ends) {
    delArmed.delete(id);
    foundEnds.delete(id);
    return true;
  }

  delArmed.set(id, performance.now() + ARM_MS);
  foundEnds.set(id, found);
  noteMotion(id, 'arm');

  if (!anchor?.closest?.('#slist .card')) {
    note(anchor?.isConnected ? anchor : $('#shead'), `Deleting it ends ${ends}. Ask again to delete it`);
  }

  setTimeout(() => {
    if (delArmed.has(id) && !delArmedOn(id)) {
      delArmed.delete(id);
      foundEnds.delete(id);
      renderBoard();
    }
  }, ARM_MS + 30);

  renderBoard();
  return false;
}

function removeChat(id, anchor, mark = null) {
  withEnds(id, found => {
    if (removeGate(id, mark || anchor, found)) removeNow(id, anchor, mark);
  });
}

function removeNow(id, anchor, mark) {
  const go = () => {
    const open = id === state.current;
    const how = { open, next: null, gone: { done: !!state.sessions.get(id)?.done } };
    const hold = undoHold(id, how); // asked while its card still stands, as a tick's

    if (open) {
      if (prefs.space) leaveChat();
      else moveOn(id);
    } // Space: nothing to move on to, the chat leaves

    how.next = open ? state.current : null;

    api('POST', `/api/sessions/${id}/remove`, hold ? { hold } : {}).catch(err =>
      note(anchor?.isConnected ? anchor : $('#shead'), `Could not delete it: ${err.message}`, true),
    );
  };

  if (!mark || REDUCED.matches) return go();
  if (mark.classList.contains('tk')) return; // a second click while it draws
  mark.classList.add('tk', 'fg');
  noteMotion(id, 'delete');
  mark.animate([{ scale: 0.7 }, { scale: 1 }], { duration: TICK_SPRING_MS, easing: SPRING, id: 'tick' });
  afterStroke(mark, go);
}

/** A chat whose delete could not end what runs in it, said once its hold was over: it is back on the board. */
const removeFailed = ({ id, error }) =>
  note($('#shead'), `Could not delete “${state.sessions.get(id)?.title || 'a chat'}”: ${error}`, true);

/** Whether the server put it back. */
const restoreChat = id =>
  api('POST', `/api/sessions/${id}/remove`, { undo: true }).then(
    () => true,
    err => {
      note($('#shead'), `Could not put it back: ${err.message}`, true);
      return false;
    },
  );

// ⌥ held (2026-10-11): a card's button under the pointer shows delete's ✕ (2026-11-04). Off the keys, and off the pointer's own
// events too — in the app a key pressed with a page of the pane in front never reaches this one.
const altHeld = on => {
  if (on !== document.documentElement.hasAttribute('data-alt')) {
    document.documentElement.toggleAttribute('data-alt', on);
  }
};

addEventListener(
  'keydown',
  event => {
    if (event.key === 'Alt') altHeld(true);
  },
  true,
);

addEventListener(
  'keyup',
  event => {
    if (event.key === 'Alt') altHeld(false);
  },
  true,
);

addEventListener('pointermove', event => altHeld(event.altKey), { capture: true, passive: true });
addEventListener('blur', () => altHeld(false));

// The open chat ticked or deleted: the card below as shown, else above, over done and snoozed cards — and with none left to do in
// the list, home, never the chat left open (2026-12-05). Its card not drawn (a shut lane, a filter, a person —
// ticked from a banner, ··· or ⌥⌘L): the first card to do from the top, home only with none (2026-12-07).
function moveOn(id) {
  const cards = [...document.querySelectorAll('#slist > .card')];
  const index = cards.findIndex(card => card.dataset.id === id);

  const open = card => !card.classList.contains('done') && card.dataset.rank !== 'snoozed';

  const next =
    index < 0 ? cards.find(open) : cards.slice(index + 1).find(open) || cards.slice(0, index).reverse().find(open);

  if (next) openSession(next.dataset.id);
  else leaveChat();
}

// Its way back (2026-12-05): home with nothing to do, the first chat to want you again opens — a reply, a question, a ↩,
// a new chat. What counts is the list in view's (the project, a filter, a person) in a lane that wants you or works —
// asking, clauding, watching, ready —, a muted chat neither. Never in Space, behind a modal dialog or out
// of sight: opening a chat marks it seen, and the badge would lose a reply no one saw; it waits for the page in view
// (lookedAt, the 30 s tick). `homeWatch.idle`: home seen with nothing to do, nothing opened since.
function homeWatch(project) {
  if (state.current || prefs.space || !state.snapshots || !$('#home')) {
    homeWatch.idle = false;
    return;
  }

  const flt = listFilter();
  const pool = (project?.sessions || []).filter(session => !flt || flt.test(session));
  const who = prefs.person && pool.some(session => hasPerson(session, prefs.person)) ? prefs.person : null;

  const wants = pool
    .filter(session => !session.muted && RANK[rankOf(session)] <= RANK.ready && (!who || hasPerson(session, who)))
    .sort((left, right) => RANK[rankOf(left)] - RANK[rankOf(right)] || byWord(left, right));

  if (!wants.length) {
    homeWatch.idle = true;
    return;
  }

  if (!homeWatch.idle || document.querySelector('dialog:modal')) return;
  if (document.visibilityState !== 'visible') return;
  // nor under your hands (2026-12-07): a box with the keys — the people chat's, not modal — would
  // lose them to the drawer of the chat that opens; looked at again on the next draw
  if (document.activeElement?.closest?.('input, textarea, select, [contenteditable], .xterm')) return;
  homeWatch.idle = false;
  const { id } = wants[0];

  setTimeout(() => {
    if (!state.current && $('#home')) openSession(id, { locate: true });
  }); // after this draw: the open draws the board again
}
