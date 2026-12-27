// ---- your talk with the fish (2026-12-24) -------------------------------------------------------------------------------
// One lasting talk, the server's (server/fish/talk.mjs): read as the box opens and again as the stream says it moved. An
// answer may come with a button to the one thing it is about, or with words for a chat, sent by your press alone. It goes
// on with the box shut: the bar says it answered.
const ftalk = {
  said: /** @type {any[]} */ ([]),
  v: 0,
  undo: false,
  sending: '', // the proposal on its way
  no: new Map(), // …why one did not go: { why, now }, `now` where its chat stands, gone on since the words were written
  back: '', // the answer that never came, its question back in the box
};

const fishAsking = () => !!state.fish?.talk.asking;
const fishTalking = () => ftalk.said.length > 0 || fishAsking();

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
  try {
    fishTalkTake(await api('GET', '/api/fish/talk'));
  } catch (error) {
    console.error('fish talk', error); // the talk as last read; the next word of it asks again
  }
}

function fishTalkTake(data) {
  if (data.v < ftalk.v) return; // an older answer than the one drawn
  Object.assign(ftalk, { said: data.said, v: data.v, undo: data.undo });
  if (state.fish) state.fish.talk = { v: data.v, asking: data.asking };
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
  if (!now || now.v === ftalk.v) return;
  if (was && was.v > now.v) ftalk.v = 0; // the server started again

  if (fishy.open) void fishTalkLoad().then(fishAnswered);
  else if (was?.asking && !now.asking) {
    fishy.unread = true;
    if (fishMay()) fishLine('<b>It has answered you</b>');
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

const FISH_TRIES = ['Who is waiting on me?', 'What should I look at first?', 'Where do I change what rings?'];

/** A chat by the title its card has: its Claude is told of none that is only your own words. */
const fishChatName = (id, name) => state.sessions.get(id)?.title || name;

function fishMsgHtml(one) {
  const { show, propose } = one;

  const go = show
    ? `<button type="button" class="fbgo" data-fb="go" data-kind="${esc(show.kind)}" data-id="${esc(show.id)}">Open ${esc(show.kind === 'chat' ? fishChatName(show.id, show.name) : show.name)}</button>`
    : '';

  return `<div class="fbm ${one.role}${one.bad ? ' bad' : ''}" data-msg="${esc(one.id)}"><p>${esc(one.text)}</p>${propose ? fishProposeHtml(one) : go}</div>`;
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

  const open = (propose.end ? propose.end !== 'dropped' : no?.now)
    ? `<button type="button" class="btn" data-fb="chat" data-id="${esc(propose.chat)}">Open it</button>`
    : '';

  const acts = end
    ? `<span>${end}</span>${open}`
    : ftalk.sending === id
      ? '<span>On its way…</span>'
      : `${open}${command ? fishBtn('copy', 'Copy it') : fishBtn('send', go, ' main')}${fishBtn('drop', 'Drop it')}`;

  return `<div class="fbp"><b title="${esc(path)}">${to}</b><p>${esc(propose.words)}</p>${why ? `<p class="no" role="alert">${esc(why)}</p>` : ''}<div class="fbacts">${acts}</div></div>`;
}

/** A message taller than the talk is read from its top: whom its words go to is said there. */
function fishFromTop(log) {
  const above = log.getBoundingClientRect().top + 12 - log.lastElementChild.getBoundingClientRect().top;

  if (above > 0) log.scrollTop -= above;
}

function fishTalkDraw() {
  const log = $('#fishBox .fblog');
  const asking = fishAsking();
  const rows = ftalk.said.map(fishMsgHtml);
  const down = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const more = log.lastElementChild?.dataset.msg !== (asking ? undefined : ftalk.said.at(-1)?.id); // *Thinking…* has none

  if (asking) rows.push(`<div class="fbm fish wait"><p>Thinking…</p>${fishBtn('stop', 'Stop', ' quiet')}</div>`);
  setKids(log, rows);
  log.hidden = !rows.length;
  if (down || more) log.scrollTop = log.scrollHeight;
  if (more && rows.length) fishFromTop(log);

  const over = $('#fishOver');

  over.hidden = !ftalk.undo && (!ftalk.said.length || asking);
  over.textContent = ftalk.undo ? 'Undo' : 'Start over';
  $('#fishBox .fbtry').hidden = rows.length > 0 || ftalk.undo || fishWaits().length > 0;
  $('#fishGo').disabled = asking;
  fishThinks(asking);
}

setHtml($('#fishBox .fbtry'), FISH_TRIES.map(words => fishBtn('try', words)).join(''));

/** What only the page knows of the board, by name: the settings, the keys and the places. */
const fishPage = () => ({
  // what a plugin drew is its own to say, and may hold a name or an address: none of it goes
  settings: [...document.querySelectorAll('#sbody .srow.set')]
    .filter(row => !row.closest('.xset'))
    .map(row => ({ row, id: row.id || row.querySelector('[id]:not(label, .sl)')?.id || row.querySelector('[id]')?.id }))
    .filter(({ id, row }) => id && row.querySelector('b'))
    .map(({ id, row }) => ({
      id,
      name: `${row.closest('.spane').querySelector('.sph').textContent} › ${row.dataset.named || row.querySelector('b').textContent}`,
      say: row.querySelector('small')?.textContent.slice(0, 90) || '',
    })),
  keys: KEYS.map(([keys, , words]) => ({ keys, say: html2el(`<i>${words}</i>`).textContent.slice(0, 70) })),
  places: FISH_PLACES.map(({ id, name }) => ({ id, name })),
});

async function fishSend(words) {
  const text = words.trim();

  if (!text || fishAsking()) return;
  used('fish:ask', { place: 'else' });
  state.fish.talk.asking = true;
  ftalk.said = [...ftalk.said, { id: 'now', role: 'user', text }];
  fishBoxDraw();

  try {
    fishTalkTake(await api('POST', '/api/fish/ask', { text, page: fishPage() }));
  } catch (error) {
    ftalk.said = [
      ...ftalk.said,
      {
        id: 'no',
        role: 'fish',
        bad: true,
        text: `That did not reach me: ${error.message}. Your words are back in the box.`,
      },
    ];

    if (state.fish) state.fish.talk.asking = false;
    if (!fishAsk.value) fishAsk.value = text;
    if (fishy.open) fishBoxDraw();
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
}

function fishGrow() {
  fishAsk.style.height = 'auto';
  fishAsk.style.height = `${Math.min(110, fishAsk.scrollHeight + 2)}px`;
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
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.metaKey) return;
  event.preventDefault();
  fishSay();
});

fishAsk.addEventListener('input', () => {
  fishGrow();
  fishReads();
});
