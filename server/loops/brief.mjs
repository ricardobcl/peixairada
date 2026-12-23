// Morning catch (2026-12-14): a brief built from what the board already holds — no claude, no tokens.
import { prStatus } from '../prs/status.mjs';
import { hushOf } from '../notify.mjs';
import { statusOf, summary } from '../sessions.mjs';
import { forgotten, isRemoved, sessions } from '../state.mjs';
import { planUsage } from '../usage.mjs';
import { hiddenRun } from './store.mjs';

const DAY_MS = 86_400_000;
const PR_URL = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/;

/** A PR as the brief says it: its repo and number, its title, its address. */
const prOf = (url, title) => {
  const match = PR_URL.exec(url);

  return { url, ref: match ? `${match[2]}#${match[3]}` : url, title: title || '' };
};

/**
 * What merged since `since` (ms; a day back for the first brief), the PRs at your move, the chats asking you, and the
 * week's plan — each what the board knows now. `found` when any of the first three has something.
 */
export async function morningBrief(since = Date.now() - DAY_MS) {
  const merged = [];
  const round = new Map();
  const asking = [];

  for (const [url, info] of prStatus) {
    if (info.state === 'merged' && Date.parse(info.updated || '') > since) merged.push(prOf(url, info.title));
  }

  for (const session of sessions.values()) {
    if (isRemoved(session) || hiddenRun(session.id)) continue;
    const quiet = hushOf(session);

    if (!forgotten(session)) {
      for (const pr of session.prs || []) {
        if (pr.turn?.you && (pr.state === 'open' || pr.state === 'draft') && !round.has(pr.url)) {
          round.set(pr.url, { ...prOf(pr.url, pr.title), why: pr.turn.why || '' });
        }
      }
    }

    if (session.alive && statusOf(session) === 'needs-input' && !quiet.muted && !quiet.snoozed) {
      const sum = summary(session);

      asking.push({ id: session.id, project: sum.project, title: sum.title || '' });
    }
  }

  let usage = null;

  try {
    const { code, body } = await planUsage();
    const week = code === 200 ? body.windows?.find(win => win.key === 'seven_day') : null;

    if (week) usage = { used: week.percent, left: Math.max(0, 100 - week.percent), resetsAt: week.resetsAt || null };
  } catch {
    // no plan's numbers to say: the brief goes without them
  }

  const brief = { since: new Date(since).toISOString(), merged, round: [...round.values()], asking, usage };

  const bits = [
    merged.length ? `${merged.length} PR${merged.length === 1 ? '' : 's'} merged` : '',
    round.size ? `${round.size} came round to you` : '',
    asking.length ? `${asking.length} chat${asking.length === 1 ? '' : 's'} ask${asking.length === 1 ? 's' : ''}` : '',
    usage ? `${usage.left}% of the week’s plan left` : '',
  ].filter(Boolean);

  return {
    ok: true,
    found: !!(merged.length || round.size || asking.length),
    said: bits.length ? `${bits.join(', ')}.` : 'Nothing merged, nothing at your move, nobody asking.',
    brief,
  };
}
