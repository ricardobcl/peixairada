// ---- every question in one sitting (2026-12-24) -------------------------------------------------------------------------
// What asks you, wherever it is from, one at a time and the longest wait first: a chat stopped on a question, one whose
// last reply ends on one, a loop's thing, a review or a fix Claude has ready in the PRs place. Each to the letter, with
// its answers numbered: 1 to 9 answer, J and K move, esc leaves. An answer goes while the next question is up; one that did
// not go comes back with why, or, while you write to another, waits in the line for you, the head saying so. After the last
// you are where you were: it is a dialog over that.
//   · A chat's own question is read off its drawer's screen and answered by its key, as Space's node does (space/ask.js);
//     one that takes several answers is read here and answered in the chat.
//   · A reply's is answered in words, typed into the chat (`/api/sessions/:id/say`), refused when it went on since.
//   · A loop's and the PRs place's are goals.js's: the same markup, drafts and calls.
//   · Two PRs or more with nothing left to say are approved in one press, each by its own call.
//   · Home's goes on to the PRs that want a reply (sitting-prs.js).
// A question that comes up by itself takes no number for a moment: a key pressed twice answered it unread.
// Not now leaves a question for this page's life, or till it is another one; a loop's or a PR's is left with the board.
const SIT_END_MS = 1500; // how long the last line stands before you are back
const SIT_TOOK_MS = 700; // for Claude Code to show what an answer led to
const SIT_TRIES = 6;
const SIT_NEW_MS = 500; // for a question that came up by itself to be seen before a number answers it

const sit = {
  at: '', // the question in front, by its key…
  mark: '', // …and its own mark: a chat asks another by the same key
  done: [], // what you answered in this sitting: { key, from, said }
  going: new Map(), // answered, not said yet by the board: key → the answer
  left: new Map(), // answered, or put off by a Not now: key → the question's own mark…
  off: new Map(), // …the ones put off, here or in the fish's box, which brings them back
  wrong: new Map(),
  words: new Map(), // what you are writing to a chat
  replies: new Map(), // `chat:time` → its last reply whole
  minis: new Map(),
  read: { id: '', lines: [], ask: null }, // the drawer's screen of the chat in front
  sent: null, // an answer pressed in it, till its screen says what came of it: { one, key, ask, says, at }
  prs: false, // opened from Home: the PRs that want a reply after what asks (sitting-prs.js)
  looked: '', // the PR in front, by its key and mark, read off GitHub already
  fresh: false, // the one in front came up by itself, its answers not drawn yet…
  freshAt: 0, // …and when they were
  timer: 0,
  end: 0,
};

const sitOn = () => /** @type {HTMLDialogElement} */ ($('#sit')).open;

// ---- what there is -------------------------------------------------------------------------------------------------------
/** A review with nothing in it but a yes. */
const sitReady = item =>
  item.ask.kind === 'review' &&
  item.ask.event === 'APPROVE' &&
  !item.ask.points.length &&
  !item.ask.body &&
  item.fine !== false;

/** Whether a question is still in the line: not on its way, nor left. */
const sitWaits = one => !sit.going.has(one.key) && sit.left.get(one.key) !== one.mark;

/** Not now: aside till it asks another thing, wherever it was asked of you. */
function sitPutOff(key, mark) {
  sit.left.set(key, mark);
  sit.off.set(key, mark);
}

/** Everything that asks you, put off or not, the longest wait first. `mark` tells one question of a thing from its next. */
function sitEvery() {
  const chats = [...state.sessions.values()]
    .filter(session => heardFrom(session) && !session.done && !session.muted && !asleep(session))
    .filter(session => asking(session) || (session.closing && !session.foot?.yes)) // …nor one a standing yes is about to answer
    .map(session => {
      const since = asking(session) ? askedAt(session) : Date.parse(session.closingAt || session.lastReplyAt);

      return {
        key: `chat:${session.id}`,
        session,
        since,
        mark: String(since),
        from: [
          projSaid(session),
          session.title,
          partOfGoal(session.id) && `a part of ${partOfGoal(session.id).goal.aim}`,
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });

  const loops = lgLoops().flatMap(loop =>
    lgIn(loop, 'ask').map(item => ({ item, loop: loop.id, from: loop.name === item.title ? 'a loop' : loop.name })),
  );

  const desk = (lp.data?.desk || []).map(item => ({ item, loop: item.loop, from: 'PRs' }));

  const items = [...loops, ...desk]
    .filter(one => one.item.ask)
    .map(one => ({
      ...one,
      key: `item:${one.item.id}`,
      since: Date.parse(one.item.at),
      mark: one.item.at,
      ready: sitReady(one.item),
    }));

  return [...chats, ...items].sort((left, right) => left.since - right.since);
}

/** …and is in the line. */
const sitAll = () => sitEvery().filter(sitWaits);

/** What this sitting goes through, in order. */
const sitLine = () => [...sitAll(), ...(sit.prs ? sitPrs() : [])];

const sitNow = (all = sitLine()) => all.find(one => one.key === sit.at) || null;

// ---- a chat's question ---------------------------------------------------------------------------------------------------
const sitBtn = (act, words, { main = false, off = false } = {}) =>
  `<button type="button" class="btn${main ? ' main' : ''}" data-sit="${act}"${off ? ' disabled' : ''}>${words}</button>`;

/** One up in Claude Code: its answers as its screen has them; elsewhere than in a drawer here, where it is. */
function sitDialogHtml(one) {
  const { session } = one;
  const { ask, id, lines } = sit.read;
  const read = id === session.id;
  const seen = read ? lines.join('\n').trim() : ''; // a drawer just attached has lines, and nothing on them yet

  if (!spDrawer(session)) {
    return `<p class="sitq">${esc(askWords(session))}</p><p class="sitn">It asks in ${esc(entryLabel(session))}: answer it there, or open it and take it over.</p><div class="lgbs">${sitBtn('open', 'Open the chat', { main: true })}${sitBtn('left', 'Not now')}</div>`;
  }

  const sent = sit.sent?.key;

  const answers = ask
    ? ask.opts
        .map(
          option =>
            `<button type="button" class="sito${sent === option.k ? ' sent' : ''}" data-k="${option.k}"${sent ? ' disabled' : ''}><kbd>${option.k}</kbd><span>${esc(option.t)}${option.d ? `<small>${esc(option.d)}</small>` : ''}</span></button>`,
        )
        .join('')
    : '';

  const said = askWords(session);
  const question = (read && ask?.q) || said;
  const whole = plainText(session.ask?.text || '');

  // the transcript has the first of two questions alone: its words only where the screen has the end of them
  const more =
    question !== said && !plainText(question).includes(whole) && whole.includes(plainText(question.split('\n').at(-1)));

  const top = `${read && ask ? askAboutHtml(ask) : ''}<p class="sitq">${esc(question)}</p>${more ? `<p class="sitn">${esc(said)}</p>` : ''}`;

  if (read && ask?.many) {
    return `${top}${askManyHtml(ask, 'sitpre')}<div class="lgbs">${sitBtn('open', 'Open the chat', { main: true })}${sitBtn('left', 'Not now')}</div>`;
  }

  return `${top}${read && ask ? `<div class="sitos">${answers}</div>` : seen ? `<pre class="sitpre">${esc(seen.split('\n').slice(-18).join('\n'))}</pre>` : '<p class="sitn">Reading its screen…</p>'}<div class="lgbs quiet">${sitBtn('open', 'Open the chat')}${sitBtn('left', 'Not now')}</div>`;
}

/** The one a reply ends on: the reply over it, a yes where that answers it and can be typed there, and your own words. */
function sitWordsHtml(one) {
  const { session } = one;
  const reply = sit.replies.get(`${session.id}:${session.lastReplyAt}`);
  const question = session.closing;
  const whole = reply && plainText(reply) !== plainText(question);

  const later = whole && session.closingAt ? '<p class="sitn">It has said more since:</p>' : '';

  return `<p class="sitq">${ticks(esc(question))}</p>${later}${whole ? `<div class="sitsaid text" tabindex="0" aria-label="What it said">${md(reply, session.cwd).html}</div>` : ''}<div class="lgbs">${session.foot?.ask ? sitBtn('yes', 'Yes', { main: true }) : ''}${sitBtn('open', 'Open the chat')}${sitBtn('left', 'Not now')}<form class="lgsay" data-sitsay><input type="text" data-f="sit:${esc(session.id)}" placeholder="${session.foot?.ask ? 'or say what to do instead' : 'say what'}" aria-label="Your answer" autocomplete="off"></form></div>`;
}

const plainText = text => text.replace(/[\s*_`#>]+/g, ' ').trim();

/** A box's words, for `lgField`. */
function sitField(id, value) {
  if (value !== undefined) sit.words.set(id, value);
  return sit.words.get(id) ?? '';
}

/** Claude's last reply, whole, once. */
async function sitReply(session) {
  const key = `${session.id}:${session.lastReplyAt}`;

  if (sit.replies.has(key)) return;
  sit.replies.set(key, '');

  try {
    sit.replies.set(key, (await api('GET', `/api/sessions/${session.id}/reply`)).text);
  } catch {
    sit.replies.delete(key); // its question stands without it: read again with the next draw that wants it
    return;
  }

  sitDraw();
}

/** The screen of the drawer the chat in front asks in; what an answer pressed there led to. */
function sitRead() {
  const one = sitNow();
  const session = one?.session;
  const term = session && asking(session) && spDrawer(session);

  if (term) {
    const mini = mountMini(sit.minis, spMiniHost(), term);
    const lines = spScreen(mini.xt);
    const ask = spAskOf(lines);

    if (sit.read.id === session.id && sit.read.ask && ask && !sameAsk(sit.read.ask, ask)) sit.fresh = true;
    sit.read = { id: session.id, lines, ask };
  } else sit.read = { id: '', lines: [], ask: null };

  // …and of those you passed by, so going back to one reads no screen anew
  for (const { session: other } of sitAll()) {
    const its = other && asking(other) && sit.minis.get(spDrawer(other)?.id);

    if (its) its.used = true;
  }

  sweepMinis(sit.minis);
  if (sit.sent) sitTook(one);
}

/** What an answer pressed there led to: the same question still up a while after, it was not taken; another in its place
 *  is asked next; none, it is answered. */
function sitTook(one) {
  const { sent } = sit;
  const took = performance.now() - sent.at;

  if (took < SIT_TOOK_MS) return;
  const { ask } = sit.read;

  if (ask && sameAsk(ask, sent.ask)) {
    if (took < SIT_TOOK_MS * SIT_TRIES) return;
    sit.wrong.set(one.key, 'It did not take the answer: open the chat.');
  }

  if (ask) sit.sent = null;
  else sitTaken(sent);
}

/** An answer taken: said once, and on from it unless another question is in front already. */
function sitTaken({ one, says }) {
  sit.sent = null;
  sitDid(one, says);
  sit.left.set(one.key, one.mark); // the registry says so a moment later
  if (sit.at === one.key) sitNext(one);
  else sitDraw();
}

/** The question in front is gone from the line — its answer taken, or it was answered elsewhere: once, on to the next. */
function sitGone() {
  if (sit.sent) return sitTaken(sit.sent);
  if (!sit.at) return;
  sit.at = '';
  sitDraw();
}

// ---- drawing it ------------------------------------------------------------------------------------------------------------
/** The buttons 1 to 9 press, in order. */
const sitAnswers = () =>
  /** @type {NodeListOf<HTMLButtonElement>} */ ($('#sit').querySelectorAll('.sito, .lgbs:not(.quiet) > .btn'));

const sitMany = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function sitQuestionHtml(one) {
  const wrong = sit.wrong.get(one.key);
  const oops = wrong ? `<p class="lgerr" role="alert">${esc(wrong)}</p>` : '';

  if (one.session) {
    return `<section class="sitone">${asking(one.session) ? sitDialogHtml(one) : sitWordsHtml(one)}${oops}</section>`;
  }

  if (one.pr) return `<section class="sitone">${sitPrHtml(one)}${oops}</section>`;
  const { item } = one;

  return `<section class="sitone lgi" data-loop="${esc(one.loop)}" data-item="${esc(item.id)}">${item.said ? `<p class="sitn">${ticks(esc(item.said))}</p>` : ''}${lgAskHtml(item)}</section>`;
}

/** Its head: how many, whose, since when, and the way to it; and an answer to another that did not go. */
function sitHeadHtml(one, all) {
  const over = sit.done.length + sit.going.size;
  const prs = all.filter(each => each.pr).length;
  const back = all.filter(each => each !== one && sit.wrong.has(each.key));

  const failed = !back.length
    ? ''
    : `<span class="lgerr" role="status">${back.length === 1 ? `Your answer to ${esc(back[0].item?.title || back[0].session?.title || back[0].from)} did not go` : `${back.length} answers did not go`}</span>`;

  const dots = Array.from(
    { length: over + all.length },
    (_, index) => `<i${index < over ? ' class="on"' : ''}></i>`,
  ).join('');

  const where = one.session
    ? `<button type="button" class="sitw" data-sit="open" title="Open the chat">${esc(one.from)}</button>`
    : one.pr
      ? `<button type="button" class="sitw" data-sit="go" title="Open it in PRs">${esc(one.from)}</button><span>${ticks(esc(one.pr.title))}</span>`
      : `<button type="button" class="sitw" data-sit="go" title="${one.item.desk ? 'Open it in PRs' : 'Open its loop'}">${esc([one.from, one.item.title].join(' · '))}</button>${one.item.sub ? `<span>${esc(one.item.sub)}</span>` : ''}`;

  return `<header class="sith"><div class="sitd" aria-hidden="true">${dots}</div><h2 id="sitT">${one.pr ? sitMany(prs, 'PR wants a reply', 'PRs want a reply') : `${sitMany(all.length - prs, 'asks', 'ask')} you${prs ? `, then ${sitMany(prs, 'PR', 'PRs')}` : ''}`}</h2><p>${where}<span>waits <time data-at="${esc(new Date(one.since).toISOString())}"></time></span>${failed}</p></header>`;
}

function sitFootHtml(one, all) {
  const ready = all.filter(each => each.ready);
  const last = sit.done.at(-1);

  const both =
    one.ready && ready.length > 1
      ? `<button type="button" class="btn" data-sit="ready" title="Approves each on GitHub, as you">Approve the ${ready.length} that are ready</button><span class="sitr">${ready.map(each => esc(each.item.title)).join(', ')}</span>`
      : '';

  return `<footer class="sitf">${both}<span class="sitk">${last ? `<span role="status">${esc(`${last.from}: ${last.said}`)}</span>` : ''}<span>${one.pr ? '<kbd>⏎</kbd> write ' : ''}<kbd>J</kbd> <kbd>K</kbd> move</span></span></footer>`;
}

const sitEndHtml = () =>
  sit.done.length
    ? `<section class="sitend"><h2 id="sitT" role="status">That’s all of them</h2><ul>${sit.done.map(one => `<li><b>${esc(one.from)}</b> ${esc(one.said)}</li>`).join('')}</ul></section>`
    : '<section class="sitend"><h2 id="sitT">Nothing asks you</h2></section>';

/** As things stand: called on every news of the board while it is up. */
function sitDraw() {
  if (!sitOn()) return;
  const all = sitLine();
  const box = $('#sitBody');

  if (!all.length) {
    const waits = [...sit.going.keys()].length;

    lgKids(box, [
      waits
        ? { key: 'end', html: '<section class="sitend"><h2 id="sitT" role="status">Sending the last…</h2></section>' }
        : { key: 'end', html: sitEndHtml() },
    ]);

    clearTimeout(sit.end);
    sit.end = !waits && sit.done.length ? window.setTimeout(sitShut, SIT_END_MS) : 0; // back where you were
    return;
  }

  clearTimeout(sit.end);
  const one = sitNow(all) || all[0];

  if (one.key !== sit.at || one.mark !== sit.mark) sit.fresh = true;
  sit.at = one.key;
  sit.mark = one.mark;
  if (one.session && !asking(one.session)) void sitReply(one.session);

  if (one.pr && sit.looked !== `${one.key}|${one.mark}`) {
    sit.looked = `${one.key}|${one.mark}`;
    sitLook(one, all);
  }

  lgKids(box, [
    { key: 'head', html: sitHeadHtml(one, all) },
    { key: `q:${one.key}`, html: sitQuestionHtml(one) },
    { key: 'foot', html: sitFootHtml(one, all) },
  ]);

  if (sit.fresh && sitAnswers().length) {
    sit.fresh = false;
    sit.freshAt = performance.now();
  }

  if (!$('#sit').contains(document.activeElement)) $('#sit').focus({ preventScroll: true });
  fillAges(box);
  highlight(box);
}

// ---- answering ---------------------------------------------------------------------------------------------------------------
const sitDid = (one, said) => sit.done.push({ key: one.key, from: one.item?.title || one.from, said });

/** To the next question from one: the one after it in the line, round to the first. `way`, by J (1) or K (-1); else it is
 *  answered or left, and the next one comes up by itself. */
function sitNext(one, way = 0) {
  const all = sitLine();
  const keys = all.map(each => each.key);
  const at = keys.indexOf(one.key);
  const later = each => !!each.pr === !!one.pr && each.since >= one.since;

  const after =
    at >= 0
      ? all[(at + (way || 1) + all.length) % all.length]
      : all.find(later) || (!one.pr && all.find(each => each.pr)) || all[0];

  sit.at = after?.key || '';
  sit.mark = after?.mark || '';
  sit.sent = null;
  sit.fresh = !way;
  sit.freshAt = 0;
  $('#sit').focus({ preventScroll: true });
  $('#sitBody').scrollTop = 0;
  sitRead();
  sitDraw();
}

/** Whether you are writing in the question in front: the keys are in a box of it, or its box holds words. */
function sitWriting() {
  const box = $('#sit');

  return (
    (box.contains(document.activeElement) && document.activeElement.matches('input, textarea')) ||
    [.../** @type {NodeListOf<HTMLInputElement>} */ (box.querySelectorAll('.lgsay input, .ppans textarea'))].some(say =>
      say.value.trim(),
    )
  );
}

/** One on its way while the next is up; back in the line with why, when it did not go, and in front unless you write. */
async function sitSend(one, said, send) {
  sit.wrong.delete(one.key);
  sit.going.set(one.key, said);
  sitNext(one);

  let why;

  try {
    why = (await send()) || '';
  } catch (error) {
    why = /^not sent/.test(error.message) ? sentence(error.message) : `Not sent: ${error.message}`;
  }

  if (why) sit.wrong.set(one.key, why);
  else {
    sitDid(one, said);
    sit.left.set(one.key, one.mark); // till the board says so itself
  }

  sit.going.delete(one.key);

  if (why && sitOn() && !sitWriting()) {
    sit.at = one.key;
    sit.fresh = true;
  }

  sitDraw();
  homeSoon();
}

/** Words of yours into the chat, for the reply you read. */
const sitSay = (one, text) =>
  sitSend(one, text === 'yes' ? 'Yes' : `“${text}”`, async () => {
    await api('POST', `/api/sessions/${one.session.id}/say`, { text, at: one.session.lastReplyAt, by: 'sitting' });
    sit.words.delete(one.session.id);
  });

/** An answer of a question of goals.js's, by the button pressed on it. */
function sitChoose(one, button) {
  const { item } = one;
  const { choice } = button.dataset;

  if (choice === 'read') {
    sitShut();
    return item.desk ? ppGo(item.desk) : lgChoose(one.loop, item, choice);
  }

  if (choice === 'diff') return lgChoose(one.loop, item, choice);
  const said = item.ask.choices.find(each => each.k === choice)?.t || 'Answered';

  return sitSend(one, button.textContent || said, async () => {
    if (await lgChoose(one.loop, item, choice)) return '';
    return lp.wrong.get(item.id) || 'It did not go.';
  });
}

/** Every PR with nothing left to say, approved: one after the other, each by its own call. */
function sitApprove() {
  for (const one of sitAll().filter(each => each.ready)) {
    void sitSend(one, 'Approved', async () =>
      (await lgAnswer(one.loop, one.item, { choice: 'post', points: [] })) ? '' : lp.wrong.get(one.item.id),
    );
  }
}

/** An answer's number pressed in the chat's drawer. */
function sitKey(one, key) {
  const term = spDrawer(one.session);
  const mini = term && sit.minis.get(term.id);
  const { ask } = sit.read;

  if (sit.sent || !ask) return;

  const why = askPress(mini, ask, key);

  if (why) {
    sit.wrong.set(one.key, `${why}.`);
    sitRead(); // as it is now
    return sitDraw();
  }

  sit.wrong.delete(one.key);

  if (askWants(ask, key)) {
    sitShut(); // it wants words: its box is up in the chat
    return spAskChat(one.session.id);
  }

  const says = ask.opts.find(option => option.k === key).t;

  sit.sent = { one, key, ask, says, at: performance.now() };
  sitDraw();
}

// ---- the dialog ---------------------------------------------------------------------------------------------------------------
/** The sitting, from the longest wait, or from one question, or a loop's first; `prs`, the PRs after them. */
function sitOpen(from = '', { prs = false } = {}) {
  const dlg = /** @type {HTMLDialogElement} */ ($('#sit'));

  if (dlg.open) return;
  sit.prs = prs;
  sit.looked = '';
  const all = sitLine();

  sit.done = [];
  sit.wrong.clear();
  sit.fresh = false;
  sit.freshAt = 0;
  const first = (from && all.find(one => one.key === from || one.loop === from)) || all[0];

  sit.at = first?.key || '';
  sit.mark = first?.mark || '';
  if (inApp) post({ type: 'focus' });
  dlg.showModal();
  repostPane();
  dlg.focus();
  clearInterval(sit.timer);

  sit.timer = window.setInterval(() => {
    const one = sitNow();

    if (!one || (sit.sent && sit.sent.one.key !== one.key)) return sitGone();
    if (!one.session) return;
    sitRead();
    sitDraw();
  }, 400);

  sitRead();
  sitDraw();
}

function sitShut() {
  /** @type {HTMLDialogElement} */ ($('#sit')).close();
}

$('#sit').addEventListener('close', () => {
  clearInterval(sit.timer);
  clearTimeout(sit.end);
  sit.sent = null;
  sweepMinis(sit.minis, true);
  repostPane();
  homeSoon();
});

$('#sit').addEventListener('click', event => {
  const target = /** @type {HTMLElement} */ (event.target);
  const button = target.closest('button');
  const one = sitNow();

  if (target === $('#sit')) return sitShut(); // the ground round it
  if (!button || !one) return;
  if (one.pr && sitPrPress(one, button)) return;
  if (button.dataset.k) return sitKey(one, Number(button.dataset.k));
  if (button.dataset.choice) return void sitChoose(one, button);
  const act = button.dataset.sit;

  if (act === 'yes') return void sitSay(one, 'yes');
  if (act === 'ready') return sitApprove();

  if (act === 'left') {
    sitPutOff(one.key, one.mark);
    return sitNext(one);
  }

  if (act === 'open') {
    sitShut();
    return void openSession(one.session.id, { locate: true });
  }

  if (act === 'go') {
    sitShut();
    if (one.pr) return ppGo(one.pr.url);
    return one.item.desk ? ppGo(one.item.desk) : lgGo(one.loop, one.item.id);
  }

  if (button.dataset.lg === 'alwaysyes') {
    return void sitSend(one, 'Always', async () =>
      (await lgAlways(one.loop, one.item)) ? '' : lp.wrong.get(one.item.id),
    );
  }

  lgPress(button, $('#sit'));
});

$('#sit').addEventListener('input', event => {
  const name = /** @type {HTMLElement} */ (event.target).dataset?.f;

  if (name) lgField(name, /** @type {HTMLInputElement} */ (event.target).value);
});

$('#sit').addEventListener('submit', event => {
  event.preventDefault();
  const form = /** @type {HTMLElement} */ (event.target);
  const one = sitNow();

  if (!one) return;

  if ('sitsay' in form.dataset) {
    const words = sitField(one.session.id).trim();

    if (words) void sitSay(one, words);
    return;
  }

  const words = form.dataset.say && lgDraft(one.item).say.trim();

  if (!words) return;

  void sitSend(one, `“${words}”`, async () =>
    (await lgAnswer(one.loop, one.item, { choice: 'say', words })) ? '' : lp.wrong.get(one.item.id),
  );
});

$('#sit').addEventListener('keydown', event => {
  const target = /** @type {HTMLElement} */ (event.target);

  if (sitNow()?.pr && sitPrKey(sitNow(), event)) return;
  if (event.metaKey || event.ctrlKey || event.altKey || target.matches('input, textarea, select')) return;
  const one = sitNow();
  const way = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[event.key];

  if (!one || event.repeat) return;

  if (way && !(target.closest('.sitsaid, .sitpre, .askon, .lgdiff') && event.key.startsWith('Arrow'))) {
    event.preventDefault();
    return sitNext(one, way);
  }

  if (!/^[1-9]$/.test(event.key)) return;
  event.preventDefault();
  if (performance.now() - sit.freshAt < SIT_NEW_MS) return;
  sitAnswers()[Number(event.key) - 1]?.click();
});

/** What Claude has ready in the PRs place, as Home's rows. */
const sitDeskRows = () =>
  (lp.data?.desk || []).map(
    item =>
      `<button type="button" class="hitem" data-sit-at="item:${esc(item.id)}" data-k="desk" title="${esc(`${item.title} — answer it here`)}"><i class="hlg" aria-hidden="true">${ICON.pr}</i><span class="ht"><b>${esc(item.title)}</b>${esc(item.sub || '')}</span><time data-at="${esc(item.at)}"></time><span class="hw">${esc(item.ask.q)}</span></button>`,
  );

/** How many ask you, as Home and the bar's list offer the sitting; Home's with its `prs` that want a reply, the bar's
 *  under the chats it lists (`over`), which are some of them. */
function sitOffer(cls = '', prs = 0, over = []) {
  const line = sitAll();
  const count = line.length;
  const more = line.filter(one => !over.includes(one.session)).length;

  const asks =
    over.length && more && more < count
      ? `Answer ${over.length === 1 ? 'it' : 'these'} and ${more} more`
      : count === 1
        ? 'Answer the one that asks you'
        : `Answer the ${count} that ask you`;

  const then = prs === 1 ? ', then a PR' : `, then ${prs} PRs`;
  const alone = prs === 1 ? 'Answer the PR that wants a reply' : `Answer the ${prs} PRs that want a reply`;

  return count || prs
    ? `<button type="button" class="btn sitgo${cls}" data-go="sit" title="Each to the letter, one at a time: 1 to 9 answer">${count ? `${asks}${prs ? then : ''}` : alone}</button>`
    : '';
}
