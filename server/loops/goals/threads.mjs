// What people ask you on Slack (2026-12-14): each question found by a small claude's look, looked into by a round that
// reads its thread, the code and the docs, and answered by you — with the draft as you left it.
import { SCRATCH_DIR } from '../../env.mjs';
import { addItem, itemByKey, patchItem, queueRound, workDir } from './items.mjs';
import { roundNote } from './review.mjs';
import { sendReply, slackLook } from './slack.mjs';

const ASKED_SCHEMA = {
  type: 'object',
  properties: {
    asked: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          channel_id: { type: 'string' },
          ts: { type: 'string', description: 'The message’s own ts' },
          thread_ts: { type: 'string', description: 'The thread it is in, when it is in one' },
          from: { type: 'string', description: 'Who asks, by first name' },
          title: { type: 'string', description: 'What is asked, in under eight words' },
          text: { type: 'string', description: 'The message, as written' },
          link: { type: 'string', description: 'Its link, when there is one' },
        },
        required: ['channel_id', 'ts', 'from', 'title', 'text'],
      },
    },
  },
  required: ['asked'],
};

const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    state: {
      type: 'string',
      enum: ['send', 'nothing', 'ask'],
      description:
        'send: a reply is drafted. nothing: it needs no answer of the user’s, or has one. ask: a question only the user can answer first',
    },
    said: { type: 'string', description: 'One or two short sentences under 160 characters: what you found' },
    reply: { type: 'string', description: 'For send: the reply, exactly as it would be sent' },
    report: { type: 'string', description: 'What you looked at and how sure you are. Markdown, short' },
    question: { type: 'string', description: 'For ask: the question, whole in itself' },
    choices: { type: 'array', items: { type: 'string' }, description: 'For ask: two to four short answers' },
    notes: {
      type: 'array',
      items: { type: 'string' },
      description: 'What every later round should know, when the user told you a rule',
    },
  },
  required: ['state', 'said'],
};

const tellOf = item =>
  `${item.data.from} wrote to the user on Slack (channel_id ${item.data.channel}, message ${item.data.ts}${item.data.thread ? `, in the thread ${item.data.thread}` : ''}):\n\n${item.data.text}\n\nRead its thread, look into it, and draft the user's reply.`;

/** @type {import('./engine.mjs').Kind & { again: (item: any) => string }} */
export const threads = {
  again: tellOf,

  async look(loop, goal) {
    const { asked } = await slackLook(loop, goal, {
      schema: ASKED_SCHEMA,
      ask: 'List those that ask the user something, or wait on an answer or an action of theirs, and have none yet. Not what is only news, nor what is asked of someone else.',
    });

    const ids = new Set(loop.args.who.map(one => one.id));
    const direct = new Set(loop.args.who.filter(one => one.kind === 'person').map(one => one.id));
    let count = 0;

    for (const one of asked || []) {
      const channel = String(one.channel_id);
      const ts = String(one.ts);

      if (!ids.has(channel) || !/^\d+\.\d+$/.test(ts) || itemByKey(loop.id, `${channel}:${ts}`)) continue;

      const item = addItem(loop.id, {
        key: `${channel}:${ts}`,
        title: String(one.title).slice(0, 80),
        sub: `from ${one.from}`,
        url: /^https:\/\/[\w.-]+\.slack\.com\//.test(one.link || '') ? one.link : undefined,
        data: {
          channel,
          ts,
          // a channel's answer goes in the message's thread; a direct message's beside it, unless it is in one
          thread: /^\d+\.\d+$/.test(one.thread_ts || '') ? one.thread_ts : direct.has(channel) ? null : ts,
          from: String(one.from).slice(0, 60),
          text: String(one.text).slice(0, 6000),
        },
      });

      queueRound(loop.id, item, 'new', tellOf(item), 'Next in line.');
      count++;
    }

    return count ? `${count} new question${count === 1 ? '' : 's'}.` : 'Nobody asked anything new.';
  },

  async round(loop, goal, item) {
    return {
      cwd: item.cwd || loop.cwd || SCRATCH_DIR,
      tell: item.next?.tell || tellOf(item),
      note: roundNote(
        loop,
        goal,
        `Your goal: what ${item.data.from} asks the user on Slack, looked into and answered. You draft, the user sends. Write the reply in the user's own voice, as their instructions for Slack messages say, and only what you checked: what you could not find out, the reply says so or you ask the user.`,
      ),
      may: { code: true, web: true, docs: true, slack: loop.args.who.map(one => one.id), write: [workDir(item)] },
      schema: DRAFT_SCHEMA,
    };
  },

  land(loop, goal, item, answer) {
    if (answer.state === 'ask' && answer.question) {
      const choices = (answer.choices || [])
        .slice(0, 4)
        .map((text, index) => ({ k: `c${index}`, t: String(text), main: !index }));

      return void patchItem(loop.id, item, {
        state: 'ask',
        said: String(answer.said),
        ask: { kind: 'plain', q: String(answer.question), more: answer.report, choices },
      });
    }

    if (answer.state === 'nothing' || !answer.reply) {
      return void patchItem(loop.id, item, { state: 'done', said: String(answer.said) });
    }

    patchItem(loop.id, item, {
      state: 'ask',
      said: String(answer.said),
      ask: {
        kind: 'send',
        q: `Send this to ${item.data.from}?`,
        points: [
          {
            id: 'reply',
            where: item.data.thread ? 'in the thread' : 'as a message',
            text: String(answer.reply),
            edit: true,
          },
        ],
        more: answer.report ? String(answer.report) : '',
        choices: [
          { k: 'send', t: 'Send it', main: true },
          { k: 'leave', t: 'Leave it' },
        ],
      },
    });
  },

  async answer(loop, goal, item, { choice, points }) {
    if (choice !== 'send') throw new Error('not one of its answers');
    const text = points.find(point => point.id === 'reply')?.text?.trim() || item.ask.points[0].text;
    const sent = await sendReply(loop, item, { to: item.data.channel, text, thread: item.data.thread });

    if (!sent) return; // it may have gone: asked anew

    patchItem(loop.id, item, {
      state: 'done',
      said: 'Answered by you.',
      ...(/^https:\/\/[\w.-]+\.slack\.com\//.test(sent.link || '') && { url: sent.link }),
    });
  },
};
