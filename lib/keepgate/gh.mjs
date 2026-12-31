// What a shell line's `gh` commands do (2026-12-31), for the gate (rules.mjs): pure. GitHub's CLI has many verbs that
// change things (a deploy started, a repo deleted or made public), and more come: so those known to read are named here,
// and the few a chat that posts may use; any other is for you. Not a lock: it reads the line, not the scripts it runs.
import { GH_READS, ghWords } from '../loopgate/rules.mjs';
import { commandsOf, expand, partsOf } from './shell.mjs';

const SHELL = /^(?:ba|z|da|k)?sh$/;
const RUNNERS = /^(?:sudo|env|nohup|time|timeout|nice|xargs|command|builtin|exec|caffeinate|watch)$/; // they run what comes after
const KEYWORDS = /^(?:if|then|else|elif|do|while|until|!|\{|\})$/;
const DEEP = 5; // a shell's line in a shell's line

const base = (/** @type {string} */ word) => word.slice(word.lastIndexOf('/') + 1);

/** The arguments of every `gh` a line runs: in a chain, a loop, `$(…)`, after `sh -c` or xargs too.
 *  @param {string} text @param {number} [deep] @returns {string[][]} */
export function ghRuns(text, deep = 0) {
  if (deep > DEEP || !/\bgh\b/.test(text)) return [];

  return commandsOf(text).flatMap(({ words, texts }) => {
    const parts = [
      ...words.flatMap(({ parts: own, list = [] }) => [...own, ...list.flatMap(word => word.parts)]),
      ...texts.flatMap(({ text: own, quoted }) => (quoted ? [] : partsOf(own))),
    ];

    const found = parts.flatMap(({ run }) => (run === undefined ? [] : ghRuns(run, deep + 1)));
    const fields = words.flatMap(word => expand(word, () => null));

    // past what only wraps a command: `do`, `GH_REPO=…`, `timeout 60`, `xargs -I{}`
    const at = fields.findIndex(
      field => !KEYWORDS.test(field) && !RUNNERS.test(base(field)) && !/^(?:[^\w/.~]|\d|\w+=)/.test(field),
    );

    const [program, ...args] = at < 0 ? [''] : fields.slice(at);

    if (base(program) === 'gh') found.push(args);
    else if (program === 'eval') found.push(...ghRuns(args.join(' '), deep + 1));
    else if (SHELL.test(base(program))) {
      const script = args.findIndex(value => /^-[a-z]*c$/.test(value));

      for (const own of script < 0 ? texts.map(({ text: inner }) => inner) : [args[script + 1] || '']) {
        found.push(...ghRuns(own, deep + 1));
      }
    }

    return found;
  });
}

const WHOLE = new Set(['', 'help', 'version', 'search', 'status', 'browse', 'completion']);

/** What reads besides what a loop's round may, or changes this Mac alone. @type {Record<string, string[]>} */
const READS = {
  alias: ['list'],
  attestation: ['verify', 'download', 'trusted-root'],
  auth: ['token', 'switch', 'setup-git'],
  codespace: ['list', 'view', 'logs'],
  config: ['get', 'list'],
  extension: ['list', 'search'],
  gist: ['view', 'list', 'clone'],
  'gpg-key': ['list'],
  org: ['list'],
  pr: ['checkout'],
  project: ['view', 'list', 'field-list', 'item-list'],
  repo: ['set-default'],
  secret: ['list'],
  'ssh-key': ['list'],
  variable: ['get', 'list'],
};

/** What a chat that posts by itself may do to PRs, issues and releases: as much as its comments and pushes do.
 *  @type {Record<string, string[]>} */
const POSTS = {
  pr: ['review', 'comment', 'close', 'reopen', 'edit', 'ready', 'create', 'lock', 'unlock', 'update-branch'],
  issue: ['comment', 'close', 'reopen', 'edit', 'create', 'lock', 'unlock'],
  release: ['create', 'edit', 'delete', 'upload'],
  run: ['rerun'],
};

/** Whether a `gh` reads, posts, or does what is neither or not known (`other`). `api` is read by its method (rules.mjs).
 *  @param {string[]} args @returns {'reads' | 'posts' | 'other'} */
export function ghDoes(args) {
  const { area, verb } = ghWords(args);

  if (WHOLE.has(area) || area === 'api' || args.some(arg => /^(?:--help|--version|-h)$/.test(arg))) return 'reads';
  if (!verb) return [GH_READS, READS, POSTS].some(known => known[area]) ? 'reads' : 'other'; // its help, or an alias
  if (GH_READS[area]?.includes(verb) || READS[area]?.includes(verb)) return 'reads';
  return POSTS[area]?.includes(verb) ? 'posts' : 'other';
}
