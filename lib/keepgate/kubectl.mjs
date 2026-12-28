// What a shell line would change on a Kubernetes cluster (2026-12-28): pure. The gate asks you before `kubectl` changes one
// that is not in a plugin's list of those it may change freely (`ctx.gate`); a cluster the line does not name counts as
// production, for the current one is anybody's to move. Reads are never asked about.
// Not a lock: it reads the line, not the scripts it runs nor what a program of its own calls.
import { commandsOf, expand, partsOf, UNKNOWN } from './shell.mjs';

/** @typedef {import('./shell.mjs').Command} Command
 *  @typedef {{ vars: Map<string, string[]>, names: Map<string, Command[]>, files: Map<string, string>, args?: string[][],
 *    at: string[] | null, strict: boolean, deep: number, env: (name: string) => string | undefined, found: string[] }} State
 *    `names`: the line's own functions; `files`: what it wrote by a heredoc; `at`: the cluster it switched to; `found`: the
 *    cluster of each change, '' for one the line does not say */

const words = text => new Set(text.split(/\s+/));

const READS = words(
  `get describe logs log top explain api-resources api-versions cluster-info version config diff wait events port-forward
   proxy completion options help kustomize plugin krew ctx ns neat tree stern who-can view-secret get-all df-pv
   resource-capacity`,
);

/** @type {Record<string, RegExp>} */
const HALVES = { auth: /^(?:can-i|whoami)$/, rollout: /^(?:status|history)$/, apply: /^view-last-applied$/ }; // the word after says which
const LISTS = words('set label annotate'); // with --list they only say what is there

const VALUED =
  /^(?:-[nsv]|--(?:namespace|context|cluster|user|kubeconfig|server|token|as|as-group|as-uid|as-user-extra|certificate-authority|client-certificate|client-key|cache-dir|request-timeout|tls-server-name|profile|profile-output|log-flush-frequency|v|vmodule|username|password))$/;

/** kubectl's own arguments: its flags' clusters, and the words that are no flag. @param {string[][]} args */
function readArgs(args) {
  const end = args.findIndex(field => field.includes('--'));
  const own = end < 0 ? args : args.slice(0, end); // past `--` is what runs in the pod
  /** @type {string[][]} */
  const said = [];
  /** @type {string[] | null} */
  let clusters = null;

  for (let index = 0; index < own.length; index++) {
    const [first] = own[index];
    const inOne = /^--(?:context|cluster)=/.exec(first)?.[0].length;

    if (inOne) clusters = [...(clusters || []), ...own[index].map(value => value.slice(inOne))];
    else if (/^--(?:context|cluster)$/.test(first)) clusters = [...(clusters || []), ...(own[++index] || [UNKNOWN])];
    else if (VALUED.test(first)) index++;
    else if (!first.startsWith('-')) said.push(own[index]);
  }

  const has = (/** @type {RegExp} */ flag) => own.some(field => field.every(value => flag.test(value)));

  // `kubectl $FLAGS get pods`: what the line does not say is taken for flags, where a verb that reads comes after it
  const known = said.findIndex(field => !field.includes(UNKNOWN));
  const from = known > 0 && said[known].every(value => READS.has(value) || value in HALVES) ? known : 0;

  return { clusters, said: said.slice(from), has };
}

/** The clusters kubectl's arguments would change: none for a read. @param {string[][]} args @param {string[] | null} at */
export function kubectlChanges(args, at = null) {
  const { clusters, said, has } = readArgs(args);
  const [verb, after] = said;

  if (!verb || has(/^(?:--help|-h)$/) || has(/^--dry-run(?:=(?:client|server|true))?$/)) return [];

  const reads = verb.every(
    value =>
      READS.has(value) ||
      (value in HALVES && !!after?.every(half => HALVES[value].test(half))) ||
      (LISTS.has(value) && has(/^--list(?:=true)?$/)),
  );

  if (reads) return [];
  if (has(/^(?:-s|--server)(?:=|$)/)) return ['']; // an address, whatever else it names
  return (clusters || at || ['']).map(cluster => (cluster.includes(UNKNOWN) ? '' : cluster));
}

/** The cluster kubectl's arguments switch to: its values, null for one not said, undefined where they switch to none. */
function switchesTo(args) {
  const [verb, half, name] = readArgs(args).said;
  const is = (field, value) => !!field?.includes(value);

  if (is(verb, 'ctx')) return half ?? null;
  if (!is(verb, 'config')) return undefined;
  if (is(half, 'use-context') || is(half, 'use')) return name ?? null;
  return is(half, 'set-context') || is(half, 'unset') || is(half, 'set') || is(half, 'delete-context')
    ? null
    : undefined;
}

const SHELL = /^(?:ba|z|da|k|fi)?sh$/;
const CODE = /^(?:python[\d.]*|node|ruby|perl|deno|bun|php|osascript)$/;
const WORDS = /^(?:ssh|watch|parallel|su|script|tmux|screen|entr)$/; // a string they are given is a command
const FILLS = /^(?:xargs|parallel|find|fd)$/; // `{}` is what they find

// programs that take the word kubectl as a word: what they look for, print, install or write down
const SAYS = words(
  `echo printf grep egrep fgrep zgrep rg ag ack which whereis type man hash brew git gh glab cat bat head tail less more
   ls stat file touch rm cp mv ln chmod chown mkdir tar unzip shasum sha256sum curl wget sed jq yq tr cut sort uniq wc
   diff test [ [[ pgrep pkill killall ps open code tee unset alias unalias apt apt-get npm asdf case return exit cd
   pbcopy say : true false`,
);

const KEYWORDS = words('if then else elif do while until ! { } time fi done esac coproc');
const MOVES = /^(?:tsh|aws|gcloud|az|doctl|eksctl|kubie)$/; // each may move the current cluster
const SETS = /^(?:export|local|declare|typeset|readonly)$/;
const ASSIGNS = /^([A-Za-z_]\w*)\+?=([\s\S]*)$/;

const base = (/** @type {string} */ value) => value.slice(value.lastIndexOf('/') + 1);

/** Another language's code that calls kubectl, as the lines of a shell: its quotes and brackets are only between words. */
const codeAsShell = (/** @type {string} */ code) =>
  code
    .replace(/\$?\{[^{}\n]*\}/g, UNKNOWN)
    .replace(/["'`,[\]()+]/g, ' ')
    .split('\n')
    .flatMap(line => line.split(/(?=\bkubectl\b)/).slice(1))
    .join('\n');

const join = (/** @type {string[][]} */ fields) => fields.map(field => field[0]).join(' ');

/** What a word is where it is an assignment: its value is not split. @param {import('./shell.mjs').Word} word */
const whole = word =>
  ASSIGNS.test(word.parts[0]?.text || '')
    ? { ...word, parts: word.parts.map(part => ({ ...part, bare: false })) }
    : word;

/** @param {string} text @param {State} state */
const readText = (text, state) => {
  if (state.deep < 8 && /kubectl|\$/.test(text)) readAll(commandsOf(text), { ...state, deep: state.deep + 1 });
};

/** @param {Command[]} commands @param {State} state */
function readAll(commands, state) {
  const valueOf = (/** @type {string} */ name) => {
    if (state.args && /^[1-9]$/.test(name)) return state.args[Number(name) - 1] || [''];
    const said = state.vars.has(name) ? undefined : state.env(name);

    return state.vars.get(name) || (said === undefined ? null : [said]);
  };

  for (let index = 0; index < commands.length; index++) {
    const command = commands[index];
    const [opens, body] = [commands[index + 1], commands[index + 2]];

    // `name() { … }`: read where it is called
    if (command.after === '(' && command.words.length && opens?.after === ')' && !opens.words.length && body) {
      const end = bodyEnd(commands, index + 2);

      state.names.set(
        expand(command.words[command.words.length - 1], valueOf)[0]?.[0],
        commands.slice(index + 2, end + 1),
      );

      index = end;
      continue;
    }

    for (const text of command.texts) if (command.out) state.files.set(command.out, text.text);

    // `$(…)` runs first, in a heredoc too; `$(which kubectl)` is kubectl
    const loose = command.texts.filter(({ quoted }) => !quoted).flatMap(({ text }) => partsOf(text));

    for (const { run } of [...command.words.flatMap(word => word.parts), ...loose]) if (run) readText(run, state);

    const fields = command.words
      .map(whole)
      .map(word => ({
        ...word,
        parts: word.parts.map(part =>
          /^\s*(?:which|command\s+-v|type\s+-p)\s+kubectl\s*$/.test(part.run || '') ? { text: 'kubectl' } : part,
        ),
      }))
      .flatMap(word => expand(word, valueOf, state.args));

    const goesOn = /^(?:&&|\||\|&|\(|\)|)$/.test(command.op) || /^(?:do|then)$/.test(fields[0]?.[0]);

    // the switch before may have failed, and this runs all the same
    if (command.op === '||' || !(goesOn || state.strict)) state.at = null;
    while (fields.length && KEYWORDS.has(fields[0][0])) fields.shift();
    if (fields.length) runs(fields, command, commands[index - 1], state);
  }
}

/** Where a function's body ends, from its first command. @param {Command[]} commands @param {number} from */
function bodyEnd(commands, from) {
  let deep = 0;

  for (let index = from; index < commands.length; index++) {
    for (const { parts } of commands[index].words) {
      if (parts.length !== 1 || !parts[0].bare) continue;
      if (parts[0].text === '{') deep++;
      if (parts[0].text === '}') deep--;
    }

    if (deep <= 0) return index;
  }

  return commands.length - 1;
}

/** The script a shell is given: after -c, by a heredoc or a pipe, or a file the line itself wrote.
 *  @param {string[][]} args @param {Command} command @param {Command | undefined} before @param {State} state */
function shellRuns(args, command, before, state) {
  const given = args.findIndex(([value]) => /^-[a-z]*c$/i.test(value));

  if (given >= 0) {
    return readText(args[given + 1]?.[0] || '', { ...state, vars: new Map(state.vars), args: args.slice(given + 3) });
  }

  const file = args.find(([value]) => !value.startsWith('-'))?.[0];

  if (file) return readText(state.files.get(file) || '', { ...state, args: args.slice(1) });
  for (const { text } of command.texts) readText(text, state);
  if (!before || !/^\|&?$/.test(command.op)) return undefined;
  for (const { text } of before.texts) readText(text, state);
  const said = before.words.flatMap(word => expand(word, name => state.vars.get(name) || null, state.args));

  if (/^(?:echo|printf)$/.test(said[0]?.[0])) readText(join(said.slice(1)), state);
}

/** One command, its keywords gone. @param {string[][]} fields @param {Command} command @param {Command | undefined} before @param {State} state */
function runs(fields, command, before, state) {
  const own = fields.findIndex(field => !ASSIGNS.test(field[0]));
  const sets = SETS.test(fields[0][0]) ? fields.slice(1) : own < 0 ? fields : [];

  for (const field of sets) {
    const [, name] = ASSIGNS.exec(field[0]) || [];

    if (name === 'KUBECONFIG') state.at = null;

    if (name) {
      state.vars.set(
        name,
        field.map(value => ASSIGNS.exec(value)?.[2] ?? UNKNOWN),
      );
    }
  }

  if (sets.length || own < 0) return;
  const args = fields.slice(own + 1);
  const program = base(fields[own][0]);

  if (program === 'for' || program === 'select') {
    return void state.vars.set(args[0]?.[0], args.slice(2).flat().slice(0, 64));
  }

  if (program === 'read' || program === 'mapfile' || program === 'readarray') {
    for (const [name] of args) if (!name.startsWith('-')) state.vars.set(name, [UNKNOWN]);
    return;
  }

  if (program === 'set') {
    if (args.some(([value]) => /^-[a-z]*e/.test(value))) state.strict = true;
    return;
  }

  const body = state.names.get(program);

  if (body) {
    if (state.deep < 8) readAll(body, { ...state, args, deep: state.deep + 1 });
    return;
  }

  if (program === 'eval') return readText(join(args), state);
  if (program === 'tee') for (const [name] of args) for (const { text } of command.texts) state.files.set(name, text);
  if (SAYS.has(program) || (program === 'command' && /^-[vV]$/.test(args[0]?.[0]))) return;
  if (program === 'kubectx') return void (state.at = args[0] ?? null);
  if (MOVES.test(program)) state.at = null;
  if (state.files.has(fields[own][0])) return readText(state.files.get(fields[own][0]), { ...state, args });

  if (CODE.test(program)) {
    const files = args.map(([value]) => state.files.get(value) || (/\bkubectl\b/.test(value) ? value : ''));

    return readText([...files, ...command.texts.map(({ text }) => text)].map(codeAsShell).join('\n'), state);
  }

  if (WORDS.test(program)) {
    for (const [value] of args) if (/\s/.test(value)) readText(value, state);
    if (program === 'ssh') for (const { text } of command.texts) readText(text, state);
  }

  // kubectl or a shell, by itself or after what runs it: sudo, env, xargs, timeout 5, mise exec --
  for (let index = own; index < fields.length; index++) {
    const after = fields
      .slice(index + 1)
      .map(field => (FILLS.test(program) ? field.map(value => value.replaceAll('{}', UNKNOWN)) : field));

    const names = fields[index].map(base);

    if (names.includes('kubectl')) {
      const elsewhere = fields.slice(0, index).some(([value]) => value.startsWith('KUBECONFIG='));
      const moved = switchesTo(after);

      state.found.push(...kubectlChanges(after, elsewhere ? null : state.at));
      if (moved !== undefined) state.at = moved;
      return;
    }

    if (names.some(name => SHELL.test(name))) return void shellRuns(after, command, before, state);
  }
}

/** The clusters a line would change with kubectl: a name each, '' for one it does not say.
 *  @param {string} text @param {(name: string) => string | undefined} [env] what the command will find in its environment */
export function clustersChanged(text, env = () => undefined) {
  /** @type {State} */
  const state = {
    vars: new Map(),
    names: new Map(),
    files: new Map(),
    at: null,
    strict: false,
    deep: 0,
    env,
    found: [],
  };

  readText(text.replace(/\bfunction\s+([\w-]+)\s*(?:\(\s*\))?\s*\{/g, '$1() {'), state);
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
