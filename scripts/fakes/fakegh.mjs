#!/usr/bin/env node
// A stand-in for `gh` — the one call the board makes of it for PR state and title, `gh api graphql -f query={…}`,
// answered from a JSON file instead of GitHub, so a fixture's PR chips come out coloured and titled offline.
//   GH_BIN=scripts/fakes/fakegh.mjs FAKEGH_PRS=<file>   the file maps "owner/repo#n" → { state: OPEN|MERGED|CLOSED, title, isDraft? }
// Anything else a PR's entry holds is handed back as GitHub would — the fields whose move it is goes by (author,
// headRefOid, viewerLatestReview, reviews, comments, pushes, asks, reviewRequests: server/prs/turn.mjs's PR_FIELDS) — and
// `viewer` is FAKEGH_VIEWER, else `me`. The file is read on every call, so a test moves a PR by rewriting it.
// **Only what the query asks for** (2026-10-14: the entry was echoed whole, so a field dropped or renamed in PR_FIELDS
// still passed every test): the answer is the query's own selection, an entry's field it does not name — at any depth —
// fails the call loudly (stderr, exit 2, nothing on stdout), and a field the entry leaves out is GitHub's empty for it:
// null, false for a Boolean! (isDraft, isCrossRepository), `{ nodes: [] }` for a connection; a field of an inline fragment
// only on a node whose __typename is that fragment's. `diff` is the fake's own (below), and so is `threads` (2026-12-14):
// `[{ resolved?, outdated?, first, last? }]`, each review thread once — its `reviewThreads` nodes for the look that asks
// their state, and with who wrote first and last for the one that asks that (the aliases `first` and `last`).
// A look that does not ask for the PR's title is a narrow one (the threads'): what it leaves unasked is no mistake.
// A PR the file does not name is one GitHub has not got: null, a NOT_FOUND in `errors` and a non-zero exit, as the real
// call answers it (2026-10-06: the board lets a short reference go on that).
// FAKEGH_FAIL (2026-10-14): the call failing as a whole — offline, rate-limited — its value on stderr, nothing on stdout,
// exit 1; an absolute path fails it only while that file is there (its text the error), so a test turns it on and off
// under a running server.
// FAKEGH_MANY (2026-12-22): a look at more PRs than this fails as one GitHub gave up on at ten seconds, a 502.
// FAKEGH_HEAVY (2026-12-26): PRs, `owner/repo#n` by comma, it always gives up on: a look holding one is that 502 too.
// FAKEGH_NO_FIELDS (2026-12-14): the fields this GitHub has not got, by name and comma — a look that asks for one is
// refused whole, as GitHub refuses a query it cannot validate: `errors` with `locations`, no `data`, exit 1.
//   `repo clone <owner/name> <dir> [-- --progress]` (2026-10-09): no network — the folder made at once, as git makes it,
// git's progress on stderr over FAKEGH_CLONE_MS (1200 by default), then a `.git/config` naming the origin and a README.
// A repo named `no-such-…` is one GitHub has not got: gh's error, a non-zero exit, and the folder gone again.
//   `pr diff <url> [--color never]` (2026-10-13): the PR's entry's `diff`, a unified patch as GitHub's; an entry with none,
// or no entry, is gh's error and a non-zero exit.
//   `auth token` (2026-10-17): FAKEGH_TOKEN, else `fake-token-<FAKEGH_VIEWER or me>` — what scripts/fakes/fakegithub.mjs takes.
//   A goal loop's calls (2026-12-14), from the same file: `pr list -R <repo>`, `pr view <url>` and `search prs` with
// `--json`, the open ones, `search:-author:@me` and `--author=@me` by the viewer; `run list --branch <name>` from FAKEGH_RUNS,
// a file of { "<branch>": { status, conclusion, url, createdAt } }; and one call that changes something, a review posted
// (`api --method POST repos/…/reviews --input -`): its body a line in FAKEGH_POSTED — refused while the file FAKEGH_POST_FAIL
// names is there (2026-12-16), its text GitHub's error. FAKEGH_POST_MS: how long such a change takes.
//   The PRs place's calls (2026-12-22) — a GraphQL document on stdin, a log, a comparison, and all it changes — are
// fakegh-desk.mjs'.
// Anything else asked of it fails, loudly.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { answerDesk, failing, readJson, restDesk, spread } from './fakegh-desk.mjs';

/** A GraphQL document's tokens: names, punctuation, the spread, strings and numbers (arguments, skipped). */
function tokens(src) {
  return src.match(/\.\.\.|[{}():,[\]$!=@]|"(?:[^"\\]|\\.)*"|-?\d[\d.]*|[A-Za-z_]\w*/g) || [];
}

/** The selection set at `at` (a `{`) as a tree: each field by its alias, else its name → { sub: its own tree or null for a
 *  scalar, on: the types of the inline fragments it came from, or null when it is asked for whatever the type }. */
function selection(tokenList, at) {
  const sel = {};

  const put = (key, field) => {
    const was = sel[key];

    if (!was) return void (sel[key] = field);
    if (field.sub) was.sub = { ...(was.sub || {}), ...field.sub }; // the same field twice (two fragments): what either asks
    was.on = was.on && field.on ? new Set([...was.on, ...field.on]) : null;
  };

  let index = at + 1;

  while (index < tokenList.length && tokenList[index] !== '}') {
    if (tokenList[index] === '...') {
      // `... on Type { … }`
      const type = tokenList[index + 2];
      const fragment = selection(tokenList, index + 3);

      for (const [name, field] of Object.entries(fragment.sel)) {
        put(name, { sub: field.sub, on: field.on || new Set([type]) });
      }

      index = fragment.end;
      continue;
    }

    const key = tokenList[index++];

    if (tokenList[index] === ':') index += 2; // an alias: the answer is keyed by it

    if (tokenList[index] === '(') {
      let depth = 0;

      do {
        if (tokenList[index] === '(') depth++;
        else if (tokenList[index] === ')') depth--;
        index++;
      } while (depth && index < tokenList.length);
    }

    let sub = null;

    if (tokenList[index] === '{') {
      const nested = selection(tokenList, index);

      sub = nested.sel;
      index = nested.end;
    }

    put(key, { sub, on: null });
  }

  return { sel, end: index + 1 };
}

const NOT_NULL = new Set(['isDraft', 'isCrossRepository', 'isInMergeQueue', 'isResolved', 'isOutdated']); // Boolean! in GitHub's schema: false, never null

/** GitHub's answer for a field the entry leaves out. */
const blank = (key, field) =>
  field.sub ? ('nodes' in field.sub ? { nodes: [] } : null) : NOT_NULL.has(key) ? false : null;

/** The entry's value cut to the selection `sel`; every key it holds that `sel` does not name goes to `unasked`. */
function shape(value, sel, path, unasked) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((item, index) => shape(item, sel, `${path}[${index}]`, unasked));
  if (!sel || typeof value !== 'object') return value;
  for (const key of Object.keys(value)) if (!(key in sel)) unasked.push(`${path}.${key}`);
  const out = {};

  for (const [key, field] of Object.entries(sel)) {
    if (key in value) out[key] = shape(value[key], field.sub, `${path}.${key}`, unasked);
    else if (!field.on || field.on.has(value.__typename)) out[key] = blank(key, field);
  }

  return out;
}

const [cmd, sub, flag, arg] = process.argv.slice(2);

/** The PRs of the file as `gh … --json` lists them: their address, title, state, whether a draft, whose, their head. */
const listed = () =>
  Object.entries(readJson(process.env.FAKEGH_PRS)).map(([key, pr]) => ({
    url: `https://github.com/${key.replace('#', '/pull/')}`,
    title: pr.title || '',
    state: pr.state || 'OPEN',
    isDraft: !!pr.isDraft,
    author: pr.author || { login: 'ana' },
    headRefOid: pr.headRefOid,
    updatedAt: pr.updatedAt || new Date(0).toISOString(),
  }));

const viewer = process.env.FAKEGH_VIEWER || 'me';
const valueOf = name => process.argv[process.argv.indexOf(name) + 1];

if (cmd === 'repo' && sub === 'clone') {
  const [ref, dir] = [flag, arg];

  if (!/^[\w.-]+\/[\w.-]+$/.test(ref || '') || !dir) {
    console.error(`fakegh: repo clone <owner/name> <dir>, not: ${process.argv.slice(2).join(' ')}`);
    process.exit(2);
  }

  const progress = process.argv.includes('--progress');
  const ms = Number(process.env.FAKEGH_CLONE_MS ?? 1200);
  const steps = 10;

  mkdirSync(dir, { recursive: true });
  process.stderr.write(`Cloning into '${dir}'...\n`);

  if (ref.split('/')[1].startsWith('no-such-')) {
    setTimeout(() => {
      rmSync(dir, { recursive: true, force: true });
      console.error(`GraphQL: Could not resolve to a Repository with the name '${ref}'. (repository)`);
      process.exit(1);
    }, ms / 4);
  } else {
    let step = 0;

    const tick = setInterval(() => {
      step++;

      if (progress) {
        process.stderr.write(
          step <= 7
            ? `Receiving objects: ${String(Math.round((step / 7) * 100)).padStart(3)}% (${step * 10}/70)\r`
            : `Resolving deltas: ${String(Math.round(((step - 7) / 3) * 100)).padStart(3)}% (${step - 7}/3)\r`,
        );
      }

      if (step < steps) return;
      clearInterval(tick);
      mkdirSync(join(dir, '.git'), { recursive: true });
      writeFileSync(join(dir, '.git', 'config'), `[remote "origin"]\n\turl = https://github.com/${ref}.git\n`);
      writeFileSync(join(dir, 'README.md'), `# ${ref}\n`);
      if (progress) process.stderr.write('Resolving deltas: 100% (3/3), done.\n');
    }, ms / steps);
  }
} else if (cmd === 'pr' && sub === 'list') {
  const open = listed().filter(
    pr => pr.state === 'OPEN' && pr.url.startsWith(`https://github.com/${valueOf('-R')}/pull/`),
  );

  process.stdout.write(JSON.stringify(open.filter(pr => pr.author.login !== viewer)));
} else if (cmd === 'search' && sub === 'prs') {
  process.stdout.write(JSON.stringify(listed().filter(pr => pr.state === 'OPEN' && pr.author.login === viewer)));
} else if (cmd === 'pr' && sub === 'view') {
  const pr = listed().find(one => one.url === flag);

  if (pr) process.stdout.write(JSON.stringify(pr));
  else {
    console.error('GraphQL: Could not resolve to a PullRequest');
    process.exitCode = 1;
  }
} else if (cmd === 'run' && sub === 'list') {
  const run = readJson(process.env.FAKEGH_RUNS)[valueOf('--branch')];

  process.stdout.write(JSON.stringify(run ? [run] : []));
} else if (cmd === 'api' && sub === 'graphql' && flag === '--input') {
  const why = failing();
  const slow = Number(process.env.FAKEGH_SLOW || 0);

  if (slow) await new Promise(done => setTimeout(done, slow));

  if (why) {
    console.error(`gh: ${why}`);
    process.exit(1);
  }

  const data = answerDesk(
    JSON.parse(readFileSync(0, 'utf8')),
    text => selection(tokens(text), tokens(text).indexOf('{')).sel,
    shape,
  );

  process.stdout.write(JSON.stringify({ data }));
} else if (cmd === 'api' && (sub === '--method' || /^repos\//.test(sub || ''))) {
  const [method, path] = sub === '--method' ? [flag, arg] : ['GET', sub];
  const body = process.argv.includes('--input') ? JSON.parse(readFileSync(0, 'utf8')) : null;

  if (method !== 'GET') await new Promise(done => setTimeout(done, Number(process.env.FAKEGH_POST_MS || 0)));

  try {
    const answer = restDesk(method, path, body);

    process.stdout.write(typeof answer === 'string' ? answer : JSON.stringify(answer));
  } catch (error) {
    console.error(`gh: ${error.message}`);
    process.exit(1);
  }
} else if (cmd === 'auth' && sub === 'token') {
  // the chat's token (2026-10-17): FAKEGH_TOKEN, else one the fake GitHub takes for FAKEGH_VIEWER
  process.stdout.write(`${process.env.FAKEGH_TOKEN || `fake-token-${process.env.FAKEGH_VIEWER || 'me'}`}\n`);
} else if (cmd === 'pr' && sub === 'diff') {
  const prs = readJson(process.env.FAKEGH_PRS);

  const match = /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/.exec(flag || '');
  const pr = match && prs[`${match[1]}/${match[2]}#${match[3]}`];

  if (pr?.diff) process.stdout.write(pr.diff);
  else {
    console.error(`could not find pull request diff: ${pr ? 'no diff in the fixture' : 'HTTP 404: Not Found'}`);
    process.exitCode = 1;
  }
} else {
  if (cmd !== 'api' || sub !== 'graphql' || flag !== '-f' || !arg?.startsWith('query=')) {
    console.error(`fakegh: only \`api graphql -f query=…\` is faked, not: ${process.argv.slice(2).join(' ')}`);
    process.exit(2);
  }

  const fail = process.env.FAKEGH_FAIL;

  if (fail && (!isAbsolute(fail) || existsSync(fail))) {
    let why = fail;

    if (isAbsolute(fail)) {
      try {
        why = readFileSync(fail, 'utf8').trim();
      } catch {
        // gone since the look: its path is the reason
      }

      why ||= 'HTTP 502: Bad Gateway (https://api.github.com/graphql)';
    }

    console.error(`gh: ${why}`);
    process.exit(1);
  }

  const prs = readJson(process.env.FAKEGH_PRS);

  const query = selection(tokens(arg.slice('query='.length)), 0).sel;
  const lacks = (process.env.FAKEGH_NO_FIELDS || '').split(',').filter(Boolean);
  const named = sel => Object.entries(sel || {}).flatMap(([name, field]) => [name, ...named(field.sub)]);
  const refused = lacks.find(field => named(query).includes(field));

  if (refused) {
    process.stdout.write(
      `${JSON.stringify({ errors: [{ message: `Field '${refused}' doesn't exist on type 'PullRequest'`, locations: [{ line: 1, column: 1 }] }] })}\n`,
    );

    console.error(`gh: Field '${refused}' doesn't exist on type 'PullRequest'`);
    process.exit(1);
  }

  const asked = [...arg.matchAll(/ repository\(owner: "([^"]+)", name: "([^"]+)"\) \{ pullRequest\(number: (\d+)\)/g)];
  const heavy = new Set((process.env.FAKEGH_HEAVY || '').split(','));

  if (
    asked.length > Number(process.env.FAKEGH_MANY || Infinity) ||
    asked.some(([, owner, name, number]) => heavy.has(`${owner}/${name}#${number}`))
  ) {
    console.error('gh: HTTP 502');
    process.exit(1);
  }

  const data = { viewer: { login: process.env.FAKEGH_VIEWER || 'me' } };
  const errors = [];
  const unasked = [];

  for (const match of arg.matchAll(
    /(p\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\) \{ pullRequest\(number: (\d+)\)/g,
  )) {
    const key = `${match[2]}/${match[3]}#${match[4]}`;
    const pr = prs[key];

    if (pr) {
      const { diff, threads, ...all } = spread(pr);
      const sel = query[match[1]].sub.pullRequest.sub;

      if (threads) {
        const ends = sel.reviewThreads?.sub?.nodes?.sub || {};
        const by = login => ({ nodes: login ? [{ author: { login } }] : [] });

        all.reviewThreads = {
          nodes: threads.map(thread => ({
            isResolved: !!thread.resolved,
            isOutdated: !!thread.outdated,
            ...('first' in ends && { first: by(thread.first) }),
            ...('last' in ends && { last: by(thread.last ?? thread.first) }),
          })),
        };
      }

      // a narrow look: what the entry holds and it does not ask is not its business, at any depth
      data[match[1]] = { pullRequest: shape(all, sel, key, 'title' in sel ? unasked : []) };
    } else data[match[1]] = null;

    if (!pr) {
      errors.push({
        type: 'NOT_FOUND',
        path: [match[1], 'pullRequest'],
        message: `Could not resolve to a PullRequest with the number of ${match[4]}.`,
      });
    }
  }

  if (unasked.length) {
    console.error(
      `fakegh: the fixture has what the query does not ask for — ${unasked.join(', ')} (a field PR_FIELDS dropped or renamed?)`,
    );

    process.exit(2);
  }

  process.stdout.write(`${JSON.stringify(errors.length ? { data, errors } : { data })}\n`);

  if (errors.length) {
    console.error(errors.map(error => `gh: ${error.message}`).join('\n'));
    process.exitCode = 1;
  }
}
