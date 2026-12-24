// ---- a yes that can be the last one, and the outbox (2026-12-23) --------------------------------------------------------
// Beside an answer that posts, approves or pushes there is Always…: it unfolds into one sentence, what it covers and after
// how long in the outbox its own blanks, given with the answer at hand or not at all. The same one in Loops and in the PRs
// place: each draws `alwaysHtml` under its question and reads its boxes by `alwaysField` (data-f `always:…`).
//
// What goes without you waits in the outbox first: a line over the chat list, there only while it holds something, which
// says what goes, where, and in how long. Stop takes it back, and that kind asks again from then on. The time left is
// never in the markup: `data-goes`, written once a second while there is one to write. A link you pasted (paste.js) stands
// there too, ten seconds, with Undo.
const WHAT_SAY = { changes: 'ask for changes', comment: 'only comment', approve: 'approve' };
const WHAT_SENT = { changes: 'asks for changes', comment: 'comments', approve: 'approves it', push: 'pushes the fix' };
const HOLDS = [5, 10, 30];

// …and in a chat, where the yes is typed to its Claude (server/standing.mjs)
const CHAT_SAY = {
  changes: 'asking for changes',
  comment: 'comments and replies',
  approve: 'approving',
  push: 'pushing to my own PRs',
};

const CHAT_KINDS = Object.entries(CHAT_SAY).filter(([what]) => what !== 'push');
const CHAT_SENT = { changes: 'asks for changes', comment: 'comments', approve: 'approves', push: 'pushes' };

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

/** The sentence, in the words of the kind at hand: `about` is what the server says Always would cover (alwaysFor; in a
 *  chat alwaysInChat, whose yes is for chats alone). */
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

  if (about.chats) {
    const says = about.what === 'push' ? CHAT_SAY.push : alwaysPick('what', 'To what', CHAT_KINDS);

    return `<p class="alsent">Say yes for me in chats to ${says} in ${where}, after ${hold} in the outbox.</p>`;
  }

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

  await api('POST', '/api/always', {
    what,
    where: about[where],
    hold: Number(hold),
    ...(about.chats && { chats: true }),
  });

  always = null;
}

// ---- the outbox ---------------------------------------------------------------------------------------------------------
/** The time left, as a clock says it. `own`: a link you pasted, which no pause of the loops holds. */
function goesIn(at, own = false) {
  if (!own && lp.data?.rules.paused) return 'once loops go on';
  const left = Math.ceil((new Date(at).getTime() - Date.now()) / 1000);

  if (left <= 0) return 'now';
  if (left >= 3600) return `in ${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} min`;
  return `in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/** @param {ParentNode} [root] */
function fillGoes(root = document) {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-goes]'))) {
    const text = goesIn(el.dataset.goes, 'own' in el.dataset);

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

/** A link you pasted: what is said with it, and where. */
function outPasteHtml(one) {
  const chat = one.to && state.sessions.get(one.to);
  const where = chat ? `to ${chat.title}` : `in a new chat${noFolder(one.cwd) ? '' : ` in ${folderName(one.cwd)}`}`;

  const says = one.error
    ? `<span class="outerr">not sent: ${esc(one.error)}</span>`
    : `${esc(where)}, goes ${one.goes ? `<span class="outgo" data-goes="${esc(one.goes)}" data-own></span>` : 'now'}`;

  const off = outbox.busy.has(one.id) || (!one.goes && !one.error) ? ' disabled' : '';

  return `<div class="outr"><button type="button" class="outt" data-out-open="${esc(one.id)}" title="${esc(chat ? `${one.url} — open its chat` : one.url)}"><b>${esc(`${one.words[0]?.toUpperCase() || ''}${one.words.slice(1)}: ${one.label}`)}</b><small>${says}</small></button><button type="button" class="btn" data-out-act="stop" data-id="${esc(one.id)}"${off}>${one.error ? 'Drop it' : 'Undo'}</button><button type="button" class="btn" data-out-act="send" data-id="${esc(one.id)}"${off}>${one.error ? 'Try again' : 'Send now'}</button></div>`;
}

/** A chat's question, about to be answered by a standing yes. */
function outChatHtml(one) {
  const chat = state.sessions.get(one.chat);

  return `<div class="outr"><button type="button" class="outt" data-out-open="${esc(one.id)}" title="${esc(`${chat ? `${chat.title}: ` : ''}${one.says} — open the chat`)}"><b>${esc(`Yes, ${one.label}`)}</b><small>${esc(one.needs.map(kind => CHAT_SENT[kind]).join(', '))}, goes <span class="outgo" data-goes="${esc(one.goes)}"></span></small></button>${outBtns(one.id)}</div>`;
}

const outRowHtml = one =>
  one.paste
    ? outPasteHtml(one)
    : one.chat
      ? outChatHtml(one)
      : `<div class="outr"><button type="button" class="outt" data-out-open="${esc(one.id)}" title="${esc(`${one.title} — see all of it`)}"><b>${esc(one.sub || one.title)}</b><small>${esc(outSays(one))}, goes <span class="outgo" data-goes="${esc(one.goes)}"></span></small></button>${outBtns(one.id)}</div>`;

/** The line over the list, and the clock behind every time left on the page. What you pasted is always in sight; of the
 *  rest the first to go, and how many more. */
function outDraw() {
  const box = /** @type {HTMLElement} */ ($('#outbox'));
  const all = placeBar() ? [] : outAll();
  const pastes = all.filter(one => one.paste);
  const rest = all.filter(one => !one.paste);

  clearInterval(outbox.timer);
  if (outAll().length) outbox.timer = window.setInterval(() => document.hidden || fillGoes(), 1000);
  if (rest.length < 2) outbox.all = false;
  box.hidden = !all.length;

  const more =
    rest.length > 1
      ? `<button type="button" class="outmore" aria-expanded="${outbox.all}">${outbox.all ? 'Less' : `${rest.length - 1} more`}</button>`
      : '';

  setHtml(
    box,
    all.length
      ? `<h2 class="lgah">Outbox${more}</h2>${[...pastes, ...(outbox.all ? rest : rest.slice(0, 1))].map(outRowHtml).join('')}${outbox.wrong ? `<p class="outerr" role="alert">${esc(outbox.wrong)}</p>` : ''}`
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
  if (one.paste || one.chat) return void ((one.to || one.chat) && openSession(one.to || one.chat, { locate: true }));
  if (one.desk) ppGo(one.url);
  else lgGo(one.loop, one.id);
});
