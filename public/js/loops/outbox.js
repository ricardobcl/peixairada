// ---- a yes that can be the last one, and the outbox (2026-12-23) --------------------------------------------------------
// Beside an answer that posts, approves or pushes there is Always…: it unfolds into one sentence, what it covers and after
// how long in the outbox its own blanks, given with the answer at hand or not at all. The same one in Loops and in the PRs
// place: each draws `alwaysHtml` under its question and reads its boxes by `alwaysField` (data-f `always:…`).
//
// What goes without you waits in the outbox first: a line over the chat list, there only while it holds something, which
// says what goes, where, and in how long. Stop takes it back, and that kind asks again from then on. The time left is
// never in the markup: `data-goes`, written once a second while there is one to write.
const WHAT_SAY = { changes: 'ask for changes', comment: 'only comment', approve: 'approve' };
const WHAT_SENT = { changes: 'asks for changes', comment: 'comments', approve: 'approves it', push: 'pushes the fix' };
const HOLDS = [5, 10, 30];

const outbox = { timer: 0, all: false, busy: new Set(), wrong: '' };

/** The sentence that is open: whose question it is under, and its blanks. */
let always = null;

const outAll = () => lp.data?.outbox || [];

// ---- the sentence -------------------------------------------------------------------------------------------------------
/** Open under a question, its blanks as the question at hand would have them; or shut. */
function alwaysOpen(id, about) {
  always = about && { id, about, what: about.what, where: 'repo', hold: '5' };
}

/** Whether the sentence is open under a question. A question that is another one by now shuts it. */
const alwaysAt = (id, about) => !!about && always?.id === id && always.about.what === about.what;

/** A blank of the sentence, by its `data-f`. */
function alwaysField(name, value) {
  const blank = name.slice('always:'.length);

  if (!always) return '';
  if (value !== undefined) always[blank] = value;
  return always[blank];
}

const alwaysPick = (blank, label, options) =>
  `<span class="ssel"><select data-f="always:${blank}" aria-label="${label}">${options.map(([key, text]) => `<option value="${esc(key)}">${esc(text)}</option>`).join('')}</select></span>`;

/** The sentence, in the words of the kind at hand: `about` is what the server says Always would cover (alwaysFor). */
function alwaysHtml(about) {
  const where = alwaysPick('where', 'Where', [
    ['repo', about.repo.split('/')[1]],
    ['org', `every repo of ${about.org}`],
    ['pr', 'this PR only'],
  ]);

  const hold = alwaysPick(
    'hold',
    'How long it waits in the outbox',
    HOLDS.map(minutes => [String(minutes), `${minutes} min`]),
  );

  const what =
    about.what === 'push'
      ? 'Push Claude’s fixes'
      : `Post reviews that ${alwaysPick('what', 'Which reviews', Object.entries(WHAT_SAY))}`;

  return `<p class="alsent">${what} in ${where} without asking, after ${hold} in the outbox.</p>`;
}

/** What five yeses in a row are said as, beside the button they offer. */
const alwaysOffer = about =>
  about?.offer
    ? `<span class="aloffer">You’ve said yes to the last ${about.offer} like this, and edited none.</span>`
    : '';

/** Given: kept in the setup. The answer at hand is the caller's to send. Throws what the server said no to. */
async function alwaysGive() {
  const { about, what, where, hold } = always;

  await api('POST', '/api/always', { what, where: about[where], hold: Number(hold) });
  always = null;
}

// ---- the outbox ---------------------------------------------------------------------------------------------------------
/** The time left, as a clock says it. */
function goesIn(at) {
  if (lp.data?.rules.paused) return 'once loops go on';
  const left = Math.ceil((new Date(at).getTime() - Date.now()) / 1000);

  if (left <= 0) return 'now';
  if (left >= 3600) return `in ${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} min`;
  return `in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/** @param {ParentNode} [root] */
function fillGoes(root = document) {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-goes]'))) {
    const text = goesIn(el.dataset.goes);

    if (el.textContent !== text) el.textContent = text;
  }
}

/** What a thing in it does once it goes: "2 points, asks for changes". */
const outSays = one =>
  [one.points && one.what !== 'push' && `${one.points} ${one.points === 1 ? 'point' : 'points'}`, WHAT_SENT[one.what]]
    .filter(Boolean)
    .join(', ');

const outBtns = (id, cls = '') =>
  `<button type="button" class="btn${cls}" data-out-act="stop" data-id="${esc(id)}"${outbox.busy.has(id) ? ' disabled' : ''} title="It asks you instead, and so does every one like it from now on">Stop</button><button type="button" class="btn${cls}" data-out-act="send" data-id="${esc(id)}"${outbox.busy.has(id) ? ' disabled' : ''}>Send now</button>`;

/** One Stop, or Send now, wherever it was pressed. */
async function outAct(id, act, el) {
  if (outbox.busy.has(id)) return;
  outbox.busy.add(id);
  outbox.wrong = '';
  outDraw();

  try {
    await api('POST', `/api/outbox/${id}/${act}`, {});
  } catch (error) {
    if (el?.isConnected) note(el, error.message, true);
    else outbox.wrong = error.message;
  }

  outbox.busy.delete(id);
  await lpLoad();
  if (pp.on) void ppLoad();
}

/** The line over the list, and the clock behind every time left on the page. */
function outDraw() {
  const box = /** @type {HTMLElement} */ ($('#outbox'));
  const all = placeBar() ? [] : outAll();
  const shown = outbox.all ? all : all.slice(0, 1);

  clearInterval(outbox.timer);
  if (outAll().length) outbox.timer = window.setInterval(() => document.hidden || fillGoes(), 1000);
  if (all.length < 2) outbox.all = false;
  box.hidden = !all.length;

  setHtml(
    box,
    all.length
      ? `<h2 class="lgah">Outbox${all.length > 1 ? `<button type="button" class="outmore" aria-expanded="${outbox.all}">${outbox.all ? 'Less' : `${all.length - 1} more`}</button>` : ''}</h2>${shown
          .map(
            one =>
              `<div class="outr"><button type="button" class="outt" data-out-open="${esc(one.id)}" title="${esc(`${one.title} — see all of it`)}"><b>${esc(one.sub || one.title)}</b><small>${esc(outSays(one))}, goes <span class="outgo" data-goes="${esc(one.goes)}"></span></small></button>${outBtns(one.id)}</div>`,
          )
          .join('')}${outbox.wrong ? `<p class="outerr" role="alert">${esc(outbox.wrong)}</p>` : ''}`
      : '',
  );

  fillGoes(box);
}

$('#outbox').addEventListener('click', event => {
  const button = event.target.closest('button');

  if (!button) return;
  if (button.dataset.outAct) return void outAct(button.dataset.id, button.dataset.outAct, button);

  if (button.classList.contains('outmore')) {
    outbox.all = !outbox.all;
    return outDraw();
  }

  const one = outAll().find(each => each.id === button.dataset.outOpen);

  if (!one) return;
  if (one.desk) ppGo(one.url);
  else lgGo(one.loop, one.id);
});
