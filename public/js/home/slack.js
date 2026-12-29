// ---- Home's Slack catch-up (2026-12-24) --------------------------------------------------------------------------------
// The last hour, since your last full look, or today, read at your press (server/slack/catchup.mjs) and drawn as it stands
// on every page (`state.slackLook`, the stream's). First the board's own count, one line; under it the haiku; then what
// waits on you, asks you, is good to know, each row saying who, where and why it is there. A row opens its message in
// Slack; beside it, the chat that has its thread, or a chat begun on it. What was left out is behind its count, each
// with its reason. Every word of Slack's is text here: esc, never md().
const slkHome = { left: false, starting: false };

const SLACK_GROUPS = [
  ['waits_on_you', 'Waits on you'],
  ['asks_you', 'Asks you'],
  ['good_to_know', 'Good to know'],
];

function slackNews(look) {
  if (look?.state === 'looking' && state.slackLook?.state !== 'looking') slkHome.left = false;
  state.slackLook = look;
  homeSoon();
  if ($('#settings').open) slackSetDraw(); // when the watch last looked
}

const slackClock = at =>
  new Date(at).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    ...(isToday(at) ? {} : { weekday: 'short' }),
  });

const isToday = at => new Date(at).toDateString() === new Date().toDateString();

/** The chat a row's thread is in: one still open first, then the latest. */
const slackRowChat = row =>
  [...state.sessions.values()]
    .filter(session => onBoard(session) && session.slack?.some(thread => thread.key === row.key))
    .sort((left, right) => Number(!!left.done) - Number(!!right.done) || byWord(left, right))[0] || null;

function slackRow(row, at) {
  const where = row.place === 'channel' ? slackPlace({ kind: row.place, name: row.name }) : ''; // the rest say it already
  const chat = slackRowChat(row);

  const act = row.done
    ? ''
    : chat
      ? `<button type="button" class="btn" data-slk="chat" title="${esc(`Open its chat: ${chat.title}`)}">Its chat</button>`
      : `<button type="button" class="btn" data-slk="start" title="${esc(row.folder ? `A new chat in ${folderName(row.folder)} that checks this thread` : 'A new chat that checks this thread: you pick its folder')}">${row.folder ? `Start a chat in ${esc(folderName(row.folder))}` : 'Start a chat…'}</button>`;

  return `<div class="hsl${row.done ? ' done' : ''}" data-at-row="${at}"><button type="button" class="hslm" data-slk="open" title="Open the message in Slack"><b>${esc(row.who || 'Somebody')}</b> ${esc(row.what)}<small>${row.done ? `${esc(row.done)} · ` : ''}${[row.why, where].filter(Boolean).map(esc).join(' · ')} · <time data-at="${esc(row.at)}"></time></small></button>${act}</div>`;
}

/** The board's own count, in a line. */
function slackCount(look) {
  const count = kind => look.rows.filter(row => row.kind === kind).length;
  const [waits, asks] = [count('waits_on_you'), count('asks_you')];

  const said = [
    waits && `${waits} ${waits === 1 ? 'waits' : 'wait'} on you`,
    asks && `${asks} ${asks === 1 ? 'asks' : 'ask'} you`,
  ].filter(Boolean);

  return `${said.length ? said.join(', ') : 'Nothing waits on you'}, of ${several(look.seen, 'message')} since ${slackClock(look.after)}.`;
}

/** The block's lines, for setKids: none while Slack is off. */
function slackHomeLines() {
  const look = slackOn() && state.slackLook;

  if (!look) return [];
  const busy = look.state === 'looking';

  const pick = (range, label, tip) =>
    `<button type="button" class="btn" data-slk="look" data-range="${range}" title="${esc(tip)}"${busy ? ' disabled' : ''}>${esc(label)}</button>`;

  const lines = [
    `<div class="hsec" role="heading" aria-level="3">Slack${look.at ? ` <span>as of ${esc(slackClock(look.at))}</span>` : ''}</div>`,
    `<div class="hslp">${pick('hour', 'Last hour', 'What came in the last hour')}${look.lookedAt ? pick('since', `Since your last full look, ${slackClock(look.lookedAt)}`, 'What came since the last look that left nothing out, four days at most') : ''}${pick('today', 'Today', 'What came since midnight')}<small aria-live="polite">${busy ? 'Claude is reading your Slack: it takes a minute or two…' : look.state === 'none' ? 'Your Claude reads it: a minute or two, about 2 cents a time' : ''}</small></div>`,
  ];

  if (look.state === 'failed') lines.push(`<p class="hsln no">Slack was not read: ${esc(look.error)}</p>`);
  if (!look.at) return lines;

  lines.push(
    `<p class="hsln"><b>${esc(slackCount(look))}</b>${look.dropped.length ? ` <button type="button" class="hgo" data-slk="left" aria-expanded="${slkHome.left}">${look.dropped.length} left out as done</button>` : ''}</p>`,
  );

  if (look.haiku) lines.push(`<p class="hslh">${look.haiku.split('\n').map(esc).join('<br>')}</p>`);

  for (const [kind, label] of SLACK_GROUPS) {
    const rows = look.rows.map((row, at) => [row, at]).filter(([row]) => row.kind === kind);

    if (rows.length) {
      lines.push(`<div class="hslg" role="heading" aria-level="4">${label}</div>`);
      for (const [row, at] of rows) lines.push(slackRow(row, at));
    }
  }

  if (slkHome.left && look.dropped.length) {
    lines.push('<div class="hslg" role="heading" aria-level="4">Left out</div>');
    look.dropped.forEach((row, at) => lines.push(slackRow(row, `left ${at}`)));
  }

  return lines;
}

/** A chat begun on a row's thread, your words the thread's link: in the folder the thread is about, else in one you
 *  pick. */
async function slackStart(row) {
  if (slkHome.starting) return; // one press, one chat
  slkHome.starting = true;
  const words = `check ${row.url}`;

  try {
    if (!row.folder) return pickOpen('new', { words });
    pick.words = words;
    await newChatIn(row.folder);
  } finally {
    slkHome.starting = false;
  }
}

$('#log').addEventListener('click', event => {
  const button = event.target.closest('#home [data-slk]');

  if (!button) return;
  const look = state.slackLook;
  const at = button.closest('[data-at-row]')?.dataset.atRow || '';
  const row = at.startsWith('left ') ? look.dropped[+at.slice(5)] : look.rows[+at];

  const does = {
    look: () =>
      api('POST', '/api/slack/catchup', { range: button.dataset.range })
        .then(slackNews)
        .catch(error => note(button, error.message, true)),
    left: () => {
      slkHome.left = !slkHome.left;
      drawHome();
    },
    open: () => slackOpen(slackTarget(row.url), null, inApp !== event.altKey), // no chat to open it beside: Slack's app
    chat: () => openSession(slackRowChat(row).id, { locate: true }),
    start: () => slackStart(row),
  };

  does[button.dataset.slk]();
});
