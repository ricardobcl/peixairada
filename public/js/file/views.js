// ---- what a file is shown as (2026-12-24) --------------------------------------------------------------------------
// By its name: a document drawn, a table, a tree, a picture, each with Source for its text; anything else its text
// (code.js). A folder is a list, with the way up over it. What is not shown says why, and what can be done instead.
const isLog = path => /\.(?:log|out|err)(?:\.\d+)?$/i.test(path);
const isPicture = path => /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|heic)$/i.test(path);
const TABLE_ROWS = 500; // drawn at first, and at each press of its more

const FILE_VIEWS = [
  { like: /\.(?:md|markdown|mdx)$/i, say: 'drawn as a document', draw: docView },
  { like: /\.(?:csv|tsv)$/i, say: 'as a table', draw: tableView },
  { like: /\.(?:json|geojson|webmanifest)$/i, say: 'as a tree', draw: treeView },
  { like: /\.svg$/i, say: 'as a picture', draw: pictureView },
  { like: /\.html?$/i, say: 'as the page it is', draw: pageView },
];

/** What a file can be shown as, but for its text: in words, for its switch. */
const fileViews = path => FILE_VIEWS.filter(({ like }) => like.test(path)).map(({ say }) => say);

function fileDraw(tab) {
  if (!tab.body) return;
  const { file, body } = tab;
  const keys = tab.box.contains(document.activeElement) && document.activeElement !== tab.box;

  extLetGo(body);
  tab.view?.close?.();
  tab.view = null;
  body.className = 'fvbody';
  if (!file) return void setTimeout(() => !tab.file && tab.body === body && fileSays(tab, 'Reading it…'), 400);
  body.replaceChildren();
  body.scrollTop = 0;

  if (file.kind === 'folder') tab.view = folderView(tab);
  else if (['binary', 'large'].includes(file.kind) && isPicture(tab.path)) tab.view = pictureView(tab);
  else if (['binary', 'large'].includes(file.kind) && isAside(tab)) tab.view = pageView(tab);
  else if (file.kind !== 'text') tab.view = plainSay(tab);
  else {
    const as = FILE_VIEWS.find(({ like }) => like.test(tab.path));
    const drawn = !tab.source && !tab.line && !(tab.ref && isPage(tab.path)) && as; // a branch's page has nothing beside it

    if (tab.source === null || tab.source === undefined) tab.source = !drawn;
    tab.view = drawn ? drawn.draw(tab) : codeView(tab);
  }

  if (tab.view) {
    if (tab.top) body.scrollTop = tab.top;
    tab.top = null;
  } // words in its place (lost, covered) leave it for the file

  if (keys) tab.box.focus({ preventScroll: true });
  if (file.kind !== 'text' || !tab.source) findDrawn('file');
}

const button = (label, fn) => {
  const el = document.createElement('button');

  el.type = 'button';
  el.className = 'btn';
  el.textContent = label;
  el.addEventListener('click', fn);
  return el;
};

/** Words where a file would be, and what can be done about it. */
function fileSays(tab, words, ...buttons) {
  const box = document.createElement('div');
  const said = document.createElement('p');

  box.className = 'fvsay';
  said.textContent = words;
  box.append(said, ...(buttons.length ? [Object.assign(document.createElement('div'), { className: 'fvbtns' })] : []));
  box.lastElementChild.append(...buttons);
  tab.body.replaceChildren(box);
}

function plainSay(tab) {
  const { file } = tab;

  if (file.kind === 'covered') {
    fileSays(
      tab,
      `${file.why}. Its text stays covered until you ask for it.`,
      button('Show', () => {
        tab.show = true;
        used('press:fileShow');
        fileLook(tab, true);
      }),
    );
  } else if (file.kind === 'large') {
    fileSays(
      tab,
      `${fileSize(file.size)} is too large to show whole.`,
      button('Show its end', () => {
        tab.end = true;
        fileLook(tab, true);
      }),
    );
  } else if (file.kind === 'binary') fileSays(tab, 'This is not text, so there is nothing to read here.');
  else {
    fileSays(
      tab,
      file.unnamed // you opened it from a box, and the server that offered it there is gone
        ? 'It is outside the chat’s folder, and shown once you open it from the box. A restart of the board forgets that.'
        : `${file.why.replace(/[.]$/, '')}.`,
      ...(tab.trail.length ? [button('Back', () => fileBack(tab))] : []),
      ...(file.unnamed
        ? [
            button('Open the box', () => {
              used('press:fileBox');
              openBlank(state.sessions.get(tab.sid), undefined, tab.path);
            }),
          ]
        : []),
      button('Look again', () => fileLook(tab, true)),
    );
  }

  return null;
}

// ---- a folder -----------------------------------------------------------------------------------------------------------
/** The way up from a path, each a folder of the chat's: from its project's on, or from the folder itself. */
function fileWay(tab) {
  const session = state.sessions.get(tab.sid);
  const under = dir => dir && (tab.path === dir || tab.path.startsWith(`${dir}/`));

  const top =
    [projDir(session?.cwd), session?.cwd].filter(under).sort((left, right) => left.length - right.length)[0] ||
    tab.path;

  const rest = tab.path.slice(top.length).split('/').filter(Boolean);

  return [top, ...rest.map((_, index) => `${top}/${rest.slice(0, index + 1).join('/')}`)];
}

function folderView(tab) {
  const draw = () => {
    const { entries, more } = tab.file;
    const way = fileWay(tab);
    const at = tab.body.querySelector('.fvrow:focus')?.textContent;

    tab.body.innerHTML = `<nav class="fvway" aria-label="The way up">${way
      .map((path, index) =>
        index === way.length - 1
          ? `<b aria-current="page">${esc(fileName(path))}</b>`
          : `<button type="button" data-go="${esc(path)}">${esc(fileName(path))}</button><i aria-hidden="true">/</i>`,
      )
      .join('')}</nav><div class="fvlist">${entries
      .map(
        ({ name, folder, size, link }) =>
          `<button type="button" class="fvrow${name.startsWith('.') ? ' hid' : ''}" data-go="${esc(`${tab.path.replace(/\/$/, '')}/${name}`)}">${folder ? ICON.folder : FILE_ICON}<span>${esc(name)}</span>${link ? '<small>a link</small>' : ''}${size === undefined ? '' : `<small>${fileSize(size)}</small>`}</button>`,
      )
      .join(
        '',
      )}${entries.length ? '' : '<p class="fvnone">Nothing in it</p>'}${more ? `<p class="fvnone">and ${more.toLocaleString()} more</p>` : ''}</div>`;

    if (at) {
      [...tab.body.querySelectorAll('.fvrow')].find(row => row.textContent === at)?.focus({ preventScroll: true });
    }
  };

  draw();
  return { update: draw };
}

/** ↑ and ↓ over a folder's rows. True when it took the key. */
function folderKey(tab, event) {
  const rows = [...tab.body.querySelectorAll('.fvrow')];
  const way = { ArrowDown: 1, ArrowUp: -1 }[event.key];

  if (!rows.length || !way) return false;
  const at = rows.indexOf(document.activeElement);

  rows[at < 0 ? (way > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + way))].focus();
  return true;
}

// ---- a document --------------------------------------------------------------------------------------------------------
const pictureUrl = (tab, path) =>
  keyed(`/api/sessions/${tab.sid}/picture?${fileQuery({ ...tab, path }, { tag: tab.file?.tag })}`);

/** A document drawn. Each look lays the new text over the old, block by block: one that is what it was keeps its node, and
 *  with it the words you selected and the code you unfolded; the block you read at the top is held where it is. */
function docView(tab) {
  const doc = document.createElement('div');

  /** @type {{ node: any, html: string }[]} each as it was drawn, before its pictures and links were seen to */
  let blocks = [];

  const shows = ({ node }) => node instanceof Element;
  const topOf = ({ node }) => node.getBoundingClientRect().top;
  const written = list => list.map(({ html }) => html);

  function lay(html) {
    const made = document.createElement('template');

    made.innerHTML = html;

    // a picture that is a block itself gets a box: it takes its link's place, and the box stays the block
    for (const link of [...made.content.children].filter(el => el.matches('a[data-pic]'))) {
      const box = document.createElement('span');

      link.replaceWith(box);
      box.append(link);
    }

    const now = [...made.content.childNodes].map(node => ({
      node,
      html: node instanceof Element ? node.outerHTML : node.textContent,
    }));

    const { puts, cuts } = lineEdits(written(blocks), written(now));
    const put = new Set(puts.map(([, at]) => at));
    const cut = new Set(cuts.map(([at]) => at));
    const kept = blocks.filter((_, at) => !cut.has(at)).values();

    for (const [before, at] of puts) doc.insertBefore(now[at].node, blocks[before]?.node || null);
    for (const at of cut) blocks[at].node.remove();
    blocks = now.map((block, at) => (put.has(at) ? block : kept.next().value));
  }

  const draw = () => {
    const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(tab.text);

    const rendered = md(
      front ? `\`\`\`yaml\n${front[1]}\n\`\`\`\n${tab.text.slice(front[0].length)}` : tab.text,
      fileDir(tab.path),
      true,
    );

    const was = blocks;
    const edge = tab.body.getBoundingClientRect().top;
    const read = was.findIndex(block => shows(block) && block.node.getBoundingClientRect().bottom > edge);
    const stood = read < 0 ? 0 : topOf(was[read]);

    doc.className = `fvdoc text ${rendered.cls}`;
    lay(rendered.html);

    // one that stays may show another picture by now
    for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (doc.querySelectorAll('img[data-own]'))) {
      img.src = pictureUrl(tab, img.dataset.own);
    }

    // a picture that is a file beside it is shown; one elsewhere is a link, as in a chat
    for (const link of /** @type {NodeListOf<HTMLElement>} */ (doc.querySelectorAll('a[data-pic]'))) {
      const { pic } = link.dataset;

      if (ABS_URL.test(pic) || !isPicture(pic.replace(/[?#].*$/, ''))) continue;
      const img = document.createElement('img');
      const path = unURI(pic.replace(/[?#].*$/, ''));

      img.dataset.own = normPath(path.startsWith('/') ? path : `${fileDir(tab.path)}/${path}`);
      img.src = pictureUrl(tab, img.dataset.own);
      img.alt = link.textContent.replace(/^\S+ /, '');
      img.addEventListener('error', () => img.replaceWith(link), { once: true });
      link.replaceWith(img);
    }

    for (const link of /** @type {NodeListOf<HTMLElement>} */ (doc.querySelectorAll('a[data-raw]:not([data-path])'))) {
      link.dataset.path = '';
      link.title = homePath(filePath(link.getAttribute('href')));
    }

    const now = read < 0 ? null : blocks.slice(lineMoved(written(was), written(blocks), read + 1) - 1).find(shows);

    if (now) tab.body.scrollTop += topOf(now) - stood;
  };

  /** The words selected in it, kept as the button that gives them is pressed: that press may let go of them. Gone once
   *  others are selected, or you write somewhere else. */
  let words = null;

  const selected = () => {
    const { isCollapsed, anchorNode, focusNode } = getSelection();
    const inIt = doc.contains(anchorNode) && doc.contains(focusNode);

    if (isCollapsed && !inIt && !document.activeElement?.matches('input, textarea')) return;
    const had = words;

    words = (inIt && !isCollapsed && getSelection().toString().trim()) || null;
    if (!words !== !had) fileBarDraw(tab);
  };

  tab.body.replaceChildren(doc);
  draw();
  document.addEventListener('selectionchange', selected);

  return {
    words: () => words,
    update() {
      draw();
      findDrawn('file');
    },
    close: () => document.removeEventListener('selectionchange', selected),
  };
}

/** The heading a link of a document's names, `#its-words` as GitHub makes them, the second of the same words `-1`: found by
 *  them, since md() leaves no id on anything. */
function docHead(body, href) {
  const wanted = unURI(href.slice(1)).toLowerCase();
  const seen = new Map();

  return [.../** @type {NodeListOf<HTMLElement>} */ (body.querySelectorAll('.fvdoc :is(h1, h2, h3, h4, h5, h6)'))].find(
    head => {
      const slug = head.textContent
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
        .replaceAll(' ', '-');

      const times = seen.get(slug) || 0;

      seen.set(slug, times + 1);
      return (times ? `${slug}-${times}` : slug) === wanted;
    },
  );
}

/** A press on such a link: its heading at the top; a name no heading has says so. */
function docGo(body, link) {
  const head = docHead(body, link.getAttribute('href'));

  if (!head) return note(link, 'No heading here has that name');
  body.scrollTop += head.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
}

// ---- a table ------------------------------------------------------------------------------------------------------------
/** A file of values as rows, a value in quotes with what it holds: commas, line breaks, a quote doubled. */
function tableRows(text, tabbed) {
  const head = text.slice(0, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n'));

  const cut = tabbed
    ? '\t'
    : [',', ';', '\t', '|'].sort((one, other) => head.split(other).length - head.split(one).length)[0];

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let at = 0; at < text.length; at++) {
    const char = text[at];

    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') {
        cell += '"';
        at++;
      } else quoted = false;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === cut) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[at + 1] === '\n') at++;
      row.push(cell);
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }

  row.push(cell);
  if (row.length > 1 || row[0]) rows.push(row);
  return rows;
}

function tableView(tab) {
  let most = TABLE_ROWS;

  const draw = () => {
    const [head = [], ...rows] = tableRows(tab.text, /\.tsv$/i.test(tab.path));
    const wide = Math.max(head.length, ...rows.slice(0, 1000).map(row => row.length));
    const columns = Array.from({ length: wide }, (_, index) => index);

    // a column of figures stands to the right
    const figures = columns.map(index => {
      const said = rows
        .slice(0, 200)
        .map(row => row[index])
        .filter(Boolean);

      return said.length > 0 && said.every(value => /^[-+]?[\d.,\s]+%?$/.test(value));
    });

    const cell = (tag, value, index) => `<${tag}${figures[index] ? ' class="num"' : ''}>${esc(value ?? '')}</${tag}>`;

    tab.body.innerHTML = `<table class="fvtable"><thead><tr><th class="fvn"></th>${columns.map(index => cell('th', head[index], index)).join('')}</tr></thead><tbody>${rows
      .slice(0, most)
      .map(
        (row, at) =>
          `<tr><td class="fvn">${at + 1}</td>${columns.map(index => cell('td', row[index], index)).join('')}</tr>`,
      )
      .join('')}</tbody></table>`;

    if (rows.length > most) {
      tab.body.append(
        button(`Show ${Math.min(TABLE_ROWS, rows.length - most)} more of ${rows.length.toLocaleString()}`, () => {
          most += TABLE_ROWS;
          const top = tab.body.scrollTop;

          draw();
          tab.body.scrollTop = top;
          findDrawn('file');
        }),
      );
    }
  };

  draw();

  return {
    update() {
      const { scrollTop, scrollLeft } = tab.body;

      draw();
      tab.body.scrollTo(scrollLeft, scrollTop);
      findDrawn('file');
    },
  };
}

// ---- a tree -------------------------------------------------------------------------------------------------------------
function treeView(tab) {
  const box = document.createElement('div');

  box.className = 'fvtree';

  const read = () => {
    try {
      return { value: JSON.parse(tab.text) };
    } catch {
      return null; // half written, or with comments in it: its text says more
    }
  };

  const first = read();

  if (!first) {
    tab.source = true;
    return codeView(tab);
  }

  tab.body.replaceChildren(box);
  const tree = extJson('board', box, first.value, {});

  return {
    tree,
    update() {
      const now = read();

      if (now) tree.set(now.value);
    },
  };
}

// ---- a picture ------------------------------------------------------------------------------------------------------------
function pictureView(tab) {
  const draw = () => {
    const box = document.createElement('div');
    const img = document.createElement('img');

    box.className = 'fvpic';
    img.alt = fileName(tab.path);
    img.src = pictureUrl(tab, tab.path);
    img.title = 'Press for its own size';
    img.addEventListener('click', () => box.classList.toggle('whole'));

    img.addEventListener('load', () => {
      if (img.naturalWidth) box.dataset.size = `${img.naturalWidth} × ${img.naturalHeight}`;
    });

    img.addEventListener('error', () => fileSays(tab, 'This picture could not be drawn.'));
    box.append(img);
    tab.body.replaceChildren(box);
  };

  draw();
  return { update: draw };
}
