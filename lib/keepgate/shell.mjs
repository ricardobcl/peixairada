// A shell line as the commands it would run (2026-12-28), for the gate (kubectl.mjs): pure, and never run. Chains, pipes,
// subshells, `$(…)`, quotes, heredocs, arrays. A word becomes its arguments once somebody says what each name is
// (`expand`), with UNKNOWN where nobody can. No parser of the whole language: what it cannot follow is UNKNOWN, and the
// caller takes that for the worst.

export const UNKNOWN = '\0';

const NAME = /^[A-Za-z_]\w*/;

/** @typedef {string | string[]} Value a name's: its letters, or an array's words
 *  @typedef {{ text?: string, name?: string, run?: string, bare?: boolean, index?: string, from?: number, most?: number,
 *    or?: Part[], set?: Part[], file?: boolean }} Part a word's: letters, a name's value, `$(…)`; `bare` outside quotes;
 *    `${name[index]}`, `${name:from:most}`, `${name:-or}`, `${name:+set}`; `file`: `<(…)`
 *  @typedef {{ parts: Part[], bare: boolean, list?: Word[] }} Word `bare` with no quote in it; `list`: `name=(…)`
 *  @typedef {{ words: Word[], op: string, after: string, texts: { text: string, quoted: boolean }[], out?: Word, in?: Word }} Command
 *    `op` before it, `after` it; `texts`: its heredocs; `out`: the file it writes, `in` the one it is given
 *  @typedef {(name: string, run?: string) => Value | null} ValueOf a name's value, null where nobody says; `name[]` one of an
 *    array's; `$(` with what it runs: what that prints; `<(` a file of it */

const HEREDOC = /<<-?[ \t]*(["']?)([\w-]+)\1[^\n]*\n/y;

/** Where a heredoc opened at `at` ends, whatever its text has in it; `at` where none is. */
function pastHeredoc(text, at) {
  HEREDOC.lastIndex = at;
  const found = text[at - 1] === '<' ? null : HEREDOC.exec(text);

  if (!found) return at;
  const end = new RegExp(`^[ \\t]*${found[2]}$`, 'm').exec(text.slice(HEREDOC.lastIndex));

  return end ? HEREDOC.lastIndex + end.index + end[0].length - 1 : at;
}

/** Where a quote opened at `at` ends: in `$'it\\'s'`, unlike `'it'`, a backslash goes with what is after it. */
function endOfQuote(text, at) {
  if (text[at - 1] !== '$') return text.indexOf("'", at + 1);
  let index = at + 1;

  while (index < text.length && text[index] !== "'") index += text[index] === '\\' ? 2 : 1;
  return index < text.length ? index : -1;
}

/** Where the bracket opened at `at` ends, quotes, heredocs and nested ones passed over. */
function closes(text, at, open, close) {
  let deep = 0;

  for (let index = at; index < text.length; index++) {
    const char = text[index];

    if (char === '\\') index++;
    else if (char === '<' && open === '(' && text[index + 1] === '<') index = pastHeredoc(text, index);
    else if (char === "'") index = endOfQuote(text, index);
    else if (char === '"') {
      for (index++; index < text.length && text[index] !== '"'; index++) {
        if (text[index] === '\\') index++;
        else if (text.startsWith('$(', index)) index = closes(text, index + 1, '(', ')');
      }
    } else if (char === open) deep++;
    else if (char === close && --deep === 0) return index;

    if (index < 0) break;
  }

  return text.length;
}

const NAMED = /^=?([A-Za-z_]\w*|\d+|[@*])(?:\[([^\]]*)\])?(?::(\d+)(?::(\d+))?)?(?:(:?[-=+?])([\s\S]*))?$/;

/** What stands in `${…}`: any change of a value but these is not followed. @returns {Part} */
function named(inside) {
  const [, name, index, from, most, how, other] = NAMED.exec(inside) || [];

  if (!name) return { text: UNKNOWN };
  /** @type {Part} */
  const part = { name };

  if (index !== undefined) part.index = index;
  if (from !== undefined) part.from = Number(from);
  if (most !== undefined) part.most = Number(most);
  if (/[-=]$/.test(how || '')) part.or = partsOf(other);
  if (/\+$/.test(how || '')) part.set = partsOf(other);
  return part;
}

/** What a `$` or a backtick at `at` stands for, and where it ends: `[part, next]`, or null for a plain one. */
function dollar(text, at) {
  if (text[at] === '`') {
    const end = text.indexOf('`', at + 1);

    return [{ run: text.slice(at + 1, end < 0 ? undefined : end) }, end < 0 ? text.length : end + 1];
  }

  if (text.startsWith('$((', at)) return [{ text: UNKNOWN }, closes(text, at + 1, '(', ')') + 1];

  if (text.startsWith('$(', at)) {
    const end = closes(text, at + 1, '(', ')');

    return [{ run: text.slice(at + 2, end) }, end + 1];
  }

  if (text.startsWith('${', at)) {
    const end = closes(text, at + 1, '{', '}');

    return [named(text.slice(at + 2, end)), end + 1];
  }

  const name = NAME.exec(text.slice(at + 1))?.[0] || /^[\d@*]/.exec(text.slice(at + 1))?.[0];

  if (name) return [{ name }, at + 1 + name.length];
  return /^[?$!#-]/.test(text.slice(at + 1)) ? [{ text: UNKNOWN }, at + 2] : null;
}

const ESCAPES = { n: '\n', t: '\t', r: '\r' };

/** What `$'…'`, `printf` and `echo -e` make of a text's backslashes. @param {string} text */
export const unescaped = text => text.replace(/\\(.)/g, (_, char) => ESCAPES[char] ?? char);

/** The parts of a text within double quotes, or of a heredoc's that is not quoted. */
export function partsOf(text) {
  /** @type {Part[]} */
  const parts = [];
  let at = 0;
  let from = 0;

  const plain = (/** @type {number} */ to) => ({ text: text.slice(from, to).replace(/\\([$`"\\])/g, '$1') });

  while (at < text.length) {
    const found = text[at] === '$' || text[at] === '`' ? dollar(text, at) : null;

    if (found) {
      parts.push(plain(at), found[0]);
      from = at = found[1];
    } else at += text[at] === '\\' ? 2 : 1;
  }

  parts.push(plain(text.length));
  return parts.filter(part => part.text !== '');
}

const OPS = ['&&', '||', ';;', '|&', ';', '|', '&', '(', ')', '\n'];
const REDIRECT = /^(?:\d*|&)(?:<<<|<<-?|<>|>>|>\||[<>]&?)/;

/** The commands of a line, in order. @returns {Command[]} */
export function commandsOf(text) {
  /** @type {Command[]} */
  const commands = [];
  /** @type {{ end: string, dash: boolean, quoted: boolean, of: Command }[]} */
  const owed = []; // heredocs whose text begins at the next line
  let at = 0;
  let now = /** @type {Command} */ ({ words: [], op: '', after: '', texts: [] });
  /** @type {Word | null} */
  let word = null;
  let into = ''; // what the word being read belongs to: a redirect

  const put = (/** @type {Part} */ part, bare = false) => {
    word ||= { parts: [], bare: true };
    if (!bare) word.bare = false;
    word.parts.push({ ...part, bare });
  };

  const ends = () => {
    if (!word) return;

    if (into.endsWith('<<<')) {
      now.texts.push({ text: word.parts.map(part => part.text ?? UNKNOWN).join(''), quoted: true });
    } else if (/<<-?$/.test(into)) {
      const end = word.parts.map(part => part.text ?? '').join('');

      owed.push({ end, dash: into.endsWith('-'), quoted: !word.bare, of: now });
    } else if (!into) now.words.push(word);
    else if (/^[1&]?>/.test(into) && !into.endsWith('&')) now.out = word;
    else if (into === '<') now.in = word;

    into = '';
    word = null;
  };

  const next = op => {
    ends();
    if (op === '\n' && !now.words.length && !now.texts.length && /^(?:&&|\|\|?|\|&)$/.test(now.op)) return; // it goes on
    now.after = op;
    if (now.words.length || now.texts.length || op === '(' || op === ')') commands.push(now);
    now = { words: [], op, after: '', texts: [] };
  };

  while (at < text.length) {
    const char = text[at];

    if (char === '\\') {
      if (text[at + 1] !== '\n') put({ text: text[at + 1] ?? '' });
      at += 2;
    } else if (char === "'") {
      const end = endOfQuote(text, at);
      const own = text.slice(at + 1, end < 0 ? undefined : end);

      put({ text: text[at - 1] === '$' ? unescaped(own) : own });
      at = end < 0 ? text.length : end + 1;
    } else if (char === '"') {
      let end = at + 1;

      while (end < text.length && text[end] !== '"') {
        if (text[end] === '\\') end += 2;
        else if (text.startsWith('$(', end)) end = closes(text, end + 1, '(', ')') + 1;
        else end++;
      }

      put({ text: '' });
      for (const part of partsOf(text.slice(at + 1, end))) put(part);
      at = end + 1;
    } else if (char === '$' && /^\$["']/.test(text.slice(at, at + 2))) at++;
    else if (char === '$' || char === '`') {
      const found = dollar(text, at);

      put(found ? found[0] : { text: '$' }, true);
      at = found ? found[1] : at + 1;
    } else if (char === ' ' || char === '\t') {
      ends();
      at++;
    } else if (char === '(' && word?.parts.length === 1 && /^[A-Za-z_]\w*\+?=$/.test(word.parts[0].text || '')) {
      const end = closes(text, at, '(', ')');

      word.list = commandsOf(text.slice(at + 1, end)).flatMap(({ words }) => words);
      at = end + 1;
    } else if (char === '#' && !word) {
      const end = text.indexOf('\n', at);

      at = end < 0 ? text.length : end;
    } else if (
      (!word || /^\d*$/.test(word.parts[0]?.text ?? '-') || /[<>]/.test(char)) &&
      REDIRECT.test(text.slice(at))
    ) {
      const op = REDIRECT.exec(text.slice(at))[0];

      if (/^[<>]\($/.test(text.slice(at, at + 2))) {
        const end = closes(text, at + 1, '(', ')');

        put({ run: text.slice(at + 2, end), file: true }, true);
        at = end + 1;
        continue;
      }

      if (word && /^\d+$/.test(word.parts.map(part => part.text ?? '-').join(''))) word = null;
      ends();
      into = op;
      at += op.length;
    } else {
      const op = OPS.find(each => text.startsWith(each, at));

      if (!op) {
        const plain = /^[^\s\\'"$`#;|&()<>]+|^#/.exec(text.slice(at))[0];

        put({ text: plain }, true);
        at += plain.length;
        continue;
      }

      next(op);
      at += op.length;

      if (op === '\n') {
        for (const { end, dash, quoted, of } of owed.splice(0)) {
          const lines = text.slice(at).split('\n');
          const last = lines.findIndex(line => (dash ? line.trimStart() : line) === end);
          const own = lines.slice(0, last < 0 ? undefined : last).join('\n');

          of.texts.push({ text: own, quoted });
          at = last < 0 ? text.length : Math.min(text.length, at + own.length + (last ? 1 : 0) + lines[last].length);
        }
      }
    }
  }

  next('');
  return commands;
}

/** A part as letters or an array's words. @param {Part} part @param {ValueOf} valueOf @returns {Value} */
function valueOfPart({ text, name, run, index, from, most, or, set, bare, file }, valueOf) {
  if (run !== undefined) return valueOf(file ? '<(' : '$(', run) ?? UNKNOWN;
  if (!name) return text ?? '';
  const whole = index === undefined || /^[@*]$/.test(index);
  const said = valueOf(whole ? name : `${name}[]`); // which one of an array's is not followed: any of them
  const told = said !== null && !said.includes(UNKNOWN);

  if (set) return told ? (said.length ? textOf(set, valueOf) : '') : UNKNOWN;
  if (or && !said?.length) return textOf(or, valueOf);
  if (said === null) return UNKNOWN;
  if (from !== undefined) return Array.isArray(said) ? said.slice(...cut(name, from, most)) : UNKNOWN;
  // `$name` of an array is all of it in zsh, its first word in bash; within quotes one word
  return Array.isArray(said) && !bare && name !== '@' && index !== '@' ? said.join(' ') : said;
}

/** Which of its words `:from:most` leaves: `$@` counts from 1. @returns {[number, number | undefined]} */
const cut = (name, from, most) => {
  const first = /^[@*]$/.test(name) ? Math.max(0, from - 1) : from;

  return [first, most === undefined ? undefined : first + most];
};

/** Parts as one text. @param {Part[]} parts @param {ValueOf} valueOf */
export const textOf = (parts, valueOf) =>
  parts
    .map(part => valueOfPart(part, valueOf))
    .map(value => (Array.isArray(value) ? value.join(' ') : value))
    .join('');

/** A word as the arguments it becomes.
 *  @param {Word} word @param {ValueOf} valueOf @returns {string[]} */
export function expand(word, valueOf) {
  /** @type {string[]} */
  const out = [];
  /** @type {string | null} */
  let now = null;

  for (const part of word.parts) {
    const value = valueOfPart(part, valueOf);
    const splits = part.bare && part.text === undefined;

    if (!splits && !Array.isArray(value)) {
      now = (now ?? '') + value;
      continue;
    }

    const pieces = Array.isArray(value) ? value : value.split(/\s+/).filter(Boolean);

    if (!pieces.length && now === '') now = null; // `"$@"` of nothing is no argument at all

    for (const [index, piece] of pieces.entries()) {
      if (index) out.push(now);
      now = index ? piece : (now ?? '') + piece;
    }
  }

  if (now !== null) out.push(now);
  return out;
}
