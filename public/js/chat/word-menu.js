// ---- a right-click on a thing in the words (2026-12-24) --------------------------------------------------------------
// A file, a commit, a ticket, a PR, a block or a table, in the transcript and over Claude's terminal, has the board's
// menu: opened beside the chat, in the editor, in the Finder, copied, or given to Claude, whose words you read first. A
// table copies as rows, tab-separated and as HTML, so a sheet takes it. Anywhere else, and on words you have selected,
// the Mac's own menu, as before.
//
// Over a terminal the press is stopped before xterm hears of it: Claude Code asks for every mouse event, and a right-click
// it was sent did something of its own. One on no thing goes on to it, as ever.
const copyRow = (label, text, at) => ({
  t: label,
  fn: () => copyText(text).then(ok => note(at, ok ? 'Copied' : 'Could not copy it', !ok)),
});

/** Given to the chat's Claude by its sheet (chat/give.js): the text whole, yours to change, then typed, not sent. */
const askRow = (session, title, text, at) => ({
  t: 'Ask Claude about it…',
  sub: 'typed into this chat, unsent',
  fn: () => giveToChat(session.id, { title, text }).catch(error => note(at, `Not given: ${error.message}`, true)),
});

/** A file's, by its address, or by the word the chat named it with where paths.js has said what that is: several files
 *  of the name open by their list, one on a branch alone is in no folder to edit or to show. */
function pathMenuRows(session, href, word, at) {
  const { path, line } = pathParts(filePath(href));
  const kind = (word && pathSaid(session.id, word)?.kind) || 'file';
  const said = kind === 'several' ? word : `${pathShort(session.id, path)}${line ? `:${line}` : ''}`;

  const open = way => {
    if (word) return openPlace(session.id, word, at, way);
    used('open:file');
    openFile(session, { path, line, said: path }, way);
  };

  return [
    { t: 'Open it beside', fn: () => open('beside') },
    ...(kind === 'branch'
      ? []
      : [{ t: `Open it in ${editor().name}`, fn: () => (word ? open('out') : openPath(href, at)) }]),
    ...(kind === 'several' || kind === 'branch'
      ? []
      : [
          {
            t: 'Show it in the Finder',
            fn: () =>
              api('POST', '/api/finder', { path }).catch(error => note(at, `Not shown: ${error.message}`, true)),
          },
        ]),
    { hr: true },
    copyRow('Copy its path', kind === 'several' ? pathParts(word).path : path, at),
    askRow(session, said, said, at),
  ];
}

function commitRows(session, sha, at) {
  const short = sha.slice(0, 8);

  return [
    { t: 'Open its diff beside', fn: () => openCommit(session.id, sha) },
    { hr: true },
    copyRow('Copy its hash', sha, at),
    askRow(session, `commit ${short}`, `commit ${short}`, at),
  ];
}

const ticketRows = (session, ticket, at) => [
  ...(inApp ? [{ t: 'Open it beside', fn: () => namedOpen(session, ticket.url, 'beside') }] : []),
  {
    t: 'Open it in the browser',
    fn: () => namedOpen(session, ticket.url, 'out') || openExternal(ticket.url, { s: session }),
  },
  { hr: true },
  copyRow('Copy its key', ticket.key, at),
  copyRow('Copy its link', ticket.url, at),
  askRow(session, ticket.key, `${ticket.key}${ticket.summary ? ` (${ticket.summary})` : ''}`, at),
];

function prRows(session, url, at) {
  const pr = (session.prs || []).find(entry => entry.url === url);
  const label = pr?.label || url.replace(/^https:\/\/github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)$/, '$1#$2');

  const rows = pr
    ? prMenuRows(session, url, at)
    : [{ t: 'Open the PR', fn: () => openExternal(url, { s: session }) }, copyRow('Copy its link', url, at)];

  return rows.some(row => row.t === 'Ask Claude about it')
    ? rows
    : [...rows, { hr: true }, askRow(session, label, `${label} ${url}`, at)];
}

/** A link's rows by where it goes; none for a page, which the Mac's menu copies and opens. */
function linkRows(session, { href, word }, at) {
  const sha = /^commit:([0-9a-f]+)$/.exec(href)?.[1];
  const ticket = (session.tickets || []).find(one => one.url === href);
  const pr = href.match(GH_PR)?.[0];

  if (sha) return { kind: 'commit', rows: commitRows(session, sha, at) };
  if (ticket) return { kind: 'ticket', rows: ticketRows(session, ticket, at) };
  if (pr) return { kind: 'pr', rows: prRows(session, pr, at) };

  return /^[a-z-]+:\/\/file\//i.test(href) ? { kind: 'file', rows: pathMenuRows(session, href, word, at) } : null;
}

/** A block's: what its button has, then itself. */
function blockRowsOf(session, pre, at, place) {
  const block = blockOf(session, pre);
  const text = (pre.querySelector('code') || pre).textContent.replace(/\n$/, '');
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1)));
  const offers = block ? blockOffers(block, session).list : [];

  return {
    kind: 'block',
    rows: [
      ...offers.map(offer => ({
        t: offer.label,
        tip: offer.tip,
        ic: offerIcon(offer),
        prod: offer.tone === 'production',
        fn: () => pressOffer(offer, block, { at: $('#shead'), place }),
      })),
      ...(offers.length ? [{ hr: true }] : []),
      copyRow('Copy it', text, at),
      askRow(session, 'a block', `${fence}${pre.dataset.lang || ''}\n${text}\n${fence}\n`, at),
    ],
  };
}

const cellText = cell => cell.textContent.replace(/\s+/g, ' ').trim();

/** A table as rows: tab-separated for a text, HTML for a sheet, its words alone in both. */
function tableText(table) {
  const rows = [...table.rows].map(row => [...row.cells]);

  return {
    text: rows.map(cells => cells.map(cellText).join('\t')).join('\n'),
    html: `<table>${rows.map(cells => `<tr>${cells.map(cell => `<${cell.localName}>${esc(cellText(cell))}</${cell.localName}>`).join('')}</tr>`).join('')}</table>`,
    md: rows
      .map(cells => `| ${cells.map(cell => cellText(cell).replaceAll('|', '\\|')).join(' | ')} |`)
      .flatMap((row, at) => (at === 0 ? [row, `|${' --- |'.repeat(rows[0].length)}`] : [row]))
      .join('\n'),
  };
}

async function copyTable(table, at) {
  const { text, html } = tableText(table);
  let ok;

  try {
    const parts = { 'text/plain': text, 'text/html': html };

    await navigator.clipboard.write([
      new ClipboardItem(
        Object.fromEntries(Object.entries(parts).map(([type, part]) => [type, new Blob([part], { type })])),
      ),
    ]);

    ok = true;
  } catch {
    ok = await copyText(text); // a page that may write text alone
  }

  note(at, ok ? `${table.rows.length} rows copied` : 'Could not copy it', !ok);
}

const tableMenuRows = (session, table, at) => ({
  kind: 'table',
  rows: [
    { t: 'Copy its rows', sub: 'for a sheet, or as text with tabs', fn: () => copyTable(table, at) },
    askRow(session, 'a table', `${tableText(table).md}\n`, at),
  ],
});

/** What is under the pointer in the transcript, as { kind, rows }; nothing on plain words. */
function thingAt(session, target) {
  const link = /** @type {HTMLElement} */ (target.closest('a[href]'));

  if (link) return linkRows(session, { href: link.getAttribute('href'), word: link.dataset.path }, link);
  const box = /** @type {HTMLElement} */ (target.closest('.codebox, .codefold'));
  const pre = box?.querySelector('pre');

  if (pre) return blockRowsOf(session, pre, box, 'words');
  const table = /** @type {HTMLTableElement} */ (target.closest('.text table'));

  return table && tableMenuRows(session, table, table);
}

function thingMenu(thing, event, place) {
  event.preventDefault();

  ctxShow(
    thing.rows.map(row =>
      row.fn
        ? {
            ...row,
            fn: () => {
              used(`menu:${thing.kind}`, { place });
              row.fn();
            },
          }
        : row,
    ),
    event.clientX,
    event.clientY,
    'ctx',
  );
}

// ---- in the transcript
let pressOn = null; // whether the right press came on words you had selected: WebKit selects the word under it by itself

const rightPress = event => event.button === 2 || (event.button === 0 && event.ctrlKey && !onLinux);

document.addEventListener(
  'mousedown',
  event => {
    if (!rightPress(event)) return;
    const sel = getSelection();

    pressOn = {
      had: !sel.isCollapsed,
      on:
        !sel.isCollapsed &&
        [...sel.getRangeAt(0).getClientRects()].some(
          box =>
            event.clientX >= box.left &&
            event.clientX <= box.right &&
            event.clientY >= box.top &&
            event.clientY <= box.bottom,
        ),
    };
  },
  true,
);

/** The transcript's words right-clicked: true when the board's menu is up. */
function wordMenu(event, target) {
  const session = state.sessions.get(state.current);
  const press = pressOn;

  pressOn = null;
  if (!session || press?.on) return false;
  const thing = thingAt(session, target);

  if (!thing) return false;
  if (press && !press.had) getSelection().removeAllRanges(); // the word WebKit took
  thingMenu(thing, event, 'words');
  return true;
}

// ---- over Claude's terminal
/** The cell under the pointer, from 0: its row in sight and its column. */
function cellUnder(tm, event) {
  const cell = tm.xt?._core?._renderService?.dimensions?.css?.cell;
  const screen = tm.xt?.element?.querySelector('.xterm-screen');

  if (!cell?.height || !screen) return null;
  const box = screen.getBoundingClientRect();
  const scale = box.height / (screen.offsetHeight || 1);

  return {
    row: Math.floor((event.clientY - box.top) / (cell.height * scale)),
    col: Math.floor((event.clientX - box.left) / (cell.width * scale)),
  };
}

/** The link there: the one xterm holds, else read off the row, since xterm drops it whenever the row is drawn again. */
function linkThere(tm, event, at) {
  const held = /** @type {{ href?: string, word?: string, text: string } | null} */ (linkUnder(tm));

  if (held || !at) return held;
  const line = tm.xt.buffer.active.viewportY + at.row + 1;
  const place = (row, col) => row * tm.xt.cols + col;
  const here = place(line, at.col + 1);

  return (termWords(tm, line) || []).find(
    ({ range: { start, end } }) => here >= place(start.y, start.x) && here <= place(end.y, end.x),
  );
}

function termThing(tm, event) {
  const session = state.sessions.get(tm.sessionId);

  if (!session || tm.kind !== 'claude' || tm.sessionId !== state.current) return null;
  const at = /** @type {any} */ ({ getBoundingClientRect: () => new DOMRect(event.clientX, event.clientY, 0, 0) }); // what is said later is said where the press was
  const cell = cellUnder(tm, event);
  const link = linkThere(tm, event, cell);

  if (link) return linkRows(session, { href: link.href || link.text, word: link.word }, at);
  const spot = cell && tm.spots?.find(one => cell.row >= one.first && cell.row <= one.last); // where its button found it
  const pre = spot && blockEls.get(spot.id);

  return pre ? blockRowsOf(session, pre, at, 'terminal') : null;
}

/** A half's right-clicks, once a half (xterm.js). Before xterm's own listeners, which are on what is inside it. */
function hookWordMenu(tm) {
  const body = $(tm.el.tbody);
  let thing = null;

  const mine = event => {
    if (thing) event.stopPropagation();
  };

  body.addEventListener(
    'mousedown',
    event => {
      if (!rightPress(event)) return;
      thing = termThing(tm, event);
      mine(event);
      if (thing) event.preventDefault(); // the keys stay where they are
    },
    true,
  );

  body.addEventListener('mouseup', event => rightPress(event) && mine(event), true);

  body.addEventListener(
    'contextmenu',
    event => {
      if (!thing) return;
      mine(event);
      thingMenu(thing, event, 'terminal');
      thing = null;
    },
    true,
  );
}
