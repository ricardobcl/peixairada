// ---- Loops (2026-12-14): what goes on without you, in the chat's column ----------------------------------------------
// Opened from Settings › Loops, which has its sentences too; ⌥⌘Z, once its key, lists the chats that keep going
// (FILTERS.keeps, 2026-12-27), and the page goes once those have done their job. One page (2026-12-24): a sentence for each thing that goes on without you
// (sentences.js), and behind each its history — a loop's own page (goals.js, loop-page.js): what it does, its runs, and
// what each found. The chats stay on the list beside it. The server keeps the loops (server/loops/), and says them on
// every change (the stream's `loops`). Anything that goes to a chat or another place closes it, and the chat open before
// is where it was.
const lp = {
  on: false,
  data: null, // the server's loopsSummary: { loops, rules, usage, recipes, open, tries }
  sel: null, // whose page is open: a loop's id, one of the board's own (lsHabit), or null for every sentence
  another: '', // what you are writing in the box at the foot
  run: null, // the run picked on its page
  runs: new Map(), // a run's detail, by id: { run, out }
  view: null, // what the picked run shows below it: 'transcript' | 'diff' | null
  views: new Map(), // a run's transcript or diff as fetched: `${id}:${view}` → html
  runsOf: new Map(), // a loop's runs as last fetched, oldest first, by its id
  delArmed: null, // the loop whose Delete was pressed once
  compose: null, // the composer, while it has the page: { id: the loop edited or null, draft, tried: a run's id }
  composeKept: null, // …and a new loop half written in it, while you look elsewhere
  // the goal loops' (goals.js, goal-box.js)
  box: null, // the box a loop is said in, while it has the page
  boxKept: null, // …and what you had typed in it, while you look elsewhere
  open: new Set(), // what is unfolded: a thing's id, `<id>:diff`, `<id>:more`, `<id>:dropped`, `:done` (a state's rest)
  rounds: new Map(), // a thing's rounds as last fetched, by its id
  drafts: new Map(), // what you are writing to each: its question's points as you left them, your words
  acting: new Map(), // an answer on its way: a thing's id → the choice
  wrong: new Map(), // what came back wrong of one
  noteEdit: null, // the note being changed
  noteDrafts: new Map(), // …and what you wrote of each, `<loop>:<note>`, a new one's too
  // the pages opened beside them, in the app (lpOpenPage)
  pages: [], // { key: `lp:<url>`, label }, in the order opened
  page: null, // the one in front, or null: the loop's own page
};

lpSelect.top = 0; // how far down the sentences were

/** Whether Loops has the column: read off the page, as skillsOn is. */
function loopsOn() {
  return document.getElementById('main').classList.contains('loops');
}

const LP_DO = {
  brief: 'the board writes a brief',
  sweep: 'the board sweeps',
  asker: 'the board reminds you',
  shell: 'a command runs',
  read: 'a claude reads and reports',
  edit: 'a claude fixes it',
};

const LP_KIND = {
  brief: 'the board alone',
  sweep: 'the board alone',
  asker: 'the board alone',
  shell: 'a command',
  read: 'a claude, reading',
  edit: 'a claude, editing a worktree',
};

const lpLandWords = loop =>
  ({
    home: 'leaves it on Home',
    ask: loop.do === 'edit' ? 'asks you before it pushes' : 'asks you',
    card: 'gives you a card',
    quiet: 'tells nobody',
    chat: 'says it in its chat',
  })[loop.land] || loop.land;

const LP_WHY = { clock: 'on time', late: 'late', hand: 'by hand', event: 'on its event', try: 'tried once' };

const LP_LANDED = {
  home: 'on Home',
  ask: 'waits on you',
  card: 'a card',
  quiet: 'its history',
  chat: 'its chat',
  nothing: 'found nothing',
  failed: 'failed',
  told: 'a reminder',
  try: 'tried',
};

// the glyphs: a clock for a cron, a bolt for an event, a circling arrow for a chat's own
const LP_GLYPH = {
  clock:
    '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/></svg>',
  event: '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M9 1.8 3.5 9h4L7 14.2 12.5 7h-4z"/></svg>',
  loop: '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M13 2.5v2.8h-2.8"/></svg>',
};

const lpGlyph = loop => (isGoal(loop) ? LP_GLYPH.loop : loop.when?.asking ? LP_GLYPH.event : LP_GLYPH.clock);
const lpLoop = id => lp.data?.loops.find(loop => loop.id === id) || null;

/** The runs that wait on you, or sit on Home: the server's `open`. */
const lpOpenRuns = () => lp.data?.open || [];
const lpWaiting = () => lpOpenRuns().filter(run => run.waits);

/** The server's news: every loop, the runs out, the limits. */
function loopsNews(data) {
  lp.data = data;

  const out = new Set(data.open.map(run => run.id));

  for (const run of [...data.open, ...data.tries]) {
    const had = lp.runs.get(run.id);

    if (had && JSON.stringify(had.run) !== JSON.stringify(run)) lp.runs.set(run.id, { ...had, run });
  }

  // a run put away elsewhere (Home's ×, its chat opened) is out no longer, here too
  for (const [id, had] of lp.runs) {
    if ((had.run.home || had.run.waits) && !out.has(id)) {
      lp.runs.set(id, { ...had, run: { ...had.run, home: false, waits: false } });
    }
  }

  for (const runs of lp.runsOf.values()) {
    for (const run of runs) {
      if ((run.home || run.waits) && !out.has(run.id)) Object.assign(run, { home: false, waits: false });
    }
  }

  lgNews();
  if (lp.on) lpDraw();
  if (state.sessions.has(state.current)) renderKeep(state.sessions.get(state.current));
  lrDraw(); // Settings › Loops
  renderBoardSoon(); // the counts, the rail's dot
  homeSoon();
}

async function lpLoad() {
  try {
    loopsNews(await api('GET', '/api/loops'));
  } catch (error) {
    if (lp.on && !lp.data) {
      setHtml($('#lppage'), `<p class="lpnone">Could not read the loops: ${esc(error.message)}</p>`);
    }
  }
}

/** When a loop runs next: in minutes or hours within a day (a live count), else its weekday and time. */
const lpNext = iso =>
  Date.parse(iso) - Date.now() < 86_400_000
    ? `<span data-in="${esc(iso)}"></span>`
    : esc(
        `${WEEKDAYS[new Date(iso).getDay()]} ${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`,
      );

/** The chats' own loops: a wake-up or a cron of each chat running here — Keep it lifts it into the board's before
 *  the chat ends —, and its monitors, which only end with it. */
function lpChatRows() {
  const rows = [];

  for (const session of [...state.sessions.values()].filter(visible).sort(byWord)) {
    const where = `in “${esc(session.title || 'a chat')}”`;

    if (session.wake) {
      const cron = session.wake.cron;

      rows.push(
        `<div class="lprow chat" data-chat="${esc(session.id)}" title="${esc(`${session.wake.what || ''}${cron ? `\ncron ${cron}` : ''}${wakeStays(session) ? '\nShould its Claude end, the board tells it' : "\nIt ends with its chat — Keep it runs it as the board's"}`)}"><span class="lpg">${LP_GLYPH.loop}</span><span class="lpn">${esc(session.wake.what || (cron ? 'its cron' : 'its /loop'))}</span><span class="lpr"><button type="button" class="lpkeep" data-keep="${esc(session.id)}">Keep it</button></span><span class="lpm">${cron ? `<code>${esc(cron)}</code>` : '/loop'} · ${where} · wakes <span data-in="${esc(session.wake.at)}"></span></span></div>`,
      );
    }

    for (const task of (session.tasks || []).filter(one => one.watch)) {
      rows.push(
        `<div class="lprow chat" data-chat="${esc(session.id)}" title="${esc(taskLine(task))}"><span class="lpg">${ICON.watch}</span><span class="lpn">${esc(task.what || 'a monitor')}</span><span class="lpr"></span><span class="lpm">${task.kind === 'monitor' ? 'monitor' : 'its own script'} · ${where}${task.events ? ` · ${task.events} event${task.events === 1 ? '' : 's'}` : ''}</span></div>`,
      );
    }
  }

  return rows;
}

/** Keep it: a chat's own loop, in the composer, to finish and save as the board's. */
async function lpKeep(id, el) {
  try {
    const { draft } = await api('GET', `/api/loops/keep/${encodeURIComponent(id)}`);

    lpCompose(null, draft);
  } catch (error) {
    note(el, error.message, true);
  }
}

/** The head's line under the name: every loop paused, or held by the week's plan. */
function lpHoldHtml() {
  const rules = lp.data?.rules;

  if (!rules) return '';

  if (state.config?.unread) {
    return '<p class="lphd-hold">Every loop is paused till the setup file reads: whether you had paused them is in it.</p>';
  }

  if (rules.paused) {
    return '<p class="lphd-hold">Every loop is paused. <button type="button" class="sklink" data-act="unpause">Resume them</button></p>';
  }

  const usage = lp.data.loops.find(loop => loop.holding?.why === 'usage')?.holding;

  return usage
    ? `<p class="lphd-hold">Holding the loops that run a claude: ${esc(usage.said)}${usage.until ? `, till <span data-in="${esc(usage.until)}"></span>` : ''}.</p>`
    : '';
}

/** The head and the page: drawn as the data and what is open say, only what changed. */
function lpDraw() {
  if (!lp.on) return;
  $('#lpAll').hidden = !trialOn('kinds') || (!lp.sel && !lp.box && !lp.compose);
  $('#lpFind').hidden = !trialOn('kinds'); // it narrows the sentences
  $('#lpPause').textContent = lp.data?.rules?.paused ? 'Resume all' : 'Pause all';
  $('#lpPause').setAttribute('aria-pressed', String(!!lp.data?.rules?.paused));
  setHtml($('#lphold'), lpHoldHtml());
  lpPageDraw();
  lpTabsDraw();
  fillAges($('#loops'));
  findDrawn('loops');
}

// ---- a page beside the loops (2026-12-16): a PR a loop works on, on a tab of the loop's column -----------------------
// In the app a page opened in Loops — a thing's Open it on GitHub, Read it first, a run's link — is a tab of the loop's
// column, as a chat's pages are of the chat's: the pane's web view over #lpweb (lpPanes, which postPane asks while
// Loops is up), its address and ‹ › ↻ ↗ in the strip, ⌘W and its × closing it, esc and the first tab back to the loop's
// page. Opened before, it is the same tab. In a browser, and for a site the board leaves to the browser, the browser's.
// The tabs are the page's alone: a reload of the board lets them go.

/** A page opened from Loops: on a tab of the column in the app, else where the board sends pages. */
function lpOpenPage(url, label = '') {
  if (!inApp || !IN_PANE.test(String(url || '')) || !inBoard(url)) return openExternal(url, { s: null });
  const key = `lp:${url}`;

  if (!lp.pages.some(page => page.key === key)) lp.pages.push({ key, label: label || bareUrl(url) });
  lpShowPage(key);
}

/** The tab in front: a page's key, or null for the loop's own page. */
function lpShowPage(key) {
  lp.page = lp.pages.some(page => page.key === key) ? key : null;
  lpTabsDraw();
  repostPane();
}

function lpClosePage(key) {
  lp.pages = lp.pages.filter(page => page.key !== key);
  letPageGo(key);
  lpShowPage(lp.page === key ? null : lp.page);
}

/** The strip, while a page is open: the loop's page first, then each page; the one in front its address. Its parts
 *  are a chat's strip's, and so is their look. */
function lpTabsDraw() {
  const strip = $('#lptabs');
  const front = lp.page;

  strip.hidden = !lp.pages.length;
  $('#lppage').hidden = !!front;
  $('#lpweb').hidden = !front;
  if (!lp.pages.length) return setHtml(strip, '');
  const loop = lpLoop(lp.sel);

  const own = `<button type="button" class="ptab${front ? '' : ' on'}" role="tab" aria-selected="${!front}" data-lptab="" title="${front ? 'Back to the loop’s page · esc' : 'The loop’s page'}">${LP_GLYPH.loop}${esc(loop?.name || 'Loops')}</button>`;

  const tabs = lp.pages.map(({ key, label }) => {
    const icon = GH_PR.test(pageUrl(key)) ? ICON.pr : ICON.globe;
    const close = `<span class="x" title="Close this page · ⌘W">${ICON.close}</span>`;

    if (key !== front) {
      return `<button type="button" class="ptab pane" role="tab" aria-selected="false" data-lptab="${esc(key)}" title="${esc(paneUrl(key))}">${icon}${esc(label)}${close}</button>`;
    }

    return `<div class="ptab on pane addr" role="tab" aria-selected="true" data-lptab="${esc(key)}" title="${esc(label)}">${icon}<span class="purl" data-key="${esc(key)}" data-url="${esc(paneUrl(key))}" title="${esc(`${paneUrl(key)} — click to copy`)}">${urlHtml(paneUrl(key))}</span><span class="navs"><button type="button" class="nav" data-nav="back" title="Back">${ICON.back}</button><button type="button" class="nav" data-nav="forward" title="Forward">${ICON.forward}</button><button type="button" class="nav" data-nav="reload" title="Reload">${ICON.reload}</button><button type="button" class="nav" data-nav="external" title="Open this page in your browser">${ICON.external}</button></span>${close}</div>`;
  });

  setHtml(strip, `<div class="ptrack">${own}${tabs.join('')}</div>`);
}

/** The page in front over the column, where postPane puts it: none while the loop's own page is in front. */
function lpPanes() {
  if (!lp.page) return [];
  const rect = $('#lpweb').getBoundingClientRect();

  return [
    {
      key: lp.page,
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
  ];
}

$('#lptabs').addEventListener('click', event => {
  const nav = event.target.closest('.nav');

  if (nav) return post({ type: 'nav', what: nav.dataset.nav });
  const url = event.target.closest('.purl');

  if (url) return copyPaneUrl(url);
  const tab = event.target.closest('[data-lptab]');

  if (!tab) return;
  if (event.target.closest('.x')) return lpClosePage(tab.dataset.lptab);
  lpShowPage(tab.dataset.lptab || null);
});

if (inApp) new ResizeObserver(() => loopsOn() && lp.page && repostPane()).observe($('#lpweb')); // the page follows its place

function lpOpen(sel = null) {
  placeShut('loops'); // one place at a time
  lp.on = true;
  lp.sel = sel;
  lp.page = null; // the loop's own page first; its pages are on their tabs
  $('#main').classList.add('loops');
  $('#loops').hidden = false;
  emit('place:changed');
  lpDraw();
  if (!lp.on) return; // nothing of it to show (lsDraw)
  lpLoad();
  repostPane(); // the chat's pages go: its column is the loop's now
  $('#lppage').focus({ preventScroll: true }); // esc leaves
}

function lpClose() {
  if (!lp.on) return;
  lp.on = false;
  $('#main').classList.remove('loops');
  $('#loops').hidden = true;
  emit('place:changed');
  const session = state.sessions.get(state.current);

  if (session) {
    drawn.head = null;
    renderHead(session);
    syncTerm(session);
  } else repostPane();
}

/** Loops open on one loop, and one of its runs. */
function loopsAt(loopId, runId = null) {
  lgBoxAside();
  lcAside();
  lp.sel = loopId;
  lp.run = runId;
  lp.view = null;
  lp.page = null;
  if (!lp.on) lpOpen(loopId);
  else lpDraw();
}

/** A page of Loops: a loop's, one of the board's own, or every sentence (null) — where it was scrolled to. */
function lpSelect(id) {
  const page = $('#lppage');

  if (id !== lp.sel) {
    lp.run = null;
    lp.view = null;
    if (!lp.sel) lpSelect.top = page.scrollTop;
  }

  if (id && find.on && find.kind === LOOPS_FIND) findShut(); // its box narrows the sentences alone
  lp.sel = id;
  lp.page = null; // a loop picked is its page, in front
  lcAside();
  lgBoxAside();
  lpDraw();
  page.scrollTop = id ? 0 : lpSelect.top;
}

async function lpPauseAll(el) {
  try {
    loopsNews(await api('PUT', '/api/loops/rules', { paused: !lp.data?.rules?.paused }));
  } catch (error) {
    note(el, `Not changed: ${error.message}`, true);
  }
}

// what goes to a chat leaves Loops, as another place does (placeShut); a draw of the board draws its chats' loops again
hear('chat:opened', () => lp.on && lpClose());

hear('board:drawn', () => {
  if (!lp.on || lp.sel || lp.box || lp.compose) return;
  lpPageDraw();
  findDrawn('loops');
});

/** Esc in Loops: a page in front goes first, then the composer, then a goal's box, then a loop's page; nothing left,
 *  Loops goes. */
function lpBack() {
  if (lp.page) lpShowPage(null);
  else if (lp.compose) {
    lcAside();
    $('#lppage')._drawn = null;
    lpPageDraw();
  } else if (lp.box) lgBoxClose();
  else if (lp.sel && trialOn('kinds')) lpSelect(null);
  else return false;
  return true;
}

/** Loops' dot: a run waits on you, or a loop asks (2026-12-14). */
function lpMark() {
  const waiting = lpWaiting().length + lgAsking().length;

  return waiting
    ? {
        n: null,
        asks: false,
        tip: `Keeps going — ${waiting === 1 ? 'a loop waits' : `${waiting} loops wait`} on you: Home has ${waiting === 1 ? 'it' : 'them'} · ⌥⌘Z`,
      }
    : null;
}

place({
  id: 'loops',
  area: 'main',
  beside: true,
  on: loopsOn,
  open: () => lpOpen(),
  shut: lpClose,
  back: lpBack,
  mark: lpMark,

  pages: {
    panes: lpPanes,
    kept: () => lp.pages.map(page => page.key),
    keys: () => lp.page,

    // a new window one asks for: a tab of its own there
    open(key, url) {
      if (!lp.pages.some(page => page.key === key)) return false;
      lpOpenPage(url);
      return true;
    },

    shut() {
      if (!lp.page) return false;
      lpClosePage(lp.page);
      return true;
    },
  },

  // with no page of sentences there is nothing it could narrow
  get find() {
    return trialOn('kinds') ? LOOPS_FIND : null;
  },

  rail: {
    tip: 'Keeps going — the chats that go on without you, in every project · ⌥⌘Z',
    lit: () => listFilter() === FILTERS.keeps && !prefs.listHidden && !prefs.space,
    icon: '<path d="M13 8a5 5 0 1 1-1.500-3.600"/><path d="M13 2.500v2.800h-2.800"/>',
    code: 'KeyZ',
    mods: 'altcmd',
  },
});

$('#loops').addEventListener('click', event => {
  const toggle = event.target.closest('[data-switch]');

  if (toggle) return void lsSave(toggle.dataset.switch, { on: toggle.checked }, toggle);
  const keep = event.target.closest('[data-keep]');

  if (keep) return lpKeep(keep.dataset.keep, keep);
  const chat = event.target.closest('.lprow[data-chat]');

  if (chat) return openSession(chat.dataset.chat, { locate: true });
  const act = event.target.closest('[data-act]')?.dataset.act;

  if (act === 'unpause' || event.target.closest('#lpPause')) return lpPauseAll(event.target);

  if (event.target.closest('#lpFind')) {
    if (find.on && find.kind === LOOPS_FIND) return findShut();
    return findOpen(LOOPS_FIND);
  }

  if (event.target.closest('#lpAll')) return lpSelect(null);
  if (event.target.closest('#lpNew')) return lgBox();
});

// ---- on Home (2026-12-14): a run that found something lands there, or waits on you there -----------------------------
/** A run that waits on you with no chat of its own: a row among what wants you, its why naming the loop. */
const lpHomeRow = run =>
  `<button type="button" class="hitem" data-run="${esc(run.id)}" data-loop="${esc(run.loop)}" data-k="loop" title="${esc(`${run.name} — open it in Loops`)}"><i class="hlg" aria-hidden="true">${LP_GLYPH.loop}</i><span class="ht"><b>${esc(run.name)}</b></span><time data-at="${esc(run.end || run.at)}"></time><span class="hw">${esc(run.said || 'found something')}</span></button>`;

/** What a run's chat says on Home while it waits on you: what the run found (its title is its loop's name). */
const lpHomeWhy = session => esc(lpOpenRuns().find(run => run.session === session.id)?.said || 'waits on you');

/** The runs that landed on Home: a block each, what it found, its buttons; put away by its ×. */
function lpHomeBlocks() {
  return lpOpenRuns()
    .filter(run => run.home && !run.waits)
    .map(
      run =>
        `<div class="hloop" data-run="${esc(run.id)}" data-loop="${esc(run.loop)}"><div class="hlh"><span class="lpg">${LP_GLYPH.loop}</span><b>${esc(run.name)}</b><time data-at="${esc(run.end || run.at)}"></time><span class="grow"></span><button type="button" class="hgo" data-go="loop">Open</button><button type="button" class="hx" data-go="loop-away" title="Put it away" aria-label="Put it away">${ICON.close}</button></div><p class="hls">${esc(run.said || '')}</p>${run.brief ? lpBriefHtml(run.brief) : ''}${run.items?.length ? lpItemsHtml(run) : ''}</div>`,
    );
}

/** A click in Home's loop parts: open the loop, put the run away, one of a sweep's items, a PR, a chat. */
async function lpHomeClick(event) {
  const offer = event.target.closest('#home [data-offer]');

  if (offer) {
    const go = event.target.closest('[data-go]')?.dataset.go;
    const draft = lp.data?.offers.find(one => one.id === offer.dataset.offer)?.draft;

    if (go === 'offer-keep' && draft) lpCompose(null, draft);

    if (go === 'offer-keep' || go === 'offer-no') {
      api('DELETE', `/api/loops/offers/${encodeURIComponent(offer.dataset.offer)}`).catch(() => {});
    }

    return true;
  }

  const block = event.target.closest('#home [data-run]');

  if (!block) return false;
  const go = event.target.closest('[data-go]')?.dataset.go;
  const item = event.target.closest('[data-item]');
  const url = event.target.closest('[data-url]')?.dataset.url;
  const chat = event.target.closest('[data-chat]')?.dataset.chat;

  if (go === 'loop-away') {
    await api('POST', `/api/loops/runs/${block.dataset.run}/seen`, { home: false }).catch(error =>
      note(block, error.message, true),
    );
  } else if (item) {
    item.disabled = true;

    await api('POST', `/api/loops/runs/${block.dataset.run}/act`, { item: Number(item.dataset.item) }).catch(error => {
      item.disabled = false;
      note(item, error.message, true);
    });
  } else if (url) openExternal(url);
  else if (chat) openSession(chat, { locate: true });
  else loopsAt(block.dataset.loop, block.dataset.run);

  return true;
}

// a run's chat opened, or the run picked on its loop's page: it waits on you no longer
hear('chat:opened', id => {
  const run = state.sessions.get(id)?.runOf;

  if (run?.waits) api('POST', `/api/loops/runs/${run.run}/seen`, { waits: false }).catch(() => {});
});

// the app's notification of a run with no chat of its own: Review opens it on its loop's page (`loop:<loop>:<run>`), what
// Claude did for the PRs place in PRs
window.peixLoop = hash => {
  const [, loop, run, item] = String(hash).split(':');

  if (ppLoop(loop)) void ppGoItem(item);
  else if (loop && item) lgGo(loop, item);
  else if (loop) loopsAt(loop, run || null);
};

// ---- Settings › Loops (2026-12-14): the limits every loop obeys, the setup's `loopRules` ------------------------------
/** The pane as the rules are now. */
function lrDraw() {
  const rules = lp.data?.rules || state.config?.loopRules;

  if (!rules) return;

  $('#lrMore').innerHTML = trialOn('kinds')
    ? '<b>Their page</b><small>What each did, run by run, and a new one. The chats that keep going are the list’s, ⌥⌘Z</small>'
    : '<b>A new one</b><small>At its time a command runs, or a claude reads or fixes. A press on one above has what it did, run by run</small>';

  $('#lrPage').textContent = trialOn('kinds') ? 'Open it' : 'New loop';
  $('#lrPause').checked = !!rules.paused;
  $('#lrLine').value = rules.usageLine == null ? '' : String(rules.usageLine);
  $('#lrLine').disabled = !state.planOn;
  $('#lrLine').closest('.srow').classList.toggle('off', !state.planOn);
  const line = /** @type {HTMLElement} */ ($('#lrLine').closest('.srow').querySelector('small'));

  line.textContent = state.planOn ? line.dataset.d : line.dataset.off;
  $('#lrQuiet').checked = !!rules.quiet;
  $('#lrFrom').value = rules.quiet?.from || '22:00';
  $('#lrTo').value = rules.quiet?.to || '08:00';
  $('#lrFrom').disabled = $('#lrTo').disabled = !rules.quiet;
  $('#lrCap').value = rules.perDay == null ? '' : String(rules.perDay);
  lrOwnDraw();
  lkDraw();
}

/** What goes on without you, a sentence each with its switch, as Loops' page has them (sentences.js) — but for the three
 *  that have rows of their own here and in Settings › PRs. */
function lrOwnDraw() {
  const rows = lp.data ? lsAll().filter(([id, one]) => !(id in LS_HABIT) && !one.work?.ended) : [];

  lgKids(
    $('#lrOwn'),
    rows.length
      ? rows.map(([id, one]) => ({
          key: `s:${id}`,
          html: `<div class="srow set lrown" data-kw="loops on a clock every day week standing yes switch">${lsRowHtml(id, one)}</div>`,
        }))
      : [{ key: 'none', html: '<div class="srow set" data-kw="loops"><small>Nothing yet.</small></div>' }],
  );

  fillAges($('#lrOwn'));
}

async function lrSave(event) {
  const patch = {
    paused: $('#lrPause').checked,
    usageLine: $('#lrLine').value ? Number($('#lrLine').value) : null,
    quiet: $('#lrQuiet').checked ? { from: $('#lrFrom').value || '22:00', to: $('#lrTo').value || '08:00' } : null,
    perDay: $('#lrCap').value ? Number($('#lrCap').value) : null,
  };

  try {
    loopsNews(await api('PUT', '/api/loops/rules', patch));
  } catch (error) {
    note(event.target, `Not saved: ${error.message}`, true);
  }

  lrDraw();
}

for (const id of ['lrPause', 'lrLine', 'lrQuiet', 'lrFrom', 'lrTo', 'lrCap']) {
  $(`#${id}`).addEventListener('change', lrSave);
}

$('#lrOwn').addEventListener('change', event => {
  if (event.target.matches('[data-switch]')) {
    lsSave(event.target.dataset.switch, { on: event.target.checked }, event.target);
  } else lsBlank(event.target);
});

$('#lrOwn').addEventListener('click', event => {
  const row = event.target.closest('.lps');

  if (!row || event.target.closest('select, input, .lslink, .ssel')) return;
  settingsOpen(false);
  loopsAt(row.dataset.id);
});

$('#lrPage').addEventListener('click', () => {
  settingsOpen(false);
  if (trialOn('kinds')) lpOpen();
  else lpCompose(null);
});

// what the three with rows of their own did, run by run
for (const link of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#settings [data-ls-did]'))) {
  link.addEventListener('click', () => {
    settingsOpen(false);
    loopsAt(link.dataset.lsDid);
  });
}

// …and the chats that wait (2026-12-23): the setup's `auto.looks`
function lkDraw() {
  const { looks, early, paste, pickup } = state.config.auto;

  $('#lkOn').checked = looks.on;
  $('#puOn').checked = pickup.on;
  $('#lkWords').value = looks.words;

  if (![...$('#lkCap').options].some(option => option.value === String(looks.perDay))) {
    $('#lkCap').add(new Option(String(looks.perDay)));
  }

  $('#lkCap').value = String(looks.perDay);

  $('#psPr').value = paste.pr;
  $('#psSlack').value = paste.slack;

  // …and Settings › PRs' two rows (`auto.early`)
  $('#erOn').checked = early.on;
  $('#erEffort').value = early.effort;

  if (![...$('#erCap').options].some(option => option.value === String(early.perDay))) {
    $('#erCap').add(new Option(`${early.perDay} a day`, String(early.perDay)));
  }

  $('#erCap').value = String(early.perDay);
  $('#erCap').disabled = $('#erEffort').disabled = !early.on;
  const most = $('#erCap').closest('.srow');
  const say = /** @type {HTMLElement} */ (most.querySelector('small'));

  most.classList.toggle('off', !early.on);
  say.textContent = early.on ? say.dataset.d : say.dataset.off;
}

/** One of the board's habits changed (`auto`): kept in the setup, and drawn as it stands. */
async function autoSet(patch, el) {
  try {
    state.config.auto = (await api('PUT', '/api/auto', patch)).auto;
    return true;
  } catch (error) {
    note(el, `Not saved: ${error.message}`, true);
    return false;
  }
}

/** @type {Record<string, (el: any) => object>} */
const AUTO_SETS = {
  lkOn: el => ({ looks: { on: el.checked } }),
  puOn: el => ({ pickup: { on: el.checked } }),
  lkWords: el => ({ looks: { words: el.value } }),
  lkCap: el => ({ looks: { perDay: Number(el.value) } }),
  psPr: el => ({ paste: { pr: el.value } }),
  psSlack: el => ({ paste: { slack: el.value } }),
  erOn: el => ({ early: { on: el.checked } }),
  erEffort: el => ({ early: { effort: el.value } }),
  erCap: el => ({ early: { perDay: Number(el.value) } }),
};

for (const [id, patch] of Object.entries(AUTO_SETS)) {
  $(`#${id}`).addEventListener('change', async event => {
    await autoSet(patch(event.target), event.target);
    lkDraw();
    renderFoot(state.sessions.get(state.current));
  });
}

// ---- the status bar's chip (2026-12-14): while loops hold — paused, the quiet hours, the day's cap, the usage line ----
/** How many loops hold and till when, as a segment; nothing while none does. A loop simply running adds nothing. */
function lpHoldSeg() {
  const holding = (lp.data?.loops || []).filter(loop => loop.on && (loop.holding || loop.held));

  if (!holding.length) return [];

  const until = holding
    .map(loop => loop.holding?.until)
    .filter(Boolean)
    .sort()[0];

  const why = [...new Set(holding.map(loop => (loop.held ? 'two failures' : loop.holding.said)))].join('; ');

  const when = until
    ? ` till ${WEEKDAYS[new Date(until).getDay()].slice(0, 3)} ${new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
    : '';

  return [
    `<button class="seg lphold" title="${esc(`Held: ${why} — click for Loops`)}"><svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5v9M10.5 3.5v9"/></svg>${holding.length}<span class="wd"> loop${holding.length === 1 ? '' : 's'} holding${esc(when)}</span></button>`,
  ];
}

// ---- a chat's own loop (2026-12-14): its card, a ticked chat's offer on Home ------------------------------------------
// a chat a loop started carries a chip naming the loop; a click opens the run on its loop's page
cardSlot('why', session =>
  session.runOf
    ? `<div class="lpchip"><button type="button" data-loop-run="${esc(session.runOf.loop)}:${esc(session.runOf.run)}" title="${esc(`Started by the loop ${session.runOf.name} — its page`)}">${LP_GLYPH.loop}<span>${esc(session.runOf.name)}</span></button></div>`
    : '',
);

document.getElementById('slist').addEventListener(
  'click',
  event => {
    const chip = /** @type {Element} */ (event.target).closest('[data-loop-run]');

    if (!chip) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    const [loop, run] = /** @type {HTMLElement} */ (chip).dataset.loopRun.split(':');

    loopsAt(loop, run);
  },
  true,
);

/** A chat ticked done while a loop of its own runs: Home asks, for a day, whether to keep it as the board's. */
function lpOffer(session) {
  if (session?.wake) api('POST', '/api/loops/offers', { session: session.id, title: session.title }).catch(() => {});
}

/** The offers, as rows among Home's loops: Keep it, or ×. */
const lpOfferRows = () =>
  (lp.data?.offers || []).map(
    offer =>
      `<div class="hitem hoffer" data-offer="${esc(offer.id)}"><i class="hlg" aria-hidden="true">${LP_GLYPH.loop}</i><span class="ht"><b>Keep its loop?</b> ${esc(offer.title)}</span><span class="hofb"><button type="button" class="lpkeep" data-go="offer-keep">Keep it</button><button type="button" class="hx" data-go="offer-no" title="Let it go" aria-label="Let it go">${ICON.close}</button></span><span class="hw">${esc(offer.words)} · ends with its chat, ticked done</span></div>`,
  );
