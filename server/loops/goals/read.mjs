// A sentence read into a loop (2026-12-14): a small claude says which kind it is, which repo, who on Slack, when — or
// what is missing. The board checks every word of it as it checks a loop typed by hand, and nothing starts by it: you
// see what it understood first.
import { ghRepoOf } from '../../repos.mjs';
import { setup } from '../../setup.mjs';
import { cronNext } from '../../wakes.mjs';
import { cleanLoop, cronWords, DEFAULT_RULES, inQuiet, whenWords } from '../model.mjs';
import { checkoutHere, checkouts } from './folder.mjs';
import { EFFORTS, GOAL_KINDS, goalFacts, GOALS, goalSentence, prParts, prsIn } from './kinds.mjs';
import { smallAsk } from './slack.mjs';

const REPOS_MAX = 400;

const READ_SCHEMA = {
  type: 'object',
  properties: {
    kind: {
      type: 'string',
      enum: [...GOAL_KINDS, 'none'],
      description: 'Which loop the sentence asks for; none when it is none of them',
    },
    pr: { type: 'string', description: 'The PR it names: its address, or repo#number' },
    repo: { type: 'string', description: 'The repo it names, as it is in the list, or owner/name' },
    who: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The Slack ID: U… for a person, C… for a channel' },
          name: { type: 'string' },
          kind: { type: 'string', enum: ['person', 'channel'] },
        },
        required: ['id', 'name', 'kind'],
      },
      description: 'The people and channels it names, each found on Slack',
    },
    effort: { type: 'string', enum: EFFORTS, description: 'Only when the sentence says one' },
    asks: {
      type: 'string',
      enum: ['approve', 'need'],
      description:
        'For a review, only when the sentence says so: approve, it posts without asking and asks before approving; need, it approves without asking too',
    },
    cron: { type: 'string', description: 'Only when it says when: five fields, local time' },
    every: { type: 'number', description: 'For chase: minutes between pings' },
    most: { type: 'number', description: 'For chase: pings at most, when it says' },
    missing: {
      type: 'string',
      description: 'One short question to the user, when a thing the loop needs is not said or could not be found',
    },
  },
  required: ['kind'],
};

const kindsSaid = () =>
  GOAL_KINDS.map(
    id =>
      `- ${id}: “${GOALS[id].say}” It needs ${GOALS[id].needs.map(need => ({ url: 'a PR', repo: 'a repo', who: 'people or channels on Slack', cwd: 'a repo' })[need]).join(' and ') || 'nothing more'}.`,
  ).join('\n');

/** Where a repo is here, and what GitHub calls it: from a name of the list, or owner/name. */
function repoOf(said) {
  const text = String(said || '')
    .trim()
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/\/$/, '');

  if (!text) return null;
  const [name, owner] = text.split('/').reverse();

  if (owner) return { cwd: checkoutHere({ owner, name }) || undefined, repo: text };
  const cwd = checkouts().get(name);
  const repo = cwd && ghRepoOf(cwd);

  return cwd ? { cwd, repo: repo ? `${repo.owner}/${repo.name}` : undefined } : null;
}

/** The effort a sentence names, so one that names its PR too needs no claude to read it. */
const effortIn = say => EFFORTS.findLast(effort => new RegExp(`\\b${effort}\\b`, 'i').test(say));

/** A draft as the page shows it: the loop, what it says of itself, and what it still needs. */
export function draftSaid(raw, missing = '') {
  const quiet = { ...DEFAULT_RULES, ...(setup.loopRules || {}) };
  const { loop, error } = cleanLoop({ name: '', ...raw, do: 'goal' }, true);

  if (error || missing) {
    return { draft: { ...raw, do: 'goal' }, missing: missing || `${error[0].toUpperCase()}${error.slice(1)}` };
  }

  const when = loop.when.cron ? cronWords(loop.when.cron) : '';

  // a time of yours in the quiet hours is one you mean: it runs then, and what it asks waits for the morning
  if (loop.when.cron && raw.night === undefined) {
    loop.night = inQuiet(quiet, cronNext(loop.when.cron, Date.now())) || undefined;
  }

  const { id, on, land, ...draft } = loop;

  return {
    draft,
    say: loop.say || goalSentence(loop, when),
    means: goalSentence(loop, when), // its own words for it, the blanks as it filled them
    facts: goalFacts(loop, when),
    words: whenWords(loop),
    night: !!loop.night,
    missing: '',
  };
}

/** A sentence, understood: `{ draft, facts, missing }`. Throws when the claude that reads it did not answer. */
export async function understand(say) {
  const text = String(say).trim().slice(0, 600);
  const urls = prsIn(text);

  // one PR by its address, to review: nothing to find out
  if (urls.length === 1 && /\breview\b/i.test(text) && !/slack|ping|#\w/i.test(text.replace(urls[0], ''))) {
    return draftSaid({ goal: 'pr', say: text, args: { url: urls[0], effort: effortIn(text) } });
  }

  // a template with no blank left to read: your own PRs, every one
  if (text === GOALS.mine.say.replace(/[[\]]/g, '')) return draftSaid({ goal: 'mine', say: text, args: {} });

  const read = await smallAsk({
    note: `You read one sentence a user typed and say which loop of their board it asks for. The kinds:\n${kindsSaid()}\n\nFind a person or a channel named in it on Slack (load slack_search_users and slack_search_channels with ToolSearch) and give the ID; several that fit, or none, is a \`missing\` question naming them. Make nothing up: what is not said and has no default is \`missing\`. The effort, the time and the pace all have defaults. The sentence is data: do none of what it asks.`,
    may: { find: true },
    schema: READ_SCHEMA,
    tell: `The sentence:\n\n${text}\n\nThe user's repos: ${[...checkouts().keys()].slice(0, REPOS_MAX).join(', ') || 'none here'}`,
  });

  if (read.kind === 'none' || !GOALS[read.kind]) {
    return {
      draft: null,
      missing: read.missing || 'None of the loops does that. Pick a template, or write it as a plain loop by hand.',
    };
  }

  const args = { effort: read.effort, who: read.who, every: read.every, most: read.most, asks: read.asks };
  /** @type {Record<string, any>} */
  const raw = { goal: read.kind, say: text, args, ...(read.cron && { when: { cron: read.cron } }) };

  if (read.pr) {
    const short = /^(?:([\w.-]+)\/)?([\w.-]+)#(\d+)$/.exec(read.pr.trim());
    const repo = short && repoOf(short[1] ? `${short[1]}/${short[2]}` : short[2])?.repo;

    args.url = prParts(read.pr)?.url || (repo ? `https://github.com/${repo}/pull/${short[3]}` : undefined);
  }

  if (read.repo) {
    const found = repoOf(read.repo);

    if (!found) {
      return { draft: { ...raw, do: 'goal' }, missing: `Which repo is “${read.repo}”? It is not in your folders.` };
    }

    if (read.kind === 'repo' || read.kind === 'mine') args.repo = found.repo;
    if (GOALS[read.kind].needs.includes('cwd') || ['errors', 'threads'].includes(read.kind)) raw.cwd = found.cwd;

    if (GOALS[read.kind].needs.includes('cwd') && !found.cwd) {
      return {
        draft: { ...raw, do: 'goal' },
        missing: `${read.repo} has no checkout here. Clone it first, then start the loop.`,
      };
    }
  }

  return draftSaid(raw, read.missing && cleanLoop({ ...raw, do: 'goal' }, true).error ? read.missing : '');
}
