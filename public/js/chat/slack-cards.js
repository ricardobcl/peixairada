// ---- the board's own Slack cards, over Claude's terminal (2026-12-28; Settings › Slack, off at first) -------------------
// The threads and drafts of a chat that runs here, as cards of the page's: real type, a text box where words are yours to
// change, a press that is a button. The board's plugin in that claude says what each holds and keeps rows for it (the
// server's slack/cards.mjs); this draws the card, laid on them by over-term.js. Nothing here is Slack's markup: the plugin
// read the words into parts, and each is escaped.
const CARD_FACES = 5;
const CARD_LAST = 2; // of a folded thread, the messages under the fold, as the plugin's own
const SURE_MS = 600; // Send's second press stands where the first did: a double-click is no yes to it, as in the plugin's
let sureAt = -Infinity; // when the first was, by the event's own clock

const slackDrawsCards = () => slackOn() && state.config?.slack?.cards === true;

// ---- what a card says ----

const cardFace = ({ letters, hue }) =>
  `<i class="slkcf" style="background:${/^#[0-9a-f]{6}$/.test(hue) ? hue : 'var(--muted)'}" aria-hidden="true">${esc(letters)}</i>`;

function cardPart({ text, code, at, you, href, bold, italic, struck, stands }) {
  let html = esc(text);

  if (code) html = `<code>${html}</code>`;
  else if (you || at) html = `<span class="${you ? 'you' : 'at'}">${html}</span>`;
  else if (href) html = `<a href="${esc(href)}" title="${esc(href)}">${html}</a>`;
  if (stands) html += ` <span class="slkcs" data-tone="${esc(stands.tone)}">${esc(stands.words)}</span>`;
  if (stands?.more) html += ` <span class="slkcs">· ${esc(stands.more)}</span>`;
  if (struck) html = `<s>${html}</s>`;
  if (italic) html = `<em>${html}</em>`;
  return bold ? `<b>${html}</b>` : html;
}

const cardBlock = ({ kind, text, parts = [], mark, deep = 0 }) => {
  const words = parts.map(cardPart).join('');

  if (kind === 'code') return `<div class="slkcc">${esc(text)}</div>`;
  if (kind === 'quote') return `<div class="slkcq">${words}</div>`;

  if (kind === 'item') {
    return `<div class="slkci" style="--deep:${Number(deep)}"><span>${esc(mark)}</span><span>${words}</span></div>`;
  }

  return `<p>${words || '&nbsp;'}</p>`;
};

const cardWords = blocks => blocks.map(cardBlock).join('');

const cardButton = (act, label, cls = '') =>
  `<button type="button" class="slkcb${cls}" data-do="${act}">${label}</button>`;

function cardMessage(message, at, first) {
  const again = message.again && !first;
  const pills = message.reactions.map(({ name, count }) => `<span>${esc(name)}${count > 1 ? ` ${count}` : ''}</span>`);

  const files = message.attached.map(({ name, size }) => `<span>${esc(name)}<small>${esc(size)}</small></span>`);

  return `<div class="slkcm${again ? ' again' : ''}" data-n="${at}">${again ? '<i></i>' : cardFace(message)}<div>${
    again
      ? ''
      : `<div class="slkcw"><b>${esc(message.who)}</b><time>${esc(first ? message.whenFirst : message.when)}</time></div>`
  }<div class="slkcx">${cardWords(message.blocks)}</div>${files.length ? `<div class="slkcp">${files.join('')}</div>` : message.files ? '<div class="slkcp"><span>a file</span></div>' : ''}${pills.length ? `<div class="slkcp">${pills.join('')}</div>` : ''}</div><div class="slkca">${message.words ? cardButton('copy', 'Copy') + cardButton('give', 'Give to Claude') : ''}${message.link ? cardButton('at', 'Open') : ''}</div></div>`;
}

function cardThread(card, level) {
  const { messages, title, count } = card;
  const open = card.link ? cardButton('open', 'Open in Slack', ' word') : '';
  const head = rest => `<div class="slkch"><b>${esc(title)}</b>${rest}</div>`;

  if (level === 'line') {
    const said = messages[0].blocks.map(({ parts = [] }) => parts.map(part => part.text).join('')).join(' ');

    return head(
      `<span class="slkcl">${esc(said)}</span><span>${esc(count)}</span>${cardButton('whole', 'Show', ' word')}`,
    );
  }

  const folded = card.long && level !== 'whole';
  const hidden = folded ? messages.slice(1, -CARD_LAST) : [];
  const faces = [...new Map(hidden.map(message => [message.letters + message.hue, message])).values()];

  const rows = messages.map((message, at) =>
    cardMessage(message, at, !at || (hidden.length > 0 && at === messages.length - CARD_LAST)),
  );

  if (hidden.length) {
    rows.splice(
      1,
      hidden.length,
      `<button type="button" class="slkcmore" data-do="whole">${faces.slice(0, CARD_FACES).map(cardFace).join('')}<span>${several(hidden.length, 'more message')}</span></button>`,
    );
  }

  return `${head(`<span>${esc(count)}</span>${card.long && !folded ? cardButton('short', 'Fold', ' word') : ''}${folded && !hidden.length ? cardButton('whole', 'Show all of it', ' word') : ''}${open}`)}<div class="slkcms${folded ? ' folded' : ''}">${rows.join('')}</div>`;
}

const cardSay = (words, cls = '') => `<span class="slkcsay${cls}">${esc(words)}</span>`;

/** A message on its way; and the second press, which says where it goes. */
const cardGoing = card =>
  `<span class="slkcgo"><i></i></span>${cardSay(`on its way${card.to ? ` to ${card.to}` : ''}`)}`;

const cardSure = (card, maybe) =>
  `${cardButton('send', `Send${maybe ? ' again' : ''}${card.to ? ` to ${esc(card.to)}` : ' it'} now`, ' go')}${cardButton('unsure', 'Not yet')}${cardSay('as you, marked “Sent using @Claude”')}`;

/** A draft: its head, its words unless they are being changed, and what can be done with it. */
function cardDraft(card, draft, editing) {
  const to = card.to ? `to ${esc(card.to)}` : 'for Slack';
  const { error: no, maybe = draft?.maybe } = slkd.no.get(card.id) || draft || {};
  const edited = slkd.edits.has(card.id);
  const wrong = no ? cardSay(no, ' no') : '';

  const foot = draft?.sending
    ? cardGoing(card)
    : slkd.sure === card.id && !draft?.files
      ? wrong + cardSure(card, maybe)
      : `${wrong}${draft?.files ? (draft.url ? cardButton('open', 'Open in Slack', ' go') : '') : `${cardButton('sure', 'Send', ' go')}${editing ? '' : cardButton('edit', 'Edit')}`}${cardButton('copy', 'Copy')}${edited ? cardButton('undo', 'Put Claude’s back') : ''}${draft?.lost ? cardSay('Slack did not take the draft: these words are here alone') : draft?.files ? cardSay('Slack alone sends its files') : ''}`;

  return {
    main: `<div class="slkch"><b class="tag">Draft</b><span>${to}${card.inThread ? ', in the thread' : ''}${draft?.files ? `, ${draftFiles(draft)}` : ''}${maybe && !draft?.sending ? ' · it may have gone' : ''}</span></div>${editing ? '' : `<div class="slkcx">${cardWords(card.blocks)}</div>`}`,
    foot,
    text: editing ? draftText(card.id) : null,
    still: !!draft?.sending,
  };
}

/** A card as it stands: `text`, the words in its box, null for none; `still`, they are on their way. */
function cardNow(session, { card, level, editing }) {
  if (card.kind === 'draft') return cardDraft(card, draftOf(session, card.id), editing);
  const shown = level || card.level;
  const answers = shown !== 'line' && card.link && session; // folded to its line, it is only its line

  return {
    main: cardThread(card, shown),
    foot: answers ? answerFoot(session, card) : '',
    text: answers ? answerText(session, card) : null,
    still: !!(answers && answerOf(session, card.key)?.sending),
  };
}

// ---- a drawer's cards ----

/** The cards its plugin says, those that changed. */
function cardsHeard(tm, cards) {
  tm.slk ||= { cards: new Map() };

  for (const card of cards) {
    const known = tm.slk.cards.get(card.nr);
    const same = known?.id === card.id;

    if (known && !same) unlay(tm, `slack ${card.nr}`);
    if (card.kind === 'draft') slkd.words.set(card.id, card.text);

    tm.slk.cards.set(card.nr, {
      ...(same ? known : { el: null, drawn: null, rows: 0, level: null, editing: slkd.edits.has(card.id) }),
      card,
      ...{ id: card.id, nr: card.nr, wide: card.wide, needs: cardsNeed },
      ...(same && known.card.level !== card.level && { level: null }), // folded or shown by a press on its link
      grounds: [parseInt(card.ground.slice(1), 16)],
    });
  }

  cardsDraw(tm);
}

/** None of them any more: another drawer, or the switch. */
function cardsDrop(tm) {
  for (const nr of tm.slk?.cards.keys() || []) unlay(tm, `slack ${nr}`);
  tm.slk = null;
}

/** The rows they need, for the plugin to keep. */
function cardsNeed(tm, needed) {
  if (tm.ws?.readyState === 1) tm.ws.send(JSON.stringify({ t: 'rows', rows: Object.fromEntries(needed) }));
}

const cardOfEvent = (tm, target) => tm.slk?.cards.get(Number(target.closest('.slkc')?.dataset.nr)) || null;

/** Every card of a drawer drawn as it stands, and the rows it needs said. */
function cardsDraw(tm) {
  if (!tm.slk) return;
  if (!slackDrawsCards()) return cardsDrop(tm);
  const session = state.sessions.get(tm.sessionId);

  let changed = false;

  for (const [nr, one] of tm.slk.cards) {
    const { card } = one;

    if (!one.el?.isConnected) {
      const [says, box] =
        card.kind === 'thread'
          ? [`Slack thread, ${card.title}`, 'aria-label="Your answer" placeholder="Answer in the thread…"']
          : ['Slack draft', 'aria-label="The message"'];

      one.drawn = null;

      one.el = html2el(
        `<section class="slkc" data-nr="${nr}" data-kind="${card.kind}" aria-label="${esc(says)}"><div class="slkcn"><div class="slkcmain"></div><textarea class="slkct" rows="1" ${box} spellcheck="true" hidden></textarea><div class="slkcfoot" aria-live="polite"></div></div></section>`,
      );

      one.el.addEventListener('click', event => cardPress(tm, event));
    }

    layBox(tm, `slack ${nr}`, one);

    const now = cardNow(session, one);
    const drawn = JSON.stringify([now, card.wide, tm.xt.options.fontSize]);

    if (one.drawn === drawn) continue; // the board is drawn far more often than a card changes
    one.drawn = drawn;
    changed = true;
    const [main, area, foot] = /** @type {any} */ (one.el.firstElementChild.children);

    setHtml(main, now.main);
    setHtml(foot, now.foot);
    foot.hidden = !now.foot;
    area.hidden = now.text === null;
    area.readOnly = now.still;
    if (now.text !== null && area.value !== now.text) area.value = now.text;
  }

  if (!changed) return;
  laidMeasure(tm);
  laidPlace(tm);
}

// ---- a press on one ----

function cardPress(tm, event) {
  const target = /** @type {HTMLElement} */ (event.target);
  const one = cardOfEvent(tm, target);
  const session = state.sessions.get(tm.sessionId);

  if (!one || !session) return;
  const button = /** @type {HTMLElement} */ (target.closest('[data-do]'));

  if (!button || (button.dataset.do === 'send' && event.timeStamp - sureAt < SURE_MS)) return;
  if (button.dataset.do === 'sure') sureAt = event.timeStamp;
  const { card } = one;
  const { id } = card;
  const said = ok => note(button, ok ? 'Copied' : 'Could not copy it', !ok);
  const level = to => () => (one.level = to);

  const does =
    card.kind === 'draft'
      ? {
          sure: () => (slkd.sure = id),
          unsure: () => (slkd.sure = null),
          send: () => void draftSend(session, id),
          open: () => openExternal(draftOf(session, id)?.url, { s: session }),
          copy: () => void copyText(draftText(id)).then(said),
          edit: () => {
            one.editing = true;
            cardsDraw(tm);
            one.el.querySelector('textarea').focus();
          },
          undo: () => {
            draftEdit(id, slkd.words.get(id));
            slkd.sure = null;
            one.editing = false;
          },
        }
      : {
          whole: level('whole'),
          short: level('short'),
          open: () => slackAsk({ chat: session.id, url: card.link }),
          ...answerDoes(session, card),
          ...cardMessageDoes(session, card.messages[Number(button.closest('.slkcm')?.dataset.n)], said),
        };

  does[button.dataset.do]?.();
  used('press:slackCard');
  draftsDraw();
}

const cardMessageDoes = (session, message, said) =>
  message && {
    copy: () => void copyText(message.words).then(said),
    give: () => slackGive({ chat: session.id, title: 'a message in Slack', text: message.give }),
    at: () => slackAsk({ chat: session.id, url: message.link }),
  };

/** The cards of every drawer in sight drawn again: a draft on its way, its words changed, the look. */
function slackCardsDraw() {
  for (const tm of terms) if (tm.kind === 'claude') cardsDraw(tm);
}

document.addEventListener('input', event => {
  const area = /** @type {HTMLTextAreaElement} */ (/** @type {Element} */ (event.target).closest?.('.slkct'));
  const tm = area && terms.find(one => one.laid?.layer.contains(area));
  const one = tm && cardOfEvent(tm, area);

  if (!one) return;

  if (one.card.kind === 'thread') answerEdit(state.sessions.get(tm.sessionId), one.card, area.value);
  else {
    slkd.sure = null; // other words than those you said yes to
    slkd.no.delete(one.id);
    draftEdit(one.id, area.value);
  }

  draftsDraw();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !(/** @type {Element} */ (event.target).closest?.('.slkct'))) return;
  event.preventDefault();
  /** @type {HTMLElement} */ (event.target).blur();
  keysBack();
});

hear('board:drawn', () => {
  terms.forEach(sayLook); // the switch
  slackCardsDraw();
});
