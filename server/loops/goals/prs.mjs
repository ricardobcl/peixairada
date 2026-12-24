// The PRs a goal loop watches (2026-12-14): what the board's own PR poll says of one, what is new since its last round,
// and a repo's open PRs. No claude looks at GitHub: `gh` does, and the poll the cards already have.
import { execFile } from 'node:child_process';
import { ghBin } from '../../bins.mjs';
import { prStatus, queuePr } from '../../prs/status.mjs';
import { prTurns } from '../../state.mjs';
import { drawerEnv } from '../../terminals/terms.mjs';
import { patchItem, queueRound } from './items.mjs';
import { prParts } from './kinds.mjs';

export const PR_LOOK_MS = Number(process.env.LOOP_PR_MS || 60_000);
const SETTLE_MS = Number(process.env.LOOP_SETTLE_MS || 2 * 60_000); // a push is rarely alone: the round waits this long after the last
const CHECKS_MS = 20 * 60_000; // …and this long for the checks of it, so one round has both

/** What the poll last said of a PR, or null before it has; asked for again when that is old. */
export function prNow(url, ttl = PR_LOOK_MS) {
  queuePr(url, ttl);
  const known = prStatus.get(url);

  if (!known?.state) return known?.missing ? { missing: true } : null;

  return {
    state: known.state,
    title: known.title || '',
    head: known.refs?.headOid || null,
    branch: known.refs?.head || null,
    checks: known.checks,
    key: known.turn?.you ? prTurns[url]?.key || null : null,
    author: known.facts?.author || null,
    mine: !!known.facts?.mine,
    base: known.facts?.base || null,
    conflict: !!known.facts?.merge?.conflict,
    behind: !!known.facts?.merge?.behind,
    decision: known.review?.decision || null,
    by: known.review?.by || [],
    step: known.step,
  };
}

const SOON_MS = 15_000;

/** …and once it has: a round that began before the first look would know no head to see a push against. */
export async function prSoon(url) {
  for (const end = Date.now() + SOON_MS; Date.now() < end;) {
    const now = prNow(url);

    if (now) return now;
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  return null; // GitHub does not answer: the round goes on, and the next look is what news is told against
}

/** What a round sees as it starts: what is new later is new against this. */
export const sawOf = now => (now && !now.missing ? { head: now.head, checks: now.checks, key: now.key } : {});

/** What is new on a PR since its last round, in words; `ci` when its checks are something this item waits for. */
export function newsOf(saw, now, ci) {
  const why = [];

  if (saw.head && now.head && now.head !== saw.head) why.push('the author pushed');
  // a move's key is `<head>|<their newest word>|<your review asked again>` (prTurn)
  const [, heard = '', again = ''] = String(now.key || '').split('|');
  const [, had = '', asked = ''] = String(saw.key || '').split('|');

  if (heard && heard !== had) why.push('someone answered');
  if (again && again !== asked) why.push('your review was asked for again');

  if (now.checks !== saw.checks && (ci || why.length)) {
    if (now.checks === 'pass') why.push('CI is green');
    if (now.checks === 'fail') why.push('CI is red');
  }

  return why;
}

/**
 * One look at a PR under review, free: over once it merged, closed or you approved it yourself; a round once something
 * is new and has settled. A question still open when the author pushes is about code that is gone, so it is asked anew.
 */
export function watchPr(loop, item, tell, now = Date.now()) {
  const pr = prNow(item.url);

  if (!pr) return;

  if (pr.missing) {
    if (item.state === 'wait') patchItem(loop.id, item, { said: 'GitHub does not show this PR to you.' });
    return;
  }

  if (pr.title && pr.title !== item.sub) patchItem(loop.id, item, { sub: pr.title });
  if (pr.author && pr.author !== item.author) patchItem(loop.id, item, { author: pr.author });

  if (pr.state === 'merged' || pr.state === 'closed') {
    if (item.state === 'done' || (item.state === 'work' && item.run)) return; // a round at work ends first
    const rounds = item.round ? `, after ${item.round} round${item.round === 1 ? '' : 's'}` : '';

    return void patchItem(loop.id, item, {
      state: 'done',
      said: `${pr.state === 'merged' ? 'Merged' : 'Closed'}${rounds}.`,
    });
  }

  if (item.state === 'off' && !item.left && pr.state === 'open') {
    return void queueRound(loop.id, item, 'new', tell(item, null), 'Up for review now.');
  }

  if (item.state !== 'wait' && item.state !== 'ask') return;

  if (pr.decision === 'approved' && pr.by.includes('you') && pr.head === item.saw?.head) {
    return void patchItem(loop.id, item, { state: 'done', said: 'Approved by you.' });
  }

  if (!item.saw?.head && pr.head) return void patchItem(loop.id, item, { saw: sawOf(pr) });
  const why = newsOf(item.saw || {}, pr, !!item.data?.ci);

  if (!why.length || (item.state === 'ask' && pr.head === item.saw?.head)) {
    if (item.news) item.news = null;
    return;
  }

  if (!item.news || item.news.head !== pr.head) patchItem(loop.id, item, { news: { at: now, why, head: pr.head } });
  const waited = now - item.news.at;

  if (waited < SETTLE_MS || (pr.checks === 'pending' && waited < CHECKS_MS)) return;
  const before = item.state === 'ask' ? ['your last question was never answered: nothing was posted', ...why] : why;

  queueRound(
    loop.id,
    item,
    'news',
    tell(item, before),
    `${why.join(', ')}.`.replace(/^./, first => first.toUpperCase()),
  );
}

/** A call of gh's, read as JSON; throws what it said. */
export const ghJson = args =>
  new Promise((resolve, reject) => {
    const bin = ghBin();

    if (!bin) return reject(new Error('gh is not installed here'));

    execFile(bin, args, { timeout: 30_000, maxBuffer: 8e6, env: drawerEnv() }, (error, stdout, stderr) => {
      if (error) {
        return reject(
          new Error(
            String(stderr || error.message)
              .trim()
              .split('\n')[0]
              .slice(0, 200),
          ),
        );
      }

      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error('gh answered with no JSON'));
      }
    });
  });

/** An item for a PR: its name on the page, its address. */
export const prItem = url => {
  const pr = prParts(url);

  return { key: pr.url, url: pr.url, title: pr.label };
};

/** A repo's open PRs that are not yours. GitHub leaves yours out itself (`-author:@me`). */
export const repoPrs = repo =>
  ghJson([
    'pr',
    'list',
    '-R',
    repo,
    '--state',
    'open',
    '--limit',
    '100',
    '--search',
    '-author:@me',
    '--json',
    'url,title,isDraft,author',
  ]);

/** Your open PRs, everywhere or in one repo. */
export const myPrs = repo =>
  ghJson([
    'search',
    'prs',
    '--author=@me',
    '--state=open',
    '--limit',
    '50',
    ...(repo ? [`--repo=${repo}`] : []),
    '--json',
    'url,title,isDraft',
  ]);
