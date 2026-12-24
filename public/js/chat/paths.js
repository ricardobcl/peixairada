// ---- what a path in a chat's words is --------------------------------------------------
// A word that may be a path (chatLinks, codePath) is an anchor with no address, `data-path` the word: plain text to the
// eye, till the server says what it is (server/paths.mjs) — one file, several, a folder, a file on a branch alone. The
// paths of all a render added are asked for together, and the anchors get their address where they stand, so no reply
// waits for a repo and no line moves. An answer is kept by chat: a file's for a while, the others' for less, since the
// file Claude names may be the one it is about to write.
const PATH_AT = /^(.*?)(?:#L(\d+)(?:-L?(\d+))?|:(\d+)(?:-(\d+)|:(\d+))?)?$/;
const PATH_KEPT_MS = { file: 300_000, other: 15_000 };
const PATH_ASK_MAX = 1500; // the words of one request
const PATH_LATE_MS = [1500, 4000, 10_000]; // what a slow repo had no time for is asked again
const PATH_CHATS = 12;

/** chat → path → { said, at, asking } : `said` undefined till the first answer, `asking` the promise of the next */
const pathsHeard = new Map();
const pathBatches = new Map(); // chat → the request being put together

/** A word as a path and where in it: `src/app.js:42`, `:42:7`, `:42-50`, `#L42`, `#L42-L50`. */
function pathParts(word) {
  const [, path, first, last, line, until, col] = PATH_AT.exec(word.replace(/#(?!L\d)[^#/]*$/, '')) || ['', word];

  return { path, line: Number(first || line) || null, to: Number(last || until) || null, col: Number(col) || null };
}

function heardOf(sid) {
  const heard = pathsHeard.get(sid) || new Map();

  pathsHeard.delete(sid);
  pathsHeard.set(sid, heard);
  if (pathsHeard.size > PATH_CHATS) pathsHeard.delete(pathsHeard.keys().next().value);
  return heard;
}

/** What a word of a chat's is, as last heard: undefined before the first answer. */
const pathSaid = (sid, word) => pathsHeard.get(sid)?.get(pathParts(word).path)?.said;

/** The request of a chat's paths, sent once the render that wants them is over; its promise is of the answers heard. */
function pathBatch(sid) {
  const had = pathBatches.get(sid);

  if (had) return had;

  const batch = { paths: new Set(), done: null };

  batch.done = new Promise(res => {
    setTimeout(res, 0);
  }).then(async () => {
    pathBatches.delete(sid);
    const paths = [...batch.paths];

    for (let from = 0; from < paths.length; from += PATH_ASK_MAX) {
      await pathsAskNow(sid, paths.slice(from, from + PATH_ASK_MAX), 0);
    }
  });

  pathBatches.set(sid, batch);
  return batch;
}

async function pathsAskNow(sid, words, tries) {
  const heard = heardOf(sid);
  let answers = [];
  let late = words.map((_, index) => index); // no answer at all: every one of them

  try {
    ({ answers, late } = await api('POST', `/api/sessions/${sid}/paths`, { words }));
  } catch (error) {
    if (!state.sessions.has(sid)) return; // the chat has gone, and its links with it
    if (tries === PATH_LATE_MS.length) console.error('paths', error);
  }

  const later = new Set(late);

  words.forEach((path, index) => {
    const had = heard.get(path);
    const said = later.has(index) ? had?.said : answers[index];

    heard.set(path, { said, at: Date.now(), asking: null });
  });

  pathsDress(sid);
  if (!late.length || tries === PATH_LATE_MS.length) return;

  setTimeout(
    () =>
      pathsAskNow(
        sid,
        late.map(index => words[index]),
        tries + 1,
      ),
    PATH_LATE_MS[tries],
  );
}

/** Asks for those of a chat's words not heard of, or not lately. Resolves once they have been. */
function pathsAsk(sid, words) {
  if (!state.sessions.has(sid)) return Promise.resolve();
  const heard = heardOf(sid);
  const waits = new Set();

  for (const word of words) {
    const { path } = pathParts(word);
    const had = heard.get(path);
    const kept = PATH_KEPT_MS[had?.said?.kind === 'file' ? 'file' : 'other'];

    if (had?.asking) waits.add(had.asking);
    if (had && (had.asking || Date.now() - had.at < kept)) continue;

    const batch = pathBatch(sid);

    batch.paths.add(path);
    heard.set(path, { said: had?.said, at: had?.at || 0, asking: batch.done });
    waits.add(batch.done);
  }

  return Promise.all(waits);
}

/** A word's address, and what a link of it says it does; null where it is no link. `bare`: a name in a sentence, a link
 *  only where one file has it. */
function pathLink(sid, word, bare = false) {
  const said = pathSaid(sid, word);

  if (!said || (bare && said.kind !== 'file')) return null;
  const { line, col } = pathParts(word);
  const path = said.path || said.files[0].path;
  const href = fileUrl(path, line, col);

  if (said.kind === 'several') return { said, href, title: `${said.count} files have this name: pick one` };
  if (said.kind === 'branch') return { said, href, title: `On the branch ${said.ref} alone` };
  return { said, href, title: `Open ${filePath(href)} in ${editor().name}` };
}

function pathDress(anchor, sid) {
  const word = anchor.dataset.path;
  const link = pathLink(sid, word, 'bare' in anchor.dataset);

  if (!link) {
    // a stretch of code with spaces that is no path as a whole: the paths in it
    if (pathSaid(sid, word) === null && anchor.parentElement?.localName === 'code' && /\s/.test(word)) {
      const text = document.createTextNode(anchor.textContent);

      anchor.replaceWith(text);
      linkText(text, sid);
      return;
    }

    if (anchor.hasAttribute('href')) {
      anchor.removeAttribute('href');
      anchor.removeAttribute('title');
      delete anchor.dataset.tip;
    }

    return;
  }

  if (anchor.getAttribute('href') !== link.href) anchor.setAttribute('href', link.href);
  if ((anchor.dataset.tip ?? anchor.title) !== link.title) anchor.title = link.title;
}

/** The anchors of a chat's paths, as the answers have them now. */
function pathsDress(sid) {
  if (sid !== state.current) return;

  for (const anchor of document.querySelectorAll('#log a[data-path], #agv a[data-path]')) pathDress(anchor, sid);
}

/** A stretch of inline code that may be a path as a whole: brackets and spaces are a path's here, as they are not in a
 *  sentence, and a name with no ending is one of those a repo has. */
function codePath(text) {
  if (text.length > 400 || /^[\s-]|\s$|[\n*?<>|"'`\\;{}=]|\.\.\.|:\/\//.test(text)) return false;
  const { path } = pathParts(text);

  if (path.startsWith('/')) return PATH_ROOTS.test(path) || EXT_RE.test(path);
  if (/\s/.test(path)) return /^[^\s/]+\/.*\.[A-Za-z]\w{0,7}$/.test(path);
  if (path.includes('/')) return /\w/.test(path);
  return /^\.[A-Za-z][\w.-]*$|^[\w@+-][\w.@+-]*\.[A-Za-z]\w{0,7}$|^[A-Z]\w*file$|^(?:LICENSE|README|CODEOWNERS)$/.test(
    path,
  );
}

/** Every path of what a render added asked for, and dressed as far as they are known. */
function pathsIn(root, sid) {
  const anchors = [...root.querySelectorAll('a[data-path]')];

  if (!anchors.length || !sid) return;
  for (const anchor of anchors) pathDress(anchor, sid);

  pathsAsk(
    sid,
    anchors.map(anchor => anchor.dataset.path),
  );
}

/** A path's link pressed where the answer is not one file here: a list to pick from, or a word on where it is. True when
 *  that was all. `at`: what it is said beside. */
function pathMore(sid, word, at) {
  const said = pathSaid(sid, word);
  const { line, to } = pathParts(word);
  const session = state.sessions.get(sid);

  if (said?.kind === 'branch' && session) {
    openFile(session, { path: said.path, ref: said.ref, line, to });
    return true;
  }

  if (said?.kind !== 'several') return false;
  const rect = at.getBoundingClientRect();

  ctxShow(
    said.files.map(file => ({
      t: pathShort(sid, file.path),
      sub: file.touched ? 'this chat read it or wrote it' : undefined,
      fn: () => session && openFile(session, { path: file.path, said: word, line, to }),
    })),
    rect.left,
    rect.bottom + 4,
    'path',
  );

  return true;
}

/** A path as said to you: from the chat's folder, or from home. */
function pathShort(sid, path) {
  const cwd = state.sessions.get(sid)?.cwd;

  return cwd && path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : homePath(path);
}
