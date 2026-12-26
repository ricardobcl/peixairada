// Your open PRs kept rebased (2026-12-24). One that conflicts with its base, or is behind a base its repo wants current,
// is rebased in the PR's own worktree. While git finds no conflict the board does it alone, with no claude, and pushes it
// with lease by way of the outbox (`asks: 'push'`: only on your word). A conflict is a round's to settle, which never
// pushes: you see how each was settled first. A base that is itself another PR's branch is a round's too: a plain rebase
// on one that was rewritten would bring its old commits along. A PR whose tree here has commits GitHub does not, or files
// not committed, is left alone and says so.
import { existsSync } from 'node:fs';
import { gitOr, gitOut, GIT_NET, originDefault } from '../../changes.mjs';
import { tildePath } from '../../setup.mjs';
import { AGAIN_MS, alertAsk, takesTurn } from './engine.mjs';
import { everyLoop, holdOf, newRunId, sayLoops } from '../engine.mjs';
import { intoOutbox } from '../outbox.mjs';
import { addRun, saveStore } from '../store.mjs';
import { goalOf, patchItem, queueRound } from './items.mjs';
import { prParts } from './kinds.mjs';
import { asksPlain, chatIn, FIX_SCHEMA, mine, stillOpen, treeOf } from './mine.mjs';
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

const atIt = new Map(); // the items the board is rebasing now → their repo: one at a time in each, whose refs they share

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

const headOf = async path => (await gitOut(path, ['rev-parse', 'HEAD'])).trim();

/** Throws while the tree has commits GitHub does not: they are yours, to push or not, and a rebase would push them. */
async function onlyPushed(path, branch) {
  const count = Number(await gitOut(path, ['rev-list', '--count', `refs/remotes/origin/${branch}..HEAD`]));

  if (count) {
    throw new Error(
      `${tildePath(path)} has ${count} commit${count === 1 ? '' : 's'} GitHub doesn’t: the loop keeps out of ${count === 1 ? 'it' : 'them'}`,
    );
  }
}

/**
 * A rebase nobody wants taken back: the tree as it was before it (`data.was`), never as GitHub has it. Only while that
 * rebase is the last thing in it (`data.head`), no chat is there and nothing not committed is in the way: false when it
 * was left as it is.
 */
async function undo(item) {
  const { was, head } = item.data || {};
  const at = async ref => gitOr(item.tree, ['rev-parse', ref]);

  if (!was || !head || (await at('HEAD')) !== head || chatIn(item.tree, item)) return false;
  if ((await gitOr(item.tree, ['symbolic-ref', '--short', 'HEAD'])) !== item.branch) return false;

  // GitHub's by now, pushed by your own hand: nothing to take back
  if ((await at(`refs/remotes/origin/${item.branch}`)) !== head) {
    if ((await gitOr(item.tree, ['reset', '--keep', was])) === null) return false;
  }

  item.data = { ...item.data, was: undefined, head: undefined };
  return true;
}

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
    if (item.tree && existsSync(item.tree)) await undo(item); // one of ours that never went, its branch moved since
    const { path, branch } = await treeOf(item);

    await onlyPushed(path, branch);
    item.data = { ...item.data, was: await headOf(path), head: undefined };
    patchItem(loop.id, item, { tree: path, branch });

    if (!(await plainly(path, pr.base))) {
      // a loop kept off and tried: the conflict is still the one thing it was tried on
      return queueRound(loop.id, item, loop.on ? 'news' : 'hand', tellOf(item, pr.base), `${why}.`);
    }

    const head = await headOf(path);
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

    // a chat open there, no network: it passes, so it is tried again in a while, and said once
    item.saw.trouble = null;
    item.data = { ...item.data, againAt: Date.now() + AGAIN_MS };
    if (said === item.said) return;
    addRun({ ...run, end: new Date().toISOString(), ok: false, found: false, landed: 'wait', said, error: said });
    patchItem(loop.id, item, { state: 'wait', said });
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

      if (!need || need === item.saw?.trouble || taken(loop, item.key) || now < (item.data?.againAt || 0)) {
        item.news = null;
        continue;
      }

      if (item.news?.head !== need) patchItem(loop.id, item, { news: { at: now, why: [whyOf(need)], head: need } });
      if (now - item.news.at < SETTLE_MS || holdOf(loop, now)) continue;
      const { owner, name } = prParts(item.url);
      const repo = `${owner}/${name}`;

      if ([...atIt.values()].includes(repo)) continue;
      if (!takesTurn(loop)) return;
      atIt.set(item.id, repo);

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

    const now = await headOf(plan.cwd);

    // from where a round of ours left it, or from what GitHub has: nothing else is a round's to rebase
    if (now !== item.data?.head) {
      await onlyPushed(plan.cwd, item.branch);
      item.data = { ...item.data, was: now, head: undefined };
    }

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
    item.data = { ...item.data, head: await headOf(item.tree) }; // what it leaves here is ours, a question of its own too
    if (asksPlain(loop, item, answer)) return;
    const base = prNow(item.url)?.base || 'its base';
    const there = (await gitOut(item.tree, ['rev-parse', `refs/remotes/origin/${item.branch}`])).trim();

    if (item.data.head === there) return void patchItem(loop.id, item, { state: 'wait', said: String(answer.said) });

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
    if (said.choice !== 'no') {
      await mine.answer(loop, goal, item, said);
      item.data = { ...item.data, was: undefined, head: undefined }; // GitHub's now: nothing to take back
      return;
    }

    patchItem(loop.id, item, {
      state: 'wait',
      said: (await undo(item))
        ? 'Not pushed: its branch here is as it was.'
        : `Not pushed. ${tildePath(item.tree)} has changed since, so it was left as it is.`,
    });
  },
};
