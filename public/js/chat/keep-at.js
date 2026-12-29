// ---- a chat that reviews, made to keep going (2026-12-14; in the chat itself since 2026-12-27) ---------------------------
// A review is rounds: its author pushes, you look again. A chat that reviews someone's PR keeps going at your press as it
// does at your words (keeps.js), on your list: a row of the header's menu, a row of the launcher, and — for a chat begun
// with "review" and a PR's link (`toReview`) — an offer under its header, let go for that chat by its ×. The same line
// says of a loop's own chat, opened from Loops, whose it is, and of one given to a loop before, that waits for its turn.

/** Whether a goal loop reviews a PR already. */
const loopHas = url =>
  lgLoops().some(
    loop =>
      ['pr', 'repo', 'slack'].includes(loop.goal) &&
      loop.work.items.some(
        item => item.url === url && !item.left && item.state !== 'done' && (loop.on || item.state === 'ask'),
      ),
  );

/** A chat's PRs a loop could keep at: open, someone else's, no loop's yet. */
const keepable = session =>
  session.runOf || session.keep?.on
    ? []
    : (session.prs || []).filter(pr => pr.state === 'open' && !pr.turn?.mine && !loopHas(pr.url));

const handing = session => !!lp.data?.handing?.includes(session.id);

/** The PR an offer is of: the one its first words ask to have reviewed, unless you let the offer go. */
function keepOffer(session) {
  if (!session.toReview || session.done || prefs.loopNo.includes(session.id) || !lp.data) return null;
  if (session.wait?.sw) return null; // it looks again by itself already (waitline.js); the menu still has the loop
  const known = (session.prs || []).find(pr => pr.url === session.toReview);

  return known && keepable(session).includes(known) ? known : null;
}

/** Keep going: from now on, at the chat's PRs. */
const keepAsk = (session, anchor = $('#shead')) => setKeep(session, { on: true }, anchor);

/** The line under the header: an offer, a hand-over that waits, or whose chat this is. */
function renderKeep(session) {
  const box = $('#keepline');
  const desk = ppLoop(session?.runOf?.loop);
  const loop = session?.runOf?.item && !desk && lpLoop(session.runOf.loop);
  const part = session && goalsIn.get(session.id)?.part && goalsIn.get(session.id).goal;
  const offer = session && !loop && !desk && !part && !handing(session) && keepOffer(session);

  const html = desk
    ? `<span class="t">This is the chat Claude wrote its ${session.runOf.loop === 'prs-fix' ? 'fix' : 'review'} in. What it has ready waits in PRs.</span><button type="button" class="btn" data-keep="to">Open in PRs</button>`
    : loop
      ? `<span class="t">This chat is the loop <b>${esc(loop.name)}</b>’s. Its next round waits while a claude runs here, and takes it off your list.</span><button type="button" class="btn" data-keep="to">Open in Loops</button>`
      : part
        ? `<span class="t">A part of the goal <b>${esc(part.aim)}</b>.</span><button type="button" class="btn" data-keep="goal">To the goal</button>`
        : session && handing(session)
          ? `<span class="t"><b>A loop takes this chat as its turn ends</b>, and keeps at the PR until it’s ready.</span><button type="button" class="btn" data-keep="back">Keep it as a chat</button>`
          : offer
            ? `<span class="t"><b>Keep at ${esc(offer.label)}?</b> The chat looks again by itself whenever it moves, asks before it posts, and never merges. Stop is at its foot.</span><button type="button" class="btn main" data-keep="go">Keep going</button><button type="button" class="hx" data-keep="no" title="Not for this chat" aria-label="Not for this chat">${ICON.close}</button>`
            : '';

  box.hidden = !html;
  if (html) setHtml(box, html);
}

$('#keepline').addEventListener('click', async event => {
  const button = event.target.closest('[data-keep]');
  const session = state.sessions.get(state.current);

  if (!button || !session) return;
  const act = button.dataset.keep;

  if (act === 'goal') return goalOfPart(session);
  if (act === 'to' && ppLoop(session.runOf.loop)) return ppGoItem(session.runOf.item);
  if (act === 'to') return lgGo(session.runOf.loop, session.runOf.item);

  if (act === 'no') {
    prefs.loopNo = [...prefs.loopNo.slice(-49), session.id];
    savePrefs();
    return renderKeep(session);
  }

  if (act === 'go') {
    button.disabled = true;
    await keepAsk(session, button);
    button.disabled = false;
    return;
  }

  try {
    await api('DELETE', `/api/loops/handover/${encodeURIComponent(session.id)}`);
    await lpLoad();
  } catch (error) {
    note(button, error.message, true);
  }
});
