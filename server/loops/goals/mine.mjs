// Your own PRs until they merge (2026-12-14): one that cannot land as it is — red CI, a conflict, a review that waits on
// you — gets a round in its own worktree, which prepares the fix and commits it. Pushing is yours: the board shows what
// would go, and pushes that and nothing else.
import { gitOr, gitOut, GIT_NET, originDefault } from '../../changes.mjs';
import { queuePr } from '../../prs/status.mjs';
import { sessions } from '../../state.mjs';
import { tildePath } from '../../setup.mjs';
import { ensureWorktree, treeOf as topOf } from '../../worktrees.mjs';
import { checkoutHere } from './folder.mjs';
import { addItem, itemByKey, patchItem, queueRound, workDir } from './items.mjs';
import { prParts } from './kinds.mjs';
import { myPrs, prItem, prNow } from './prs.mjs';
import { roundNote } from './review.mjs';

const SETTLE_MS = Number(process.env.LOOP_SETTLE_MS || 2 * 60_000);

export const FIX_SCHEMA = {
  type: 'object',
  properties: {
    state: {
      type: 'string',
      enum: ['fixed', 'wait', 'ask'],
      description:
        'fixed: the fix is committed and waits to be pushed. wait: nothing here to fix. ask: a question only the user can answer',
    },
    said: {
      type: 'string',
      description: 'One or two short sentences under 160 characters: what was wrong and what you did',
    },
    question: { type: 'string', description: 'For ask: the question, whole in itself' },
    choices: { type: 'array', items: { type: 'string' }, description: 'For ask: two to four short answers' },
    report: {
      type: 'string',
      description:
        'What you changed and why, what you ran to check it, and what a reviewer said that you did not act on. Markdown, short',
    },
    notes: {
      type: 'array',
      items: { type: 'string' },
      description: 'What every later round should know, when the user told you a rule',
    },
  },
  required: ['state', 'said'],
};

/** What stands between your PR and its merge now, as one line that is the same till something changes. */
const troubleOf = pr =>
  pr.step && (pr.step.k === 'fix' || pr.step.k === 'reply') && pr.checks !== 'pending'
    ? [pr.head, pr.step.k, pr.step.why, pr.key || ''].join('|')
    : null;

/** The chat open in a tree, or in a folder of it; not the item's own. */
export const chatIn = (path, item) =>
  [...sessions.values()].find(
    session => session.alive && session.id !== item.session && topOf(session.live?.cwd || session.cwd) === path,
  );

/** The PR's worktree, at what GitHub has: its branch's own tree, with nothing of yours in the way. */
export async function treeOf(item) {
  const main = checkoutHere(prParts(item.url));

  if (!main) throw new Error('this repo has no checkout on the board: open a chat in it once');
  const made = await ensureWorktree({ cwd: main, pr: item.url });

  if (made.error) throw new Error(made.error);
  if (!made.branch) throw new Error('its branch is in a fork: there is nothing here to push to');
  const { path, branch } = made;
  const there = `refs/remotes/origin/${branch}`;

  if (chatIn(path, item)) throw new Error(`a chat is open in its folder, ${tildePath(path)}: the loop keeps out of it`);

  if ((await gitOut(path, ['status', '--porcelain'])).trim()) {
    throw new Error(`${tildePath(path)} has changes not committed: the loop keeps out of them`);
  }

  await gitOut(path, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${branch}:${there}`], GIT_NET);
  const isIn = (older, newer) => gitOr(path, ['merge-base', '--is-ancestor', older, newer], false);

  if ((await isIn('HEAD', there)) !== false) await gitOut(path, ['merge', '--ff-only', '--quiet', there]);
  else if ((await isIn(there, 'HEAD')) === false) {
    throw new Error(`${branch} here and on GitHub went different ways: put them together first`);
  }

  return { path, branch };
}

const tellOf = (item, pr) =>
  `${item.url} cannot merge as it is: ${pr.step?.why || 'see its checks and its review'}. Find the cause and prepare the fix.`;

/** A PR of yours as the poll has it, its item kept with it: false once it merged or closed. */
export function stillOpen(loop, item, pr) {
  if (pr.title && pr.title !== item.sub) patchItem(loop.id, item, { sub: pr.title });

  if (pr.state === 'merged' || pr.state === 'closed') {
    if (item.state !== 'work') {
      patchItem(loop.id, item, { state: 'done', said: `${pr.state === 'merged' ? 'Merged' : 'Closed'}.` });
    }

    return false;
  }

  if (item.state === 'off' && !item.left && pr.state === 'open') {
    patchItem(loop.id, item, { state: 'wait', said: 'Nothing in its way.' });
  }

  return true;
}

/** A round that ended in a question of its own words: asked as it is. */
export function asksPlain(loop, item, answer) {
  if (answer.state !== 'ask' || !answer.question) return false;

  const choices = (answer.choices || [])
    .slice(0, 4)
    .map((text, index) => ({ k: `c${index}`, t: String(text), main: !index }));

  patchItem(loop.id, item, {
    state: 'ask',
    said: String(answer.said),
    ask: { kind: 'plain', q: String(answer.question), choices },
  });

  return true;
}

/** @type {import('./engine.mjs').Kind & { again: (item: any) => string }} */
export const mine = {
  again: item => tellOf(item, prNow(item.url) || {}),

  async look(loop) {
    let count = 0;

    for (const found of await myPrs(loop.args.repo)) {
      const url = prParts(found.url)?.url;

      if (!url || itemByKey(loop.id, url)) continue;

      addItem(loop.id, {
        ...prItem(url),
        sub: found.title || '',
        state: found.isDraft ? 'off' : 'wait',
        said: found.isDraft ? 'A draft. Looked after once it’s up for review.' : 'Nothing in its way.',
      });

      count++;
    }

    return count ? `${count} new PR${count === 1 ? '' : 's'}.` : 'No new PR.';
  },

  watch(loop, goal, now) {
    for (const item of goal.items) {
      if (item.state === 'done') continue;
      const pr = prNow(item.url);

      if (!pr || pr.missing || !stillOpen(loop, item, pr) || item.state !== 'wait') continue;
      const trouble = troubleOf(pr);

      if (!trouble || trouble === item.saw?.trouble) {
        item.news = null;
        continue;
      }

      if (item.news?.head !== trouble) {
        patchItem(loop.id, item, { news: { at: now, why: [pr.step.why], head: trouble } });
      }

      if (now - item.news.at >= SETTLE_MS) {
        queueRound(
          loop.id,
          item,
          'news',
          tellOf(item, pr),
          `${pr.step.why}.`.replace(/^./, first => first.toUpperCase()),
        );
      }
    }
  },

  async round(loop, goal, item) {
    const { path, branch } = await treeOf(item);
    const pr = prNow(item.url);

    patchItem(loop.id, item, { tree: path, branch });

    return {
      cwd: path,
      tell: item.next?.tell || tellOf(item, pr || {}),
      note: roundNote(
        loop,
        goal,
        [
          `Your goal: the user's own PR ${item.url}, looked after until it merges. You are in its worktree, on its branch ${branch}.`,
          `Read what its CI and its reviewers say, find the cause, fix it here and commit as the user's git preferences say. Run the checks that show it works. Do not push: the board shows the user what would go, and pushes it on their word.`,
          `Do not answer a reviewer. What you would say to one, put in your report.`,
        ].join('\n'),
      ),
      may: { code: true, web: true, docs: true, write: [path, workDir(item)] },
      schema: FIX_SCHEMA,
      saw: { head: pr?.head, trouble: pr ? troubleOf(pr) : null },
    };
  },

  async land(loop, goal, item, answer) {
    const there = `refs/remotes/origin/${item.branch}`;

    const commits = (await gitOr(item.tree, ['log', '--no-show-signature', '--format=%h %s', `${there}..HEAD`], ''))
      .split('\n')
      .filter(Boolean);

    if (asksPlain(loop, item, answer)) return;
    if (!commits.length) return void patchItem(loop.id, item, { state: 'wait', said: String(answer.said) });
    const left = (await gitOut(item.tree, ['status', '--porcelain'])).trim();

    item.data = { ...item.data, head: (await gitOut(item.tree, ['rev-parse', 'HEAD'])).trim() };

    patchItem(loop.id, item, {
      state: 'ask',
      said: String(answer.said),
      ask: {
        kind: 'push',
        q: `Push ${commits.length === 1 ? 'this commit' : `these ${commits.length} commits`} to ${item.branch}?`,
        points: commits.map((line, index) => ({
          id: `g${index}`,
          where: line.slice(0, line.indexOf(' ')),
          text: line.slice(line.indexOf(' ') + 1),
        })),
        more: [answer.report, left && `Not committed, so it would not go:\n\n\`\`\`\n${left}\n\`\`\``]
          .filter(Boolean)
          .join('\n\n'),
        diff: true,
        choices: [
          { k: 'push', t: 'Push it', main: true },
          { k: 'diff', t: 'Show the diff' },
          { k: 'no', t: 'Not now' },
        ],
      },
    });
  },

  async answer(loop, goal, item, { choice }) {
    if (choice === 'no') {
      return void patchItem(loop.id, item, {
        state: 'wait',
        said: `Not pushed. The fix is in ${tildePath(item.tree)}.`,
      });
    }

    if (choice !== 'push') throw new Error('not one of its answers');
    const head = (await gitOut(item.tree, ['rev-parse', 'HEAD'])).trim();

    if (head !== item.data?.head) throw new Error('its worktree has moved since the question: ask for another round');
    await pushTree(item.tree, item.branch);
    queuePr(item.url, 0);
    patchItem(loop.id, item, { state: 'wait', said: 'Pushed. Waits for CI and its reviewers.' });
  },
};

/** The branch checked out in `tree`, pushed with lease to the one of its name. */
export async function pushTree(tree, branch) {
  const at = (await gitOr(tree, ['symbolic-ref', '--short', 'HEAD'], '')).trim();

  if (at !== branch) throw new Error(`${tildePath(tree)} is on ${at || 'no branch'} now, not ${branch}`);

  try {
    await gitOut(tree, ['push', '--force-with-lease', '--force-if-includes', 'origin', branch], {
      ...GIT_NET,
      timeout: 10 * 60_000,
    });
  } catch (error) {
    throw new Error(
      String(error.stderr || error.message)
        .trim()
        .split('\n')
        .filter(line => !/^(?:hint|To )/.test(line))
        .slice(-2)
        .join(' · ')
        .slice(0, 300),
      { cause: error },
    );
  }
}

/** What a push of an item's tree would change, as a patch. An environment branch's, held after its rebase: what is its
 *  own on the default branch, not all that branch brought. */
export async function treeDiff(item) {
  if (!item.tree || !item.branch) return '';

  const range =
    item.key === item.branch
      ? [`refs/remotes/origin/${await originDefault(item.tree)}...HEAD`]
      : [`refs/remotes/origin/${item.branch}`, 'HEAD'];

  return gitOr(item.tree, ['diff', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', ...range], '');
}
