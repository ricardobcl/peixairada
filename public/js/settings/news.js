// ---- what's new (2026-11-24) -------------------------------------------------------------
// Once per news (`NEWS.id` into prefs.newsSeen): a page per example, its picture that example at work, the last page's
// button the thing itself. It waits for a quiet board — the welcome and the tour first, no dialog up, no chat asking
// you, the window in sight —, and Later brings it back once, the next day (prefs.newsLater). ⌥⌘L and the keys' sheet
// open it again whenever. A release's notes come the same way (2026-11-27, `relItem`): once the board's code is on a
// release this page has not shown (`prefs.releaseSeen`; 0.1, the last before any, until then), a page a release since,
// newest first, as CHANGELOG.md has them (GET /api/update/notes) — whatever moved it there, the board, make update or a
// pull. A tour that names its release (`NEWS.release`) comes after its notes, or a later release's when that one was passed
// over, in the same dialog. To somebody new nothing here is news (2026-12-27, `newHere`): the welcome's tour is theirs, and
// the old notes tell of what may be gone.
const NEWS_STARS = [
  [40, 30],
  [120, 176],
  [300, 22],
  [420, 58],
  [440, 170],
  [230, 196],
  [70, 120],
]
  .map(([left, top]) => `<i class="st" style="left:${left}px;top:${top}px"></i>`)
  .join('');

// Tabs and panes (2026-12-14; Space's four the first time, 2026-11-24): what a pointer can do with a chat's column now —
// its ＋, its layout, a drag that says where it lands, a tab's menu in words —, each page a picture of the thing at work.
// The last page's button opens ＋'s list of the chat open (its layout's, split), or closes with none open.
const NEWS = {
  id: 'panes',
  name: 'Tabs and panes',
  release: '0.4',
  go: () => ($('#plusBtn') || $('#layoutBtn'))?.click(),
  goSay: 'Show me ＋',
  pages: [
    {
      title: 'Everything a chat can open, in one list',
      text: () =>
        `<b>＋</b> at the right of a chat's header lists every kind of tab — a ${shName()}, its changes, its timeline, and in the app the editor, its PR and a web page —, each with its key, and a ${shName()} in a new pane beside or below. Split, each pane's strip has its own, and what it opens lands there.`,
      pic: () =>
        `<div class="nbar" style="left:236px;top:30px"><span>＋ ⌄</span><span>◫ ⌄</span><span class="go">✓ Done</span></div><div class="nbox" style="left:150px;top:68px;width:210px"><p class="q">A new tab</p><div class="o on"><kbd>⌥⌘T</kbd>A ${esc(shName())}</div><div class="o"><kbd>⌥⌘D</kbd>Changes</div><div class="o"><kbd>⌥⌘J</kbd>Timeline</div><div class="o"><kbd>⌘D</kbd>A ${esc(shName())} in a new pane beside</div></div>`,
    },
    {
      title: 'A picture of each layout',
      text: () =>
        'The layout control beside ＋ is the column as it stands: <b>One</b>, <b>Side by side</b> or <b>Stacked</b>, a click away, each with its key. The pane with the keys has a line in the chat’s colour on its strip; its fill button gives it the whole column, and <b>1 of 3 · Show all</b> brings the rest back.',
      pic: () =>
        `<div class="npane on" style="left:40px;top:50px;width:190px;height:130px"><div class="ns"><b>claude</b><span class="r">⤢ ＋⌄</span></div></div><div class="npane" style="left:236px;top:50px;width:190px;height:130px"><div class="ns"><b>${esc(shName())}</b><span class="r">⤢ ＋⌄</span></div></div><div class="nbox" style="left:268px;top:48px;width:150px"><p class="q">Layout</p><div class="o"><kbd>⌘0</kbd>One</div><div class="o on"><kbd>⌘2</kbd>Side by side</div><div class="o"><kbd>⌥⌘2</kbd>Stacked</div></div>`,
    },
    {
      title: 'A tab says where it will land',
      text: () =>
        'Drag any tab: held a moment at a pane’s edge it says <b>Split right</b> — or left, above, below —, over another pane <b>Move here</b>. The grip at a strip’s left moves the whole pane. Settings › Terminal turns edge drops off.',
      pic: () =>
        `<div class="npane" style="left:40px;top:50px;width:390px;height:130px"><div class="ns"><b>claude</b><span>timeline</span></div></div><div class="ndrop" style="left:236px;top:77px;width:192px;height:102px">Split right</div><span class="npill" style="left:340px;top:150px">timeline</span>`,
    },
    {
      title: 'A tab’s menu, in words',
      text: () =>
        `A right-click on a tab, or the control at its strip’s end: close it, move it to the other pane, split with it, fill the column, back to one pane — each with its key, and in ⌥⌘L too. A ${shName()} closed by mistake comes back: <b>Undo</b> is in its place for ten seconds.`,
      pic: () =>
        `<div class="npane" style="left:40px;top:50px;width:390px;height:130px"><div class="ns"><b>claude</b><span class="nundo">${esc(shName())} closed · <b>Undo</b></span></div></div><div class="nbox" style="left:150px;top:86px;width:200px"><div class="o on">Close this tab<kbd style="margin-left:auto">⌘W</kbd></div><div class="o">Move to the other pane</div><div class="o">Split right with this tab</div><div class="o">Fill the column<kbd style="margin-left:auto">⇧⌘⏎</kbd></div></div>`,
    },
  ],
};

if (newHere) prefs.newsSeen = [NEWS.id];

const news = { i: 0, hold: false, timer: 0, later: false, item: NEWS };
const seenNews = id => (prefs.newsSeen || []).includes(id);

function newsDone() {
  return seenNews(NEWS.id);
}

/** -1, 0, 1 as release `left` is older than, the same as, newer than `right` (lib/changelog.mjs' verCmp). */
const relCmp = (left, right) => {
  const parts = version => (/^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(version || '')) || []).slice(1).map(Number);

  const leftParts = parts(left);
  const rightParts = parts(right);

  for (let index = 0; index < 3; index++) {
    if ((leftParts[index] || 0) !== (rightParts[index] || 0)) {
      return (leftParts[index] || 0) < (rightParts[index] || 0) ? -1 : 1;
    }
  }

  return 0;
};

/** What's new for a release's notes: a page a release, then the tour not seen yet that names the newest or an older one. */
function relItem(notes, running, withTour = true) {
  const pages = notes.map(release => ({
    title: `What’s new in ${relName(release.version)}`,
    tag: `Release ${relName(release.version)}${release.title ? ` · ${release.title}` : ''}`,
    md: release.md,
  }));

  const tour = withTour && NEWS.release && !newsDone() && relCmp(NEWS.release, notes[0]?.version) <= 0;

  return {
    id: `release:${running}`,
    running,
    name: relName(running),
    pages: tour ? [...pages, ...NEWS.pages] : pages,
    go: tour ? NEWS.go : () => {},
    goSay: tour ? NEWS.goSay : 'Done',
    also: tour ? NEWS.id : null,
  };
}

// the notes asked once per release the board is on, and nothing asked while the server has nothing newer to say
const relNews = { for: null, item: null, asking: false, failedAt: 0 };

function relPending() {
  const run = state.update?.running;

  if (run && newHere && !prefs.releaseSeen) {
    prefs.releaseSeen = run;
    savePrefs();
  }

  const seen = prefs.releaseSeen || '0.1.0';

  if (!run || relCmp(run, seen) <= 0) return null;
  if (relNews.for === run) return relNews.item;
  if (relNews.asking || Date.now() - relNews.failedAt < 60_000) return null;
  relNews.asking = true;

  api('GET', `/api/update/notes?since=${encodeURIComponent(seen)}`)
    .then(result => {
      relNews.for = run;
      relNews.item = result.notes?.length ? relItem(result.notes, run) : null;
      if (relNews.item) return newsSoon();
      prefs.releaseSeen = run; // a release with no notes: nothing to show, seen
      savePrefs();
    })
    .catch(() => {
      relNews.failedAt = Date.now();
    })
    .finally(() => {
      relNews.asking = false;
      if (state.update?.running !== run) newsSoon(); // another release said meanwhile: its notes were not asked
    });

  return null;
}

/** What comes next by itself: a release's notes (with its tour), else the tour not seen yet — once it is known that no
 *  notes come before it. */
const newsNext = () => relPending() || (newsDone() || relNews.asking ? null : NEWS);

/** self: opened by itself — the app not brought forward, the keys on the dialog, not on Next, so a ⏎ or a space meant
 *  for where they were presses nothing (2026-11-24, review). `item`: the tour (NEWS) or a release's notes (relItem).
 *  @param {number} [pageIndex] @param {boolean} [self] @param {any} [item] */
function newsOpen(pageIndex = 0, self = false, item = NEWS) {
  const dlg = $('#news');

  if (!dlg.open) {
    for (const dialog of /** @type {NodeListOf<HTMLDialogElement>} */ (document.querySelectorAll('dialog[open]'))) {
      dialog.close();
    }

    news.later = false;
    news.item = item;
    dlg.showModal();
    repostPane();
    if (inApp && !self) post({ type: 'focus' });
  }

  newsShow(pageIndex, !self);

  if (self) {
    dlg.tabIndex = -1;
    dlg.focus({ preventScroll: true });
  }
}

/** The newest releases' notes on demand (⌥⌘L › Release notes): every one the checkout has, newest first. */
function relNotesOpen() {
  api('GET', '/api/update/notes?since=0.0.0')
    .then(result => {
      if (!result.notes?.length) return note($('#sbar'), 'No release notes here yet — CHANGELOG.md has none', true);
      newsOpen(0, false, relItem(result.notes.slice(0, 3), result.running, false));
    })
    .catch(err => note($('#sbar'), `Could not read the release notes: ${err.message}`, true));
}

function newsShow(pageIndex, keys = true) {
  const it = news.item;
  const pageCount = it.pages.length;

  news.i = Math.max(0, Math.min(pageCount - 1, pageIndex));

  const pg = it.pages[news.i];
  const last = news.i === pageCount - 1;
  const notes = pg.md != null;

  $('#news').classList.toggle('notes', notes);
  $('#newsPic').innerHTML = notes ? '' : NEWS_STARS + pg.pic();

  $('#newsTag').textContent = notes
    ? `${pg.tag}${pageCount > 1 ? ` · ${news.i + 1} of ${pageCount}` : ''}`
    : `New in ${NEWS.name} · ${news.i + 1} of ${pageCount}`;

  $('#newsTitle').textContent = pg.title;
  $('#newsText').innerHTML = notes ? '' : typeof pg.text === 'function' ? pg.text() : pg.text;
  $('#newsText').hidden = notes;
  setHtml($('#newsMd'), notes ? md(pg.md).html : '');
  $('#newsMd').hidden = !notes;
  $('#newsMd').scrollTop = 0;

  $('#newsDots').innerHTML =
    pageCount > 1
      ? it.pages
          .map(
            (page, index) =>
              `<button type="button" class="${index === news.i ? 'on' : ''}" data-i="${index}" tabindex="-1" aria-label="${index + 1}: ${esc(page.title)}"></button>`,
          )
          .join('')
      : '';

  $('#newsBack').hidden = !news.i;
  $('#newsLater').hidden = last;
  $('#newsNext').textContent = last ? it.goSay : 'Next';
  $('#newsNext').title = last ? `${it.goSay} · ⏎` : 'The next page · →';
  $('#newsSay').textContent = `Page ${news.i + 1} of ${pageCount}: ${pg.title}`;
  const body = $('#newsBody');

  body.classList.remove('in');
  void body.offsetWidth;
  body.classList.add('in');
  if (keys) $('#newsNext').focus({ preventScroll: true });
}

/** Shown once it is quiet; called on every board draw, so it only looks. */
function newsSoon() {
  if (news.timer || news.hold || !newsNext()) return;

  news.timer = setTimeout(() => {
    news.timer = 0;
    const item = newsNext();

    if (
      !item ||
      news.hold ||
      document.hidden ||
      Date.now() < (prefs.newsLater || 0) ||
      document.querySelector('dialog[open]')
    ) {
      return;
    }

    if ([...state.sessions.values()].some(askingLoud)) return; // a question first: it comes back on the next draw

    // nor under your hands: the window not in front (a pane page has the keys), a terminal or a box with them (review) —
    // looked at again in a moment, not on the next draw, which a board at rest may not have
    if (
      !document.hasFocus() ||
      document.activeElement?.closest?.('input, textarea, select, [contenteditable], .xterm')
    ) {
      return newsSoon();
    }

    newsOpen(0, true, item);
  }, 1500);
}

$('#newsNext').onclick = () => {
  if (news.i < news.item.pages.length - 1) return newsShow(news.i + 1);
  $('#news').close();
  news.item.go();
};

$('#newsBack').onclick = () => newsShow(news.i - 1);
$('#newsX').onclick = () => $('#news').close();

$('#newsLater').onclick = () => {
  news.later = true;
  $('#news').close();
};

$('#newsDots').addEventListener('click', event => {
  const dot = event.target.closest('button[data-i]');

  if (dot) newsShow(+dot.dataset.i);
});

$('#news').addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  if (event.key === 'ArrowRight' && news.i < news.item.pages.length - 1) {
    event.preventDefault();
    newsShow(news.i + 1);
  } else if (event.key === 'ArrowLeft' && news.i) {
    event.preventDefault();
    newsShow(news.i - 1);
  }
});

// closed any way but Later — ×, esc, a key that closes dialogs, the last page's button — it is seen; Later once, then seen.
// A release's notes are seen by the release (prefs.releaseSeen), and the tour that came with them by its id.
$('#news').addEventListener('close', () => {
  const it = news.item;

  $('#newsPic').innerHTML = '';
  setHtml($('#newsMd'), '');
  const done = it.running ? relCmp(it.running, prefs.releaseSeen || '0.1.0') <= 0 : seenNews(it.id);

  if (done) return;

  if (news.later && !prefs.newsLater) {
    const midnight = new Date();

    midnight.setHours(24, 0, 0, 0);
    prefs.newsLater = midnight.getTime();
  } else {
    if (it.running) {
      prefs.releaseSeen = it.running;
      relNews.item = null;
    }

    const ids = [it.running ? it.also : it.id].filter(Boolean);

    if (ids.length) prefs.newsSeen = [...new Set([...(prefs.newsSeen || []), ...ids])];
  }

  savePrefs();
});
