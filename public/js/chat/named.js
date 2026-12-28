// ---- commits and tickets in the words (2026-12-24) ----------------------------------------------------------------
// A commit Claude names is a link to its diff, a ticket one to its page, both beside the chat, in the transcript and over
// its terminal (term-read.js carries the transcript's anchors). Only once known: a hash when git has that commit in the
// chat's folder or its project's repo, asked for all a render added at once, so a hash of elsewhere, an id or a word
// spelled in hex stays text; a ticket when Jira answered for it (the server's shownTickets). In code too, where hashes
// are written; never in part of a word, a path or a branch's name.
const NAMED = /(?<![\w/-]|\w\.)(?:([0-9a-f]{7,40})|([A-Z][A-Z0-9_]{1,9}-[1-9]\d{0,6}))(?![\w-]|[./@]\w)/g;
const SHAS_ASK = 200; // the hashes of one request
const SHA_AGAIN_MS = 60_000; // one git did not know is asked again: it may have been fetched since
const SHA_CHATS = 12;

/** chat → hash as written → { full: the whole one, or null; at } */
const shasHeard = new Map();
const shasWanted = new Map(); // chat → the hashes of the request being put together

/** A whole hash for one a chat's words name, null for none, undefined before git was asked. */
const shaKnown = (sid, sha) => shasHeard.get(sid)?.get(sha)?.full;

/** Hashes asked of git, all that one render wants in a request; the words are drawn again where it knows any. */
function shasAsk(sid, shas) {
  const heard = shasHeard.get(sid);

  const fresh = shas.filter(sha => {
    const had = heard?.get(sha);

    return !had || (!had.full && Date.now() - had.at > SHA_AGAIN_MS);
  });

  if (!fresh.length) return;

  if (!shasWanted.has(sid)) {
    shasWanted.set(sid, new Set());
    setTimeout(() => shasAskNow(sid), 0);
  }

  for (const sha of fresh) shasWanted.get(sid).add(sha);
}

async function shasAskNow(sid) {
  const shas = [...shasWanted.get(sid)];
  const heard = shasHeard.get(sid) || new Map();
  let found = false;

  shasWanted.delete(sid);
  shasHeard.delete(sid);
  shasHeard.set(sid, heard);
  if (shasHeard.size > SHA_CHATS) shasHeard.delete(shasHeard.keys().next().value);

  for (let from = 0; from < shas.length; from += SHAS_ASK) {
    const part = shas.slice(from, from + SHAS_ASK);
    let known = {};

    for (const sha of part) heard.set(sha, { full: heard.get(sha)?.full ?? null, at: Date.now() }); // asked, whatever comes of it

    try {
      ({ known = {} } = await api('POST', `/api/sessions/${sid}/commits`, { shas: part }));
    } catch (error) {
      console.error('[peixairada] the commits a chat names:', error); // they stay words
    }

    for (const [sha, full] of Object.entries(known)) {
      heard.set(sha, { full, at: Date.now() });
      found = true;
    }
  }

  if (found && sid === state.current) namedAgain(state.sessions.get(sid));
}

const ticketWays = inApp ? 'click: beside · ⌘: behind · ⌥: your browser' : 'click: a new tab of this browser';

/** What a run of text names that is known: [{ start, end, href, title }]; the hashes git was not asked for go to `ask`. */
function namedIn(text, session, ask) {
  const out = [];

  for (const { 0: word, 1: sha, 2: key, index: start } of text.matchAll(NAMED)) {
    const end = start + word.length;

    if (key) {
      const ticket = (session.tickets || []).find(one => one.key === key && /^https?:\/\//.test(one.url));

      if (ticket) out.push({ start, end, href: ticket.url, title: `${ticketTip(ticket)}\n${ticketWays}`, named: true });
      continue;
    }

    const full = shaKnown(session.id, sha);

    if (full) {
      out.push({
        start,
        end,
        href: `commit:${full}`,
        title: `Commit ${full.slice(0, 8)}\nclick: its diff beside · ⌘: behind`,
        named: true,
      });
    } else ask?.push(sha);
  }

  return out;
}

/** Anchors for them in what a render added, or in the whole transcript again. A block is read whole: its colours cut a hash
 *  into spans of their own. */
function namedLinks(root, session) {
  if (!session) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const runs = new Map(); // a block, or a text on its own → its text nodes
  const ask = [];

  for (let node; (node = walker.nextNode());) {
    const parent = node.parentElement;

    if (!parent?.closest('.msg .text') || parent.closest('summary, .cbar, .offb, .ansc')) continue;
    const block = parent.closest('pre');

    if (!block && parent.closest('a')) continue;
    const run = runs.get(block || node);

    // never a copy of it: a block has a node a token, tens of thousands in a long one
    if (run) run.push(node);
    else runs.set(block || node, [node]);
  }

  for (const nodes of runs.values()) {
    const links = namedIn(nodes.map(node => node.data).join(''), session, ask);

    // from the last, so the ones before it stand where they were read
    for (const { start, end, href, title } of links.reverse()) {
      const range = document.createRange();
      let at = 0;

      for (const node of nodes) {
        const past = at + node.length;

        if (start >= at && start < past) range.setStart(node, start - at);
        if (end > at && end <= past) range.setEnd(node, end - at);
        at = past;
      }

      const within = /** @type {Element} */ (range.startContainer.parentElement);

      if (within.closest('a') || range.cloneContents().querySelector('a')) continue; // a link already
      const anchor = document.createElement('a');

      anchor.className = 'named';
      anchor.href = href;
      anchor.title = title;
      if (/^https?:/.test(href)) Object.assign(anchor, { target: '_blank', rel: 'noopener' });
      anchor.append(range.extractContents());
      range.insertNode(anchor);
    }
  }

  if (ask.length) shasAsk(session.id, ask);
}

/** The words already drawn, once more is known. */
function namedAgain(session) {
  namedLinks($('#log'), session);
  namedLinks($('#agv'), session);
  if (findsLog(session)) findAgain(); // its marks were on the text as it was
}

/** A commit in the changes tab as it stands, on its strip or not yet: you stay where you are. In sight, the tab is what you
 *  are at, and keeps what it shows. */
function commitBehind(session, sha) {
  if ($('#chg').checkVisibility()) {
    if (changes.commit.get(session.id) === sha) return;
    return note($('#shead'), 'The changes tab is in use: a plain click opens the commit there');
  }

  used('open:commit');
  changes.commit.set(session.id, sha);
  Object.assign(changes, { sel: null, at: 0 });

  if (!changesOpen.has(session.id)) {
    changesOpen.add(session.id);

    if (isSplit(session)) {
      if (!homes.has(session.id)) homes.set(session.id, new Map());
      homes.get(session.id).set('changes', besideChat(session));
    }
  }

  if (session.id === state.current) syncTerm(session);
}

/** A commit or a ticket pressed, in the transcript or over the terminal: beside the chat, behind or, a ticket, outside
 *  (click.js). A commit has no page but the board's. False for any other address. */
function namedOpen(session, href, way = wayOf()) {
  const sha = /^commit:([0-9a-f]{40,64})$/.exec(href)?.[1];

  if (!session) return false;

  if (sha) {
    if (way === 'behind') commitBehind(session, sha);
    else openCommit(session.id, sha);
    return true;
  }

  if (!inApp || !(session.tickets || []).some(ticket => ticket.url === href)) return false; // a browser's own new tab
  used('open:ticket');
  if (way === 'out') post({ type: 'external', url: href });
  else if (way === 'behind') openBehind(session, null, href);
  else openPageTab(session, pageTab(session, href) || pageKey(session, href));
  return true;
}
