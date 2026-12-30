// ---- a file's text (2026-12-24) -----------------------------------------------------------------------------------
// Every line one height, so a line is a place: the text goes in stretches of FL_CHUNK lines, one text node each, and a
// file of 50,000 lines is 250 of them. The colours come after, for the stretches near what is in sight: the whole file
// is read by the highlighter once (a comment may open 900 lines up) and cut at its lines. What lies over the text — the
// line asked for, the lines picked, a bar beside what changed since your last word — is drawn over it by line number.
const FL_CHUNK = 200;
const FL_INK_MAX = 1e6; // characters: past them, no colours
const FL_DIFF_MAX = 600; // the edits looked for between two texts before all between their ends counts as changed

const FILE_LANG = {
  ...DIFF_LANG,
  mts: 'typescript',
  cts: 'typescript',
  htm: 'xml',
  vue: 'xml',
  plist: 'xml',
  less: 'less',
  markdown: 'markdown',
  mdx: 'markdown',
  jsonc: 'json',
  webmanifest: 'json',
  jsonl: 'json',
  bash: 'bash',
  fish: 'bash',
  env: 'ini',
  toml: 'ini',
  ini: 'ini',
  conf: 'ini',
  cfg: 'ini',
  graphql: 'graphql',
  gql: 'graphql',
  lua: 'lua',
  mk: 'makefile',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  m: 'objectivec',
  mm: 'objectivec',
  pl: 'perl',
  r: 'r',
  diff: 'diff',
  patch: 'diff',
};

/** The language a file is coloured in, by its name or its first line; null for none. */
function fileLang(path, text) {
  const name = fileName(path);

  if (/^makefile$/i.test(name)) return 'makefile';
  if (/^\.env/.test(name)) return 'ini';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';

  if (FILE_LANG[ext]) return FILE_LANG[ext];
  const [, by] = /^#!.*?\b(bash|zsh|sh|node|python\d?|ruby|perl)\b/.exec(text.slice(0, 200)) || [];

  return by
    ? { node: 'javascript', ruby: 'ruby', perl: 'perl' }[by] || (by.startsWith('python') ? 'python' : 'bash')
    : null;
}

/** The highlighter's markup cut into lines, each whole: a span open at a line's end is shut there and opened again. */
function inkLines(html) {
  const out = [];
  const open = [];
  let line = '';

  for (const [token] of html.matchAll(/<span[^>]*>|<\/span>|\n|[^<\n]+/g)) {
    if (token === '\n') {
      out.push(line + '</span>'.repeat(open.length));
      line = open.join('');
      continue;
    }

    if (token === '</span>') open.pop();
    else if (token.startsWith('<')) open.push(token);
    line += token;
  }

  out.push(line);
  return out;
}

/** What makes one text the other, line by line: `puts`, `[was, now]` — the line put in, before which one of the old — and
 *  `cuts`, the same for one taken out; indexes from 0, in order. Myers' shortest edit, between what the two share at
 *  their ends; a change past FL_DIFF_MAX lines is all of what lies between them. */
function lineEdits(was, now) {
  let head = 0;
  let tail = 0;
  const least = Math.min(was.length, now.length);

  while (head < least && was[head] === now[head]) head++;
  while (tail < least - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;

  const left = was.slice(head, was.length - tail);
  const right = now.slice(head, now.length - tail);

  const whole = {
    puts: right.map((_, index) => [head + Math.min(index, left.length), head + index]),
    cuts: left.map((_, index) => [head + index, head + Math.min(index, right.length)]),
  };

  if (!left.length || !right.length) return whole;
  const size = Math.min(FL_DIFF_MAX, left.length + right.length);
  const ends = new Int32Array(2 * size + 3);
  const steps = [];
  let done = -1;

  for (let edits = 0; edits <= size && done < 0; edits++) {
    steps.push(ends.slice());

    for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
      const index = diagonal + size + 1;
      const down = diagonal === -edits || (diagonal !== edits && ends[index - 1] < ends[index + 1]);
      let from = down ? ends[index + 1] : ends[index - 1] + 1;

      while (from < left.length && from - diagonal < right.length && left[from] === right[from - diagonal]) from++;
      ends[index] = from;

      if (from >= left.length && from - diagonal >= right.length) {
        done = edits;
        break;
      }
    }
  }

  if (done < 0) return whole;

  const puts = [];
  const cuts = [];
  let diagonal = left.length - right.length;

  for (let edits = done; edits > 0; edits--) {
    const reach = steps[edits];
    const index = diagonal + size + 1;
    const down = diagonal === -edits || (diagonal !== edits && reach[index - 1] < reach[index + 1]);

    diagonal += down ? 1 : -1;
    const from = reach[diagonal + size + 1];

    (down ? puts : cuts).unshift([head + from, head + from - diagonal]);
  }

  return { puts, cuts };
}

/** The lines of `now` that differ, as ranges `[from, to]` of their numbers; one taken out marks the line after it. */
function lineChanges(was, now) {
  const { puts, cuts } = lineEdits(was, now);
  const marked = new Set([...puts, ...cuts].map(([, line]) => Math.min(now.length, line + 1)));
  const out = [];

  for (const line of [...marked].sort((one, other) => one - other)) {
    if (out.length && line === out.at(-1)[1] + 1) out.at(-1)[1] = line;
    else out.push([line, line]);
  }

  return out;
}

/** Where a line of `was`, by its number, stands in `now`. */
function lineMoved(was, now, line) {
  const { puts, cuts } = lineEdits(was, now);
  const above = edits => edits.filter(([old]) => old < line).length;
  const gone = cuts.some(([old]) => old === line - 1);

  return Math.max(1, Math.min(now.length, line + above(puts) - above(cuts) + Number(gone)));
}

const uncoloured = text => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\r(?=\n)/g, ''); // a log's colours are a terminal's

/** A file's text, in its tab's body. */
function codeView(tab) {
  const { body } = tab;
  const log = isLog(tab.path);
  const code = document.createElement('div');

  /** @type {any} */
  const view = { lines: [], chunks: [], ink: null, inkOf: null, high: 18, ranges: [], step: -1, inking: 0 };

  code.className = `fcode${log ? ' log' : ''}`;
  code.innerHTML = '<div class="fover" aria-hidden="true"></div>';
  const over = code.firstElementChild;

  body.replaceChildren(code);
  body.classList.add('codes');

  const ends = () => body.scrollTop + body.clientHeight >= body.scrollHeight - view.high * 2;
  const pad = () => parseFloat(getComputedStyle(code).paddingTop) || 0;

  /** A log at its end, and followed there: said now, its scroll event comes later. */
  const toEnd = () => {
    body.scrollTop = body.scrollHeight;
    Object.assign(tab, { place: LOG_END, endHigh: body.clientHeight });
  };

  const topOf = line => pad() + (line - 1) * view.high;
  const lineAt = top => Math.max(1, Math.min(view.lines.length, Math.floor((top - pad()) / view.high) + 1));

  const picking = () => {
    const selection = getSelection();

    return selection && !selection.isCollapsed && code.contains(selection.anchorNode);
  };

  const inkSoon = () => {
    if (view.inking) return;

    view.inking = requestAnimationFrame(() => {
      view.inking = 0;
      inkNear();
    });
  };

  /** The colours of the stretches near what is in sight. */
  function inkNear() {
    if (!view.ink || !body.clientHeight || picking()) return;
    const first = Math.floor((lineAt(body.scrollTop) - 1) / FL_CHUNK);
    const last = Math.floor((lineAt(body.scrollTop + body.clientHeight) - 1) / FL_CHUNK);
    let drawn = false;

    for (let index = Math.max(0, first - 1); index <= Math.min(view.chunks.length - 1, last + 1); index++) {
      const chunk = view.chunks[index];

      if (chunk.inked) continue;
      chunk.inked = true;
      drawn = true;
      chunk.el.lastElementChild.innerHTML = view.ink.slice(index * FL_CHUNK, (index + 1) * FL_CHUNK).join('\n');
    }

    if (drawn) findDrawn('file');
  }

  /** The highlighter's turn, once the text is on the screen. */
  function inkAsk() {
    const lang = hasHl && !log && fileLang(tab.path, tab.text);

    view.ink = null;
    if (!lang || !hljs.getLanguage(lang) || tab.text.length > FL_INK_MAX) return;
    const { text } = tab;

    setTimeout(() => {
      if (tab.text !== text || !code.isConnected) return;

      try {
        view.ink = inkLines(hljs.highlight(text, { language: lang, ignoreIllegals: true }).value);
      } catch {
        return; // a grammar that gave up on it: it stays plain
      }

      inkNear();
    }, 0);
  }

  /** The text laid out: the stretches that are what they were keep their nodes. */
  function lay() {
    const text = log ? uncoloured(tab.text) : tab.text;

    view.lines = text.replace(/\n$/, '').split('\n');
    const count = Math.ceil(view.lines.length / FL_CHUNK);

    code.style.setProperty('--fl-gut', `${Math.max(3, String(view.lines.length).length)}ch`);
    code.classList.toggle('nonum', !!tab.file?.skipped); // the lines before were not read: no number is right

    for (let index = 0; index < count; index++) {
      const lines = view.lines.slice(index * FL_CHUNK, (index + 1) * FL_CHUNK);
      const words = lines.join('\n');
      let chunk = view.chunks[index];

      if (!chunk) {
        const el = document.createElement('div');

        el.className = 'flc';
        el.innerHTML = '<pre class="fln" aria-hidden="true"></pre><pre class="flt"></pre>';
        code.append(el);
        chunk = view.chunks[index] = { el, words: null, count: 0, inked: false };
      }

      if (chunk.count !== lines.length) {
        chunk.count = lines.length;
        chunk.el.firstElementChild.textContent = lines.map((_, at) => index * FL_CHUNK + at + 1).join('\n');
      }

      if (chunk.words !== words) {
        chunk.words = words;
        chunk.el.lastElementChild.textContent = words || ' ';
        chunk.inked = false;
      } else if (view.inkOf !== tab.text) chunk.inked = false; // a comment opened above colours it anew
    }

    for (const chunk of view.chunks.splice(count)) chunk.el.remove();
    view.inkOf = tab.text;
    const first = view.chunks[0]?.el.lastElementChild;

    if (first?.getClientRects().length) view.high = parseFloat(getComputedStyle(first).lineHeight) || view.high;
    inkAsk();
  }

  const band = (from, to, cls) => {
    const el = document.createElement('i');

    el.className = cls;
    el.style.top = `calc((${from - 1}) * var(--fl-high))`;
    el.style.height = `calc(${to - from + 1} * var(--fl-high))`;
    return el;
  };

  function overDraw() {
    const most = view.lines.length;
    const held = ([from, to]) => [Math.max(1, Math.min(most, from)), Math.max(1, Math.min(most, to))];
    const asked = tab.line && !tab.sel ? held([tab.line, tab.to || tab.line]) : null;

    over.replaceChildren(
      ...(asked ? [band(asked[0], asked[1], 'fask')] : []),
      ...(tab.sel ? [band(tab.sel.from, tab.sel.to, 'fsel')] : []),
      ...view.ranges.map(([from, to]) => band(from, to, 'fch')),
    );
  }

  function marks() {
    const was = tab.base === tab.text || log ? null : tab.base;

    view.ranges = was === null ? [] : lineChanges(was.replace(/\n$/, '').split('\n'), view.lines);
    overDraw();
  }

  /** The line asked for, a third of the way down. */
  function go() {
    overDraw();
    if (!tab.line) return;
    body.scrollTop = Math.max(0, topOf(Math.min(tab.line, view.lines.length)) - body.clientHeight / 3);
    inkSoon();
  }

  // ---- the lines picked: their numbers pressed and drawn over, or their words selected
  let from = null;

  const pick = (one, other) => {
    const sel = one === null ? null : { from: Math.min(one, other), to: Math.max(one, other) };

    if (sel?.from === tab.sel?.from && sel?.to === tab.sel?.to) return;
    tab.sel = sel;
    overDraw();
    fileBarDraw(tab);
  };

  const lineUnder = event => lineAt(event.clientY - body.getBoundingClientRect().top + body.scrollTop);

  code.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !(/** @type {Element} */ (event.target).closest('.fln'))) return;
    event.preventDefault();
    getSelection().removeAllRanges();
    tab.box.focus({ preventScroll: true });
    const line = lineUnder(event);

    from = event.shiftKey && tab.sel ? (line < tab.sel.from ? tab.sel.to : tab.sel.from) : line;
    pick(from, line);
    code.setPointerCapture(event.pointerId);
  });

  code.addEventListener('pointermove', event => from !== null && pick(from, lineUnder(event)));
  for (const type of ['pointerup', 'pointercancel']) code.addEventListener(type, () => (from = null));

  /** A place in the text as its line. */
  const lineOf = (node, offset) => {
    const at = view.chunks.findIndex(chunk => chunk.el.contains(node));

    if (at < 0) return null;
    const range = document.createRange();

    range.setStart(view.chunks[at].el.lastElementChild, 0);

    try {
      range.setEnd(node, offset);
    } catch {
      return null; // drawn anew since
    }

    return at * FL_CHUNK + range.toString().split('\n').length;
  };

  /** A place in the page as one of the text's: its line, from 0, and the characters before it there. The numbers of a
   *  stretch stand before its text, and are none of it. */
  const spotOf = (node, offset) => {
    for (const [at, { el }] of view.chunks.entries()) {
      const range = document.createRange();

      range.selectNodeContents(el.lastElementChild);
      const side = range.comparePoint(node, offset);

      if (side > 0) continue;
      if (side < 0) return [at * FL_CHUNK, 0];
      range.setEnd(node, offset);
      const rows = range.toString().split('\n');

      return [at * FL_CHUNK + rows.length - 1, rows.at(-1).length];
    }

    return [view.lines.length - 1, Infinity];
  };

  /** The other way: a line, from 0, and the characters before it there, as a place in the page. */
  const nodeAt = ([line, col]) => {
    const first = line - (line % FL_CHUNK);
    const walker = document.createTreeWalker(view.chunks[first / FL_CHUNK].el.lastElementChild, NodeFilter.SHOW_TEXT);
    const above = view.lines.slice(first, line).reduce((sum, one) => sum + one.length + 1, 0);
    let left = above + Math.min(col, view.lines[line].length);
    let node = /** @type {Text} */ (walker.nextNode());

    while (left > node.length) {
      left -= node.length;
      node = /** @type {Text} */ (walker.nextNode());
    }

    return /** @type {const} */ ([node, left]);
  };

  const selected = () => {
    const selection = getSelection();

    if (!code.isConnected) return;

    if (!picking() || !code.contains(selection.focusNode)) {
      if (from === null && code.contains(selection?.anchorNode) && selection.isCollapsed) pick(null, null);
      return;
    }

    const range = selection.getRangeAt(0);
    const first = lineOf(range.startContainer, range.startOffset);
    const last = lineOf(range.endContainer, range.endOffset);

    if (first && last) pick(first, Math.max(first, range.endOffset === 0 && last > first ? last - 1 : last));
  };

  document.addEventListener('selectionchange', selected);
  body.addEventListener('scroll', inkSoon, { passive: true });

  const sight = new ResizeObserver(() => {
    if (log && tab.place === LOG_END) toEnd(); // a pane grown shorter hides it
    inkSoon();
  });

  sight.observe(body);
  lay();
  marks();
  const top = tab.top ?? null;

  if (log && (top === LOG_END || (top === null && !tab.line))) toEnd();
  else if (top !== null) body.scrollTop = top;
  else if (tab.line) go();
  tab.top = null;

  /** The lines picked, where they stand now that `was` is the text before; none once they were edited themselves. */
  function pickMoved(was) {
    const { from: first, to: last } = tab.sel;
    const [now, end] = [first, last].map(line => lineMoved(was, view.lines, line));
    const same = was.slice(first - 1, last).join('\n') === view.lines.slice(now - 1, end).join('\n');

    tab.sel = same ? { from: now, to: end } : null;
    return now - first;
  }

  return {
    /** The text as it is now, the line at the top held where it was, and what you picked still picked. */
    update() {
      const stuck = log && ends();
      const was = view.lines;
      const top = lineAt(body.scrollTop);
      const rest = body.scrollTop - topOf(top);
      const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection();

      const words =
        tab.sel && picking() && code.contains(focusNode)
          ? [spotOf(anchorNode, anchorOffset), spotOf(focusNode, focusOffset)]
          : null;

      lay();
      const by = tab.sel ? pickMoved(was) : 0;

      if (words && tab.sel && !picking()) {
        const [[base, from], [end, to]] = words.map(([line, col]) =>
          nodeAt([Math.min(line + by, view.lines.length - 1), col]),
        ); // their stretch was drawn anew

        getSelection().setBaseAndExtent(base, from, end, to);
      }

      if (stuck) toEnd();
      else body.scrollTop = topOf(lineMoved(was, view.lines, top)) + rest;

      marks();
      findDrawn('file');
    },
    marks,
    go,
    changes: () => view.ranges.reduce((sum, [first, last]) => sum + last - first + 1, 0),
    next() {
      const at = lineAt(body.scrollTop + body.clientHeight / 3 + 1);
      const [line] = view.ranges.find(([first]) => first > at) || view.ranges[0] || [];

      if (line) body.scrollTop = Math.max(0, topOf(line) - body.clientHeight / 3);
    },
    line: () => (view.lines.length ? lineAt(body.scrollTop + view.high / 2) : null),
    /** What `range` holds of the text, to the character, else the whole lines picked by their numbers: `at`, where it
     *  stands in `whole`. A range of the page has the numbers in it, and no line's end between two stretches. */
    picked(range) {
      if (!range && !tab.sel) return null;
      const lines = view.lines.map(line => line.replace(/\r$/, ''));

      /** @param {number[]} spot */
      const upTo = ([line, col]) =>
        lines.slice(0, line).reduce((sum, one) => sum + one.length + 1, 0) + Math.min(col, lines[line].length);

      const [start, end] = range
        ? [spotOf(range.startContainer, range.startOffset), spotOf(range.endContainer, range.endOffset)]
        : [
            [tab.sel.from - 1, 0],
            [tab.sel.to - 1, Infinity],
          ];

      const whole = lines.join('\n');

      return { text: whole.slice(upTo(start), upTo(end)), at: upTo(start), whole };
    },
    close() {
      cancelAnimationFrame(view.inking);
      document.removeEventListener('selectionchange', selected);
      body.removeEventListener('scroll', inkSoon);
      sight.disconnect();
      body.classList.remove('codes');
    },
  };
}
