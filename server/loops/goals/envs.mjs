// A repo's `environment/*` branches kept on its default branch (2026-12-14). What is behind is git's to say, and costs
// nothing; only when something is does a round begin: one chat a day, over every branch that needs it. It pushes a
// clean rebase itself, with lease. One whose conflict took judgement its git holds back (lib/loopgate/git.mjs), and the
// board pushes it once you have seen how it was settled. Then the branch's build is watched, for free.
import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { findBin } from '../../bins.mjs';
import { GIT_NET, gitOr, gitOut, originDefault, parseWorktrees } from '../../changes.mjs';
import { ghRepoOf } from '../../repos.mjs';
import { tildePath } from '../../setup.mjs';
import { drawerEnv } from '../../terminals/terms.mjs';
import { addItem, itemByKey, itemsOf, patchItem, queueRound, workDir } from './items.mjs';
import { pushTree } from './mine.mjs';
import { ghJson } from './prs.mjs';
import { roundDir, roundNote, skillDir } from './review.mjs';

const READ = 'read'; // the item that is the day's rebase itself
const STALE = 'stale'; // the one that asks about the branches nobody commits to
const PREFIX = 'environment/';
const ACTIVE_DAYS = 21; // as the rebase skill has it
const BUILD_LOOK_MS = Number(process.env.LOOP_PR_MS || 60_000);
const BUILD_NONE_MS = 10 * 60_000; // a push no build came of in this long has none
const STATUS_MS = 4 * 60_000;

const REBASE_SCHEMA = {
  type: 'object',
  properties: {
    said: { type: 'string', description: 'One or two short sentences under 160 characters: how the rebase went' },
    branches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          branch: { type: 'string', description: 'environment/<name>, in the repo itself, not one it pins' },
          result: {
            type: 'string',
            enum: ['pushed', 'held', 'failed', 'current'],
            description:
              'pushed: rebased and pushed. held: rebased and checked, but not pushed, since a conflict took judgement. failed: not rebased. current: it needed nothing',
          },
          said: {
            type: 'string',
            description: 'One or two short sentences: what was dropped, what was odd, or why it failed',
          },
          tree: { type: 'string', description: 'For held: the whole path of the worktree it waits in, left in place' },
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
            description: 'The conflicts you settled by judgement',
          },
        },
        required: ['branch', 'result', 'said'],
      },
    },
    notes: {
      type: 'array',
      items: { type: 'string' },
      description: 'What every later rebase should know, when the user told you a rule',
    },
  },
  required: ['said', 'branches'],
};

const many = (count, one, more = `${one}es`) => `${count} ${count === 1 ? one : more}`;
const short = branch => branch.slice(PREFIX.length);

/** Every environment branch of a checkout, as its origin has it now. */
async function branchesOf(cwd) {
  await gitOut(cwd, ['fetch', '--quiet', '--prune', '--no-tags', 'origin'], { ...GIT_NET, timeout: STATUS_MS });
  const main = `refs/remotes/origin/${await originDefault(cwd)}`;

  const refs = await gitOut(cwd, [
    'for-each-ref',
    '--format=%(refname)%09%(authordate:unix)', // when it was written: a rebase, ours too, makes every commit new
    `refs/remotes/origin/${PREFIX}`,
  ]);

  return Promise.all(
    refs
      .split('\n')
      .filter(Boolean)
      .map(async line => {
        const [ref, at] = line.split('\t');

        const [behind, ahead] = (await gitOut(cwd, ['rev-list', '--left-right', '--count', `${main}...${ref}`]))
          .trim()
          .split(/\s+/);

        return {
          branch: ref.replace('refs/remotes/origin/', ''),
          behind: Number(behind),
          ahead: Number(ahead),
          days: Math.floor((Date.now() / 1000 - Number(at)) / 86_400),
        };
      }),
  );
}

/** What the rebase skill's own script says of a repo it knows — its pins too —, or '' for any other. */
const skillStatus = cwd =>
  new Promise(done => {
    const script = join(skillDir('rebase-environment-branches') || '/nowhere', 'scripts', 'env-status.py');
    const python = existsSync(script) && findBin('python3', 'the rebase skill’s script cannot run');

    if (!python) return done('');

    execFile(
      python,
      ['-I', script, '--repo', cwd.split('/').at(-1)],
      { timeout: STATUS_MS, maxBuffer: 4e6, env: drawerEnv() },
      (error, stdout) => done(error ? '' : stdout), // a repo it does not know: the board's own look stands
    );
  });

/** The branches whose pins that script found moved: `npm ci` would fail, or take an old tip. */
function badPins(status) {
  const out = new Set();
  let branch = null;

  for (const line of status.split('\n')) {
    const head = /^ {2}(environment\/[^\s:]+):/.exec(line);

    if (head) [, branch] = head;
    else if (/^\S/.test(line)) branch = null;
    else if (branch && /-> (?!current)/.test(line)) out.add(branch);
  }

  return out;
}

const tellOf = (repo, branches, status) =>
  [
    `Rebase these branches of ${repo} and push what comes out clean:`,
    ...branches.map(
      one =>
        `- ${one.branch}: ${one.behind} behind, ${one.ahead} ahead${one.pins ? ', a pinned dependency moved' : ''}`,
    ),
    ...(status ? ['', 'env-status.py says:', '', status] : []),
  ].join('\n');

/** The day's rebase begun over these branches, one item each. */
function begin(loop, branches, status, why = 'new') {
  const repo = loop.cwd.split('/').at(-1);
  const read = itemByKey(loop.id, READ) || addItem(loop.id, { key: READ, title: '', data: {} });

  read.title = `Rebasing ${many(branches.length, 'branch')}`;

  for (const one of branches) {
    const said = `${one.behind} behind${one.pins ? ', and a pinned dependency moved' : ''}. Being rebased.`;
    const item = itemByKey(loop.id, one.branch);

    if (item) patchItem(loop.id, item, { state: 'wait', said, left: false, data: { ...item.data, rebasing: true } });
    else {
      addItem(loop.id, {
        key: one.branch,
        title: short(one.branch),
        branch: one.branch,
        said,
        data: { rebasing: true },
      });
    }
  }

  queueRound(loop.id, read, why, tellOf(repo, branches, status), 'Next in line.');
}

/** A push's build, looked at on GitHub: what its branch's item says. */
async function lookAtBuild(loop, item) {
  const repo = ghRepoOf(loop.cwd);

  if (!repo) {
    return void patchItem(loop.id, item, { state: 'done', said: 'Pushed.', data: { ...item.data, pushedAt: null } });
  }

  const [run] = await ghJson([
    'run',
    'list',
    '-R',
    `${repo.owner}/${repo.name}`,
    '--branch',
    item.branch,
    '--limit',
    '1',
    '--json',
    'status,conclusion,url,createdAt',
  ]);

  const fresh = run && Date.parse(run.createdAt) >= item.data.pushedAt - 120_000;
  const over = patch => patchItem(loop.id, item, { ...patch, data: { ...item.data, pushedAt: null } });

  if (!fresh) {
    if (Date.now() - item.data.pushedAt > BUILD_NONE_MS) over({ state: 'done', said: 'Pushed. No build came of it.' });
    return;
  }

  item.url = run.url;
  if (run.status !== 'completed') return;

  if (run.conclusion === 'success') {
    return void over({ state: 'done', said: 'Rebased and pushed. Its build is green.' });
  }

  over({
    state: 'ask',
    said: `Pushed, and its build ended in ${String(run.conclusion).replaceAll('_', ' ')}.`,
    ask: {
      kind: 'build',
      q: 'Its build failed after the rebase. Look into it?',
      choices: [
        { k: 'look', t: 'Look into it', main: true },
        { k: 'leave', t: 'Leave it' },
      ],
    },
  });
}

const looks = new Set(); // a branch whose build is being asked about

/** @type {import('./engine.mjs').Kind & { again: (item: any) => string }} */
export const envs = {
  again: () => 'Go on with the rebase.',

  async look(loop, goal) {
    const read = itemByKey(loop.id, READ);

    if (read?.state === 'work') return 'The last rebase is still at work.';
    const [branches, status] = await Promise.all([branchesOf(loop.cwd), skillStatus(loop.cwd)]);
    const pins = badPins(status);
    const there = new Set(branches.map(one => one.branch));

    // a branch deleted on GitHub is nobody's
    for (const item of goal.items) {
      if (item.branch && !there.has(item.branch) && item.state !== 'done') {
        patchItem(loop.id, item, { state: 'done', said: 'Deleted on GitHub.' });
      }
    }

    const wanted = new Set(goal.items.find(item => item.key === STALE)?.data?.wanted || []);
    const active = branches.filter(one => one.days <= ACTIVE_DAYS || wanted.has(one.branch));

    const due = active
      .map(one => ({ ...one, pins: pins.has(one.branch) }))
      .filter(one => one.behind || one.pins)
      .filter(one => {
        const item = itemByKey(loop.id, one.branch);

        return !item || (item.state !== 'ask' && !(item.state === 'off' && item.left)); // your word on it is out, or you left it
      });

    askStale(
      loop,
      branches.filter(one => !active.includes(one) && one.behind),
    );

    if (!due.length) return active.length ? `${many(active.length, 'branch')}, nothing behind.` : 'No active branch.';
    begin(loop, due, status);
    return `${many(due.length, 'branch')} to rebase.`;
  },

  watch(loop, goal, now) {
    const read = itemByKey(loop.id, READ);

    // a round that ended with no answer, and is not to be tried again: its branches ask for themselves
    if (read && read.state !== 'work' && read.state !== 'ask') askLeft(loop, goal);

    for (const item of goal.items) {
      if (item.state !== 'wait' || !item.data?.pushedAt || looks.has(item.id)) continue;
      if (now - (item.data.buildAt || 0) < BUILD_LOOK_MS) continue;
      item.data.buildAt = now;
      looks.add(item.id);

      lookAtBuild(loop, item)
        .catch(error =>
          patchItem(loop.id, item, { said: `Pushed. Its build could not be asked about: ${error.message}` }),
        )
        .finally(() => looks.delete(item.id));
    }
  },

  async round(loop, goal, item) {
    const skill = loop.skill || (skillDir('rebase-environment-branches') ? 'rebase-environment-branches' : null);

    return {
      session: item.key === READ && item.next?.why === 'new' ? null : undefined, // a chat a day
      cwd: loop.cwd,
      tell: item.next?.tell || envs.again(item),
      note: roundNote(
        loop,
        goal,
        [
          `Your goal: the environment branches you are given, each rebased onto the default branch and pushed.`,
          item.branch
            ? `This time it is ${item.branch} alone${item.tree ? `, whose rebase is held in its worktree "${item.tree}": go on there, and leave it in place` : ''}. Answer for it by its name.`
            : '',
          skill
            ? `Use the \`${skill}\` skill if it knows this repo. Where it names its scratchpad, use "${roundDir(item)}" (the path has spaces: quote it).`
            : '',
          `For a repo the skill does not know: a worktree per branch in "${roundDir(item)}" made with \`git worktree add -B <branch> <dir> origin/<branch>\`, a plain rebase, and the repo's own quick checks.`,
          `You may push, yourself and unasked, a branch of environment/* whose rebase was clean or whose conflicts were only in lockfiles and package.json: \`git push --force-with-lease --force-if-includes origin <branch>\`. A branch where you settled any other conflict is refused: check it, leave its worktree in place, and answer \`held\` with how you settled each. The user sees that and the board pushes it.`,
          `Do not wait for builds: the board watches them. Take away the worktrees of what you pushed.`,
        ]
          .filter(Boolean)
          .join('\n'),
      ),
      may: {
        code: true,
        web: true,
        docs: true,
        push: PREFIX,
        write: [workDir(item), ...(item.tree ? [item.tree] : [])],
      },
      schema: REBASE_SCHEMA,
    };
  },

  async land(loop, goal, item, answer, run) {
    const held = new Set(run.conflicts || []);

    for (const one of answer.branches || []) {
      const branch = String(one.branch).replace(/^(?:refs\/heads\/|origin\/)/, '');
      const known = itemByKey(loop.id, branch);

      if (!known) continue; // one it was not asked about, or a pinned repo's
      await landBranch(loop, item, known, one, held.has(branch), Date.parse(run.at));
    }

    askLeft(loop, goal);

    // a branch's own round leaves it where it left the branch: asking, or its build watched
    if (item.state === 'work') patchItem(loop.id, item, { state: 'done', said: String(answer.said) });
  },

  async answer(loop, goal, item, { choice, points }) {
    if (/^(?:retry|rebase)$/.test(choice) && itemByKey(loop.id, READ)?.state === 'work') {
      throw new Error('a rebase is at work: ask again once it is over');
    }

    if (item.ask.kind === 'stale') {
      const dropped = new Set(points.filter(point => point.drop).map(point => point.id));
      const asked = item.ask.points.map(point => point.id);
      const wanted = choice === 'rebase' ? asked.filter(branch => !dropped.has(branch)) : [];

      item.data = {
        wanted: [...new Set([...(item.data?.wanted || []), ...wanted])],
        left: [...new Set([...(item.data?.left || []), ...asked.filter(branch => !wanted.includes(branch))])],
      };

      patchItem(loop.id, item, {
        state: 'done',
        said: wanted.length ? `${many(wanted.length, 'branch')} taken in.` : 'Left alone by you.',
      });

      if (wanted.length) {
        begin(
          loop,
          (await branchesOf(loop.cwd)).filter(one => wanted.includes(one.branch)),
          '',
        );
      }

      return;
    }

    if (choice === 'look') {
      const tell = `The build of ${item.branch} failed after its rebase: ${item.url}. Find out why. If the rebase caused it, fix it in the commit that did. If not, say what did.`;

      return void queueRound(loop.id, item, 'answer', tell, 'Looking into its build.');
    }

    if (choice === 'retry') {
      const now = (await branchesOf(loop.cwd)).filter(one => one.branch === item.branch);

      if (!now.length) throw new Error(`${item.branch} is not on GitHub any more`);
      return begin(loop, now, '', 'answer');
    }

    if (choice === 'no') {
      return void patchItem(loop.id, item, { state: 'wait', said: 'Not pushed. Tried again at the next look.' });
    }

    if (choice !== 'push') throw new Error('not one of its answers');
    const head = (await gitOut(item.tree, ['rev-parse', 'HEAD'])).trim();

    if (head !== item.data.head) throw new Error('its worktree has moved since the question');

    if ((await gitOut(item.tree, ['status', '--porcelain'])).trim()) {
      throw new Error(`${tildePath(item.tree)} has changes not committed, which would be lost: say what to do instead`);
    }

    await pushTree(item.tree, item.branch);
    await gitOr(loop.cwd, ['worktree', 'remove', '--force', item.tree]); // the board's own copy, and its work is on GitHub

    patchItem(loop.id, item, {
      state: 'wait',
      said: 'Pushed by you. Its build runs.',
      tree: undefined,
      data: { pushedAt: Date.now() },
    });
  },
};

/** The branches nobody has committed to for a while, asked about once, together. */
function askStale(loop, stale) {
  const item = itemByKey(loop.id, STALE);

  const known = new Set([
    ...(item?.data?.wanted || []),
    ...(item?.data?.left || []),
    ...(item?.ask?.points || []).map(point => point.id),
  ]);

  const fresh = stale.filter(one => !known.has(one.branch));

  if (!fresh.length) return;

  const asked = item || addItem(loop.id, { key: STALE, title: 'Branches nobody commits to', data: {} });

  const points = [
    ...(item?.ask?.points || []),
    ...fresh.map(one => ({
      id: one.branch,
      where: one.branch,
      text: `${one.behind} behind, last commit ${one.days} days ago`,
    })),
  ];

  patchItem(loop.id, asked, {
    state: 'ask',
    said: `No commit in ${ACTIVE_DAYS} days.`,
    ask: {
      kind: 'stale',
      q: `Keep ${points.length === 1 ? 'this stale branch' : `these ${points.length} stale branches`} rebased too?`,
      points,
      choices: [
        { k: 'rebase', t: points.length === 1 ? 'Rebase it' : 'Rebase them', main: true },
        { k: 'none', t: points.length === 1 ? 'Leave it' : 'Leave them' },
      ],
    },
  });
}

/** What a round was asked about and did not name. */
function askLeft(loop, goal) {
  for (const left of goal.items) {
    if (left.state === 'wait' && left.data?.rebasing) askRetry(loop, left, 'The round ended without a word on it.');
  }
}

function askRetry(loop, item, said) {
  patchItem(loop.id, item, {
    state: 'ask',
    said,
    data: { ...item.data, rebasing: false },
    ask: {
      kind: 'retry',
      q: `${item.title} was not rebased. Try it again?`,
      choices: [
        { k: 'retry', t: 'Try again', main: true },
        { k: 'leave', t: 'Leave it' },
      ],
    },
  });
}

/** Where a round left one branch: pushed and its build watched, held for your word, or not done. */
async function landBranch(loop, read, item, one, conflicted, startedAt) {
  const said = String(one.said || '');
  const data = { ...item.data, rebasing: false };

  if (one.result === 'current') return void patchItem(loop.id, item, { state: 'done', said, data });

  if (one.result === 'pushed') {
    return void patchItem(loop.id, item, {
      state: 'wait',
      said: `${said} Its build runs.`,
      data: { ...data, pushedAt: startedAt },
    });
  }

  const tree = resolve(String(one.tree || ''));
  const inWork = tree === item.tree || tree.startsWith(workDir(read) + sep);
  const at = inWork ? await gitOr(tree, ['symbolic-ref', '--short', 'HEAD'], '') : '';

  if (one.result !== 'held' || at.trim() !== item.branch) {
    return askRetry(loop, item, one.result === 'held' ? `${said} Its worktree is not where the round said.` : said);
  }

  const conflicts = (one.conflicts || []).map((conflict, index) => ({
    id: `k${index}`,
    where: String(conflict.file),
    text: String(conflict.how),
  }));

  patchItem(loop.id, item, {
    state: 'ask',
    said,
    tree,
    data: { ...data, head: (await gitOut(tree, ['rev-parse', 'HEAD'])).trim() },
    ask: {
      kind: 'push',
      q: conflicts.length
        ? `Push ${item.branch}? It settled ${many(conflicts.length, 'conflict', 'conflicts')} by judgement.`
        : `Push ${item.branch}? ${conflicted ? 'It had a conflict, and says nothing of how it was settled.' : 'It held the branch back.'}`,
      points: conflicts,
      diff: true,
      choices: [
        { k: 'push', t: 'Push it', main: true },
        { k: 'diff', t: 'Show the diff' },
        { k: 'no', t: 'Not now' },
      ],
    },
  });
}

/** A loop about to be deleted: git forgets the worktrees its rounds left, or a branch held in one could not be checked
 *  out anywhere else. */
export async function dropTrees(loop) {
  const works = itemsOf(loop.id)
    .map(workDir)
    .filter(existsSync)
    .map(dir => realpathSync(dir) + sep); // as git lists them

  for (const { path } of parseWorktrees(await gitOr(loop.cwd, ['worktree', 'list', '--porcelain'], ''))) {
    if (works.some(work => path.startsWith(work))) await gitOr(loop.cwd, ['worktree', 'remove', '--force', path]);
  }
}
