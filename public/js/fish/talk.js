// ---- your talk with the fish (2026-12-24) -------------------------------------------------------------------------------
// One lasting talk, the server's (server/fish/talk.mjs): read as the box opens and again as the stream says it moved. An
// answer may come with a button to the one thing it is about, or with words for a chat, sent by your press alone; what it
// names is a press away in its words. It goes on with the box shut: the bar says it answered. Words an hour apart are two
// talks to the eye (2026-12-27): the one before is a line till you unfold it, its ages (“2 h”) no longer so.
const FISH_SITTING = 60 * 60_000;

const ftalk = {
  said: /** @type {any[]} */ ([]),
  v: 0,
  read: false, // since this page was opened
  undo: false,
  sending: '', // the proposal on its way
  no: new Map(), // …why one did not go: { why, now }, `now` where its chat stands, gone on since the words were written
  back: '', // the answer that never came, its question back in the box
  why: '', // …or why one was not even asked
};

const fishAsking = () => !!state.fish?.talk?.asking;

/** Words of yours on their way, and no server to take them: they go as it is back (api waits for it). */
const fishCutOff = () =>
  !bar.conn && (fishAsking() || !!ftalk.sending || [...fbox.said.values()].some(one => !one.done));

/** Where the talk of now begins. */
function fishNow() {
  const { said } = ftalk;
  let from = said.length;
  let next = Date.now();

  while (from && next - Date.parse(said[from - 1].at) < FISH_SITTING) next = Date.parse(said[--from].at);
  return from;
}

/** Whether it is a talk you are in, or one you unfolded: what waits folds into its water meanwhile. */
const fishTalking = () => fishAsking() || fbox.old || fishNow() < ftalk.said.length;

/** How long ago, of a talk: `2h ago`, `yesterday`, `Friday`. */
const fishAgo = at =>
  dayOf(at) === 'Today' ? `${Math.max(1, Math.round((Date.now() - Date.parse(at)) / 3_600_000))}h ago` : sinceLow(at);

/** The places it can take you to, by the name it is told. */
const FISH_PLACES = [
  { id: 'home', name: 'Home: what wants you', open: () => hotHome() },
  { id: 'prs', name: 'PRs: every pull request, by whose turn it is', open: () => ppOpen() },
  { id: 'loops', name: 'Loops: what goes on without you', open: () => settingsAt('loops', '#lrOwn') },
  { id: 'keeps', name: 'Keeps going: the chats that go on without you', open: () => setFilter('keeps') },
  { id: 'skills', name: 'Skills: every skill and agent the chats can reach', open: () => skillsOn() || skOpen() },
  {
    id: 'usage',
    name: 'Usage: how much of the Claude plan is spent',
    open: () => setTimeout(() => barPanel('usage'), 0), // after this very click, which would put it away
  },
];

async function fishTalkLoad() {
  if (!fishTalks()) return;

  try {
    fishTalkTake(await api('GET', '/api/fish/talk'));
  } catch (error) {
    console.error('fish talk', error); // the talk as last read; the next word of it asks again
  }
}

function fishTalkTake(data) {
  if (!fishTalks() || data.v < ftalk.v) return; // turned off meanwhile, or an older answer than the one drawn
  // a question that failed before this page was there stays in the talk: you may have let it go since
  if (!ftalk.read && data.said.at(-1)?.bad) ftalk.back = data.said.at(-1).id;
  Object.assign(ftalk, { said: data.said, v: data.v, undo: data.undo, read: true });
  if (!data.said.length) fbox.old = false;
  state.fish.talk = { v: data.v, asking: data.asking };
  if (!fishy.open) return;
  fishWordsBack();
  fishBoxDraw();
}

/** A question with no answer, stopped or failed: its words back in the box, once, unless you are writing another. */
function fishWordsBack() {
  const [asked, last] = ftalk.said.slice(-2);

  if (!last?.bad || ftalk.back === last.id) return;
  ftalk.back = last.id;
  if (asked.role !== 'user' || fishAsk.value) return;
  fishAsk.value = asked.text;
  fishGrow();
}

/** The stream: it moved. The box open, it is read again; shut, an answer is said by the bar. */
function fishTalkNews(was, now) {
  if (!now) {
    Object.assign(ftalk, { said: [], v: 0, read: false, undo: false, why: '' }); // off: the server has it, for when it is on
    if (['answered', 'failed'].includes(fishy.unread)) fishy.unread = '';
    return;
  }

  if (now.v === ftalk.v) return;
  if (was && was.v > now.v) ftalk.v = 0; // the server started again

  if (fishy.open) void fishTalkLoad().then(fishAnswered);
  else if (was?.asking && !now.asking) fishUnread(now.failed ? 'failed' : 'answered');
}

/** What came of your question, or of your word to a chat, with the box shut: said by the bar till you open it. */
function fishUnread(how) {
  fishy.unread = how;
  fishDraw();

  if (fishMay()) {
    fishLine(
      `<b>${{ answered: 'It has answered you', failed: 'It could not answer you', unsent: 'Your word did not go' }[how]}</b>`,
    );
  }
}

/** Its newest answer, as it comes: what it is about is shown on the list. */
function fishAnswered() {
  const last = ftalk.said.at(-1);

  if (last?.role !== 'fish' || fishAsking() || fishy.shown === last.id) return;
  fishy.shown = last.id;
  fishThinks(false);
  if (last.show?.kind === 'chat' && !last.propose) fishShow(last.show.id);
}

/** A chat by the title its card has: its Claude is told of none that is only your own words. */
const fishChatName = (id, name) => state.sessions.get(id)?.title || name;

const FISH_KEYS = /[⌃⌥⇧⌘]+(?:[A-Z0-9,.⏎←→↑↓]|Space)?/g;

/** An answer's words: what it names a press from it, a key as keys are drawn. */
function fishWords({ text, names = [] }) {
  const by = new Map(names.map(one => [esc(one.name), one]));

  // the names first: a title may hold a code of its own
  const named = esc(text).replace(/“([^”]+)”/g, (whole, name) => {
    const one = by.get(name);

    return one
      ? `<span role="button" tabindex="0" class="fbn" data-fb="go" data-kind="${esc(one.kind)}" data-id="${esc(one.id)}">${name}</span>`
      : whole;
  });

  return ticks(named).replace(FISH_KEYS, keys => `<kbd>${keys}</kbd>`);
}

/** The one thing an answer is about, by the name it has on the board. */
const fishGoSays = ({ kind, id, name }) =>
  kind === 'chat'
    ? fishChatName(id, name)
    : kind === 'setting'
      ? `${name.split(' › ').at(-1)} in Settings`
      : name.split(': ')[0];

function fishMsgHtml(one) {
  const { id, role, text, show, propose, bad, names = [] } = one;

  const go =
    show && !names.some(named => named.id === show.id) // it is in its words already
      ? `<button type="button" class="btn" data-fb="go" data-kind="${esc(show.kind)}" data-id="${esc(show.id)}">Open ${esc(fishGoSays(show))}</button>`
      : '';

  return `<div class="fbm ${role}${bad ? ' bad' : ''}" data-msg="${esc(id)}"><p>${role === 'fish' ? fishWords(one) : esc(text)}</p>${propose ? fishProposeHtml(one) : go}</div>`;
}

/** The talk's rows: what is of now, under one line for what was before; unfolded, all of it, a day over each. */
function fishRows() {
  const { said } = ftalk;
  const from = fishNow();

  if (!fbox.old) {
    const before =
      from && fishTalking()
        ? [`<button type="button" class="fbold" data-fb="old">Earlier, ${esc(fishAgo(said[from - 1].at))}</button>`]
        : [];

    return [...before, ...said.slice(from).map(fishMsgHtml)];
  }

  return said.flatMap((one, index) =>
    index && Date.parse(one.at) - Date.parse(said[index - 1].at) < FISH_SITTING
      ? [fishMsgHtml(one)]
      : [`<div class="fbday">${esc(dayOf(one.at) === 'Today' ? hhmm(one.at) : dayOf(one.at))}</div>`, fishMsgHtml(one)],
  );
}

function fishProposeHtml({ id, propose }) {
  const chat = esc(fishChatName(propose.chat, propose.name));

  const to =
    propose.end !== 'started' && propose.chat
      ? `To “${chat}”${propose.where ? ` in ${esc(propose.where)}` : ''}`
      : `A new chat${propose.name ? ` in ${esc(propose.name)}` : ', in no folder'}`;

  const path = propose.cwd || state.sessions.get(propose.chat)?.cwd || '';
  const end = { sent: 'Sent', started: 'Started', dropped: 'Dropped' }[propose.end];
  const command = !end && /^[!/]/.test(propose.words); // the server's isCommand: it would run, so it is yours to type

  const no = command ? null : ftalk.no.get(id);

  const why = command
    ? `It begins with “${propose.words[0]}”, so Claude Code would run it as a command: that is yours to type`
    : no && `Not sent: ${no.why}`;

  const go = propose.chat
    ? `Send ${no?.now ? 'anyway ' : ''}to “${chat}”`
    : `Start it${propose.name ? ` in ${esc(propose.name)}` : ''}`;

  const open = (propose.end ? propose.end !== 'dropped' : no && propose.chat)
    ? `<button type="button" class="btn" data-fb="chat" data-id="${esc(propose.chat)}">Open it</button>`
    : '';

  const acts = end
    ? `<span>${end}</span>${open}`
    : ftalk.sending === id
      ? '<span>On its way…</span>'
      : `${open}${command ? fishBtn('copy', 'Copy it') : fishBtn('send', go, id === ftalk.said.at(-1).id ? ' main' : '')}${fishBtn('drop', 'Drop it')}`;

  return `<div class="fbp"><b title="${esc(path)}">${to}</b><p>${esc(propose.words)}</p>${why ? `<p class="no" role="alert">${esc(why)}</p>` : ''}<div class="fbacts">${acts}</div></div>`;
}

/** A message taller than the talk is read from its top: whom its words go to is said there. */
function fishFromTop(log) {
  const above = log.getBoundingClientRect().top + 12 - log.lastElementChild.getBoundingClientRect().top;

  if (above > 0) log.scrollTop -= above;
}

/** Drawn again; answers whether anything in it changed. */
function fishTalkDraw(down) {
  const log = $('#fishBox .fblog');
  const asking = fishAsking();
  const rows = fishRows();
  const why = $('#fishBox .fbno');
  const thinks = asking && bar.conn;
  const more = log.lastElementChild?.dataset.msg !== (thinks ? undefined : ftalk.said.at(-1)?.id); // *Thinking…* has none

  if (thinks) rows.push(`<div class="fbm fish wait"><p>Thinking…</p>${fishBtn('stop', 'Stop', ' quiet')}</div>`);
  const drew = setKids(log, rows) || why.textContent !== ftalk.why;

  why.textContent = ftalk.why;
  why.hidden = !ftalk.why;
  log.hidden = !rows.length;
  if (down || more) log.scrollTop = log.scrollHeight;
  if (more && rows.length) fishFromTop(log);

  const over = $('#fishOver');

  over.hidden = !ftalk.undo && (!fishTalking() || asking);
  setHtml(over, ftalk.undo ? 'Undo' : ICON.reload);
  over.classList.toggle('undo', ftalk.undo);
  over.title = ftalk.undo ? 'The talk, back' : 'Start over · its Undo stays ten seconds';
  over.setAttribute('aria-label', ftalk.undo ? 'Undo: the talk, back' : 'Start over');
  fishWrote();
  fishBox.classList.toggle('thinks', thinks);
  fishThinks(thinks);
  return drew;
}

/** The field holds words, or not: its arrow is the one solid button while it does. */
function fishWrote() {
  const words = !!fishAsk.value.trim();

  fishBox.classList.toggle('writes', words);
  $('#fishGo').disabled = !words || fishAsking();
}

/** What only the page knows of the board, by name: the settings, the keys and the places. */
const fishPage = () => ({
  // what a plugin drew is its own to say, and may hold a name or an address: none of it goes
  settings: [...document.querySelectorAll('#sbody .srow.set')]
    .filter(row => !row.closest('.xset, .spane.shut'))
    .map(row => ({ row, id: row.id || row.querySelector('[id]:not(label, .sl)')?.id || row.querySelector('[id]')?.id }))
    .filter(({ id, row }) => id && row.querySelector('b'))
    .map(({ id, row }) => ({
      id,
      name: `${row.closest('.spane').querySelector('.sph').textContent} › ${row.dataset.named || row.querySelector('b').textContent}`,
      say: row.querySelector('small')?.textContent.slice(0, 90) || '',
    }))
    .concat(
      // …and each pane whole: Projects, Jira, Chat and Plugins have no such row
      [...document.querySelectorAll('#sbody .spane:not(.shut)')].map(pane => ({
        id: pane.id,
        name: `Settings › ${pane.querySelector('.sph').textContent}`,
        say: '',
      })),
    ),
  keys: keysNow().map(([keys, , words]) => ({ keys, say: html2el(`<i>${words}</i>`).textContent.slice(0, 70) })),
  places: FISH_PLACES.map(({ id, name }) => ({ id, name })),
});

async function fishSend(words) {
  const text = words.trim();

  if (!text || fishAsking()) return;
  const was = ftalk.said;

  used('fish:ask', { place: 'else' });
  state.fish.talk.asking = true;
  ftalk.said = [...was, { id: 'now', role: 'user', text, at: new Date().toISOString() }];
  ftalk.why = '';
  fishBoxDraw();

  try {
    fishTalkTake(await api('POST', '/api/fish/ask', { text, page: fishPage() }));
  } catch (error) {
    if (fishTalks()) state.fish.talk.asking = false;
    if (ftalk.said.at(-1)?.id === 'now') ftalk.said = was;
    ftalk.why = `Not asked: ${error.message}`; // your words are where they were
    fishAsk.value = [text, fishAsk.value].filter(Boolean).join('\n');
    if (fishy.open) fishBoxDraw();
    else fishUnread('failed');
    fishGrow();
  }
}

async function fishStop(button) {
  button.disabled = true;

  try {
    fishTalkTake(await api('POST', '/api/fish/stop', {}));
  } catch (error) {
    note(button, error.message, true);
    button.disabled = false;
  }
}

/** Start over, or Undo while the server still has the last one. */
async function fishOver() {
  const { undo } = ftalk;

  if (!undo) used('fish:over', { place: 'else' });

  try {
    fishTalkTake(await api('POST', '/api/fish/over', { undo }));
  } catch (error) {
    note($('#fishOver'), error.message, true);
    void fishTalkLoad();
  }
}

/** The words it wrote for a chat: sent, or dropped. A chat that has gone on since is told first, with *Open it*, and a
 *  second press sends them to it as it stood then: gone on once more, it is told again. A new chat has its *Open it*; nothing takes you there by itself. */
async function fishPropose(id, drop, button) {
  if (ftalk.sending) return;
  const now = ftalk.no.get(id)?.now;

  ftalk.sending = drop ? '' : id;
  ftalk.no.delete(id);
  button.disabled = true;
  fishBoxDraw();

  try {
    fishTalkTake(await api('POST', '/api/fish/send', { id, drop, seen: now }));
    if (!drop) used('fish:send', { place: 'else' });
  } catch (error) {
    ftalk.no.set(id, { why: error.message, now: error.body?.now || now });
  }

  ftalk.sending = '';
  if (fishy.open) fishBoxDraw();
  else if (ftalk.no.has(id)) fishUnread('unsent');
}

function fishGrow() {
  fishAsk.style.height = 'auto';
  fishAsk.style.height = `${Math.min(100, fishAsk.scrollHeight + 2)}px`;
  fishKeeps(); // whatever changed them
}

const fishSay = () => {
  const words = fishAsk.value;

  if (!words.trim() || fishAsking()) return;
  fishAsk.value = '';
  fishGrow();
  void fishSend(words);
};

$('#fishBox form').addEventListener('submit', event => {
  event.preventDefault();
  fishSay();
});

fishAsk.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing) return;
  if (event.shiftKey || event.metaKey || event.altKey || event.ctrlKey) return; // a new line, or a key of the board's
  event.preventDefault();
  // held on, or the second of two on a row's Yes: the keys are here by then, and your words are not asked
  if (!event.repeat && performance.now() - fbox.told > STEADY_MS) fishSay();
});

fishAsk.addEventListener('input', () => {
  ftalk.why = '';
  $('#fishBox .fbno').hidden = true;
  fishGrow();
  fishWrote();
  fishReads();
});

// What you wrote and did not ask, and an answer you have not read, over the page's own reload after an update (the box
// shut, nothing holds that back) and the app's quit (left-words.js)
const FISH_LEFT = 'peixairada-fish';

function fishKeeps() {
  const unread = fishy.unread === 'unsent' ? '' : fishy.unread; // why a word did not go is this page's alone

  leaveWords(FISH_LEFT, fishAsk.value || unread ? { words: fishAsk.value, unread } : null);
}

addEventListener('pagehide', fishKeeps);

const fishLeft = leftWords(FISH_LEFT) || {};

fishAsk.value = fishLeft.words || '';
fishy.unread = fishLeft.unread || '';
