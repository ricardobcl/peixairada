// ---- the PRs that want a reply, after the questions (2026-12-28) -------------------------------------------------------
// Home's sitting goes on to them once nothing asks: each PR somebody wrote on after your last word, the longest wait first,
// with the comments and a box under each. They are the PRs place's rows (prs/list.js), read when Home is there to say how
// many, and what is pressed here is its press (prs/acts.js): an answer goes on the commit you read, a fix begins Claude's
// round, Not now puts it away till something new comes. A draft is one with the place's. Nothing else offers them: the
// status bar, Loops and the launcher count what asks, and a sitting opened there ends with it.

/** The PRs as the sitting takes them; one Claude is on, or has something ready for, is no reply of yours yet. */
const sitPrs = () =>
  (pp.list?.rows || [])
    .filter(row => row.group === 'reply' && ppWaitsRow(row) && !row.claude)
    .map(row => ({
      key: `pr:${row.url}`,
      pr: row,
      since: ppTime(row.at || row.updated),
      mark: row.key,
      from: ppShort(row),
    }))
    .filter(sitWaits)
    .sort((left, right) => left.since - right.since);

let sitRowsAt = '';

/** The rows asked of the board, once for each time they changed. */
function sitRows() {
  const { desk } = state;
  const at = desk && `${desk.v}|${desk.at}`;

  if (!at || at === sitRowsAt || (!desk.any && !pp.list)) return;
  sitRowsAt = at;
  void ppLoad();
}

/** What a PR in front needs read: itself, and the next one so it is there when you come to it. */
function sitLook(one, all) {
  const next = all[all.indexOf(one) + 1]?.pr;

  ppFresh(one.pr.url);
  if (next && !pp.looks.has(next.url)) void ppRead(next.url);
}

const sitTalks = one => ppWaiting(ppLook(one.pr.url));

function sitPrHtml(one) {
  const { pr } = one;
  const look = ppLook(pr.url);
  const { error, asking } = pp.looks.get(pr.url) || {};
  const talks = sitTalks(one);
  const fix = talks.length === 2 ? 'both' : talks.length > 2 ? `all ${talks.length}` : 'it';

  const read = look
    ? talks.map(talk => ppTalkHtml(pr, talk, `pr:${pr.url}|`)).join('')
    : error && !asking
      ? `<p class="lgerr" role="alert">It was not read: ${esc(error.replace(/\.$/, ''))}. <button type="button" class="pptxt" data-sit="again">Try again</button></p>`
      : '<p class="sitn" role="status">Reading GitHub…</p>';

  return `<p class="sitq">${esc(ppCap(pr.why))}.</p>${read}<div class="lgbs">${pr.mine && look ? sitBtn('fix', `Have Claude fix ${fix}`) : ''}${sitBtn('go', 'Open it in PRs')}${sitBtn('away', 'Not now')}</div>`;
}

/** A box's words here are the PRs place's: `pr:<address>|<field>`. */
function sitPrField(name, value) {
  if (value !== undefined) {
    pp.words.set(name, value);
    ppKeepSoon();
  }

  return pp.words.get(name) ?? '';
}

/** One of the PRs place's presses, by its row, said as the sitting says things. */
const sitPrSend = (one, said, act) =>
  sitSend(one, said, async () => {
    await act();
    return pp.wrong.get(one.pr.url) || '';
  });

/** An answer sent: on to the next question when it was the last that waited, else the others stay in front. */
async function sitAnswer(one, id) {
  const { url } = one.pr;
  const words = sitPrField(`${url}|answer:${id}`).trim();

  pp.wrong.delete(url);

  if (!words) {
    /** @type {HTMLElement} */ ($('#sit').querySelector(`[data-talk="${CSS.escape(id)}"] textarea`))?.focus();
    return;
  }

  if (sitTalks(one).length < 2) return sitPrSend(one, `“${words}”`, () => ppAnswer(one.pr, id));
  sit.wrong.delete(one.key);
  const sent = ppAnswer(one.pr, id);

  sitDraw(); // on its way
  await sent;
  if (pp.wrong.has(url)) sit.wrong.set(one.key, pp.wrong.get(url));
  $('#sit').focus({ preventScroll: true });
  sitDraw();
}

/** A press on a PR in front; false for one that is not its own. */
function sitPrPress(one, button) {
  const { url } = one.pr;
  const act = button.dataset.sit;

  if (button.dataset.pp === 'answer') void sitAnswer(one, button.dataset.arg);
  else if (button.dataset.pp === 'older') {
    ppShow(`${url}|${button.dataset.arg}`);
    sitDraw();
  } else if (act === 'fix') void sitPrSend(one, 'Claude is on it', () => ppFixIt(one.pr));
  else if (act === 'away') void sitPrSend(one, 'Put away', () => ppAct(one.pr, 'away'));
  else if (act === 'again') void ppRead(url, true);
  else return false;

  return true;
}

/** The keys in a PR's box: ⌘⏎ sends it, esc gives them back; ⏎ outside goes to the first box. */
function sitPrKey(one, event) {
  const target = /** @type {HTMLElement} */ (event.target);
  const talk = /** @type {HTMLElement} */ (target.closest('[data-talk]'));
  const box = target.matches('textarea');

  if (box && event.key === 'Enter' && cmdHeld(event) && !event.repeat) void sitAnswer(one, talk.dataset.talk);
  else if (box && event.key === 'Escape' && !event.isComposing) $('#sit').focus({ preventScroll: true });
  else if (event.key === 'Enter' && !target.closest('button, textarea') && !event.repeat) {
    /** @type {HTMLElement} */ ($('#sit').querySelector('.ppans textarea'))?.focus();
  } else return false;

  event.preventDefault();
  event.stopPropagation();
  return true;
}
