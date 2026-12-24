// Goal loops (2026-12-14): what each kind is, in words and in fields — no state, no I/O.
//
// A loop with a goal keeps at something until it is done: it looks for news, works on each thing it finds in rounds of
// one kept chat, and asks you at a round's end. Eight kinds, each a sentence with blanks you may write any way you like
// (read.mjs has Claude read it). Three differ only in where a PR comes from — one you name, a repo's, Slack's — and are
// the same review. What a kind may do on its own is in `alone`, `asks` and `never`, said on its page as it is enforced
// (lib/loopgate/rules.mjs). A review's `asks` is yours to set (REVIEW_ASKS): the board posts what a round wrote without
// asking, and approves too, when you let it; the round itself posts nothing either way.
/** @typedef {{ id: string, name: string, kind: 'person' | 'channel' }} Who a Slack conversation: a person's is your DM */
/** @typedef {{ url?: string, repo?: string, effort?: string, who?: Who[], every?: number, most?: number,
 *    asks?: 'approve' | 'need' | 'push' }} GoalArgs `asks` a review's, when not before it posts, or a rebase's `push` */

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const PR_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/([1-9]\d{0,9})(?:[/?#].*)?$/;
const REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;
const SLACK_ID = /^[A-Z][A-Z0-9]{4,20}$/;

const REVIEW = {
  skill: 'pr-review',
  round: 'one agent finds, another tries to disprove it',
  asks: 'Before it posts, and when it’s ready',
  alone: 'Reads the PR, the code, CI and docs',
  never: 'Merges, pushes',
};

/** What a review asks you, as you set it: before it posts (none set), only before it approves, or only when it needs
 *  you. Each with what it then does alone. */
export const REVIEW_ASKS = {
  post: { asks: REVIEW.asks, alone: REVIEW.alone },
  approve: {
    asks: 'Only before it approves, or when it needs you',
    alone: 'Reads the PR, the code, CI and docs; posts its reviews and replies',
  },
  need: {
    asks: 'Only when it needs you',
    alone: 'Reads the PR, the code, CI and docs; posts its reviews and replies, and approves',
  },
};

/** A review loop's `asks`: `post` unless you set another. */
export const asksOf = loop => (Object.hasOwn(REVIEW_ASKS, loop.args?.asks ?? '') ? loop.args.asks : 'post');

/** Each kind: its name, its sentence with the blanks in brackets, what it needs, and what it says of itself. `once`
 *  ends by itself and is no setup of yours to keep; `clock` the cron it has unless you say another. */
export const GOALS = {
  pr: {
    ...REVIEW,
    name: 'One PR until it’s ready',
    say: 'Review [a PR] at [xhigh] effort until it’s ready to approve.',
    needs: ['url'],
    once: true,
    looks: 'GitHub, when the PR changes',
    ends: 'Approved, merged or closed',
  },
  repo: {
    ...REVIEW,
    name: 'Every PR in a repo',
    say: 'Review every open PR in [a repo] until each is ready to approve.',
    needs: ['repo'],
    looks: 'GitHub, for new PRs and for news on known ones',
    ends: 'When you stop it',
  },
  slack: {
    ...REVIEW,
    name: 'PRs sent on Slack',
    say: 'Watch [people or channels] on Slack and review any PR they send me.',
    needs: ['who'],
    clock: '*/15 9-18 * * 1-5',
    looks: 'Slack, only what’s new, then each PR',
    alone: 'Reads the people and channels you named, and each PR',
    never: 'Merges, pushes, reads any other conversation',
    ends: 'When you stop it',
  },
  env: {
    name: 'Env branches on master',
    say: 'Rebase the environment branches of [a repo] every [weekday at 07:00].',
    needs: ['cwd'],
    clock: '0 7 * * 1-5',
    skill: 'rebase-environment-branches',
    looks: 'What is behind. Nothing is, nothing runs',
    round: 'rebases what is behind, then watches the build',
    asks: 'On a conflict it had to judge, or a stale branch',
    alone: 'Pushes a clean rebase to environment/*, with lease',
    never: 'Pushes any other branch',
    ends: 'When you stop it',
  },
  errors: {
    name: 'Error channel triage',
    say: 'Every [morning], read what’s new in [a channel] and tell me what to fix first.',
    needs: ['who'], // a repo when you name one; none, and each error's is found among yours
    clock: '0 9 * * 1-5',
    looks: 'Slack, since the last read',
    round: 'groups repeats, finds each in the code, ranks by count, age and size of fix',
    asks: 'What to fix first: start a fix, make a ticket, ignore it',
    alone: 'Reads the channel and the code',
    never: 'Pushes, answers in the channel',
    ends: 'When you stop it',
  },
  chase: {
    name: 'Chase a review',
    say: 'Ping [someone] on Slack every [hour] until [my PR] is reviewed.',
    needs: ['url', 'who'],
    once: true,
    looks: 'GitHub, for the review',
    round: 'one short message, sent again as you approved it',
    asks: 'The first message, before it goes',
    alone: 'Sends again what you approved',
    never: 'Sends anything else',
    ends: 'The review lands, or after 5 pings',
  },
  mine: {
    name: 'My PRs until they merge',
    say: 'Look after [my open PRs] until they merge.',
    needs: [],
    looks: 'GitHub, for red CI, conflicts and reviews',
    round: 'prepares the fix in the PR’s worktree',
    asks: 'Before every push',
    alone: 'Reads, and commits in the PR’s worktree',
    never: 'Merges, answers a reviewer',
    ends: 'Merged or closed',
  },
  rebase: {
    name: 'My PRs, rebased',
    say: 'Keep my open PRs rebased.',
    needs: [],
    looks: 'GitHub, for one that conflicts with its base or has to be on its tip',
    round: 'a clean rebase is the board’s own work and costs nothing; Claude settles a conflict, in the PR’s worktree',
    asks: 'On a conflict it had to settle',
    alone: 'Pushes a clean rebase of yours, with lease, after 5 min in the outbox',
    never: 'Merges, pushes anything but the rebase',
    ends: 'When you stop it',
  },
  threads: {
    name: 'Slack threads that need me',
    say: 'When [people or channels] ask me something, look into it and draft an answer.',
    needs: ['who'],
    clock: '*/15 9-18 * * 1-5',
    looks: 'Slack, only what’s new',
    round: 'reads the thread, looks into it, drafts a reply',
    asks: 'Before it sends',
    alone: 'Reads the people and channels you named, the code and docs',
    never: 'Pushes, reads any other conversation',
    ends: 'When you stop it',
  },
};

/** What keeping your PRs rebased asks you: about a conflict alone, or before every push. */
const REBASE_ASKS = {
  conflict: { asks: GOALS.rebase.asks },
  push: { asks: 'Before every push', alone: 'Rebases in the PR’s worktree' },
};

export const GOAL_KINDS = Object.keys(GOALS);
const REVIEWS = new Set(['pr', 'repo', 'slack']);

/** A loop that reviews PRs, wherever they come from. */
export const reviews = loop => loop.do === 'goal' && REVIEWS.has(loop.goal);
/** One that ends by itself: the board's to keep, not the setup's (store.once). */
export const endsItself = loop => loop.do === 'goal' && !!GOALS[loop.goal]?.once;

/** A PR's parts from its address, or null. */
export function prParts(url) {
  const match = PR_URL.exec(String(url || '').trim());

  return match
    ? {
        owner: match[1],
        name: match[2],
        number: Number(match[3]),
        url: `https://github.com/${match[1]}/${match[2]}/pull/${match[3]}`,
        label: `${match[2]}#${match[3]}`,
      }
    : null;
}

const PR_IN = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;

/** The PRs a text gives the address of, each once. */
export const prsIn = text => [...new Set(String(text || '').match(PR_IN) || [])];

/** The one PR a prompt asks to have reviewed, or null: "review", and one address. A typed /pr-review is one too. */
export function reviewIn(text) {
  const urls = /\breview\b/i.test(text) ? prsIn(text) : [];

  return urls.length === 1 ? urls[0] : null;
}

/** @returns {Who[]} */
const cleanWho = list =>
  (Array.isArray(list) ? list : [])
    .map(one => ({
      id: String(one?.id || '').trim(),
      name: String(one?.name || '')
        .trim()
        .slice(0, 80),
      kind: one?.kind === 'channel' ? /** @type {const} */ ('channel') : /** @type {const} */ ('person'),
    }))
    .filter(one => SLACK_ID.test(one.id) && one.name)
    .slice(0, 10);

/** Who, said: `Sam, #payments-dev`. */
export const whoWords = who => {
  const names = (who || []).map(one => (one.kind === 'channel' ? `#${one.name.replace(/^#/, '')}` : one.name));

  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '';
};

/** What a kind needs and has not got, in the words of its blank. */
const MISSING = {
  url: 'which PR? Give its address',
  repo: 'which repo? As owner/name',
  who: 'who or which channel on Slack?',
  cwd: 'in which folder?',
};

/** A goal's fields as given, down to what the board runs; `error` says what is wrong or missing.
 *  @returns {{ error?: string, goal?: string, args?: GoalArgs }} */
export function cleanGoal(raw) {
  const spec = GOALS[raw?.goal];

  if (!spec) return { error: `goal is one of ${GOAL_KINDS.join(', ')}` };
  const given = raw.args && typeof raw.args === 'object' ? raw.args : {};
  /** @type {GoalArgs} */
  const args = {};

  if (given.url) {
    const pr = prParts(given.url);

    if (!pr) return { error: `${String(given.url).slice(0, 80)} is not a PR's address` };
    args.url = pr.url;
  }

  if (given.repo) {
    const repo = String(given.repo)
      .trim()
      .replace(/^https:\/\/github\.com\//, '')
      .replace(/\/$/, '');

    if (!REPO.test(repo)) return { error: `${repo.slice(0, 80)} is not a repo as owner/name` };
    args.repo = repo;
  }

  if (given.who) args.who = cleanWho(given.who);
  if (REVIEWS.has(raw.goal)) args.effort = EFFORTS.includes(given.effort) ? given.effort : 'xhigh';

  if (REVIEWS.has(raw.goal) && given.asks !== 'post' && Object.hasOwn(REVIEW_ASKS, given.asks ?? '')) {
    args.asks = given.asks;
  }

  if (raw.goal === 'rebase' && given.asks === 'push') args.asks = 'push';

  if (raw.goal === 'chase') {
    const every = Math.round(Number(given.every));
    const most = Math.round(Number(given.most));

    args.every = every >= 15 && every <= 1440 ? every : 60;
    args.most = most >= 1 && most <= 5 ? most : 5;
  }

  for (const need of spec.needs) {
    const has = need === 'cwd' ? raw.cwd : need === 'who' ? args.who?.length : args[need];

    if (!has) return { error: MISSING[need] };
  }

  return { goal: raw.goal, args };
}

/** The name a goal loop has unless you give it one.
 *  @param {{ goal?: string, args?: GoalArgs, cwd?: string }} loop */
export function goalName({ goal, args, cwd }) {
  const label = prParts(args.url)?.label;
  const repo = (args.repo || cwd || '').split('/').at(-1);
  const who = whoWords(args.who);

  return {
    pr: label,
    repo: `${repo}, every open PR`,
    slack: `PRs from ${who}`,
    env: `${repo}, env branches`,
    errors: `${who}, what to fix`,
    chase: `${label}, chase its review`,
    mine: args.repo ? `My PRs in ${repo}` : 'My PRs until they merge',
    rebase: args.repo ? `My PRs in ${repo}, rebased` : 'My PRs, rebased',
    threads: `Questions from ${who}`,
  }[goal].slice(0, 60);
}

/** The sentence a goal loop goes by when you wrote none: its kind's, its blanks filled. */
export function goalSentence(loop, when = '') {
  const { goal, args } = loop;
  const repo = args.repo || (loop.cwd || '').split('/').at(-1);
  const who = whoWords(args.who);

  return {
    pr: `Review ${prParts(args.url)?.label} at ${args.effort} effort until it’s ready to approve.`,
    repo: `Review every open PR in ${repo} at ${args.effort} effort until each is ready to approve.`,
    slack: `Watch ${who} on Slack and review any PR they send me, at ${args.effort} effort.`,
    env: `Rebase the environment branches of ${repo}: ${when}.`,
    errors: `Read what’s new in ${who}${repo ? `, in the code of ${repo},` : ''} and tell me what to fix first: ${when}.`,
    chase: `Ping ${who} on Slack every ${args.every === 60 ? 'hour' : `${args.every} min`} until ${prParts(args.url)?.label} is reviewed.`,
    mine: `Look after my open PRs${args.repo ? ` in ${repo}` : ''} until they merge.`,
    rebase: `Keep my open PRs${args.repo ? ` in ${repo}` : ''} rebased.`,
    threads: `When ${who} ask me something, look into it and draft an answer.`,
  }[goal];
}

/** What a goal loop says of itself: what it looks at, what a round does, what it asks, what it never does. */
export function goalFacts(loop, when = '') {
  const spec = {
    ...GOALS[loop.goal],
    ...(reviews(loop) && REVIEW_ASKS[asksOf(loop)]),
    ...(loop.goal === 'rebase' && loop.args.asks && REBASE_ASKS.push),
  };

  return {
    kind: spec.name,
    looks: spec.clock && when ? `${spec.looks}. ${when[0].toUpperCase()}${when.slice(1)}` : spec.looks,
    round: `${reviews(loop) ? `At ${loop.args.effort} effort, ` : ''}${spec.round}`.replace(/^./, first =>
      first.toUpperCase(),
    ),
    asks: spec.asks,
    ends: loop.goal === 'chase' ? `The review lands, or after ${loop.args.most} pings` : spec.ends,
    alone: spec.alone,
    never: spec.never,
  };
}

const asksIn = { rebase: REBASE_ASKS, ...Object.fromEntries([...REVIEWS].map(id => [id, REVIEW_ASKS])) };

/** The templates, as the box offers them; a review's and a rebase's with what it may ask, for its field. */
export const TEMPLATES = GOAL_KINDS.map(id => ({
  id,
  name: GOALS[id].name,
  say: GOALS[id].say,
  ...(asksIn[id] && { asks: Object.entries(asksIn[id]).map(([key, one]) => [key, one.asks]) }),
}));
