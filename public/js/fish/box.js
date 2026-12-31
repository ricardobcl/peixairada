// ---- the fish's box (2026-12-24; its rows 2026-12-27) --------------------------------------------------------------------
// Over the list's foot, the list's width and at most half its height: the chat beside it is never covered. It opens at
// once with the keys in it. Its water says in a sentence what is so now; under it, up to ROWS_MAX other chats a word of
// yours moves on, the newest first, each with its question, the chat's name small over it, and that word on its one button,
// one of them a stuck PR's where there is one (fishKeep), and one row for the reviews; the rest unfolds. A press on a row unfolds it there. Under those is your one lasting talk with it
// (talk.js): while you talk the rows fold into the sentence, and a talk of before is a line at the foot.
//   · What asks is Home's own test (sitAll). A press reaches the row you aimed at: rows keep their places while it is up,
//     the next chat takes the place of one that went, and anything else that comes waits till your pointer leaves the box
//     (fishHeld). What still moves, or stands where another did, takes no press for a moment.
//   · A word swims to the fish first (EAT_MS), Undo in its button's place meanwhile, and goes as it is eaten, or as the box
//     or the page goes: by /api/sessions/:id/say, for the reply its row showed; why it did not go is said in the row. One that went
//     says Sent there, and keeps its place while your pointer is on the box (fishLetsGo).
//   · Not now puts a chat off till it asks something else, here and on Home alike (sitPutOff); the foot brings it back.
//   · With no talk (Settings › Experimental) the box itself has the keys: the arrows go to the rows, letters nowhere.
//   · Its foot stands: a change of its height eases, its water and the fish riding on its top.
//   · The last of all there was answered, it says so and goes home by itself (fishLasts), unless you do anything.
// Esc, its × or a press elsewhere puts it away and gives the keys back to what had them, and so does a key that takes
// them elsewhere; what you were writing stays in it.
const FISH_EDGE = 8;
const ROWS_MAX = 3; // other chats, where they stand whole (fishPlace), till you ask for them all
const WAITS_MAX = 3; // reviews, unfolded; the rest are the PRs place's
const LOG_LEAST = 72; // of the talk's height, which gives way to the rows (fish-box.css)
const EAT_MS = 1400; // your word's way to the fish, and so how long Undo is there
const SAID_MS = 380; // how long a row says Sent, at the least, before it goes
const FOLD_MS = 180;
const LASTS_MS = 1000; // how long it says that was the last one, before it goes home
const STEADY_MS = 350; // after the rows moved, till a press on one of their buttons counts
const EASE_BOX_MS = 170;
const JUST_MS = 10 * 60_000; // after your word to a chat its PR may have moved, and GitHub not said so yet
const FISH_TOLD = 'peixairada-fish-told'; // the PRs a word went for from here: { url: the step it had }…
const TOLD_MAX = 60; // …the last ones

const fishBox = $('#fishBox');
const fishAsk = /** @type {HTMLTextAreaElement} */ ($('#fishAsk'));
const fishField = () => (fishTalks() ? fishAsk : fishBox); // what has the keys: its field, or with no talk the box

const fbox = {
  keys: /** @type {string[]} */ ([]), // the rows, in the places they have
  by: new Map(), // …each as it was last drawn: key → the row
  open: '', // the row unfolded
  rows: false, // the rows, shown though you talk
  all: false, // every row there is, unfolded
  old: false, // the talk of before, unfolded
  pr: false, // a PR's row was in it since it opened
  said: new Map(), // key → { row, words, timer, done, … }: a word of yours, swimming (its `timer`), on its way or gone (`done`)
  leaves: false, // while a row that went is drawn away, its height eased by itself
  spans: new Set(), // the rows easing theirs (fishSpan)
  moves: new Map(), // …each of those, and the box's own, on its way: → what was stamped since then moves by it
  went: new Map(), // chat → the reply your word went for: it is on it, till it says something new
  wrong: new Map(), // key → { row, why, again }: a word that did not go, and whether it may be pressed again
  drawn: '', // what is drawn of the rows, the sentence and the foot
  as: /** @type {string[] | null} */ (null), // what stood where, as last drawn; null, nothing yet
  moved: 0, // when the rows last did
  fresh: new Map(), // key → when it came to its place, or asked something else there
  least: new Map(), // key → the height it keeps, that of the one whose place it took
  waits: /** @type {any[]} */ ([]), // the reviews, as last drawn
  calm: false, // it was opened with nothing waiting, and nothing has come since: its water is deeper (water.js)
  last: false, // what you answered was the last of all there was
  news: '', // what its water said of itself last (fishSaysNews)
  told: -Infinity, // when a word last went from a row: never yet, or an ⏎ as the page loads is taken for its second
  lasts: /** @type {any} */ (0), // the timer that takes it home then
  tall: 0, // its height, as last laid out
  had: 0, // …the same, to know when it grows smaller
  guard: /** @type {HTMLElement | null} */ (null), // over what it has just uncovered (fishGuards)…
  guards: /** @type {any} */ (0), // …for so long
  home: -Infinity, // when it went by itself: never yet, or an Esc as the page loads is taken for one at it
  room: 0, // the most it may be
  most: ROWS_MAX, // rows of chats there is room for…
  fit: '', // …with these, in a box this large
  ease: /** @type {Animation | null} */ (null),
};

function fishToggle() {
  if (fishy.open) fishShut();
  else fishOpen();
}

function fishOpen() {
  if (fishy.open || !fishOn()) return;
  const at = document.activeElement;

  barPanel(null, false);
  fishy.from = at === document.body ? null : at?.closest('.fline') ? document.querySelector('.fhit') : at;
  fishLineOff();
  fishy.open = true;
  fbox.old = ['answered', 'failed'].includes(fishy.unread); // what came with it shut is what you open it for, however old
  fishy.unread = '';
  fishBox.hidden = false;
  void fishTalkLoad();
  fishWordsBack();
  fishPlace();
  fishGrow(); // words put back in it while it was shut have a height now
  $('#sessions').classList.add('fished');
  fishDraw();
  fishSpeak(); // what waits is said by the box
  fishField().focus({ preventScroll: true });
  wavesUp();
  fishUp();
  void fishEve();
  repostPane();
  focusBoard(); // over a page of the app's, whose keys the launcher's closing gives back
  used('fish:open', { place: 'else' });
}

/** Put away. `keys`: back to where they were; false when what you pressed takes them. */
function fishShut(keys = true) {
  if (!fishy.open) return;
  const at = document.activeElement;
  const had = at === document.body || fishBox.contains(at); // on nothing they were its own: WebKit gives a pressed button none

  fishy.open = false;
  fbox.old = fbox.rows = fbox.all = fbox.pr = false;
  fbox.leaves = false;
  fbox.open = fbox.drawn = '';
  fbox.calm = false;
  fishBox.classList.remove('calm');
  fbox.keys = [];
  fbox.as = null;
  fbox.fit = ''; // how many stand in it is measured as it opens
  fbox.wrong.clear(); // why a word did not go was so then

  for (const [key, one] of fbox.said) {
    if (one.done) fbox.said.delete(key);
    else if (one.timer) void fishSends(key); // you are done here: it goes now
  }

  fbox.fresh.clear();
  fbox.least.clear();
  fbox.ease?.cancel();
  clearTimeout(fbox.lasts);
  fbox.last = false;
  fbox.tall = 0;
  fishBox.hidden = true;
  $('#sessions').classList.remove('fished');
  fishDown();
  fishDraw();
  repostPane();

  if (keys && had) {
    const page = !placeHolds() && openChat() && tabOf(openChat());

    if (fishy.from?.isConnected && fishy.from.getClientRects().length) fishy.from.focus({ preventScroll: true });
    else if (inApp && isPaneTab(page)) post({ type: 'nav', what: 'keys', key: page });
    else focusTerm();
  }

  fishy.from = null;
}

/** Where it stands: over the list's foot; with the list away, over the chat's, by the rail and clear of the row that says
 *  what that chat asks. The app's own pages go down for it there. */
function fishPlace() {
  if (!fishy.open) return;
  const list = $('#sessions').getBoundingClientRect();
  const over = list.width === 0;
  const asks = $('#waitline').getBoundingClientRect();
  const foot = innerHeight - (over && asks.height ? asks : $('#sbar').getBoundingClientRect()).top;
  const left = over ? $('#rail').getBoundingClientRect().right + FISH_EDGE : list.left;
  const tall = Math.max(280, (over ? innerHeight - foot : list.height) / 2);
  const wide = Math.min(460, Math.max(284, (over ? 388 : list.width) - 2 * FISH_EDGE));
  const other = Math.round(tall) !== fbox.room || `${Math.round(wide)}px` !== fishBox.style.width;

  fishBox.style.left = `${Math.round(left + FISH_EDGE)}px`;
  fishBox.style.bottom = `${Math.round(foot + FISH_EDGE)}px`;
  fishBox.style.width = `${Math.round(wide)}px`;
  fbox.room = Math.round(tall);
  fishBox.style.maxHeight = `${fbox.room}px`;
  fishFollows(); // moved and no larger, no observer says so

  if (other && fbox.as) fishBoxDraw(); // more rows may stand in it, or fewer

  if (fishBox.classList.contains('over') === over) return;
  fishBox.classList.toggle('over', over);
  repostPane(); // the app's own pages go down for it there, and come back
  if (fishBox.contains(document.activeElement)) focusBoard(); // …without its keys
}

for (const part of ['#sessions', '#sbar', '#waitline']) new ResizeObserver(fishPlace).observe($(part));

new ResizeObserver(() => {
  const now = fishBox.offsetHeight;

  if (now && now < fbox.had) fishGuards(fbox.had);
  fbox.tall = fbox.had = now;
}).observe(fishBox);

/** What the box uncovers as it grows smaller, or goes by itself, takes no press for a moment: you aimed at the box. */
function fishGuards(tall) {
  const { left, bottom, width } = fishBox.style;

  const guard =
    fbox.guard || /** @type {HTMLElement} */ (html2el('<i class="fbguard" data-fish aria-hidden="true"></i>'));

  const height = `${Math.max(tall, fbox.guard?.offsetHeight || 0)}px`;

  fbox.guard = guard;
  Object.assign(guard.style, { left, bottom, width, height });
  if (!guard.isConnected) fishBox.before(guard);
  clearTimeout(fbox.guards);

  fbox.guards = setTimeout(() => {
    guard.remove();
    fbox.guard = null;
  }, STEADY_MS);
}

/** Where each row stands on the screen. */
const fishTops = () =>
  new Map([...$('#fishBox .fbwaits').children].map(row => [row.dataset.key, row.getBoundingClientRect().top]));

/** A row that stands elsewhere than it did (`tops`) takes no press for a moment: you aimed at what was there. */
function fishMoved(tops) {
  for (const [key, top] of fishTops()) {
    if (Math.abs(top - (tops.get(key) ?? top)) > 1) fbox.fresh.set(key, performance.now());
  }
}

/** While it runs, what it moves takes no press, and for a moment after: a Mac with much to do begins and ends it late. */
function fishUnsteady(move) {
  const since = performance.now() - STEADY_MS;

  const over = () => {
    const stood = performance.now() - FOLD_MS;

    fbox.moves.delete(move);
    if (fbox.moved > since) fbox.moved = Math.max(fbox.moved, stood);
    for (const [key, at] of fbox.fresh) if (at > since) fbox.fresh.set(key, Math.max(at, stood));
  };

  fbox.moves.set(move, since);
  move.finished.then(over, over);
}

/** Whether a row stands where you saw it: a press on it was meant for it. */
function fishStands(key) {
  const at = Math.max(fbox.moved, fbox.fresh.get(key) || 0);

  return performance.now() - at >= STEADY_MS && ![...fbox.moves.values()].some(since => at > since);
}

/** A change to what is in it, answering whether there was one: from the height it has to the one it takes, its foot
 *  still. As it opens it is as tall as it is at once. */
function fishEases(change) {
  const was = fbox.tall;
  const tops = fishTops();

  if (!change()) return;
  fishMoved(tops); // the box as tall as before, or as it may be, they move in it all the same
  if (!was) return;
  fbox.ease?.cancel(); // its own height, not the one it was on its way to
  const now = fishBox.offsetHeight;

  if (now === was) return;
  fbox.moved = performance.now(); // its foot stands: what is in it does not
  if (REDUCED.matches || fbox.spans.size) return; // a row on its way to its height takes the box along
  fishBox.classList.add('eases');

  const ease = fishBox.animate([{ height: `${was}px` }, { height: `${now}px` }], {
    duration: EASE_BOX_MS,
    easing: EASE_OUT,
  });

  const over = () => {
    if (fbox.ease !== ease) return;
    fbox.ease = null;
    fishBox.classList.remove('eases');
  };

  fbox.ease = ease;
  fishUnsteady(ease);
  ease.finished.then(over, over);
}

// ---- what waits ------------------------------------------------------------------------------------------------------------
const listed = names => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** What your word would do for the PRs of yours a chat has stuck, by the first of them, and what goes into it: one word
 *  for them all. */
function fishMends(prs) {
  const [fails, reviewed, others] = [[], [], []];
  let label = '';

  for (const pr of prs) {
    const why = stepWhy(pr);
    const [, wrote, by] = why.match(/^(?:\d+ comments? from ([^·]+) · )?([^·]+) pushed$/) || [];

    // somebody pushed to a PR of yours, and all else there is of it is theirs: no review of it
    if (stepK(pr) === 'reply' && by && (!wrote || wrote === by)) {
      others.push(`Look at what ${by} pushed to ${pr.label}${wrote ? ', and wrote there' : ''}`);
      label ||= 'Look at';
    } else if (stepK(pr) === 'reply') {
      reviewed.push(pr.label);
      label ||= 'Address';
    } else if (/failing/.test(why)) {
      fails.push(pr.label);
      label ||= 'Fix';
    } else {
      others.push(`Rebase ${pr.label}: it ${why.startsWith('behind') ? `is ${why}` : why}`);
      label ||= 'Rebase';
    }
  }

  return {
    label: `${label} ${prs.length > 1 ? 'them' : 'it'}`,
    words: [
      fails.length ? `The checks fail on ${listed(fails)}: see why, and fix ${fails.length > 1 ? 'them' : 'it'}` : '',
      reviewed.length ? `Address the review${reviewed.length > 1 ? 's' : ''} on ${listed(reviewed)}` : '',
      ...others,
    ]
      .filter(Boolean)
      .join('. '),
  };
}

/** Whose row it is, over what it asks: its icon, or its project's colour. */
const fishMark = session => {
  const color = chatColor(session);

  return chatIcon(session) || `<i class="fbsq"${color ? ` style="--repo:${esc(color)}"` : ''}></i>`;
};

const fishTip = session => [projSaid(session), session.title].filter(Boolean).join(' · ');

/** A chat that asks: *Yes* where that answers it and can be typed there, else its own box (*Open*). */
function fishAskRow({ key, session, since, mark }) {
  const ask = asking(session) ? null : session.foot?.ask;

  return {
    key,
    mark,
    since,
    id: session.id,
    at: session.lastReplyAt,
    icon: fishMark(session),
    name: session.title,
    tip: fishTip(session),
    says: asking(session) ? askWords(session) : session.closing,
    answers: asking(session) ? (session.ask?.labels || []).join(' · ') : '',
    word: ask ? { label: 'Yes', words: 'yes' } : null,
    longer: ask?.more || '',
    asks: true,
    up: asking(session), // in Claude Code, over its prompt
    later: !asking(session) && !!session.closingAt, // its last reply came after the question
  };
}

/** @returns {Record<string, string>} */
function fishTolds() {
  try {
    return JSON.parse(localStorage.getItem(FISH_TOLD)) || {};
  } catch {
    return {}; // no store, or not ours: its word is offered again
  }
}

const fishStep = pr => `${stepAt(pr)} ${stepWhy(pr)}`;

/** The PRs' chat has your word for the step each is at: not offered again till it moves, over a reload too. */
function fishToldOf(prs) {
  const urls = new Set(prs.map(([url]) => url));
  const rest = Object.entries(fishTolds()).filter(([url]) => !urls.has(url));

  try {
    localStorage.setItem(FISH_TOLD, JSON.stringify(Object.fromEntries([...rest, ...prs].slice(-TOLD_MAX))));
  } catch {
    /* no store: its word is offered again */
  }
}

/** A chat at rest whose own PRs it could mend, no loop at them. `told`: it had your word for them all from here, has
 *  answered, and each is where it was. */
function fishPrRow(session, tolds) {
  const { id, lastReplyAt: at, lastUserAt } = session;

  if (!onBoard(session) || session.done || session.muted || session.forGood || asleep(session)) return null;
  if (session.status === 'working' || !at || session.foot?.yes || session.foot?.cut) return null;
  if (lastUserAt > at || fbox.went.get(id) === at) return null; // your word is with it already
  if (Date.now() - Date.parse(lastUserAt) < JUST_MS) return null;
  if (session.tasks?.length || session.wake || session.keep?.on) return null; // it goes on by itself

  const stuck = needing(session).filter(
    one => one.turn?.mine && ['reply', 'fix'].includes(stepK(one)) && stepWhy(one) && !loopHas(one.url),
  );

  if (!stuck.length) return null;
  const open = stuck.filter(one => tolds[one.url] !== fishStep(one));
  const told = !open.length;
  const prs = told ? stuck : open;
  const [pr] = prs;
  const more = prs.length > 1 ? ` and ${prs.length - 1} more` : '';

  return {
    key: `pr:${id}`,
    told,
    prs: prs.map(one => [one.url, fishStep(one)]),
    mark: at,
    since: Date.parse(stepAt(pr) || at),
    id,
    at,
    icon: fishMark(session),
    name: session.title,
    tip: fishTip(session),
    says: told
      ? `${pr.label}${more}: its chat answered you, and nothing moved since`
      : `${pr.label}: ${stepWhy(pr)}${more && `,${more} of its PRs`}`,
    answers: !told
      ? ''
      : more
        ? prs.map(one => `${one.label}: ${stepWhy(one)}`).join('\n')
        : `Where it stands: ${stepWhy(pr)}`,
    word: told || (session.alive && !spDrawer(session)) ? null : fishMends(prs), // elsewhere it is no board's to type into
  };
}

/** All there is but the chat in front, whose foot has its own: what asks first, then the PRs, those told last, each the
 *  newest first; `here`, that the one in front asks too, and `stuck`, that a PR of its is; `items`, what asks and is no
 *  chat's, nor among the reviews; `off`, the rows put off by a Not now. */
function fishThings() {
  const front = placeHides() ? null : state.current;
  const every = sitEvery();
  const all = every.filter(sitWaits);
  const newest = (left, right) => right.since - left.since;
  const asks = all.filter(one => one.session && one.session.id !== front);
  const isOff = one => sit.off.get(one.key) === one.mark;
  const asked = new Set(every.filter(one => sitWaits(one) || isOff(one)).map(one => one.session?.id));
  const reviews = new Set(fishWaits().map(one => one.url)); // one Claude has read asks on Home too: here it is counted once

  const tolds = fishTolds();

  const prs = [...state.sessions.values()]
    .filter(session => session.id !== front && !asked.has(session.id))
    .map(session => fishPrRow(session, tolds))
    .filter(Boolean);

  return {
    rows: [
      ...asks.sort(newest).map(fishAskRow),
      ...prs
        .filter(row => !isOff(row))
        .sort((left, right) => Number(left.told) - Number(right.told) || newest(left, right)),
    ],
    off: [...every.filter(one => one.session && one.session.id !== front), ...prs].filter(isOff).map(one => one.key),
    here: all.some(one => one.session?.id === front),
    stuck: state.sessions.has(front) && !!fishPrRow(state.sessions.get(front), tolds),
    items: all.filter(one => !one.session && !reviews.has(one.item.desk)).length,
  };
}

/** Why your word did not go to the chat, if it did not: { why, again }. */
const fishNo = row => {
  const no = fbox.wrong.get(row.key);

  if (!no || no.row.mark === row.mark) return no || null;
  return { why: `Your ${row.asks ? 'answer' : 'word'} did not go: it went on to this`, again: true };
};

/** The word on its button: none once that was refused, but where it may go yet. */
const fishWordOf = row => (fishNo(row)?.again === false ? null : row.word);

const sinceLow = at => sinceSaid(at).replace('Yesterday', 'yesterday');

/** The sentence in its water: the one thing that is so now, and a few words more. */
function fishFirst({ rows, here, stuck, items }, waits) {
  if (fishCutOff()) return ['The board’s server is away', 'what you pressed goes when it is back'];
  const asks = rows.filter(row => row.asks);
  const yes = asks.filter(fishWordOf).length;
  const chat = here ? 'other chat' : 'chat'; // the one in front asks too, and its foot says so
  const [open, had] = [false, true].map(told => rows.filter(row => row.told === told));
  const [prs, told] = [open, had].map(list => list.flatMap(row => row.prs).length);
  const need = `${several(prs, 'PR')} need${prs > 1 ? '' : 's'} you`;
  const chats = (count, list) => `${count > 1 ? 'their' : 'its'} chat${list.length > 1 ? 's' : ''}`;

  if (asks.length) {
    const each = asks.length === 1 ? 'and' : asks.length === 2 ? 'both' : 'all';
    const one = asks.length === 1 ? 's' : '';

    return [
      `${several(asks.length, chat)} ask${one} you`,
      `${
        !yes
          ? `to be answered in ${one ? 'its chat' : 'their chats'}`
          : yes === asks.length
            ? `${each} only need${one} a yes`
            : `${yes} only need${yes === 1 ? 's' : ''} a yes`
      }${prs ? ` · ${need}` : ''}`,
    ];
  }

  if (prs) return [need, `a word to ${chats(prs, open)} may do`];

  if (told) {
    return [
      `${several(told, 'PR')} still need${told > 1 ? '' : 's'} you`,
      `${chats(told, had)} answered, and nothing moved`,
    ];
  }

  if (waits.length === 1) return [`${waits[0].author} waits for your review`, `since ${sinceLow(waits[0].since)}`];
  if (waits.length) return [`${waits.length} reviews wait on you`, `the first since ${sinceLow(waits[0].since)}`];
  if (items) return [`${several(items, 'thing')} wait${items > 1 ? '' : 's'} on Home`, `and no ${chat} asks you`];

  const work = [...state.sessions.values()].filter(
    session => onBoard(session) && !session.done && !asleep(session) && session.status === 'working',
  ).length;

  return [
    here || stuck ? 'Nothing else waits on you' : 'Nothing waits on you',
    work ? `${several(work, 'chat')} at work` : 'no chat is at work',
  ];
}

const fishBtn = (act, words, cls = '', more = '') =>
  `<button type="button" class="btn${cls}" data-fb="${act}"${more}>${words}</button>`;

const fishLink = (act, words, more = '') =>
  `<button type="button" class="fblink" data-fb="${act}"${more}>${words}</button>`;

/** The end of a reply before the question it ends on: what a yes is given to, its code word for word, the rest as plain
 *  words. One up in Claude Code (`question` '') is not in it, and its last words are all of it. */
function fishEnd(reply, question) {
  const plainer = words =>
    words
      .replace(/(?:^[ \t]*\|.*(?:\n|$))+/gm, '(a table: open the chat)\n')
      .replace(/^\s*(?:#+|>|[-*]|\d+\.)\s+/gm, '')
      .replace(/`[^`\n]*`|\*\*|__/g, mark => (mark[0] === '`' ? mark : ''))
      .trim();

  const parts = reply
    .split(/^[ \t]*(?:```|~~~)[^\n]*\n([\s\S]*?)^[ \t]*(?:```|~~~)[ \t]*$/m)
    .flatMap((part, index) =>
      index % 2
        ? { code: true, words: part.trimEnd() }
        : part.split(/\n\s*\n/).map(words => ({ code: false, words: plainer(words) })),
    )
    .filter(part => part.words.trim());

  const asks = question ? parts.findLastIndex(part => !part.code) : -1; // its question is over it, in full

  if (asks >= 0) {
    const { words } = parts[asks];
    const before = words.endsWith(question) ? words.slice(0, -question.length).trim() : '';

    parts.splice(asks, 1, ...(before ? [{ code: false, words: before }] : []));
  }

  const end = parts.splice(-1);
  let long = end[0]?.words.length || 0;

  while (parts.length && long + parts.at(-1).words.length < 420) {
    end.unshift(parts.pop());
    long += end[0].words.length;
  }

  return end.map(({ code, words }) => ({
    code,
    words: words.length > 480 ? `…${words.slice(-480).replace(code ? /^.*/ : /^\S*\s/, '')}` : words,
  }));
}

/** A row unfolded: what came before the question, or the words that would go; the other ways as words. */
function fishMoreHtml(row, words) {
  const reply = row.asks && !row.answers && sit.replies.get(`${row.id}:${row.at}`);

  const end = reply
    ? fishEnd(reply, row.up || row.later ? '' : row.says)
    : [row.answers || (words && !row.asks ? `Its chat is told: “${words}”` : '')]
        .filter(Boolean)
        .map(said => ({ words: said, code: false }));

  const since = reply && row.later ? '<span>It has said more since:</span>' : '';

  const said = `${since}${end
    .map(one => (one.code ? `<code>${esc(one.words)}</code>` : `<span>${ticks(esc(one.words))}</span>`))
    .join('')}`;

  const longer = words && row.longer;

  const ways = [
    longer
      ? fishLink(
          'say',
          esc(sentence(longer)),
          ` data-words="${esc(longer)}" title="Types “${esc(longer)}”, as you often do"`,
        )
      : '',
    words ? fishLink('chat', 'Open the chat') : '',
  ].join('');

  if (!said && !ways) return '';
  return `<div class="fbmore">${said ? `<p>${said}</p>` : ''}${ways ? `<div class="fbways">${ways}</div>` : ''}</div>`;
}

function fishRowHtml(row) {
  const { key, name } = row;
  const said = fbox.said.get(key);
  const wrong = fishNo(row)?.why;
  const word = fishWordOf(row);
  const least = fbox.least.get(key);
  const open = fbox.open === key && !said;

  const says = `<span class="fbq${row.asks ? ' asks' : ''}">${ticks(esc(row.says))}</span>${
    said && !said.done ? `<span class="vh">“${esc(said.words)}” goes to it</span>` : ''
  }${wrong ? `<span class="fbq no">${esc(wrong)}</span>` : ''}`;

  const wide = said && ` style="min-width:${said.wide}px"`; // as wide as the button was: no word of the row moves

  const btn = said?.timer
    ? fishBtn('undo', 'Undo', ' quiet', `${wide} title="Nothing has gone yet" aria-label="${esc(`Undo: ${name}`)}"`)
    : said
      ? `<span class="fbsent"${wide}>${said.done ? 'Sent' : FISH_BREATH}</span>`
      : word
        ? fishBtn(
            'say',
            word.label,
            '',
            ` data-words="${esc(word.words)}" title="Types “${esc(word.words)}” into the chat" aria-label="${esc(`${word.label}: ${name}`)}"`,
          )
        : fishBtn('chat', 'Open', '', ` aria-label="${esc(`Open: ${name}`)}"`);

  const later = said
    ? ''
    : `<button type="button" class="fbnot" data-fb="later" title="Till it asks something else" aria-label="${esc(`Not now: ${name}`)}">Not now</button>`;

  return `<div class="fbrow${open ? ' open' : ''}${said ? ' said' : ''}" role="listitem" data-key="${esc(key)}" data-id="${esc(row.id)}"${least ? ` style="min-height:${least}px"` : ''}><button type="button" class="fbhead" data-fb="row" aria-expanded="${open}" title="${esc(row.tip)}"${said ? ' disabled' : ''}><span class="fbw">${row.icon}<span class="fbwho">${ticks(esc(name))}</span><time data-at="${esc(new Date(row.since).toISOString())}"></time></span>${says}</button><span class="fbend">${btn}${later}</span>${open ? fishMoreHtml(row, word && word.words) : ''}</div>`;
}

/** One that waits for your review: a press opens it. */
const fishWaitHtml = one =>
  `<button type="button" class="fbone" data-fb="review" data-url="${esc(one.url)}" title="${esc(one.title)}"><span class="fbt"><b>${ticks(esc(one.title))}</b><i>${esc(sinceLow(one.since))}</i></span><span class="fbq">${[one.author, one.name, one.read].filter(Boolean).map(esc).join(' · ')}</span></button>`;

/** The reviews, one row whatever their number; with nothing over them, theirs is the sentence, and they stand unfolded. */
function fishWaitParts(waits, alone) {
  if (!waits.length) return [];
  const more = waits.length - WAITS_MAX;
  const rest = more > 0 ? `<div class="fbways">${fishLink('prs', `${more} more in PRs`)}</div>` : '';
  const ones = waits.slice(0, WAITS_MAX);

  if (alone) {
    return [
      ...ones.map(one => ({ key: one.key, html: `<div role="listitem">${fishWaitHtml(one)}</div>` })),
      ...(rest ? [{ key: 'rest', html: `<div role="listitem">${rest}</div>` }] : []),
    ];
  }

  const open = fbox.open === 'reviews';
  const [first] = waits;
  const one = waits.length === 1;
  const head = one ? `${esc(first.author)} waits for your review` : `${waits.length} reviews wait`;

  const names = one
    ? `${ticks(esc(first.title))} · ${esc(first.name)}`
    : esc([...new Set(waits.map(wait => wait.author))].join(', '));

  return [
    {
      key: 'reviews',
      html: `<div class="fbrow${open ? ' open' : ''}" role="listitem" data-key="reviews" data-url="${esc(first.url)}"><button type="button" class="fbhead" data-fb="row" aria-expanded="${open}"><span class="fbw"><span class="fbwho">${names}</span><i><span class="since">since </span>${esc(sinceLow(first.since))}</i></span><span class="fbq">${head}</span></button>${open ? `<div class="fbmore">${ones.map(fishWaitHtml).join('')}${rest}</div>` : fishBtn('review', 'Review', '', ` aria-label="Review: ${esc(first.title)}"`)}</div>`,
    },
  ];
}

const fishRowAt = key =>
  /** @type {HTMLElement | undefined} */ ([...$('#fishBox .fbwaits').children].find(row => row.dataset.key === key));

/** Your pointer is on it, on its way to something: nothing is added that would move that. `how`: what you have it show,
 *  another when you have just pressed it so, and then all of it is drawn anew. */
const fishHeld = how => fbox.as?.[0] === how && fishBox.matches(':hover');

/** The rows there are to draw. One place is a stuck PR's, if any is stuck (those who ask would else have them all, always),
 *  the others are for who asks, then for PRs. Those drawn stay where they were, and the place of one that went is the
 *  next one's. */
function fishKeep(rows, held) {
  const by = new Map(rows.map(row => [row.key, row]));

  for (const [key, one] of fbox.said) {
    if (one.done && by.has(key)) {
      fbox.said.delete(key);
    } // it asks you another thing already
    else by.set(key, one.row);
  }

  // it waits for no word by now: that yours did not go is said all the same, but of a chat you are done with
  for (const [key, { row }] of fbox.wrong) {
    const session = state.sessions.get(row.id);

    if (!by.has(key) && session && onBoard(session) && !session.done) by.set(key, { ...row, word: null });
  }

  const most = fbox.all ? Infinity : fbox.most;
  const still = held && fbox.keys.length + fbox.waits.length > 0;
  const had = fbox.keys.filter(key => by.has(key));
  const all = [...new Set([...had, ...by.keys()])];
  const asks = all.filter(key => by.get(key).asks);
  const told = all.filter(key => by.get(key).told);
  const prs = all.filter(key => !asks.includes(key) && !told.includes(key));
  const refused = all.filter(key => fishNo(by.get(key)));

  // who has a place, the first first
  const order = new Set([
    ...fbox.said.keys(),
    ...refused, // why your word did not go is read there
    ...(still ? had : []),
    ...(most > 1 ? prs.slice(0, 1) : []),
    ...asks,
    ...prs,
    ...told,
  ]);

  const has = new Set([...order].slice(0, still ? fbox.keys.length : most));
  const next = [...by.keys()].filter(key => has.has(key) && !had.includes(key));

  const keys = fbox.keys.flatMap(key => {
    if (has.has(key)) return key;
    if (still && next.length) fbox.least.set(next[0], fishRowAt(key)?.getBoundingClientRect().height);
    return next.splice(0, 1);
  });

  keys.push(...next);
  Object.assign(fbox, { keys, by });
  return keys.map(key => by.get(key));
}

/** A row that came, or asks something else, is not what you aimed at: no press on it counts for a moment (STEADY_MS). One
 *  that moved is known by where it stands (fishMoved). */
function fishStamp(how) {
  const as = [how, ...fbox.keys.map(key => `${key} ${fbox.by.get(key).mark}`)];
  const now = performance.now();

  if (fbox.as && how !== fbox.as[0]) fbox.moved = now;
  else if (fbox.as) {
    for (const [at, key] of fbox.keys.entries()) if (!fbox.as.includes(as[at + 1])) fbox.fresh.set(key, now);
  }

  fbox.as = as;
}

/** The rows, the sentence and the foot, as `fbox.most` has them: whether anything of that is new. */
function fishRowsDraw({ things, waits, talking, unfolded, held }) {
  const shown = fishKeep(things.rows, held);

  const none = !(things.rows.length || things.items || waits.length || talking || shown.some(fishNo));
  const calm = none && !things.here && !things.stuck && !fishCutOff() && (fbox.calm || !fbox.drawn);

  fbox.last = none && (fbox.last || [...fbox.said.values()].some(one => one.done));

  const [now, second] = fishFirst(things, waits);
  const first = fbox.last && !things.here ? 'That was the last one' : now; // the one in front asks yet
  const rest = things.rows.filter(row => !fbox.keys.includes(row.key)).length;
  const some = shown.length > 0 || waits.length > 0;
  const under = $('#fishBox .fbfoot');
  const bare = held && under.hidden; // a line there would move all that is over it
  const then = bare && rest ? `${rest} more came just now` : second;
  const more = fbox.all && shown.length > fbox.most ? 'Fewer' : rest ? several(rest, 'more chat') : '';

  const parts = unfolded
    ? [...shown.map(row => ({ key: row.key, html: fishRowHtml(row) })), ...fishWaitParts(waits, !shown.length)]
    : [];

  const says =
    talking && some
      ? `<button type="button" class="fbsays" data-fb="rows" aria-expanded="${fbox.rows}"><b>${esc(first.replace(/ on you$| for your review$|(?<= asks?) you$/, ''))}</b>${ICON.down}</button>`
      : talking
        ? `<b>${esc(first)}</b>`
        : `<b>${esc(first)}</b><span>${esc(then)}</span>`;

  const foot = [
    unfolded && more && !bare ? fishLink('all', more, ` aria-expanded="${fbox.all}"`) : '',
    unfolded && things.items && !bare ? fishLink('home', shown.length ? `${things.items} on Home` : 'Open Home') : '',
    unfolded && things.off.length && !bare
      ? fishLink('back', `Bring back the ${things.off.length > 1 ? things.off.length : 'one'} put off`)
      : '',
    !talking && ftalk.said.length && !bare ? fishLink('old', `Our talk, ${esc(fishAgo(ftalk.said.at(-1).at))}`) : '',
  ].join('');

  const stays = (held || fbox.leaves) && !foot && !under.hidden; // its line gone, its place is not, for now
  const drawn = [says, foot, stays, ...parts.map(part => part.html)].join('\n');

  if (drawn === fbox.drawn) return false;
  fishSaysNews(fbox.last && !things.here ? first : bare && rest ? then : '');
  const box = $('#fishBox .fbwaits');

  fbox.drawn = drawn;

  if (fbox.calm !== calm) {
    fbox.calm = calm;
    fishBox.classList.toggle('calm', calm);
    fishSettles();
  }

  setHtml($('#fishFirst'), says);
  lgKids(box, parts);
  box.hidden = !parts.length;
  under.style.minHeight = stays ? `${under.offsetHeight}px` : '';
  setHtml(under, foot);
  under.hidden = !foot && !stays;
  return true;
}

/** What its water says by itself, said to who can't see it, once: after your word to the last one, or as another comes. */
function fishSaysNews(news) {
  const say = $('#fishSay');

  if (news && news !== fbox.news) say.textContent = fbox.last ? `${say.textContent}. ${news}` : news;
  fbox.news = news;
}

/** Whether a row is cut, though the talk gave way to them: down to LOG_LEAST, or all of it as it is started over. */
function fishCuts(talking) {
  const box = $('#fishBox .fbwaits');
  const log = $('#fishBox .fblog');
  const last = /** @type {HTMLElement | null} */ (box.lastElementChild);
  const end = last ? last.offsetTop + last.offsetHeight + 3 - box.offsetTop : 0; // where it stands, not where it still rises from

  return end - box.clientHeight > Math.max(0, log.offsetHeight - (talking ? LOG_LEAST : 0)) + 1;
}

function fishBoxDraw() {
  const at = /** @type {HTMLElement} */ (document.activeElement);
  const had = fishBox.contains(at) && { key: at.closest('.fbrow')?.dataset.key, act: at.dataset.fb };
  const talking = fishTalking();
  const things = fishThings();
  const unfolded = !talking || fbox.rows;
  const how = `${unfolded} ${fbox.all} ${fbox.open}`;
  const held = fishHeld(how);
  const now = fishWaits();
  const waits = held && !now.length !== !fbox.waits.length ? fbox.waits : now; // their row neither comes nor goes
  const what = { things, waits, talking, unfolded, held };
  const log = $('#fishBox .fblog');

  $('#fishBox form').hidden = !fishTalks();
  if (fishTalks()) fishBox.removeAttribute('tabindex');
  else fishBox.tabIndex = -1; // it takes the keys itself (fishField)
  if (!held) fbox.least.clear();
  fbox.waits = waits;

  fishEases(() => {
    const down = log.scrollHeight - log.scrollTop - log.clientHeight < 40; // read before the rows take of its height
    const fits = unfolded && !held && !fbox.all && !fbox.open; // else what is there stays, and scrolls
    const says = things.rows.map(row => `${row.says} ${fishNo(row)?.why || ''}`).join('\n');
    const fit = `${fbox.room} ${fishBox.style.width} ${waits.length > 0} ${talking} ${says}`;
    const other = fits && fit !== fbox.fit;

    if (other) Object.assign(fbox, { fit, most: ROWS_MAX });
    let fresh = fishRowsDraw(what);

    if (other || (fits && fresh)) {
      fbox.ease?.cancel(); // by its own height, not one on its way

      while (fbox.most > 1 && fishCuts(talking)) {
        fbox.most -= 1;
        fresh = fishRowsDraw(what) || fresh;
      }
    }

    return [fresh, fishTalkDraw(down)].some(Boolean);
  });

  fishStamp(how);

  if (!fbox.pr && unfolded && fbox.keys.some(key => !fbox.by.get(key).asks && fbox.by.get(key).word)) {
    fbox.pr = true;
    used('fish:pr', { place: 'else' }); // what the presses on its word are held against
  }

  fillAges($('#fishBox .fbwaits'));

  // what had the keys was drawn anew, or is gone
  if (had && !fishBox.contains(document.activeElement)) {
    const same = had.key && had.act && fishRowAt(had.key)?.querySelector(`[data-fb="${had.act}"]`);

    /** @type {HTMLElement} */ (same || fishField()).focus({ preventScroll: true });
  }

  void fishEndRead();
}

/** The board moved: the box says what is so now. */
hear('board:drawn', () => fishy.open && fishBoxDraw());

// …and what waited for that comes, and goes
fishBox.addEventListener('pointerleave', () => {
  if (fishy.open && !fishLetsGo()) fishBoxDraw();
});

/** Your word for a row: it swims to the fish, and nothing goes to the chat before that has eaten it (fishSends). */
function fishTell(key, words) {
  const row = fbox.by.get(key);

  if (!row || fbox.said.has(key) || !fishStands(key)) return;
  const btn = /** @type {HTMLElement | null} */ (fishRowAt(key)?.querySelector('.btn'));

  fbox.said.set(key, {
    row,
    words,
    wide: btn?.offsetWidth || 0,
    star: fishFlies(btn, EAT_MS),
    timer: setTimeout(fishSends, EAT_MS, key),
    done: false,
    goes: false,
  });

  fbox.told = performance.now();
  fbox.fresh.set(key, fbox.told); // the second press of two takes nothing back
  fbox.wrong.delete(key);
  if (fbox.open === key) fbox.open = '';
  $('#fishSay').textContent = `“${words}” is on its way to ${row.name}`;
  fishBoxDraw();
}

/** Undo, while it swims: nothing went. */
function fishUndo(key) {
  const one = fbox.said.get(key);

  if (!one?.timer || !fishStands(key)) return;
  clearTimeout(one.timer);
  fishLands(one.star);
  fbox.said.delete(key);
  fbox.fresh.set(key, performance.now()); // …nor does a second press here say yes again
  $('#fishSay').textContent = `Nothing went to ${one.row.name}`;
  used('fish:undo', { place: 'else' });
  fishBoxDraw();
}

/** Eaten, or the box shut before that: your word goes into the row's chat, for the reply the row showed. */
async function fishSends(key) {
  const one = fbox.said.get(key);
  const { row, words } = one;

  clearTimeout(one.timer);
  one.timer = 0;
  fishLands(one.star);

  if (fishy.open) {
    fishGulps();
    fishBoxDraw();
  }

  try {
    await api('POST', `/api/sessions/${row.id}/say`, { text: words, at: row.at, by: 'fish' });
    one.done = true;
    fbox.went.set(row.id, row.at);

    // it asks no more, before the board says so itself; a yes to a question is counted as the server hears of it
    if (row.asks) sit.left.set(key, row.mark);
    else {
      fishToldOf(row.prs);
      used('fish:mend', { place: 'else' });
    }

    $('#fishSay').textContent = `You said “${words}” to ${row.name}`;
    renderBoardSoon();
  } catch (error) {
    fbox.said.delete(key);
    // no answer from the server says nothing of the chat: the word stays, to be pressed again
    fbox.wrong.set(key, { row, why: sentence(error.message), again: !error.status });
    $('#fishSay').textContent = `${row.name}: ${error.message}`;
    if (!fishy.open) fishUnread('unsent');
  }

  if (!fishy.open) return void fbox.said.delete(key);
  fishBoxDraw();
  if (!one.done) return;
  fishHops();
  fishLight(row.id, 1300); // the chat it went to, on the list
  setTimeout(fishLetsGo, SAID_MS);
}

/** The page goes: so does each word still on its way, by an ask that outlives it. */
function fishSendsAll() {
  for (const [key, { row, words, timer }] of fbox.said) {
    if (!timer) continue;
    clearTimeout(timer);
    fbox.said.delete(key);
    if (!row.asks) fishToldOf(row.prs);

    fetch(`/api/sessions/${row.id}/say`, {
      method: 'POST',
      keepalive: true,
      headers: { ...keyHeaders(), 'content-type': 'application/json' },
      body: JSON.stringify({ text: words, at: row.at, by: 'fish' }),
    }).catch(error => console.error('fish yes', error)); // no page to say so in
  }
}

// Chrome drops the stream before `pagehide`, and the key goes to no server doubted (key.js); the app's WebKit tells a page
// of its own reload by `pagehide` alone
for (const left of ['beforeunload', 'pagehide']) addEventListener(left, fishSendsAll);

/** The rows your words went from go, one after another, once your pointer is off the box or no other in it waits for a
 *  word: where a row stands is where you press. Whether any goes. */
function fishLetsGo() {
  const sent = fbox.keys.filter(key => fbox.said.get(key)?.done);

  if (!fishy.open || (sent.length < fbox.keys.length && fishBox.matches(':hover'))) return false;
  const now = sent.filter(key => !fbox.said.get(key).goes);

  for (const [at, key] of now.entries()) {
    const one = fbox.said.get(key);

    one.goes = true;
    if (at) setTimeout(() => fishy.open && fbox.said.get(key) === one && fishLeaves(key), at * (FOLD_MS + 40));
    else fishLeaves(key);
  }

  return now.length > 0;
}

/** Not now: its row goes till its chat asks something else, and with the last of all there was the box does (fishLasts). */
function fishLater(key) {
  const row = fbox.by.get(key);

  if (!row || fbox.said.has(key) || !fishStands(key) || sit.off.get(key) === row.mark) return;
  sitPutOff(key, row.mark);
  fbox.wrong.delete(key);
  fbox.last = true; // …if nothing else is there, as it is drawn
  used('fish:later', { place: 'else' });
  $('#fishSay').textContent = `${row.name}: not now`;
  if (fbox.open === key) fbox.open = '';
  fishLeaves(key);
  homeSoon();
}

/** A row's own height, eased: the box stands on its foot, so what is under the row stays where it is. */
function fishSpan(node, from, to) {
  const span = node.animate(
    [from, to].map(height => ({
      height: `${height}px`,
      minHeight: 0,
      boxSizing: 'border-box',
      overflow: 'hidden',
      ...(!height && { paddingBlock: 0 }),
    })),
    { duration: FOLD_MS, easing: EASE_OUT, fill: to ? 'none' : 'forwards' },
  );

  const over = () => fbox.spans.delete(span);

  fbox.spans.add(span);
  fishUnsteady(span);
  span.finished.then(over, over);
  return span;
}

/** Your word went, or you put it off, and so its row goes: the next one comes up in its very place, or, none left, it folds. */
function fishLeaves(key) {
  const node = fishRowAt(key);
  const was = fbox.keys;
  const at = was.indexOf(key);
  const tall = node?.offsetHeight || 0;

  const gone = () => {
    fbox.said.delete(key);
    if (!fishy.open) return;
    // the row's own height is eased here; once that is folded away, the box eases what else goes with it
    Object.assign(fbox, { leaves: true, tall: fishRowAt(key)?.offsetHeight ? 0 : fishBox.offsetHeight });
    fishBoxDraw();
    fbox.tall = fishBox.offsetHeight;
    if (!fbox.keys.length) fishLasts();
    else setTimeout(fishLetsGo, SAID_MS); // those left may all be told
  };

  /** All stands: the room a line at its foot had goes too. */
  const rests = () => {
    fbox.leaves = false;
    if (fishy.open) fishBoxDraw();
  };

  if (!node || REDUCED.matches) {
    gone();
    return rests();
  }

  if (!fishThings().rows.some(row => !was.includes(row.key))) {
    // which rows that moves: those above it, or, the box as tall as it may be, those under it
    const box = $('#fishBox .fbwaits');
    const [tops, down] = [fishTops(), box.scrollTop];

    node.style.display = 'none';
    fishMoved(tops);
    node.style.display = '';
    box.scrollTop = down;
    node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FOLD_MS * 0.6, easing: EASE_OUT, fill: 'forwards' });

    fishSpan(node, tall, 0).finished.then(gone, gone).then(rests);

    return;
  }

  gone();
  const next = was.includes(fbox.keys[at]) ? null : fishRowAt(fbox.keys[at]);

  if (!next) return rests();
  if (next.offsetHeight !== tall) fishSpan(next, tall, next.offsetHeight);

  next
    .animate(
      [
        { opacity: 0.15, transform: 'translateY(9px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: FOLD_MS, easing: EASE_OUT },
    )
    .finished.then(rests, rests);
}

/** That was the last of all there was: home, but for anything you do meanwhile, or are about to write. */
function fishLasts() {
  const at = didAt;
  const near = () => fishBox.querySelector('#fishAsk:hover, [data-fb="shut"]:hover'); // about to write, or to press its ×
  const still = () => fishy.open && fbox.last && didAt === at && !fishAsk.value && !near();

  clearTimeout(fbox.lasts);

  fbox.lasts = setTimeout(() => {
    if (!still()) return;
    fishGuards(fishBox.offsetHeight);
    fbox.home = performance.now();
    fishShut();
  }, LASTS_MS);
}

/** Drawn, each of these rows easing its own height: what is under it stays, and the box's top rides. */
function fishSpans(keys) {
  const had = keys.map(key => fishRowAt(key)?.offsetHeight);

  fbox.ease?.cancel();
  fbox.tall = 0;
  fishBoxDraw();
  fbox.tall = fishBox.offsetHeight;
  fbox.moved = performance.now();
  if (REDUCED.matches) return;

  for (const [index, key] of keys.entries()) {
    const node = fishRowAt(key);

    if (had[index] && node && node.offsetHeight !== had[index]) fishSpan(node, had[index], node.offsetHeight);
  }
}

/** A row unfolded, or folded again. */
function fishUnfold(key) {
  const both = [key, fbox.open];

  fbox.open = fbox.open === key ? '' : key;
  fishSpans(both);
  fishInSight(key);
}

/** The reply of the row unfolded, read whole for it, and again as its chat asks something else: its last words alone are
 *  here. */
async function fishEndRead() {
  const key = fbox.open;
  const row = fbox.by.get(key);
  const of = row && `${row.id}:${row.at}`;

  if (!row?.asks || row.answers || sit.replies.has(of)) return;
  await sitReply(state.sessions.get(row.id) || row);
  if (!fishy.open || fbox.open !== key || !sit.replies.get(of)) return;
  fishSpans([key]); // the reply's end comes in over its ways
  fishInSight(key);
}

/** Unfolded past the box's foot, it is scrolled up to where it shows. */
function fishInSight(key) {
  const box = $('#fishBox .fbwaits');
  const row = /** @type {HTMLElement | undefined} */ ([...box.children].find(one => one.dataset.key === key));

  if (row) {
    setTimeout(() => {
      const under = row.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;

      const moves = () => {
        fbox.moved = performance.now();
      };

      if (under <= 0) return;
      box.addEventListener('scroll', moves); // no press till they stand
      setTimeout(() => box.removeEventListener('scroll', moves), 600);
      moves();
      box.scrollBy({ top: under + 6, behavior: REDUCED.matches ? 'auto' : 'smooth' });
    }, FOLD_MS);
  }
}

/** What a row, an answer or a name in it is about, opened. The box goes: you are on your way there. */
function fishGo(kind, id) {
  const place = kind === 'place' && FISH_PLACES.find(one => one.id === id);

  fishShut(false);
  if (kind === 'chat') openSession(id, { locate: true }).then(focusTerm);
  else if (kind === 'pr') ppGo(id);
  else if (kind === 'setting') {
    const at = document.getElementById(id);

    settingsAt(at?.closest('.spane')?.dataset.tab, at?.matches('.spane') ? '' : `#${CSS.escape(id)}`);
  } else place?.open();
}

/** @type {Record<string, (row: any, button: any) => void>} */
const FISH_ACTS = {
  shut: () => fishShut(),
  row: row => fishUnfold(row.dataset.key),
  say: (row, button) => void fishTell(row.dataset.key, button.dataset.words),
  undo: row => fishUndo(row.dataset.key),
  later: row => fishLater(row.dataset.key),
  back() {
    for (const key of fishThings().off) {
      sit.off.delete(key);
      sit.left.delete(key);
    }

    Object.assign(fbox, { as: null, moved: performance.now() }); // at once, though your pointer is on it
    fishBoxDraw();
    homeSoon();
  },
  review(row, button) {
    used('fish:review', { place: 'else' });
    fishGo('pr', button.dataset.url || row.dataset.url);
  },
  rows() {
    fbox.rows = !fbox.rows;
    fishBoxDraw();
  },
  old() {
    const log = $('#fishBox .fblog');
    const under = log.scrollHeight - log.scrollTop;
    const up = under > log.clientHeight + 1; // scrolled up to it: what you read stays, the last of the older over it

    fbox.old = true;
    fishBoxDraw();
    if (up) log.scrollTop = log.scrollHeight - under - 60;
  },
  all() {
    fbox.all = !fbox.all;
    fishBoxDraw();
  },
  home: () => fishGo('place', 'home'),
  prs: () => fishGo('place', 'prs'),
  chat: (row, button) => fishGo('chat', button.dataset.id || row.dataset.id),
  go: (_row, button) => fishGo(button.dataset.kind, button.dataset.id),
  over: () => fishOver(),
  stop: (_row, button) => void fishStop(button),
  send: (row, button) => void fishPropose(row.dataset.msg, false, button),
  drop: (row, button) => void fishPropose(row.dataset.msg, true, button),
  copy(row, button) {
    copyText(ftalk.said.find(one => one.id === row.dataset.msg)?.propose.words || '').then(ok =>
      note(button, ok ? 'Copied' : 'Could not copy it', !ok),
    );
  },
};

fishBox.addEventListener('click', event => {
  const button = /** @type {any} */ (event.target).closest('[data-fb]');
  const key = button?.closest('.fbrow')?.dataset.key;
  const other = { say: 'undo', undo: 'say' }[button?.dataset.fb];

  if (button) FISH_ACTS[button.dataset.fb](button.closest('.fbrow, .fbm'), button);

  // pressed by a key: what comes in its place has the keys
  if (other && !event.detail) {
    /** @type {HTMLElement | null} */ (fishRowAt(key)?.querySelector(`.fbend [data-fb="${other}"]`))?.focus({
      preventScroll: true,
    });
  }

  const at = document.activeElement;
  const words = getSelection();

  if (!button && words.isCollapsed && /** @type {any} */ (event.target).closest('.fbtop')) fishFed(event);

  if (!fishy.open || (!words.isCollapsed && fishBox.contains(words.anchorNode))) return; // words of it, to copy
  // the keys stay in it, whatever was pressed or is gone
  if (!fishBox.contains(at) || (!button && at.matches('.fblog'))) fishField().focus({ preventScroll: true });
});

setHtml($('#fishBox [data-fb="shut"]'), ICON.close);

// a press on one of its buttons, or on what opens it, moves no keys: WebKit gives a pressed button none, and takes them
// from what had them
document.addEventListener('mousedown', event => {
  const at = /** @type {Element} */ (event.target);

  if (fishOn() && at.closest?.('#fishBox [data-fb], #sbSwim, [data-fish]')) event.preventDefault();
});

// a letter typed with the keys on nothing, or on anything in it but its field, is the field's: never the chat's in front
document.addEventListener(
  'keydown',
  event => {
    const at = /** @type {any} */ (event.target);

    if (!fishy.open || event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey) return;
    if (at === fishAsk || (at !== document.body && (!fishBox.contains(at) || event.key === ' '))) return;
    if (at === document.body || fishTalks()) fishField().focus({ preventScroll: true });
    event.stopPropagation(); // …and no key of the board's
  },
  true,
);

/** The arrows walk what can be pressed, from the field while it is empty, and Tab stays in the box. */
fishBox.addEventListener('keydown', event => {
  const at = /** @type {any} */ (event.target);
  const way = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  const tab = event.key === 'Tab';
  const presses = ['Enter', ' '].includes(event.key) && at !== fishAsk;

  if (presses && event.repeat) return event.preventDefault(); // held, it is one press

  if (presses && at.matches('.fbn')) {
    event.preventDefault();
    return at.click(); // a name in an answer
  }

  if (event.isComposing || !(tab || (way && !at.matches('.fblog') && !(at === fishAsk && at.value)))) return;

  const all = /** @type {HTMLElement[]} */ ([
    ...fishBox.querySelectorAll('button:not(:disabled), .fbn, .fblog, textarea'),
  ]).filter(el => el.getClientRects().length);

  if (tab) {
    const end = event.shiftKey ? all[0] : all.at(-1);

    if (at !== end && !(event.shiftKey && at === fishBox)) return;
    event.preventDefault();
    (event.shiftKey ? all.at(-1) : all[0]).focus();
    return;
  }

  const stops = all.filter(el => el.matches('.fbsays, .fbhead, .fbone, .fblink, .fbold, .fbn, .fbm .btn, textarea'));
  const from = stops.includes(at) ? at : at.closest('.fbrow')?.querySelector('.fbhead'); // its button is beside the row
  const next = at === fishBox ? stops.at(way > 0 ? 0 : -1) : from && stops[stops.indexOf(from) + way];

  if (!next) return;
  event.preventDefault();
  next.focus();
});

// a press anywhere else: away with it, the keys to what was pressed, or back if that takes none
document.addEventListener(
  'pointerdown',
  event => {
    if (!fishy.open || /** @type {Element} */ (event.target).closest?.('#fishBox, .fhit, .swimmer, [data-fish]')) {
      return;
    }

    const { from } = fishy;

    fishShut(false);

    setTimeout(() => {
      if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
      if (from?.isConnected && from.getClientRects().length) from.focus({ preventScroll: true });
    }, 0);
  },
  true,
);

// …nor does it stay up once the keys went elsewhere by themselves: a hotkey, a chat opened. A dialog may give them back.
document.addEventListener('focusin', event => {
  if (!fishy.open || /** @type {Element} */ (event.target).closest('#fishBox, .fhit, [data-fish], dialog')) return;
  fishShut(false);
});

// ---- Settings › General › The fish -----------------------------------------------------------------------------------
function fishSetDraw() {
  const set = state.config?.fish;

  $('#fishOn').checked = !!set;

  for (const [id, on] of Object.entries({ fishPrs: set?.prs, fishBack: set?.back })) {
    $(`#${id}`).checked = !!on;
    $(`#${id}`).disabled = !set;
    $(`#${id}`).closest('.srow').classList.toggle('off', !set);
    $(`#${id}`).closest('.srow').title = set ? '' : 'The fish has no box';
  }
}

$('#fishOn').addEventListener('change', event => {
  const on = event.target.checked;

  if (!on) prefs.fishHad = state.config?.fish || null; // its two lines as you had them, for when it is back on
  savePrefs();
  putConfig({ fish: on ? prefs.fishHad || {} : null }, event.target).then(fishSetDraw);
});

for (const [id, key] of [
  ['fishPrs', 'prs'],
  ['fishBack', 'back'],
]) {
  $(`#${id}`).addEventListener('change', event => {
    putConfig({ fish: { ...state.config.fish, [key]: event.target.checked } }, event.target).then(fishSetDraw);
  });
}
