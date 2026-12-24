// ---- a box that opens anything (2026-12-24) -----------------------------------------------------------------------
// ⌥⌘L's and a new tab's: one list, ranked by one function (openRows). First what the text itself is — an address, a
// port, a PR, a ticket, a file by its path —, then what it names here: an open tab, a page of the chat, a file of its
// repo, one just downloaded; the web last. Files are the server's to find (server/open-box.mjs), asked a moment after
// the last letter, and Downloads is read only once you open a new tab or type in ⌥⌘L with a chat open.
const BOX_STILL_MS = 80;
const BOX_HOLD_MS = 1200; // ⏎ before the files are in waits for them this long
const BOX_FILES = 8;
const BOX_DOWN = 5;

/** @type {Map<string, { files: any[], busy: boolean, go: (() => void) | null }>} chat and text → the files it means */
const boxAsks = new Map();
const boxLast = new Map(); // box → its last text asked about
const boxDown = { files: [], at: 0, on: false }; // the newest in Downloads, as last read

/** A box opened: what was found for the one before is asked for again. */
function boxOpened(downloads = false) {
  boxAsks.clear();
  boxDown.at = 0;
  boxDown.on = downloads;
}

/** Both boxes drawn again, an answer in: the first row stays the one ⏎ takes, whatever is first now, until you pick. */
function boxDraw() {
  const session = state.sessions.get(state.current);

  if ($('#pick').open && pick.mode === 'launch') pickRender(pick.sel > 0);
  if (session) placeBlanks(session, placeOf(session));
}

function boxDownloads(session) {
  if (!session || !boxDown.on || boxDown.at) return;
  boxDown.at = Date.now();

  api('GET', '/api/downloads').then(
    ({ files }) => {
      boxDown.files = files;
      boxDraw();
    },
    () => {
      // not to be had: the box goes without them
    },
  );
}

/** The files the text means, as far as they are known: those of what was typed before it until its own are in. */
function boxFiles(session, query, box) {
  if (!session || query.length < 2 || query.length > 300 || /^[a-z][\w+.-]*:\/\//i.test(query)) return [];
  const key = `${session.id} ${query}`;
  const ask = boxAsks.get(key);

  if (ask && !ask.busy) return ask.files;

  if (!ask) {
    const fresh = { files: [], busy: true, go: null };

    boxAsks.set(key, fresh);
    boxLast.set(box, key);

    setTimeout(async () => {
      if (boxLast.get(box) !== key) return boxAsks.delete(key); // typed on

      try {
        fresh.files = (
          await api('GET', `/api/sessions/${session.id}/named-files?q=${encodeURIComponent(query)}`)
        ).files;
      } catch {
        // the server gone, or slow: no files among the rows
      }

      fresh.busy = false;
      boxDraw();
      fresh.go?.();
    }, BOX_STILL_MS);
  }

  const before = [...boxAsks].filter(([was, had]) => !had.busy && key.startsWith(was)).at(-1);

  return (before?.[1].files || []).filter(file => !file.exact && boxHit([file.rel], query));
}

/** How well the text's words stand in the fields, whole runs of letters alone; null with one of them nowhere. */
function boxHit(fields, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;

  for (const word of words) {
    let best = null;

    fields.forEach((field, index) => {
      const text = String(field || '').toLowerCase();
      const at = text.indexOf(word);

      if (at < 0) return;
      const edge = !at || /[^a-z0-9]/.test(text[at - 1]);
      const score = (text === word ? 100 : !at ? 60 : edge ? 40 : 15) - index * 10;

      if (best === null || score > best) best = score;
    });

    if (best === null) return null;
    total += best;
  }

  return words.length ? total / words.length : null;
}

// a bare name with one of these at its end is a file before it is a site: server.mjs, notes.md
const FILE_END =
  /^[^/:?#]+\.(?:[cm]?[jt]sx?|json|md|css|html?|py|go|rs|rb|swift|sh|ya?ml|toml|txt|lock|sql|csv|log|env|png|jpe?g|svg|pdf|proto|tf)(?::\d+)*$/i;

/** The PR a short ref names: the chat's own, one another chat has, else the page GitHub would have for it. */
function prTyped(session, query) {
  const ref = /^(?:(?:([\w-]+)\/)?([\w.-]+))?#([1-9]\d{0,6})$/.exec(query) || /^()()([1-9]\d{0,6})$/.exec(query);

  if (!ref) return null;
  const [, owner, name, number] = ref;
  const here = (session?.cwd && state.repos[session.cwd]) || '';
  const hereOwner = /github\.com\/([\w-]+)\//.exec(here)?.[1];

  const isIt = pr =>
    pr.url.endsWith(`/pull/${number}`) &&
    (!name || pr.url.toLowerCase().includes(`/${owner ? `${owner}/` : ''}${name}/pull/`.toLowerCase()));

  const mine = (session?.prs || []).filter(isIt);
  const own = mine.find(pr => here && pr.url.startsWith(`${here}/`)) || mine[0];

  if (own) return { kind: 'pr', id: `pr:${own.url}`, pr: own, here: true };
  if (!name && !query.startsWith('#') && Number(number) > 65535) return null;

  const repo = !name
    ? here
    : owner
      ? `https://github.com/${owner}/${name}`
      : Object.values(state.repos).find(url => url?.toLowerCase().endsWith(`/${name.toLowerCase()}`)) ||
        (hereOwner ? `https://github.com/${hereOwner}/${name}` : '');

  if (!/^https:\/\/github\.com\//.test(repo)) return null;
  const url = `${repo}/pull/${number}`;
  const known = allPrs().find(pr => pr.url === url);

  if (known) return { kind: 'pr', id: `pr:${url}`, pr: known, here: !!session };
  return {
    kind: 'url',
    id: `pr:${url}`,
    url,
    icon: ICON.pr,
    name: `${repo.split('/').pop()}#${number}`,
    tail: 'on GitHub',
  };
}

/** The ticket a key names: one a chat has, else its page in the site set up. A word like utf-8 is no key: it is one of
 *  a project a chat has a ticket of, or it is typed as keys are. */
function ticketTyped(session, query) {
  const key = (TICKET_TYPED.test(query) ? query : TICKET_LINK.exec(query)?.[1])?.toUpperCase();

  if (!key) return null;
  const all = allTickets();
  const own = (session?.tickets || []).find(ticket => ticket.key === key) || all.find(ticket => ticket.key === key);

  if (own?.url) return { kind: 'ticket', id: `tk:${key}`, t: own, here: !!session };
  const project = `${key.split('-')[0]}-`;
  const like = all.find(ticket => ticket.url && ticket.key.startsWith(project));

  const site = like
    ? new URL(like.url).origin
    : query === key
      ? (state.config?.jira?.site || '').replace(/\/+$/, '')
      : '';

  if (!/^https?:\/\//.test(site)) return null;
  return { kind: 'url', id: `tk:${key}`, url: `${site}/browse/${key}`, icon: ICON.ticket, name: key, tail: 'in Jira' };
}

/** What the text is, whatever is here: a port, a PR, a ticket, an address. */
function boxExact(session, query) {
  const port = /^:?([1-9]\d{1,4})(\/\S*)?$/.exec(query);
  const at = port && Number(port[1]) <= 65535 && (query.startsWith(':') || port[2] || Number(port[1]) >= 1024);
  const pr = prTyped(session, query);
  const url = FILE_END.test(query) ? null : typedUrl(query);

  const said = [
    ...(at
      ? [
          {
            kind: 'url',
            id: `url:port`,
            url: `http://localhost:${port[1]}${port[2] || ''}`,
            name: `localhost:${port[1]}${port[2] || ''}`,
            tail: 'on this Mac',
          },
        ]
      : []),
    ...(pr ? [pr] : []),
    ...[ticketTyped(session, query)].filter(Boolean),
    ...(url ? [typedPage(query)] : []),
  ];

  // one of them on a tab already: that tab
  return said.map(row => {
    const open = session && pageTab(session, rowUrl(row));

    return open ? tabRow(session, open) : row;
  });
}

const rowUrl = row => (row.kind === 'pr' ? row.pr.url : row.kind === 'ticket' ? row.t.url : row.url);

const tabRow = (session, key) => ({
  kind: 'tab',
  id: `tab:${key}`,
  key,
  name: tabSaid(session, key).replace(/^./, first => first.toUpperCase()),
  url: isPageTab(key) ? paneUrl(key) : '',
});

const fileRow = (file, at = null) => ({
  kind: 'file',
  id: fileKey(file),
  path: file.path,
  ref: file.ref || null,
  line: file.line || null,
  folder: !!file.folder,
  name: file.path.split('/').pop() || file.path,
  dir: file.ref || (at ? 'Downloads' : homePath(file.rel).split('/').slice(0, -1).join('/')),
  at,
});

/**
 * What a box would open for the text, best first, the web last. `tier`: `exact` is what the text is, `found` what it
 * names here, `web` the rest of the world.
 * @param {any} session the chat it opens beside, if one is open
 * @param {string} raw
 * @param {string} box whose it is: `launch`, or a new tab's key
 * @returns {any[]}
 */
function openRows(session, raw, box) {
  const query = raw.trim();
  const pages = chatPages(session);

  boxDownloads(session);

  if (!query) {
    return [
      ...pages.map(page => ({ ...page, tier: 'found', sec: "This chat's pages" })),
      ...boxDown.files.slice(0, BOX_DOWN).map(file => ({ ...fileRow(file, file.at), tier: 'found', sec: 'Downloads' })),
    ];
  }

  const files = boxFiles(session, query, box);
  const pathy = /[/\\]/.test(query) || FILE_END.test(query); // typed as a file is: files before everything but itself
  const lead = pathy ? 200 : 0;
  const named = query.replace(/(?::\d+){1,2}$/, '');
  const low = bareUrl(query).toLowerCase();
  const all = query.length > 3 && 'downloads'.startsWith(low);

  const tabs = !session
    ? []
    : tabKeys(session)
        .filter(key => key !== 'chat' && !isBlankTab(key) && !isWaitTab(key))
        .map(key => tabRow(session, key));

  // one on a tab already is that tab, but for a line asked for
  const rowOf = (file, at = null) => (!file.line && tabs.find(row => row.key === fileKey(file))) || fileRow(file, at);

  const found = [
    ...tabs.map(row => [boxHit([row.name, row.url], query), 25, row]),
    ...pages.map(row => [
      boxHit(
        row.kind === 'pr'
          ? [row.pr.title, row.pr.label]
          : row.kind === 'ticket'
            ? [row.t.summary, row.t.key]
            : [row.name, row.url],
        query,
      ),
      15,
      row,
    ]),
    ...files
      .filter(file => !file.exact)
      .map(file => [boxHit([file.path.split('/').pop(), file.rel], named), lead, rowOf(file)]),
    ...boxDown.files.map(file => [all ? 50 : boxHit([file.name], named), lead - 5, rowOf(file, file.at)]),
  ]
    .filter(([hit]) => hit !== null)
    .map(([hit, more, row], index) => ({ score: hit + more, index, row }))
    .sort((left, right) => right.score - left.score || left.index - right.index);

  let filesLeft = BOX_FILES;
  let downLeft = all ? BOX_FILES : BOX_DOWN;
  const web = typedPage(query);

  const rows = [
    ...files.filter(file => file.exact).map(file => ({ ...rowOf(file), tier: 'exact' })),
    // a tab whose site begins so comes before a site guessed from the same letters
    ...(/^[^/?#:]+$/.test(query)
      ? tabs.filter(row => bareUrl(row.url).toLowerCase().startsWith(low)).map(row => ({ ...row, tier: 'exact' }))
      : []),
    ...boxExact(session, query).map(row => ({ ...row, tier: 'exact' })),
    ...found
      .filter(({ row }) => row.kind !== 'file' || (row.at ? downLeft-- > 0 : filesLeft-- > 0))
      .map(({ row, score }) => ({ ...row, tier: row.kind === 'file' && score > 200 ? 'exact' : 'found' })),
    { ...web, tier: 'web' },
    ...(FILE_END.test(query) ? [{ ...searchPage(query), tier: 'web' }] : []),
  ];

  // each once, where it stands best; an address typed is not searched for too
  return rows.filter((row, index) => rows.findIndex(other => other.id === row.id) === index);
}

/** Where the press that takes a row sends it: a click as a link's (wayOf), ⏎ as a click with the same keys held. */
function boxWay(event = window.event) {
  if (!(event instanceof KeyboardEvent)) return wayOf(event);
  return event.altKey ? 'out' : event.metaKey && !event.shiftKey ? 'behind' : 'beside';
}

/** ⏎ on the web while the files are still looked for, one word typed: kept till they are in. */
function boxHeld(session, raw, row, again) {
  const query = raw.trim();
  const ask = session && boxAsks.get(`${session.id} ${query}`);

  if (row?.tier !== 'web' || !ask?.busy || /\s/.test(query)) return false;

  const go = () => {
    if (ask.go !== go) return;
    ask.go = null;
    again();
  };

  ask.go = go;
  setTimeout(go, BOX_HOLD_MS);
  return true;
}

/** A row's thing, opened: one way for both boxes. A file with no chat to stand beside goes to your editor. */
function openRow(session, row, way = 'beside') {
  if (row.kind === 'file') {
    const { path, ref, line } = row;

    return sendFile(session, { path, ref, line, picked: true }, session ? way : 'out', $('#shead'));
  }

  if (row.kind === 'tab') {
    used('press:boxTab');
    return openTab(session, row.key);
  }

  const url = rowUrl(row);

  if (GH_PR.test(url) && way === 'beside') shownPr.url = url;
  openExternal(url, { s: session, way });
}

/** A tab's mark, or a file's, in a row. */
const boxGlyph = row =>
  row.kind === 'file'
    ? row.at
      ? ICON.download
      : row.folder
        ? FOLDER_ICON
        : FILE_ICON
    : isShellTab(row.key)
      ? ICON.term
      : isPageTab(row.key)
        ? GH_PR.test(row.url)
          ? ICON.pr
          : ICON.globe
        : row.key === 'changes'
          ? ICON.diff
          : row.key === 'timeline'
            ? ICON.timeline
            : row.key === 'agents'
              ? ICON.agents
              : isPaneTab(row.key)
                ? ICON.vscode
                : kindOf(row.key)?.label(state.sessions.get(state.current), row.key).icon || ICON.globe;

// ---- ⌘L: the address of the page in front, as in Safari ------------------------------------------------------------
/** The half whose page ⌘L means: the keys' own, else the first with one. */
function addressHalf(session) {
  const place = placeOf(session);
  const has = half => (isPageTab(place[half]) || isBlankTab(place[half])) && !$(GEL[half].grp).hidden;

  return has(focusG) ? focusG : groupsOf(session).find(has);
}

function hotAddress() {
  const session = state.sessions.get(state.current);

  if (!session) return noChat();
  const half = addressHalf(session);

  if (half === undefined) return note($('#shead'), 'No page in front here — ＋ opens one');
  const key = placeOf(session)[half];

  if (!isBlankTab(key)) return addrEditAt(session, key, half);
  focusGroup(half);
  focusBoard();
  focusTerm();
}
