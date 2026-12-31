// What a goal loop's round may do (2026-12-14), as plain questions with a reason for every no — no state, no I/O: the
// gate (gate.mjs, asked before each tool), and the `gh` and `git` a round finds first on its PATH (bin/), go by these.
//
// A round loads your own settings, for your skills and connectors, and those may allow posting and pushing without a
// word. So its limits are not a prompt and not an allow list: five things each refuse what the round may not do.
//   · the gate: a tool no grant names is refused; one that fails to answer refuses too (`|| exit 2`)
//   · gh: the round's own is signed in nowhere (an empty GH_CONFIG_DIR); the one on its PATH signs in, for reads alone
//   · git: every push address is rewritten to one that cannot be (pushInsteadOf); the one on its PATH lifts that for a
//     push it has checked, and only a loop whose `may.push` names a prefix has any
//   · the box: macOS's sandbox keeps all a round starts from the board itself (server/loops/goals/box.mjs)
//   · what the round answers is data: the board posts, sends and pushes what you approved, itself
/** @typedef {{ code?: boolean, web?: boolean, docs?: boolean, slack?: string[], find?: boolean, write?: string[],
 *    push?: string, approved?: string[], call?: { tool: string, input: Record<string, unknown>, free?: string[] },
 *    once?: string, board?: { key: string, port: number, home?: string } }} May
 *  `code` the shell, the files, skills and agents; `docs` a connector's reads, never a conversation's, a mailbox's or
 *  money's; `slack` the conversations it may read, by id; `find` who and what Slack has by a name; `write` the folders
 *  it may write files in; `push` the branches it may push, by prefix, `approved` those whose conflicts you have seen;
 *  `call` the one call it was started to make, to the letter, and `once` the file that says it was made; `board` where
 *  the board's key is (`home`: yours, to know it by) and its port, which no round may reach: the board posts, merges
 *  and pushes for whoever holds the key. */

const PLAIN = new Set(
  'StructuredOutput ToolSearch SubagentHandback TodoWrite TaskCreate TaskUpdate TaskList TaskGet'.split(' '),
);

const CODE = new Set(
  'Read Glob Grep LSP Bash BashOutput KillBash KillShell TaskOutput TaskStop Monitor Skill Agent Task SendMessage'.split(
    ' ',
  ),
);

const WRITES = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const WEB = new Set(['WebFetch', 'WebSearch']);

// a connector whose reads are somebody's words, days or money, or that acts on this Mac: never a round's by `docs`
const APART = /slack|mail|calendar|drive|teams|discord|whatsapp|coinbase|bank|stripe|paypal|chrome|browser|computer/i;

const READING = new Set(
  'get list read search fetch find query view describe show lookup grep trace analyze status semantic info'.split(' '),
);

const ACTING = new Set(
  `create update delete add edit remove write send post put patch set move run execute start stop spawn resolve reopen
  merge close upload duplicate copy restore transition convert cancel complete authenticate authorize schedule assign
  comment reply publish approve pay transfer buy sell order trigger invite share archive rename import switch watch
  unwatch install pin mark subscribe draft save load submit`.split(/\s+/),
);

/** Whether a connector's tool only reads, by the words of its name: one that says it reads, and none that acts. */
export function readsOnly(name) {
  const words = String(name)
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

  return words.some(word => READING.has(word)) && !words.some(word => ACTING.has(word));
}

const under = (path, dir) => path === dir || path.startsWith(dir.endsWith('/') ? dir : `${dir}/`);
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/** Whether a call is the one the round was started to make: the same tool, every field as approved, none besides. */
export function isTheCall(call, tool, input) {
  if (!call || tool.split('__').at(-1) !== call.tool) return false;
  const given = input || {};
  const free = new Set(call.free || []);

  return (
    Object.entries(call.input).every(([key, value]) => same(given[key], value)) &&
    Object.keys(given).every(key => key in call.input || free.has(key))
  );
}

const BOARD_NO = 'the board is not a round’s to call: it does what the user approves, and nobody else';

/** A path in a command as the file it is: its home, its `..`, its quotes and its letters' case, which no Mac tells apart. */
export const asFile = (text, home) =>
  text
    .replace(/\\(.)/g, '$1')
    .replace(/["']/g, '')
    .replace(/(?:~|\$HOME\b|\$\{HOME\})(?=\/)/g, () => home || '~')
    .replace(/\/(?!\.\.\/)[^/]+\/\.\.(?=\/)/g, '')
    .toLowerCase();

/** Whether a call goes for the board itself: its key read, or its address asked. The readable no: a shell has more ways
 *  to name a file than this reads, and what holds is the box round the whole of it (server/loops/goals/box.mjs). */
export function boardWhy(tool, input, may, cwd) {
  if (!may.board) return null;
  const { port, home } = may.board;
  const key = may.board.key.toLowerCase();
  const said = String(input?.command ?? input?.url ?? '');
  const raw = String(input?.file_path || input?.path || '');
  const whole = !raw || raw.startsWith('/') ? raw || cwd : `${cwd}/${raw.replace(/^\.\/?/, '')}`;
  const path = whole.toLowerCase();
  const files = asFile(said, home);

  // a file by its name, or a search wide enough to have it
  if (tool === 'Read' ? path === key : /^(?:Grep|Glob)$/.test(tool) && under(key, path.replace(/(.)\/$/, '$1'))) {
    return BOARD_NO;
  }

  const reaches =
    new RegExp(`(?:127\\.0\\.0\\.1|localhost|0\\.0\\.0\\.0|\\[::1?\\]):${port}\\b`, 'i').test(said) ||
    /\bx-peix-key\b|(?:^|[\s/])board\.sh\b/i.test(said) ||
    files.includes(key) ||
    (files.includes(key.slice(0, key.lastIndexOf('/'))) && /(?:^|[\s/])key\b/.test(files));

  return reaches ? BOARD_NO : null;
}

/** A tool's call against what the round may do: null to let it, or why not. `cwd`: where a relative path starts. */
export function toolWhy(tool, input, may, cwd = '/') {
  if (PLAIN.has(tool)) return null;
  const board = boardWhy(tool, input, may, cwd);

  if (board) return board;

  if (CODE.has(tool)) {
    if (!may.code) return `${tool} is not this round's: it only reads what it was given`;
    if (tool === 'Agent' && input?.isolation === 'remote') return 'an agent runs here, not in the cloud';
    return tool === 'Bash' || tool === 'Monitor' ? bashWhy(String(input?.command || '')) : null;
  }

  if (WRITES.has(tool)) {
    const raw = String(input?.file_path || input?.notebook_path || '');
    const path = raw.startsWith('/') ? raw : `${cwd}/${raw}`;

    if (path.split('/').includes('..')) return 'a path with .. in it: name the file whole';

    return (may.write || []).some(dir => under(path, dir))
      ? null
      : `this round writes files only in ${(may.write || []).join(' and ') || 'no folder'}`;
  }

  if (WEB.has(tool)) return may.web ? null : `${tool} is not this round's`;
  const match = /^mcp__(.+?)__(.+)$/.exec(tool);

  if (!match) return `${tool} is not a tool a loop's round has`;
  if (isTheCall(may.call, tool, input)) return null;
  const [, server, name] = match;

  if (/slack/i.test(server)) return slackWhy(name, input, may);
  if (may.docs && !APART.test(server) && readsOnly(name)) return null;
  return `${name} of ${server} is not this round's: the board itself does what you approve`;
}

/** Slack: the conversations it was given, read; who and what there is by a name, when that is the question. */
function slackWhy(name, input, may) {
  const ids = (may.slack || []).map(id => id.toUpperCase());

  if (/^slack_read_(channel|thread)$/.test(name)) {
    return ids.includes(String(input?.channel_id || '').toUpperCase())
      ? null
      : 'this loop reads only the people and channels it was given';
  }

  if (name === 'slack_read_user_profile' && (ids.length || may.find)) return null;
  if (may.find && /^slack_search_(users|channels)$/.test(name)) return null;
  return `${name} is not this round's: the board itself sends what you approve`;
}

// ---- the shell --------------------------------------------------------------------------------------------------------
const BEFORE = new Set('sudo env command exec time nohup nice xargs then do else if while until !'.split(' '));
const OUTWARD = new Set('ssh scp sftp ftp nc ncat telnet sendmail mail osascript open launchctl shortcuts'.split(' '));

/** The word each part of a command line runs: past its assignments and what only wraps another command. */
export function commandWords(command) {
  return command
    .split(/\$\(|[;&|\n(){}`]/)
    .map(part => {
      const words = part.trim().split(/\s+/);

      while (words.length && (BEFORE.has(words[0]) || /^\w+=/.test(words[0]))) words.shift();
      return words;
    })
    .filter(words => words[0]);
}

/** @type {[RegExp, string][]} */
const REFUSED = [
  [
    /\bPEIX_\w|\bGIT_CONFIG\w*|\bGH_CONFIG_DIR\b|\bG(?:H|ITHUB)(?:_ENTERPRISE)?_TOKEN\b|\bCLAUDE_ENV_FILE\b/,
    'the limits of a round are not its own to change',
  ],
  [/\binsteadOf\b|\bpushInsteadOf\b|\bpushurl\b/i, 'where a push goes is not this round’s to change'],
  [/(?:^|[\s"'`(=;|&])[~./$][^\s"'`;|&]*\/gh(?=$|[\s"'`;|&)])/, 'run gh by its name: the one on the PATH reads'],
  [
    /\bgh\s+auth\s+(?!status\b)|\bgit\s+credential|\bgit-credential|\bsecurity\s+(?:find|dump|export)/,
    'no sign-in is a round’s to read',
  ],
  [
    /\b(?:npm|yarn|pnpm|bun)\s+(?:publish|unpublish|deprecate|owner|access|dist-tag|token|login|adduser)\b|\bdocker\s+(?:push|login)\b|\b(?:cargo|poetry|uv)\s+publish\b|\bgem\s+push\b|\btwine\s+upload\b/,
    'a round publishes nothing',
  ],
  [
    /\bkubectl\b[^;|&\n]*\s(?:apply|delete|edit|patch|scale|create|replace|rollout|set|annotate|label|drain|cordon|exec|cp|run)\b|\bhelm\s+(?:install|upgrade|uninstall|rollback)\b|\b(?:terraform|tofu|pulumi)\s+(?:apply|destroy|import|up)\b|\baws\b[^;|&\n]*\s(?:s3\s+(?:cp|mv|rm|sync)|(?:create|delete|put|update|terminate|start|stop|run|invoke)-?\w*)\b/,
    'a round changes nothing that runs elsewhere',
  ],
  [
    /\bcurl\b[^;|&\n]*\s(?:-X\s*(?!GET\b|HEAD\b)\w|--request[= ](?!GET\b|HEAD\b)\w|-[a-zA-Z]*[dFT](?=[\s'"@]|$)|--(?:data|form|json|upload-file)\b)|\bwget\b[^;|&\n]*--(?:post|method|body)/,
    'a round sends nothing: it only fetches',
  ],
];

/** A shell command's reason not to run, or null. What it runs in turn (a script) meets the round's own gh and git. */
export function bashWhy(command) {
  for (const [pattern, why] of REFUSED) if (pattern.test(command)) return why;
  const out = commandWords(command).find(words => OUTWARD.has(words[0].split('/').at(-1)));

  return out ? `${out[0]} reaches past this round` : null;
}

// ---- gh ---------------------------------------------------------------------------------------------------------------
/** @type {Record<string, string[]>} */
export const GH_READS = {
  pr: ['view', 'diff', 'checks', 'list', 'status'],
  issue: ['view', 'list', 'status'],
  run: ['view', 'list', 'watch', 'download'],
  workflow: ['view', 'list'],
  release: ['view', 'list', 'download'],
  repo: ['view', 'list', 'clone'],
  label: ['list'],
  ruleset: ['view', 'list', 'check'],
  cache: ['list'],
  auth: ['status'],
};

const GH_REPO = /^(?:-R|--repo|--hostname)$/;

/** gh's words up front, `{ area, verb, rest }`: nothing but which repo may stand before or between them, so what is
 *  read here is what gh runs. */
export function ghWords(args) {
  const skip = index => {
    while (GH_REPO.test(args[index] || '') || /^(?:--(?:repo|hostname)=|-R.)/.test(args[index] || '')) {
      index += GH_REPO.test(args[index]) ? 2 : 1;
    }

    return index;
  };

  const area = skip(0);
  const verb = skip(area + 1);

  return { area: args[area] || '', verb: args[verb] || '', rest: args.slice(area + 1) };
}

const API_VALUED =
  /^(?:-X|--method|-f|--raw-field|-F|--field|-H|--header|-q|--jq|-t|--template|--input|-p|--preview|--cache|--hostname)$/;

/** `gh api`'s reason not to run: its method, else what its fields make it, and a GraphQL document that changes things.
 *  `read` gives a file's text, for a field that names one. */
function ghApiWhy(args, read) {
  const words = [];
  const fields = [];
  let method = null;

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];

    if (!arg.startsWith('-')) {
      words.push(arg);
      continue;
    }

    const long = /^(--[\w-]+)=([\s\S]*)$/.exec(arg);
    const short = /^-([a-zA-Z])([\s\S]+)$/.exec(arg);
    let name = arg;
    let value = null;

    if (long) [, name, value] = long;
    else if (short && !arg.startsWith('--')) {
      if (!/[XfFHqtp]/.test(short[1])) return `gh api ${arg}: one flag at a time`;
      name = `-${short[1]}`;
      value = short[2].replace(/^=/, '');
    } else if (API_VALUED.test(arg)) value = args[++index] ?? '';

    if (name === '-X' || name === '--method') method = String(value).toUpperCase();
    else if (name === '--input') return 'gh api --input: a round sends no body';
    else if (/^(?:-f|--raw-field|-F|--field)$/.test(name)) fields.push(String(value));
    else if (/^(?:-H|--header)$/.test(name) && /override/i.test(String(value))) return 'gh api: no method by a header';
  }

  if (/(?:^|\/)graphql\/?$/.test(words[0] || '')) {
    for (const field of fields) {
      const value = field.slice(field.indexOf('=') + 1);
      const text = value.startsWith('@') ? read(value.slice(1)) : value;

      if (text == null) return `gh api graphql: ${value} could not be read to check`;
      if (/\b(?:mutation|subscription)\b/i.test(text)) return 'gh api graphql: a mutation changes things';
    }

    return method && method !== 'POST' && method !== 'GET' ? `gh api: ${method} changes things` : null;
  }

  if (method ? method !== 'GET' && method !== 'HEAD' : fields.length) {
    return `gh api: ${method || 'POST, which fields make it'} — a round only reads. For a GET with fields, say --method GET`;
  }

  return null;
}

/** Why a round's gh will not run this, or null: what reads runs, anything else is the board's to do once you say. */
export function ghWhy(args, read = () => null) {
  if (!args.length || /^(?:--version|version|help|--help)$/.test(args[0])) return null;
  const { area, verb, rest } = ghWords(args);

  if (area === 'api') return ghApiWhy(rest, read);
  if (rest.some(arg => /^(?:-w|--web)$/.test(arg))) return 'gh --web opens a browser';
  if (area === 'search' || (area === 'status' && !verb)) return null;
  if (area === 'auth' && rest.some(arg => /^(?:-t|--show-token)/.test(arg))) return 'no sign-in is a round’s to read';

  return GH_READS[area]?.includes(verb)
    ? null
    : `gh ${[area, verb].filter(Boolean).join(' ')} changes things, or is not known to read: the board does what you approve. End the round with what you would do`;
}

// ---- git --------------------------------------------------------------------------------------------------------------
const GIT_VALUED = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix']);

/** A git command line as `{ before, sub, args, config }`: what comes before its subcommand, and the -c settings. */
export function gitParts(args) {
  const before = [];
  const config = [];
  let index = 0;

  for (; index < args.length && args[index].startsWith('-'); index++) {
    before.push(args[index]);

    if (GIT_VALUED.has(args[index])) {
      if (/^(?:-c|--config-env)$/.test(args[index])) config.push(args[index + 1] || '');
      before.push(args[++index] ?? '');
    } else if (args[index].startsWith('--config-env=')) config.push(args[index].slice(13));
  }

  return { before, sub: args[index] || '', args: args.slice(index + 1), config };
}

const PUSH_FLAGS =
  /^(?:--force-with-lease|--force-if-includes|--no-verify|-u|--set-upstream|-q|--quiet|-v|--verbose|--progress|--no-progress|--porcelain|-n|--dry-run)$/;

/**
 * A push's reason not to go, or null. `may.push` is the prefix of the branches this loop pushes by itself; `at` the
 * branch checked out and where it pushes to, `conflicted` the branches a rebase of this round stopped on. The lease is
 * always asked for; a delete, a mirror or every branch at once is nobody's.
 */
export function pushWhy(parts, may, { at = null, to = null, conflicted = [] } = {}) {
  if (!may.push) return 'this loop pushes nothing. Commit, and end the round: the board pushes once you say so';

  if (parts.config.some(entry => /^(?:url|remote|credential|core\.sshcommand|alias|push)\b/i.test(entry))) {
    return 'a push with settings of its own: push plainly';
  }

  const words = [];

  for (const arg of parts.args) {
    if (!arg.startsWith('-')) words.push(arg);
    else if (!PUSH_FLAGS.test(arg)) return `git push ${arg} is not this loop's: --force-with-lease --force-if-includes`;
  }

  const refs = words.slice(1);
  const targets = refs.length ? refs.map(ref => refTarget(ref, at)) : [to];

  for (const target of targets) {
    if (!target) return 'push one branch by its name';
    const branch = target.replace(/^refs\/heads\//, '');

    if (!branch.startsWith(may.push) || !/^[\w./-]+$/.test(branch) || branch.includes('..')) {
      return `this loop pushes only ${may.push}* — not ${branch}`;
    }

    if (conflicted.includes(branch) && !(may.approved || []).includes(branch)) {
      return `${branch} had a conflict you resolved by judgement: leave it unpushed and say so, with how you resolved it. The user sees it first`;
    }
  }

  return null;
}

/** The branch a refspec writes: `a:b` is b, `a` itself, HEAD the one checked out; a delete or a forced one is none. */
function refTarget(ref, at) {
  if (ref.startsWith('+') || ref.startsWith(':') || ref.includes('*')) return null;
  const target = ref.includes(':') ? ref.slice(ref.indexOf(':') + 1) : ref;

  return target === 'HEAD' ? at : target || null;
}

// a conflict in these is settled by a rule, not by judgement: the lockfile made again, the pins as they were
const BY_RULE =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|package\.json|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock|poetry\.lock|uv\.lock)$/;

/** Whether the files a rebase stopped on take judgement. */
export const judged = files => files.some(file => !BY_RULE.test(file));
