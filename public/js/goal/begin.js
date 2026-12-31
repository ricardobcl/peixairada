// ---- how a goal begins, and what joins one (2026-12-29) --------------------------------------------------------------------
// By your words in any chat ("make this a goal", "split this in three"): its Claude has the tool for it. Here the presses
// that come to the same, for when you do not think of the words: a chat's menu, and the foot of one grown heavy, which
// type them for you. A chat there already joins a goal as a part of it, its past kept.
const goalNoWhy = session =>
  session.runOf
    ? 'a loop’s own chat'
    : !session.file
      ? 'nothing in it yet'
      : session.done
        ? 'it is done'
        : session.status === 'working'
          ? 'it is at work'
          : asking(session)
            ? 'it asks you something first'
            : '';

/** The words typed into it, asking its Claude for the plan. Whether they went. */
async function goalBegin(session, at) {
  used('press:goalBegin');

  try {
    await api('POST', `/api/sessions/${session.id}/goal`);
    return true;
  } catch (error) {
    note(at || $('#shead'), sentence(error.message), true);
    return false;
  }
}

/** A chat made a part of a goal, as it is. */
async function goalTake(goal, session, at) {
  used('press:goalTake');
  if (await goalDo(goal, 'take', { chat: session.id }, at)) note(seen($('#shead')), `Now a part of “${goal.aim}”`);
}

/** What a chat's menu has of goals: a card's, and the header's. */
function goalMenuRows(session, at = null) {
  if (!trialOn('goals')) return [];
  const its = goalsIn.get(session.id);

  if (its?.part) return [{ t: 'Its goal', sub: its.goal.aim, fn: () => goalOfPart(session) }];
  if (its) return [{ t: 'Its goal’s sheet', sub: its.goal.aim, fn: () => goalOpen(session) }];
  if (session.runOf) return [];
  const no = goalNoWhy(session);
  const open = state.goals.filter(goal => !goal.still);

  return [
    {
      t: 'Make it a goal',
      sub: no || 'its Claude lays out what is still open as parts, for you to read',
      off: !!no,
      fn: () => goalBegin(session, at),
    },
    ...(open.length && session.file
      ? [
          {
            t: 'Into a goal…',
            sub: 'a part of one under way, its past kept',
            fn: () => {
              const [left, top] = $('#ctxm')._at || [0, 0];

              ctxShow(
                [
                  { head: 'A part of which goal?' },
                  ...open.map(goal => ({
                    t: goal.aim,
                    sub: `${goalDone(goal)} of ${goalParts(goal).length} done`,
                    fn: () => goalTake(goal, session, at),
                  })),
                ],
                left,
                top,
                'goal',
              );
            },
          },
        ]
      : []),
  ];
}
