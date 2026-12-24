// ---- Loops (2026-12-14): every loop on this Mac, in the list's place; a loop's page in the chat's ------------------
// ⌥⌘Z, the rail's circling arrow, the launcher. The list column holds the board's own loops — each with its trigger in
// words, when it runs next, its last fourteen runs and a switch —; the chat column the open loop's page (loop-page.js):
// what it does, its runs, and what each found. The server keeps them (server/loops/), and says them on every change
// (the stream's `loops`). Anything that goes to a chat or another place closes it, and the chat open before is where it
// was, as Skills does.
const lp = {
  on: false,
  data: null, // the server's loopsSummary: { loops, rules, usage, recipes, open, tries }
  sel: null, // the open loop's id
  run: null, // the run picked on its page
  runs: new Map(), // a run's detail, by id: { run, out }
  view: null, // what the picked run shows below it: 'transcript' | 'diff' | null
  views: new Map(), // a run's transcript or diff as fetched: `${id}:${view}` → html
  runsOf: new Map(), // a loop's runs as last fetched, oldest first, by its id
  delArmed: null, // the loop whose Delete was pressed once
  compose: null, // the composer, while it has the page: { id: the loop edited or null, draft, tried: a run's id }
  // the goal loops' (goals.js, goal-box.js)
  box: null, // the box a loop is said in, while it has the page
  boxKept: null, // …and what you had typed in it, while you look elsewhere
  open: new Set(), // what is unfolded: a thing's id, `<id>:diff`, `<id>:more`, `<id>:dropped`, `:done` (a state's rest)
  rounds: new Map(), // a thing's rounds as last fetched, by its id
  drafts: new Map(), // what you are writing to each: its question's points as you left them, your words
  acting: new Map(), // an answer on its way: a thing's id → the choice
  wrong: new Map(), // what came back wrong of one
  noteEdit: null, // the note being changed
  noteDrafts: new Map(),
  // the pages opened beside them, in the app (lpOpenPage)
  pages: [], // { key: `lp:<url>`, label }, in the order opened
  page: null, // the one in front, or null: the loop's own page
};

/** Whether Loops has the columns: read off the page, as skillsOn is. */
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
  })[loop.land] || loop.land;

const LP_WHY = { clock: 'on time', late: 'late', hand: 'by hand', event: 'on its event', try: 'tried once' };

const LP_LANDED = {
  home: 'on Home',
  ask: 'waits on you',
  card: 'a card',
  quiet: 'its history',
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
      setHtml($('#lplist'), `<p class="lpempty">Could not read the loops: ${esc(error.message)}</p>`);
    }
  }
}

/** A row's strip: its last runs, oldest first — green found something, red failed, grey found nothing. */
const lpStrip = loop =>
  loop.strip.length
    ? `<span class="lpstrip" aria-label="${esc(`its last ${loop.strip.length} runs: ${loop.strip.filter(run => run.found).length} found something, ${loop.strip.filter(run => run.ok === false).length} failed`)}">${loop.strip
        .map(
          run =>
            `<i class="${run.ok === null ? 'run' : !run.ok ? 'fail' : run.found ? 'found' : ''}" title="${esc(`${dayOf(run.at)} ${new Date(run.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} — ${run.ok === null ? 'running' : !run.ok ? 'failed' : run.found ? 'found something' : 'found nothing'}${run.late ? ', late' : ''}`)}"></i>`,
        )
        .join('')}</span>`
    : '';

/** When a loop runs next: in minutes or hours within a day (a live count), else its weekday and time. */
const lpNext = iso =>
  Date.parse(iso) - Date.now() < 86_400_000
    ? `<span data-in="${esc(iso)}"></span>`
    : esc(
        `${WEEKDAYS[new Date(iso).getDay()]} ${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`,
      );

/** What a loop's row says under its name: its trigger, then what stands — running, held, holding, or its next run —,
 *  and where its last run landed. */
function lpMeta(loop) {
  const bits = [
    `<span title="${esc(loop.when.cron ? `cron ${loop.when.cron}` : 'on its event')}">${esc(loop.words)}</span>`,
  ];

  if (!loop.on) bits.push('off');
  else if (loop.running) bits.push('<b class="lprunning">running now</b>');
  else if (loop.held) bits.push('<b class="warn">held after two failures</b>');
  else if (loop.holding) bits.push(`<span class="warn">${esc(loop.holding.said)}</span>`);
  else if (loop.next) bits.push(`next ${lpNext(loop.next)}`);

  if (loop.last?.end && loop.last.landed) {
    bits.push(`${esc(LP_LANDED[loop.last.landed] || loop.last.landed)} <time data-at="${esc(loop.last.end)}"></time>`);
  }

  return bits.join(' · ');
}

function lpRowHtml(loop) {
  const waits = lpWaiting().some(run => run.loop === loop.id);

  return `<div class="lprow${loop.id === lp.sel ? ' sel' : ''}${loop.on ? '' : ' off'}" role="option" aria-selected="${loop.id === lp.sel}" data-id="${esc(loop.id)}"><span class="lpg">${lpGlyph(loop)}</span><span class="lpn">${esc(loop.name)}${waits ? '<i class="lpdot" title="A run waits on you" aria-label="a run waits on you"></i>' : ''}</span><span class="lpr">${lpStrip(loop)}<input type="checkbox" class="sw" role="switch" data-switch="${esc(loop.id)}"${loop.on ? ' checked' : ''} aria-label="${esc(`${loop.name} on`)}" title="${loop.on ? 'On — click to turn it off' : 'Off — click to turn it on'}"></span><span class="lpm">${lpMeta(loop)}</span></div>`;
}

/** The chats' own loops: a wake-up or a cron of each chat running here — Keep it lifts it into the board's before
 *  the chat ends —, and its monitors, which only end with it. */
function lpChatRows() {
  const rows = [];

  for (const session of [...state.sessions.values()].filter(visible).sort(byWord)) {
    const where = `in “${esc(session.title || 'a chat')}”`;

    if (session.wake) {
      const cron = session.wake.cron;

      rows.push(
        `<div class="lprow chat" data-chat="${esc(session.id)}" title="${esc(`${session.wake.what || ''}${cron ? `\ncron ${cron}` : ''}\nIt ends with its chat — Keep it runs it as the board's`)}"><span class="lpg">${LP_GLYPH.loop}</span><span class="lpn">${esc(session.wake.what || (cron ? 'its cron' : 'its /loop'))}</span><span class="lpr"><button type="button" class="lpkeep" data-keep="${esc(session.id)}">Keep it</button></span><span class="lpm">${cron ? `<code>${esc(cron)}</code>` : '/loop'} · ${where} · wakes <span data-in="${esc(session.wake.at)}"></span></span></div>`,
      );
    }

    for (const task of (session.tasks || []).filter(one => one.kind === 'monitor')) {
      rows.push(
        `<div class="lprow chat" data-chat="${esc(session.id)}" title="${esc(taskLine(task))}"><span class="lpg">${ICON.watch}</span><span class="lpn">${esc(task.what || 'a monitor')}</span><span class="lpr"></span><span class="lpm">monitor · ${where}${task.events ? ` · ${task.events} event${task.events === 1 ? '' : 's'}` : ''}</span></div>`,
      );
    }
  }

  return rows;
}

function lpListHtml() {
  if (!lp.data) return '<p class="lpempty">Reading the loops…</p>';
  const finding = narrowing('loops'); // ⌘F's word (2026-12-21, find/narrow.js): the rows it is in, no empty group

  const loops = lp.data.loops.filter(
    loop => !isGoal(loop) && narrowed('loops', loop.name, loop.words, loop.prompt, loop.cwd),
  );

  const chats = lpChatRows().filter(row => narrowed('loops', bareText(row)));

  if (finding && !loops.length) {
    return (
      lgListHtml() + (chats.length ? `<div class="lpg-h"><span>In chats</span></div>${chats.join('')}` : '') ||
      '<p class="lpempty">No loop matches: by its name, what it does, its folder or its chat.</p>'
    );
  }

  return `${lgListHtml()}<div class="lpg-h"><span>On a clock</span><span class="n">${loops.length}</span></div>${
    loops.length
      ? loops.map(lpRowHtml).join('')
      : '<p class="lpnone">None. <button type="button" class="sklink" data-act="by-hand">Make one</button></p>'
  }${chats.length ? `<div class="lpg-h"><span>In chats · they end with them</span><span class="n">${chats.length}</span></div>${chats.join('')}` : ''}`;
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

  if (rules.paused) {
    return '<p class="lphd-hold">Every loop is paused. <button type="button" class="sklink" data-act="unpause">Resume them</button></p>';
  }

  const usage = lp.data.loops.find(loop => loop.holding?.why === 'usage')?.holding;

  return usage
    ? `<p class="lphd-hold">Holding the loops that run a claude: ${esc(usage.said)}${usage.until ? `, till <span data-in="${esc(usage.until)}"></span>` : ''}.</p>`
    : '';
}

/** The list, its head and the page: drawn as the data and the selection say, only what changed. */
function lpDraw() {
  if (!lp.on) return;
  setHtml($('#lphd .n'), lp.data ? String(lp.data.loops.length) : '');
  $('#lpPause').textContent = lp.data?.rules?.paused ? 'Resume all' : 'Pause all';
  $('#lpPause').setAttribute('aria-pressed', String(!!lp.data?.rules?.paused));
  setHtml($('#lphold'), lpHoldHtml());
  setHtml($('#lplist'), lpListHtml());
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

  const own = `<button type="button" class="ptab${front ? '' : ' on'}" role="tab" aria-selected="${!front}" data-lptab="" title="${front ? 'Back to the loop’s page · esc' : 'The loop’s page'}">${LP_GLYPH.loop}${esc(loop?.name || 'Everything under way')}</button>`;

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
  lp.sel = sel || LG_ALL; // what is under way, over every loop (goals.js)
  lp.page = null; // the loop's own page first; its pages are on their tabs
  $('#main').classList.add('loops');
  $('#loops').hidden = $('#lpcol').hidden = false;
  emit('place:changed');
  lpDraw();
  lpLoad();
  repostPane(); // the chat's pages go: its column is the loop's now
  $('#lplist').focus({ preventScroll: true }); // ↑↓ walk the rows, esc leaves
}

function lpClose() {
  if (!lp.on) return;
  lp.on = false;
  $('#main').classList.remove('loops');
  $('#loops').hidden = $('#lpcol').hidden = true;
  emit('place:changed');
  const session = state.sessions.get(state.current);

  if (session) {
    drawn.head = null;
    renderHead(session);
    syncTerm(session);
  } else repostPane();
}

/** ⌥⌘Z: Loops, or back where you were. */
function loopsToggle() {
  if (lp.on) lpClose();
  else lpOpen();
  return true;
}

/** Loops open on one loop, and one of its runs. */
function loopsAt(loopId, runId = null) {
  lgBoxAside();
  lp.compose = null;
  lp.sel = loopId;
  lp.run = runId;
  lp.view = null;
  lp.page = null;
  if (!lp.on) lpOpen(loopId);
  else lpDraw();
  $(`#lplist .lprow[data-id="${CSS.escape(loopId)}"]`)?.scrollIntoView({ block: 'nearest' });
}

function lpSelect(id) {
  if (id !== lp.sel) {
    lp.run = null;
    lp.view = null;
  }

  lp.sel = id;
  lp.page = null; // a loop picked is its page, in front
  lgBoxAside();
  lpDraw();
}

/** A loop's own change: on or off, by its switch. */
async function lpSwitch(id, on, el) {
  try {
    await api('PUT', `/api/loops/${encodeURIComponent(id)}`, { on });
  } catch (error) {
    note(el, `Not changed: ${error.message}`, true);
    lpLoad();
  }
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
  if (!lp.on) return;
  setHtml($('#lplist'), lpListHtml());
  fillAges($('#lplist'));
  findDrawn('loops');
});

/** Esc in Loops: a page in front goes first, then the composer, then a goal's box; nothing left, Loops goes. */
function lpBack() {
  if (lp.page) lpShowPage(null);
  else if (lp.compose) {
    lp.compose = null;
    $('#lppage')._drawn = null;
    lpPageDraw();
  } else if (lp.box) lgBoxClose();
  else return false;
  return true;
}

/** Loops' dot: a run waits on you, or a loop asks (2026-12-14). */
function lpMark() {
  const waiting = lpWaiting().length + lgAsking().length;

  return waiting
    ? { n: null, asks: false, tip: `Loops — ${waiting === 1 ? 'one waits' : `${waiting} wait`} on you · ⌥⌘Z` }
    : null;
}

place({
  id: 'loops',
  area: 'main',
  on: loopsOn,
  shut: lpClose,
  back: lpBack,
  mark: lpMark,
  find: LOOPS_FIND,
  rail: {
    tip: 'Loops — every loop on this Mac, the board’s and the chats’ own · ⌥⌘Z',
    icon: '<path d="M13 8a5 5 0 1 1-1.500-3.600"/><path d="M13 2.500v2.800h-2.800"/>',
    code: 'KeyZ',
    mods: 'altcmd',
  },
});

$('#loops').addEventListener('click', event => {
  const toggle = event.target.closest('[data-switch]');

  if (toggle) return lpSwitch(toggle.dataset.switch, toggle.checked, toggle);
  const keep = event.target.closest('[data-keep]');

  if (keep) return lpKeep(keep.dataset.keep, keep);
  const row = event.target.closest('.lprow[data-id]');

  if (row) return lpSelect(row.dataset.id);
  const chat = event.target.closest('.lprow[data-chat]');

  if (chat) return openSession(chat.dataset.chat, { locate: true });
  const act = event.target.closest('[data-act]')?.dataset.act;

  if (act === 'unpause' || event.target.closest('#lpPause')) return lpPauseAll(event.target);
  if (act === 'by-hand') return lpCompose(null);

  if (event.target.closest('#lpFind')) {
    if (find.on && find.kind === LOOPS_FIND) return findShut();
    return findOpen(LOOPS_FIND);
  }

  if (act === 'new' || event.target.closest('#lpNew')) return lgBox();
});

// ↑↓ walk the rows and open each; esc leaves
$('#loops').addEventListener('keydown', event => {
  const rows = [...document.querySelectorAll('#lplist .lprow[data-id]')];
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

  if (step && rows.length) {
    event.preventDefault();
    const at = rows.findIndex(row => row.dataset.id === lp.sel);
    const next = rows[at < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + step))];

    lpSelect(next.dataset.id);
    $(`#lplist .lprow[data-id="${CSS.escape(next.dataset.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  }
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
  $('#lrPause').checked = !!rules.paused;
  $('#lrLine').value = rules.usageLine == null ? '' : String(rules.usageLine);
  $('#lrQuiet').checked = !!rules.quiet;
  $('#lrFrom').value = rules.quiet?.from || '22:00';
  $('#lrTo').value = rules.quiet?.to || '08:00';
  $('#lrFrom').disabled = $('#lrTo').disabled = !rules.quiet;
  $('#lrCap').value = rules.perDay == null ? '' : String(rules.perDay);
  lkDraw();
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

// …and the chats that wait (2026-12-23): the setup's `auto.looks`
function lkDraw() {
  const { looks, early, paste } = state.config.auto;

  $('#lkOn').checked = looks.on;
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
    renderWait(state.sessions.get(state.current));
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
