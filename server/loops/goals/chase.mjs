// A review chased (2026-12-14): a small claude writes two short messages, you see them first, and the board sends them
// as you approved them — the first at once, the second again every while — until the review lands.
import { SCRATCH_DIR } from '../../env.mjs';
import { holdOf, loopById } from '../engine.mjs';
import { saveStore } from '../store.mjs';
import { alertAsk } from './engine.mjs';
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

const againWords = every => (every === 60 ? 'an hour' : everyWords(every));

/** The two messages as a question: both before the first goes, the second alone once its nudges fail. */
const sendAsk = (loop, asked, texts) => ({
  kind: 'send',
  q: asked,
  points: [
    ...('first' in texts ? [{ id: 'first', where: 'now', text: texts.first, edit: true }] : []),
    {
      id: 'again',
      where: 'first' in texts ? `after that, ${loop.args.most - 1} times at most` : 'now, and each time after',
      text: texts.again,
      edit: true,
    },
  ],
  choices: [
    { k: 'send', t: 'Send it', main: true },
    { k: 'leave', t: 'Leave it' },
  ],
});

/**
 * One ping, to each person once: who is being sent it is written down before their message goes (`told`), so that no
 * second press, no later try and no restart sends it to them again. One whose answer never came may have gone, and counts
 * as sent. It is a ping once anybody may have it; when nobody has, it throws and is none.
 */
async function ping(loop, item, which) {
  const { most, every, who } = loop.args;
  const missed = [];

  item.data = { ...item.data, told: { ...item.data.told } };
  const { told } = item.data;

  for (const one of who) {
    if (told[one.id]) continue;
    if (which === 'again' && !loopById(loop.id)?.on) return; // switched off or deleted since the one before: gone on with if it is on again
    told[one.id] = 'maybe';
    saveStore(true);

    try {
      await sendSlack(one.id, item.data[which]);
      told[one.id] = 'sent';
    } catch (error) {
      if (error.maybe) continue;
      delete told[one.id];
      missed.push({ name: whoWords([one]), why: error.why || error.message, error });
    }
  }

  const had = how => who.filter(one => told[one.id] === how);

  if (!Object.keys(told).length) throw missed[0].error;
  const sent = (item.data.sent || 0) + 1;

  item.data = { ...item.data, sent, told: undefined, failed: 0, nextAt: Date.now() + every * 60_000 };

  patchItem(loop.id, item, {
    state: 'wait',
    said: [
      `Ping ${sent} of ${most}${had('sent').length ? ` sent to ${whoWords(had('sent'))}` : ''}.`,
      had('maybe').length && `To ${whoWords(had('maybe'))} it may have gone: look in Slack.`,
      ...missed.map(({ name, why }) => `Not to ${name}: ${why}.`),
      sent < most && `Again in ${againWords(every)} unless it’s reviewed.`,
    ]
      .filter(Boolean)
      .join(' '),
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

    if (!loop.on || item.state !== 'wait' || !item.data?.sent || now < item.data.nextAt || sending.has(item.id)) return;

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
        const failed = (item.data.failed || 0) + 1;

        item.data = { ...item.data, failed, nextAt: now + 15 * 60_000 };

        if (failed < 2) {
          return void patchItem(loop.id, item, { said: `${error.message}. Tried again in a quarter of an hour.` });
        }

        patchItem(loop.id, item, {
          state: 'ask',
          said: `${error.message}, twice in a row.`,
          ask: sendAsk(loop, `Send this to ${whoWords(loop.args.who)} again?`, { again: item.data.again }),
        });

        alertAsk(loop, goal, item);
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
      ask: sendAsk(loop, `Send this to ${who}, then every ${everyWords(loop.args.every)} until it’s reviewed?`, {
        first: String(answer.first),
        again: String(answer.again),
      }),
    });
  },

  async answer(loop, goal, item, { choice, points }) {
    if (choice !== 'send') throw new Error('not one of its answers');

    const { points: had } = item.ask;

    for (const { id, text } of had) {
      item.data = { ...item.data, [id]: points.find(point => point.id === id)?.text?.trim() || text };
    }

    await ping(loop, item, had[0].id);
  },
};
