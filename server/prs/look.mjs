// One PR as the PRs place opens it (2026-12-22): GitHub asked once for all of it — its words, the comments and threads
// with who waits on whom, its checks, how the repo merges — and the row it came from refreshed by the same answer.
// Read only: what writes is write.mjs'.
import { COMPUTER } from '../../lib/platform.mjs';
import {
  capPatch,
  changesOf,
  gitOr,
  gitOut,
  GIT_NET,
  gitPatch,
  parseNumstat,
  patchStat,
  splitPatch,
} from '../changes.mjs';
import { checkoutHere } from '../loops/goals/folder.mjs';
import { claudeOf } from '../loops/goals/desk.mjs';
import { rowOf } from './desk.mjs';
import { gh, ghQuery } from './gh.mjs';
import { prMatch } from './mentions.mjs';
import { keepTurns, prStatus, tookLook } from './status.mjs';
import { threadsFor } from './step.mjs';
import { isBot, PR_FIELDS, PR_MORE, prChecks } from './turn.mjs';
import { prTurns } from '../state.mjs';

const FACE = 'author { login __typename avatarUrl(size: 48) }';

const DETAIL =
  ' body url additions deletions changedFiles canBeRebased' +
  ' repository { nameWithOwner rebaseMergeAllowed squashMergeAllowed mergeCommitAllowed }' +
  ` talk: comments(last: 40) { nodes { databaseId body createdAt url ${FACE} } }` +
  ` words: reviews(last: 30) { nodes { databaseId body state submittedAt url ${FACE} } }` +
  ' reads: reviews(last: 100) { nodes { body state submittedAt author { login } commit { oid }' +
  ' comments(first: 20) { nodes { replyTo { id } } } } }' +
  ' threads: reviewThreads(last: 60) { nodes { isResolved isOutdated path line originalLine' +
  ` comments(first: 40) { nodes { databaseId body createdAt url diffHunk ${FACE} } } } }` +
  ' head: commits(last: 1) { nodes { commit { oid statusCheckRollup { contexts(first: 100) { nodes { __typename' +
  ' ... on CheckRun { databaseId name status conclusion detailsUrl title summary checkSuite { workflowRun { databaseId } } }' +
  ' ... on StatusContext { context state targetUrl description } } } } } } }';

const CODE_LINES = 5; // of a comment's hunk, the last: the line it is on and what leads to it
const LOG_LINES = 14;

/** `owner`, `name` and `number` of a PR's address, or a throw. */
export function parts(url) {
  const match = prMatch(String(url || ''));

  if (!match) throw new Error('not a PR on GitHub');
  return { owner: match[1], name: match[2], number: Number(match[3]) };
}

const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);
const FINE = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);

/** The head's checks, the failing first: `{ name, s: pass | fail | pending, url, job, run, said }`. Pure. */
export function checksOf(pr) {
  const nodes = pr.head?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes || [];

  const list = nodes.filter(Boolean).map(node => {
    const said = node.__typename === 'CheckRun' ? node.conclusion : node.state;
    const run = node.checkSuite?.workflowRun?.databaseId || null;

    return {
      name: node.name || node.context,
      s: FAILED.has(said) ? 'fail' : FINE.has(said) ? 'pass' : 'pending',
      url: node.detailsUrl || node.targetUrl || null,
      run,
      job: run ? node.databaseId : null, // a job of Actions': its log can be read, its run tried again
      said: [node.title, node.description].filter(Boolean).join(' — ').slice(0, 300),
    };
  });

  const order = { fail: 0, pending: 1, pass: 2 };

  return list.sort((left, right) => order[left.s] - order[right.s] || left.name.localeCompare(right.name));
}

const person = (actor, me) => ({
  by: actor?.login || 'someone',
  avatar: actor?.avatarUrl || null,
  me: !!me && actor?.login === me,
  bot: isBot(actor),
});

/** The end of a comment's hunk: the line it is about, and the few before it. */
const hunkEnd = text =>
  String(text || '')
    .split('\n')
    .filter(line => !line.startsWith('@@'))
    .slice(-CODE_LINES)
    .join('\n');

/**
 * What was said on a PR, as conversations (pure): each a thread on the code or a word under the PR, with its words,
 * where it is, and whether it waits on you — the last word in a thread is someone else's (on your PR any, on another's
 * the ones you began), or a word came after your last one (`said`; on another's PR with none of yours, no word does).
 * `to` is the comment an answer goes under, none for a word under the PR.
 */
export function talksOf(pr, me, said = '') {
  const mine = pr.author?.login === me;
  const out = [];

  for (const thread of pr.threads?.nodes || []) {
    const nodes = (thread?.comments?.nodes || []).filter(Boolean);

    if (!nodes.length) continue;
    const [first] = nodes;
    const last = nodes.at(-1);

    out.push({
      id: `t${first.databaseId}`,
      to: first.databaseId,
      path: thread.path,
      line: thread.line || thread.originalLine || null,
      code: hunkEnd(first.diffHunk),
      url: first.url,
      at: last.createdAt,
      resolved: !!thread.isResolved,
      outdated: !!thread.isOutdated,
      waits:
        !thread.isResolved &&
        !thread.isOutdated &&
        !!last.author?.login &&
        last.author.login !== me &&
        (mine || first.author?.login === me),
      words: nodes.map(node => ({ ...person(node.author, me), at: node.createdAt, body: node.body })),
    });
  }

  const words = [
    ...(pr.talk?.nodes || []).filter(Boolean).map(node => ({ id: `c${node.databaseId}`, at: node.createdAt, node })),
    ...(pr.words?.nodes || [])
      .filter(node => node?.submittedAt && node.body?.trim())
      .map(node => ({ id: `r${node.databaseId}`, at: node.submittedAt, node })),
  ];

  for (const { id, at, node } of words) {
    const who = person(node.author, me);

    out.push({
      id,
      to: null,
      path: null,
      line: null,
      code: '',
      url: node.url,
      at,
      state: node.state || null,
      resolved: false,
      outdated: false,
      waits: !who.me && !who.bot && (mine || !!said) && at > said && node.state !== 'APPROVED',
      words: [{ ...who, at, body: node.body }],
    });
  }

  return out.sort((left, right) => left.at.localeCompare(right.at));
}

/** How the repo lets this PR merge, the first of these that it does: rebased, squashed, by a merge commit. Pure. */
export function methodOf(pr) {
  const repo = pr.repository || {};

  if (repo.rebaseMergeAllowed && pr.canBeRebased !== false) return 'rebase';
  if (repo.squashMergeAllowed) return 'squash';
  if (repo.mergeCommitAllowed) return 'merge';
  return null;
}

/** What stands between a PR and its merge as GitHub has it now, or null. Pure. Nothing here is worked around: a rule of
 *  the repo that you could pass as its admin stops the board all the same. */
export function mergeWhy(pr) {
  const base = pr.baseRefName || 'its base';
  const checks = prChecks(pr);

  if (pr.state === 'MERGED') return 'It is merged already.';
  if (pr.state === 'CLOSED') return 'It was closed.';
  if (pr.isDraft) return 'It is a draft.';
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY') return `It conflicts with ${base}.`;
  if (checks === 'fail') return 'A check fails.';
  if (checks === 'pending') return 'Its checks are still running.';
  if (pr.mergeStateStatus === 'BEHIND') return `It is behind ${base}, and the repo wants it up to date first.`;
  if (pr.mergeStateStatus === 'BLOCKED') return 'A rule of the repo still blocks it.';
  if (pr.isInMergeQueue) return 'It is in the merge queue.';

  if (!/^(CLEAN|HAS_HOOKS|UNSTABLE)$/.test(pr.mergeStateStatus)) {
    return 'GitHub is still working out whether it can merge.';
  }

  if (!methodOf(pr)) return 'The repo allows no way to merge.';
  return null;
}

/** Why a merge from here is not for this branch (pure), or null: a rule of it asks for signed commits, or the repo keeps a
 *  list of who may sign. */
export function signedWhy({ ref, object }, base) {
  const signed =
    object ||
    ref.branchProtectionRule?.requiresCommitSignatures ||
    ref.refUpdateRule?.requiresSignatures ||
    ref.rules?.nodes?.some(rule => rule?.type === 'REQUIRED_SIGNATURES');

  return signed
    ? `${base} takes only signed commits, and a merge on GitHub would not carry your signature. Merge it from your ${COMPUTER}, signed.`
    : null;
}

const SIGNED = `query($owner: String!, $name: String!, $ref: String!, $signers: String!) { repository(owner: $owner, name: $name) {
  ref(qualifiedName: $ref) { branchProtectionRule { requiresCommitSignatures } refUpdateRule { requiresSignatures }
    rules(first: 100) { nodes { type } } }
  object(expression: $signers) { __typename } } }`;

/** Asked only of a PR nothing else stops: GitHub's merge rewrites the commits, and whoever follows a branch by its
 *  signatures (as this board's own updates do) would refuse what it leaves there. */
export async function signedOnly(url, base) {
  const { owner, name } = parts(url);
  const ref = `refs/heads/${base}`;
  const { repository } = await ghQuery(SIGNED, { owner, name, ref, signers: `${ref}:.github/allowed_signers` });

  if (!repository?.ref) throw new Error(`GitHub does not show you ${base}.`);
  return signedWhy(repository, base);
}

const unread = (base, error) => `Whether ${base} takes only signed commits could not be read: ${error.message}`; // no answer is no yes

/** How your PR merges, or why it does not: `signed` when it is for you to do from your Mac. */
async function mergeOf(url, pr, mine) {
  const out = { method: methodOf(pr), why: mergeWhy(pr), signed: false, conflict: pr.mergeable === 'CONFLICTING' };

  if (out.why || !mine) return out;

  try {
    out.why = await signedOnly(url, pr.baseRefName);
    out.signed = !!out.why;
  } catch (error) {
    out.why = unread(pr.baseRefName, error);
  }

  return out;
}

/** The same for a chat's own Merge…, which types GitHub's merge into its shell: why not to, or null. Its base is asked
 *  too: the one the board knows may be from before the PR was moved to another. */
export async function signedHere(url) {
  const { owner, name, number } = parts(url);
  let base = 'its base';

  try {
    const { repository } = await ghQuery(
      'query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { baseRefName } } }',
      { owner, name, number },
    );

    if (!repository?.pullRequest) throw new Error('GitHub does not show this PR to you.');
    base = repository.pullRequest.baseRefName;
    return await signedOnly(url, base);
  } catch (error) {
    return unread(base, error);
  }
}

/** Your last review and the commit it was on, or null: what you read the PR up to. GitHub files an answer in a thread as
 *  a review of its own, on the head of that moment: made of answers alone, it read nothing. Pure. */
export function readUpTo(pr, me) {
  const last = (pr.reads?.nodes || [])
    .filter(
      review =>
        review?.submittedAt &&
        review.author?.login === me &&
        (review.state !== 'COMMENTED' ||
          review.body?.trim() ||
          review.comments?.nodes?.some(comment => comment && !comment.replyTo)),
    )
    .reduce((latest, review) => (latest && latest.submittedAt > review.submittedAt ? latest : review), null);

  return last && { at: last.submittedAt, oid: last.commit?.oid || null, state: last.state };
}

/** Who pushed to a PR last, off its timeline; a commit no account is tied to is its author's. Pure. */
export function pusherOf(pr) {
  const last = pr.pushes?.nodes?.at(-1);

  return last?.actor?.login || last?.commit?.author?.user?.login || pr.author?.login || 'someone';
}

/** GitHub's whole answer for one PR, its row refreshed by it; `said`, when you last had your say on it, is talksOf's. */
export async function readPr(url) {
  const { owner, name, number } = parts(url);

  const ask = more =>
    ghQuery(
      `query($owner: String!, $name: String!, $number: Int!) { viewer { login } repository(owner: $owner, name: $name) { pullRequest(number: $number) { ${PR_FIELDS}${more}${DETAIL} } } }`,
      { owner, name, number },
    );

  const data = await ask(PR_MORE);
  const pr = data.repository?.pullRequest;
  const me = data.viewer.login;

  if (!pr) throw new Error('GitHub does not show this PR to you');

  tookLook(url, pr, me, {
    at: pr.updatedAt || '',
    ...threadsFor(
      (pr.threads?.nodes || []).map(thread => ({
        isResolved: thread.isResolved,
        isOutdated: thread.isOutdated,
        first: { nodes: thread.comments.nodes.slice(0, 1) },
        last: { nodes: thread.comments.nodes.slice(-1) },
      })),
      me,
      pr.author?.login === me,
    ),
  });

  keepTurns();
  return { pr, me, said: prTurns[url]?.said || '' };
}

/** Everything the open PR draws. */
export async function lookPr(url) {
  const { pr, me, said } = await readPr(url);

  return {
    row: rowOf(url),
    me,
    url: pr.url || url,
    title: pr.title,
    author: person(pr.author, me),
    body: pr.body || '',
    add: pr.additions,
    del: pr.deletions,
    files: pr.changedFiles,
    head: pr.headRefOid,
    pusher: pusherOf(pr),
    branch: pr.headRefName,
    base: pr.baseRefName,
    created: pr.createdAt,
    updated: pr.updatedAt,
    reviewed: readUpTo(pr, me),
    checks: checksOf(pr),
    talks: talksOf(pr, me, said),
    merge: await mergeOf(url, pr, pr.author?.login === me),
    claude: claudeOf(url),
    folder: checkoutHere(parts(url)), // where a chat on it would start
  };
}

// ---- a failing check's words -----------------------------------------------------------------------------------------------

/** A job's log cut to what matters (pure): the lines that lead to its first error, without the runner's marks. */
export function logEnd(text, lines = LOG_LINES) {
  const all = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '').replace(/\u001b\[[\d;]*[A-Za-z]/g, ''));

  const at = all.findIndex(line => line.startsWith('##[error]'));
  const end = at < 0 ? all.length : at + 1;

  return all
    .slice(0, end)
    .filter(line => line.trim() && !/^##\[(?:group|endgroup|debug|command)\]/.test(line))
    .slice(-lines)
    .map(line => line.replace(/^##\[(?:error|warning)\]/, ''))
    .join('\n');
}

export async function checkLog(url, job) {
  const { owner, name } = parts(url);

  if (!/^\d{1,20}$/.test(String(job))) throw new Error('which check?');
  return logEnd(await gh(['api', `repos/${owner}/${name}/actions/jobs/${job}/logs`]));
}

// ---- its changes -----------------------------------------------------------------------------------------------------------

/** A PR's whole diff: out of its checkout here, from origin's own refs; with none, as GitHub gives it. */
export const prDiff = url => changesOf({ cwd: checkoutHere(parts(url)) }, 'pr', false, { pr: url });

const OID = /^[0-9a-f]{40}$/;

const ownLines = patch =>
  patch
    .split('\n')
    .filter(line => /^[+-]/.test(line))
    .join('\n');

/**
 * What changed on a PR between a commit you read and its head: only in files the PR itself changes, and of those only
 * the ones whose own change is another now — so a rebase on a base that moved shows what the author did, not the base.
 */
export async function sinceDiff(url, since) {
  if (!OID.test(since)) throw new Error('since which commit?');
  const whole = await prDiff(url);

  if (whole.error) return whole;
  const head = whole.pr.head || prStatus.get(url)?.refs?.headOid;

  if (since === head) return { ...whole, files: [], add: 0, del: 0, patch: '', since, head };
  const root = whole.pr.source === 'git' && whole.root;

  if (!root) return sinceGitHub(url, whole, since, head);

  if ((await gitOr(root, ['cat-file', '-e', `${since}^{commit}`], false)) === false) {
    const got = await gitOut(
      root,
      ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', since],
      GIT_NET,
    ).catch(() => null); // a commit GitHub let go of: said below

    if (got === null) return { ...whole, whole: true, since, head };
  }

  const was = await gitOr(root, ['merge-base', whole.pr.baseOid, since]);
  const now = await gitOr(root, ['merge-base', whole.pr.baseOid, head]);

  if (!was || !now) return { ...whole, whole: true, since, head };

  /** What the PR does to each file, as its lines alone: where they are moves with the base. Of one with no lines, a
   *  picture, what it is afterwards. */
  const own = async (from, to) => {
    const text = await gitOut(root, [
      '-c',
      'core.quotePath=false',
      'diff',
      '--no-renames',
      '--no-color',
      '--no-ext-diff',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      '--full-index',
      '-U0',
      from,
      to,
    ]);

    return new Map(
      splitPatch(text).map(file => [
        file.path,
        /^Binary files /m.test(file.text)
          ? /^index [0-9a-f]+\.\.([0-9a-f]+)/m.exec(file.text)?.[1]
          : ownLines(file.text),
      ]),
    );
  };

  const before = await own(was, since);
  const after = await own(now, head);
  const moved = [...new Set([...before.keys(), ...after.keys()])].filter(path => before.get(path) !== after.get(path));

  if (!moved.length) return { ...whole, files: [], add: 0, del: 0, patch: '', since, head, rebased: was !== now };
  const only = ['--', ...moved.map(path => `:(literal)${path}`)];
  const flags = ['--no-renames', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', '-U3'];
  const stat = parseNumstat(await gitOut(root, ['diff', '--numstat', '-z', '--no-renames', since, head, ...only]));
  const files = Object.entries(stat).map(([path, counts]) => ({ path, status: 'M', ...counts }));
  const drawn = await gitPatch(root, ['-c', 'core.quotePath=false', 'diff', ...flags, since, head, ...only]);
  const { patch, truncated, left } = capPatch(drawn.patch, drawn.left);

  return {
    ...whole,
    files,
    add: files.reduce((sum, file) => sum + file.add, 0),
    del: files.reduce((sum, file) => sum + file.del, 0),
    patch,
    truncated,
    left,
    since,
    head,
    rebased: was !== now,
  };
}

/** …with no checkout here: GitHub's own comparison of the two commits, in the PR's files. */
async function sinceGitHub(url, whole, since, head) {
  const { owner, name } = parts(url);

  if (!OID.test(head || '')) return { ...whole, whole: true, since };
  const compare = async (from, to) => JSON.parse(await gh(['api', `repos/${owner}/${name}/compare/${from}...${to}`]));

  let read;
  let before = [];

  try {
    read = await compare(since, head);
    // rewritten since: GitHub compares from where the two part, which is all the PR does. The old commit's side of it says
    // what it did already
    if (read.status === 'diverged') before = (await compare(head, since)).files || [];
  } catch {
    return { ...whole, whole: true, since, head }; // GitHub no longer has the old commit: all of it, and said so
  }

  const own = new Set(whole.files.map(file => file.path));
  const said = file => (file.patch ? ownLines(file.patch) : file.sha);
  const was = new Map(before.map(file => [file.filename, said(file)]));

  const files = (read.files || []).filter(
    file => own.has(file.filename) && !(was.has(file.filename) && was.get(file.filename) === said(file)),
  );

  const patch = files
    .map(file =>
      file.patch
        ? `diff --git a/${file.filename} b/${file.filename}\n--- a/${file.filename}\n+++ b/${file.filename}\n${file.patch}\n`
        : '',
    )
    .join('');

  return {
    ...whole,
    files: files.map(file => ({
      path: file.filename,
      status: 'M',
      ...patchStat(file.patch || ''),
      binary: !file.patch && !file.additions && !file.deletions,
    })),
    add: files.reduce((sum, file) => sum + file.additions, 0),
    del: files.reduce((sum, file) => sum + file.deletions, 0),
    patch,
    truncated: false,
    left: 0,
    since,
    head,
    rebased: read.status === 'diverged',
  };
}

/** The lines of a PR's diff that a remark is on, for its card: `where` a `path:line` of the new side. */
export function codeAt(patch, path, line) {
  const file = String(patch || '')
    .split(/^diff --git /m)
    .find(part => part.includes(`\n+++ b/${path}\n`));

  if (!file) return '';
  let at = 0;
  const seen = [];

  for (const text of file.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(text);

    if (hunk) {
      at = Number(hunk[1]) - 1;
      seen.length = 0;
      continue;
    }

    if (!at && !seen.length && !/^[ +]/.test(text)) continue;
    if (/^(?:---|\+\+\+) /.test(text)) continue;
    if (!text.startsWith('-')) at++;
    seen.push(text);
    if (at === line && !text.startsWith('-')) return seen.slice(-CODE_LINES).join('\n');
  }

  return '';
}
