// ---- the chat's links, in its properties (2026-12-31) ----------------------------------------------------------------
// Every artifact, file and page the chat's words name, by type and the last said first (server/said-links.mjs): in a long
// chat the one you want is hours up. Its PRs, tickets and Slack threads have lists of their own over it. A press opens one
// as in the transcript (click.js); its ⋯, or a right-click, goes to where it was said. The files git lists are the chat's
// code, folded: what was made for you is the others.
const LN_KINDS = [
  ['artifact', 'Artifacts', 'pic'],
  ['file', 'Files', ''],
  ['repo', 'In the repo', ''],
  ['github', 'GitHub', 'github'],
  ['doc', 'Documents', 'book'],
  ['web', 'Web', 'globe'],
];

const LN_SHOWN = 4; // rows of a type before its fold
const LN_CHATS = 40;
const LN_LATE_MS = 2000;

/** chat → { of: the number it was asked for by (`linked`), links, asking } */
const lnHeard = new Map();
const lnOpen = new Set(); // `<chat> <type>`, unfolded

async function lnAsk(session, had) {
  const { id, linked } = session;
  const now = { of: linked, links: had?.links || [], asking: true };

  lnHeard.delete(id);
  lnHeard.set(id, now);
  if (lnHeard.size > LN_CHATS) lnHeard.delete(lnHeard.keys().next().value);

  try {
    const { links, late } = await api('GET', `/api/sessions/${id}/links`);

    now.links = links;
    if (late && !had?.late) setTimeout(() => Object.assign(now, { of: null, late: true }), LN_LATE_MS); // a slow repo: once more
  } catch (error) {
    pageSay('links', `a chat's links did not come: ${error.message}`); // those it had stand, till it names another
  }

  now.asking = false;
  if (state.current === id) drawProps();
}

/** A chat's links as last heard, asked for again once it has named more. */
function lnOf(session) {
  const had = lnHeard.get(session.id);

  if (session.linked && had?.of !== session.linked && !had?.asking) void lnAsk(session, had);
  return lnHeard.get(session.id)?.links || [];
}

const lnKey = link => link.url || link.path;

function lnRow(link, icon) {
  const tip = linkTip(link.path ? { href: '', title: link.path, path: true } : { href: link.url, title: link.url });

  return `<div class="gprow" data-ln="${esc(lnKey(link))}"><button type="button" class="gpitem" data-act="link" title="${esc(tip)}"><i class="gpsk">${ICON[icon] || (link.folder ? FOLDER_ICON : FILE_ICON)}</i><span class="gpln"><b>${esc(link.title)}</b><small>${link.at ? `<time data-at="${esc(link.at)}"></time>` : ''}${link.at && link.sub ? ' · ' : ''}${esc(link.sub)}</small></span></button><button type="button" class="gpdo" data-act="linkmenu" aria-haspopup="menu" aria-label="${esc(`More for ${link.title}`)}" title="Where it was said, its address — more">${ICON.more}</button></div>`;
}

function gpLinks(session) {
  const links = lnOf(session);

  if (!links.length) return '';

  const sections = LN_KINDS.map(([kind, name, icon]) => {
    const mine = links.filter(link => link.kind === kind);

    if (!mine.length) return '';
    const open = lnOpen.has(`${session.id} ${kind}`);
    const shown = open ? mine : mine.slice(0, kind === 'repo' ? 0 : LN_SHOWN);
    const more = mine.length - shown.length;

    const fold = (words, count) =>
      `<button type="button" class="gpfold" data-act="linkfold" data-kind="${kind}" aria-expanded="${open}"><span class="chev" aria-hidden="true">›</span><span>${words}</span>${count ? `<i>${count}</i>` : ''}</button>`;

    const rows = shown.map(link => lnRow(link, icon)).join('');

    if (kind === 'repo') return `${fold(name, mine.length)}${rows}`;
    return `<div class="gpsec"><b class="stg">${name}</b><i>${mine.length}</i></div>${rows}${more ? fold(`${more} more`, 0) : open && mine.length > LN_SHOWN ? fold('Fewer', 0) : ''}`;
  });

  return `${gpHead('Links', links.length)}<div class="gplist prs" id="gpLinks">${sections.join('')}</div>`;
}

function lnFold(session, kind) {
  const key = `${session.id} ${kind}`;

  if (!lnOpen.delete(key)) lnOpen.add(key);
}

const lnFind = (session, key) => lnHeard.get(session.id)?.links.find(link => lnKey(link) === key);

/** One opened where the press says: beside, behind, or in your editor or browser. */
function lnGo(session, link, at, way = wayOf()) {
  if (!link.path) return openExternal(link.url, { s: session, way });
  const { line, to, col } = pathParts(link.word);

  return sendFile(session, { path: link.path, said: link.word, line, to, col }, way, at);
}

/** The message that said it last, in sight, with its words lit as ⌘F lights them. */
async function lnWhere(session, link) {
  const at = Date.parse(link.at);

  showChat(session);
  syncTerm(session);
  await olderTo(at);
  if (state.current !== session.id) return;
  find.who = 'all';
  findOpen(LOG_FIND, { word: link.seen, keys: false });
  findAt(at);
}

function lnMenu(session, link, at) {
  const out = link.path ? `Open in ${editor().name}` : 'Open in your browser';

  return [
    { t: inApp || link.path ? 'Open beside the chat' : 'Open', fn: () => lnGo(session, link, at, 'beside') },
    ...(inApp || link.path
      ? [{ t: 'Open behind', sub: 'you stay where you are', fn: () => lnGo(session, link, at, 'behind') }]
      : []),
    ...(inApp || link.path ? [{ t: out, fn: () => lnGo(session, link, at, 'out') }] : []),
    { hr: true },
    { t: 'Where it was said', sub: 'the last time, in the chat', fn: () => lnWhere(session, link) },
    {
      t: link.path ? 'Copy its path' : 'Copy its address',
      fn: () => copyText(lnKey(link)).then(ok => note(at, ok ? 'Copied' : 'Could not copy it', !ok)),
    },
  ];
}
