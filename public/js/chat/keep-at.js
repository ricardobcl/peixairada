// ---- a chat given to a loop (2026-12-14): Keep going until it's ready ----------------------------------------------------
// A review is rounds: its author pushes, you look again. A chat that reviews someone's PR can be handed to a loop, which
// goes on in that same chat, off the list, and asks before anything is posted: a row of the header's menu, a row of the
// launcher, and — for a chat begun with "review" and a PR's link (`toReview`) — an offer under its header, let go for
// that chat by its ×. A chat at work is taken as its turn ends (`handing`), and can be kept after all till then. The
// same line says of a loop's own chat, opened from Loops, whose it is.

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
  session.runOf ? [] : (session.prs || []).filter(pr => pr.state === 'open' && !pr.turn?.mine && !loopHas(pr.url));

const handing = session => !!lp.data?.handing?.includes(session.id);

/** The PR an offer is of: the one its first words ask to have reviewed, unless you let the offer go. */
function keepOffer(session) {
  if (!session.toReview || session.done || prefs.loopNo.includes(session.id) || !lp.data) return null;
  if (session.wait?.sw) return null; // it looks again by itself already (waitline.js); the menu still has the loop
  const known = (session.prs || []).find(pr => pr.url === session.toReview);

  return known && keepable(session).includes(known) ? known : null;
}

/** Given: the loop's page, or — its turn not over — the line that says so. */
async function keepAt(session, url, el) {
  try {
    const { loop } = await api('POST', '/api/loops/handover', { session: session.id, url });

    await lpLoad();
    if (loop) lgGo(loop.id);
  } catch (error) {
    note(el, error.message, true);
  }
}

/** Keep going until it's ready: the chat's one such PR, or which of them. */
function keepAsk(session, anchor = $('#shead')) {
  const prs = keepable(session);

  if (prs.length < 2) return prs.length ? keepAt(session, prs[0].url, anchor) : undefined;

  return ctxUnder(
    [
      { head: 'Keep at which PR, until it’s ready?' },
      ...prs.map(pr => ({
        t: `${pr.label}${pr.title ? ` — ${pr.title}` : ''}`,
        fn: () => keepAt(session, pr.url, anchor),
      })),
    ],
    anchor,
    'keepat',
  );
}

/** The line under the header: an offer, a hand-over that waits, or whose chat this is. */
function renderKeep(session) {
  const box = $('#keepline');
  const desk = ppLoop(session?.runOf?.loop);
  const loop = session?.runOf?.item && !desk && lpLoop(session.runOf.loop);
  const offer = session && !loop && !desk && !handing(session) && keepOffer(session);

  const html = desk
    ? `<span class="t">This is the chat Claude wrote its ${session.runOf.loop === 'prs-fix' ? 'fix' : 'review'} in. What it has ready waits in PRs.</span><button type="button" class="btn" data-keep="to">Open in PRs</button>`
    : loop
      ? `<span class="t">This chat is the loop <b>${esc(loop.name)}</b>’s. Its next round waits while a claude runs here, and takes it off your list.</span><button type="button" class="btn" data-keep="to">Open in Loops</button>`
      : session && handing(session)
        ? `<span class="t"><b>A loop takes this chat as its turn ends</b>, and keeps at the PR until it’s ready.</span><button type="button" class="btn" data-keep="back">Keep it as a chat</button>`
        : offer
          ? `<span class="t"><b>Keep at ${esc(offer.label)} until it’s ready?</b> A loop looks again when its author pushes or answers, asks before anything is posted, and keeps this chat off your list.</span><button type="button" class="btn main" data-keep="go">Make it a loop</button><button type="button" class="hx" data-keep="no" title="Not for this chat" aria-label="Not for this chat">${ICON.close}</button>`
          : '';

  box.hidden = !html;
  if (html) setHtml(box, html);
}

$('#keepline').addEventListener('click', async event => {
  const button = event.target.closest('[data-keep]');
  const session = state.sessions.get(state.current);

  if (!button || !session) return;
  const act = button.dataset.keep;

  if (act === 'to' && ppLoop(session.runOf.loop)) return ppGoItem(session.runOf.item);
  if (act === 'to') return lgGo(session.runOf.loop, session.runOf.item);

  if (act === 'no') {
    prefs.loopNo = [...prefs.loopNo.slice(-49), session.id];
    savePrefs();
    return renderKeep(session);
  }

  if (act === 'go') {
    button.disabled = true;
    await keepAt(session, session.toReview, button);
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
