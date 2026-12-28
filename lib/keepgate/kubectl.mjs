// What a shell line would change on a Kubernetes cluster (2026-12-28): pure. The gate asks you before `kubectl` changes one
// that is not in a plugin's list of those it may change freely (`ctx.gate`); a cluster the line does not name counts as
// production, for the current one is anybody's to move. Reads are never asked about.
// The line is walked as a shell would run it, each command once for every value its names may have by then: a name set
// in one branch keeps what it was in the other. Not a lock: it reads the line, not the scripts it runs nor what a program
// of its own calls.
import { callsIn } from './code.mjs';
import { commandsOf, expand, partsOf, textOf, unescaped, UNKNOWN } from './shell.mjs';
import { kubectlChanges, looksLikeChange, switchesTo, whatDoes } from './verbs.mjs';

/** @typedef {import('./shell.mjs').Command} Command
 *  @typedef {import('./shell.mjs').Part} Part
 *  @typedef {import('./shell.mjs').Value} Value
 *  @typedef {import('./shell.mjs').ValueOf} ValueOf
 *  @typedef {import('./shell.mjs').Word} Word
 *  @typedef {Map<string, Value[]>} Vars what each name may be; a new map at every change, so that one can be kept
 *  @typedef {{ kind: string, before: Vars, ends: Vars[], all: boolean, over?: boolean, op: string, won: Vars | null,
 *    failed: Vars | null }} Block an `if`, a loop, a `case`, a group: the names as it began, and at the end of each branch;
 *    `all`: one of them runs for sure; `over`: the last has ended; `op`, `won`, `failed`: the chain it stands in
 *  @typedef {{ vars: Vars, failed: Vars | null, locals?: Map<string, Value[] | undefined>, names: Map<string, Command[]>,
 *    aliases: Map<string, string>, files: Map<string, string[]>, args?: string[], sure?: boolean, unsaid?: string[][],
 *    at: string[] | null, strict: boolean, deep: number, left: { count: number, cut: boolean },
 *    env: (name: string) => string | undefined, found: string[] }} State
 *    `failed`: the names if the chain has failed by now, null if it cannot have; `locals`: what a function's own names were
 *    outside it; `names`: the line's own functions; `files`: what it wrote, by the file's own name; `args`: `$1` on;
 *    `sure`: this command runs, once; `unsaid`: within another language's string, the clusters of each kubectl with no
 *    verb beside it; `at`: the cluster it switched to; `left`: how much is read; `found`: the cluster of each change, ''
 *    for one the line does not say */

const MOST = 64; // what one name may be, and the ways one command is read: more is not told

const SHELL = /^(?:ba|z|da|k|fi)?sh$/;
const CODE = /^(?:python[\d.]*|node|ruby|perl|deno|bun|php|osascript|tsx|ts-node|zx)$/;
const GIVEN = /^(?:-\w*[ceEpr]|--eval|--print|eval)$/; // the code comes next
const WORDS = /^(?:ssh|watch|parallel|su|script|tmux|screen|entr|flock|expect|hyperfine)$/; // a string they are given is a command
const FILLS = /^(?:parallel|find|fd)$/; // `{}` is what they find
const RUNNERS = /^(?:sudo|doas|env|nohup|time|timeout|nice|xargs|command|builtin|exec|caffeinate|watch|parallel)$/; // they run what comes after

const words = text => new Set(text.split(/\s+/));

// programs that take the word kubectl as a word: what they look for, print, install or write down
const SAYS = words(
  `echo printf grep egrep fgrep zgrep rg ag ack which whereis type man hash brew git gh glab cat bat head tail less more
   ls stat file touch rm cp mv ln chmod chown mkdir tar unzip shasum sha256sum curl wget sed jq yq tr cut sort uniq wc
   diff test [ [[ pgrep pkill killall ps open code tee unset alias unalias apt apt-get npm asdf case return exit cd
   pbcopy say : true false`,
);

/** @type {Record<string, RegExp>} what these do with a program's name, but for running it */
const INSTALLS = {
  mise: /^(?:exec|x|run|r|watch|w)$/,
  docker: /^(?:run|exec|compose|container)$/,
  podman: /^(?:run|exec|compose|container)$/,
  nerdctl: /^(?:run|exec|compose|container)$/,
};

const KEYWORDS = words('if then else elif do while until ! { } time fi done esac coproc');
const OPENS = /^(?:if|while|until|\{)$/;
const PLAIN = /^(?:cd|echo|printf|export|local|declare|typeset|readonly|set|shift|source|\.|:|true|mkdir)$/; // taken to work, always
const MOVES = /^(?:tsh|aws|gcloud|az|doctl|eksctl|kubie)$/; // each may move the current cluster
const SETS = /^(?:export|local|declare|typeset|readonly)$/;
const ASSIGNS = /^([A-Za-z_]\w*)(\+?)=([\s\S]*)$/;

const base = (/** @type {string} */ value) => value.slice(value.lastIndexOf('/') + 1);

// ---- what a name may be ----

/** The names of every branch as one: each with all it may be. @param {State} state @param {(Vars | null)[]} branches */
function either(state, branches) {
  const all = [...new Set(branches.filter(vars => vars !== null))];

  if (all.length < 2) return all[0] || state.vars;
  /** @type {Vars} */
  const one = new Map();

  for (const name of new Set(all.flatMap(vars => [...vars.keys()]))) {
    /** @type {Map<string, Value>} */
    const values = new Map();

    for (const vars of all) {
      for (const value of vars.get(name) || [state.env(name) ?? UNKNOWN]) values.set(JSON.stringify(value), value);
    }

    one.set(name, values.size > MOST ? [UNKNOWN] : [...values.values()]);
  }

  state.left.count -= one.size >> 3; // thousands of names at every branch are more than is read
  return one;
}

/** All a name may be by now: null alone where nobody says. @param {string} name @param {State} state @returns {(Value | null)[]} */
function valuesOf(name, state) {
  if (/^[@*]$/.test(name)) return [state.args || null];
  if (/^\d+$/.test(name)) return [state.args && name !== '0' ? (state.args[Number(name) - 1] ?? '') : null];

  if (name.endsWith('[]')) {
    const words = valuesOf(name.slice(0, -2), state).flat();

    return words.map(word => word?.replace(/^\[[^\]]*\]=/, '') ?? null); // `([prod]=x)`: its values
  }

  return state.vars.get(name) || [state.env(name) ?? null];
}

/** The names in a word. @param {Part[]} parts @returns {string[]} */
const namesIn = parts =>
  parts.flatMap(({ name, index, or = [], set = [] }) =>
    name ? [index === undefined || /^[@*]$/.test(index) ? name : `${name}[]`, ...namesIn(or), ...namesIn(set)] : [],
  );

/** Every way the names of a command may stand together. @param {string[]} names @param {State} state @returns {ValueOf[]} */
function ways(names, state) {
  const each = [...new Set(names)].map(name => {
    const values = valuesOf(name, state);

    return { name, values: values.length ? values : [''] };
  });

  const fits = each.reduce((count, { values }) => count * values.length, 1) <= MOST;
  /** @type {Map<string, Value | null>[]} */
  let all = [new Map()];

  for (const { name, values } of each) {
    if (fits) all = all.flatMap(way => values.map(value => new Map(way).set(name, value)));
    else all[0].set(name, values.length === 1 ? values[0] : null);
  }

  return all.map(way => {
    let deep = 0; // a `$(…)` within another

    /** @type {ValueOf} */
    const valueOf = (name, run) => {
      if (name === '$(') {
        if (deep > 4) return null;
        deep++;
        const text = printed(run, valueOf, state);

        deep--;
        return text;
      }

      if (name === '<(') {
        const file = run.replace(/\W+/g, '-');

        writes(file, String(valueOf('$(', run) ?? ''), state);
        return `/dev/fd/${file}`;
      }

      if (way.has(name)) return way.get(name) ?? null;
      const values = valuesOf(name, state);

      return values.length === 1 ? values[0] : null;
    };

    return valueOf;
  });
}

// ---- what a command prints, and what a file it wrote says ----

const KUBECTL = /^\s*(?:(?:mise|asdf)\s+)?(?:which|where|whence|command\s+-v|type\s+-p)\s+kubectl\s*(?:2>\s*\S+\s*)?$/; // what it prints is kubectl

/** A file by its own name: `./fix.sh` is `/tmp/fix.sh` after a `cd`. @param {string} file @param {string} text @param {State} state */
const writes = (file, text, state) =>
  void state.files.set(base(file), [...new Set([...(state.files.get(base(file)) || []), text])]);

/** What the line wrote to a file, null for one it did not. @param {string | undefined} file @param {State} state */
const fileOf = (file, state) => (file && state.files.get(base(file))?.join('\n')) || null;

/** What `echo`, `printf` or a `cat` of a heredoc prints, null for any other. @param {Command} command @param {ValueOf} valueOf @param {State} state */
function prints(command, valueOf, state) {
  const [program, ...args] = command.words.flatMap(word => expand(word, valueOf));

  if (program === 'echo') {
    const from = args.findIndex(value => !/^-[neE]+$/.test(value));
    const text = from < 0 ? '' : args.slice(from).join(' ');

    return /^-n?e/.test(args[0] ?? '') ? unescaped(text) : text;
  }

  if (program === 'printf') {
    const [format = '', ...rest] = args[0] === '--' ? args.slice(1) : args;
    const each = /%[-\d.]*[a-zA-Z]/g;
    const holes = format.match(each)?.length || 0;
    let text = '';

    do text += unescaped(format).replace(each, () => rest.shift() ?? '');
    while (holes && rest.length);
    return text;
  }

  if (program !== 'cat') return null;
  const files = args.filter(value => !value.startsWith('-'));

  if (files.length) {
    return files.every(file => fileOf(file, state) !== null) ? files.map(file => fileOf(file, state)).join('\n') : null;
  }

  return command.texts.length ? given(command, valueOf).join('\n') : null;
}

/** What `$(…)` prints. @param {string} run @param {ValueOf} valueOf @param {State} state */
function printed(run, valueOf, state) {
  if (KUBECTL.test(run)) return 'kubectl';
  if (!/^\s*(?:echo|printf|cat)\b/.test(run)) return null;
  const all = commandsOf(run);

  return all.length === 1 ? prints(all[0], valueOf, state) : null;
}

/** A command's heredocs, their names said. @param {Command} command @param {ValueOf} valueOf */
const given = (command, valueOf) =>
  command.texts.map(({ text, quoted }) => (quoted ? text : textOf(partsOf(text), valueOf)));

const PASSES = /^(?:tee|cat|sort|uniq|head|tail|tac|grep)$/; // they print what they are given, or some of it

/** What a command reads, as far as the line says: its heredocs, a file the line wrote, what is printed into its pipe.
 *  @param {Command} command @param {Command[]} before the rest of the pipe, the nearest first @param {ValueOf} valueOf
 *  @param {State} state @returns {string[]} */
function stdin(command, before, valueOf, state) {
  if (command.texts.length) return given(command, valueOf);
  if (command.in) return [fileOf(expand(command.in, valueOf)[0], state) ?? []].flat();

  for (const each of before) {
    const text = prints(each, valueOf, state);

    if (text !== null) return [text];
    if (!PASSES.test(keyword(each.words[0]))) return [];
  }

  return [];
}

// ---- the walk ----

/** @param {string} text @param {State} state */
function readText(text, state) {
  // a function or a file of the line's own has no such word in its call
  if (!/kubectl|\$/.test(text) && !state.names.size && !state.aliases.size && !state.files.size) return;
  if (state.deep >= 8) state.left.cut = true;
  else readAll(commandsOf(text), Object.assign(state, { deep: state.deep + 1 }));
}

/** A shell of its own within this one: what it sets stays in it; it may have moved the cluster.
 *  @param {State} state @param {Partial<State>} more @param {(inner: State) => void} read */
function inside(state, more, read) {
  const inner = { ...state, failed: null, ...more };

  read(inner);
  if (inner.at !== state.at) state.at = null;
  return inner;
}

/** `eval`, a file read in: what they set stays set. @param {State} state @param {Partial<State>} more @param {(inner: State) => void} read */
const sameShell = (state, more, read) => void (state.vars = inside(state, more, read).vars);

/** A function's body: what it sets stays set, but for its own names. @param {State} state @param {Command[]} body @param {string[]} args */
function callOf(state, body, args) {
  if (state.deep >= 8) return void (state.left.cut = true);
  /** @type {State['locals']} */
  const locals = new Map();

  sameShell(state, { args, locals, deep: state.deep + 1 }, inner => readAll(body, inner));

  for (const [name, values] of locals) {
    state.vars = new Map(state.vars);
    if (values) state.vars.set(name, values);
    else state.vars.delete(name);
  }
}

/** A word that is one of the shell's own, bare. @param {Word | undefined} word */
const keyword = word => (word?.parts.length === 1 && word.parts[0].bare && word.parts[0].text) || '';

/** A block begins: its chain waits outside it. @param {string} kind @param {string} op @param {Vars | null} won @param {State} state @param {Block[]} blocks */
function opens(kind, op, won, state, blocks) {
  blocks.push({ kind, before: state.vars, ends: [], all: /^[{(]$/.test(kind), op, won, failed: state.failed });
  state.failed = null;
}

/** A block ends: its names are those of any branch, its chain goes on. @param {State} state @param {Block[]} blocks */
function shuts(state, blocks) {
  const block = blocks.pop();

  if (!block) return;
  const last = block.kind === '(' ? block.before : block.over ? null : either(state, [state.vars, state.failed]);

  chains(
    block.op,
    block.won,
    block.failed,
    either(state, [last, ...block.ends, block.all ? null : block.before]),
    true,
    state,
  );
}

/** The names once a command of a chain has run, or has not. @param {string} op @param {Vars | null} won @param {Vars | null} failed
 *  @param {Vars} after @param {boolean} fails whether it can @param {State} state */
function chains(op, won, failed, after, fails, state) {
  const lost = fails ? after : null;

  state.failed = op === '&&' ? (failed || lost) && either(state, [failed, lost]) : lost;
  state.vars = op === '||' && won ? either(state, [won, after]) : after;
}

/** @param {Command[]} commands @param {State} state */
function readAll(commands, state) {
  /** @type {Block[]} */
  const blocks = [];

  for (let index = 0; index < commands.length; index++) {
    const command = commands[index];
    const [next, body] = [commands[index + 1], commands[index + 2]];
    const { op, after } = command;

    if (--state.left.count < 0) return void (state.left.cut = true);

    // `name() { … }`: read where it is called
    if (after === '(' && command.words.length && next?.after === ')' && !next.words.length && body) {
      const end = bodyEnd(commands, index + 2);

      state.names.set(
        textOf(command.words[command.words.length - 1].parts, () => null),
        commands.slice(index + 2, end + 1),
      );

      index = end;
      continue;
    }

    const won = op === '||' ? state.vars : null; // this one runs where what was before failed

    if (won) state.vars = state.failed || state.vars;
    else if (!/^(?:&&|\|&?)$/.test(op)) state.vars = either(state, [state.vars, state.failed]);
    if (op !== '&&') state.failed = null;
    const rest = [...command.words];
    const goesOn = /^(?:&&|\||\|&|\(|\)|)$/.test(op) || /^(?:do|then)$/.test(keyword(rest[0]));

    // the switch before may have failed, and this runs all the same
    if (op === '||' || !(goesOn || state.strict)) state.at = null;

    while (KEYWORDS.has(keyword(rest[0]))) {
      const word = keyword(rest.shift());
      const block = blocks[blocks.length - 1];

      if (OPENS.test(word)) opens(word, op, won, state, blocks);

      if (/^el(?:se|if)$/.test(word) && block) {
        block.ends.push(state.vars);
        block.all = word === 'else';
        state.vars = block.before;
      }

      if (/^(?:fi|done|esac|\})$/.test(word)) shuts(state, blocks);
    }

    const within = blocks[blocks.length - 1];
    const pattern = after === ')' && within?.kind === 'case' && keyword(rest[0]) !== 'case'; // `prod)`

    // in no branch, and after nothing that can fail
    state.sure =
      op !== '||' &&
      (op !== '&&' || !state.failed) &&
      blocks.every(({ kind, op: how }) => kind === '{' && !/^(?:&&|\|\|)$/.test(how));

    if ((rest.length || command.texts.length) && !pattern) {
      one(command, rest, pipeTo(commands, index), won, state, blocks);
    }

    if (after === ')' && keyword(rest[rest.length - 1]) === '*' && blocks[blocks.length - 1]?.kind === 'case') {
      blocks[blocks.length - 1].all = true; // `*)`: one of them runs
    }

    if (after === '(') opens('(', op, won, state, blocks);
    else if (after === ')' && within?.kind === '(') shuts(state, blocks);

    if (pattern) within.over = false;

    if (after === ';;' && within?.kind === 'case') {
      within.ends.push(either(state, [state.vars, state.failed]));
      within.over = true;
      state.vars = within.before;
      state.failed = null;
    }
  }
}

/** The commands of a pipe that come before one, the nearest first. @param {Command[]} commands @param {number} index */
function pipeTo(commands, index) {
  let first = index;

  while (first > 0 && /^\|&?$/.test(commands[first].op)) first--;
  return commands.slice(first, index).reverse();
}

/** One command, its keywords gone, in every way its names may stand. @param {Command} command @param {Word[]} rest
 *  @param {Command[]} before @param {Vars | null} won @param {State} state @param {Block[]} blocks */
function one(command, rest, before, won, state, blocks) {
  // `$(…)` runs first, in a heredoc too
  const loose = command.texts.filter(({ quoted }) => !quoted).flatMap(({ text }) => partsOf(text));
  const parts = rest.flatMap(word => [...word.parts, ...(word.list || []).flatMap(each => each.parts)]);

  for (const { run } of [...parts, ...loose]) if (run) inside(state, {}, inner => readText(run, inner));

  // an assignment's value is not split
  const line = rest.map(word =>
    ASSIGNS.test(word.parts[0]?.text || '')
      ? { ...word, parts: word.parts.map(part => ({ ...part, bare: false })) }
      : word,
  );

  const adds = line.flatMap(({ parts: [first] }) => /^(\w+)\+=/.exec(first?.text || '')?.[1] ?? []);
  const program = keyword(rest[0]);
  const from = { vars: state.vars, at: state.at, args: state.args };
  /** @type {State[]} */
  const ends = [];

  const files = [command.out, command.in].flatMap(word => word?.parts || []);

  for (const valueOf of ways([...namesIn([...parts, ...loose, ...files]), ...adds], state)) {
    Object.assign(state, from);
    const text = command.out && prints(command, valueOf, state);

    if (text) writes(expand(command.out, valueOf)[0] ?? '', text, state);
    runs(line, valueOf, command, before, state);
    ends.push({ ...state });
  }

  const after = either(
    state,
    ends.map(({ vars }) => vars),
  );

  if (new Set(ends.map(({ args }) => JSON.stringify(args))).size > 1) state.args = undefined;
  state.at = ends.every(({ at }) => at) ? [...new Set(ends.flatMap(({ at }) => at))] : null;

  if (/^(?:for|select|case)$/.test(program)) {
    state.vars = after;
    return opens(program, command.op, won, state, blocks);
  }

  // a pipe's end, or one that runs beside the rest, sets nothing here: which it is depends on the shell
  const aside = /^(?:&|\|&?)$/.test(command.after) || /^\|&?$/.test(command.op);

  chains(
    command.op,
    won,
    state.failed,
    aside ? either(state, [from.vars, after]) : after,
    !PLAIN.test(program) && !line.every(({ parts: [first] }) => ASSIGNS.test(first?.text || '')),
    state,
  );
}

/** Where a function's body ends, from its first command. @param {Command[]} commands @param {number} from */
function bodyEnd(commands, from) {
  let deep = 0;

  for (let index = from; index < commands.length; index++) {
    for (const word of commands[index].words) {
      if (keyword(word) === '{') deep++;
      if (keyword(word) === '}') deep--;
    }

    if (deep <= 0) return index;
  }

  return commands.length - 1;
}

/** The script a shell is given: after -c, a file the line itself wrote, a heredoc or a pipe.
 *  @param {string[]} args @param {Command} command @param {Command[]} before @param {ValueOf} valueOf @param {State} state */
function shellRuns(args, command, before, valueOf, state) {
  const read = (/** @type {string} */ text, /** @type {string[] | undefined} */ own = state.args) =>
    inside(state, { args: own }, inner => readText(text, inner));

  const flags = args.findIndex(value => !value.startsWith('-') || value === '--');

  if (args.slice(0, flags < 0 ? undefined : flags).some(value => /^-[a-z]*n[a-z]*$/.test(value))) return; // it only checks
  const script = args.findIndex(value => /^-[a-z]*c$/i.test(value));

  if (script >= 0) return void read(args[script + 1] || '', args.slice(script + 3));
  const wrote = args.findIndex(value => fileOf(value, state) !== null);

  if (wrote >= 0) read(fileOf(args[wrote], state) || '', args.slice(wrote + 1));
  else if (flags < 0 || args.includes('-s') || /^-[a-z]*o$/.test(args[flags - 1])) {
    const texts = stdin(command, before, valueOf, state);

    for (const text of texts) read(text);
    if (!texts.length) read(rough(before, valueOf));
  }
}

/** The kubectl in the words of what is piped into a shell (`awk '{print "kubectl delete pod " $1}' | sh`): cut wherever
 *  another program's own signs stand. @param {Command[]} before @param {ValueOf} valueOf */
const rough = (before, valueOf) =>
  before
    .flatMap(({ words }) => words.flatMap(word => expand(word, valueOf)))
    .filter(word => /kubectl\s/.test(word))
    .map(word => word.replace(/["'`|/\\{}(),]/g, '\n'))
    .join('\n');

/** What xargs runs: each with the words it is given, UNKNOWN where the line does not say them. @param {string[]} args
 *  @param {string[]} texts @returns {string[][]} */
function filled(args, texts) {
  let from = 0;
  let hole = '';
  let each = 0;

  while (args[from]?.startsWith('-')) {
    const [, flag, own] = /^-(-?[a-zA-Z](?:[a-z-]*(?==))?)=?(.*)$/s.exec(args[from]) || [null, '', ''];
    const takes = /^[adEIJLnPRSs]$/.test(flag) && !own;
    const value = takes ? args[from + 1] : own;

    if (/^[IJ]$/.test(flag)) hole = value || '{}';
    if (/^(?:[nL]|-max-(?:args|lines))$/.test(flag)) each = Number(value) || 1;
    from += takes ? 2 : 1;
  }

  const run = args.slice(from);
  const lines = texts.flatMap(text => text.split('\n')).filter(line => line.trim());

  if (!run.length) return [];

  if (!lines.length || lines.length > MOST) {
    return [hole ? run.map(word => word.replaceAll(hole, UNKNOWN)) : [...run, UNKNOWN]];
  }

  if (hole) return lines.map(line => run.map(word => word.replaceAll(hole, line.trim())));
  const all = lines.map(line => line.trim().split(/\s+/));

  // `-n1` is one word at a time, `-L1` a line, and with neither they all come at once
  return [
    [...run, ...all.flat()],
    ...(each ? [...all, ...all.flat().map((_, index, words) => words.slice(index, index + each))] : []).map(more => [
      ...run,
      ...more,
    ]),
  ];
}

/** The code Python, Node or the like is given: after -c or -e, a file the line itself wrote, a heredoc or a pipe.
 *  @param {string} program @param {string[]} args @param {Command} command @param {Command[]} before
 *  @param {ValueOf} valueOf @param {State} state */
function codeRuns(program, args, command, before, valueOf, state) {
  const own = args.map((value, index) => (GIVEN.test(args[index - 1] ?? '') ? value : fileOf(value, state)));

  for (const code of [...own, ...stdin(command, before, valueOf, state)]) {
    if (!code || !/kubectl/.test(code)) continue;
    const { lines, calls, loose, clusters } = callsIn(code, program);
    /** @type {string[][]} */
    const unsaid = []; // the clusters of a call whose verb stands elsewhere: `run(base + [...])`, `def k(*args)`

    for (const line of lines) {
      inside(state, { vars: new Map(), env: () => undefined, args: [], names: new Map(), unsaid }, inner =>
        readText(line, inner),
      );
    }

    for (const call of calls) {
      const does = whatDoes(call);

      if (does.does === 'unsaid') unsaid.push(does.clusters || clusters);
      else state.found.push(...kubectlChanges(call));
    }

    const words = [...loose, ...args].map(text => text.split(/\s+/).filter(word => word && word !== UNKNOWN));

    if (words.some((_, index) => looksLikeChange(words.slice(index, index + 4).flat()))) {
      for (const all of unsaid) {
        state.found.push(...(all.length ? all : ['']).map(each => (each.includes(UNKNOWN) ? '' : each)));
      }
    }
  }
}

/** What `name=` and `name=(…)` set. @param {Word[]} sets @param {string} program @param {ValueOf} valueOf @param {State} state */
function assigns(sets, program, valueOf, state) {
  for (const word of sets) {
    const [first] = expand(word, valueOf);
    const [, name = first, adds, value = ''] = ASSIGNS.exec(first ?? '') || [];

    if (!/^[A-Za-z_]\w*$/.test(name ?? '')) continue; // a flag
    if (name === 'KUBECONFIG') state.at = null;

    if (/^(?:local|declare|typeset)$/.test(program) && state.locals && !state.locals.has(name)) {
      state.locals.set(name, state.vars.get(name));
    }

    if (adds === undefined) continue; // `export CTX`, `local x`: as it was
    const list = word.list?.flatMap(each => expand(each, valueOf));
    const was = adds ? valueOf(name) : null;
    /** @type {Value} */
    let now = list || value;

    if (adds && list) now = [...(typeof was === 'string' ? [was] : was || []), ...list];
    else if (adds && Array.isArray(was)) now = [`${was[0] ?? ''}${value}`, ...was.slice(1)];
    else if (adds) now = `${was ?? UNKNOWN}${value}`;

    state.vars = new Map(state.vars).set(name, [now]);
  }
}

/** One command, each name of it one value. @param {Word[]} line @param {ValueOf} valueOf @param {Command} command
 *  @param {Command[]} before @param {State} state */
function runs(line, valueOf, command, before, state) {
  const own = line.findIndex(({ parts: [first] }) => !ASSIGNS.test(first?.text || ''));

  if (own < 0) return assigns(line, '', valueOf, state);
  const fields = line.slice(own).flatMap(word => expand(word, valueOf));

  if (!fields.length) return;
  const program = base(fields[0]);
  const args = fields.slice(1);

  if (SETS.test(program)) return assigns(line.slice(own + 1), program, valueOf, state);
  calls(program, fields, args, line.slice(0, own), valueOf, command, before, state);
}

/** @param {string} program @param {string[]} fields @param {string[]} args @param {Word[]} prefix `NAME=… ` before it
 *  @param {ValueOf} valueOf @param {Command} command @param {Command[]} before @param {State} state */
function calls(program, fields, args, prefix, valueOf, command, before, state) {
  if (program === 'for' || program === 'select') {
    const all = args.slice(2);

    return void (state.vars = new Map(state.vars).set(args[0], all.length > MOST || !all.length ? [UNKNOWN] : all));
  }

  if (program === 'read' || program === 'mapfile' || program === 'readarray') {
    for (const name of args) if (!name.startsWith('-')) state.vars = new Map(state.vars).set(name, [UNKNOWN]);
    return;
  }

  if (program === 'set') {
    if (args.some(value => /^-[a-z]*e/.test(value))) state.strict = true;
    if (args.includes('--')) state.args = state.sure ? args.slice(args.indexOf('--') + 1) : undefined;
    return;
  }

  // one that may not run, or runs again in a loop, leaves nobody knows what
  if (program === 'shift') return void (state.args = state.sure ? state.args?.slice(Number(args[0]) || 1) : undefined);

  if (program === 'alias') {
    for (const [, name, value] of args.map(each => /^([^=\s]+)=(.*)$/s.exec(each) || [])) {
      if (name) state.aliases.set(name, value);
    }
  }

  const alias = state.aliases.get(program);

  if (alias !== undefined) {
    const aliases = new Map([...state.aliases].filter(([name]) => name !== program));
    const [own, ...rest] = [...alias.trim().split(/\s+/), ...args];

    return sameShell(state, { aliases }, inner =>
      calls(base(own), [own, ...rest], rest, prefix, valueOf, command, before, inner),
    );
  }

  const body = state.names.get(program);

  if (body) return callOf(state, body, args);
  if (program === 'eval') return sameShell(state, {}, inner => readText(args.join(' '), inner));

  if (program === 'source' || program === '.') {
    return sameShell(state, args.length > 1 ? { args: args.slice(1) } : {}, inner =>
      readText(fileOf(args[0], state) || '', inner),
    );
  }

  if (program === 'tee') {
    for (const name of args) {
      for (const text of stdin(command, before, valueOf, state)) if (text) writes(name, text, state);
    }
  }

  if (/^(?:cp|mv|ln|install)$/.test(program) && args.length > 1) {
    const [from, to] = args.slice(-2);
    const text = fileOf(from, state);

    if (text) writes(to, text, state);
  }

  if (program === 'trap') return void inside(state, {}, inner => readText(args[0] || '', inner));

  if (program === 'xargs') {
    for (const run of filled(args, stdin(command, before, valueOf, state))) {
      calls(base(run[0]), run, run.slice(1), prefix, valueOf, command, [], state);
    }

    return;
  }

  if (SAYS.has(program) && args[0] !== 'exec') return; // `asdf exec kubectl`
  if (program === 'command' && /^-[vV]$/.test(args[0])) return;
  if (INSTALLS[program] && !args.some(value => INSTALLS[program].test(value))) return;
  if (program === 'kubectx') return void (state.at = args[0] === undefined ? null : [args[0]]);
  if (MOVES.test(program)) state.at = null;

  if (WORDS.test(program)) {
    for (const value of args) if (/\s/.test(value)) inside(state, {}, inner => readText(value, inner));

    if (program === 'ssh') {
      for (const text of given(command, valueOf)) inside(state, {}, inner => readText(text, inner));
    }
  }

  // kubectl or a shell, by itself or after what runs it: sudo, env, timeout 5, mise exec kubectl@1 --
  const past = {
    mise: ['--'],
    asdf: ['exec'],
    find: ['-exec', '-execdir', '-ok', '-okdir'],
    fd: ['-x', '-X', '--exec', '--exec-batch'],
  };

  const begins = past[program] ? fields.findIndex(value => past[program].includes(value)) : 0;

  if (begins < 0 && program !== 'mise') return; // `find . -name kubectl`

  for (let index = Math.max(0, begins); index < fields.length; index++) {
    const after = fields.slice(index + 1).map(value => (FILLS.test(program) ? value.replaceAll('{}', UNKNOWN) : value));
    const name = base(fields[index]).replace(/^(kubectl):[\w.-]+$/, '$1'); // an image's tag
    const first = fields.slice(0, index).every(value => RUNNERS.test(base(value)) || /^(?:-|\d|\w+=)/.test(value));

    if (first && index && SAYS.has(name)) return; // `sudo grep kubectl x`
    const script = first && fileOf(fields[index], state);

    // a program the line does not name, with a verb of kubectl's that changes something
    const taken = first && name.includes(UNKNOWN) && looksLikeChange(after);

    if (script) inside(state, { args: after }, inner => readText(script, inner));

    if (name === 'kubectl' || taken) {
      const elsewhere = [...prefix.map(({ parts: [each] }) => each?.text || ''), ...fields.slice(0, index)].some(
        value => value.startsWith('KUBECONFIG='),
      );

      const moved = switchesTo(after);
      const { does, clusters } = whatDoes(after);

      // within a string of another language: only a verb that changes something, for the rest may be words
      if (state.unsaid) {
        if (does === 'unsaid' && after.length) state.unsaid.push(clusters || []);
        if (looksLikeChange(after)) state.found.push(...kubectlChanges(after, state.at));
        if (moved !== undefined) state.at = moved;
        return;
      }

      state.found.push(...kubectlChanges(after, elsewhere || taken ? null : state.at));
      if (moved !== undefined) state.at = moved;
      return;
    }

    if (SHELL.test(name)) return shellRuns(after, command, before, valueOf, state);
    if (CODE.test(name)) return codeRuns(name, after, command, before, valueOf, state);
  }
}

/** The clusters a line would change with kubectl: a name each, '' for one it does not say.
 *  @param {string} text @param {(name: string) => string | undefined} [env] what the command will find in its environment */
export function clustersChanged(text, env = () => undefined) {
  /** @type {State} */
  const state = {
    vars: new Map(),
    failed: null,
    names: new Map(),
    aliases: new Map(),
    files: new Map(),
    at: null,
    strict: false,
    deep: 0,
    left: { count: 20_000, cut: false },
    env,
    found: [],
  };

  if (/kubectl/.test(text)) readText(text.replace(/\bfunction\s+([\w-]+)\s*(?:\(\s*\))?\s*\{/g, '$1() {'), state);

  // more than is read, with a change in it
  if (state.left.cut && /[^\w-](?:delete|apply|restart|scale|patch|exec|replace|drain|edit)(?![\w-])/.test(text)) {
    state.found.push('');
  }

  return [...new Set(state.found)];
}

/** Whether a plugin's list has a cluster: a name, `*` for any letters in it. @param {string} cluster @param {string[]} free */
const isFree = (cluster, free) =>
  !!cluster &&
  free.some(name => new RegExp(`^${name.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`).test(cluster));

/** What to ask before a line runs, or null. @param {string} text @param {string[]} free
 *  @param {(name: string) => string | undefined} [env] @returns {{ asks: string, told: boolean } | null} */
export function kubeAsks(text, free, env) {
  const changed = clustersChanged(text, env).filter(cluster => !isFree(cluster, free));

  if (!changed.length) return null;

  // a name's last part: the ones a proxy writes begin with its own address
  if (changed.some(cluster => /prod/i.test(cluster.slice(cluster.lastIndexOf('.') + 1)))) {
    return { asks: 'This changes production. Run it?', told: true };
  }

  if (changed.includes('')) {
    return { asks: 'This may change production: it does not say which cluster. Run it?', told: false };
  }

  return { asks: `This changes ${changed[0].replace(/[^\w./:@-]/g, '').slice(0, 80)}. Run it?`, told: true };
}
