// The three loops that review PRs (2026-12-14): one you name, a repo's, and those people send you on Slack. The same
// rounds, the same question, the same posting (review.mjs); what differs is where a PR comes from. What a round wrote is
// a question to you, or posted at once when the loop's `asks` lets the board post it alone (`postsAlone`); a post that
// fails is the question after all.
import { SCRATCH_DIR } from '../../env.mjs';
import { queuePr } from '../../prs/status.mjs';
import { checkoutHere } from './folder.mjs';
import { boardLoops } from '../engine.mjs';
import { deskHas } from './desk.mjs';
import { patchRun } from '../store.mjs';
import { addDrops, addItem, clearWork, goalOf, itemByKey, patchItem, queueRound, workDir } from './items.mjs';
import { asksOf, prParts, reviews } from './kinds.mjs';
import { ghJson, prItem, prSoon, repoPrs, sawOf, watchPr } from './prs.mjs';
import { firstTell, freshFiles, newsTell, postReview, reviewAsk, reviewNote, REVIEW_SCHEMA } from './review.mjs';
import { slackLook } from './slack.mjs';

/** The loop that reviews a PR already, but for `butId`: one chat a PR, whichever loop found it first. One that is off
 *  holds it only while it asks; the PRs place's own, while a round of it is at work or asks (desk.mjs). */
export const reviewerOf = (url, butId = '') =>
  boardLoops().find(
    loop =>
      loop.id !== butId &&
      reviews(loop) &&
      goalOf(loop.id).items.some(
        item => item.url === url && !item.left && item.state !== 'done' && (loop.on !== false || item.state === 'ask'),
      ),
  ) || deskHas(url);

/** What became of the last question, for the round after it. */
export const sinceTell = item => (item.data?.since ? `${item.data.since}\n\n` : '');

const tellOf = (item, why) => (why ? `${sinceTell(item)}${newsTell(item, why)}` : firstTell(item));

/** Whether the board posts a review of this event without asking: an approval only when you let it approve too. */
const postsAlone = (loop, event) => (event === 'APPROVE' ? asksOf(loop) === 'need' : asksOf(loop) !== 'post');

/**
 * What a round wrote, posted: on your word (`said`: what you dropped and reworded), or on the loop's own (`alone`, with
 * `found`, what the round said it found): what went, or null when the PR moved since and nothing did — the next round
 * checks the new commits. Throws what GitHub or the checks said.
 * @param {any} loop @param {any} item @param {{ points?: any[], body?: string | null }} said
 * @param {{ alone?: boolean, found?: string }} [how]
 */
async function post(loop, item, said, { alone = false, found = '' } = {}) {
  let posted;

  try {
    posted = await postReview(item, said);
  } catch (error) {
    // the PR moved between the round and the post: what it wrote is about code that is gone
    if (!/\bhead\b/i.test(error.message)) throw error;

    queueRound(
      loop.id,
      item,
      'answer',
      alone
        ? 'The PR moved before your review was posted, and nothing was. Check the new commits and write it again.'
        : `The user approved your review, but the PR has moved since and nothing was posted. Check the new commits and write it again.`,
      'The PR moved before it was posted. Checking the new commits first.',
    );

    return null;
  }

  if (posted.dropped.length) {
    addDrops(
      loop.id,
      posted.dropped.map(text => `${item.title}: ${text}`),
    );
  }

  item.data = { ...item.data, ci: false, since: postedTell(posted, alone) };
  queuePr(item.url, 0); // a word is on it now: whose move it is, asked at once

  if (posted.event === 'APPROVE') {
    clearWork(item);

    patchItem(loop.id, item, {
      state: 'done',
      said: alone ? 'Approved, as you let it. Merging is its author’s.' : 'Approved by you. Merging is its author’s.',
    });

    return posted;
  }

  const author = item.author || 'the author';

  patchItem(loop.id, item, {
    state: 'wait',
    said: alone
      ? `${found ? `${found.replace(/\.?$/, '.')} ` : ''}${posted.event ? 'Posted without asking' : 'Nothing to post'}. Waits for ${author}.`
      : posted.event
        ? `Posted. Waits for ${author}.`
        : `Nothing posted. Waits for ${author}.`,
  });

  return posted;
}

/** What became of a review, for the round after it. */
export function postedTell(posted, alone = false) {
  return [
    posted.url
      ? alone
        ? `Your last review was posted as you wrote it: ${posted.url}.`
        : `The user posted your last review: ${posted.url}.`
      : posted.event
        ? alone
          ? 'Your thread actions were done as you wrote them.'
          : 'The user had your thread actions done.'
        : alone
          ? 'Your last review said nothing, so nothing was posted.'
          : 'The user dropped all of your last review: nothing was posted.',
    posted.dropped.length ? `They dropped: ${posted.dropped.join(' | ')}.` : '',
    posted.edited.length ? `They changed: ${posted.edited.join(' | ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** An item's chat started over a PR taken up: its first round next in line. */
export function takePr(loop, url, fields = {}, said = 'Next in line.') {
  const item = addItem(loop.id, { ...prItem(url), ...fields });

  queueRound(loop.id, item, 'new', firstTell(item), said);
  return item;
}

/** @type {Pick<import('./engine.mjs').Kind, 'round' | 'land' | 'answer'> & { again: (item: any) => string }} */
export const rounds = {
  again: item => firstTell(item),

  async round(loop, goal, item) {
    const pr = prParts(item.url);
    const now = await prSoon(item.url);

    if (now?.missing) throw new Error('GitHub does not show this PR to you');
    if (now) patchItem(loop.id, item, { sub: now.title || item.sub, author: now.author || item.author });
    const moved = freshFiles(item);

    return {
      cwd: item.cwd || checkoutHere(pr) || SCRATCH_DIR,
      tell: [item.next?.tell || firstTell(item), moved].filter(Boolean).join('\n\n'),
      note: reviewNote(loop, goal, item),
      may: { code: true, web: true, docs: true, write: [workDir(item)] },
      schema: REVIEW_SCHEMA,
      effort: loop.args.effort,
      saw: sawOf(now),
    };
  },

  async land(loop, goal, item, answer, run) {
    item.data = { ...item.data, since: '', ci: answer.state === 'wait' };

    if (answer.state === 'ask' && answer.question) {
      const choices = (answer.choices || [])
        .slice(0, 4)
        .map((text, index) => ({ k: `c${index}`, t: String(text), main: !index }));

      return void patchItem(loop.id, item, {
        state: 'ask',
        said: String(answer.said),
        ask: { kind: 'plain', q: String(answer.question), choices },
      });
    }

    if (answer.state === 'post') {
      const { ask, error } = reviewAsk(item, answer) || {
        error: 'it said there is something to post, and wrote nothing',
      };

      if (error) throw new Error(error);

      if (!postsAlone(loop, ask.event)) {
        return void patchItem(loop.id, item, { state: 'ask', said: String(answer.said), ask });
      }

      try {
        const posted = await post(loop, item, {}, { alone: true, found: String(answer.said || '') });

        if (posted?.event) patchRun(run, { said: `${run.said} Posted without asking.`.trim() });
      } catch (error) {
        // posted nothing, or not all of it: yours to post again, as it would have asked
        patchItem(loop.id, item, { state: 'ask', said: `It could not post: ${error.message}`, ask });
      }

      return;
    }

    patchItem(loop.id, item, { state: 'wait', said: String(answer.said) });
  },

  async answer(loop, goal, item, said) {
    if (said.choice === 'no') {
      item.data = { ...item.data, since: 'The user held your last review back: nothing of it was posted.' };
      return void patchItem(loop.id, item, { state: 'wait', said: 'Held back by you. Nothing was posted.' });
    }

    if (said.choice !== 'post') throw new Error('not one of its answers');
    await post(loop, item, said);
  },
};

const watch = (loop, goal, now) => {
  for (const item of goal.items) if (item.url) watchPr(loop, item, tellOf, now);
};

/** One PR you name. */
export const onePr = {
  ...rounds,

  watch(loop, goal, now) {
    if (!goal.items.length) takePr(loop, loop.args.url);
    watch(loop, goal, now);
  },
};

/** PRs found, taken up: a draft waits till it is up for review, one known already is as it was, another loop's is its. */
function takeFound(loop, found) {
  let count = 0;

  for (const pr of found) {
    const url = prParts(pr.url)?.url;

    if (!url || itemByKey(loop.id, url) || reviewerOf(url, loop.id)) continue;
    const fields = { sub: pr.title || '', author: pr.author?.login || '' };

    if (pr.isDraft) {
      addItem(loop.id, { ...prItem(url), ...fields, state: 'off', said: 'A draft. Starts when it’s up for review.' });
    } else takePr(loop, url, fields);

    count++;
  }

  return count ? `${count} new PR${count === 1 ? '' : 's'}.` : 'No new PR.';
}

/** Every open PR of a repo, but yours. */
export const repoPrsKind = {
  ...rounds,
  watch,
  look: async loop => takeFound(loop, await repoPrs(loop.args.repo)),
};

const FOUND_SCHEMA = {
  type: 'object',
  properties: {
    prs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'https://github.com/<owner>/<repo>/pull/<number>' },
          from: { type: 'string', description: 'Who sent it, by first name' },
          at: { type: 'string', description: 'The message’s ts' },
        },
        required: ['url', 'from'],
      },
    },
  },
  required: ['prs'],
};

/** The PRs people send you on Slack. */
export const slackPrs = {
  ...rounds,
  watch,

  async look(loop, goal) {
    const { prs } = await slackLook(loop, goal, {
      schema: FOUND_SCHEMA,
      ask: 'List every link to a GitHub pull request in those messages, each once, with who sent it. A thread’s replies count only where the message itself is new.',
    });

    const found = [];

    for (const one of prs || []) {
      const pr = prParts(one.url);

      if (!pr || itemByKey(loop.id, pr.url) || found.some(had => had.url === pr.url)) continue;

      try {
        const info = await ghJson(['pr', 'view', pr.url, '--json', 'url,title,isDraft,state,author']);
        const me = (await ghJson(['api', 'graphql', '-f', 'query={viewer { login }}'])).data?.viewer?.login;

        if (info.state !== 'OPEN' || info.author?.login === me) continue; // over already, or your own
        found.push({ ...info, url: pr.url });
      } catch (error) {
        addItem(loop.id, {
          ...prItem(pr.url),
          state: 'off',
          said: `Sent by ${one.from}, but GitHub does not show it: ${error.message}`,
        });
      }
    }

    return takeFound(loop, found);
  },
};
