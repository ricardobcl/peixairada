// ---- the diff of the changes tab, drawn as it is scrolled (2026-12-24) ----------------------------------------------
// 3,500 changed lines were 60,000 elements, each line coloured, in one go: the page stood still for seconds, and again at
// every turn's end. A diff is read into lines first (changes.files); they are drawn in blocks of DIFF_BLOCK as they come
// near the pane, and stay drawn. A block not drawn has the height it will have, each row being 19 px (changes.css), so
// the bar at the side, a file gone to and a match's place are exact. What asks about lines asks the lines, not the page: a
// comment's place (review.js), the find, a copy over a part not drawn. `diffRow` draws the one it is asked for.
const DIFF_BLOCK = 60;
const DIFF_AHEAD = 1.5; // panes drawn over and under the one in sight

/**
 * A line of the diff: `t` add, del, ctx, hunk or meta; `a` its old number, `b` its new one; `at` its place in the file.
 * @typedef {{ t: string, a?: number, b?: number, text: string, at?: number, file?: DiffFile, block?: DiffBlock, folded?: string }} DiffLine
 * @typedef {{ el: HTMLElement, file: DiffFile, from: number, bare: boolean }} DiffBlock
 * @typedef {{ path: string, lang?: string, lines: DiffLine[], blocks: DiffBlock[], sec: HTMLElement }} DiffFile
 */

const DIFF_LANG = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  css: 'css',
  scss: 'scss',
  html: 'xml',
  xml: 'xml',
  svg: 'xml',
  md: 'markdown',
  json: 'json',
  py: 'python',
  go: 'go',
  rb: 'ruby',
  rs: 'rust',
  swift: 'swift',
  sh: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  sql: 'sql',
  java: 'java',
  kt: 'kotlin',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  php: 'php',
};

/** git's patch cut at each file: [{path, text}] — the server's splitPatch, diffPath and unquoteGit, kept by hand: a
 *  name git quoted read back, `a/P b/P` by its length (2026-10-14).
 *  @returns {[string, number]} the name, and where it ends: past its closing quote */
function unquoteGit(text, index = 0) {
  const bytes = [];
  const esc = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13 };
  const enc = new TextEncoder();

  for (index++; index < text.length && text[index] !== '"';) {
    if (text[index] !== '\\') {
      const ch = String.fromCodePoint(text.codePointAt(index));

      bytes.push(...enc.encode(ch));
      index += ch.length;
    } else if (/[0-7]/.test(text[index + 1])) {
      bytes.push(parseInt(text.slice(index + 1, index + 4), 8));
      index += 4;
    } else {
      bytes.push(esc[text[index + 1]] ?? text.charCodeAt(index + 1));
      index += 2;
    }
  }

  return [new TextDecoder().decode(new Uint8Array(bytes)), index + 1];
}

function diffPath(line) {
  const rest = line.slice(11);
  const nameLength = (rest.length - 5) / 2;

  if (
    rest[0] !== '"' &&
    Number.isInteger(nameLength) &&
    rest.startsWith('a/') &&
    rest.slice(nameLength + 2, nameLength + 5) === ' b/' &&
    rest.slice(2, nameLength + 2) === rest.slice(nameLength + 5)
  ) {
    return rest.slice(nameLength + 5);
  }

  let newPath =
    rest[0] === '"'
      ? rest.slice(unquoteGit(rest)[1] + 1)
      : rest.slice((rest.indexOf(' "b/') >= 0 ? rest.indexOf(' "b/') : rest.indexOf(' b/')) + 1);

  if (newPath[0] === '"') newPath = unquoteGit(newPath)[0];
  return newPath.startsWith('b/') ? newPath.slice(2) : null;
}

const splitDiff = text =>
  String(text || '')
    .split(/^(?=diff --git )/m)
    .map(part => ({ path: part.startsWith('diff --git ') && diffPath(part.split('\n', 1)[0]), text: part }))
    .filter(chunk => chunk.path);

/** A patch's lines with their numbers on both sides, from its hunks' heads. */
function diffLines(text) {
  const out = [];

  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;

  for (const line of text.replace(/\n$/, '').split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);

    if (hunk) {
      oldLine = +hunk[1];
      newLine = +hunk[2];
      inHunk = true;
      out.push({ t: 'hunk', text: line });
      continue;
    }

    if (!inHunk) continue; // the file's own head: diff --git, index, ---, +++
    if (line.startsWith('+')) out.push({ t: 'add', b: newLine++, text: line.slice(1) });
    else if (line.startsWith('-')) out.push({ t: 'del', a: oldLine++, text: line.slice(1) });
    else if (line.startsWith('\\')) out.push({ t: 'meta', text: line.slice(2) });
    else out.push({ t: 'ctx', a: oldLine++, b: newLine++, text: line.slice(1) });
  }

  return out;
}

const HL_MAX = 2000; // characters: a longer line (a bundle's) is shown plain, coloured it takes a tenth of a second

const hlLine = (text, lang) => {
  try {
    return lang && text.length <= HL_MAX
      ? hljs.highlight(text, { language: lang, ignoreIllegals: true }).value
      : esc(text);
  } catch {
    return esc(text);
  }
};

const PLUS =
  '<button class="dlp" title="A comment on this line — for the review that goes to Claude, or sent alone · drag to more lines, or ⇧-click one with a box open, for a range">+</button>';

/** What a commit says of itself, over its files. */
const messageHtml = ({ subject, body, author, at }) =>
  `<div class="cmsg"><b>${esc(subject || 'No message')}</b><span class="who">${esc(author)} · ${esc(new Date(at).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span>${body ? `<p>${esc(body)}</p>` : ''}</div>`;

/** The message as the find has it: a file with a name and no lines. */
function messageKept(main) {
  const name = main.querySelector('.cmsg');

  changes.message = name && { path: '', name, sec: name, lines: [], blocks: [] };
}

const lineHtml = (line, lang) =>
  line.t === 'hunk'
    ? `<div class="dl hunk" data-at="${line.at}"><span class="na"></span><span class="nb"></span><span class="sg"></span><code>${esc(line.text)}</code></div>`
    : `<div class="dl ${line.t}" data-at="${line.at}" data-a="${line.a ?? ''}" data-b="${line.b ?? ''}"><span class="na">${line.a ?? ''}</span><span class="nb">${line.b ?? ''}</span><span class="sg">${line.t === 'add' ? '+' : line.t === 'del' ? '−' : ''}${line.t === 'meta' || changes.data?.commit ? '' : PLUS}</span><code>${line.t === 'meta' ? esc(line.text) : hlLine(line.text, lang)}</code></div>`;

const TABS = /\t/g;

/** A file's section: its head, and its lines in blocks not drawn yet. As wide as its longest line, so that the tint of
 *  every line goes on as far when it is scrolled sideways. */
function fileHtml(file, lines, words) {
  let wide = 0;

  for (const { text } of lines) {
    if (text.length > wide || text.includes('\t')) wide = Math.max(wide, text.replace(TABS, '        ').length);
  }

  const blocks = [];

  for (let from = 0; from < lines.length; from += DIFF_BLOCK) {
    blocks.push(`<div class="dbk bare" style="--rows:${Math.min(DIFF_BLOCK, lines.length - from)}"></div>`);
  }

  return `<section class="cfile" data-path="${esc(file.path)}" style="--wide:${wide}"><div class="fh"><span class="fp"><bdi>${esc(file.path)}</bdi></span><em>${fileCount(file)}</em></div>${words ? `<div class="cempty sm">${words}</div>` : blocks.join('')}</section>`;
}

/** The files of `data` drawn into `main`, their lines kept in changes.files. */
function drawDiff(main, data, list) {
  const chunks = new Map(splitDiff(data.patch).map(chunk => [chunk.path, chunk.text]));

  const files = data.files.map(file => {
    const left = data.left?.includes(file.path);
    const lines = left || file.binary ? [] : diffLines(chunks.get(file.path) || '');

    return {
      file,
      lines,
      words: left ? 'too long to show here' : file.binary ? 'a binary file' : lines.length ? '' : 'no lines to show',
    };
  });

  main.innerHTML = `<div class="cbody"><div class="cfiles">${list}</div><div class="cdiff">${data.commit ? messageHtml(data.commit) : ''}${files.map(({ file, lines, words }) => fileHtml(file, lines, words)).join('')}${data.truncated ? '<div class="cempty sm">…the rest is too long to show here</div>' : ''}${data.more ? `<div class="cempty sm">…and ${many(data.more, 'more new file')}, not read here</div>` : ''}</div></div>`;

  const sections = /** @type {NodeListOf<HTMLElement>} */ (main.querySelectorAll('.cfile'));

  changes.files = files.map(({ file: { path }, lines }, index) => {
    const sec = sections[index];

    /** @type {DiffFile} */
    const file = { path, lang: DIFF_LANG[(path.split('.').pop() || '').toLowerCase()], lines, blocks: [], sec };

    file.blocks = [.../** @type {NodeListOf<HTMLElement>} */ (sec.querySelectorAll('.dbk'))].map((el, order) => ({
      el,
      file,
      from: order * DIFF_BLOCK,
      bare: true,
    }));

    lines.forEach((line, at) => Object.assign(line, { at, file, block: file.blocks[Math.floor(at / DIFF_BLOCK)] }));
    return file;
  });

  changes.blocks = changes.files.flatMap(file => file.blocks);
  messageKept(main);
}

function drawBlock(block) {
  if (!block.bare) return;
  const { file, from, el } = block;

  el.innerHTML = file.lines
    .slice(from, from + DIFF_BLOCK)
    .map(line => lineHtml(line, file.lang))
    .join('');

  el.classList.remove('bare');
  block.bare = false;
}

/** The blocks near what is in sight, drawn before the frame that shows them. */
function drawNear() {
  const box = $('#chg .cdiff');
  const { blocks } = changes;

  if (!box?.clientHeight || !blocks.length) return;

  const { scrollTop, clientHeight } = box;
  const from = scrollTop - DIFF_AHEAD * clientHeight;
  const to = scrollTop + (1 + DIFF_AHEAD) * clientHeight;

  let low = 0;
  let high = blocks.length;

  while (low < high) {
    const mid = (low + high) >> 1;
    const { el } = blocks[mid];

    if (el.offsetTop + el.offsetHeight < from) low = mid + 1;
    else high = mid;
  }

  const due = [];

  for (; low < blocks.length && blocks[low].el.offsetTop < to; low++) if (blocks[low].bare) due.push(blocks[low]);

  if (!due.length) return;
  for (const block of due) drawBlock(block);
  if (find.on && find.kind.id === 'changes') findLight();
}

$('#chg').addEventListener('scroll', drawNear, { capture: true, passive: true });

/** The line an element of the diff is, or is in. */
const lineOf = el => {
  const row = el?.closest('.dl');
  const path = row?.closest('.cfile')?.dataset.path;

  return changes.files.find(file => file.path === path)?.lines[Number(row.dataset.at)] || null;
};

/** A line's element, its block drawn for it. */
function diffRow(line) {
  drawBlock(line.block);
  return /** @type {HTMLElement} */ (line.block.el.querySelector(`.dl[data-at="${line.at}"]`));
}

function goToFile(path) {
  changes.sel = path;

  for (const button of /** @type {NodeListOf<HTMLElement>} */ ($('#chg').querySelectorAll('.cf'))) {
    button.classList.toggle('on', button.dataset.path === path);
  }

  changes.files.find(file => file.path === path)?.sec.scrollIntoView({ block: 'start', behavior: 'instant' });
  drawNear();
}

/** The lines of a file of the diff that `range` has, each with the part of its code it has: whole where none is drawn. */
const linesIn = (file, range) =>
  file.blocks
    .filter(block => range.intersectsNode(block.el))
    .flatMap(block =>
      file.lines.slice(block.from, block.from + DIFF_BLOCK).flatMap(line => {
        if (block.bare) return [{ line, text: line.text }];
        const code = diffRow(line).querySelector('code');

        return range.intersectsNode(code) ? [{ line, text: partIn(range, code) }] : [];
      }),
    );

/** What is selected, when part of it is not drawn: the page would copy the lines it has, without a word on the rest. */
$('#chg').addEventListener('copy', event => {
  const picked = getSelection();

  if (!picked?.rangeCount) return;
  const range = picked.getRangeAt(0);
  const { blocks } = changes;

  if (!blocks.some(block => block.bare && range.intersectsNode(block.el))) return;
  const out = [];
  const said = changes.message?.sec;

  if (said && range.intersectsNode(said)) {
    for (const part of said.children) if (range.intersectsNode(part)) out.push(partIn(range, part));
  }

  for (const file of changes.files) {
    if (range.intersectsNode(file.sec.querySelector('.fh .fp'))) out.push(file.path);
    out.push(...linesIn(file, range).map(({ text }) => text));
  }

  event.clipboardData.setData('text/plain', out.join('\n'));
  event.preventDefault();
});

/** The part of `el`'s text that `range` has. */
function partIn(range, el) {
  const part = document.createRange();

  part.selectNodeContents(el);

  if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
    part.setStart(range.startContainer, range.startOffset);
  }

  if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
  return part.toString();
}
