// Routes: the PRs place (2026-12-22) — its rows, one PR read whole, Claude's work on it, and what you press for on GitHub.
import { json, jsonBody, NEXT } from '../http.mjs';
import { itemChats, saveStore } from '../loops/store.mjs';
import { askFix, askReview, claudeOf, claudeWaits, fixDiff, sayToClaude, stopClaude } from '../loops/goals/desk.mjs';
import { patchItem } from '../loops/goals/items.mjs';
import { sayLoops } from '../loops/engine.mjs';
import { askDesk, bringBack, deskList, deskRows, putAway, rowOf, teamList } from '../prs/desk.mjs';
import { linesOf } from '../prs/lines.mjs';
import { checkLog, checksOf, lookPr, parts, prDiff, readPr, signedHere, sinceDiff, talksOf } from '../prs/look.mjs';
import { prKey } from '../prs/mentions.mjs';
import { askPrsAgain } from '../prs/status.mjs';
import { answer, approve, merge, notYours, postClaude, pushClaude, rerun } from '../prs/write.mjs';

const oneLine = error => String(error.message).trim().split('\n')[0].slice(0, 400);

/** A route's work, its throw said: 409 what the board refused, with `moved` when the PR is not what you saw. */
async function said(res, work) {
  try {
    const out = await work();

    return json(res, 200, { ok: true, ...out });
  } catch (error) {
    return json(res, error.refused ? 409 : 502, {
      error: oneLine(error),
      ...(error.moved && { moved: true, by: error.by || '' }),
      ...(error.over && { over: true }),
    });
  }
}

/** The PRs a review is read with: those the list has by the same author, whatever the page says. */
function besideOf(url, urls) {
  const { author } = rowOf(url) || {};
  const asked = new Set(Array.isArray(urls) ? urls : []);

  return author
    ? deskRows().flatMap(row => (row.url !== url && asked.has(row.url) && row.author === author ? [row.url] : []))
    : [];
}

/** What you press for, by its name: `POST /api/prs/<name> {url, …}`. */
const ACTS = {
  away: async url => ({ away: putAway(url) }),
  back: async url => ({ back: bringBack(url) }),
  approve: (url, body) => approve(url, body.head),
  answer: (url, body) => answer(url, body.head, body.to ?? null, body.body),
  rerun: (url, body) => rerun(url, body.head),
  merge: (url, body) => merge(url, body.head, body.method),
  post: (url, body) => postClaude(url, body),
  push: (url, body) => pushClaude(url, body),

  review: async (url, body) => {
    askReview(url, 'hand', besideOf(url, body.beside));
    return { claude: claudeOf(url) };
  },

  fix: async url => {
    const { pr, me, said } = await readPr(url);
    const row = rowOf(url);

    if (pr.author?.login !== me) throw notYours(pr.author?.login);

    askFix(url, {
      why: row?.why || 'see its checks and its comments',
      talks: talksOf(pr, me, said).filter(talk => talk.waits),
      checks: checksOf(pr),
    });

    return { claude: claudeOf(url) };
  },

  say: async (url, body) => {
    await sayToClaude(url, body);
    return { claude: claudeOf(url) };
  },

  stop: async url => {
    await stopClaude(url);
    return {};
  },

  // Claude's own chat on it, for you to read or go on in
  chat: async url => {
    const [loop, item] = claudeWaits(url, ['ready', 'out', 'ask', 'failed']);

    if (!item.session || !itemChats.has(item.session)) throw new Error('its chat has not begun');
    patchItem(loop.id, item, { shown: true });
    saveStore();
    sayLoops();
    return { session: item.session };
  },
};

export async function prRoutes(req, res, url, path) {
  if (!path.startsWith('/api/prs/')) return NEXT;
  const what = path.slice('/api/prs/'.length);
  const ask = url.searchParams;

  if (req.method === 'POST') {
    const body = await jsonBody(req);

    if (what === 'again') {
      askPrsAgain();
      return json(res, 200, { ok: true });
    }

    if (what === 'lines') return said(res, async () => ({ lines: await linesOf(body.urls) }));
    const act = Object.hasOwn(ACTS, what) && ACTS[what];

    if (!act) return json(res, 404, { error: 'no such thing to do' });

    return said(res, () => {
      const { owner, name, number } = parts(body.url);

      return act(prKey(owner, name, number), body);
    });
  }

  if (req.method !== 'GET') return json(res, 405, { error: 'not this way' });

  if (what === 'desk') {
    if (ask.has('read')) askDesk(ask.get('read') === 'now');
    return json(res, 200, deskList());
  }

  if (what === 'teams') return said(res, () => teamList(ask.get('read') === 'now'));

  return said(res, async () => {
    const { owner, name, number } = parts(ask.get('url'));
    const pr = prKey(owner, name, number);

    if (what === 'look') return lookPr(pr);
    if (what === 'claude') return { row: rowOf(pr), claude: claudeOf(pr) };
    if (what === 'fixed') return { patch: await fixDiff(pr) };
    if (what === 'signed') return { why: await signedHere(pr) };
    if (what === 'log') return { log: await checkLog(pr, ask.get('job')) };

    if (what === 'diff') {
      const diff = ask.get('since') ? await sinceDiff(pr, ask.get('since')) : await prDiff(pr);

      if (diff.error) throw new Error(diff.error);
      return { diff };
    }

    throw new Error('no such thing');
  });
}
