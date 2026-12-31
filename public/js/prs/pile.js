// ---- everything one person waits on you for, in one sitting (2026-12-28) ---------------------------------------------
// By person, a head over two PRs or more is a stop of the list's keys: picked, it says what there is, and ⏎ takes them one
// after the other, the longest there first. The ones to review Claude reads meanwhile, each told which the others are, so
// that what only shows with them together is said. The sitting is over once you open a PR that is not of the pile.
/** @typedef {{ who: string, name: string, avatar: string | null, urls: string[] }} PpWalk */

const ppPile = {
  /** @type {string | null} the login whose head is picked, '' for yours */
  sel: null,

  /** @type {PpWalk | null} the pile you are going through, as it was when you began */
  walk: null,
};

const ppWaitsRow = row => row.tab === 'yours' && !row.old && !row.away;

/** The PRs under a head, a stack's layers each. */
const ppPileRows = part => part.units.flatMap(unit => unit.rows).filter(ppWaitsRow);

/** Whether a head is a stop for the keys: one PR alone is its own row's. */
const ppIsPile = part => !!part.who && ppPileRows(part).length > 1;

const ppPart = who => ppParts().find(part => part.key === `who:${who}` && ppIsPile(part)) || null;

/** Those Claude is to read: to review, and it has nothing on them yet. */
const ppPileReads = rows => rows.filter(row => row.group === 'review' && !row.claude);

/** A head picked: the PR that was open is left, and its place says what the pile is. */
function ppPilePick(who, { show = true } = {}) {
  ppLeft();
  pp.sel = pp.row = null;
  pp.auto = false;
  ppPile.sel = who;
  ppPile.walk = null;
  if (show) pp.side = 'pr';
  ppDraw();
  document.querySelector('#pplist .sel')?.scrollIntoView({ block: 'nearest' });
  ppcFollow();
}

/** What becomes of the reviews Claude is to write: each waits for your press, but where you said Always (2026-12-31). */
function ppPileSends(rows) {
  const given = new Map(); // what a yes of yours says → the PRs it is for

  for (const row of rows) {
    const said = ppYeses(row, 'review');

    if (said) given.set(said, [...(given.get(said) || []), ppShort(row)]);
  }

  if (!given.size) return 'Nothing is posted before you press Post.';
  if ([...given.values()][0].length === rows.length) return `${[...given.keys()][0]}.`;
  const on = names => new Intl.ListFormat('en').format(names);
  const each = [...given].map(([said, names]) => `${said.replace('Always here', `Always on ${esc(on(names))}`)}.`);

  return `${each.join(' ')} Nothing else is posted before you press Post.`;
}

/** What a picked head says, and its ways in. */
function ppPileHtml() {
  const part = ppPart(ppPile.sel);

  if (!part) return '';
  const rows = ppPileRows(part);
  const toRead = ppPileReads(rows);
  const reads = toRead.length;
  const since = rows.map(row => row.at || row.updated).sort()[0];
  const each = reads > 1 ? ', as one piece of work' : '';
  const line = reads > 2 ? ' Two at a time.' : '';

  return `<div class="ppempty pppile"><button type="button" class="pptxt ppall" data-pile="list">‹ All PRs</button>${ppFace({ by: part.who.login, avatar: part.who.avatar })}<b>${esc(part.name)}</b><p>${ppMany(rows.length, 'PR')}${part.key === 'who:' ? ' only you can move' : ''}, the longest there for <time data-at="${esc(since)}"></time>.</p>${reads ? `<p>Claude reads the ${reads === 1 ? 'one' : ppLow(ppMany(reads, '', '').trim())} to review${each}, while you go through them.${line} ${ppPileSends(toRead)}</p>` : ''}<div><button type="button" class="btn main" data-pile="go">Go through them</button>${reads ? '<button type="button" class="btn" data-pile="alone">Without Claude</button>' : ''}</div></div>`;
}

/** ⏎ on a head: its first PR, and Claude on those to review unless you said without. */
function ppPileGo(claude = true) {
  const part = ppPart(ppPile.sel);

  if (!part) return;
  const rows = ppPileRows(part);

  used('press:prPile');
  ppPile.walk = { who: ppPile.sel, name: part.name, avatar: part.who.avatar, urls: rows.map(row => row.url) };
  if (claude) void ppPileRead(rows);
  ppPick(rows[0].url);
  $('#pplist').focus({ preventScroll: true });
}

/** Claude asked to read them, each told of the others by the same author. */
async function ppPileRead(rows) {
  const beside = rows.filter(row => row.group === 'review').map(row => row.url);

  for (const { url } of ppPileReads(rows)) {
    try {
      const { claude } = await api('POST', '/api/prs/review', { url, beside });
      const now = ppRow(url);

      if (now) now.claude = claude;
      if (ppLook(url)) ppLook(url).claude = claude;
    } catch (error) {
      pp.wrong.set(url, error.message);
    }

    ppDraw();
  }

  void ppLoad();
}

/** The next of the pile that still waits on you, those Claude is reading last; none outside a sitting. */
function ppWalkNext(url) {
  const at = ppPile.walk?.urls.indexOf(url) ?? -1;

  if (at < 0) return null;
  const { urls } = ppPile.walk;

  const left = [...urls.slice(at + 1), ...urls.slice(0, at)].map(ppRow).filter(row => row && ppWaitsRow(row));

  return left.find(row => !ppAtWork(row)) || left[0] || null;
}

/** Over a PR's title in a sitting: whose, which of how many, and the way on. */
function ppWalkHtml(url) {
  const { walk } = ppPile;
  const at = walk?.urls.indexOf(url) ?? -1;

  if (at < 0) return '';

  return `<p class="ppwalk">${ppFace({ by: walk.name, avatar: walk.avatar })}<span>${esc(walk.name)}, ${at + 1} of ${walk.urls.length}</span>${ppWalkNext(url) ? '<button type="button" class="pptxt" data-pile="next">Next ›</button>' : ''}</p>`;
}

/** …and once the last of it is done. */
const ppWalkOver = url =>
  ppPile.walk?.urls.includes(url) && !ppWalkNext(url)
    ? [
        {
          key: 'over',
          html: `<p class="ppover">That was the last of ${ppPile.walk.who ? `${esc(ppPile.walk.name)}’s` : 'yours'}.</p>`,
        },
      ]
    : [];

const PP_PILE = {
  go: () => ppPileGo(),
  alone: () => ppPileGo(false),
  next: () => ppPick(ppWalkNext(pp.sel).url),

  list() {
    pp.side = 'list';
    ppDraw();
    $('#pplist').focus({ preventScroll: true });
  },
};
