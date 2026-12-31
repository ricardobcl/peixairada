// ---- PRs, a place (2026-12-22; a list of the chats' own since 2026-12-14): every PR that waits on you -------------
// The rows are the server's (server/prs/desk.mjs), each with whose turn it is, what there is to do and why, so a row, the
// rail's dot and the number by Your turn never disagree. Three tabs: yours, by what to do — reply, fix, review, merge —
// or by who waits (`prefs.prsBy`),
// someone else's, and your teams', read only while you look. What has had no news in two weeks is folded, and what you
// put away stands in a fold till something new comes. The list is one box with the keys: ↑↓ a row, ⏎ what it asks,
// E not now. A PR opens beside it (prs/pr.js), what you press there is prs/acts.js'.
const PP_TABS = { yours: 'Your turn', theirs: 'Their turn', teams: 'Your teams' };
const PP_THEIRS = { mine: 'Yours', others: 'Other people’s' };

const pp = {
  on: false,
  tab: 'yours',
  list: null, // the server's last answer: { v, at, reading, error, owners, rows }
  asking: false,
  again: false,
  lost: '', // why the board itself did not answer
  teams: null,
  teamsAsking: false,
  word: '',
  open: new Set(), // the folds open
  sel: null, // the open PR's address
  at: -1, // …where its row stands in the list, or stood till it left it: the keys and Next go on from there
  auto: false, // …opened by the place, not by you: the first there is, till GitHub was once read through
  read: false,
  row: null, // …its row as last seen: one that left the list is still open
  side: 'list', // the column a narrow window shows: `list` or `pr`
  view: 'about', // the open PR's: `about`, `diff`, `gh`, its page on GitHub (github.js), or `claude`, its chat (claude.js)
  looks: new Map(), // address → { data, at, asking, error }: the PR read whole
  diffs: new Map(), // address@commit → { diff } or { error }
  logs: new Map(), // address:job → a failing check's last lines
  words: new Map(), // `address|field` → what you are writing
  work: new Map(), // address → what you did to Claude's work so far: { key, drop, edit, event }
  busy: new Map(), // address → what is being done
  said: new Map(), // address → { text, back? } what came of it
  wrong: new Map(), // address → why it did not
  since: new Map(), // address → the commit you were reading when it moved, the oldest till you have done something on it
  moved: new Set(), // address: it moved in front of you, and the first yes to it is not taken (ppHeld)
  pushed: new Set(), // address: Claude's fix just pushed from here, which is no news
  sure: null, // { url, at }: the merge at its second press
  shows: new Set(), // address|part: what is folded out in a PR
};

// What you write on a PR and drop from Claude's work, over a reload (left-words.js): the newest forty of each.
const PP_LEFT = 'peixairada-prs-words';
const ppWere = leftWords(PP_LEFT);

for (const [name, text] of ppWere?.words || []) pp.words.set(name, text);

for (const [url, { drop, edit, ...work }] of ppWere?.work || []) {
  pp.work.set(url, { ...work, drop: new Set(drop), edit: new Set(edit) });
}

let ppKeepAt = 0;

function ppKeep() {
  clearTimeout(ppKeepAt);
  ppKeepAt = 0;
  const words = [...pp.words].slice(-40);

  const work = [...pp.work]
    .slice(-40)
    .map(([url, { drop, edit, ...more }]) => [url, { ...more, drop: [...drop], edit: [...edit] }]);

  leaveWords(PP_LEFT, words.length || work.length ? { words, work } : null);
}

const ppKeepSoon = () => (ppKeepAt ||= setTimeout(ppKeep, 400));

addEventListener('pagehide', ppKeep);
$('#prs').addEventListener('input', ppKeepSoon);

const prsOn = () => pp.on;
const ppShort = row => `${row.repo.split('/')[1] || row.repo}#${row.number}`;
const ppAtWork = row => ['work', 'line', 'out'].includes(row?.claude?.state); // `out`: in the outbox, it goes without you

/** Every row there is, the teams' last. */
const ppRows = () => [...(pp.list?.rows || []), ...(pp.teams?.rows || [])];
const ppRow = url => ppRows().find(row => row.url === url) || null;

/** The rows as what the list draws: a stack one unit, by its lowest layer with something to do (gpUnits). */
function ppUnits(rows) {
  const prs = rows.map(row => ({
    ...row,
    label: ppShort(row),
    step: { k: row.tab === 'yours' && !row.away ? row.group : row.group === 'draft' ? 'draft' : 'wait' },
  }));

  return gpUnits(prs).map(unit => ({ lead: unit.lead, rows: unit.prs }));
}

/** Your turn by who waits, a part each: whoever has waited longest first, and what only you can move at the end. */
function ppPeople(units) {
  const since = unit => unit.lead.at || unit.lead.updated;
  const sorted = [...units].sort((left, right) => since(left).localeCompare(since(right)));
  const logins = [...new Set(sorted.map(unit => unit.lead.who?.login || ''))];

  return logins
    .sort((left, right) => +!left - +!right) // stable: the rest stay as they waited
    .map(login => {
      const own = sorted.filter(unit => (unit.lead.who?.login || '') === login);
      const { who, avatar } = own[0].lead;

      return { key: `who:${login}`, name: login || 'You', who: who || { login: 'you', avatar }, units: own };
    });
}

/** The list's parts for the tab in front: heads with their units, then the folds.
 *  @returns {{ key: string, name: string, step?: string, who?: { login: string, avatar: string | null }, fold?: boolean, units: { lead: any, rows: any[] }[] }[]} */
function ppParts() {
  const rows = pp.list?.rows || [];
  const open = ppUnits(rows.filter(row => row.tab !== 'done'));
  const lead = unit => unit.lead;
  const yours = open.filter(unit => lead(unit).tab === 'yours');
  const byDone = (key, name, units) => ({ key, name, units, fold: true });

  if (pp.tab === 'yours') {
    const now = yours.filter(unit => !lead(unit).old && !lead(unit).away);

    return [
      ...(prefs.prsBy === 'person'
        ? ppPeople(now)
        : STEP_NEEDS.map(step => ({
            key: step,
            step,
            name: STEP_SAY[step],
            units: now.filter(unit => lead(unit).group === step),
          }))),
      byDone(
        'older',
        'No news in two weeks',
        yours.filter(unit => lead(unit).old && !lead(unit).away),
      ),
      byDone(
        'away',
        'Put away',
        yours.filter(unit => lead(unit).away),
      ),
    ];
  }

  if (pp.tab === 'theirs') {
    const theirs = open.filter(unit => lead(unit).tab === 'theirs');
    const group = name => theirs.filter(unit => lead(unit).group === name);

    return [
      ...Object.entries(PP_THEIRS).map(([key, name]) => ({
        key,
        name,
        units: group(key).filter(unit => !lead(unit).old),
      })),
      byDone('draft', 'Drafts', group('draft')),
      byDone(
        'quiet',
        'No news in two weeks',
        [...group('mine'), ...group('others')].filter(unit => lead(unit).old),
      ),
      byDone('done', 'Merged or closed in the last day', ppUnits(rows.filter(row => row.tab === 'done'))),
    ];
  }

  const teams = ppUnits(pp.teams?.rows || []);

  return [...new Set(teams.map(unit => lead(unit).repo))]
    .sort()
    .map(repo => ({ key: repo, name: repo.split('/')[1], units: teams.filter(unit => lead(unit).repo === repo) }));
}

/** The rows a word finds, in every tab: each word in its title, repo, number or who is on it. */
function ppFound() {
  const words = foldWord(pp.word).split(' ').filter(Boolean);

  return ppRows()
    .filter(row => {
      const text = foldText(
        [row.title, row.repo, ppShort(row), row.author, row.chat?.title].filter(Boolean).join('\n'),
      );

      return words.every(word => text.includes(word));
    })
    .map(row => ({ lead: { ...row, label: ppShort(row) }, rows: [row] }));
}

const ppFinding = () => !!foldWord(pp.word);
const ppCount = () => ppUnits((pp.list?.rows || []).filter(row => row.tab === 'yours')).filter(ppWaits).length;

/** Whether a unit is one of the number by Your turn: not old, not put away, no claude at it. */
const ppWaits = unit => !unit.lead.old && !unit.lead.away && !ppAtWork(unit.lead);

/** What a row's button does, in a word; none while there is nothing to press. */
function ppQuick(row) {
  if (row.tab === 'teams') return 'Review';
  if (row.tab !== 'yours' || row.away || ppAtWork(row)) return '';
  if (row.claude?.state === 'ready') return row.claude.kind === 'fix' ? 'Read it' : 'See it';
  if (row.claude?.state === 'ask') return 'Answer';
  if (row.claude?.state === 'failed') return 'See it';
  if (row.group === 'review') return /^changed/.test(row.why) ? 'See it' : 'Review';
  return STEP_SAY[row.group];
}

/** Whether E puts a row away. */
const ppPuts = row => row.tab === 'yours' && !row.away;

/** What a row is marked with: what there is to do, or `wait` for nothing of yours. */
const ppKind = row => (row.tab === 'yours' && !row.away ? row.group : row.tab === 'teams' ? 'review' : 'wait');

const ppMark = kind => `<i class="ppsq" data-s="${kind}">${stepIcon(kind) || '<b></b>'}</i>`;

function ppRowHtml(unit) {
  const { lead: row, rows } = unit;
  const sel = rows.some(one => one.url === pp.sel);
  const quick = ppQuick(row);
  const where = rows.length > 1 ? `${row.repo.split('/')[1]}, ${rows.length} in a stack` : ppShort(row);
  const why = rows.length > 1 && row.why ? `#${row.number}: ${row.why}` : row.why;

  const says =
    row.claude?.state === 'out'
      ? `<span class="pppill"><span>goes <span class="outgo" data-goes="${esc(row.claude.goes)}"></span></span></span>`
      : ppAtWork(row)
        ? `<span class="pppill"><i class="ppspin"></i>${row.claude.state === 'line' ? 'Claude starts soon' : row.claude.early ? 'being read' : 'Claude is on it'}</span>`
        : esc(why);

  return `<div class="pprow${sel ? ' sel' : ''}${quick ? ' does' : ''}" role="option" id="ppr-${esc(row.url.replace(/\W+/g, '-'))}" aria-selected="${sel}" data-url="${esc(row.url)}">${ppMark(ppKind(row))}<b>${ticks(esc(row.title))}</b><time data-at="${esc(row.at || row.updated)}"></time><small>${esc(where)}${says ? ` · ${says}` : ''}</small>${quick ? `<button type="button" class="btn ppquick" data-quick="${esc(row.url)}" tabindex="-1" aria-label="${esc(`${quick}: ${row.title}`)}">${quick}</button>` : ''}</div>`;
}

/** A group's head: what to do, or who waits, the latter picked as a row is where it has several. */
function ppHeadOf(part) {
  if (!part.who) return `<div class="ppgh"${part.step ? ` data-s="${part.step}"` : ''}>${esc(part.name)}</div>`;
  const who = part.key.slice('who:'.length);
  const face = ppFace({ by: part.who.login, avatar: part.who.avatar });

  if (!ppIsPile(part)) return `<div class="ppgh who">${face}${esc(part.name)}</div>`;
  const sel = ppPile.sel === who;

  return `<div class="ppgh who pile${sel ? ' sel' : ''}" role="option" id="ppw-${esc(who.replace(/\W+/g, '-'))}" aria-selected="${sel}" data-who="${esc(who)}">${face}${esc(part.name)} <span>${ppPileRows(part).length}</span></div>`;
}

const ppGroupHtml = part =>
  part.units.length
    ? `<div class="ppg" role="group" aria-label="${esc(part.name)}">${ppHeadOf(part)}${part.units.map(ppRowHtml).join('')}</div>`
    : '';

const PP_BY = { step: 'By step', person: 'By person' };

/** Your turn's two orders, over the list while there is something to put in order. */
const ppOrderHtml = () =>
  pp.tab === 'yours' && !pondOn() && !ppFinding() && ppParts().some(part => !part.fold && part.units.length)
    ? Object.entries(PP_BY)
        .map(
          ([key, name]) =>
            `<button type="button" data-order="${key}" aria-pressed="${(prefs.prsBy === 'person') === (key === 'person')}">${name}</button>`,
        )
        .join('')
    : '';

/** The list in its other order: the same PR open, its row in sight. */
function ppOrderBy(by) {
  if (prefs.prsBy === by) return;
  prefs.prsBy = by;
  savePrefs();
  used('press:prOrder');
  ppPile.sel = null;
  ppSettle();
  ppDraw();
  document.querySelector('#pplist .sel')?.scrollIntoView({ block: 'nearest' });
}

function ppFoldHtml(part) {
  if (!part.units.length) return '';
  const open = pp.open.has(part.key);

  return `<div class="ppg fold"><button type="button" class="ppfold" data-fold="${part.key}" tabindex="-1" aria-expanded="${open}"><span class="chev" aria-hidden="true">›</span>${esc(part.name)}: ${part.units.length}</button>${open ? part.units.map(ppRowHtml).join('') : ''}</div>`;
}

const ppBones = `<div class="ppbones" role="status" aria-label="Reading GitHub">${[80, 64, 72, 58, 76]
  .map(width => `<div><i style="width:${width}%"></i><i style="width:${width - 26}%"></i></div>`)
  .join('')}</div>`;

/** Whether nothing is known yet, and it is on its way. */
const ppFirst = () => !pp.list?.rows.length && !pp.list?.at && !pp.list?.error && !pp.lost;

function ppListHtml() {
  const swims = pondOn() ? pondUnits() : [];

  if (swims.length) return ppGroupHtml({ name: 'In the pond, the newest first', units: swims });

  if (ppFinding()) {
    const units = ppFound();

    return units.length
      ? ppGroupHtml({ name: 'Found', units })
      : '<p class="ppnone">No PR here has that in its title, repo or author.</p>';
  }

  if (pp.tab === 'teams') {
    if (!pp.teams) return ppBones;

    if (!pp.teams.rows.length) {
      return `<p class="ppnone">${pp.teams.error ? 'Not read.' : 'Nobody asked your teams for a review.'}</p>`;
    }

    return (
      ppParts().map(ppGroupHtml).join('') +
      (pp.teams.more
        ? `<button type="button" class="ppfold" data-out="${esc(pp.teams.all)}" tabindex="-1">The other ${pp.teams.more.toLocaleString('en')} on GitHub ↗</button>`
        : '')
    );
  }

  if (ppFirst()) return ppBones;
  const parts = ppParts();
  const html = parts.map(part => (part.fold ? ppFoldHtml(part) : ppGroupHtml(part))).join('');

  if (html) return html;
  return pp.tab === 'yours' ? '' : '<p class="ppnone">None.</p>';
}

const ppClock = at => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** How the read went, over both columns: only when it did not go. */
function ppWarnHtml() {
  const teams = pp.tab === 'teams' && !ppFinding() ? pp.teams?.error : '';
  const why = pp.lost || teams || pp.list?.error;

  if (!why) return '';
  const at = teams ? pp.teams.at : pp.list?.at;
  const then = at ? ` This is how things were at ${ppClock(at)}.` : '';

  const said = pp.lost
    ? 'The board did not answer'
    : /^(?:GitHub|gh)\b/.test(why)
      ? why
      : `GitHub was not read: ${why}`;

  return `<div class="ppwarn" role="alert"><span>${esc(said.replace(/\.$/, ''))}.${then}</span><button type="button" class="btn" data-again${pp.list?.reading ? ' disabled' : ''}>Try again</button></div>`;
}

function ppFootHtml() {
  const teams = pp.tab === 'teams';
  const from = teams ? pp.teams : pp.list;
  const reading = pp.asking || pp.list?.reading || (teams && pp.teamsAsking);

  const now =
    Date.now() - from?.at < 60_000
      ? 'just now'
      : `<time data-at="${new Date(from?.at || 0).toISOString()}"></time> ago`;

  const says = reading
    ? 'Reading GitHub…'
    : !from?.at
      ? 'Read GitHub ↻'
      : from.error
        ? `Read at ${ppClock(from.at)} ↻`
        : `Read ${now} ↻`;

  const row = ppRow(pp.sel);

  const pile = ppPile.sel != null;

  const keys = [
    (pp.sel || pile) && '<kbd>↑</kbd><kbd>↓</kbd> move', // nothing open has nothing to do
    pile && '<kbd>⏎</kbd> go through them',
    row && (ppQuick(row) || ppNext(row)) && '<kbd>⏎</kbd> do it',
    row && ppPuts(row) && '<kbd>E</kbd> not now',
  ]
    .filter(Boolean)
    .join(' ');

  return `<span class="ppkeys" aria-hidden="true">${keys}</span><button type="button" data-again${reading ? ' disabled' : ''} title="Read GitHub again">${says}</button>`;
}

const ppTabsHtml = () =>
  Object.entries(PP_TABS)
    .map(([key, name]) => {
      const count = key === 'yours' ? ppCount() : 0;

      return `<button type="button" role="tab" data-tab="${key}" aria-selected="${key === pp.tab && !ppFinding()}">${name}${count ? ` <b class="n">${count}</b>` : ''}</button>`;
    })
    .join('');

/** What the keys stop at, by its address, a head by `who:` and its login. */
const ppStop = el => el && (el.dataset.url || `who:${el.dataset.who}`);

/** The stops as drawn. */
const ppOrder = () =>
  [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#pplist :is(.pprow, .pile)'))].map(ppStop);

/** One of them, opened. */
const ppTake = (stop, how) =>
  stop.startsWith('who:') ? ppPilePick(stop.slice('who:'.length), how) : ppPick(stop, how);

function ppDrawList() {
  const list = $('#pplist');

  setHtml($('#pptabs'), ppTabsHtml());
  setHtml($('#ppwarn'), ppWarnHtml());
  setHtml($('#pporder'), ppOrderHtml());
  setHtml(list, ppListHtml());
  pondDraw();
  setHtml($('#ppfootl'), ppFootHtml());
  const sel = list.querySelector('.sel');

  if (sel && !pp.said.has(pp.sel)) pp.at = ppOrder().indexOf(ppStop(sel)); // done with, it may be in a fold now

  if (sel) list.setAttribute('aria-activedescendant', sel.id);
  else list.removeAttribute('aria-activedescendant');
  fillAges($('#prs'));
}

const ppTime = at => new Date(at || 0).getTime();

function ppDraw() {
  ppKeepSoon(); // a press may have changed them
  if (!pp.on) return;
  const row = ppRow(pp.sel);
  const said = pp.said.get(pp.sel);

  if (row) pp.row = row;

  // your turn again after it was theirs, or by a move newer than your press: what was said of that press is over
  if (said && row?.tab !== 'yours') said.left = true;
  else if (said && (said.left || (/^(?:reply|review)$/.test(row.group) && ppTime(row.at) > said.was))) {
    pp.said.delete(pp.sel);
  }

  if (!row && !pp.row && ppPile.sel == null) pp.side = 'list'; // nothing open: a narrow window has the list
  ppDrawList();
  ppDrawPr();
  $('#prs').dataset.side = pp.side;
  $('#prs').classList.toggle('bare', !row && !ppFinding() && !ppFirst() && !document.querySelector('#pplist .pprow'));
}

/** The rows read again off the board; `read` what it is to ask GitHub first: `open` when old, `now` whatever its age. */
async function ppLoad(read = '') {
  if (pp.asking) {
    pp.again = true;
    return;
  }

  pp.asking = true;

  try {
    pp.list = await api('GET', `/api/prs/desk${read ? `?read=${read}` : ''}`);
    pp.lost = '';
  } catch (error) {
    pp.lost = error.message;
  }

  pp.asking = false;
  ppSettle();
  ppDraw();
  homeSoon();
  sitDraw();

  if (pp.again) {
    pp.again = false;
    void ppLoad();
  }
}

/** With nothing open and room for it, the tab's first is; an open one whose row moved is read again. */
function ppSettle() {
  if (!pp.on) return;

  // it left every list, and you had nothing begun on it: it is let go
  if (pp.sel && pp.list?.at && !ppRow(pp.sel) && !pp.said.has(pp.sel)) {
    if ([...pp.words].some(([name, text]) => name.startsWith(`${pp.sel}|`) && text.trim())) {
      pp.row = { ...pp.row, tab: 'theirs', group: 'others', why: 'it no longer waits on you' };
    } else pp.sel = pp.row = null;
  }

  if (ppPile.sel != null) {
    if (ppPart(ppPile.sel)) return;
    ppPile.sel = null; // one of it is left, or none
  }

  const first = ppParts().find(part => !part.fold && part.units.length)?.units[0]?.lead;

  const early = pp.auto && !pp.read && first?.url !== pp.sel;

  if (pp.list?.at && !pp.list.reading) pp.read = true;

  if ((!pp.sel || early) && first && !ppFinding() && ppWide()) {
    ppPick(first.url, { show: false });
    pp.auto = true;
  } else if (pp.sel) ppFresh(pp.sel);
}

/** Whether both columns show. */
const ppWide = () => $('#prs').clientWidth >= 720;

/** Another tab in front, its first PR beside it. */
function ppTab(tab) {
  pp.tab = tab;
  pp.word = '';
  $('#ppq').value = '';
  pp.sel = pp.row = pp.sure = ppPile.sel = ppPile.walk = null;
  pp.at = -1;
  if (tab === 'teams') void ppTeams();
  ppSettle();
  ppDraw();
  $('#pplist').scrollTop = 0;
  $('#pplist').focus({ preventScroll: true });
}

async function ppTeams(now = false) {
  if (pp.teamsAsking) return;
  pp.teamsAsking = true;
  ppDraw();

  try {
    pp.teams = await api('GET', `/api/prs/teams${now ? '?read=now' : ''}`);
  } catch (error) {
    pp.teams = { rows: [], at: 0, more: 0, ...pp.teams, error: error.message };
  }

  pp.teamsAsking = false;
  ppSettle();
  ppDraw();
}

/** The stream's news of it (sse.js): the rail's dot at once, the rows when the place is open. */
function deskNews(desk) {
  const was = state.desk;

  state.desk = desk;
  drawSides();

  if (!pp.on) {
    homeSoon();
    if (sitOn()) sitRows();
    return;
  }

  if (desk.v !== pp.list?.v || desk.reading !== was?.reading || desk.error !== was?.error || desk.at !== was?.at) {
    void ppLoad();
  }
}

// ---- the place -------------------------------------------------------------------------------------------------------
function ppOpen() {
  if (pp.on) return;
  placeShut('prs'); // one place at a time
  pp.on = true;
  pp.side = 'list';
  ppc.from = state.current;
  if (!ppRow(pp.sel)) pp.sel = pp.row = null;
  pp.said.clear();
  pp.at = -1;
  $('#main').classList.add('prs');
  $('#prs').hidden = false;
  emit('place:changed');
  ppDraw();
  void ppLoad('open');
  if (pp.tab === 'teams') void ppTeams();
  repostPane(); // the chat's pages go: its column is the place's now
  $('#pplist').focus({ preventScroll: true });
}

function ppClose() {
  if (!pp.on) return;
  pp.on = false;
  pp.sure = null;
  $('#main').classList.remove('prs');
  $('#prs').hidden = true;
  ppWebDraw(); // GitHub's page goes with it, and comes back with it
  ppcDraw(); // its chat too
  emit('place:changed');
  ppcBack();
  const session = state.sessions.get(state.current);

  if (session) {
    drawn.head = null;
    renderHead(session);
    syncTerm(session);
  } else repostPane();
}

/** ⌥⌘Y: the PRs, or back where you were. */
function prsToggle() {
  if (pp.on) ppClose();
  else ppOpen();

  return true;
}

/** PRs open on one PR: from a notification, or a chat Claude reviewed it in. */
function ppGo(url) {
  ppOpen();
  const row = ppRow(url);

  if (row) pp.tab = row.tab === 'done' ? 'theirs' : row.tab;
  ppPick(url);
}

/** …by the thing Claude works on there, as a notification names it (server/loops/goals/desk.mjs). */
async function ppGoItem(item) {
  ppOpen();
  await ppLoad();
  const row = ppRows().find(one => one.claude?.item === item);

  if (row) ppGo(row.url);
}

/** The keys to the box that finds a PR. */
function ppSeek() {
  $('#ppq').focus();
  $('#ppq').select();
}

/** Whether a loop is the PRs place's own: what it did is read here, not in Loops. */
const ppLoop = id => /^prs-(?:review|fix)$/.test(id || '');

/** Esc: the merge not wanted, the word, the PR in a narrow window, GitHub's page, its chat — then the place. */
function ppBack() {
  if (ppcMode() === 'side' && ppc.keys) return ppShut();
  if (pp.sure) pp.sure = null;
  else if (pp.word) {
    pp.word = '';
    $('#ppq').value = '';
  } else if (pp.side === 'pr' && !ppWide()) {
    pp.side = 'list';
    $('#pplist').focus({ preventScroll: true });
  } else return ppShut();

  ppDraw();
  return true;
}

// a chat opened from elsewhere: not the one beside a PR, nor the one you came from, its words here only now
hear('chat:opened', id => pp.on && id !== (ppc.opened ?? ppc.from) && ppClose());

place({
  id: 'prs',
  area: 'main',
  on: prsOn,
  open: ppOpen,
  shut: ppClose,
  back: ppBack,
  pages: PP_PAGES,
  chat: PP_CHAT,
  hot: ppcHot,

  // a dot and no number: Your turn has it
  mark: () =>
    state.desk?.waits ? { n: null, asks: false, tip: 'PRs — something waits on you on GitHub · ⌥⌘Y' } : null,

  find: {
    id: 'prs',

    own: ppSeek,
  },
  rail: {
    tip: 'PRs — what waits on you on GitHub, and what you wait for · ⌥⌘Y',
    icon: '<circle cx="4.500" cy="3.750" r="1.750"/><circle cx="4.500" cy="12.250" r="1.750"/><circle cx="11.500" cy="12.250" r="1.750"/><path d="M4.500 5.500v5M11.500 10.500V7a2 2 0 0 0-2-2H7.500M9 3.200 7.300 5 9 6.800"/>',
    code: 'KeyY',
    mods: 'altcmd',
  },
});
