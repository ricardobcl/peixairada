// ---- JSON to read, in a plugin's box (API 9, 2026-12-22) --------------------------------------------------------------
// `handle.json(box, value, …)`: a value as a tree, a key a line. It may be a megabyte, so only what is open is drawn: a
// long one is folded to its count and its first names, its children come JSON_FIRST and then JSON_STEP at a time, a long
// string is cut. What fits on a line is one line. A press on a value copies it, one on a fold opens it. `find` puts the
// pieces that have the words in the tree's place, each under its path. A list's item goes by its position, or by the word
// the plugin has for it (`name`). Every piece of text is escaped where it is drawn.
const JSON_FIRST = 20; // the children of a long one drawn at first, unless `first` says
const JSON_STEP = 100; // and at each press of its "more"
const JSON_ROOM = 40; // the rows a value opens to by itself
const JSON_MOST = 2000; // the rows `open` may ask for
const JSON_LINE = 72; // the characters of what is drawn whole on a line
const JSON_CUT = 300; // the characters of a string before it is cut
const JSON_HITS = 30; // the pieces found drawn at first, unless `hits` says
const JSON_DEEP = 200; // how far down is read: a value that holds itself has no end

const jsonBox = value => !!value && typeof value === 'object';
const jsonCount = value => (Array.isArray(value) ? value.length : Object.keys(value).length);
const jsonNumber = count => count.toLocaleString('en');

/** The children of one from `from` to `to`, as [key, value]. */
const jsonKids = (value, from = 0, to = Infinity) =>
  Array.isArray(value)
    ? value.slice(from, to).map((item, at) => [from + at, item])
    : Object.keys(value)
        .slice(from, to)
        .map(key => [key, value[key]]);

/** A path as code reads it: assets.BTC["US-NY"][0]. */
const jsonPath = keys =>
  keys
    .map((key, at) =>
      typeof key === 'number'
        ? `[${key}]`
        : /^[a-z_$][\w$]*$/i.test(key)
          ? `${at ? '.' : ''}${key}`
          : `[${JSON.stringify(key)}]`,
    )
    .join('');

/** The word the plugin has for an object in a list, '' for none: it goes by its position. */
function jsonNamed(tree, keys, value) {
  if (!tree.given.name || typeof keys[keys.length - 1] !== 'number' || !jsonBox(value)) return '';

  try {
    return String(tree.given.name(value, [...keys]) ?? '');
  } catch (error) {
    extSlip(tree.name, 'json: name', error);
    return '';
  }
}

/** Text escaped, the words looked for marked in it. */
function jsonMarked(text, word) {
  if (!word) return esc(text);

  const folded = foldText(text);
  let out = '';
  let done = 0;

  for (let from = folded.indexOf(word); from >= 0; from = folded.indexOf(word, done)) {
    out += `${esc(text.slice(done, from))}<mark>${esc(text.slice(from, from + word.length))}</mark>`;
    done = from + word.length;
  }

  return out + esc(text.slice(done));
}

/** What a value with nothing in it says, and its colour. */
function jsonWord(value) {
  if (typeof value === 'string') return ['string', JSON.stringify(value)];
  if (typeof value === 'number' || typeof value === 'bigint') return ['number', String(value)];
  if (jsonBox(value)) return ['', Array.isArray(value) ? '[]' : '{}'];
  return ['literal', String(value)];
}

const jsonInk = (cls, html) => (cls ? `<span class="hljs-${cls}">${html}</span>` : html);

/** A value on one line, coloured, as much of it as `room` characters take: its markup, and whether that was all. */
function jsonLine(value, room, word) {
  let left = room;
  let out = '';
  let whole = true;

  const put = (cls, text) => {
    const said = text.length > left ? text.slice(0, left) : text;

    if (said.length < text.length) whole = false;
    left -= said.length;
    out += jsonInk(cls, jsonMarked(said, word));
  };

  const walk = (item, deep) => {
    if (!whole) return;
    if (!jsonBox(item) || !jsonCount(item)) return put(...jsonWord(item));

    const list = Array.isArray(item);
    let first = true;

    put('', list ? '[' : '{ ');

    // no more than could fit is looked at: one of ten thousand is not walked for its first line
    for (const [key, held] of deep < JSON_DEEP ? jsonKids(item, 0, room) : []) {
      if (!whole) return;
      if (!first) put('', ', ');
      first = false;

      if (!list) {
        put('attr', JSON.stringify(key));
        put('', ': ');
      }

      walk(held, deep + 1);
    }

    put('', list ? ']' : ' }');
  };

  walk(value, 0);
  return { html: out, whole };
}

/** What a fold says while it is shut: its first line, or for one of many its count and its first names. */
function jsonPeek(tree, keys, value) {
  const { word } = tree;
  const count = jsonCount(value);

  if (count <= 12) return jsonLine(value, 200, word).html;
  const list = Array.isArray(value);
  const first = list ? jsonKids(value, 0, 12).map(([at, item]) => jsonNamed(tree, [...keys, at], item)) : null;

  if (list && !first.every(Boolean)) {
    return `<b>${jsonNumber(count)}</b> ${jsonLine(value.slice(0, 12), 160, word).html}`;
  }

  const names = (first || Object.keys(value).slice(0, 12)).join(', ').slice(0, 160);

  return `<b>${jsonNumber(count)}</b> <span class="jsnq">${jsonMarked(names, word)} …</span>`;
}

const jsonWhole = value => jsonLine(value, JSON_LINE, '').whole;
const jsonFolds = value => jsonBox(value) && jsonCount(value) > 0 && !jsonWhole(value);
const jsonKey = (scope, keys) => `${scope}${JSON.stringify(keys)}`;

/** What is open at first under `value`: `levels` of it, or as many rows as read well, the nearest first. */
function jsonOpenFirst(tree, scope, keys, value, levels) {
  const queue = [{ keys, value, level: 0 }];
  let rows = 0;

  for (const at of queue) {
    const count = jsonCount(at.value);
    const many = Math.min(count, tree.first);

    const shut = levels == null ? count > 12 || rows + many > JSON_ROOM : at.level >= levels || rows + many > JSON_MOST;

    if (at.level && shut) continue;
    tree.opened.set(jsonKey(scope, at.keys), true);
    rows += many;

    for (const [key, held] of jsonKids(at.value, 0, tree.first)) {
      if (jsonFolds(held)) queue.push({ keys: [...at.keys, key], value: held, level: at.level + 1 });
    }
  }
}

/** One row, and what is open under it. `title`: what it is called instead of its key — a piece found, by its path. */
function jsonRow(tree, scope, keys, value, level, title = '') {
  const path = jsonKey(scope, keys);
  const id = tree.nodes.push({ keys, value, scope, level }) - 1;
  const key = keys[keys.length - 1];

  const name =
    title ||
    (key === undefined
      ? ''
      : `<span class="hljs-attr">${jsonMarked(jsonNamed(tree, keys, value) || String(key), tree.word)}</span>`);

  const head = (more, inner) =>
    `<div class="jsnr" role="treeitem" tabindex="-1" data-jn="${id}" aria-level="${level + 1}" style="--deep:${level}"${more}>${inner}</div>`;

  const colon = name && `${name}: `;

  if (jsonFolds(value)) {
    const open = !!tree.opened.get(path);
    const count = jsonCount(value);

    const said = open
      ? count > 12
        ? `<span class="jsnq">${jsonNumber(count)}</span>`
        : ''
      : jsonPeek(tree, keys, value);

    return `${head(
      ` aria-expanded="${open}"`,
      `<i class="jsnc">${ICON.forward}</i><span class="jsnp">${said ? colon : name}${said}</span><button type="button" class="jsny" tabindex="-1" title="Copy">${ICON.copy}</button>`,
    )}<div class="jsnk" role="none">${open ? jsonUnder(tree, scope, keys, value, level + 1) : ''}</div>`;
  }

  if (jsonBox(value)) {
    return head('', `<span class="jsnv">${colon}${jsonLine(value, JSON_LINE, tree.word).html}</span>`);
  }

  const [cls, text] = jsonWord(value);
  const cut = text.length > JSON_CUT + 40 && !tree.whole.has(path);

  return head(
    '',
    `<span class="jsnv">${colon}${jsonInk(cls, jsonMarked(cut ? text.slice(0, JSON_CUT) : text, tree.word))}${cut ? `… <button type="button" class="jsnm" tabindex="-1" data-jall>all ${jsonNumber(value.length)} characters</button>` : ''}</span>`,
  );
}

/** The rows under one, from its `from`th child: as many as are shown of it, and what brings the rest. */
function jsonUnder(tree, scope, keys, value, level, from = 0) {
  const count = jsonCount(value);
  const path = jsonKey(scope, keys);
  const upto = Math.min(count, tree.shown.get(path) || (count > tree.long ? tree.first : count));

  const rows = jsonKids(value, from, upto).map(([key, held]) => jsonRow(tree, scope, [...keys, key], held, level));

  if (upto < count) {
    const id = tree.nodes.push({ keys, value, scope, level, more: upto }) - 1;

    rows.push(
      `<div class="jsnr jsnmore" role="treeitem" tabindex="-1" data-jn="${id}" aria-level="${level + 1}" style="--deep:${level}"><span class="jsnv"><button type="button" class="jsnm" tabindex="-1" data-jmore>${jsonNumber(Math.min(JSON_STEP, count - upto))} more</button> of ${jsonNumber(count - upto)}</span></div>`,
    );
  }

  return rows.join('');
}

/** Every piece that has the words, the closest first: what a key that has them holds, or what a value that has them is in
 *  — the value alone where that is a long one. A key that has them, or a list's item's name, is one piece, whatever is
 *  under it. */
function jsonFind(tree) {
  const { value, word } = tree;
  const hits = [];

  const walk = (node, keys) => {
    const list = Array.isArray(node);
    const few = keys.length && jsonCount(node) <= 12;
    let said = false; // its own words have it shown already

    for (const [key, item] of keys.length < JSON_DEEP ? jsonKids(node) : []) {
      const name = foldText(list ? jsonNamed(tree, [...keys, key], item) : String(key));

      if (name.includes(word)) {
        hits.push({ keys: [...keys, key], value: item, rank: name === word ? 0 : name.startsWith(word) ? 1 : 2 });
      } else if (jsonBox(item)) {
        walk(item, [...keys, key]);
      } else if (!said && foldText(String(item)).includes(word)) {
        said = !!few;
        hits.push(few ? { keys, value: node, rank: 3 } : { keys: [...keys, key], value: item, rank: 3 });
      }
    }
  };

  if (jsonBox(value)) walk(value, []);
  else if (foldText(String(value)).includes(word)) hits.push({ keys: [], value, rank: 0 });
  return hits.sort((left, right) => left.rank - right.rank);
}

/** Where a piece found is, each step by its name. */
function jsonCrumb(tree, keys) {
  let { value } = tree;

  return keys
    .map((key, at) => {
      value = value[key];
      return jsonMarked(jsonNamed(tree, keys.slice(0, at + 1), value) || String(key), tree.word);
    })
    .join('<i> › </i>');
}

/** The tree drawn: all of it, or the pieces found. */
function jsonDraw(tree) {
  const held = document.activeElement?.closest?.('.jsnr');
  const had = held && tree.el.contains(held) ? tree.nodes[held.dataset.jn] : null;

  tree.nodes = [];

  if (tree.word) {
    const shown = tree.hits.slice(0, tree.most);

    tree.el.innerHTML = shown.length
      ? shown
          .map(hit => {
            const scope = 'found';

            if (jsonFolds(hit.value) && !tree.opened.has(jsonKey(scope, hit.keys))) {
              jsonOpenFirst(tree, scope, hit.keys, hit.value, null);
            }

            const title = `<span class="jsnt">${jsonCrumb(tree, hit.keys)}</span>`;

            return `<div class="jsnh" role="none">${jsonRow(tree, scope, hit.keys, hit.value, 0, title)}</div>`;
          })
          .join('') +
        (tree.hits.length > shown.length
          ? `<p class="jsnz"><button type="button" class="jsnm" data-jhits>${jsonNumber(Math.min(JSON_HITS, tree.hits.length - shown.length))} more</button> of ${jsonNumber(tree.hits.length - shown.length)}</p>`
          : '')
      : `<p class="jsnz">Nothing here says “${esc(tree.said)}”.</p>`;
  } else if (jsonBox(tree.value) && jsonCount(tree.value)) {
    tree.el.innerHTML = jsonUnder(tree, '', [], tree.value, 0);
  } else {
    tree.el.innerHTML = jsonRow(tree, '', [], tree.value, 0);
  }

  const back =
    had && tree.nodes.findIndex(node => node.scope === had.scope && jsonKey('', node.keys) === jsonKey('', had.keys));

  const rows = /** @type {HTMLElement[]} */ ([...tree.el.querySelectorAll('.jsnr')]);
  const first = (back != null && back >= 0 && rows.find(row => +row.dataset.jn === back)) || rows[0];

  if (first) first.tabIndex = 0;
  if (had) first?.focus({ preventScroll: true });
}

/** A fold opened or shut, in place. */
function jsonFold(tree, row, open) {
  const node = tree.nodes[row.dataset.jn];
  const fresh = document.createElement('div');

  tree.opened.set(jsonKey(node.scope, node.keys), open);

  const crumb = row.querySelector('.jsnt')?.outerHTML;

  fresh.innerHTML = jsonRow(tree, node.scope, node.keys, node.value, node.level, crumb);
  if (fresh.children[1]) row.nextElementSibling.replaceWith(fresh.children[1]); // a long string opened has none under it

  const now = /** @type {HTMLElement} */ (fresh.children[0]);

  row.replaceWith(now);
  jsonStand(tree, now);
}

/** The next of one's children, where its "more" was. */
function jsonMore(tree, row) {
  const node = tree.nodes[row.dataset.jn];
  const fresh = document.createElement('div');

  tree.shown.set(jsonKey(node.scope, node.keys), node.more + JSON_STEP);
  fresh.innerHTML = jsonUnder(tree, node.scope, node.keys, node.value, node.level, node.more);

  const first = /** @type {HTMLElement} */ (fresh.children[0]);

  row.replaceWith(...fresh.childNodes);
  jsonStand(tree, first);
}

/** The keys on one row: the one Tab comes back to. */
function jsonStand(tree, row, scroll = false) {
  for (const had of tree.el.querySelectorAll('.jsnr[tabindex="0"]')) had.tabIndex = -1;
  row.tabIndex = 0;
  row.focus({ preventScroll: !scroll });
}

/** A value on the clipboard, as you would type it: a string without its quotes, the rest as JSON. */
function jsonCopy(row, value) {
  let text = '';

  try {
    text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  } catch {
    // one that holds itself has no JSON: said below, as a clipboard that refuses
  }

  Promise.resolve(text ? copyText(text) : value === '').then(ok => note(row, ok ? 'Copied' : 'Could not copy it', !ok));
}

function jsonPress(tree, event) {
  const target = /** @type {HTMLElement} */ (event.target);
  const row = /** @type {HTMLElement | null} */ (target.closest('.jsnr'));

  if (target.closest('[data-jhits]')) {
    tree.most += JSON_HITS;
    return jsonDraw(tree);
  }

  if (!row || !getSelection().isCollapsed) return; // words selected are being taken as they are
  const node = tree.nodes[row.dataset.jn];

  if (node.more) return jsonMore(tree, row);

  if (target.closest('[data-jall]')) {
    tree.whole.add(jsonKey(node.scope, node.keys));
    return jsonFold(tree, row, false);
  }

  if (row.hasAttribute('aria-expanded') && !target.closest('.jsny')) {
    return jsonFold(tree, row, row.getAttribute('aria-expanded') !== 'true');
  }

  jsonStand(tree, row);
  jsonCopy(row, node.value);
}

function jsonKeys(tree, event) {
  const row = /** @type {HTMLElement | null} */ (event.target.closest('.jsnr'));

  if (!row || event.altKey || event.shiftKey || (event.ctrlKey && !onLinux)) return;

  if (cmdHeld(event)) {
    if (keyOf(event) !== 'KeyC' || !getSelection().isCollapsed) return;
    event.preventDefault();
    return jsonCopy(row, tree.nodes[row.dataset.jn].value);
  }

  const rows = /** @type {HTMLElement[]} */ ([...tree.el.querySelectorAll('.jsnr')]);
  const at = rows.indexOf(row);
  const open = row.getAttribute('aria-expanded');
  const level = row.getAttribute('aria-level');
  const go = to => to && jsonStand(tree, to, true);

  const act = {
    ArrowDown: () => go(rows[at + 1]),
    ArrowUp: () => go(rows[at - 1]),
    Home: () => go(rows[0]),
    End: () => go(rows[rows.length - 1]),
    ArrowRight: () => (open === 'false' ? jsonFold(tree, row, true) : open && go(rows[at + 1])),
    ArrowLeft: () =>
      open === 'true'
        ? jsonFold(tree, row, false)
        : go(rows.slice(0, at).findLast(up => +up.getAttribute('aria-level') < +level)),
    Enter: () => row.click(),
    Space: () => row.click(),
  }[event.code];

  if (!act) return;
  event.preventDefault();
  event.stopPropagation();
  act();
}

function jsonMenu(tree, event) {
  const row = /** @type {HTMLElement | null} */ (event.target.closest('.jsnr'));
  const node = row && tree.nodes[row.dataset.jn];

  if (!node || node.more) return;
  event.preventDefault();
  event.stopPropagation();

  const at = { path: jsonPath(node.keys), keys: [...node.keys], value: node.value };
  let more = [];

  try {
    more = extRowsOf(tree.name, tree.given.actions?.(at), () => [event.clientX, event.clientY]);
  } catch (error) {
    extSlip(tree.name, 'json: actions', error);
  }

  ctxShow(
    [
      { t: 'Copy value', fn: () => jsonCopy(row, node.value) },
      ...(at.path ? [{ t: 'Copy path', fn: () => jsonCopy(row, at.path) }] : []),
      ...(more.length ? [{ hr: true }, ...more] : []),
    ],
    event.clientX,
    event.clientY,
    'ctx',
  );
}

/** handle.json: `value` drawn in `box` till it closes. */
function extJson(name, box, value, given = {}) {
  extBox('json', box);

  const el = document.createElement('div');
  const said = (count, otherwise) => (count >= 1 ? Math.floor(count) : otherwise);
  const first = said(given.first, 0);
  const hits = said(given.hits, JSON_HITS);

  const tree = {
    name,
    given,
    first: first || JSON_FIRST,
    long: first ? first * 2 : JSON_STEP, // one of more children is cut to its first
    el,
    value,
    word: '', // looked for, folded; `said` as it was typed
    said: '',
    hits: [],
    most: hits,
    nodes: [], // what each row is of, by its data-jn
    opened: new Map(), // path → whether it is open
    shown: new Map(), // path → how many of its children are
    whole: new Set(), // the long strings opened
  };

  const openFirst = () => {
    if (jsonBox(tree.value)) jsonOpenFirst(tree, '', [], tree.value, given.open);
  };

  const find = text => {
    tree.said = String(text ?? '').trim();
    tree.word = foldWord(tree.said);
    tree.hits = tree.word ? jsonFind(tree) : [];
    tree.most = hits;
    for (const key of [...tree.opened.keys()]) if (key.startsWith('found')) tree.opened.delete(key);
    jsonDraw(tree);
    return tree.hits.length;
  };

  el.className = 'jsn';
  el.setAttribute('role', 'tree');
  el.setAttribute('aria-label', 'JSON');
  el.addEventListener('click', event => jsonPress(tree, event));
  el.addEventListener('keydown', event => jsonKeys(tree, event));
  el.addEventListener('contextmenu', event => jsonMenu(tree, event));
  openFirst();
  box.replaceChildren(el);
  find(given.find);

  return {
    set(next) {
      const had = jsonBox(tree.value);

      tree.value = next;
      if (!had) openFirst(); // nothing was there to fold
      if (tree.word) tree.hits = jsonFind(tree);
      jsonDraw(tree);
    },
    find,
    close: extKeep(box, () => el.remove()),
  };
}
