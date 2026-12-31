// What a Claude may do to a goal (2026-12-29): three tools the board lends every chat it starts. It says what the goal is
// and what its parts are, what you decided, and what a part came to; it cannot start a part, end one or say how far one is.
// A decision stands on your words, or is none: a part is briefed with it as yours, and may begin with nobody there.
import { basename, join } from 'node:path';
import { execFileP, ROOT } from '../env.mjs';
import { homeOf } from '../sessions.mjs';
import { overhear } from '../sse.mjs';
import { sessions, trialOn } from '../state.mjs';
import { lendOwn } from '../plugin-tools.mjs';
import { plainSnippet } from '../transcript/text.mjs';
import { changed, folderNamed, moveOf, noted, owe, seenOf } from './engine.mjs';
import { aimOf, decide, listed, notTold, planned, reported, reworded, sheetText } from './model.mjs';
import { goalOf, goalsWhyNot, newGoal } from './store.mjs';

const words = text => ({ text });
const now = () => new Date().toISOString();

const BOX_PARTS = 8;

/** A goal as you see it under the call, in the chat's own screen (lib/claude-mod): what Claude is told to do next is for
 *  it alone. The parts by their numbers, the repo of each at its right, and what is next for you.
 *  @param {import('./model.mjs').Goal} goal */
function boxOf(goal) {
  const parts = goal.parts.filter(part => part.st !== 'cut');
  const waiting = parts.filter(part => part.st === 'plan').length;
  const done = parts.filter(part => moveOf(goal, part).k === 'over').length;

  const right = part => {
    const { k: kind, said } = moveOf(goal, part);
    const after = part.after.filter(num => parts.some(one => one.n === num));

    return [
      part.folder && basename(part.folder),
      kind === 'plan' ? after.length && `after ${after.join(' and ')}` : kind === 'wait' ? 'waits' : said,
    ]
      .filter(Boolean)
      .join(', ');
  };

  const count = `${parts.length} ${parts.length === 1 ? 'part' : 'parts'}`;

  const [so, next] = !parts.length
    ? ['No parts yet.', 'The plan comes to the sheet once Claude has read enough to lay it out.']
    : waiting
      ? [
          waiting === parts.length ? `${count}, none started.` : `${count}, ${waiting} not started.`,
          'Read them on the sheet, then press Start.',
        ]
      : [`${count}, ${done} done.`, 'The sheet has how each stands.'];

  return {
    ...{ aim: goal.aim, so, next, more: Math.max(0, parts.length - BOX_PARTS) },
    parts: parts.slice(0, BOX_PARTS).map(part => ({ n: part.n, title: part.title, right: right(part) })),
  };
}

/** A decision as you see it noted, under its call. */
function decisionBox(decision, late) {
  const [has, them] = late.length === 1 ? ['has', 'it'] : ['have', 'them'];

  return {
    head: `Decided: ${decision.text}`,
    rows: decision.was ? [['Before', decision.was.text]] : [],
    so: 'On the goal’s sheet.',
    next: late.length
      ? `${listed(late)} began before it, and ${has} not been told: the sheet can tell ${them}.`
      : 'Every part begun from now on is told.',
  };
}

const REPORT_ROWS = { done: 'Done', checked: 'Checked', assumed: 'Assumed', open: 'Open' }; // as the sheet names them

/** A part's report as you see it, under its call: its lines but for those that say there is nothing. */
function reportBox(part, report) {
  return {
    head: `“${part.title}” ${report.finished ? 'says it is done' : 'can go no further'}`,
    rows: Object.entries(REPORT_ROWS)
      .filter(([key]) => !/^(?:nothing|none)\.?$/i.test(report[key]))
      .map(([key, word]) => [word, report[key]]),
    ...{ so: `The board sees ${seenOf(part)}.`, next: 'The goal’s main chat hears of it.' },
  };
}

const NONE_YET =
  'This chat holds no goal yet. If the user asked for one, call this again now with its `aim`, before any other work; the parts can come later.';

const PLAN = {
  name: 'goal_plan',
  title: 'Plan a goal',
  description: `Lay a goal of the user's out in parts, or change that plan. Only when they ask to make something a goal, or to split it over several chats. Each part becomes a chat of its own, with none of this one's memory; this chat holds the whole.

- Asked for a goal, call this before anything else, with \`aim\` alone if the parts take reading first: its sheet opens beside the chat at once, and the user sees that you have it. Call it again with the parts once you know them.
- With nothing given, it returns the goal as the board sees it now.
- A part ends in a PR, or in something the user has to look at. What only reads is no part: use a sub-agent.
- Few, and as large as one PR is: every part is a whole chat's cost.
- Call it again with every part not started yet to change the plan; one you do not name is left out.
- Give \`aim\` and \`done_when\` again only where they change: every part is told them, so those that wait are then the user's to start again.

Nothing starts by this: the user reads the plan, unticks parts and presses Start.`,
  input: {
    type: 'object',
    properties: {
      aim: { type: 'string', description: 'The goal in one sentence, in the user’s words' },
      done_when: { type: 'string', description: 'How the user can tell it is reached' },
      parts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Two to six words' },
            folder: { type: 'string', description: 'The checkout it works in; this chat’s, when left out' },
            branch: { type: 'string', description: 'The branch it works on, as this repository names them' },
            brief: {
              type: 'string',
              description:
                'What it has to know, being new to all this: what to do, the files and links that matter, what was tried, what is another part’s',
            },
            done_when: { type: 'string', description: 'What has to be true for it to be done' },
            after: {
              type: 'array',
              items: { type: 'string' },
              description: 'Titles of the parts that have to be merged first',
            },
          },
          required: ['title', 'brief', 'done_when'],
        },
      },
    },
  },
  run(input, { chat }) {
    const session = sessions.get(chat);
    const at = goalOf(chat);
    const no = goalsWhyNot() || (session ? '' : 'the board does not know this chat');

    if (no) throw new Error(no);
    if (at?.part) throw new Error('this chat is one part of a goal: say in your report what the plan should be');
    const said = aimOf(input);

    // a look before the first plan, which is how a Claude may begin: told what to do, not refused
    if (!at && !input.parts && !said.aim && !said.doneWhen) return words(NONE_YET);
    if (!at && !said.aim) throw new Error('this chat has no goal yet: give its `aim`');

    if (at && !input.parts && !said.aim && !said.doneWhen) {
      return { ...words(sheetText(at.goal, part => moveOf(at.goal, part))), goal: boxOf(at.goal) };
    }

    const home = homeOf(session) || '';
    const draft = at?.goal || { parts: [] };

    /** @type {ReturnType<typeof planned>} */
    const plan = input.parts
      ? planned(/** @type {any} */ (draft), input.parts, folder => folderNamed(folder || home))
      : { parts: draft.parts };

    if (plan.error) throw new Error(`the plan is as it was: ${plan.error}`);
    const goal = at?.goal || newGoal(chat, { ...said, at: now() });

    if (input.parts) goal.parts = plan.parts;
    const held = goal.parts.filter(part => part.st === 'wait').length;
    const other = reworded(goal, said);

    // the plan your Start is for: what is on it, and the words each part begins with
    if (input.parts || (other && goal.parts.some(part => part.st === 'plan'))) goal.planAt = now();
    if (other && held) noted(goal, null, 'The goal was put in other words: what waited is yours to start again');

    for (const title of plan.gone || []) {
      noted(
        goal,
        goal.parts.find(part => part.title === title),
        `${title} is left out of the new plan`,
      );
    }

    changed(goal);
    const waiting = goal.parts.filter(part => part.st === 'plan').length;

    const others = [
      plan.begun?.length &&
        ` Begun already, and as they were: ${plan.begun.join(', ')}. More work of that kind is a part with a title of its own.`,
      plan.gone?.length && ` Left out, being no longer named: ${plan.gone.join(', ')}.`,
      other && held && ' The goal is in other words now, so the parts that waited for their turn wait for Start again.',
    ].filter(Boolean);

    const told =
      (waiting
        ? `The plan is on the goal's sheet beside this chat, ${waiting} ${waiting === 1 ? 'part' : 'parts'} not started. The user unticks what they do not want and presses Start; the board starts the chats. Say in a line or two what you were unsure of, and end your turn. Do no part's work here.`
        : goal.parts.length
          ? 'The sheet beside this chat has it.'
          : 'The goal is on its sheet beside this chat, with no parts yet. Find out what it takes, by sub-agents where there is much to read, and call this again with the parts.') +
      others.join('');

    return { ...words(told), goal: boxOf(goal) };
  },
};

/** Your own words in the turn a chat's Claude is at, `{ said, at }`, or null. Read off its transcript in a process of its
 *  own (lib/keepgate/turn.mjs): what cannot be told is no word of yours. */
async function wordNow(chat, prompt) {
  const file = sessions.get(chat)?.file;

  if (!file) return null;

  try {
    const turn = join(ROOT, 'lib', 'keepgate', 'turn.mjs');
    const { stdout } = await execFileP(process.execPath, [turn, file, chat, prompt, 'words'], { timeout: 10_000 });

    return JSON.parse(stdout);
  } catch (error) {
    console.error(`[peixairada] chat ${chat}: whose turn it is was not read: ${error.message}`);
    return null;
  }
}

const NOT_THEIRS =
  'Not kept: the user said nothing in this turn, so this is no decision of theirs. If it is theirs to make, end your answer with the question. If you chose it yourself, say so in your report, under what you assumed.';

const DECIDE = {
  name: 'goal_decide',
  title: 'Note a decision',
  description:
    'Keep a decision the user made about a goal, on the sheet its parts are briefed from. Only in a chat that holds a goal or is a part of one, only for what the user decided in their own words, and only where another part or a later one has to know. Call it in the turn they said it in: their words are kept beside it, and with none it is refused. Never your own choices.',
  input: {
    type: 'object',
    properties: {
      decision: { type: 'string', description: 'What was decided, in one sentence that stands by itself' },
      instead_of: { type: 'integer', description: 'The number of the decision it takes the place of' },
    },
    required: ['decision'],
  },
  async run(input, { chat, prompt }) {
    const word = goalOf(chat) && (await wordNow(chat, prompt));
    const at = goalOf(chat); // the goal as it is by now

    if (!at) throw new Error('this chat is in no goal');
    if (!word) throw new Error(NOT_THEIRS);
    const { goal, part } = at;
    const instead = input.instead_of == null ? null : Number(input.instead_of);

    const { decision, error } = decide(goal, {
      ...{ text: input.decision, instead, said: plainSnippet(word.said, 200), saidAt: word.at },
      ...{ chat, by: part?.n ?? null, at: now() },
    });

    if (error) throw new Error(error);
    noted(goal, part, `Decided: ${decision.text}`);
    if (part) owe(goal, 'decision', decision.n);
    changed(goal);
    const late = notTold(goal, decision).map(one => one.title);

    return {
      ...words(
        `Kept as decision ${decision.n}.${late.length ? ` Begun before it, and not told: ${late.join(', ')}. The sheet offers the user to tell them: say so in a line, and do not write to them yourself.` : ''}`,
      ),
      goalNote: decisionBox(decision, late),
    };
  },
};

const REPORT = {
  name: 'goal_report',
  title: 'Report on a part',
  description:
    'Report on your part of a goal, once it is done, or can go no further. Only in a chat that was told it has one part of a goal. The board checks what it can see for itself, and gives it to the chat that holds the whole. One or two plain sentences each; “nothing” where there is nothing.',
  input: {
    type: 'object',
    properties: {
      finished: {
        type: 'boolean',
        description: 'Whether the part is done; false when you can go no further, or something of it is left to you',
      },
      done: { type: 'string', description: 'What there is now that was not there before' },
      checked: { type: 'string', description: 'What you ran or looked at, and what it said; what you did not' },
      assumed: { type: 'string', description: 'What you took for granted that the user did not say' },
      open: { type: 'string', description: 'What is left, and whose it is' },
    },
    required: ['finished', 'done', 'checked', 'assumed', 'open'],
  },
  run(input, { chat }) {
    const at = goalOf(chat);

    if (!at?.part) throw new Error('this chat is no part of a goal');
    const { goal, part } = at;
    const { report, error } = reported(input, now());

    if (error) throw new Error(error);
    part.report = report;

    noted(
      goal,
      part,
      report.finished ? `${part.title} reports: ${report.done}` : `${part.title} can go no further: ${report.open}`,
    );

    owe(goal, 'report', part.n);
    changed(goal);

    return {
      ...words(
        `The board has it, and sees for itself: ${seenOf(part)}. End your turn with one line for the user; a question for them, if you have one, goes last.`,
      ),
      goalNote: reportBox(part, report),
    };
  },
};

const lend = () => lendOwn([PLAN, DECIDE, REPORT], trialOn('goals'));

const heard = event => {
  if (event === 'trials') lend();
};

/** Lent while goals are on, and taken back as they are switched off. */
export function lendGoalTools() {
  lend();
  overhear.add(heard);
}
