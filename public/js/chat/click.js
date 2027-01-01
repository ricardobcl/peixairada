// ---- a press on a link (2026-12-24) ---------------------------------------------------------------------------------
// The same wherever the link is: the transcript, a terminal, a card. A click opens a file, a GitHub page or a page of
// this Mac beside the chat; ⌘-click opens it on a tab behind, and you stay where you are; ⌥-click opens it outside, in
// your editor or your browser. Any other site goes where Settings › General › Links says. A link at rest under the pointer says so.
/** Where the press this runs in sends what it opens: 'beside', 'behind' or 'out'. ⇧⌘ comes to the front, as a click. */
function wayOf(event = window.event) {
  if (!(event instanceof MouseEvent)) return 'beside';
  return event.altKey ? 'out' : cmdHeld(event) && !event.shiftKey ? 'behind' : 'beside';
}

/** A page this Mac serves — a dev server's — but the board's own. */
function localPage(url) {
  try {
    const { protocol, hostname, port } = new URL(url);

    return (
      /^https?:$/.test(protocol) &&
      /^(?:localhost|[\w-]+\.localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1\])$/.test(hostname) &&
      port !== location.port
    );
  } catch {
    return false; // no address
  }
}

/** The places a press can send a link to, in words. `path`: it is a file's; `tm`, the terminal it is in. */
function linkWays(url, path = false, tm = null) {
  if (path) return `click: beside · ⌘: behind · ⌥: in ${editor().name}`;
  if (/^mailto:/i.test(url)) return 'click: a new mail';
  if (!IN_PANE.test(url)) return '';
  if (tm && slackHere(tm, url)) return `click: its thread, here · ⌥: ${slackByApp() ? 'Slack’s app' : 'beside'}`;
  if (slackOn() && slackTarget(url)) return slackByApp() || !inApp ? 'click: Slack' : 'click: beside · ⌥: Slack’s app';
  if (!inApp) return 'click: a new tab of this browser';
  return inBoard(url) ? 'click: beside · ⌘: behind · ⌥: your browser' : 'click: your browser';
}

/** What a link says under the pointer: its title, or its address, and where a press sends it. */
function linkTip({ href = '', title = '', path = false, tm = null }) {
  const ways = linkWays(href, path, tm);
  const [, host = '', rest = ''] = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(href) || [];
  const said = title || `${host}${rest.length > 60 ? `${rest.slice(0, 60)}…` : rest.replace(/\/$/, '')}`;

  return [said, ways].filter(Boolean).join('\n');
}

/** The words of a link of the transcript's, a document's or an agent's; its title's own where it says more than that. */
function linkSaid(anchor, title) {
  if (/\nclick:/.test(title || '')) return title;
  return linkTip({ href: anchor.getAttribute('href') || '', title: title || '', path: 'path' in anchor.dataset });
}

/** A file sent where a press says: beside, behind, or to your editor, which has none that is on a branch alone. */
function sendFile(session, spec, way, at) {
  if (way !== 'out') {
    used('open:file');
    return openFile(session, spec, way);
  }

  if (!spec.ref) return openPath(fileUrl(spec.path, spec.line, spec.col), at);
  used('open:file', { failed: true });
  note(at, `It is on the branch ${spec.ref} alone: no folder here has it for ${editor().name}`);
}

/** A path the chat named, pressed: the file beside, behind, or in your editor; several of the name are a list to pick
 *  from, one on a branch alone opens from it. `at`: what is said is said beside it. */
function openPlace(sid, word, at, way = wayOf()) {
  const session = state.sessions.get(sid);
  const said = pathSaid(sid, word);

  if (!session || !said) return;
  const { line, to, col } = pathParts(word);
  const go = path => sendFile(session, { path, said: word, line, to, col }, way, at);

  if (said.kind === 'branch') return sendFile(session, { path: said.path, ref: said.ref, line, to }, way, at);
  if (said.kind !== 'several') return go(said.path);
  const rect = at.getBoundingClientRect();

  ctxShow(
    said.files.map(file => ({
      t: pathShort(sid, file.path),
      sub: file.touched ? 'this chat read it or wrote it' : undefined,
      fn: () => go(file.path),
    })),
    rect.left,
    rect.bottom + 4,
    'path',
  );
}

/** A link of a chat's, on its card or in a row: beside, its chat is opened first; behind or outside, you stay. */
function openOf(id, open) {
  if (id && id !== state.current && state.sessions.has(id) && wayOf() === 'beside') openSession(id);
  open(state.sessions.get(id) || state.sessions.get(state.current));
}
