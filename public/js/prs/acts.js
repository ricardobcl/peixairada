// ---- what you press on a PR (2026-12-22) ------------------------------------------------------------------------------
// Each press is one call to the board's server (POST /api/prs/<name>), with the commit you were reading: the server asks
// GitHub first, and a PR that moved is refused, nothing sent. One the board read again by itself is drawn as it is now,
// so the page refuses too: the first yes after it moved is not taken. A press is said while it goes, once it is done and
// when it is not, on the PR itself. A merge takes two: its button says how it goes, the second press where. What a no
// leaves stands: your words, what you dropped.
const PP_SURE_MS = 500; // the second press is another one: a key held on the first is not
const PP_YES = /^(?:approve|post|merge)$/; // what says yes, or no, to the code itself

/** Whether a yes to a PR is held back: it moved in front of you, and the press may have been for what was there. */
function ppHeld(url) {
  if (!pp.moved.delete(url)) return false;
  pp.wrong.set(url, `${ppCame(ppLook(url))} while you were reading, so nothing was sent.`);
  ppWebAside(url);
  ppDraw();
  return true;
}

/** One thing asked of the server for a PR: what it answered, or null once its no is on the page. */
async function ppAct(row, act, body = {}, busy = act) {
  const { url } = row;

  if (pp.busy.has(url) || (PP_YES.test(act) && ppHeld(url))) return null;
  const head = ppLook(url)?.head || row.head;

  pp.busy.set(url, busy);
  pp.wrong.delete(url);
  pp.sure = null;
  ppDraw();
  let out = null;

  try {
    out = await api('POST', `/api/prs/${act}`, { url, head, ...body });
  } catch (error) {
    pp.wrong.set(url, error.message);
    ppWebAside(url);

    if (error.body?.moved) {
      if (head && !ppLook(url)?.claude && !pp.since.has(url)) pp.since.set(url, head); // what came in under you is shown, and nothing else
      pp.looks.delete(url);
    }
  }

  pp.busy.delete(url);

  if (out) {
    pp.since.delete(url);
    pp.moved.delete(url);
    if (out.pushed && ppLook(url)?.head === head) pp.pushed.add(url);
    const now = ppRow(url);

    // Claude begun, or stopped: said at once, the rest as it is read
    if (out.claude !== undefined && ppLook(url)) ppLook(url).claude = out.claude;
    if (out.claude && now) now.claude = out.claude;
  }

  ppDraw();
  void ppRead(url, true);
  void ppLoad();
  return out;
}

/** What came of a press, in the PR's place till you leave it, or till it is your turn again. */
const ppDid = (row, text, more = {}) => {
  pp.said.set(row.url, { text, was: ppTime(row.at), ...more });
  ppWebAside(row.url);
  ppDraw();
};

/** The open PR left for something else. */
function ppLeft() {
  pp.view = 'about';
  pp.sure = null;
  pp.said.delete(pp.sel); // read, and left
  pp.wrong.delete(pp.sel);
  pp.moved.delete(pp.sel); // it is there as it moved when you come back
}

/** A PR opened: beside the list, or in its place in a narrow window. */
function ppPick(url, { show = true } = {}) {
  if (url !== pp.sel) ppLeft();
  ppPile.sel = null;
  if (!ppPile.walk?.urls.includes(url)) ppPile.walk = null;
  pp.sel = url;
  pp.auto = false;
  pp.row = ppRow(url) || pp.row;
  if (show) pp.side = 'pr';
  ppDraw();
  document.querySelector('#pplist .sel')?.scrollIntoView({ block: 'nearest' });
  clearTimeout(ppPick.soon);
  ppPick.soon = setTimeout(() => pp.sel === url && ppFresh(url), ppLook(url) ? 0 : 160); // a key held down passes by
  ppcFollow();
}

ppPick.soon = 0;

/** What a row asks, begun: its button, and ⏎. A merge stops at its second press, an answer at its box. */
async function ppDo(url) {
  const row = ppRow(url);

  if (!row) return;
  const quick = ppQuick(row);

  ppPick(url);
  ppWebAside(url);
  if (quick === 'Review') return ppReviewIt(row);
  if (quick === 'Fix') return ppFixIt(row);
  if (!['Answer', 'Reply', 'Merge'].includes(quick)) return;
  if (!ppLook(url)) await ppRead(url);
  if (pp.sel !== url) return;

  if (quick === 'Merge') {
    if (ppLook(url) && !ppLook(url).merge.why) ppSure(row);
  } else /** @type {HTMLElement} */ (document.querySelector('#pppr [data-f]'))?.focus();
}

function ppSure(row) {
  if (ppHeld(row.url)) return;
  pp.sure = { url: row.url, at: Date.now() };
  ppDraw();
  /** @type {HTMLElement} */ ($('#ppfoot .btn.main'))?.focus({ preventScroll: true });
}

const ppReviewIt = row => ppAct(row, 'review');
const ppFixIt = row => ppAct(row, 'fix');

async function ppPost(row) {
  const { claude } = ppLook(row.url);
  const work = ppWork(row.url, claude);
  const event = ppEvent(claude.ask, work);

  const points = claude.ask.points.map(point =>
    work.drop.has(point.id)
      ? { id: point.id, drop: true }
      : { id: point.id, text: ppWord(row.url, `claude:${point.id}`) ?? point.text },
  );

  const body = ppWord(row.url, 'claude:body') ?? claude.ask.body;

  if (!(await ppAct(row, 'post', { event, points, body }))) return;

  ppDid(
    row,
    event === 'APPROVE'
      ? `Approved. ${row.author} can merge it.`
      : `Posted. It’s ${row.author}’s turn now, and it comes back when they push or answer.`,
  );
}

async function ppPush(row) {
  const { claude } = ppLook(row.url);
  const work = ppWork(row.url, claude);

  const answers = (claude.ask.answers || []).map(one =>
    work.drop.has(one.id)
      ? { id: one.id, drop: true }
      : { id: one.id, text: ppWord(row.url, `claude:${one.id}`) ?? one.text },
  );

  const out = await ppAct(row, 'push', { answers });

  if (!out) return;
  const many = out.sent === 2 ? 'both answers are' : `the ${out.sent} answers are`;
  const sent = out.sent ? `${out.sent === 1 ? 'the answer is' : many} sent` : '';

  ppDid(
    row,
    out.pushed
      ? `Pushed${sent ? `, and ${sent}` : ''}. Its checks are running.`
      : `${sent[0].toUpperCase()}${sent.slice(1)}.`,
  );
}

async function ppAnswer(row, id) {
  const talk = ppLook(row.url)?.talks.find(one => one.id === id);
  const field = `answer:${id}`;
  const text = (ppWord(row.url, field) || '').trim();

  if (!talk) return;

  if (!text) {
    /** @type {HTMLElement} */ (document.querySelector(`#ppbody [data-f="${CSS.escape(field)}"]`))?.focus();
    return;
  }

  if (!(await ppAct(row, 'answer', { to: talk.to, body: text }, field))) return;
  const to = talk.words.findLast(word => !word.me)?.by || row.author;

  // said on the page as it will read, before GitHub has said it back
  talk.words.push({ by: 'you', me: true, bot: false, avatar: null, at: new Date().toISOString(), body: text });
  talk.waits = false;
  pp.words.delete(`${row.url}|${field}`);
  if (ppWaiting(ppLook(row.url)).length) ppDraw();
  else ppDid(row, `Sent. It’s ${to}’s turn now.`);
}

/** Every press, by its `data-pp`. */
const PP_ACTS = {
  list: () => {
    pp.side = 'list';
    ppDraw();
    $('#pplist').focus({ preventScroll: true });
  },

  look: row => ppRead(row.url, true),
  review: ppReviewIt,
  fix: ppFixIt,

  async approve(row) {
    if (await ppAct(row, 'approve')) ppDid(row, `Approved. ${row.author} can merge it.`);
  },

  answer: ppAnswer,
  post: ppPost,
  push: ppPush,

  always(row) {
    const { claude } = ppLook(row.url);

    alwaysOpen(claude.item, claude.always);
    ppDraw();
    /** @type {HTMLElement} */ (document.querySelector('#ppfoot select'))?.focus();
  },

  alwaysno() {
    alwaysOpen('', null);
    ppDraw();
  },

  async alwaysyes(row) {
    const { claude } = ppLook(row.url);

    if (claude.kind !== 'fix' && ppHeld(row.url)) return;

    try {
      await alwaysGive();
    } catch (error) {
      pp.wrong.set(row.url, error.message);
      return ppDraw();
    }

    return claude.kind === 'fix' ? ppPush(row) : ppPost(row);
  },

  async rerun(row) {
    if (await ppAct(row, 'rerun')) ppDid(row, 'The failed checks are running again. It comes back if they fail.');
  },

  sure: ppSure,

  unsure() {
    pp.sure = null;
    ppDraw();
  },

  async merge(row) {
    if (!pp.sure || Date.now() - pp.sure.at < PP_SURE_MS) return;
    const { method } = ppLook(row.url).merge;
    const out = await ppAct(row, 'merge', { method });

    if (out) ppDid(row, `Merged into ${out.base}.`);
  },

  async away(row) {
    if (await ppAct(row, 'away')) ppDid(row, 'Put away. It comes back when something new happens.', { back: true });
  },

  async back(row) {
    if (await ppAct(row, 'back')) pp.said.delete(row.url);
    ppDraw();
  },

  next: (row, url) => ppPick(url),
  stop: row => ppAct(row, 'stop'),
  say: (row, choice) => ppAct(row, 'say', { choice }),

  // its own chat, on the list for as long as you want it, beside what it wrote
  async chat(row) {
    const out = await ppAct(row, 'chat');

    if (!out) return;
    await ppcHere(out.session);
    ppc.started.set(row.url, out.session);
    if (pp.sel === row.url) ppcOpen();
  },

  verdict(row, event) {
    ppWork(row.url, ppLook(row.url).claude).event = event;
    ppDraw();
  },

  edit(row, id) {
    const { edit } = ppWork(row.url, ppLook(row.url).claude);
    const opens = !edit.delete(id);

    if (opens) edit.add(id);
    ppDraw();

    if (opens)
    /** @type {HTMLElement} */ {
      document.querySelector(`#ppbody [data-f="claude:${CSS.escape(id)}"]`)?.focus();
    }
  },

  drop(row, id) {
    const { drop } = ppWork(row.url, ppLook(row.url).claude);

    if (!drop.delete(id)) drop.add(id);
    ppDraw();
  },

  rest: row => ppShow(`${row.url}|rest`),
  older: (row, id) => ppShow(`${row.url}|${id}`),

  async fixed(row) {
    ppShow(`${row.url}|fixed`);
    const key = `${row.url}!fixed`;

    if (!pp.shows.has(`${row.url}|fixed`)) return;

    const got = await api('GET', `/api/prs/fixed?url=${encodeURIComponent(row.url)}`).then(
      ({ patch }) => ({ patch }),
      error => ({ error: error.message }),
    );

    pp.diffs.set(key, got);
    ppDraw();
  },

  diffagain(row) {
    for (const [key, got] of pp.diffs) if (key.startsWith(`${row.url}@`) && got?.error) pp.diffs.delete(key);
    void ppRead(row.url, true);
    if (pp.view === 'diff') void ppDiff(row.url);
  },
};

function ppShow(key) {
  if (!pp.shows.delete(key)) pp.shows.add(key);
  ppDraw();
}

/** The open PR's row, for a press on it. */
const ppOpened = () => ppRow(pp.sel) || pp.row;

const ppOut = url => (inApp ? post({ type: 'external', url }) : window.open(url, '_blank', 'noopener'));

$('#prs').addEventListener('click', event => {
  const target = /** @type {HTMLElement} */ (event.target);
  const by = name => /** @type {HTMLElement} */ (target.closest(`[data-${name}]`));
  const out = by('out');

  if (out) return ppOut(out.dataset.out);
  if (by('gh')) return ppWebOpen(pp.sel, event);
  if (by('quick')) return ppDo(by('quick').dataset.quick);

  if (by('tab')) return ppTab(by('tab').dataset.tab);
  if (by('order')) return ppOrderBy(by('order').dataset.order);
  if (by('as')) return pondAs(by('as').dataset.as);
  if (by('pile')) return PP_PILE[by('pile').dataset.pile]();

  if (by('fold')) {
    const key = by('fold').dataset.fold;

    if (!pp.open.delete(key)) pp.open.add(key);
    return ppDrawList();
  }

  if (by('again')) {
    if (pp.sel) void ppRead(pp.sel, true); // what is open with it
    return pp.tab === 'teams' ? ppTeams(true) : ppLoad('now');
  }

  if (by('chat')) {
    ppc.from = by('chat').dataset.chat; // the column is that chat's from now on
    ppClose();
    if (state.current !== ppc.from) void openSession(by('chat').dataset.chat, { locate: true });
    return;
  }

  if (by('beside')) return ppc.beside ? ppcAside() : ppcOpen();
  if (by('layer')) return ppPick(by('layer').dataset.layer);

  if (by('view')) {
    if (by('view').dataset.view === 'gh') return ppWebOpen(pp.sel, event);
    if (by('view').dataset.view === 'claude') return ppcOpen({ tab: true });
    pp.view = by('view').dataset.view;
    if (pp.view === 'diff') void ppDiff(pp.sel);
    return ppDraw();
  }

  const goes = /** @type {HTMLButtonElement} */ (by('out-act'));
  const press = /** @type {HTMLButtonElement} */ (by('pp'));
  const row = ppOpened();

  if (goes) return void outAct(goes.dataset.id, goes.dataset.outAct, goes);
  if (press && row) return void PP_ACTS[press.dataset.pp]?.(row, press.dataset.arg);
  const pick = target.closest('#pplist :is(.pprow, .pile)');

  if (pick) ppTake(ppStop(pick));
});

$('#prs').addEventListener('input', event => {
  const box = /** @type {HTMLInputElement} */ (event.target);

  if (box.id === 'ppq') {
    pp.word = box.value;
    pp.at = -1;
    if (ppFinding() && !pp.teams) void ppTeams();
    return ppDraw();
  }

  if (box.dataset.f) ppField(box.dataset.f, box.value);
});

$('#prs').addEventListener('submit', async event => {
  event.preventDefault();
  const row = ppOpened();
  const words = ppField('claude:say').trim();

  if (!row || !words) return;
  if (await ppAct(row, 'say', { choice: 'say', words })) pp.words.delete(`${row.url}|claude:say`);
});

// the keys: ↑↓ a row, ⏎ what it asks, or on to the next, E not now, / the word; in a box ⌘⏎ sends it
$('#prs').addEventListener('keydown', event => {
  const target = /** @type {HTMLElement} */ (event.target);
  const typing = target.matches('input, textarea');
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey;

  // a box's own esc: the word goes, an answer stays as written, and the list has the keys again
  if (typing && event.key === 'Escape' && !event.isComposing) {
    event.preventDefault();
    event.stopPropagation();
    if (target.id === 'ppq') ppBack();
    $('#pplist').focus({ preventScroll: true });
    return;
  }

  if (typing && target.id !== 'ppq') {
    if (event.key !== 'Enter' || !cmdHeld(event) || event.shiftKey || event.altKey || event.repeat) return;
    const talk = /** @type {HTMLElement} */ (target.closest('[data-talk]'));

    event.preventDefault();
    if (talk) void ppAnswer(ppOpened(), talk.dataset.talk);
    return;
  }

  if (!plain) return;

  if (event.key === '/' && !typing) {
    event.preventDefault();
    return ppSeek();
  }

  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

  if (step) {
    if (target.closest('#ppbody')) return; // it scrolls what you read
    const order = ppOrder();
    const here = order[pp.at] === ppStop(document.querySelector('#pplist .sel'));
    const left = step > 0 ? pp.at - 1 : pp.at; // its row went: ↓ is the one that took its place, ↑ the one over it
    const at = pp.at < 0 ? (step > 0 ? 0 : order.length - 1) : (here ? pp.at : left) + step;
    const next = order[Math.max(0, Math.min(order.length - 1, at))];

    event.preventDefault();
    if (next) ppTake(next, { show: false });
    return;
  }

  if (typing || target.closest('button, summary')) {
    if (typing && event.key === 'Enter' && ppOrder()[0]) ppTake(ppOrder().includes(pp.sel) ? pp.sel : ppOrder()[0]);
    return;
  }

  if (event.key === 'Enter' && !event.repeat && ppPile.sel != null) {
    event.preventDefault();
    return ppPileGo();
  }

  if (event.key === 'Enter' && !event.repeat && pp.sel) {
    event.preventDefault();
    const next = /** @type {HTMLElement} */ (document.querySelector('#ppfoot [data-pp="next"]'));

    if (pp.side === 'list' && !ppWide()) ppPick(pp.sel);
    else if (next) next.click();
    else void ppDo(pp.sel);
  } else if (event.key.toLowerCase() === 'e' && !event.repeat && pp.sel) {
    const row = ppRow(pp.sel);

    event.preventDefault();
    if (row && ppPuts(row)) void PP_ACTS.away(row);
  }
});

// while Claude is at the open PR, what it is doing: asked every few seconds, only while you look
const PP_WATCH_MS = 4000;

setInterval(() => {
  if (pp.on && !document.hidden && pp.sel && ppAtWork(ppLook(pp.sel))) void ppHear(pp.sel);
}, PP_WATCH_MS);
