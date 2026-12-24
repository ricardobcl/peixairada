// Your open PRs kept rebased (2026-12-24). One that conflicts with its base, or is behind a base its repo wants current,
// is rebased in the PR's own worktree. While git finds no conflict the board does it alone, with no claude, and pushes it
// with lease by way of the outbox (`asks: 'push'`: only on your word). A conflict is a round's to settle, which never
// pushes: you see how each was settled first. A base that is itself another PR's branch is a round's too: a plain rebase
// on one that was rewritten would bring its old commits along.
import { gitOr, gitOut, GIT_NET, originDefault } from '../../changes.mjs';
import { alertAsk } from './engine.mjs';
import { everyLoop, holdOf, newRunId, sayLoops } from '../engine.mjs';
import { intoOutbox } from '../outbox.mjs';
import { addRun, saveStore } from '../store.mjs';
import { goalOf, patchItem, queueRound } from './items.mjs';
import { asksPlain, FIX_SCHEMA, mine, stillOpen, treeOf } from './mine.mjs';
import { prNow } from './prs.mjs';
import { roundNote } from './review.mjs';

const SETTLE_MS = Number(process.env.LOOP_SETTLE_MS || 2 * 60_000);
const REBASE_MS = 5 * 60_000;

const REBASE_SCHEMA = {
  ...FIX_SCHEMA,
  properties: {
    ...FIX_SCHEMA.properties,
    state: {
      type: 'string',
      enum: ['fixed', 'wait', 'ask'],
      description:
        'fixed: the branch is rebased here and waits to be pushed. wait: it needed no rebase. ask: a question only the user can answer',
    },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          how: { type: 'string', description: 'What clashed and how you settled it, in plain words' },
        },
        required: ['file', 'how'],
      },
      description: 'Each conflict you settled',
    },
  },
};

const atIt = new Set(); // the items the board is rebasing now

/** Why a PR needs it, as one line that is the same till its head or its reason changes; null when it does not. */
const needOf = pr =>
  pr.state === 'open' && pr.base && (pr.conflict || pr.behind)
    ? `${pr.head}|${pr.conflict ? `It conflicts with ${pr.base}` : `It is behind ${pr.base}`}`
    : null;

const whyOf = need => need.slice(need.indexOf('|') + 1);

/** Another loop, or Claude's fix in the PRs place, is on it: two would push over each other. */
const taken = (loop, url) =>
  everyLoop().some(
    other =>
      other.id !== loop.id &&
      (other.goal === 'mine' || other.goal === 'deskfix') &&
      goalOf(other.id).items.some(item => item.key === url && (item.state === 'work' || item.state === 'ask')),
  );

const tellOf = (item, base) =>
  `Rebase ${item.url} on origin/${base}, here in its worktree. Settle each conflict by what both sides meant, and check that it still builds.`;

/** What GitHub has of it, put back over a rebase nobody wants: the tree is the PR's own, and was clean before. */
const undo = item => gitOut(item.tree, ['reset', '--keep', `refs/remotes/origin/${item.branch}`]);

/** The board's own rebase: true when it is done and clean; else nothing has changed, and it is a round's. */
async function plainly(path, base) {
  const onto = `refs/remotes/origin/${base}`;

  await gitOut(path, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${base}:${onto}`], GIT_NET);
  if (base !== (await originDefault(path))) return false;

  try {
    // one branch, whatever the git config says of the others stacked on it
    await gitOut(path, ['rebase', '--quiet', '--no-update-refs', onto], { ...GIT_NET, timeout: REBASE_MS });
    return true;
  } catch (error) {
    const clash = await gitOr(path, ['diff', '--name-only', '--diff-filter=U'], '');

    await gitOr(path, ['rebase', '--abort']);
    if (!clash) throw error; // no conflict: a signature it could not make, a file in the way
    return false;
  }
}

const pushAsk = (item, base, more = {}) => ({
  kind: 'push',
  q: `Push ${item.branch}, rebased on ${base}?`,
  points: [],
  choices: [
    { k: 'push', t: 'Push it', main: true },
    { k: 'no', t: 'Not now' },
  ],
  ...more,
});

/** One PR the board rebases itself, or hands to a round. */
async function rebase(loop, item, pr, need) {
  const at = new Date().toISOString();
  const why = whyOf(need);

  item.news = null;
  item.saw = { head: pr.head, trouble: need };

  const run = {
    id: newRunId(),
    loop: loop.id,
    name: loop.name,
    do: 'goal',
    at,
    why: 'news',
    item: item.id,
    round: item.round,
  };

  try {
    // one of ours that never went, its branch moved since: let go first
    if (item.tree && item.data?.head && (await gitOr(item.tree, ['rev-parse', 'HEAD'])) === item.data.head) {
      await undo(item);
    }

    const { path, branch } = await treeOf(item);

    patchItem(loop.id, item, { tree: path, branch });

    if (!(await plainly(path, pr.base))) {
      return queueRound(loop.id, item, 'news', tellOf(item, pr.base), `${why}.`);
    }

    const head = (await gitOut(path, ['rev-parse', 'HEAD'])).trim();
    const said = `Rebased on ${pr.base}, no conflict.`;

    addRun({ ...run, end: new Date().toISOString(), ok: true, found: true, landed: 'ask', said });
    item.data = { ...item.data, head, clean: true };
    patchItem(loop.id, item, { state: 'ask', said, ask: pushAsk(item, pr.base) });
    if (!intoOutbox(loop, item)) alertAsk(loop, goalOf(loop.id), item);
  } catch (error) {
    const said = `Not rebased: ${String(error.stderr || error.message)
      .trim()
      .split('\n')
      .at(-1)
      .slice(0, 200)}`;

    addRun({ ...run, end: new Date().toISOString(), ok: false, found: false, landed: 'wait', said, error: said });
    patchItem(loop.id, item, { state: 'wait', said }); // tried again once its head or its reason is another
  }
}

/** @type {import('./engine.mjs').Kind & { again: (item: any) => string }} */
export const rebased = {
  again: item => tellOf(item, prNow(item.url)?.base || 'its base'),
  look: mine.look,

  watch(loop, goal, now) {
    for (const item of goal.items) {
      const pr = item.state === 'done' || atIt.has(item.id) ? null : prNow(item.url);

      if (!pr || pr.missing || !stillOpen(loop, item, pr)) continue;

      // pushed to, by you or somebody, while the question stood: it was about commits that are gone
      if (item.state === 'ask' && item.ask?.kind === 'push' && pr.head && pr.head !== item.saw?.head) {
        patchItem(loop.id, item, { state: 'wait', said: 'Its branch moved: looked at again.' });
        continue;
      }

      const need = item.state === 'wait' && needOf(pr);

      if (!need || need === item.saw?.trouble || taken(loop, item.key)) {
        item.news = null;
        continue;
      }

      if (item.news?.head !== need) patchItem(loop.id, item, { news: { at: now, why: [whyOf(need)], head: need } });
      if (now - item.news.at < SETTLE_MS || holdOf(loop, now)) continue;
      atIt.add(item.id);

      rebase(loop, item, pr, need).finally(() => {
        atIt.delete(item.id);
        saveStore();
        sayLoops();
      });
    }
  },

  async round(loop, goal, item) {
    const pr = prNow(item.url);
    const plan = await mine.round(loop, goal, item);

    item.data = { ...item.data, clean: false };

    return {
      ...plan,
      note: roundNote(
        loop,
        goal,
        [
          `Your goal: the user's own PR ${item.url}, rebased on its base. You are in its worktree, on its branch ${item.branch}.`,
          `Rebase it on origin/${pr?.base || 'its base'}, which is fetched. When that base is itself a PR's branch that was rewritten, take this PR's own commits alone (git rebase --onto). Settle each conflict by what both sides meant, never by dropping one, and run the checks that show it works.`,
          `Change nothing else, and add no commit of your own. Do not push: the board shows the user how each conflict was settled, and pushes it on their word.`,
        ].join('\n'),
      ),
      schema: REBASE_SCHEMA,
      saw: { head: pr?.head, trouble: pr ? needOf(pr) : null },
    };
  },

  async land(loop, goal, item, answer) {
    if (asksPlain(loop, item, answer)) return;
    const base = prNow(item.url)?.base || 'its base';
    const head = (await gitOut(item.tree, ['rev-parse', 'HEAD'])).trim();
    const there = (await gitOut(item.tree, ['rev-parse', `refs/remotes/origin/${item.branch}`])).trim();

    if (head === there) return void patchItem(loop.id, item, { state: 'wait', said: String(answer.said) });
    item.data = { ...item.data, head };

    patchItem(loop.id, item, {
      state: 'ask',
      said: String(answer.said),
      ask: pushAsk(item, base, {
        points: (answer.conflicts || []).map((one, index) => ({
          id: `k${index}`,
          where: String(one.file),
          text: String(one.how),
        })),
        more: String(answer.report || ''),
      }),
    });
  },

  async answer(loop, goal, item, said) {
    if (said.choice !== 'no') return mine.answer(loop, goal, item, said);
    await undo(item);
    patchItem(loop.id, item, { state: 'wait', said: 'Not pushed: as GitHub has it again.' });
  },
};
