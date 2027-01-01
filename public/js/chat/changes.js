// ---- the changes tab: what this chat changed in its folder (2026-10-10) -------------------------------------------
// Conductor's review pane, as a tab beside claude and the zsh (⇧⌘C, the header's +n −n): the branch, how far from its
// upstream, the files with their counts and the diff, in the theme's syntax colours — scoped to the last turn's edits,
// the uncommitted tree or the branch against its base (GET …/changes, git on the server when asked; nothing polled).
// Commit… and Push type the command into the chat's zsh, unrun; a note on a line is a prompt typed into its claude.
// One element, moved into the half that shows the tab as the transcript is (placeChanges). Over the diff one bar
// (tab-bar.js, 2026-12-24; two rows before): the branch, the scope as a menu, how it stands, the acts. The list of files is
// beside the diff only with more than one of them and room for both (CHG_LIST); else a menu of the bar's has them.
const changesOpen = new Set(); // chats with the tab, while the page lives

const changes = {
  id: null,
  scope: prefs.changesScope || 'turn',
  data: null,
  at: 0,
  upto: null,
  asking: 0,
  note: null,
  pr: new Map(),
  commit: /** @type {Map<string, string>} */ (new Map()),
  own: /** @type {Map<string, string>} */ (new Map()),
  tops: /** @type {Map<string, { of: string, top: number }>} */ (new Map()),
  message: null,
  drawn: null,
  print: null,
  bar: null,
  wide: false,
  files: /** @type {DiffFile[]} */ ([]),
  blocks: /** @type {DiffBlock[]} */ ([]),
}; // pr: chat → the PR its PR scope shows; commit: chat → the one commit it shows, message: that one's, as a file of the find's; own: chat → the scope its tab alone is on; tops: chat → where its diff stands, and of what; drawn, print: what renderChanges drew last, whose and what; files, blocks: its lines (diff.js)

// The PR scope (2026-10-13): one of the chat's PRs as GitHub shows it — read from origin's refs into the object store,
// or GitHub's own diff when the folder is not that repo's checkout — whatever branch the folder has out.
const scopePrs = session => (session?.prs || []).filter(pr => pr.number); // a GitHub PR: a pr-link elsewhere has no number

const prOfScope = session => {
  const prs = scopePrs(session);
  const url = changes.pr.get(session.id);

  return (
    prs.find(pr => pr.url === url) || prs.find(pr => pr.state === 'open' || pr.state === 'draft') || prs[0] || null
  );
};

// The scope you pick in the menu is every chat's from then on; one a press asked for (a PR's diff, the header's count) is
// that chat's tab's alone, till it is closed or another is picked in it.
const scopeOf = session => {
  if (changes.commit.has(session.id)) return 'commit';
  const scope = changes.own.get(session.id) || changes.scope;

  return scope === 'pr' && !prOfScope(session) ? 'uncommitted' : scope;
};

/** The PR scope on this PR — the tab opened or brought forward. */
function openPrDiff(session, url) {
  changes.pr.set(session.id, url);
  changes.sel = null;
  hotDiff('pr');
}

/**
 * One commit in the changes tab, only read: its message, who wrote it and when, its diff. A scope of that chat's tab
 * and no preference: ⇧⌘C, or another scope picked, and the tab is on the changes again.
 * @param {string} sessionId
 * @param {string} sha its hash, seven characters of it or more
 * @param {{ where?: 'here' }} [how] `here`: on the keys' strip, as a strip's ＋ opens; else beside the chat
 */
function openCommit(sessionId, sha, { where } = {}) {
  const session = state.sessions.get(sessionId);

  if (!session || !/^[0-9a-f]{7,40}$/i.test(sha)) return;
  used('open:commit');
  changes.commit.set(session.id, sha.toLowerCase());
  changes.sel = null;
  showChanges(session, where);
}

const SCOPES = {
  turn: ['this turn', 'what its last turn edited'],
  uncommitted: ['uncommitted', 'the folder against its last commit'],
  branch: ['branch vs base', 'all of the branch since it left its base'],
}; // the folder's own: what the menu always has

function setScope(session, scope) {
  changes.commit.delete(session.id);
  changes.own.delete(session.id);
  changes.scope = prefs.changesScope = scope;
  savePrefs();
  changes.sel = null;
  loadChanges(session);
}

/** The scopes as a menu: the folder's own, then the chat's PRs, each with its branch and where it is checked out. */
function scopeRows(session) {
  const now = scopeOf(session);
  const cur = now === 'pr' && prOfScope(session);
  const prs = scopePrs(session);

  return [
    ...Object.entries(SCOPES).map(([scope, [words, sub]]) => ({
      t: words,
      sub,
      on: now === scope,
      fn: () => setScope(session, scope),
    })),
    ...(prs.length ? [{ head: 'A PR, as pushed' }] : []),
    ...prs.map(pr => ({
      t: `#${pr.number} ${pr.title || pr.label}`,
      n: pr.refs?.head || '',
      sub: whereOf(session, pr)?.t || (pr.refs ? '' : 'its branch not known yet'),
      on: pr === cur,
      fn: () => {
        changes.pr.set(session.id, pr.url);
        setScope(session, 'pr');
      },
    })),
    ...(now === 'commit'
      ? [
          { head: 'One commit' },
          {
            t: changes.data?.commit?.subject || 'A commit',
            n: changes.commit.get(session.id).slice(0, 7),
            on: true,
            fn: () => loadChanges(session),
          },
        ]
      : []),
  ];
}

const diffStats = new Map(); // chat id → { add, del, files, at } — the header's chip; asked every few seconds at most

function wantDiffStat(session) {
  const cached = diffStats.get(session.id);

  if (!session.cwd || (cached && (cached.asking || Date.now() - cached.at < 5000))) return;
  diffStats.set(session.id, { ...cached, asking: true, at: cached?.at || 0 });

  api('GET', `/api/sessions/${session.id}/changes?stat=1`)
    .then(
      data => ({ add: data.add, del: data.del, files: data.files }),
      () => ({ add: 0, del: 0, files: 0 }),
    )
    .then(stat => {
      const was = diffStats.get(session.id);

      diffStats.set(session.id, { ...stat, at: Date.now() });

      if (['add', 'del', 'files'].some(what => was?.[what] !== stat[what])) renderHead(state.sessions.get(session.id));

      if (
        was?.files !== stat.files &&
        [changes.id, state.current].every(id => id === session.id) &&
        $('#chg .cempty')
      ) {
        renderChanges(session); // it says how many there are
      }
    });
}

const diffChip = session => {
  const stat = diffStats.get(session.id);

  if (!stat?.files) return '';

  const says =
    stat.add || stat.del
      ? `<span class="a">+${rn(`add:${session.id}`, stat.add)}</span><span class="d">−${rn(`del:${session.id}`, stat.del)}</span>`
      : `<span>${many(stat.files, 'file')}</span>`; // new pictures, or too long to count

  return `<button class="hdiff" id="diffBtn" title="${many(stat.files, 'file')} changed in its folder, not committed — click for the diff">${says}</button>`;
};

$('#shead').addEventListener('click', event => {
  if (event.target.closest('#diffBtn')) hotDiff('uncommitted');
});

/** The open chat's changes, as its tab stands, else in the scope you picked last; `scope`: in that one. */
function hotDiff(scope = '') {
  const session = state.sessions.get(state.current);

  if (!session) return noChat();
  if (!session.cwd) return note($('#shead'), 'No folder known for this chat', true);
  changes.commit.delete(session.id);
  if (scope) changes.own.set(session.id, scope);
  else if (!changesOpen.has(session.id)) changes.own.delete(session.id);
  showChanges(session);
}

/** The tab opened, or brought forward, and read again. */
function showChanges(session, cut) {
  if (!changesOpen.has(session.id)) {
    changes.tops.delete(session.id); // begun again
    changesOpen.add(session.id);
    openNewTab(session, 'changes', cut);
  } else setTab(session, 'changes');
  changes.at = 0;
  if (session.id !== state.current) return;
  syncTerm(session);
  focusBoard();
  focusTerm();
}

/** The element into the half that shows the tab, and fresh when the chat has moved on since it was read. */
function placeChanges(session, place) {
  const el = $('#chg');
  const half = session ? place.indexOf('changes') : -1;

  if (half < 0) {
    el.hidden = true;
    return;
  }

  const host = $(GEL[half].body);

  const moves = el.parentElement !== host;

  if (moves) host.insertBefore(el, host.firstChild);
  el.hidden = false;
  if (moves && changes.id === session.id) diffTo(changes.tops.get(session.id)?.top); // in another pane it is back at its top

  if (
    changes.id !== session.id ||
    !changes.at ||
    (changes.upto !== session.lastActivity && Date.now() - changes.at > 1500 && !changes.data?.commit) // a commit does not change
  ) {
    loadChanges(session);
  }
}

const diffTo = top => {
  const diff = $('#chg .cdiff');

  if (diff && top) diff.scrollTop = top;
};

async function loadChanges(session) {
  const requestId = ++changes.asking;
  const scope = scopeOf(session);

  const query =
    scope === 'pr'
      ? `pr&pr=${encodeURIComponent(prOfScope(session).url)}`
      : scope === 'commit'
        ? `commit&commit=${changes.commit.get(session.id)}`
        : scope;

  if (changes.id !== session.id) {
    changes.id = session.id;
    changes.data = null;
    changes.note = null;
    renderChanges(session);
  }

  changes.at = Date.now();
  changes.upto = session.lastActivity;
  if (scopePrs(session).length) wtOf(session.cwd, () => {}); // the scopes' menu says where each PR is checked out
  let data;

  try {
    data = await api('GET', `/api/sessions/${session.id}/changes?scope=${query}`);
  } catch (error) {
    data = { error: error.message };
  }

  if (requestId !== changes.asking) return;

  if (state.current !== session.id) {
    changes.at = 0; // another chat is open: read again when this one is back, or what stands there passes for the answer
    return;
  }

  changes.data = data;

  if (!data.error && scope === 'uncommitted') {
    diffStats.set(session.id, {
      add: data.add,
      del: data.del,
      files: data.files.length + (data.more || 0),
      at: Date.now(),
    });

    renderHead(session);
  }

  renderChanges(session);
}

// ---- the bar --------------------------------------------------------------------------------------------------------
const CHG_LIST = 640; // px the pane has before the list of files takes 230 of them: a line of 80 characters fits beside it

const countHtml = ({ add, del }) => `<span class="a">+${add}</span> <span class="d">−${del}</span>`;
/** A file's: what is not counted says why. */
const fileCount = file => (file.binary ? 'bin' : file.long ? 'long' : countHtml(file));

/** The tab's bar, and the box under it the diff is drawn in: made once. */
function changesBox() {
  const el = $('#chg');

  if (!changes.bar) {
    el.innerHTML = '<div class="cbar"></div><div class="cmain"></div>';
    changes.bar = tabBar(el.querySelector('.cbar'), {}, 'changes');

    new ResizeObserver(() => {
      const wide = el.clientWidth >= CHG_LIST;
      const session = state.sessions.get(state.current);

      drawNear(); // shown again, or taller
      if (!el.clientWidth || wide === changes.wide) return;
      changes.wide = wide;
      if (session && changes.id === session.id) changesHead(session);
    }).observe(el);
  }

  return /** @type {HTMLElement} */ (el.querySelector('.cmain'));
}

/** What the bar says of the branch: against what, how far from its upstream; of a PR, where its diff was read from. */
function changesSaid(data) {
  const { upstream: up, pr: dp } = data;

  if (data.commit) return data.commit.merge ? ['a merge, against its first parent'] : [];

  if (dp) {
    return [
      ...(data.base ? [`→ ${esc(data.base)}`] : []),
      ...(dp.source === 'gh'
        ? ['from GitHub (gh pr diff)', esc(dp.why)]
        : [`as pushed, at <b>${esc(String(dp.head).slice(0, 7))}</b>`, 'read from origin, nothing checked out']),
    ];
  }

  return [
    ...(data.base ? [`against ${esc(data.base)}`] : []),
    ...(!up
      ? ['no upstream']
      : [
          [up.ahead ? `↑${up.ahead}` : '', up.behind ? `↓${up.behind}` : ''].filter(Boolean).join(' ') || 'up to date',
          esc(up.name),
        ]),
  ];
}

/** The files as a menu, where there is no list of them: a press goes to one. */
const fileRows = data =>
  data.files.map(file => ({
    t: file.path.split('/').pop(),
    n: file.binary ? 'bin' : file.long ? 'long' : `+${file.add} −${file.del}`,
    sub: file.path.replace(/\/?[^/]*$/, '') || 'at the top of the repo',
    fn: () => goToFile(file.path),
  }));

/** The bar as the scope and what was read have it, and whether the files have their list. */
function changesHead(session) {
  const { data } = changes;
  const el = $('#chg');
  const scope = scopeOf(session);
  const files = data?.files || [];
  const dp = data?.pr;
  const sha = scope === 'commit' && (data?.commit?.sha || changes.commit.get(session.id));
  const list = changes.wide && files.length > 1;
  const pr = (session.prs || []).find(candidate => candidate.state === 'open' || candidate.state === 'draft') || null;

  const typed = (id, words, cmd) => ({
    id,
    t: words,
    tip: `Types ${cmd} into this chat’s ${shName()}, not run`,
    fn: at => typeInShell(session, cmd, at),
  });

  const open = url => ({ id: 'pr', tip: url, fn: () => showPr(url) });

  el.querySelector('.cbody')?.toggleAttribute('data-list', list);

  changes.bar.set({
    title: sha ? sha.slice(0, 7) : dp ? dp.headName || `#${dp.n}` : data?.branch || session.gitBranch || '',
    ic: sha ? ICON.commit : ICON.branch,
    mono: true,
    tip: sha || '',
    lead: [
      {
        id: 'scope',
        t: sha ? 'one commit' : scope === 'pr' ? `PR #${prOfScope(session).number}` : SCOPES[scope][0],
        menu: true,
        tip: 'Which changes: this turn’s, all that is uncommitted, the branch’s, a PR’s as GitHub shows it',
        fn: at => tabBarMenu(at, scopeRows(session), 'bar:scope'),
      },
      ...(files.length > 1 && !list
        ? [
            {
              id: 'files',
              t: `${files.length + (data.more || 0)} files`,
              menu: true,
              tip: 'Go to one of them',
              fn: at => tabBarMenu(at, fileRows(data), 'bar:files'),
            },
          ]
        : []),
    ],
    sub:
      !data || data.error
        ? []
        : [
            ...(files.length > 1
              ? [`${countHtml(/** @type {any} */ (data))}${list ? ` in ${files.length + (data.more || 0)} files` : ''}`]
              : []),
            ...changesSaid(data),
          ],
    items: [
      ...(!data || data.error || sha
        ? []
        : dp
          ? [{ ...open(dp.url), t: `#${dp.n} ↗` }]
          : [
              typed('commit', 'Commit…', 'git commit -v'),
              typed('push', 'Push', 'git push'),
              pr
                ? { ...open(pr.url), t: `${pr.label.replace(/^.*?#/, '#')} ↗` }
                : typed('newpr', 'PR…', 'gh pr create --fill'),
            ]),
      ...(data?.commit // read, it stays what it is
        ? []
        : [{ id: 'reload', t: 'Read it again', ic: ICON.reload, bare: true, fn: () => loadChanges(session) }]),
    ],
  });
}

/** What a diff is known again by. */
const printOf = ({ files, left, more, truncated, commit, patch }) =>
  `${JSON.stringify([files, left, more, truncated, commit])}\n${patch}`;

function renderChanges(session) {
  const main = changesBox();
  const el = $('#chg');
  const data = changes.data;
  const sc = scopeOf(session);

  // the same diff read again (a turn's end, ↻): nothing drawn, the bar aside (2026-12-24); another of the same scope: its
  // place and a box being typed in are kept (2026-10-28)
  const what = `${sc} ${(sc === 'commit' ? changes.commit.get(session.id) : sc === 'pr' && prOfScope(session)?.url) || ''}`;
  const drawn = `${session.id} ${what}`;
  const print = data && !data.error && data.files.length ? printOf(data) : null;

  if (print && changes.drawn === drawn && changes.print === print) return changesHead(session);
  changes.print = print;
  const diff = el.querySelector('.cdiff');
  const kept = changes.tops.get(session.id);
  const top = changes.drawn === drawn && diff?.clientHeight ? diff.scrollTop : kept?.of === what ? kept.top : null;

  const act =
    el.contains(document.activeElement) && document.activeElement.matches('textarea') ? document.activeElement : null;

  const typing = act && {
    box: act.closest('.lnote') ? '.lnote textarea' : '.crev textarea',
    from: act.selectionStart,
    to: act.selectionEnd,
  };

  changes.drawn = drawn;

  if (!data || data.error || !data.files.length) {
    const words = !data
      ? 'Reading git…'
      : data.error ||
        data.note ||
        (sc === 'commit'
          ? 'It changed no file'
          : sc === 'pr' || sc === 'branch'
            ? 'nothing different from its base'
            : sc === 'turn'
              ? 'what its last turn edited is as it was before it'
              : 'nothing changed — the tree is clean');

    const rest = data && !data.error && sc === 'turn' ? diffStats.get(session.id)?.files || 0 : 0;

    const others = rest
      ? `<button class="cbtn" data-scope="uncommitted">${rest} file${rest === 1 ? '' : 's'} not committed: show ${rest === 1 ? 'it' : 'them'}</button>`
      : '';

    changes.files = changes.blocks = [];

    main.innerHTML = data?.commit
      ? `<div class="cdiff">${messageHtml(data.commit)}<div class="cempty">${esc(words)}</div></div>`
      : `<div class="cempty">${esc(words)}${others}</div>`;

    messageKept(main);
    changesHead(session);
    drawComments(session);
    return;
  }

  const list = data.files
    .map(
      file =>
        `<button class="cf${file.path === changes.sel ? ' on' : ''}" data-path="${esc(file.path)}" title="${esc(file.path)}"><b class="${file.status === 'A' ? 'a' : file.status === 'D' ? 'd' : ''}">${esc(file.status)}</b><span class="nm"><bdi><span class="dir">${esc(file.path.replace(/[^/]*$/, ''))}</span>${esc(file.path.split('/').pop())}</bdi></span><em>${fileCount(file)}</em></button>`,
    )
    .join('');

  drawDiff(main, data, list);
  changesHead(session);
  drawComments(session);

  if (top != null) diffTo(top);
  else if (changes.sel) goToFile(changes.sel);

  drawNear();

  const box = typing && el.querySelector(typing.box);

  if (box) {
    box.focus({ preventScroll: true });
    box.setSelectionRange(typing.from, typing.to);
  }

  findDrawn('changes');
}

/** What the claude drawer of this chat is, attached on this page — or null. */
const claudeTm = session => {
  const tm = termLive(session) ? termFor(session.terminal.id) : null;

  return tm?.ws?.readyState === 1 ? tm : null;
};

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** A prompt into the chat's claude, as typed: newlines as Claude Code's own (ESC CR), then ⏎ — never while it asks,
 *  nor after a draft of yours (typeIn). Not sent, the text is copied. */
async function sendToClaude(session, text, at) {
  const tm = claudeTm(session);

  const no = !tm
    ? `no claude of this chat in a drawer here · ⌥⌘C starts one`
    : asking(session)
      ? ASKS_FIRST
      : await typeIn(tm.ws, forClaude(text), true, { empty: true });

  if (no) {
    const ok = await copyText(text);

    note(at, `Not sent: ${no}${ok ? ' — the text is copied' : ''}`, true);
    return false;
  }

  note(at, 'Sent to Claude');
  return true;
}

const FRESH_SHELL_MS = 5000; // a new zsh's rc running in its foreground

/** A command typed into the chat's zsh, unrun (shellTake): null once typed, else why not, said where it was asked. */
async function typeInShell(session, cmd, at) {
  const why = await shellTake(session, { text: typable(cmd).replace(/\n+$/, '') });

  if (why) note(at?.isConnected ? at : $('#shead'), `Not typed: ${why}`, true);
  return why;
}

const WENT = 'you went elsewhere before it was in';

/** Text typed into the chat's zsh, unrun: the tab opened or shown, then the text once its socket is up — on a line
 *  of its own (2026-12-20). Typed after a command left unrun, two joined into one. The board cannot read zsh's line,
 *  only what its holder saw (lib/termhold.mjs, lineBusy): a key since the last ⏎, or a program in its foreground. Then
 *  the text goes to a fresh zsh beside it, as ⌘T would, never onto what is yours there: clearing the line takes keys and
 *  loses your words, and a refusal would leave every caller a failure the board can solve itself. Its `blank` is left
 *  selected (type-in.js). A half's terminal is the next chat's once you open that, so with this one left, or its zsh put
 *  behind another tab, nothing is typed, nor another zsh started. Null once typed, else why not. */
async function shellTake(session, typed) {
  if (state.current !== session.id) return WENT;
  let sh = await hotShell();
  let why = sh ? await typeOnShell(session, sh, typed, 0) : 'no zsh came up';

  if (sh && why && why !== oneLine() && why !== WENT) {
    sh = await startShell(session, true);
    why = sh ? await typeOnShell(session, sh, typed, FRESH_SHELL_MS) : 'no zsh came up';
  }

  if (!why && state.current === session.id) focusTerm();
  return why;
}

// Several lines are one paste, as yours into a terminal is: zsh then holds them on its line, as they are, and runs none.
// Typed one after another each would run. It says it takes a paste so (mode 2004) once its prompt is up; a shell that
// never does (bash 3, macOS's own) gets a single line, as typed, and no more.
const PROMPT_MS = 3000;
const oneLine = () => `its ${shName()} takes one line at a time, and this has several`;

/** `{text, blank}` typed into the zsh `sh` once its socket is up and its prompt too, asked again while its line is busy
 *  for `patience` ms. `of`: the block it is, for what it prints (typed-out.js). */
async function typeOnShell(session, sh, { text, blank = null, of = null }, patience) {
  const up = () => termFor(sh.id)?.ws?.readyState === 1;
  const here = () => state.current === session.id;

  for (let attempt = 0; attempt < 60 && !up() && here(); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  if (!up()) return here() ? `the ${shName()} did not come up — ⌥⌘T` : WENT;
  await new Promise(resolve => setTimeout(resolve, 350));
  const from = Date.now();
  const promptMs = /^(?:zsh|fish)$/.test(shName()) ? PROMPT_MS : PROMPT_MS / 5;

  for (;;) {
    const tm = termFor(sh.id); // looked up again after each wait: its half may show another by now

    if (!tm) return WENT;
    const pastes = tm.xt.modes.bracketedPasteMode;
    const late = Date.now() - from >= promptMs;
    const ready = pastes || (late && !text.includes('\n'));
    const moves = blank ? blankMoves(tm, blank.after) : '';
    const said = !ready ? '' : pastes ? `\x1b[200~${text}\x1b[201~${moves}` : `${text}${moves}`; // '' asks alone

    if (said && of) outTyped(tm, of, text);
    const why = await typeIn(tm.ws, said, false);

    if (why && of) outGone(of);

    if (!why && ready) {
      if (blank) await holdBlank(tm, blank.word);
      return null;
    }

    if (why && Date.now() - from >= patience) return why;
    if (!why && late) return oneLine();
    await new Promise(resolve => setTimeout(resolve, why ? 250 : 100));
  }
}

$('#chg').addEventListener(
  'scroll',
  event => {
    const { target } = event;

    if (!target.matches('.cdiff') || !target.clientHeight || !changes.drawn?.startsWith(`${changes.id} `)) return;
    changes.tops.set(changes.id, { of: changes.drawn.slice(changes.id.length + 1), top: target.scrollTop });
  },
  { capture: true, passive: true },
);

$('#chg').addEventListener('click', event => {
  const session = state.sessions.get(state.current);

  if (!session) return;
  const fileButton = event.target.closest('.cf');

  if (fileButton) return goToFile(fileButton.dataset.path);
  const other = event.target.closest('[data-scope]');

  if (other) return hotDiff(other.dataset.scope);

  const plus = event.target.closest('.dlp');
  const num = event.shiftKey && event.target.closest('.dl:not(.hunk, .meta) :is(.na, .nb)');

  if ((plus || num) && event.shiftKey && stretchComment(session, lineOf(plus || num))) return; // ⇧: the open box takes in the lines to here
  if (plus) return openComment(session, rangeAt([lineOf(plus)])); // a comment on this line: a box under it
  const nb = event.target.closest('[data-note]');

  if (nb) {
    return nb.dataset.note === 'add'
      ? saveComment(session)
      : nb.dataset.note === 'send'
        ? sendComment(session, nb)
        : closeComment(session);
  }

  const cm = event.target.closest('[data-cmt]');

  if (cm) {
    const id = +cm.closest('.lcmt').dataset.cid;

    return cm.dataset.cmt === 'edit' ? editComment(session, id) : dropComment(session, id);
  }

  const rb = event.target.closest('[data-rev]');

  if (rb) return rb.dataset.rev === 'submit' ? submitReview(session, rb) : discardReview(session, rb);
});

// a press on a line's + and a drag over others picks a range, as GitHub's (2026-10-28): the lines tinted as it goes,
// one hunk's at most; let go over another line, the box opens on them all — over the same one, the click opens it
let lineDrag = null;

$('#chg').addEventListener('mousedown', event => {
  const plus = event.button === 0 && event.target.closest('.dlp, .dl:not(.hunk, .meta) :is(.na, .nb)');

  if (!plus) return;
  event.preventDefault(); // no text selected on the way, the keys left where they were
  if (event.shiftKey || !plus.matches('.dlp')) return;
  const from = lineOf(plus);

  if (!from) return;
  lineDrag = { from, run: [from] };
  diffRow(from).classList.add('held');

  window.addEventListener(
    'mouseup',
    () => {
      const drag = lineDrag;
      const session = state.sessions.get(state.current);

      lineDrag = null;
      diffRow(drag.from)?.classList.remove('held');
      if (!session || !changes.files.includes(drag.from.file)) return;
      if (drag.run.length > 1) openComment(session, rangeAt(drag.run));
      else if (drag.moved) drawComments(session); // one line: the click that follows opens it
    },
    { once: true },
  );
});

// a saved comment under the pointer lights the lines it is on
let litBox = null;

const lightLines = box => {
  if (box === litBox) return;
  litBox = box;

  $('#chg')
    .querySelectorAll('.dl.lit')
    .forEach(node => node.classList.remove('lit'));

  const comment = box && reviewOf(state.current).items.find(item => item.id === +box.dataset.cid);

  const at =
    comment &&
    lineFor(
      changes.files.find(file => file.path === comment.path),
      comment,
    );

  if (at) for (const line of runOf(at, comment.rows)) diffRow(line).classList.add('lit');
};

$('#chg').addEventListener('mouseleave', () => lightLines(null));

$('#chg').addEventListener('mouseover', event => {
  lightLines((!lineDrag && event.target.closest('.cdiff .lcmt:not(.gone)')) || null);
  const line = lineDrag && lineOf(event.target.closest('.dl:not(.hunk, .meta)'));

  if (!line) return;
  const run = spanOf(lineDrag.from, line);

  if (run.length === lineDrag.run.length && run[0] === lineDrag.run[0]) return;
  lineDrag.run = run;
  lineDrag.moved = true;

  $('#chg')
    .querySelectorAll('.dl.sel')
    .forEach(node => node.classList.remove('sel'));

  for (const at of run) diffRow(at).classList.add('sel');
});

$('#chg').addEventListener('keydown', event => {
  const session = state.sessions.get(state.current);

  if (!session) return;

  if (event.target.closest('.lnote')) {
    // ⌘⏎ into the review, ⇧⌘⏎ sent alone (a Linux's Alt+Shift+⏎), esc lets the box go
    if (event.key === 'Enter' && (cmdHeld(event) || (onLinux && event.altKey && event.shiftKey))) {
      event.preventDefault();
      if (event.shiftKey) sendComment(session, event.target);
      else saveComment(session);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeComment(session);
    }
  } else if (event.target.closest('.crev') && event.key === 'Enter' && cmdHeld(event) && !event.shiftKey) {
    event.preventDefault();
    submitReview(session, event.target);
  }
});

$('#chg').addEventListener('input', event => {
  const session = state.sessions.get(state.current);

  if (!session) return;

  if (event.target.matches('.lnote textarea') && edits.has(session.id)) {
    edits.get(session.id).text = event.target.value;
    keepTabsSoon();
  } else if (event.target.matches('.crev textarea') && reviews.has(session.id)) {
    reviews.get(session.id).body = event.target.value;
    keepTabsSoon();
  }
});
