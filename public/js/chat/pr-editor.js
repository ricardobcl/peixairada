// ---- the editor at a PR's branch (2026-10-13) ------------------------------------------------------------------------
// The folder that has the branch, else a worktree of its own inside the repo (POST /api/worktrees: found, or made),
// or the PR's head detached for review only — opened in the in-app editor (2026-10-21; Zed's window when it was the
// pick, before): VS Code Web on a tab of the chat named `<repo> @ <branch>`, or vim there; the external editor a row
// of its own. Switching the chat's own folder is offered last, typed into its zsh unrun, and
// only when nothing else works there (GET …/switch says why not).
const repoName = checkout => (checkout?.main || '').split('/').pop();

async function editorMenu(session, url, at) {
  const pr = (session.prs || []).find(candidate => candidate.url === url);
  const refs = pr?.refs;

  if (!pr || !refs) return;

  const checkout = await wtNow(session.cwd);
  const where = whereOf(session, pr);
  const name = repoName(checkout);
  const branch = refs.head;

  const guard =
    refs.fork || where?.k === 'here'
      ? null
      : await api('GET', `/api/sessions/${session.id}/switch?branch=${encodeURIComponent(branch)}`).catch(error => ({
          ok: false,
          why: [error.message],
        }));

  const inEd = `in ${inEdName()}`;
  const tree = where?.path && checkout?.worktrees.find(candidate => candidate.path === where.path);

  const rows = [];

  if (where?.k === 'here') {
    rows.push({
      t: `Open this folder ${inEd}`,
      sub: `it is on ${branch}`,
      fn: () => openEditorAt(session, where.path, null, at),
    });
  } else if (where?.k === 'wt') {
    rows.push({
      t: `Open ${where.t} ${inEd}`,
      sub: `${treeName(checkout, where.path)} · on ${branch}`,
      fn: () => openEditorAt(session, where.path, `${name} @ ${branch}`, at),
    });
  } else if (!refs.fork) {
    rows.push({
      t: `A worktree for it, ${inEd}`,
      sub: `${name}/.claude/worktrees/${branch.replace(/[^\w.-]+/g, '-')} · on ${branch}, tracking origin`,
      fn: () => worktreeFor(session, { pr: url }, `${name} @ ${branch}`, at),
    });
  }

  if (where?.path) {
    rows.push({
      t: `…or in ${editor().name}, its own window`,
      sub: 'the external editor — outside the board',
      fn: () => (zedMissing() ? zedNote(at) : openExternal(fileUrl(where.path))),
    });
  } // 2026-10-21: Zed picked was Editor ▾'s before

  rows.push({
    t: refs.fork ? `Review it, detached, ${inEd}` : 'Review only, detached',
    sub: `at ${refs.headOid ? refs.headOid.slice(0, 7) : 'its head'} — nothing to commit to; removed once the PR is merged or closed and nothing is in it`,
    fn: () => worktreeFor(session, { pr: url, detach: true }, `${name} @ #${pr.number}`, at),
  });

  if (tree?.modules === 'differ') {
    rows.push({
      t: 'npm ci there…',
      sub: `its lockfile differs — typed into the ${shName()}, not run`,
      fn: () => typeInShell(session, `cd ${shellWord(tree.path)} && npm ci`, at),
    });
  }

  if (guard) {
    rows.push(
      { hr: true },
      {
        t: `Switch this folder to ${branch}…`,
        off: !guard.ok,
        sub: guard.ok
          ? `git switch ${shArg(branch)} typed into its ${shName()}, not run`
          : `not offered: ${guard.why.join(' · ')}`,
        fn: () => typeInShell(session, `git switch ${shArg(branch)}`, at),
      },
    );
  } else if (refs.fork) {
    rows.push({ hr: true }, { t: 'Switch this folder…', off: true, sub: 'not offered: a fork’s branch' });
  }

  const rc = at.getBoundingClientRect();

  ctxShow(rows, rc.right - 360, rc.bottom + 4, 'editor');
}

/** A tree's path said from its repo — widgets/.claude/worktrees/x —, else its last two folders. */
const treeName = (checkout, path) =>
  checkout?.main && path.startsWith(`${checkout.main}/`)
    ? repoName(checkout) + path.slice(checkout.main.length)
    : path.split('/').slice(-2).join('/');

/** That a branch here is not what the PR is now, by its editor button, or the header once another chat is up. */
async function treeBehind(session, url, words) {
  await wtNow(session.cwd); // the button is back with its row's tree
  const here = state.current === session.id;

  if (here) renderHead(state.sessions.get(session.id));
  const button = here && $(`#prlist .pract[data-pract="editor"][data-url="${CSS.escape(url)}"]`);

  note(button || $('#shead'), words, true);
}

/** A PR's branch in the editor, its worktree found or made first: the tab waits for both. */
async function worktreeFor(session, ask, label, at) {
  const find = async () => {
    const tree = await api('POST', '/api/worktrees', { cwd: session.cwd, ...ask });

    wtData.delete(session.cwd);
    renderHead(state.sessions.get(session.id)); // where its branch lives, again
    if (tree.behind) treeBehind(session, ask.pr, tree.behind);
    return tree;
  };

  if (inApp && !onVim()) return openEditorOn(session, label, 'Finding its worktree', find);
  note(at, 'Finding its tree…');
  let tree;

  try {
    tree = await find();
  } catch (error) {
    return note(at, error.message, true);
  }

  document.querySelectorAll('.note').forEach(element => element.remove()); // found: "finding" is over
  openEditorAt(session, tree.path, tree.here ? null : label, at);
}

/** A folder in the in-app editor: vim on a tab of the chat, or VS Code Web on one — the chat's own folder its usual
 *  tab, any other one of its own, named by `label`. In a browser, a window. */
async function openEditorAt(session, path, label, at) {
  if (onVim()) return openVim(session, path, at);
  if (inApp) return openEditorOn(session, path === session.cwd ? null : label, null, () => ({ path }), path);
  let data;

  try {
    data = await api('POST', '/api/vscode-web');
  } catch (error) {
    return note(at, `VS Code Web did not start: ${error.message}`, true);
  }

  openExternal(vswebAt(data, path), { ide: true, s: session, folder: path });
}

/** VS Code Web on a tab of the chat, there at once: `find` says the folder, and the server starts it if it is not up. */
function openEditorOn(session, label, first, find, path = '') {
  const have = path && editorTab(session, path);

  if (have) {
    setTab(session, have);
    if (state.current === session.id) syncTerm(session);
    if (editorAsleep(have)) return; // looked at, it asks for itself
  }

  const start = async say => {
    const tree = await find();

    if (first) say('Starting VS Code Web');
    const url = vswebAt(await api('POST', '/api/vscode-web'), tree.path);

    used(useKind(url, true));
    if (label && !tree.here && tree.path !== session.cwd) ideLabels.set(url, label);
    return { key: `ide:${url}`, put: now => editorPut(now, url, tree.path) };
  };

  // on a tab already: only asked whether it still answers there, and moved to where it does
  if (have) {
    return start().then(
      made => {
        const now = state.sessions.get(session.id);

        if (!now || made.key === have) return;
        made.put(now);
        tabBecomes(now, have, made.key);
        if (state.current === now.id) syncTerm(now);
      },
      error => note($('#shead'), `VS Code Web did not start: ${error.message}`, true),
    );
  }

  return openWaiting(
    session,
    {
      once: `ide:${path || label}`,
      label: label || 'VS Code',
      icon: ICON.vscode,
      say: first || 'Starting VS Code Web',
      fails: 'VS Code Web did not start',
    },
    start,
  );
}

// An editor's tab kept while the app was quit (tabs-reload.js) has no address, since that one lets its holder in: its
// folder alone, and the address asked for again when the tab is looked at, or when it does not answer and is retried.
const ASLEEP = 'peix://editor?folder=';
const asleepAt = folder => ASLEEP + encodeURIComponent(folder || '');
const editorAsleep = key => !!key?.startsWith(`ide:${ASLEEP}`);

async function wakeEditor(session, key) {
  const path = folderOf(key);

  loads.set(key, { at: Date.now(), part: 0, up: false, error: null, back: false });
  placeWaits();
  let url;

  try {
    url = vswebAt(await api('POST', '/api/vscode-web'), path);
  } catch (error) {
    if (loads.has(key)) loads.set(key, { ...loads.get(key), error: error.message || 'No reason given' });
    return placeWaits();
  }

  const now = [...state.sessions.values()].find(chat => chat.id === session.id);

  if (!loads.has(key) || !now) return; // closed meanwhile
  if (`ide:${url}` === key) return post({ type: 'nav', what: 'retry', key }); // still there: its page again
  loads.delete(key);
  if (ideLabels.has(pageUrl(key))) ideLabels.set(url, ideLabels.get(pageUrl(key)));
  editorPut(now, url, path);
  tabBecomes(now, key, `ide:${url}`);
  if (state.current === now.id) syncTerm(now);
}

const folderOf = key => {
  try {
    return new URL(pageUrl(key)).searchParams.get('folder');
  } catch {
    return null; // no address: no folder
  }
};

/** The chat's tab with the editor on a folder, or null. */
const editorTab = (session, path) =>
  paneKeys(session).find(key => key.startsWith('ide:') && folderOf(key) === path) || null;

/** The editor at `url` is the chat's: its own folder's, or another tree's, a tab of its own (2026-10-13). True when it
 *  was not there before. */
function editorPut(session, url, path) {
  if (path !== session.cwd) {
    const urls = (state.paneWt.get(session.id) || []).filter(
      known => known === url || folderOf(`ide:${known}`) !== path,
    );

    state.paneWt.set(session.id, urls.includes(url) ? urls : [...urls, url]);
    return !urls.includes(url);
  }

  if (!session.cwd || state.paneIde.get(session.cwd) === url) return false;
  state.paneIde.set(session.cwd, url);
  return true;
}

// VS Code Web's address for a folder, with its connection token (2026-10-16): serve-web trades `tkn` for its cookie and
// answers with the address without it, so the tab's address, its reload and a copy of it are the plain one
const vswebAt = (data, folder) =>
  `${data.url}?folder=${encodeURIComponent(folder)}${data.token ? `&tkn=${encodeURIComponent(data.token)}` : ''}`;

const TITLE_MIN = 170; // the title's own flex-basis (.shead h2), below which the row wraps
const TITLE_MARK = 120; // less than this for the title, and a plugin's last mark is a row of ··· alone
const TITLE_LEAST = 60; // the title gives up all but this before the row wraps (2026-12-28)
const TITLE_SHARE = 0.4; // the title keeps 40 % of the row at least (2026-10-12)

// The matrix (2026-11-03): one row while it is short and the row has room, then two, then three; a row of HEAD_COLS squares at most, or a chat on
// thirty PRs takes the title's place, until three rows ask for more. Past the row's room the box scrolls, with the number and three columns kept.
const HEAD_COLS = 12;
const HEAD_ROWS = 3;

// What gives way when the row is short (2026-12-14, the user's order), the title's room kept first as ever: the move's
// reason, where the properties beside the chat say it; then Done's word; then ＋ and the layout, which become rows of ···
// (.hctlfold) — no control ever vanishes; then, as before, the squares stack and the move's line, the changes' count
// and the branch's move fold away. Where the properties do not say it, the reason is cut only once the controls gave
// their room. A plugin's mark (2026-12-28, head-mark.js) gives its word before them all, an amber one's after the
// controls, all but one of its marks before any news folds away, and that one, whose row in ··· is always there, once the
// title is down to TITLE_MARK. What the row still lacks then the title gives, so nothing is pushed onto a second line: a
// column under 385 px had ··· and the properties' switch there, mark or no mark. A goal's plate stands with the title:
// the controls give way before it, and it before the title is cut (fitPlate).
function fitHeadPrs() {
  // no PRs, the row still folds (2026-10-13): the changes' count and the branch's move have no matrix to give way first
  const head = $('#shead');
  const matrix = head.querySelector(':scope > .tmx');

  for (const el of head.querySelectorAll(':scope > .hfold')) el.classList.remove('hfold'); // what the last fit put away
  const chips = /** @type {HTMLElement[]} */ ([...head.querySelectorAll(':scope > .pxmway')]);

  const plate = /** @type {HTMLElement} */ (head.querySelector('h2 .glplate'));

  for (const chip of chips) delete chip.dataset.fit;
  if (plate) delete plate.dataset.fit;
  head.classList.remove('hnowhy', 'hnoword', 'hctlfold', 'htight');
  if (!head.querySelector(':scope > #moreBtn')) return $('#hmenu').classList.remove('ctlfold'); // home: nothing to fit

  // Every width in one layout, then the arithmetic (2026-09-27)
  const cs = getComputedStyle(head);
  const gap = parseFloat(cs.columnGap) || 0;
  const h2 = head.querySelector('h2');
  const h2pad = h2 ? parseFloat(getComputedStyle(h2).paddingLeft) || 0 : 0; // the padding the h2 reaches the toolbar's edge by (the tab): its margin takes it back

  const row = [...head.children].filter(
    el => el.tagName !== 'H2' && el !== matrix && !el.classList.contains('details') && el.getClientRects().length,
  );

  // what grows (the move's line, the branch's move, a task's chip: flex 1 1 0) counts at its least — it gives way
  // before the matrix asks for a row more; the first two at their marks alone, their words (.q) going first
  const shrunk = el => {
    const kids = [...el.children].filter(child => !child.classList.contains('vh'));
    const st = getComputedStyle(el);

    return (
      kids.reduce(
        (total, child) => total + (child.classList.contains('q') ? 0 : child.getBoundingClientRect().width),
        0,
      ) +
      (parseFloat(st.columnGap) || 0) * (kids.length - 1) +
      parseFloat(st.paddingLeft) +
      parseFloat(st.paddingRight) +
      parseFloat(st.borderLeftWidth) +
      parseFloat(st.borderRightWidth)
    );
  };

  const mv = head.querySelector('.hmove');
  const dr = head.querySelector('.hdrift');
  const mins = new Map([mv, dr].filter(Boolean).map(el => [el, shrunk(el)]));

  // the controls' room, and the move's: its PR's label and its reason (its least is its tag and count)
  const done = head.querySelector('#doneBtn .hw');

  const doneSave = done
    ? done.getBoundingClientRect().width + (parseFloat(getComputedStyle(done.parentElement).columnGap) || 0)
    : 0;

  // a plugin's mark: its word and the gap before it, then all but the one mark that stays, a square as tall as the chip
  const marks = chips.map(chip => {
    const { width, height } = chip.getBoundingClientRect();

    const word =
      chip.querySelector('.pxmword').getBoundingClientRect().width +
      (parseFloat(getComputedStyle(chip).columnGap) || 0);

    return { chip, width, word, rest: width - word - height, amber: 'needs' in chip.dataset, fit: 0, saved: 0 };
  });

  const ctls = [...head.querySelectorAll(':scope > :is(#plusBtn, #layoutBtn)')];
  const why = mv?.querySelector('.hwhy');
  const whyWidth = why ? why.getBoundingClientRect().width : 0;
  const label = mv ? (mv.querySelector('.q')?.scrollWidth || 0) - whyWidth : 0;
  const tag = mins.get(mv) || 0; // the line without its words
  const beside = propsShown() && propsRoom(); // the properties beside the chat say the reason

  // the number the move's line says for the matrix (.said, 2026-12-31): the line's least has it, and it is back once that
  // line folds
  const said = mv && row.includes(mv) && head.querySelector(':scope > .tmx .mxn.said .mxt');
  const numBack = said ? said.getBoundingClientRect().width : 0;

  if (said) mins.set(mv, tag + label);

  const least = el =>
    mins.has(el)
      ? mins.get(el)
      : getComputedStyle(el).flexGrow !== '0'
        ? parseFloat(getComputedStyle(el).minWidth) || 0
        : el.getBoundingClientRect().width;

  const title =
    head.classList.contains('tright') && state.notch
      ? state.notch.right + notchPad() - h2.getBoundingClientRect().left - h2pad + TITLE_ROOM // the title past the housing: the jump, then its room
      : head.classList.contains('tunder') && state.notch
        ? Math.max(
            state.notch.right + notchPad() - h2.getBoundingClientRect().left - h2pad,
            (head.querySelector('h2 .repo')?.offsetWidth || 0) - h2pad + TITLE_ROOM,
          ) // under it: on to its far side, the title shown left of it and under it
        : head.classList.contains('hole')
          ? h2.getBoundingClientRect().width - h2pad + (parseFloat(h2.style.marginRight) || 0) // the hole: the title's width is set, and the housing beside it is spent
          : Math.max(
              TITLE_MIN,
              (head.querySelector('h2 .repo')?.offsetWidth || 0) - h2pad + TITLE_ROOM + (plate?.offsetWidth || 0),
              (head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * TITLE_SHARE,
            );

  let room =
    head.clientWidth -
    parseFloat(cs.paddingLeft) -
    parseFloat(cs.paddingRight) -
    title -
    row.reduce((total, el) => total + least(el), 0) -
    gap * row.length;

  // the matrix: its number, and a width for so many columns, its box's padding in
  const box = matrix?.querySelector('.mxg');
  const squares = matrix ? [...matrix.querySelectorAll('.mxs')] : [];
  const count = squares.length;
  const num = matrix?.querySelector('.mxn');

  let before = matrix
    ? (num ? num.getBoundingClientRect().width + (parseFloat(getComputedStyle(matrix).columnGap) || 0) : 0) -
      (parseFloat(getComputedStyle(matrix).marginRight) || 0)
    : 0;

  const across = columns => columns * MX_PX.q + (columns - 1) * MX_PX.g + 2 * MX_PAD;

  if (matrix) room -= gap;

  // Too full for the number and three columns (2026-10-11): the move's line goes, then the changes' count — the card says the one, ··· has the
  // other — and last the branch's move, which the card's red branch still says (2026-10-13), so the row stays one line, ··· on it, whatever its width.
  let needed = matrix ? before + across(Math.min(3, Math.ceil(count / HEAD_ROWS))) : 0;
  const inRows = matrix ? before + across(Math.min(HEAD_COLS, Math.ceil(count / HEAD_ROWS))) : 0; // its squares in three rows, none scrolled

  // Short of room for the squares in three rows beside the rest at its least, the controls give way: Done's word, then
  // ＋ and the layout (rows of ··· meanwhile) — and only then, as before, the news (`off`)
  const short = () => room < inRows;

  /** Each mark `which` picks a step narrower, while the row is short. */
  const narrower = (fit, which) => {
    for (const mark of marks) {
      if (!which(mark) || !short()) continue;
      const saves = fit === 1 ? mark.word : mark.rest;

      mark.fit = fit;
      mark.saved += saves;
      room += saves;
    }
  };

  narrower(1, mark => !mark.amber);
  const noWord = !!done && short();

  if (noWord) room += doneSave;
  const ctlFold = ctls.length > 0 && short();

  if (ctlFold) room += ctls.reduce((total, el) => total + el.getBoundingClientRect().width + gap, 0);
  narrower(1, mark => mark.amber);
  narrower(2, () => true);
  const off = [];

  for (const el of [mv, head.querySelector('#diffBtn'), dr]) {
    if (el && row.includes(el) && needed > room) {
      room += least(el) + gap;
      off.push(el);

      if (el === mv) {
        before += numBack;
        needed += numBack;
      }
    }
  }

  // the squares: the fewest rows that fit, a row of HEAD_COLS at most; past that the box scrolls
  let rows = HEAD_ROWS;
  let cols = Math.ceil(count / HEAD_ROWS);

  for (let rowCount = 1; matrix && rowCount <= HEAD_ROWS; rowCount++) {
    const colCount = Math.ceil(count / rowCount);

    if (colCount <= HEAD_COLS && before + across(colCount) <= room) {
      rows = rowCount;
      cols = colCount;
      break;
    }
  }

  const scrolls = !!matrix && before + across(cols) > room;
  const matrixWidth = !matrix ? 0 : scrolls ? Math.max(needed, Math.floor(room)) : before + across(cols);

  // What is left for the title: too little, and the last marks go as well; less than its own least, and that is its basis,
  // or flex wraps the row for it. At the notch its room is the housing's to say.
  const atNotch = ['tright', 'tunder', 'hole'].some(name => head.classList.contains(name));
  let left = room + title - matrixWidth;
  const markFold = marks.length > 0 && left < (atNotch ? title : TITLE_MARK);

  if (markFold) {
    for (const mark of marks) {
      const saves = mark.width - mark.saved + gap;

      mark.saved += saves;
      left += saves;
    }
  }

  const tight = !!h2 && !atNotch && left < TITLE_MIN;

  // The move's reason where the properties beside the chat say it: folded whole, never cut, the first to give way. Cut is
  // what flex makes of it: the row's free room shared evenly among what grows — the title past its basis, the move's line
  // and the rest from nothing —, the line wanting its least, its PR's label and its reason.
  let noWhy = false;

  if (beside && why && mv && row.includes(mv) && !off.includes(mv)) {
    const shown = row.filter(el => !off.includes(el) && !(ctlFold && ctls.includes(el)));
    const growers = shown.filter(el => getComputedStyle(el).flexGrow !== '0');
    const hole = head.classList.contains('hole');

    const fixed =
      shown.filter(el => !growers.includes(el)).reduce((total, el) => total + el.getBoundingClientRect().width, 0) -
      (noWord ? doneSave : 0) -
      marks.reduce((total, mark) => total + mark.saved, 0);

    const free =
      head.clientWidth -
      parseFloat(cs.paddingLeft) -
      parseFloat(cs.paddingRight) -
      gap * (shown.length + (matrix ? 1 : 0)) -
      (hole || head.classList.contains('tunder') ? title : TITLE_MIN) -
      fixed -
      matrixWidth;

    noWhy = tag + label + whyWidth > free / (growers.length + (hole ? 0 : 1));
  }

  // …then every write
  for (const el of off) el.classList.add('hfold');

  for (const { chip, fit } of marks) {
    if (fit) chip.dataset.fit = String(fit);
    chip.classList.toggle('hfold', markFold);
  }

  if (tight) h2.style.setProperty('--hleft', `${Math.max(TITLE_LEAST, Math.floor(left))}px`);
  for (const [el, width] of mins) el.style.setProperty('--hmin', `${Math.ceil(width)}px`);
  head.classList.toggle('hnowhy', noWhy);
  head.classList.toggle('hnoword', noWord);
  head.classList.toggle('hctlfold', ctlFold);
  head.classList.toggle('htight', tight);
  $('#hmenu').classList.toggle('ctlfold', ctlFold); // ＋ and the layout, rows of ··· meanwhile
  if (plate) fitPlate(plate, h2.querySelector('.t'));
  headBoxPlace();
  if (!matrix) return;
  matrix.dataset.rows = rows;
  matrix.style.setProperty('--cols', cols);
  if (scrolls) matrix.style.setProperty('--mxw', `${matrixWidth - before}px`);
  else matrix.style.removeProperty('--mxw');
  squares.forEach((el, index) => el.classList.toggle('jw', index % cols === 0)); // a stack's line reaches back along its row, none at a row's start
  box.classList.remove('ovr');
  fadeSoon();
}

// The header's size changed: its width moves the fold (a height alone — a chip fold, the details — does not, and a
// fold that changes the height would otherwise run this again); under the housing every change moves the hole.
new ResizeObserver(() => {
  const width = $('#shead').clientWidth;

  if (width === fitHeadPrs.w && !state.notch) return;
  fitHeadPrs.w = width;
  if (state.notch) layoutNotch();
  fitHeadPrs();
  fadeOver();
}).observe($('#shead'));

// ··· and its menu. Placed under the button, right-aligned, each time it opens and each time the header is drawn
// while it is up; closed by a click anywhere else, Esc (every dialog's), a hotkey (runHotkey), or an action that
// goes somewhere — the toggles leave it up, so their new state is read where they were clicked.
function placeMenu() {
  const button = $('#moreBtn');
  const menu = $('#hmenu');

  if (!button) return;
  const rect = button.getBoundingClientRect();

  menu.style.top = `${Math.round(rect.bottom + 4)}px`;
  menu.style.right = `${Math.max(8, Math.round(innerWidth - rect.right))}px`;
  menu.style.left = 'auto';
}

function openMenu() {
  const session = state.sessions.get(state.current);

  if (session) renderHead(session); // the rows read page state too (the editor's tab), which no SSE update redraws
  const menu = $('#hmenu');

  menu.show();
  fillAges(menu);
  placeMenu();
  repostPane(); // the state dot's age: written here, not left to the 30 s tick
  // show() focuses the first row: kept (2026-10-12; blurred before, which left a keyboard nowhere) — :focus-visible
  // draws no ring for a pointer's open
  $('#moreBtn')?.classList.add('on');
  $('#moreBtn')?.setAttribute('aria-expanded', 'true');
}

$('#hmenu').addEventListener('close', () => {
  $('#moreBtn')?.classList.remove('on');
  $('#moreBtn')?.setAttribute('aria-expanded', 'false');
});

// ↑ ↓ walk its rows, as every menu of the board does (2026-12-14; Tab alone before): the ones in sight, round.
$('#hmenu').addEventListener('keydown', event => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();

  const rows = [...$('#hmenu').querySelectorAll('button:not(:disabled)')].filter(row => row.getClientRects().length);
  const at = rows.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));

  rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
});

// The path, not the target: a toggle redraws the menu under the click, and the button it landed on is detached by
// the time the click gets here — closest() from it finds no menu, and the menu would shut on every toggle.
document.addEventListener('click', event => {
  if (
    $('#hmenu').open &&
    !event.composedPath().some(node => node instanceof Element && (node.id === 'hmenu' || node.id === 'moreBtn'))
  ) {
    $('#hmenu').close();
  }
});

window.addEventListener('resize', () => {
  if ($('#hmenu').open) placeMenu();
});

/** Where a note about a button belongs: the button while it is on screen, else the ··· it is folded under. */
const seen = el => (el && el.getClientRects().length ? el : $('#moreBtn') || $('#shead'));

// Rename on the board: kept in the server's state file, never in the transcript. Enter saves, Esc
// cancels, blur saves; an empty name goes back to what the chat calls itself.
function editTitle(session) {
  const title = $('#shead h2 .t');

  if (!title) return;
  state.titleEdit = session.id;
  const inp = document.createElement('input');

  inp.className = 'tedit';
  // an icon its title gave it (round XXXIV's F6) is the title's first word again here, as it was written
  inp.value = session.boardTitle || (session.iconFrom === 'title' ? `${session.icon} ${session.title}` : session.title);
  inp.placeholder = session.aiTitle || session.prTitle || 'title';
  title.replaceWith(inp);
  inp.focus();
  inp.select();
  let done = false;
  const was = inp.value.trim();

  const end = async save => {
    if (done) return;
    done = true;
    state.titleEdit = null;

    // the box left as it came saves nothing (2026-10-14): a blur PUT the title it showed — Claude's, a PR's — as the
    // board's own, and the chat's title stopped following them
    if (save && inp.value.trim() !== was) {
      try {
        const data = await api('PUT', `/api/sessions/${session.id}/title`, { title: inp.value });
        const cur = state.sessions.get(session.id);

        if (cur) {
          Object.assign(cur, {
            title: data.title,
            boardTitle: data.boardTitle,
            icon: data.icon,
            iconFrom: data.iconFrom,
          });
        }
      } catch (error) {
        note($('#shead'), `Could not rename: ${error.message}`, true);
      }
    }

    const cur = state.sessions.get(session.id) || session;

    drawn.head = null;
    renderHead(cur);
    renderBoard(); // the title was edited in place: draw the header again whatever it says
  };

  inp.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      end(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      end(false);
    }
  };

  inp.onblur = () => end(true);
}
