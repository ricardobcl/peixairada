// Where another language's code calls kubectl (2026-12-28, for kubectl.mjs): Python, Node, Ruby, Perl, AppleScript, read
// by their strings and brackets alone. Pure, and no parser: a call is `["kubectl", …]` or `f("kubectl", …)`, its words up
// to the bracket's end, or a string that is a shell's line. What is only printed, looked for or compared is no call.
import { UNKNOWN } from './shell.mjs';
import { looksLikeChange, whatDoes } from './verbs.mjs';

/** @typedef {{ text?: string, name?: string, is?: string, of: string, deep: number }} Token a string's text, a name, or one
 *    character; `of`: the function whose brackets it stands in; `deep`: how many brackets
 *  @typedef {{ lines: string[], calls: string[][], loose: string[], clusters: string[] }} Calls the shell's lines; the
 *    arguments of each call; the other strings, for a call that does not say its verb; the clusters they name */

const QUOTED = {
  '"': /"((?:\\[\s\S]|[^"\\\n])*)"/y,
  "'": /'((?:\\[\s\S]|[^'\\\n])*)'/y,
  '`': /`((?:\\[\s\S]|[^`\\])*)`/y,
};

const LONG = { '"': /"((?:\\[\s\S]|[^"\\])*)"/y, "'": /'((?:\\[\s\S]|[^'\\])*)'/y }; // over more than one line, in Ruby or Perl
const TRIPLE = /("""|''')([\s\S]*?)\1/y;
const LIST = /(?:qw|%[wWxq])\s*(?:\(([^)]*)\)|\[([^\]]*)\]|\{([^}]*)\}|<([^>]*)>)/y; // `qw(kubectl get pods)`
const NAME = /[A-Za-z_$@][\w$]*(?:\.[A-Za-z_]\w*)*/y;
const HOLES = /[$#]?\{[^{}\n]*\}|%[sdr]\b/g; // f"{ctx}", `${ctx}`, "#{ctx}", "%s"

const PRINTS =
  /(?:^|\.)(?:print|println|puts|printf|say|warn|die|dialog|notification|raise|assert\w*)$|^console\.\w+$|^(?:log|logger|logging)\.\w+$|^(?:sys|process)\.std(?:out|err)\.write$/;

const LOOKS =
  /(?:^|\.)(?:startswith|endswith|startsWith|endsWith|includes|indexOf|index|find|match|test|search|count|has|which)$/;

const READS = /(?:^|\.)(?:get|pop|setdefault|getattr|add_argument)$/;
const WORDS = /^(?:if|else|for|in|and|or|not|is|None|True|False|null|undefined|true|false|await|new|const|let|var)$/;

const at = (/** @type {RegExp} */ shape, /** @type {string} */ code, /** @type {number} */ from) => {
  shape.lastIndex = from;
  return shape.exec(code);
};

const said = text => text.replace(/\\([\s\S])/g, (_, char) => (char === 'n' ? '\n' : char === 't' ? '\t' : char));

/** The names a function, a loop or an arrow has of its own: each is whatever it is given. @param {Token[]} tokens */
function ownNames(tokens) {
  /** @type {Set<string>} */
  const own = new Set();

  for (const [index, { name, is }] of tokens.entries()) {
    const opens = name && /^(?:def|function|lambda|for|as)$/.test(name);
    const arrow = is === '=' && tokens[index + 1]?.is === '>';

    // to its `:`, `{` or `in`, or back from the arrow to where its names begin
    for (
      let each = index + 1;
      opens && each < index + 40 && !/^(?::|\{|in|of)$/.test(tokens[each]?.is ?? tokens[each]?.name ?? ':');
      each++
    ) {
      if (tokens[each].name) own.add(tokens[each].name);
    }

    for (let each = index - 1; arrow && each >= 0 && each > index - 40; each--) {
      if (tokens[each].name) own.add(tokens[each].name);
      if (tokens[each].deep <= tokens[index].deep && tokens[each].is !== ')') break;
    }
  }

  return own;
}

/** The names that are one string wherever they stand (`CTX = "development-one"`), put into the strings that have them;
 *  what else a string leaves open is UNKNOWN. @param {Token[]} tokens @returns {Map<string, string>} */
function fills(tokens) {
  const own = ownNames(tokens);
  /** @type {Map<string, string>} */
  const names = new Map();

  for (const [index, { name }] of tokens.entries()) {
    const [last, next, after, then] = [index - 1, index + 1, index + 2, index + 3].map(each => tokens[each]);

    if (!name || next?.is !== '=' || after?.is === '=') {
      if (name && next?.is === '+' && after?.is === '=') own.add(name);
      continue;
    }

    const once =
      after?.text !== undefined && after.text.search(HOLES) < 0 && /^[\n;]?$/.test(then ? (then.is ?? '+') : '');

    if (!once || names.has(name) || /^[(,]$/.test(last?.is || '')) own.add(name);
    else names.set(name, after.text);
  }

  for (const name of own) names.delete(name);

  for (const token of tokens) {
    token.text = token.text?.replace(HOLES, hole => names.get(hole.replace(/^[$#]?\{\s*|\s*\}$/g, '')) ?? UNKNOWN);
  }

  return names;
}

/** @param {string} code @param {string} program what runs it @returns {Token[]} */
function tokensOf(code, program) {
  const script = /^(?:node|deno|bun|tsx|ts-node|zx|php)$/.test(program);
  const strict = script || program.startsWith('python'); // a string ends on its line
  /** @type {Token[]} */
  const tokens = [];
  /** @type {string[]} */
  const within = [];

  const put = (/** @type {Partial<Token>} */ token) =>
    tokens.push({ ...token, of: within[within.length - 1] ?? '', deep: within.length });

  for (let index = 0; index < code.length;) {
    const char = code[index];
    const comment = (char === '#' && !script) || (script && code.startsWith('//', index));

    if (comment || (script && code.startsWith('/*', index))) {
      const end = comment ? code.indexOf('\n', index) : code.indexOf('*/', index + 2) + 1;

      index = end <= 0 ? code.length : comment ? end : end + 1;
      continue;
    }

    const prefix = /^[rbfuRBFU]{1,2}(?=["'])/.exec(code.slice(index, index + 3))?.[0].length || 0;
    const from = index + prefix;
    const quote = code[from];
    const triple = at(TRIPLE, code, from);

    const string =
      triple ||
      (QUOTED[quote] && (at(QUOTED[quote], code, from) || (!strict && LONG[quote] && at(LONG[quote], code, from))));

    const list = !script && at(LIST, code, index);

    if (string) {
      put({ text: said(triple ? triple[2] : string[1]) });
      index = from + string[0].length;
      continue;
    }

    if (list) {
      put({ text: said(list.slice(1).find(each => each !== undefined) || '') });
      index += list[0].length;
      continue;
    }

    const name = at(NAME, code, index)?.[0];

    if (name) {
      put({ name });
      index += name.length;
      continue;
    }

    if (/[)\]}]/.test(char)) within.pop();
    if (!/[ \t\r]/.test(char)) put({ is: char });
    if (/[([{]/.test(char)) within.push(char === '(' ? tokens[tokens.length - 2]?.name || '(' : char);
    index++;
  }

  return tokens;
}

/** Whether a string is something to run, and not a key, a thing looked for or words to print. @param {Token[]} tokens
 *  @param {number} index @param {boolean} [whole] a whole line of a shell: one that is got or kept may still be run */
function isRun(tokens, index, whole) {
  const { of } = tokens[index];
  const [before, last, next, after] = [index - 2, index - 1, index + 1, index + 2].map(each => tokens[each]);

  if (PRINTS.test(of) || LOOKS.test(of) || PRINTS.test(last?.name || '')) return false;
  if (next?.name === 'in' || last?.name === 'in' || (next?.is === 'not' && after?.name === 'in')) return false;
  if ((next?.is === '=' && after?.is === '=') || (last?.is === '=' && /[=!]/.test(before?.is || ''))) return false;
  if (whole) return true;
  if (READS.test(of) || next?.is === ':') return false;
  return !(last?.is === '[' && (before?.name || before?.is === ']') && next?.is === ']'); // `row["label"]`
}

/** Past the brackets opened at `index`. @param {Token[]} tokens @param {number} index */
function past(tokens, index) {
  const { deep } = tokens[index];
  const end = tokens.findIndex((token, each) => each > index && token.deep === deep && /^[)\]}]$/.test(token.is || ''));

  return end < 0 ? tokens.length : end + 1;
}

/** The words after `"kubectl"`, up to the end of its list or its call, and of what is added to the list.
 *  @param {Token[]} tokens @param {number} start @param {Map<string, string>} names @returns {{ args: string[], end: number }} */
function wordsFrom(tokens, start, names) {
  const { deep } = tokens[start - 1];
  /** @type {string[]} */
  const args = [];
  let index = start;
  let glued = false; // `"--context=" + ctx`

  const put = (/** @type {string} */ word) => {
    if (glued) args[args.length - 1] += word;
    else args.push(word);
    glued = false;
  };

  while (index < tokens.length) {
    const { text, name, is, deep: here } = tokens[index];
    const next = tokens[index + 1];

    if (text !== undefined) put(text);
    else if (name && /[[(]/.test(next?.is || '')) {
      const end = past(tokens, index + 1);

      const own = /split$/.test(name)
        ? tokens.slice(index + 2, end).flatMap(token => token.text?.split(/\s+/) ?? [])
        : [];

      if (own.length) args.push(...own.filter(Boolean));
      else put(UNKNOWN);

      index = end;
      continue;
    } else if (name && !WORDS.test(name) && next?.is !== '=') put(names.get(name) ?? UNKNOWN);
    else if (is === '{') {
      index = past(tokens, index);
      continue;
    } else if (
      (is === '+' || is === '.' || is === '&') &&
      args.length &&
      /^(?:text|name)$/.test(kindOf(tokens[index - 1]))
    ) {
      glued = next?.text !== undefined || next?.name !== undefined;
    } else if (/^[\n;]$/.test(is || '') && here <= deep && (deep === 0 || here < deep)) break;
    else if (/^[)\]]$/.test(is || '') && here < deep && !(is === ']' && next?.is === '+')) break;

    index++;
  }

  return { args, end: index };
}

const kindOf = (/** @type {Token | undefined} */ token) =>
  token?.text !== undefined ? 'text' : token?.name !== undefined ? 'name' : '';

/** A string and what is added to it, as one line. @param {Token[]} tokens @param {number} index @param {Map<string, string>} names */
function lineFrom(tokens, index, names) {
  let line = tokens[index].text;

  for (let each = index + 1; each < tokens.length;) {
    const { text, is } = tokens[each];
    const next = tokens[each + 1];

    if (text !== undefined) {
      line += text; // `"kubectl " "get pods"`
      each++;
    } else if (/^[+.&]$/.test(is || '') && kindOf(next)) {
      line += next.text ?? names.get(next.name) ?? UNKNOWN;
      each += 2;
      if (next.name && /[[(]/.test(tokens[each]?.is || '')) each = past(tokens, each);
    } else break;
  }

  return line;
}

/** @param {string} code @param {string} program @returns {Calls} */
export function callsIn(code, program) {
  const tokens = tokensOf(code, program);
  const names = fills(tokens);
  /** @type {Calls} */
  const found = { lines: [], calls: [], loose: [], clusters: [] };
  const taken = new Set();

  for (const [index, { text }] of tokens.entries()) {
    if (text === undefined) continue;

    if (/^(?:\S*\/)?kubectl$/.test(text.trim())) {
      if (!isRun(tokens, index)) continue;
      const { args, end } = wordsFrom(tokens, index + 1, names);

      const { does } = whatDoes(args);

      if (does === 'changes' && tokens[index].of !== '[' && !looksLikeChange(args)) continue; // `replace("kubectl", "k")`
      found.calls.push(args);
      if (does !== 'unsaid') for (let each = index; each < end; each++) taken.add(each);
    } else if (/(?:^|[\s;&|(`/])kubectl\s/.test(text)) {
      if (isRun(tokens, index, true)) found.lines.push(lineFrom(tokens, index, names));
      taken.add(index);
    }
  }

  for (const [index, { text }] of tokens.entries()) {
    if (text === undefined || !isRun(tokens, index)) continue;
    const [, own] = /^--(?:context|cluster)(?:=(.*))?$/s.exec(text) || [null, null];

    if (own !== null) {
      found.clusters.push(
        own ||
          (tokens[index + 1]?.is === ',' && (tokens[index + 2]?.text ?? names.get(tokens[index + 2]?.name))) ||
          UNKNOWN,
      );
    }

    if (!taken.has(index)) found.loose.push(text);
  }

  return found;
}
