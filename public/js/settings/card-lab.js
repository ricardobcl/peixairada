// How much a card carries (2026-09-25): large is the card as it always was, your last prompt and Claude's last reply;
// medium keeps only the last word of the two, whoever said it; compact keeps neither — the title, its chips, its PRs.
// A pref, not the server's word: it is how this window looks, like the widths and the folds. cardHtml marks the older
// word and CSS hides by the list's data-cards, so the slider re-renders nothing. A pending question is not a word of
// either: it stays at every size, the one line on a card that asks you to act.
// One line (2026-11-03, round XXII): compact at one height, its third row saying what there is to say. Listed last, for
// the control's data-v is its place here.
const CARD_SIZES = ['large', 'medium', 'compact', 'line'];

// Every part of a card (2026-11-03, round XXII): shown, or left out by CSS through data-hide; the age and the ✓ at rest, which come only
// under the pointer when left out. On this list, what the card in Settings › Chat list says of each: where it is, its name, what off means.
const CARD_PART = {
  tab: ['.top .repo', 'The project'],
  square: ['.top .repo .psq', 'The project’s colour'],
  branch: ['.top .chip.wtb', 'Its worktree'],
  launcher: ['.top .chip.env', 'The launcher it was started with'],
  agent: ['.top .chip.runas', 'The agent it runs as'],
  mute: ['.top .chip.cmute', 'Muted'],
  message: ['.top .chip.peerin', 'A message from another chat'],
  thread: [':is(.xund[data-key="thread"], .slkmk)', 'The Slack thread it came from'],
  where: ['.top .chip.elsewhere', 'Running elsewhere'],
  tick: ['.top .act', '✓', 'only under the pointer'],
  tickets: ['.top .ttks', 'Tickets'],
  prs: ['.top .tmx', 'PRs'],
  age: ['.trow .time', 'Its age', 'only under the pointer'],
  fable: ['.trow .fable', 'The F for Fable'],
  unread: ['.trow .badge', 'Unread count'],
  agents: [':is(.trow .chip.agents, .agl)', 'Agents'],
  live: ['.state.live', 'What it is doing'],
  move: ['.state.prmove', 'What a PR needs'],
  rounds: ['.prpips', 'Its PRs, counted by step'],
  pin: ['.top .ax.pin', 'The pin'],
  nap: ['.top .ax.zz', 'The snooze'],
  tokens: ['.trow .otk', 'Tokens this week, in + out'],
  limit: ['.state.stopped.limit', 'A plan limit, and when it is back'],
}; // 2026-11-24, round XXX's A5 and S5: on since 2026-11-25, under the pointer as the ✓; the tokens and the limit 2026-11-29;
// the launcher, the agent, the mute and a message 2026-12-18 (Card labels, trimmed), every label beside the name a part

const CARD_PARTS = [
  'prs',
  'rounds',
  'tickets',
  'agents',
  'tab',
  'square',
  'branch',
  'launcher',
  'agent',
  'mute',
  'message',
  'thread',
  'where',
  'fable',
  'unread',
  'move',
  'live',
  'age',
  'tick',
  'pin',
  'nap',
  'tokens',
  'limit',
];

const clab = { on: false, made: false, slack: false };

// The parts shown: prefs.cardParts, and those that came after it was first saved by their own pref, on at first, for a
// list saved before one came never names it and would leave it out: the project's square (prefs.cardSquare,
// 2026-12-17), and since 2026-12-18 the labels beside the name, unless prefs.cardPartsOff names them
const CARD_PARTS_LATE = ['square', 'launcher', 'agent', 'mute', 'message', 'thread'];

const cardPartsOn = () => [
  ...(Array.isArray(prefs.cardParts)
    ? prefs.cardParts
    : CARD_PARTS.filter(part => !['age', 'tick'].includes(part))
  ).filter(part => !CARD_PARTS_LATE.includes(part)),
  ...(prefs.cardSquare ? ['square'] : []),
  ...CARD_PARTS_LATE.filter(part => part !== 'square' && !prefs.cardPartsOff.includes(part)),
];

function applyCards() {
  if (!CARD_SIZES.includes(prefs.cards)) prefs.cards = 'compact';

  const sizeIndex = CARD_SIZES.indexOf(prefs.cards);
  const line = prefs.cards === 'line';

  $('#sessions').dataset.cards = line ? 'compact' : prefs.cards;
  $('#sessions').toggleAttribute('data-line', line);
  $('#sessions').toggleAttribute('data-bylane', !!prefs.cardsByLane && !line);
  $('#cardsByLane').checked = !!prefs.cardsByLane;
  $('#sessions').toggleAttribute('data-even', line || (prefs.cards === 'compact' && !!prefs.cardsEven)); // compact's own switch, and one line's rule

  // what a card shows besides its words (2026-10-21, prefs.cardParts): what is left out is hidden by CSS, the markup
  // the same, so a change redraws no card
  const parts = cardPartsOn();

  $('#sessions').dataset.hide = CARD_PARTS.filter(part => !parts.includes(part)).join(' ');
  $('#cardsEven').checked = !!prefs.cardsEven;
  $('#sessions').toggleAttribute('data-snipone', !!prefs.cardsSnipOne);
  $('#cardsSnipOne').checked = !!prefs.cardsSnipOne;

  // the settings: the size picked and what it carries, and its two switches under it — off, with why, where they do nothing
  for (const button of document.querySelectorAll('#cardsSize [data-v]')) {
    button.setAttribute('aria-checked', String(+button.dataset.v === sizeIndex));
  }

  $('#cardsSay').textContent = [
    'Your last prompt and Claude’s last reply',
    'The last word, yours or Claude’s',
    'The title, its chips and its PRs',
    'One height, and a line for the question, what a PR needs, what it is doing or the last word',
  ][sizeIndex];

  const offs = cardSwitchesOff();

  for (const [row, off, why] of [
    ['#laneRow', offs.cardsByLane, line ? 'One line keeps every card one height' : ''],
    ['#evenRow', offs.cardsEven],
    ['#snipRow', offs.cardsSnipOne],
  ]) {
    const element = $(row);
    const say = element.querySelector('small');

    element.classList.toggle('off', off);
    element.querySelector('input').disabled = off;
    say.textContent = off ? why || say.dataset.off : say.dataset.d;
  }

  if (clab.on) cardLabDraw();
  listChanged();
  fadeSoon(); // the cards changed height under the same scroll position; a PR matrix shown again is read (fadeOver)
}

const setCards = sizeIndex => {
  prefs.cards = CARD_SIZES[sizeIndex] || 'compact';
  savePrefs();
  applyCards();
  renderBoard();
}; // a folded card's line is in its markup (liveSlot); only what changed is redrawn

// The card setters (2026-12-13): Settings › Chat list's controls and the list bar's Display call the same ones, and
// read the same rule for a switch that does nothing at the size picked — off, with why, in the settings; off in Display.
/** @returns {{ cardsByLane: boolean, cardsEven: boolean, cardsSnipOne: boolean }} */
function cardSwitchesOff() {
  const line = prefs.cards === 'line';

  return {
    cardsByLane: prefs.cards === 'large' || line,
    cardsEven: prefs.cards !== 'compact',
    cardsSnipOne: line || (prefs.cards === 'compact' && !prefs.cardsByLane),
  };
}

/** @param {'cardsByLane' | 'cardsEven' | 'cardsSnipOne'} key @param {boolean} on */
function setCardSwitch(key, on) {
  prefs[key] = on;
  savePrefs();
  applyCards();
  if (key === 'cardsEven') renderBoard(); // one height a card: its agents' rows are drawn to it (agEven)
}

/** A part of every card shown, or left out (prefs.cardParts). */
function flipCardPart(part) {
  const on = Array.isArray(prefs.cardParts) ? prefs.cardParts : [];

  const off = prefs.cardPartsOff;

  if (part === 'square') prefs.cardSquare = !prefs.cardSquare;
  else if (CARD_PARTS_LATE.includes(part)) {
    prefs.cardPartsOff = off.includes(part) ? off.filter(other => other !== part) : [...off, part];
  } else prefs.cardParts = on.includes(part) ? on.filter(other => other !== part) : [...on, part];
  savePrefs();
  applyCards();
}

// ---- a card you click (2026-11-03, round XXII's T2): Settings › Chat list holds one real card, cardHtml's on a chat of words about itself, with
// every part on it at once, which no real card has. A click on a part leaves it out of every card, and a click on it here, faint, brings it back.
// The board's rules for the list reach it through a copy of them that lives while the pane shows: every rule naming #slist or #sessions,
// those two standing for .clab and .clabs at the same weight (:is() with an id that never matches), any other id in it never matching.
function clabCss() {
  const named = /#(slist|sessions)\b/;

  const swap = sel =>
    sel.replace(/#[A-Za-z_][\w-]*/g, match =>
      match === '#slist' ? ':is(#_, .clab)' : match === '#sessions' ? ':is(#_, .clabs)' : '#_',
    );

  const tops = sel => {
    const out = [];

    let cur = '';
    let depth = 0;

    for (const char of sel) {
      if (char === '(' || char === '[') depth++;
      if (char === ')' || char === ']') depth--;
      if (char === ',' && !depth) {
        out.push(cur);
        cur = '';
      } else cur += char;
    }

    return [...out, cur];
  };

  const walk = rules => {
    let css = '';

    for (const rule of rules) {
      if (rule.selectorText != null) {
        const keep = tops(rule.selectorText).filter(selector => named.test(selector));

        if (keep.length) css += `${keep.map(swap).join(',')}{${rule.style.cssText}}\n`;
      } else if (rule.cssRules && !(rule instanceof CSSKeyframesRule)) {
        const inner = walk(rule.cssRules);

        if (inner) css += `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${inner}}\n`;
      }
    }

    return css;
  };

  let text = '';

  for (const sheet of document.styleSheets) {
    try {
      text += walk(sheet.cssRules);
    } catch {
      // another origin's sheet, whose rules a page may not read: none of the board's
    }
  }

  return text;
}

function cardLabMake() {
  const at = new Date().toISOString();
  const who = login => ({ login, at, did: ['reviewed'] });
  const turn = why => ({ you: true, why, movedAt: at, at });

  const pr = (number, why) => ({
    url: `https://github.com/acme/project/pull/${number}`,
    label: `project#${number}`,
    number,
    state: 'open',
    title: 'A pull request',
    updated: at,
    people: [who('ana'), who('rui')],
    turn: turn(why),
  });

  const session = {
    id: 'cardlab',
    title: 'What the chat is about',
    project: 'project',
    cwd: state.sessions.get(state.current)?.cwd || '',
    status: 'idle',
    alive: true,
    model: 'fable',
    startedAt: at,
    lastActivity: at,
    agents: 1,
    lastReply: 'The last word, as much of it as the size lets through',
    lastReplyAt: at,
    worktree: { name: 'branch', branch: 'branch' },
    env: 'prod',
    agent: 'agent',
    muted: true,
    peerIn: { name: 'a chat', at, queued: true },
    tasks: [{ kind: 'monitor', what: 'what it watches' }],
    tickets: [{ key: 'KEY-1', cat: 'doing', url: 'https://example.invalid/' }],
    ...(slackOn() && { slack: [{ url: 'https://example.invalid/', title: 'What the thread says', from: true }] }),
    prs: [pr(1, 'why it is your move'), pr(2, 'and this one')],
    stopped: { why: 'limit', limit: 'five_hour', resetsAt: new Date(Date.now() + 3600e3).toISOString() },
  };

  const card = html2el(cardHtml(session));

  card.className = 'card idle';
  card.removeAttribute('data-id');
  const inCard = sel => card.querySelector(sel);

  inCard('.trow .time').textContent = '3m';
  inCard('.trow .otk').textContent = '102k tokens';
  inCard('.trow .fable')?.insertAdjacentHTML('afterend', '<span class="badge">2</span>');
  inCard('.state.live').innerHTML = '<span class="ll"><b>A tool</b><span>what it is doing</span></span>';
  const chip = inCard('.trow .chip.agents');

  chip.hidden = false;
  chip.textContent = '1 agent';
  const rows = inCard('.agl');

  rows.hidden = false;

  rows.innerHTML =
    '<div class="agr" data-st="run"><span class="agd"></span><span class="aga">What an agent was asked</span><span class="agt">2m</span><span class="agn">what it does now</span></div>';

  for (const el of card.querySelectorAll('a, button')) el.tabIndex = -1;

  for (const [part, [sel, name]] of Object.entries(CARD_PART)) {
    for (const el of card.querySelectorAll(sel)) {
      el.dataset.part = part;
      el.tabIndex = 0;
      el.setAttribute('role', 'switch');
      el.setAttribute('aria-label', name);
    }
  }

  return card;
}

function cardLabDraw() {
  const box = $('#cardLab');
  const on = cardPartsOn();

  box.toggleAttribute('data-snipone', !!prefs.cardsSnipOne);

  if (!clab.made || clab.slack !== slackOn()) {
    clab.made = true;
    clab.slack = slackOn(); // its thread is a part while Slack is on
    box.firstElementChild.replaceChildren(cardLabMake());
  }

  for (const el of box.querySelectorAll('[data-part]')) {
    const part = el.dataset.part;
    const [, name, off] = CARD_PART[part];
    const here = on.includes(part);

    el.classList.toggle('cpoff', !here);
    el.setAttribute('aria-checked', String(here));

    el.title = here
      ? `${name}: click to ${off ? 'keep it to the pointer' : 'hide it on every card'}`
      : `${name}: ${off || 'hidden'}. Click to ${off ? 'keep it at rest' : 'bring it back'}`;
  }

  const gone = CARD_PARTS.filter(part => !on.includes(part) && !CARD_PART[part][2]).map(part => CARD_PART[part][1]);

  $('#cardLabSay').textContent =
    `Click a part to hide it or bring it back. This card has them all at once, which no real one does.${gone.length ? ` Hidden: ${gone.join(', ')}.` : ''}`;
}

function cardLabShow(on) {
  if (on === clab.on) return;
  clab.on = on;
  clab.made = false;
  $('#clabCss')?.remove();

  if (!on) {
    $('#cardLab').firstElementChild.replaceChildren();
    return;
  }

  document.head.append(Object.assign(document.createElement('style'), { id: 'clabCss', textContent: clabCss() }));
  cardLabDraw();
}

$('#cardLab').addEventListener(
  'click',
  event => {
    event.preventDefault();
    event.stopPropagation();
    const el = event.target.closest('[data-part]');

    if (el) flipCardPart(el.dataset.part);
  },
  true,
);

$('#cardLab').addEventListener('contextmenu', event => {
  event.preventDefault();
  event.stopPropagation();
});

$('#cardLab').addEventListener('keydown', event => {
  const el = event.target.closest('[data-part]');

  if (el && (event.key === ' ' || event.key === 'Enter')) {
    event.preventDefault();
    event.stopPropagation();
    flipCardPart(el.dataset.part);
  }
});

// …and by lane (2026-10-12, a switch, off): the lanes that want you — a question, a PR at your move, Claude at work, a
// new reply — large whatever the slider says, the rest at its size. cardHtml marks those cards .roomy; the list's
// data-bylane lets the mark count, so the switch, like the slider, re-renders nothing.
$('#cardsByLane').addEventListener('change', event => setCardSwitch('cardsByLane', event.target.checked));

$('#cardsSize').addEventListener('click', event => {
  const button = event.target.closest('[data-v]');

  if (button) setCards(+button.dataset.v);
});

$('#cardsEven').addEventListener('change', event => setCardSwitch('cardsEven', event.target.checked));

$('#cardsSnipOne').addEventListener('change', event => setCardSwitch('cardsSnipOne', event.target.checked));

// Merged and closed PRs off the squares (2026-12-07; matrixPrs): what the pick does, said under it; a change draws the
// cards, the header and its PR list again
const SETTLE_SAY = {
  day: 'A day after one merges or closes, it leaves the card’s and the header’s squares for the folded end of the header’s PR list. A chat with none open keeps its newest',
  now: 'Once one merges or closes, it leaves the squares for the folded end of the header’s PR list. A chat with none open keeps its newest',
  never: 'Every PR a chat names keeps its square',
};

function applySettle() {
  if (!Object.hasOwn(SETTLE_SAY, prefs.prsSettle)) prefs.prsSettle = 'day';
  $('#prsSettle').value = prefs.prsSettle;
  $('#prsSettleSay').textContent = SETTLE_SAY[prefs.prsSettle];
}

applySettle();

$('#prsSettle').addEventListener('change', event => {
  prefs.prsSettle = event.target.value;
  savePrefs();
  applySettle();
  renderBoard();
  renderHead(state.sessions.get(state.current));
});

// When mornings start, for a snooze's Tomorrow morning and Next week (Z3).
$('#mornings').value = String(prefs.mornings ?? 9);

$('#mornings').addEventListener('change', event => {
  prefs.mornings = Number(event.target.value) || 9;
  savePrefs();
});

applyCards();

// A change of half, or of your colours, drawn again on the list and the open chat's header.
const redrawColors = () => {
  renderBoard();
  const session = state.sessions.get(state.current);

  if (session) renderHead(session);
};
