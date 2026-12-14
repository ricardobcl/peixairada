// A review chased (2026-12-14): a small claude writes two short messages, you see them first, and the board sends them
// as you approved them — the first at once, the second again every while — until the review lands.
import { SCRATCH_DIR } from '../../env.mjs';
import { holdOf } from '../engine.mjs';
import { addItem, patchItem, queueRound } from './items.mjs';
import { whoWords } from './kinds.mjs';
import { prItem, prNow } from './prs.mjs';
import { roundNote } from './review.mjs';
import { sendSlack } from './slack.mjs';

const WORDS_SCHEMA = {
  type: 'object',
  properties: {
    first: { type: 'string', description: 'The first message' },
    again: { type: 'string', description: 'The one sent each time after, shorter' },
    said: { type: 'string', description: 'One short sentence for the user: what you wrote' },
  },
  required: ['first', 'again', 'said'],
};

const sending = new Set();

const tellOf = item =>
  `Write the two messages that ask for a review of ${item.url}${item.sub ? ` (“${item.sub}”)` : ''}.`;

const everyWords = every => (every === 60 ? 'hour' : every % 60 ? `${every} min` : `${every / 60} hours`);

/** Whether the review it waits for is in: a verdict, or a word, that was not there when it began. */
const reviewed = (pr, saw) => {
  const heard = String(pr.key || '').split('|')[1] || '';

  return (
    (/^(?:approved|changes)$/.test(pr.decision || '') && pr.decision !== saw.decision) || (heard && heard !== saw.heard)
  );
};

const sawNow = pr => ({ decision: pr?.decision || null, heard: String(pr?.key || '').split('|')[1] || '' });

async function ping(loop, item, which) {
  const { most, every } = loop.args;
  const sent = (item.data?.sent || 0) + 1;

  for (const who of loop.args.who) await sendSlack(who.id, item.data[which]);

  item.data = { ...item.data, sent, nextAt: Date.now() + every * 60_000 };

  patchItem(loop.id, item, {
    state: 'wait',
    said: `Ping ${sent} of ${most} sent to ${whoWords(loop.args.who)}.${sent < most ? ` Again in ${every === 60 ? 'an hour' : everyWords(every)} unless it’s reviewed.` : ''}`,
  });
}

/** @type {import('./engine.mjs').Kind & { again: (item: any) => string }} */
export const chase = {
  again: tellOf,

  watch(loop, goal, now) {
    const item = goal.items[0];

    if (!item) {
      const made = addItem(loop.id, prItem(loop.args.url));

      return void queueRound(loop.id, made, 'new', tellOf(made), 'Writing the message.');
    }

    if (item.state === 'done' || item.state === 'off') return;
    const pr = prNow(item.url);

    if (!pr || pr.missing) return;
    if (pr.title && pr.title !== item.sub) patchItem(loop.id, item, { sub: pr.title });
    if (!item.saw) item.saw = sawNow(pr);

    if (pr.state === 'merged' || pr.state === 'closed' || reviewed(pr, item.saw)) {
      if (item.state === 'work' && item.run) return;

      return void patchItem(loop.id, item, {
        state: 'done',
        said:
          pr.state === 'merged' || pr.state === 'closed'
            ? `${pr.state === 'merged' ? 'Merged' : 'Closed'}.`
            : `Reviewed${item.data?.sent ? `, after ${item.data.sent} ping${item.data.sent === 1 ? '' : 's'}` : ''}.`,
      });
    }

    if (item.state !== 'wait' || !item.data?.sent || now < item.data.nextAt || sending.has(item.id)) return;

    if (item.data.sent >= loop.args.most) {
      return void patchItem(loop.id, item, {
        state: 'done',
        said: `${item.data.sent} pings and no review. It stops here.`,
      });
    }

    if (holdOf(loop, now) || [0, 6].includes(new Date(now).getDay())) return; // nobody is pinged in your quiet hours, nor at the weekend
    sending.add(item.id);

    ping(loop, item, 'again')
      .catch(error => {
        item.data.nextAt = now + 15 * 60_000;
        patchItem(loop.id, item, { said: `${error.message}. Tried again in a quarter of an hour.` });
      })
      .finally(() => sending.delete(item.id));
  },

  async round(loop, goal, item) {
    return {
      cwd: SCRATCH_DIR,
      tell: item.next?.tell || tellOf(item),
      note: roundNote(
        loop,
        goal,
        `You write for the user, to ${whoWords(loop.args.who)} on Slack: they would like a review of their PR. Go by the user's own instructions for Slack messages. One or two short lines each, friendly, with the PR's address, no pressure and no apology. The second is what they read an hour later when nothing came of the first.`,
      ),
      may: {},
      schema: WORDS_SCHEMA,
      model: 'haiku',
      effort: 'low',
      saw: item.saw || sawNow(prNow(item.url)),
    };
  },

  land(loop, goal, item, answer) {
    const who = whoWords(loop.args.who);

    patchItem(loop.id, item, {
      state: 'ask',
      said: String(answer.said),
      ask: {
        kind: 'send',
        q: `Send this to ${who}, then every ${everyWords(loop.args.every)} until it’s reviewed?`,
        points: [
          { id: 'first', where: 'now', text: String(answer.first), edit: true },
          {
            id: 'again',
            where: `after that, ${loop.args.most - 1} times at most`,
            text: String(answer.again),
            edit: true,
          },
        ],
        choices: [
          { k: 'send', t: 'Send it', main: true },
          { k: 'leave', t: 'Leave it' },
        ],
      },
    });
  },

  async answer(loop, goal, item, { choice, points }) {
    if (choice !== 'send') throw new Error('not one of its answers');

    const textOf = id =>
      points.find(point => point.id === id)?.text?.trim() || item.ask.points.find(point => point.id === id).text;

    item.data = { ...item.data, first: textOf('first'), again: textOf('again') };
    await ping(loop, item, 'first');
  },
};
