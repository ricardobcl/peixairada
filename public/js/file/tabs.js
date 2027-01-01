// ---- a file beside the chat (2026-12-24) --------------------------------------------------------------------------
// A file, or a folder, on a tab of the chat: read here and never written (server/files.mjs). The next one opened takes
// the same tab, its name slanted, until you keep it: a scroll in it, a press or a double-click on its name. Inside it a
// folder's rows, the way up and a document's own links go on in the same tab, and Back returns. It is looked at again
// while in sight, so it follows what Claude writes, holding the line you read; what changed since your last word has a
// bar beside it. How it is drawn is each view's (views.js, code.js): code, a document, a table, a tree, a picture, a log.
const FILE_LOOK_MS = { working: 700, still: 2500 };
const FILE_TRAIL = 40;
const LOG_END = 1e9; // a log's place while it is followed: past whatever its end is by then

/**
 * A tab's file. Kept over a reload: `path`, `ref` (the branch it is on alone), `said` (the word the chat used for it),
 * `line` and `to` (asked for), `keep`, `source` (its text rather than the view of it), `trail` (what Back returns to),
 * `top` (where it is to stand once drawn; `place`, where it stands now, as a box out of sight cannot say).
 * The page's alone: `show` (a covered file asked for), `net` (the internet allowed to a page), `end` (the end of a large one), `sid`, `box`, `file` (the last
 * answer), `text`, `base` and `wordAt` (the text at your last word), `view` (what draws it), `lookAt`.
 * @typedef {{ key: string, path: string, ref?: string | null, said?: string | null,
 *   line?: number | null, to?: number | null, keep?: boolean, source?: boolean | null, trail: any[], show?: boolean, net?: boolean, end?: boolean, sid?: string,
 *   box?: HTMLElement | null, body?: HTMLElement, bar?: any, file?: any, text?: string | null, base?: string | null,
 *   wordAt?: any, view?: any, lookAt?: number, asking?: number, top?: number | null, place?: number | null, sel?: { from: number, to: number } | null }} FileTab
 */
/** @type {Map<string, Map<string, FileTab>>} chat id → its files, by their tabs' key */
const fileTabs = new Map();

/** @param {{ path: string, ref?: string | null }} spec */
const fileKey = ({ path, ref }) => `file:${ref ? `@${ref}:` : ''}${path}`;
const fileOn = (session, key) => fileTabs.get(session?.id)?.get(key) || null;
const fileName = path => path.replace(/\/+$/, '').split('/').pop() || '/';
const fileDir = path => path.replace(/\/+$/, '').split('/').slice(0, -1).join('/') || '/';

/** What of a tab a reload brings back, and ⇧⌘T. @param {FileTab} tab */
const fileKept = ({ key, path, ref, said, line, to, keep, source, end, trail, top, place }) => ({
  ...{ key, path, ref, said, line, to, keep, source, end, trail },
  top: top ?? place ?? null, // not drawn yet, where it was to stand
});

const filesKept = () => [...fileTabs].map(([id, files]) => [id, [...files.values()].map(fileKept)]);

function filesBack(kept) {
  for (const [id, files] of kept || []) fileTabs.set(id, new Map(files.map(tab => [tab.key, tab])));
}

/** Where a tab stands now, for Back. */
const fileSpot = tab => ({
  ...{ path: tab.path, ref: tab.ref, said: tab.said, source: tab.source },
  line: tab.line || null,
  to: tab.to || null,
  top: tab.body?.scrollTop || 0,
});

/** A tab given another file: its key, its place in the strip and in its pane are the new one's. */
function fileSwap(session, tab, spec, back = false) {
  const files = fileTabs.get(session.id);
  const key = fileKey(spec);
  const was = tab.key;

  if (!back) tab.trail = [...tab.trail, fileSpot(tab)].slice(-FILE_TRAIL);

  if (key !== was) {
    files.delete(was);
    files.set(key, tab);

    xTabs.set(
      session.id,
      (xTabs.get(session.id) || []).map(one => (one === was ? key : one)),
    );

    tabBecomes(session, was, key);
  }

  fileSet(tab, { ...spec, key });
}

/** A tab's file as asked for, nothing of the one before it left. */
function fileSet(tab, spec) {
  const { key, path, ref = null, said = null, line = null, to = null, source = null, top = null } = spec;

  Object.assign(tab, {
    key,
    path,
    ref,
    said,
    line,
    to,
    source,
    top,
    show: false,
    net: false,
    end: isLog(path),
    sel: null,
    place: null,
    endHigh: 0, // the pane's height as a log was last seen at its end
  });

  Object.assign(tab, { file: null, text: null, base: null, wordAt: null, lookAt: 0, asking: 0 });
}

/** A file on a tab behind the one in front, yours from the start; one on a tab already stays as it is. */
function fileBehind(session, spec) {
  const key = fileKey(spec);
  const open = xTabs.get(session.id) || [];

  if (open.includes(key)) return;
  const tab = /** @type {FileTab} */ ({ key, path: spec.path, trail: [], keep: true });

  fileSet(tab, { ...spec, key });
  fileTabs.get(session.id).set(key, tab);
  xTabs.set(session.id, [...open, key]);

  if (isSplit(session)) {
    if (!homes.has(session.id)) homes.set(session.id, new Map());
    homes.get(session.id).set(key, besideChat(session));
  }

  if (session.id === state.current) syncTerm(session);
}

/**
 * A file, or a folder, opened beside the chat, or put on show where it is; `way` 'behind' leaves you where you are.
 * @param {any} session
 * @param {{ path: string, ref?: string | null, said?: string | null, line?: number | null,
 *   to?: number | null }} spec
 * @param {string} [way]
 */
function openFile(session, spec, way = 'beside') {
  if (!fileTabs.has(session.id)) fileTabs.set(session.id, new Map());
  if (way === 'behind') return fileBehind(session, spec);
  const files = fileTabs.get(session.id);
  const key = fileKey(spec);
  const open = xTabs.get(session.id) || [];
  const loose = open.map(one => files.get(one)).find(tab => tab && !tab.keep);

  if (open.includes(key) && files.has(key)) {
    const tab = files.get(key);

    if (tab.file?.kind === 'lost') tab.lookAt = 0; // refused till now, it may be named since

    if (spec.line) {
      Object.assign(tab, { line: spec.line, to: spec.to || null, sel: null, source: tab.source ?? null });
      if (fileViews(tab.path).length && !tab.source) {
        fileSource(tab, true);
      } // a line is one of its text
      else tab.view?.go?.();
    }
  } else if (loose) fileSwap(session, loose, spec);
  else {
    const tab = /** @type {FileTab} */ ({ key, path: spec.path, trail: [] });

    fileSet(tab, { ...spec, key });
    files.set(key, tab);
  }

  openXTab(session, key);
}

/** Another file in the same tab: a folder's row, the way up, a document's link. One on a tab of its own is shown there. */
function fileGo(tab, spec, back = false) {
  const session = state.sessions.get(tab.sid);
  const key = fileKey(spec);

  if (!session) return;
  if (key !== tab.key && fileOn(session, key)) return openFile(session, spec);
  fileSwap(session, tab, spec, back);
  syncTerm(session);
}

function fileBack(tab) {
  const last = tab.trail.at(-1);

  if (!last) return;
  tab.trail = tab.trail.slice(0, -1);
  fileGo(tab, last, true);
}

/** Yours from now on: the next file opened gets a tab of its own. */
function fileKeep(tab) {
  if (tab.keep) return;
  tab.keep = true;
  const session = state.sessions.get(tab.sid);

  if (!session) return;
  renderTabs(session);
  keepTabsSoon();
}

function fileLetGo(tab) {
  if (tab.body) extLetGo(tab.body);
  tab.view?.close?.();
  tab.bar?.close();
  tab.box?.remove();
  Object.assign(tab, { box: null, body: null, bar: null, view: null, file: null });
}

// ---- its box -----------------------------------------------------------------------------------------------------------
function fileBox(tab) {
  if (tab.box) return tab.box;

  const box = document.createElement('div');

  box.className = 'fview';
  box.innerHTML = '<div class="fvhead"></div><div class="fvbody"></div>';
  tab.box = box;
  tab.body = box.querySelector('.fvbody');
  tab.bar = tabBar(box.querySelector('.fvhead'), {}, 'file');

  tab.body.addEventListener('wheel', () => fileKeep(tab), { passive: true });

  tab.body.addEventListener(
    'scroll',
    () => {
      const { scrollTop, clientHeight, scrollHeight } = tab.body;

      if (!clientHeight) return;
      // a log at its end, its pane another height since: no scroll of yours, and its view goes to the end again (toEnd)
      if (tab.place === LOG_END && tab.endHigh !== clientHeight) return;
      tab.place = isLog(tab.path) && scrollTop + clientHeight >= scrollHeight - 36 ? LOG_END : scrollTop;
      tab.endHigh = clientHeight;
    },
    { passive: true },
  );

  tab.body.addEventListener('pointerdown', event => {
    if (!(/** @type {Element} */ (event.target).closest('[data-go], a, button'))) fileKeep(tab);
  });

  box.addEventListener('keydown', event => {
    if (
      event.metaKey !== event.ctrlKey &&
      cmdHeld(event) &&
      keyOf(event) === 'KeyA' &&
      !event.shiftKey &&
      !event.altKey
    ) {
      event.preventDefault();
      getSelection().selectAllChildren(tab.body);
    } else if (/^(?:Arrow(?:Up|Down)|Page(?:Up|Down)|Home|End| )$/.test(event.key)) {
      if (tab.file?.kind !== 'folder') fileKeep(tab);
      else if (folderKey(tab, event)) event.preventDefault();
    }
  });

  tab.body.addEventListener('click', event => filePress(tab, event));
  return box;
}

/** A press on what leads somewhere: a folder's row, a name on the way up, a document's own link. */
function filePress(tab, event) {
  const at = /** @type {Element} */ (event.target);
  const go = /** @type {HTMLElement} */ (at.closest('[data-go]'));
  const link = /** @type {HTMLElement} */ (at.closest('a[data-raw]'));
  const head = at.closest('.fvdoc a[href^="#"]');

  if (!go && !link && !head) return;
  event.preventDefault();
  event.stopPropagation();
  if (head) return docGo(tab.body, head);

  if (go) return filePass(tab, { path: go.dataset.go, said: tab.said }, go);
  const { path, line, to } = pathParts(unURI(link.dataset.raw).replace(/\?[^#]*/, ''));

  if (!path) return;
  const file = normPath(path.startsWith('/') ? path : `${fileDir(tab.path)}/${path}`);

  filePass(tab, { path: file, ref: tab.ref, said: tab.said, line, to }, link);
}

/** On from a tab, as the press says (click.js): in it, on a tab behind, or in your editor. */
function filePass(tab, spec, at) {
  const way = wayOf();
  const session = state.sessions.get(tab.sid);

  if (way === 'beside') return fileGo(tab, spec);
  if (way === 'behind') return session && openFile(session, spec, way);
  openPath(fileUrl(spec.path, spec.line), at);
}

/** The files a chat's panes show, each box in its pane; the rest hidden, those of no tab let go. */
function filePlace(session, place) {
  for (const [id, files] of fileTabs) {
    const open = xTabs.get(id) || [];

    for (const [key, tab] of files) {
      if (open.includes(key)) continue;
      fileLetGo(tab);
      files.delete(key);
    }

    if (!files.size) fileTabs.delete(id);
  }

  const shown = new Set();

  place.forEach((key, half) => {
    const tab = GEL[half] && fileOn(session, key);

    if (!tab) return;
    const fresh = !tab.box;

    tab.sid = session.id;
    const box = fileBox(tab);

    Object.assign(box.dataset, { tab: key, chat: session.id }); // as a plugin's tab says it, for a page over it (xPageTab)
    const host = $(GEL[half].body);
    const moves = box.parentElement !== host;

    if (moves) host.insertBefore(box, host.firstChild);
    if (box.hidden && tab.file?.kind === 'lost') tab.lookAt = 0; // on show again: a box may have offered it since
    box.hidden = false;
    if (moves && tab.place) tab.body.scrollTop = tab.place; // in another pane it is back at its top
    shown.add(tab);
    if (fresh || !tab.file) fileDraw(tab);
    fileLook(tab);
  });

  const boxes = new Map([...fileTabs.values()].flatMap(files => [...files.values()].map(tab => [tab.box, tab])));

  for (const box of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.fview'))) {
    if (!boxes.has(box)) {
      box.remove();
    } // its chat is gone from the board
    else if (!shown.has(boxes.get(box))) box.hidden = true;
  }

  fileWatch();
}

// ---- looked at again ----------------------------------------------------------------------------------------------------
const filesInSight = () =>
  [...(fileTabs.get(state.current)?.values() || [])].filter(tab => tab.box && !tab.box.hidden && tab.box.isConnected);

let fileTimer = null;

/** The next look, while one is in sight. */
function fileWatch() {
  if (fileTimer || !filesInSight().length) return;

  fileTimer = setTimeout(() => {
    fileTimer = null;
    if (document.visibilityState === 'visible') for (const tab of filesInSight()) fileLook(tab);
    fileWatch();
  }, FILE_LOOK_MS.working);
}

const fileQuery = (tab, more = {}) =>
  new URLSearchParams(
    Object.entries({ path: tab.path, ref: tab.ref, said: tab.said, ...more })
      .filter(([, value]) => value !== null && value !== undefined && value !== false)
      .map(([name, value]) => [name, value === true ? '1' : String(value)]),
  );

const noBase = tab => tab.base === null || tab.base === undefined;

let fileTurn = 0;

/** A tab's file asked for, when it is due; at once, whatever is on its way, with `now`. */
async function fileLook(tab, now = false) {
  const session = state.sessions.get(tab.sid);
  const waits = tab.asking || Date.now() < (tab.lookAt || 0) || (tab.ref && tab.file); // a branch's file moves by your word alone

  if (!session || (waits && !now)) return;
  const turn = (tab.asking = ++fileTurn);
  const { key, file } = tab;

  const more =
    tab.end && file?.ino && !now
      ? { ino: file.ino, from: file.end, mark: file.mark } // a log: what was written since
      : {};

  let given;

  try {
    given = await api(
      'GET',
      `/api/sessions/${tab.sid}/file?${fileQuery(tab, { show: tab.show, end: tab.end, seen: now ? null : file?.tag, base: noBase(tab), ...more })}`,
    );
  } catch (error) {
    // nothing answered (a server starting again): what is on show stands, and is looked at again
    given =
      file && !error.status && !now
        ? { same: true }
        : { kind: 'lost', why: error.message, unnamed: error.body?.unnamed, tag: `lost ${error.message}` };
  }

  if (tab.key !== key || tab.asking !== turn) return; // another file since: its own answer comes
  tab.asking = 0;
  tab.lookAt = Date.now() + (session.status === 'working' ? FILE_LOOK_MS.working : FILE_LOOK_MS.still);
  fileWord(tab);
  if (!given.same && (now || given.tag !== file?.tag)) fileTake(tab, given);
}

/** An answer taken: the first drawn, the next laid over it. */
function fileTake(tab, given) {
  const had = tab.file;

  if (given.kind === 'more') {
    tab.file = { ...had, ...given, kind: 'text', skipped: had.skipped };
    tab.text += given.text;
  } else {
    tab.file = given;
    tab.text = given.text ?? null;
  }

  if (noBase(tab)) tab.base = given.before ?? tab.text;
  delete tab.file.before;
  if (had && had.kind === tab.file.kind && tab.view?.update) tab.view.update();
  else fileDraw(tab);
  fileBarDraw(tab);
}

/** Your last word said since: what changed is counted from the text held till now, so before a look's answer is taken —
 *  what Claude did after it, with the file out of sight, may be in that answer. */
function fileWord(tab) {
  const at = state.sessions.get(tab.sid)?.lastUserAt || null;

  if (tab.wordAt === at) return;
  const first = tab.wordAt === null || tab.wordAt === undefined;

  tab.wordAt = at;
  if (first || tab.base === tab.text) return;
  tab.base = tab.text;
  tab.view?.marks?.();
  fileBarDraw(tab);
}

/** Shown as its text, or as what it is. */
function fileSource(tab, source) {
  tab.source = source;
  fileDraw(tab);
  fileBarDraw(tab);
  keepTabsSoon();
}

// ---- its bar ------------------------------------------------------------------------------------------------------------
const fileLines = ({ from, to }) => (from === to ? `line ${from}` : `lines ${from}–${to}`);

const fileSize = size =>
  size < 1000 ? `${size} B` : size < 1e6 ? `${Math.round(size / 1000)} KB` : `${(size / 1e6).toFixed(1)} MB`;

/** What Claude is given of a file: its name, with the lines picked; the lines themselves where it cannot read them, and the
 *  words selected in a document, which has no lines to name, as a quote. */
function fileGive(tab) {
  const session = state.sessions.get(tab.sid);
  const cwd = session?.cwd;
  const name = cwd && tab.path.startsWith(`${cwd}/`) ? tab.path.slice(cwd.length + 1) : tab.path;
  const words = tab.view?.words?.();
  const lines = words ? null : tab.sel;
  const title = `${words ? 'Words' : lines ? fileLines(lines).replace(/^l/, 'L') : 'All'} of ${fileName(tab.path)}`;

  const at = lines ? `#L${lines.from}${lines.to > lines.from ? `-${lines.to}` : ''}` : '';

  const text = words
    ? `${tab.ref ? `${name} on the branch ${tab.ref}` : atMention(name)}\n${words
        .replace(/\n{3,}/g, '\n\n')
        .split('\n')
        .map(line => `> ${line}`.trim())
        .join('\n')}\n`
    : tab.ref && lines
      ? `${name}, ${fileLines(lines)}, on the branch ${tab.ref}:\n${tab.text
          .split('\n')
          .slice(lines.from - 1, lines.to)
          .join('\n')}\n`
      : tab.ref
        ? `${name} on the branch ${tab.ref} `
        : `${atMention(name)}${at} `;

  giveToChat(tab.sid, { title, text }).catch(error => note(tab.bar.el, `Not given: ${error.message}`, true));
}

function fileBarDraw(tab) {
  if (!tab.bar) return;
  const { file } = tab;
  const folder = file?.kind === 'folder';
  const views = file?.kind === 'text' && !(tab.ref && isPage(tab.path)) ? fileViews(tab.path) : [];
  const text = file?.kind === 'text';
  const changes = tab.view?.changes?.() || 0;
  const lines = text ? tab.text.replace(/\n$/, '').split('\n').length : 0;
  const parent = fileDir(tab.path);

  const sub = [
    tab.ref && `on the branch ${tab.ref} alone`,
    tab.sel && fileLines(tab.sel),
    text && !file.skipped && `${lines.toLocaleString()} line${lines === 1 ? '' : 's'}`,
    text && file.skipped > 0 && `the last ${fileSize(file.size - file.skipped)} of ${fileSize(file.size)}`,
    folder && `${file.entries.length + file.more} inside`,
    !text && !folder && file?.size !== undefined && fileSize(file.size),
  ].filter(Boolean);

  tab.bar.set({
    title: `${fileName(tab.path)}${folder ? '/' : ''}`,
    mono: true,
    tip: `${tab.path}${tab.ref ? `, on the branch ${tab.ref}` : ''}`,
    sub: sub.join(' · '),
    lead: [
      ...(tab.trail.length
        ? [
            {
              id: 'back',
              t: `Back to ${fileName(tab.trail.at(-1).path)}`,
              ic: ICON.back,
              bare: true,
              fn: () => fileBack(tab),
            },
          ]
        : []),
      ...(folder || tab.ref || parent === '/'
        ? []
        : [
            {
              ...{ id: 'folder', t: fileName(parent), ic: FOLDER_ICON, tip: `What is in ${homePath(parent)}` },
              fn: () => fileGo(tab, { path: parent, said: tab.said }),
            },
          ]),
    ],
    items: [
      ...(changes
        ? [
            {
              ...{ id: 'changed', t: `${changes} changed`, tip: 'The next change since your last word' },
              fn: () => tab.view.next(),
            },
          ]
        : []),
      ...(tab.view?.aside && isPage(tab.path)
        ? [
            {
              ...{ id: 'allow', t: 'Allow the internet', on: !!tab.net },
              tip: tab.net
                ? 'It may load from the internet: press to cut it off'
                : 'Cut off from the internet until you press this',
              fn: () => tab.view.allow(),
            },
          ]
        : []),
      ...(views.length
        ? [
            {
              id: 'source',
              t: 'Source',
              on: !!tab.source,
              tip: `Its text, or ${views[0]}`,
              fn: () => fileSource(tab, !tab.source),
            },
          ]
        : []),
      ...(tab.show && text
        ? [
            {
              ...{ id: 'cover', t: 'Cover it', tip: 'Out of sight again' },
              fn: () => {
                tab.show = false;
                fileLook(tab, true);
              },
            },
          ]
        : []),
      ...(file && file.kind !== 'lost'
        ? [
            {
              id: 'give',
              t: 'Give to Claude',
              tip: `${tab.view?.words?.() ? 'The words you selected' : tab.sel ? fileLines(tab.sel) : 'Its name'}, typed and not sent`,
              fn: () => fileGive(tab),
            },
          ]
        : []),
      ...(tab.ref || !file || file.kind === 'lost'
        ? []
        : [
            {
              ...{ id: 'edit', t: 'Edit', tip: `In ${editor().name}, at this line` },
              fn: () => openPath(fileUrl(tab.path, tab.sel?.from || tab.view?.line?.() || tab.line), tab.bar.el),
            },
          ]),
    ],
    more: [
      {
        t: 'Copy its path',
        fn: () => copyText(tab.path).then(ok => note(tab.bar.el, ok ? 'Copied' : 'Could not copy it', !ok)),
      },
      ...(tab.keep ? [] : [{ t: 'Keep this tab', sub: 'the next file opens on its own', fn: () => fileKeep(tab) }]),
    ],
  });
}

// ---- the kind of tab it is ------------------------------------------------------------------------------------------------
const FILE_ICON =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.75h5l3.25 3.25v9.25H4z"/><path d="M8.75 2v3.25H12"/></svg>';

// drawn in a line as what stands beside it, not the launcher's filled one
const FOLDER_ICON =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.75 12.5v-8.75h4.5l1.5 2h6.5v6.75z"/></svg>';

tabKind({
  prefix: 'file:',
  id: 'file',
  label: (session, key) => {
    const tab = fileOn(session, key);
    const path = tab?.path || key.slice(key.indexOf('/'));
    const name = fileName(path);

    const alike = [...(fileTabs.get(session.id)?.values() || [])].some(
      other => other.key !== key && fileName(other.path) === name,
    );

    return {
      t: alike ? `${name} · ${tab?.ref || fileName(fileDir(path))}` : name,
      tip: `${homePath(path)}${tab?.ref ? `, on the branch ${tab.ref}` : ''}${tab && !tab.keep ? '\nThe next file takes this tab: double-click to keep it' : ''}`,
      close: 'Close this file',
      icon: tab?.file?.kind === 'folder' ? FOLDER_ICON : FILE_ICON,
      cls: tab && !tab.keep ? 'loose' : '',
    };
  },
  place: filePlace,
  close: (session, key) => {
    const tab = fileOn(session, key);

    if (!tab) return;
    fileLetGo(tab);
    fileTabs.get(session.id).delete(key);
  },
  was: (session, key) => {
    const tab = fileOn(session, key);

    return tab && fileKept(tab);
  },
  again: (session, key, was) => {
    if (!was) return;
    if (!fileTabs.has(session.id)) fileTabs.set(session.id, new Map());
    fileTabs.get(session.id).set(key, { ...was, keep: true }); // asked for: not the next file's to take
  },
  plus: session =>
    session.cwd ? [{ t: 'Its files', ic: FOLDER_ICON, fn: () => openFile(session, { path: session.cwd }) }] : [],
});

$('#groups').addEventListener('dblclick', event => {
  const strip = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('.ptab.loose'));
  const tab = strip && fileOn(state.sessions.get(state.current), strip.dataset.tab);

  if (tab) fileKeep(tab);
});
