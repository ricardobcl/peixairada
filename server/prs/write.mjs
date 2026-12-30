// What the PRs place does on GitHub (2026-12-22), each on a press of yours: approve, answer a comment, run failed checks
// again, merge, post Claude's review, push its fix. Three of them — an approval, Claude's review, its fix — also go on a
// standing yes of yours, out of the outbox (loops/outbox.mjs). The rules are the same for all of them:
//   · GitHub is asked first, and a PR that moved since it was drawn is refused (`moved`, by whom): what you read is gone.
//   · One at a time for a PR, once a press. What GitHub says no to is said in its own words.
//   · A merge goes only where GitHub itself would let anyone's go: a rule of the repo is never passed by an admin's right,
//     which its API would do without a word. A branch kept for signed commits is not merged into from here at all.
// A merge is only ever pressed. No loop's round calls this: a round that would reach the board is refused (lib/loopgate/).
import { answerItem } from '../loops/goals/engine.mjs';
import { patchItem } from '../loops/goals/items.mjs';
import { unsigned } from '../loops/goals/review.mjs';
import { claudeLetGo, claudeWaits } from '../loops/goals/desk.mjs';
import { deskSoon } from './desk.mjs';
import { ghQuery, ghSend } from './gh.mjs';
import { checksOf, mergeWhy, methodOf, parts, pusherOf, signedOnly } from './look.mjs';
import { prStatus, queuePr } from './status.mjs';
import { PR_MORE } from './turn.mjs';

const OID = /^[0-9a-f]{40}$/;
const BODY_MAX = 60_000;
const UNKNOWN_TRIES = 3; // GitHub works out whether a PR can merge when it is asked
const UNKNOWN_MS = Number(process.env.PR_MERGE_ASK_MS || 1500);

const FRESH =
  'state isDraft headRefOid baseRefName canBeRebased author { login } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }' +
  ' repository { rebaseMergeAllowed squashMergeAllowed mergeCommitAllowed }' +
  ' pushes: timelineItems(last: 1, itemTypes: [PULL_REQUEST_COMMIT, HEAD_REF_FORCE_PUSHED_EVENT]) { nodes { __typename' +
  ' ... on HeadRefForcePushedEvent { actor { login } } ... on PullRequestCommit { commit { author { user { login } } } } } }' +
  ' head: commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { nodes { __typename' +
  ' ... on CheckRun { databaseId name status conclusion detailsUrl checkSuite { workflowRun { databaseId } } }' +
  ' ... on StatusContext { context state targetUrl } } } } } } }';

const at = new Set(); // a PR something is being done to

/** A refusal the page says its own way: `moved`, and who pushed. */
const refuse = (message, more = {}) => Object.assign(new Error(message), { refused: true, ...more });

/** No commit of the board's goes on a branch that is someone else's, whoever pressed or said Always. */
export const notYours = author =>
  refuse(`This PR is ${author || 'someone else'}’s: Claude fixes yours alone. Answer it, or have it reviewed.`);

/** One thing done to a PR at a time; its row read again after, whatever came of it. */
async function once(url, work) {
  if (at.has(url)) throw refuse('The board is at it already.');
  at.add(url);

  try {
    return await work();
  } finally {
    at.delete(url);
    queuePr(url, 0);
    deskSoon();
  }
}

/** The PR as GitHub has it this moment; refused when it is over, or its head is not the one you saw. */
async function fresh(url, head) {
  if (!OID.test(String(head))) throw refuse('Which commit did you see? Open the PR again.');
  const { owner, name, number } = parts(url);

  const data = await ghQuery(
    `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { ${FRESH}${PR_MORE} } } }`,
    { owner, name, number },
  );

  const pr = data.repository?.pullRequest;

  if (!pr) throw refuse('GitHub does not show this PR to you.');

  if (pr.state !== 'OPEN') {
    throw refuse(pr.state === 'MERGED' ? 'It is merged already.' : 'It was closed.', { over: true });
  }

  if (pr.headRefOid !== head) {
    const by = pusherOf(pr);

    throw refuse(`${by} pushed while you were reading, so nothing was sent.`, { moved: true, by });
  }

  return pr;
}

const textOf = body => {
  const text = unsigned(body);

  if (!text) throw refuse('Write something first.');
  if (text.length > BODY_MAX) throw refuse('It is too long for one comment on GitHub.');
  return text;
};

const under = url => {
  const { owner, name, number } = parts(url);

  return { repo: `repos/${owner}/${name}`, number };
};

export const approve = (url, head) =>
  once(url, async () => {
    await fresh(url, head);
    const { repo, number } = under(url);

    await ghSend('POST', `${repo}/pulls/${number}/reviews`, { commit_id: head, event: 'APPROVE' });
    claudeLetGo(url, 'You approved it yourself.');
    return {};
  });

/** An answer sent: under the comment `to` on the code, or under the PR. */
async function sendAnswer(url, to, text) {
  const { repo, number } = under(url);

  if (to == null) return ghSend('POST', `${repo}/issues/${number}/comments`, { body: text });
  if (!Number.isSafeInteger(to) || to < 1) throw refuse('Which comment?');
  return ghSend('POST', `${repo}/pulls/${number}/comments/${to}/replies`, { body: text });
}

export const answer = (url, head, to, body) =>
  once(url, async () => {
    const text = textOf(body);

    await fresh(url, head);
    const { html_url: at = null } = await sendAnswer(url, to, text);

    return { url: at };
  });

/** The failed jobs run again, in every run of GitHub Actions' that has one. */
export const rerun = (url, head) =>
  once(url, async () => {
    const failed = checksOf(await fresh(url, head)).filter(check => check.s === 'fail');
    const runs = [...new Set(failed.map(check => check.run).filter(Boolean))];

    if (!failed.length) throw refuse('No check fails now.');
    if (!runs.length) throw refuse('Its failing check is not GitHub Actions’: run it again on its own page.');

    for (const run of runs) await ghSend('POST', `${under(url).repo}/actions/runs/${run}/rerun-failed-jobs`);
    return { runs: runs.length };
  });

/** Merged, by the method the button said: refused when that is not how it would go any more. */
export const merge = (url, head, method) =>
  once(url, async () => {
    let pr = await fresh(url, head);

    for (let tries = 1; pr.mergeStateStatus === 'UNKNOWN' && tries < UNKNOWN_TRIES; tries++) {
      await new Promise(resolve => setTimeout(resolve, UNKNOWN_MS));
      pr = await fresh(url, head);
    }

    const why = mergeWhy(pr) || (await signedOnly(url, pr.baseRefName));

    if (why) throw refuse(why);
    if (methodOf(pr) !== method) throw refuse('How the repo merges changed: look at it again.');
    const { repo, number } = under(url);

    await ghSend('PUT', `${repo}/pulls/${number}/merge`, { sha: head, merge_method: method });
    claudeLetGo(url, 'Merged.');
    return { base: pr.baseRefName };
  });

/** Claude's review posted as you left it: `points` what you dropped or reworded, `event` your verdict. `alone`: out of
 *  the outbox, as Claude wrote it. */
export const postClaude = (url, { head, event, points, body }, alone = false) =>
  once(url, async () => {
    const [loop, item] = claudeWaits(url);

    if (item.ask.kind !== 'review') throw refuse('Claude has no review waiting on this PR.');

    if (!/^(?:APPROVE|COMMENT|REQUEST_CHANGES)$/.test(event)) {
      throw refuse('As a comment, changes asked, or an approval?');
    }

    const pr = await fresh(url, head);

    if (item.saw?.head && item.saw.head !== pr.headRefOid) {
      throw refuse('It changed after Claude read it, so nothing was posted. Have Claude review what changed.', {
        moved: true,
      });
    }

    await answerItem(loop, item, { choice: 'post', event, points, body }, { alone });
    return {};
  });

/** Claude's fix pushed, then its answers sent; one that did not go stays, with the rest, to be sent again. */
export const pushClaude = (url, { head, answers }, alone = false) =>
  once(url, async () => {
    const [loop, item] = claudeWaits(url);
    const { kind } = item.ask;

    if (kind !== 'push' && kind !== 'answers') throw refuse('Claude has no fix waiting on this PR.');
    await fresh(url, head);
    const { facts } = prStatus.get(url) || {};

    if (kind === 'push' && facts && !facts.mine) throw notYours(facts.author);
    const said = new Map((Array.isArray(answers) ? answers : []).map(one => [String(one?.id), one]));

    const left = (item.ask.answers || [])
      .filter(one => !said.get(one.id)?.drop)
      .map(one => ({ ...one, text: textOf(said.get(one.id)?.text ?? one.text) }));

    if (kind === 'push') await answerItem(loop, item, { choice: 'push' }, { alone });
    let sent = 0;

    try {
      for (const one of left) {
        await sendAnswer(url, one.to, one.text);
        sent++;
      }
    } catch (error) {
      patchItem(loop.id, item, {
        state: 'ask',
        said: kind === 'push' ? 'Pushed. Its answers are not all sent.' : 'Not all sent.',
        ask: { kind: 'answers', q: '', points: [], choices: [], answers: left.slice(sent) },
      });

      throw refuse(
        `${kind === 'push' ? 'Pushed, but the' : 'The'} answer to ${left[sent].by} did not go: ${error.message}`,
      );
    }

    if (kind === 'answers') patchItem(loop.id, item, { state: 'wait', said: 'Sent.' });
    return { pushed: kind === 'push', sent };
  });
