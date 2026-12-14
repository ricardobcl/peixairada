// An error channel, read once a day (2026-12-14): one round reads what is new, groups what repeats, finds each in the
// code and says what to fix first. The errors are the loop's items, and stay: what you ignored is not raised again, and
// what was known yesterday is counted against yesterday.
import { randomUUID } from 'node:crypto';
import { SCRATCH_DIR } from '../../env.mjs';
import { placeholder } from '../../links.mjs';
import { sessions, titles } from '../../state.mjs';
import { spawnTerm } from '../../terminals/spawn.mjs';
import { addItem, addNotes, itemByKey, patchItem, queueRound, workDir } from './items.mjs';
import { whoWords } from './kinds.mjs';
import { roundNote } from './review.mjs';
import { checkouts } from './folder.mjs';
import { callOnce } from './slack.mjs';

const READ = 'read'; // the item that is the day's read itself
const REPOS_MAX = 400;

const READ_SCHEMA = {
  type: 'object',
  properties: {
    said: {
      type: 'string',
      description: 'One short sentence: how many messages, how many different errors, how many worth fixing',
    },
    errors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: 'A short slug for this error, the same every day; one already known keeps its own',
          },
          title: { type: 'string', description: 'The error in under eight plain words' },
          count: { type: 'number', description: 'How many times since the last read' },
          repo: { type: 'string', description: 'The repo it comes from, as the list names it, when there is a list' },
          where: { type: 'string', description: 'path:line in the code where it comes from, when found' },
          said: { type: 'string', description: 'One or two sentences: since when, the likely cause, who it hurts' },
          size: { type: 'string', enum: ['small', 'medium', 'large'], description: 'How big the fix is' },
          raise: { type: 'boolean', description: 'Whether it is worth the user’s decision today' },
        },
        required: ['key', 'title', 'count', 'said', 'raise'],
      },
      description: 'Most worth fixing first',
    },
    trouble: { type: 'string', description: 'Only when Slack could not be read: what went wrong' },
    notes: { type: 'array', items: { type: 'string' } },
  },
  required: ['said', 'errors'],
};

const TICKET_SCHEMA = {
  type: 'object',
  properties: {
    said: { type: 'string', description: 'One short sentence for the user' },
    project: { type: 'string', description: 'The Jira project’s key' },
    type: { type: 'string', description: 'The issue type’s name, as the project has it' },
    summary: { type: 'string' },
    description: { type: 'string', description: 'Markdown' },
    notes: { type: 'array', items: { type: 'string' } },
  },
  required: ['said', 'project', 'type', 'summary', 'description'],
};

const timesWords = count => (count === 1 ? 'once' : `${count} times`);

const knownWords = goal =>
  goal.items
    .filter(item => item.key !== READ)
    .map(
      item =>
        `- ${item.key}: ${item.title} (${timesWords(item.data?.count || 0)} last time${item.left ? ', the user ignores it: raise it only if it is far worse than that' : item.state === 'done' ? `, ${item.said}` : ''})`,
    )
    .join('\n');

/** Your repos, for a loop that names none: a channel carries many services' errors. */
const reposTell = () =>
  `\n\nThe errors may come from any of the user’s repos. Their checkouts here:\n${[...checkouts()]
    .slice(0, REPOS_MAX)
    .map(([name, cwd]) => `- ${name}: ${cwd}`)
    .join('\n')}`;

/** @type {import('./engine.mjs').Kind & { again: (item: any) => string }} */
export const errors = {
  again: () => 'Read what is new in the channel.',

  async look(loop, goal) {
    const since =
      Math.floor(Date.parse(goal.items.find(item => item.key === READ)?.data?.readAt || 0) / 1000) ||
      Math.floor(Date.now() / 1000) - 86_400;

    const who = whoWords(loop.args.who);

    const item = itemByKey(loop.id, READ) || addItem(loop.id, { key: READ, title: `Reading ${who}`, data: {} });

    if (item.state === 'work') return 'The last read is still at work.';
    item.data = { ...item.data, since, began: new Date().toISOString() };

    queueRound(
      loop.id,
      item,
      'new',
      `Read the messages in ${who} (channel_id ${loop.args.who[0].id}) since ${since}, the \`oldest\` of slack_read_channel, all pages of them.\n\nErrors known already:\n${knownWords(goal) || 'none'}${loop.cwd ? '' : reposTell()}`,
      'Next in line.',
    );

    return 'A read began.';
  },

  async round(loop, goal, item) {
    const ticket = item.key !== READ;

    return {
      session: !ticket && item.next?.why === 'new' ? null : undefined, // a chat a day: what it must know is in its words
      cwd: item.data?.cwd || loop.cwd || SCRATCH_DIR,
      tell: item.next?.tell || errors.again(item),
      note: roundNote(
        loop,
        goal,
        ticket
          ? `You write a Jira ticket for an error the user wants fixed. Find the project this repo's tickets go to and what its types are called. Say what happens, how often, where it comes from in the code and what the fix likely is. The user sees it before it is made.`
          : `Your goal: what is new in ${whoWords(loop.args.who)}, and what of it the user should fix first. Group what repeats: one error is one item however many times it came. Find where each comes from in the code${loop.cwd ? ' here' : ', in whichever repo it is'}. Rank by how often, how new and how small the fix. Raise only what is worth a decision today, rarely more than three. You read: no fix is started, nothing is answered in the channel.`,
      ),
      may: { code: true, docs: true, slack: loop.args.who.map(one => one.id), write: [workDir(item)] },
      schema: ticket ? TICKET_SCHEMA : READ_SCHEMA,
    };
  },

  land(loop, goal, item, answer) {
    if (item.key !== READ) {
      return void patchItem(loop.id, item, {
        state: 'ask',
        said: String(answer.said),
        ask: {
          kind: 'ticket',
          q: `Make this ${answer.type} in ${answer.project}?`,
          send: { projectKey: String(answer.project), issueTypeName: String(answer.type) },
          points: [
            { id: 'summary', where: 'title', text: String(answer.summary), edit: true },
            { id: 'description', where: 'description', text: String(answer.description), edit: true },
          ],
          choices: [
            { k: 'make', t: 'Make it', main: true },
            { k: 'no', t: 'Not now' },
          ],
        },
      });
    }

    if (answer.trouble) throw new Error(`Slack was not read: ${answer.trouble}`);

    for (const one of (answer.errors || []).slice(0, 40)) {
      const key = `e:${String(one.key)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 60)}`;

      const known = itemByKey(loop.id, key);
      const was = known?.data?.count;
      const count = Math.max(0, Math.round(Number(one.count) || 0));
      const sub = `${timesWords(count)}${was != null && was !== count ? `, was ${was}` : known ? '' : ', new'}`;

      const cwd =
        loop.cwd ||
        checkouts().get(
          String(one.repo || '')
            .split('/')
            .at(-1),
        );

      const where = one.where && (loop.cwd || !one.repo ? one.where : `${one.repo}/${one.where}`);

      const said = [where && `\`${where}\``, String(one.said), one.size && `A ${one.size} fix.`]
        .filter(Boolean)
        .join(' · ');

      const error = known || addItem(loop.id, { key, title: String(one.title).slice(0, 90), state: 'off', data: {} });

      error.data = { ...error.data, count, where: where || '', cwd, said: String(one.said) };
      if (error.state === 'work' || error.state === 'ask') continue; // your word on it is out, or it is being carried out
      const raise = one.raise && (!error.left || count > 5 * Math.max(1, was || 0));

      if (!raise) {
        patchItem(loop.id, error, {
          sub,
          ...(error.state === 'done'
            ? {}
            : { state: 'off', said: error.left ? 'You ignore it, so it isn’t raised.' : said }),
        });

        continue;
      }

      patchItem(loop.id, error, {
        sub,
        left: false,
        state: 'ask',
        said,
        ask: {
          kind: 'error',
          q: 'Fix this one?',
          choices: [
            ...(cwd ? [{ k: 'fix', t: 'Start a fix', main: true }] : []), // none without its code here
            { k: 'ticket', t: 'Make a ticket', main: !cwd },
            { k: 'ignore', t: 'Ignore it' },
          ],
        },
      });
    }

    item.data = { ...item.data, readAt: item.data.began };
    patchItem(loop.id, item, { state: 'done', said: String(answer.said) });
  },

  async answer(loop, goal, item, { choice, points }) {
    const about = `${item.title} (${item.sub}). ${item.data?.where ? `It seems to come from ${item.data.where}. ` : ''}${item.data?.said || ''}`;

    if (choice === 'ignore') {
      addNotes(loop.id, [`“${item.title}” is ignored by the user.`]);
      return void patchItem(loop.id, item, { state: 'off', left: true, said: 'You ignore it, so it isn’t raised.' });
    }

    if (choice === 'ticket') {
      return void queueRound(
        loop.id,
        item,
        'answer',
        `Write the ticket for this error: ${about}`,
        'Writing the ticket.',
      );
    }

    if (choice === 'fix') {
      const id = randomUUID();
      const cwd = item.data?.cwd || loop.cwd;

      placeholder(id, cwd);
      titles[id] = `Fix: ${item.title}`;

      const started = await spawnTerm({
        cwd,
        newId: id,
        prompt: `Find the cause of this error from ${whoWords(loop.args.who)} and fix it: ${about}\n\nThe location and the cause are a first guess: check them. Show me the fix before you commit or push.`,
      });

      if (started.code !== 201) {
        sessions.delete(id);
        throw new Error(started.error || 'the chat did not start');
      }

      item.data = { ...item.data, chat: id };
      return void patchItem(loop.id, item, { state: 'done', said: 'A fix started, in a chat of its own.' });
    }

    if (choice === 'no') return void patchItem(loop.id, item, { state: 'off', said: 'No ticket made.' });
    if (choice !== 'make') throw new Error('not one of its answers');

    const textOf = id =>
      points.find(point => point.id === id)?.text?.trim() || item.ask.points.find(point => point.id === id).text;

    const link = await callOnce(
      {
        tool: 'createJiraIssue',
        input: { ...item.ask.send, summary: textOf('summary'), description: textOf('description') },
        free: ['cloudId', 'contentFormat', 'responseContentFormat'],
      },
      'the ticket',
    );

    const url = /^https:\/\/\S+\/browse\/[A-Z][A-Z0-9_]+-\d+$/.test(link || '') ? link : undefined;

    patchItem(loop.id, item, {
      state: 'done',
      said: `Ticket made${url ? `: ${url.split('/').at(-1)}` : ''}.`,
      ...(url && { url }),
    });
  },
};
