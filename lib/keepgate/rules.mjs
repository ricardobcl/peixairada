// What a chat that keeps going is refused (2026-12-27): pure, a reason for every no.
//   · Always: a merge, by whatever name, and a clock of its own for PRs the board wakes it for.
//   · In a turn no word of yours began: a push to the main branch, a question in a dialog, which would stop the rest;
//     whatever posts or pushes where it asks before it posts; an approval where it asks before it approves; and, whatever
//     its level, any `gh` that is neither known to read nor a post (gh.mjs), and the board: whoever has its key may
//     change what the chat may do alone.
// It reads the command and the files it names, not what a script it runs does: a script of its own is not seen through.
import { resolve } from 'node:path';
import { asFile, boardWhy, readsOnly } from '../loopgate/rules.mjs';
import { onlyPrs } from '../../server/keep/words.mjs';
import { ghDoes, ghRuns } from './gh.mjs';

/** @typedef {{ may: string, over?: boolean, port?: number }} May
 *  @typedef {{ dir: string, port?: number, home: string, cwd: string }} Board its state folder, its port; yours, and the chat's
 *  @typedef {{ alone: () => boolean, read: (name: string) => string, branch: (folder?: string) => string, board?: Board }} Asks
 *    what costs a look, had only when it matters */

const HEREDOC = /<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|\)|$)/g;
const INTO_SHELL = /\b(?:ba|z)?sh\b(?!\w)/;

const VALUE = `(?:"(?:[^"\\\\]|\\\\[\\s\\S])*"|'[^']*')`;
const TOLD = new RegExp(`(^|\\s)(?:--body|-b|--title|-t|--message|-m|--notes)(?:=|\\s+)${VALUE}`, 'g');

const TOLD_FIELD =
  /(\s(?:--(?:raw-)?field|-[fF])(?:=|\s+))(?:"(?:body|title|message)=(?:[^"\\]|\\[\s\S])*"|'(?:body|title|message)=[^']*'|(?:body|title|message)=(?:"(?:[^"\\]|\\[\s\S])*"|'[^']*'))/g;

/** A command less the words it would say to somebody, and its quotes: what is left is what it does. */
export const bareCommand = command =>
  String(command || '')
    .replace(HEREDOC, (whole, _quote, _end, after, at, all) => {
      const line = all.slice(all.lastIndexOf('\n', at) + 1, at) + after;

      return INTO_SHELL.test(line) ? whole : `${after}\n`;
    })
    .replace(TOLD, '$1')
    .replace(TOLD_FIELD, '$1body')
    .replace(/["'\\]/g, '');

const REPO = '(?:\\s+(?:-R|--repo|--hostname)(?:=|\\s+)\\S+|\\s+-R\\S+)*';
const MERGE = new RegExp(`\\bgh${REPO}\\s+pr${REPO}\\s+merge\\b`);
const MERGE_API = /\bpulls\/[^\s/]+\/merge\b|\brepos\/\S+\/merges\b/;
const MERGE_GRAPH = /\b(?:mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest|mergeBranch)\b/;

const POSTS = new RegExp(
  `\\bgh${REPO}\\s+(?:pr${REPO}\\s+(?:review|comment|close|reopen|edit|ready|create|lock|unlock)|issue${REPO}\\s+(?:comment|close|reopen|edit|create|lock)|release${REPO}\\s+(?:create|edit|delete|upload))\\b`,
);

const API = /\bgh\s+api\b([^\n;]*)|\bcurl\b([^\n;]*api\.github\.com[^\n;]*)/g;
const METHOD = /(?:^|\s)(?:-X\s*|--method(?:=|\s+)|--request(?:=|\s+))(\w+)/;
const FIELDS = /(?:^|\s)(?:-[fF]|--(?:raw-)?field|--input|-d|--data\S*)(?:=|\s|$)/;
const PUSH = /\bgit((?:\s+-\S+(?:\s+(?!push\b)\S+)?)*)\s+push\b([^\n;|&)]*)/g;
const MAIN = /(?:^|[\s:+/])(?:main|master)(?=$|\s)/;
const EVERY = /\s--(?:all|branches|mirror)(?=$|\s)/; // every branch there is, the main one with them

// what moves a line on before its push: a folder, a branch checked out or made
const STEP =
  /\bcd\s+([^\s;|&)]+)|\bgit(?:\s+-\S+(?:\s+(?!(?:checkout|switch)\b)\S+)?)*\s+(?:checkout|switch)\b([^\n;|&)]*)|\bgh\s+pr\s+(checkout)\b/g;

/** The branch a checkout's words leave: null where it only puts files back. */
function leftOn(rest, before) {
  const words = rest.trim().split(/\s+/).filter(Boolean);
  const made = words.findIndex(word => /^(?:-[bBcC]|--(?:force-)?create|--orphan)$/.test(word));

  if (made >= 0) return words[made + 1] || null;
  const named = words.filter(word => word === '-' || !word.startsWith('-'));

  if (words.includes('--') || named.length !== 1 || /^\.|\.\w{1,5}$/.test(named[0])) return null;
  return named[0] === '-' ? before : named[0];
}

/** Whether a push is one to the main branch: by its words, or by the branch the line stands on as it comes to it. */
function toMain(bare, push, branch) {
  const [, flags, rest] = push;

  if (MAIN.test(rest) || EVERY.test(rest)) return true;
  const [, ...refs] = rest.split(/\s+/).filter(word => word && !word.startsWith('-'));

  // where it goes is not said: HEAD, @, or nothing at all
  if (refs.length && !refs.some(ref => /^\+?(?:HEAD|@)?$/.test(ref))) return false;
  let folder = '';
  let on = ''; // the branch the line itself went to; '' the one it began on
  let before = '';

  for (const [, cd, checkout, pr] of bare.slice(0, push.index).matchAll(STEP)) {
    if (cd) folder = /^[/~]/.test(cd) || !folder ? cd : `${folder}/${cd}`;
    if (cd && !MAIN.test(on)) on = ''; // another checkout's, or a folder of this one: on main it stays, to be safe
    const next = pr ? 'a PR’s' : checkout === undefined ? null : leftOn(checkout, before);

    if (next !== null) [on, before] = [next, on];
  }

  return MAIN.test(on || branch(/\s-C\s+(\S+)/.exec(flags)?.[1] || folder));
}

/** The files a command would send: a body's, a query's. */
const filesIn = bare =>
  [...bare.matchAll(/(?:--input(?:=|\s+)|=@|\s-d\s*@|--data\S*(?:=|\s+)@)([^\s)]+)/g)]
    .map(match => match[1])
    .filter(name => name !== '-');

/** Whether a call to GitHub's API changes something: by its method, its fields, or a GraphQL mutation. */
function apiPosts(bare, sent) {
  return [...bare.matchAll(API)].some(([, gh, curl]) => {
    const said = gh ?? curl;
    const method = METHOD.exec(said)?.[1].toUpperCase();

    if (/\bgraphql\b/.test(said)) return /\bmutation\b/i.test(`${bare}\n${sent}`);
    return method ? method !== 'GET' && method !== 'HEAD' : FIELDS.test(said);
  });
}

const APPROVES = new RegExp(`\\bgh${REPO}\\s+pr${REPO}\\s+review\\b[^\\n;|&]*\\s(?:--approve|-a)\\b`);

const NO_MERGE =
  'Merging is the user’s: a chat that keeps going never merges, and never sets a PR to merge by itself. Say that it is ready; they merge it, or press Stop at the chat’s foot first.';

const NO_CLOCK =
  'No timer is needed: the board wakes this chat when one of its PRs moves or a new one opens, with nothing spent in between. End your turn.';

const NO_DIALOG =
  'Nobody is here to answer, and a dialog would stop everything else. Go on with what does not depend on it, and end your answer with the question in plain words.';

const NO_POST =
  'The user asked to be asked before anything is posted or pushed, and nobody is here now. End your answer with what you would post, whole, and one question: post it?';

const NO_APPROVE =
  'The user asked to be asked before an approval, and nobody is here now. Post the rest, and end your answer with one question: approve it?';

const NO_OTHER =
  'This gh command changes something, or is not known only to read, and nobody is here now. Say what it would do, whole, and end your answer with one question: run it?';

const NO_BOARD =
  'The board, its key and its files are the user’s: a chat does not press there, nor change what it may do alone. Nobody is here now. End your answer with what you would have done, and ask.';

const NO_MAIN = 'A push to the main branch is the user’s to ask for, and nobody is here now. Say what you would push.';

/** A shell command's reason not to run. @param {string} command @param {May} may @param {Asks} ask */
function shellWhy(command, may, { alone, read, branch }) {
  const bare = bareCommand(command);
  const files = filesIn(bare);
  const sent = files.map(read).join('\n');
  const all = `${bare}\n${sent}`;

  if (MERGE.test(bare) || MERGE_API.test(bare) || MERGE_GRAPH.test(all)) return NO_MERGE;
  const pushes = [...bare.matchAll(PUSH)];
  const does = ghRuns(command).map(ghDoes);
  const other = does.includes('other');
  const posts = does.includes('posts') || POSTS.test(bare) || apiPosts(bare, sent);

  if ((!posts && !other && !pushes.length) || !alone()) return null;

  if (pushes.some(push => toMain(bare, push, branch))) return NO_MAIN;
  if (other) return NO_OTHER;
  if (may.may === 'ask') return NO_POST;
  if (may.may === 'post' && posts && (APPROVES.test(bare) || /\bAPPROVE\b/.test(all))) return NO_APPROVE;
  return null;
}

const WRITES = /^(?:Edit|MultiEdit|Write|NotebookEdit)$/;
const OWN = '(?:key\\b|(?:keeps|kubectl|state|loops)\\.json\\b|terms\\/)'; // what says who may do what, and the drawers' sockets
const OPEN = ['no folder', 'reviews', 'loops']; // the folders in it that chats work in

/** Whether a call goes for the board: its address, its key, or a file of its own. @param {string} tool @param {any} input
 *  @param {Board} board */
function forBoard(tool, input, { dir, port, home, cwd }) {
  const [state, here] = [dir, cwd].map(path => path.toLowerCase());

  if (WRITES.test(tool)) {
    const path = resolve(cwd, String(input.file_path || input.notebook_path || '')).toLowerCase();

    return path.startsWith(`${state}/`) && !OPEN.some(open => path.startsWith(`${state}/${open}/`));
  }

  if (boardWhy(tool, input, { board: { key: `${dir}/key`, port, home } }, cwd)) return true;
  const files = asFile(String(input.command || ''), home);

  return (
    (files.includes(state) && new RegExp(`(?:^|[\\s/<>=])${OWN}`).test(files)) ||
    (here.startsWith(`${state}/`) && new RegExp(`\\.\\./${OWN}`).test(files))
  );
}

const READS = /(?:^|_)(?:get|list|read|search|fetch)_/i;
const OUTWARD = /slack|github|gitlab|atlassian|jira|linear|notion|mail|teams|discord/i;

/** Why the call is not to be made, or null. @param {string} tool @param {any} input @param {May} may @param {Asks} ask */
export function keepWhy(tool, input, may, ask) {
  const shell = tool === 'Bash' || tool === 'Monitor';

  if (ask.board && (shell || WRITES.test(tool)) && forBoard(tool, input, ask.board) && ask.alone()) return NO_BOARD;
  if (shell) return shellWhy(String(input.command || ''), may, ask);

  if (tool === 'ScheduleWakeup' || tool === 'CronCreate') {
    const again = tool === 'ScheduleWakeup' ? !input.stop : input.recurring !== false;

    return may.over && again && onlyPrs(String(input.prompt || '')) ? NO_CLOCK : null;
  }

  if (tool === 'AskUserQuestion') return ask.alone() ? NO_DIALOG : null;
  const [, server, name] = /^mcp__(.+?)__(.+)$/.exec(tool) || [];

  if (!name || !OUTWARD.test(server)) return null;
  if (/merge/i.test(name) && !READS.test(name)) return NO_MERGE;
  if (READS.test(name) || readsOnly(name) || /draft/i.test(name) || !ask.alone()) return null;
  if (may.may === 'ask') return NO_POST;
  return may.may === 'post' && /"APPROVE"/.test(JSON.stringify(input)) ? NO_APPROVE : null;
}
