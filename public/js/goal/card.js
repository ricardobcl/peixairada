// ---- a goal's card (2026-12-29): one for the whole of it ------------------------------------------------------------------
// Its main chat's card: a plate with a flag on its name's line, which says how much is done; under its title the most
// pressing thing in words; along its foot a bar for each part, by whose move it is. Its parts have none of their own
// (visible), so a goal of seven chats is one card of the list, and takes the place its most pressing part would have
// (goalRank).
const PART_SAID = {
  ...{ plan: 'not started', wait: 'waiting', ask: 'asking you', yours: 'your move', work: 'at work' },
  ...{ others: 'with somebody else', over: 'done' },
};

/** The most pressing thing of a goal: { k, html }. */
function goalPress(goal) {
  const parts = goalParts(goal);
  const of = kind => parts.filter(part => part.move.k === kind);
  const [ask] = of('ask');
  const [yours] = of('yours');
  const plan = of('plan').length;

  if (ask) {
    return { k: 'ask', html: `<b>Asks you:</b> ${ticks(esc(partAsks(ask) || `a question, in ${ask.title}`))}` };
  }

  if (yours) {
    const [pr] = yours.move.prs || [];

    return { k: 'yours', html: `<b>Your move:</b> ${esc(`${pr ? pr.label : yours.title}, ${yours.move.said}`)}` };
  }

  if (plan) {
    return { k: 'plan', html: `<b>A plan of ${plan} ${plan === 1 ? 'part' : 'parts'}</b> waits for your Start` };
  }

  if (goalWon(goal)) return { k: 'over', html: `All ${parts.length} done` };

  const said = ['work', 'others', 'wait'].flatMap(kind =>
    of(kind).length ? [`${of(kind).length} ${PART_SAID[kind]}`] : [],
  );

  return { k: 'work', html: esc(said.join(' · ') || 'No parts yet') };
}

function goalRow(session) {
  const goal = goalHeld(session.id);

  if (!goal) return '';
  const parts = goalParts(goal);
  const press = goalPress(goal);
  // the track in words, for whoever does not see it: `2 done, 1 at work`
  const kinds = Object.keys(PART_SAID).map(kind => [kind, parts.filter(part => part.move.k === kind).length]);
  const said = kinds.flatMap(([kind, count]) => (count ? [`${count} ${PART_SAID[kind]}`] : [])).join(', ');
  const tip = parts.map(part => `${part.title}: ${part.move.said || PART_SAID[part.move.k]}`).join('\n');

  return `<span class="vh">${said ? `${esc(said)}. ` : ''}</span><button type="button" class="glrow" data-goal title="${esc(`${tip || 'A goal with no parts yet'}\nOpen its sheet`)}"><span class="glsay" data-k="${press.k}">${press.html}</span></button>${goalTrack(goal)}`;
}

cardSlot('under', goalRow);

cardSlot('mark', session => goalPlate(session));

// a part that asks you gives the card its red edge; one of its parts open, the card is the one you are in
cardSlot('class', session => {
  const goal = goalHeld(session.id);

  if (!goal) return '';
  const asks = !asking(session) && !session.muted && goal.parts.some(part => part.move.k === 'ask');

  return ` hasgoal${goalCalls(goal) ? ' calls' : ''}${asks ? ' asking' : ''}${goal.parts.some(part => part.chat && part.chat === state.current) ? ' active' : ''}`;
});

document.getElementById('slist').addEventListener(
  'click',
  event => {
    const row = /** @type {Element} */ (event.target).closest('.glrow, .glplate');
    const session = row && state.sessions.get(/** @type {HTMLElement} */ (row.closest('.card')).dataset.id);

    if (!session) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    goalOpen(session);
  },
  true,
);
