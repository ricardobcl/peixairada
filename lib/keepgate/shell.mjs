// A shell line as the commands it would run (2026-12-28), for the gate (kubectl.mjs): pure, and never run. Chains, pipes,
// subshells, `$(…)`, quotes, heredocs, the variables and the functions the line itself sets. A word is the list of what
// it may be: two values from a `for`, or one with UNKNOWN where the line does not say. No parser of the whole language:
// what it cannot follow is UNKNOWN, and the caller takes that for the worst.

export const UNKNOWN = '\0';

const MOST = 64; // what one word may be: more is not told
const NAME = /^[A-Za-z_]\w*/;

/** @typedef {{ text?: string, name?: string, run?: string, bare?: boolean }} Part a word's: letters, a variable, `$(…)`; `bare` outside quotes
 *  @typedef {{ parts: Part[], bare: boolean }} Word `bare` with no quote in it
 *  @typedef {{ words: Word[], op: string, after: string, texts: { text: string, quoted: boolean }[], out?: string }} Command `op` before it, `after` it; `texts`: its heredocs; `out`: the file it writes */

/** Where the bracket opened at `at` ends, quotes and nested ones passed over. */
function closes(text, at, open, close) {
  let deep = 0;

  for (let index = at; index < text.length; index++) {
    const char = text[index];

    if (char === '\\') index++;
    else if (char === "'") index = text.indexOf("'", index + 1);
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
    const inside = text.slice(at + 2, end);
    const fallback = /^(\w+):?[-=](.*)$/s.exec(inside);

    // `${name:-x}` is either; any other change of a value is not followed
    if (/^(?:\w+|@|\*)$/.test(inside)) return [{ name: inside }, end + 1];
    return [fallback ? { name: fallback[1], text: fallback[2] } : { text: UNKNOWN }, end + 1];
  }

  const name = NAME.exec(text.slice(at + 1))?.[0] || /^[\d@*]/.exec(text.slice(at + 1))?.[0];

  if (name) return [{ name }, at + 1 + name.length];
  return /^[?$!#-]/.test(text.slice(at + 1)) ? [{ text: UNKNOWN }, at + 2] : null;
}

/** The parts of a text within double quotes, or of a heredoc's that is not quoted. */
export function partsOf(text) {
  /** @type {Part[]} */
  const parts = [];
  let at = 0;
  let from = 0;

  while (at < text.length) {
    const found = text[at] === '$' || text[at] === '`' ? dollar(text, at) : null;

    if (found) {
      parts.push({ text: text.slice(from, at) }, found[0]);
      from = at = found[1];
    } else at += text[at] === '\\' ? 2 : 1;
  }

  parts.push({ text: text.slice(from).replace(/\\([$`"\\])/g, '$1') });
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
    else if (into.includes('>') && !into.endsWith('&')) now.out = word.parts.map(part => part.text ?? UNKNOWN).join('');

    into = '';
    word = null;
  };

  const next = op => {
    ends();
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
      const end = text.indexOf("'", at + 1);

      put({ text: text.slice(at + 1, end < 0 ? undefined : end) });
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

        put({ run: text.slice(at + 2, end) }, true);
        put({ text: UNKNOWN }, true);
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

const product = (left, right) => {
  const all = [...new Set(left.flatMap(one => right.map(other => one + other)))];

  return all.length > MOST ? [UNKNOWN] : all;
};

/** A word as the arguments it becomes, each the list of what it may be. `valueOf` a name's: its values, or null.
 *  @param {Word} word @param {(name: string) => string[] | null} valueOf @param {string[][]} [all] what `$@` is */
export function expand(word, valueOf, all) {
  /** @type {string[][]} */
  const out = [];
  /** @type {string[] | null} */
  let now = null;

  for (const { text, name, run, bare } of word.parts) {
    if (name === '@' || name === '*') {
      const [first, ...rest] = all || [[UNKNOWN]];

      if (first) now = product(now || [''], first);
      else if (now?.join('') === '') now = null; // `"$@"` of nothing is no argument at all

      for (const each of rest) {
        out.push(now);
        now = each;
      }

      continue;
    }

    const known = name ? valueOf(name) : null;
    const values = run !== undefined ? [UNKNOWN] : name ? known || [text ?? UNKNOWN] : [text ?? ''];
    const split = bare && known?.length === 1 && /\s/.test(known[0].trim()) ? known[0].trim().split(/\s+/) : null;

    if (!split) {
      now = product(now || [''], values);
      continue;
    }

    now = product(now || [''], [split[0]]);

    for (const piece of split.slice(1)) {
      out.push(now);
      now = [piece];
    }
  }

  if (now) out.push(now);
  return out;
}
