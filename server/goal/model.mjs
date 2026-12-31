// A goal's plan and its words (2026-12-29): what a plan of Claude's is made of, and what the board writes from it — the
// brief a part begins with, the sheet a main chat reads, the news that wakes it. Pure: folders are looked at by whoever asks.

/** @typedef {{ finished: boolean, done: string, checked: string, assumed: string, open: string, at: string }} Report
 *    `finished`: false where it can go no further */

/** One part. `st`: `plan`, till you press Start; `wait`, for its turn or for the parts in `after`; `on`, a chat has it;
 *  `cut`, left out. `landed`, once its PRs are merged, or it is done without one; `byYou`, where you said so.
 *  @typedef {{ n: number, title: string, folder: string, branch: string, brief: string, doneWhen: string, after: number[],
 *    st: 'plan' | 'wait' | 'on' | 'cut', chat?: string, tree?: string | null, at?: string, why?: string, told?: string,
 *    report?: Report | null, landed?: string | null, error?: string | null, was?: string, stuck?: string | null,
 *    fresh?: number | null, asked?: number, prs?: string[], had?: string[], again?: number, byYou?: boolean,
 *    kept?: { url: string, label: string }[], place?: { cwd: string, tree: string | null } | null }} Part `had`: the PRs behind a
 *    chat taken in; `kept`: those its chat had before a /clear; `asked`: when it last stood at whether to trust its folder;
 *    `place`: a worktree made for a start that came to nothing */

/** @typedef {{ n: number, text: string, at: string, said: string, saidAt: string, chat: string, by: number | null, was?: { text: string, at: string } | null,
 *    toldTo: number[] }} Decision `by`: the part it was decided in; `toldTo`: the parts at work that you told since */

/** @typedef {{ at: string, n: number, said: string }} Move */

/** @typedef {{ id: string, chat: string, aim: string, doneWhen: string, at: string, planAt: string, width: number,
 *    parts: Part[], decisions: Decision[], moves: Move[], owed: { k: string, n: number, at: string }[], lookedAt: string,
 *    since: string | null, fresh?: number | null, again?: number, over?: { at: string, by: string } | null, hold?: string | null,
 *    reached?: string | null, seen?: boolean }} Goal `reached`: since when every part is done; `seen`: you opened its chat since */

export const PARTS_MAX = 12; // at once, the ones done aside: a long goal goes on
export const WIDTH = 2; // parts at work at once, till you say otherwise
export const WIDTH_MAX = 6;
const TITLE = 80;
const AIM = 300;
const BRIEF = 6000;
const LINE = 600;

/** Words of Claude's as one line, or as its lines. */
const line = (text, most) => {
  const said = String(text ?? '')
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return said.length > most ? `${said.slice(0, most - 1)}…` : said;
};

const lines = (text, most) =>
  String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
    .trim()
    .slice(0, most);

const same = (one, other) => one.toLowerCase() === other.toLowerCase();

/** A part's branch when its plan names none: its title, as git takes it. */
export const branchOf = title =>
  title
    .normalize('NFD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 50)
    .replace(/^-|-$/g, '') || 'part';

/** A goal's own words, off what a Claude gives. */
export const aimOf = said => ({ aim: line(said?.aim, AIM), doneWhen: line(said?.done_when, LINE) });

/** Whether a part waits, by way of others, for itself. */
function circles(parts) {
  const by = new Map(parts.map(part => [part.n, part]));

  const reaches = (from, to, seen = new Set()) =>
    (by.get(from)?.after || []).some(
      next => next === to || (!seen.has(next) && (seen.add(next), reaches(next, to, seen))),
    );

  return parts.find(part => reaches(part.n, part.n)) || null;
}

/** Whether a part that waits is said again as you read it: its words, its place, and what it still waits for. */
const unchanged = (had, part, landed) =>
  ['folder', 'branch', 'brief', 'doneWhen'].every(key => had[key] === part[key]) &&
  [had, part]
    .map(one =>
      one.after
        .filter(num => !landed.has(num))
        .toSorted()
        .join(),
    )
    .every((after, _, [first]) => after === first);

/** A plan of Claude's put into a goal: the parts not started are as it says now, those a chat has stay as they are. One
 *  that waited for its turn waits on only if it is said again word for word: another brief is one you have not read, and
 *  one no longer named is left out (`gone`). `begun`: those it named that a chat has.
 *  Changes nothing, and says why, when it does not hold. `folderOf` answers a folder's path, or null for one not there.
 *  @param {Goal} goal @param {any} said @param {(folder: string) => string | null} folderOf
 *  @returns {{ parts?: Part[], begun?: string[], gone?: string[], error?: string }} */
export function planned(goal, said, folderOf) {
  const given = Array.isArray(said) ? said : [];
  const names = given.map(one => line(one?.title, TITLE));
  const gone = goal.parts.filter(part => part.st === 'wait' && !names.some(name => same(part.title, name)));

  // the parts themselves, not copies: a start or a word on its way holds on to its own
  const parts = goal.parts
    .filter(part => part.st !== 'plan')
    .map(part => (gone.includes(part) ? { ...part, st: /** @type {const} */ ('cut') } : part));

  const wrong = [];
  let last = goal.parts.reduce((most, part) => Math.max(most, part.n), 0);
  const named = [];

  for (const one of given) {
    const title = line(one?.title, TITLE);

    if (!title) return { error: 'a part has no title' };
    if (named.some(({ part }) => same(part.title, title))) return { error: `two parts are called “${title}”` };
    const had = parts.find(part => same(part.title, title));

    if (had?.st === 'on') {
      named.push({ part: had, after: null }); // a chat has it: its brief is behind it
      continue;
    }

    const folder = folderOf(String(one.folder || ''));

    if (!folder) wrong.push(`“${title}”: there is no folder ${line(one.folder, 200) || '(none was given)'}`);
    const was = goal.parts.find(part => same(part.title, title));

    /** @type {Part} */
    const part = {
      n: was?.n ?? ++last,
      title,
      folder,
      branch: line(one.branch, 200) || branchOf(title),
      brief: lines(one.brief, BRIEF),
      doneWhen: line(one.done_when, LINE),
      after: [],
      st: 'plan',
    };

    if (!part.brief) wrong.push(`“${title}”: its brief is empty`);
    if (had) parts.splice(parts.indexOf(had), 1, part);
    else parts.push(part);
    named.push({ part, after: Array.isArray(one.after) ? one.after : [] });
  }

  for (const { part, after } of named) {
    if (!after) continue;

    for (const name of after) {
      const other = parts.find(one => same(one.title, line(name, TITLE)));

      if (!other || other.st === 'cut') {
        wrong.push(`“${part.title}” waits for “${line(name, TITLE)}”, which is no part`);
      } else if (!part.after.includes(other.n)) part.after.push(other.n);
    }
  }

  if (wrong.length) return { error: wrong.join('; ') };

  if (parts.filter(part => part.st !== 'cut' && !part.landed).length > PARTS_MAX) {
    return { error: `more than ${PARTS_MAX} parts not done yet` };
  }

  const round = circles(parts);

  if (round) return { error: `“${round.title}” waits for itself` };
  const landed = new Set(parts.filter(part => part.landed).map(part => part.n));

  return {
    parts: parts.map(part => {
      const had = goal.parts.find(one => one.n === part.n && one.st === 'wait');

      return part.st === 'plan' && had && unchanged(had, part, landed) ? had : part;
    }),
    begun: named.filter(({ after }) => !after).map(({ part }) => part.title),
    gone: gone.map(part => part.title),
  };
}

/** A goal's own words changed: every brief begins with them, so a part that waited for its turn is yours to read and start
 *  again. Whether they changed; the same words said again change nothing.
 *  @param {Goal} goal @param {{ aim: string, doneWhen: string }} said '' for what stays */
export function reworded(goal, said) {
  const aim = said.aim || goal.aim;
  const doneWhen = said.doneWhen || goal.doneWhen;

  if (aim === goal.aim && doneWhen === goal.doneWhen) return false;
  Object.assign(goal, { aim, doneWhen });
  for (const part of goal.parts) if (part.st === 'wait') Object.assign(part, { st: 'plan', error: null });
  return true;
}

/** What waits for a part left out waits for it no longer. */
export function cutPart(goal, part) {
  part.st = 'cut';
  for (const other of goal.parts) other.after = other.after.filter(num => num !== part.n);
}

export const partOf = (goal, num) => goal.parts.find(part => part.n === num) || null;

/** The parts it still waits for. */
export const waitsFor = (goal, part) =>
  part.after.map(num => partOf(goal, num)).filter(other => other && other.st !== 'cut' && !other.landed);

export const listed = names =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export const afterSaid = (goal, part) =>
  listed(waitsFor(goal, part).map(other => other.title)).replace(/^./, 'after $&');

// ---- a turn that stopped short ---------------------------------------------------------------------------------------------

const LIMITS = {
  ...{ five_hour: 'the session limit', seven_day: 'the week’s limit' },
  ...{ seven_day_opus: 'Opus’s week limit', seven_day_sonnet: 'Sonnet’s week limit' },
};

const LIMIT_MS = 5 * 3_600_000; // one that did not say when it is back: a session's window, at most

/** When a plan's limit is back, by the stop it made (transcript/fold.mjs). */
export const backAt = stop => Date.parse(stop.resetsAt || '') || (Date.parse(stop.at || '') || 0) + LIMIT_MS;

const clockOf = (ms, now) => {
  const date = new Date(ms);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const today = date.toDateString() === new Date(now).toDateString();

  return today ? `at ${time}` : `${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}, ${time}`;
};

/** A plan's limit in words, and when it is back. */
export function limitSaid(stop, now = Date.now()) {
  const name = LIMITS[stop.limit] || 'the plan’s limit';

  if (backAt(stop) <= now) return `${name}, back by now`;
  return stop.resetsAt ? `${name}, back ${clockOf(backAt(stop), now)}` : name;
}

const STOPS = { max_tokens: 'cut short at the token limit', refusal: 'Claude declined to answer' };

/** How a part's last turn stopped short, in words. */
export const stopSaid = (stop, now = Date.now()) =>
  stop.why === 'limit'
    ? `stopped on ${limitSaid(stop, now)}`
    : STOPS[stop.why] || `stopped on an error${stop.text ? `: ${stop.text}` : ''}`;

// ---- decisions -----------------------------------------------------------------------------------------------------------

/** The parts at work that began, or were last told, before a decision: they do not know of it. */
export const notTold = (goal, decision) =>
  goal.parts.filter(
    part =>
      part.st === 'on' &&
      !part.landed &&
      part.n !== decision.by &&
      !decision.toldTo.includes(part.n) &&
      (part.told || '') < decision.at,
  );

/** A decision noted: one of its own, or in the place of another. @returns {{ decision?: Decision, error?: string }} */
export function decide(goal, { text, instead = null, said = '', saidAt = '', chat = '', by = null, at }) {
  const words = line(text, LINE);

  if (!words) return { error: 'what was decided? — `decision` is empty' };
  const old = instead === null ? null : goal.decisions.find(one => one.n === instead);

  if (instead !== null && !old) return { error: `there is no decision ${instead}` };

  const decision = {
    n: old?.n ?? goal.decisions.reduce((most, one) => Math.max(most, one.n), 0) + 1,
    text: words,
    at,
    said: line(said, 240),
    saidAt,
    chat,
    by,
    was: old ? { text: old.text, at: old.at } : null,
    toldTo: [],
  };

  if (old) goal.decisions.splice(goal.decisions.indexOf(old), 1, decision);
  else goal.decisions.push(decision);
  return { decision };
}

/** What a part at work is told of decisions made since it began. */
export const tellText = decisions =>
  [
    decisions.length === 1 ? 'I decided something since you began:' : 'I decided some things since you began:',
    ...decisions.map(({ text, was }) => `- ${text}${was ? ` (before: ${was.text})` : ''}`),
    'Change what you did where it says otherwise, and tell me in a line what that was.',
  ].join('\n');

// ---- reports -------------------------------------------------------------------------------------------------------------

const FOUR = ['done', 'checked', 'assumed', 'open'];

/** A part's report as it says it: whether it is finished, and its four lines; or why it is none.
 *  @returns {{ report?: Report, error?: string }} */
export function reported(said, at) {
  if (typeof said?.finished !== 'boolean') return { error: 'is your part finished? — `finished` is true or false' };
  const report = Object.fromEntries(FOUR.map(key => [key, line(said?.[key], LINE)]));
  const empty = FOUR.filter(key => !report[key]);

  if (empty.length) {
    return {
      error: `each of the four is said, “nothing” too: ${listed(empty)} ${empty.length === 1 ? 'is' : 'are'} empty`,
    };
  }

  return { report: /** @type {Report} */ ({ finished: said.finished, ...report, at }) };
}

const reportLines = (report, seen = '') => [
  `  Done: ${report.done}`,
  `  Checked: ${report.checked}${seen ? ` (the board sees: ${seen})` : ''}`,
  `  Assumed: ${report.assumed}`,
  `  Open: ${report.open}`,
];

// ---- what the board writes ----------------------------------------------------------------------------------------------

// Node finds the checkout's packages up the folders, the checkout's own workspaces with them
const BARE =
  'Nothing is installed in it: a Node repo’s packages are found in the checkout above it, but one with workspaces needs an npm ci of its own there.';

/** The first words of a part's chat. `tree`: the branch of a worktree of its own; `built`: the parts it waited for.
 *  @param {Goal} goal @param {Part} part @param {{ tree?: string | null, built?: { title: string, report?: Report | null, prs: string[] }[] }} [how] */
export function briefText(goal, part, { tree = null, built = [] } = {}) {
  return [
    'You have one part of a goal of mine. Another chat holds the whole, and others have the other parts.',
    `The goal: ${goal.aim}${goal.doneWhen ? `\nIt is reached when: ${goal.doneWhen}` : ''}`,
    ...(goal.decisions.length ? [`Decided so far:\n${goal.decisions.map(({ text }) => `- ${text}`).join('\n')}`] : []),
    `Your part: ${part.title}\n\n${part.brief}${part.doneWhen ? `\n\nIt is done when: ${part.doneWhen}` : ''}`,
    ...(built.length
      ? [
          `It builds on what is merged:\n${built
            .map(
              ({ title, report, prs }) =>
                `- ${title}${prs.length ? ` (${prs.join(' ')})` : ''}${report ? `: ${report.done}. Assumed: ${report.assumed}. Left open: ${report.open}` : ''}`,
            )
            .join('\n')}`,
        ]
      : []),
    [
      'How to work on it:',
      `- Your part alone. What you find that is another part's, say in your report.${tree ? ` You are in a worktree of your own, on the branch ${tree}. ${BARE}` : ''}`,
      '- What only I can decide, ask by ending your answer with the question: I see it beside the main chat. Do not guess at it.',
      '- When I decide something here that the other parts should know, call goal_decide.',
      '- When your part is done, its PR open where it has one, or when you can go no further, call goal_report.',
    ].join('\n'),
  ].join('\n\n');
}

/** What a part's chat is told once it was cleared: its brief, and how far it came, or it would begin again. */
export function goesOnText(goal, part) {
  const told = part.brief ? briefText(goal, part, { tree: part.tree }) : takenText(goal, part);

  return [
    told,
    `You are not the first at it: this chat was cleared.${part.prs?.length ? ` Its PR so far: ${part.prs.join(' ')}.` : ''} Look at the branch and what is on it, and go on from there; begin nothing anew.${part.report ? `\nWhat was reported before:\n${reportLines(part.report).join('\n')}` : ''}`,
  ].join('\n\n');
}

/** What an existing chat is told as it becomes a part. */
export const takenText = (goal, part) =>
  [
    `This chat is now one part of a goal of mine, “${part.title}”. Another chat holds the whole.`,
    `The goal: ${goal.aim}${goal.doneWhen ? `\nIt is reached when: ${goal.doneWhen}` : ''}`,
    ...(goal.decisions.length ? [`Decided so far:\n${goal.decisions.map(({ text }) => `- ${text}`).join('\n')}`] : []),
    'Go on with what you were at, and say in a line or two where it stands. When it is done, its PR open where it has one, call goal_report. When I decide something here that the others should know, call goal_decide.',
  ].join('\n\n');

/** A part as the sheet's text has it: what the board says of it, and its report. `move` is moveOf's. */
const partLines = (goal, part, move) => [
  `- ${part.title}: ${move.said || move.k}${move.prs?.length ? ` (${move.prs.map(pr => pr.url).join(' ')})` : ''}`,
  ...(part.report ? reportLines(part.report, move.seen) : []),
];

/** The sheet in words, for a Claude that asks, or a main chat begun anew. @param {(part: Part) => any} moveOf */
export function sheetText(goal, moveOf) {
  const parts = goal.parts.filter(part => part.st !== 'cut');

  return [
    `The goal: ${goal.aim}${goal.doneWhen ? `\nIt is reached when: ${goal.doneWhen}` : ''}`,
    goal.decisions.length
      ? `Decided:\n${goal.decisions.map(({ n, text }) => `${n}. ${text}`).join('\n')}`
      : 'Nothing is decided yet.',
    parts.length
      ? `The parts, as the board sees them now:\n${parts.flatMap(part => partLines(goal, part, moveOf(part))).join('\n')}`
      : 'It has no parts yet.',
    `At most ${goal.width} are at work at once. The board starts what waits, once what it waits for is merged.`,
  ].join('\n\n');
}

export const freshText = sheet =>
  `This chat holds a goal of mine, and goes on from an older one that was cleared. The board keeps its sheet:\n\n${sheet}\n\nSay in two or three lines where it stands and what waits on me. Do no part's work here.`;

const OWED = {
  report: (part, seen) => [
    `- “${part.title}” ${part.report.finished ? 'reports' : 'can go no further'}.`,
    ...reportLines(part.report, seen),
  ],
  stuck: part => [`- “${part.title}” stopped: ${part.stuck || 'it ended with no report and no question'}.`],
  all: () => ['- Every part is done.'],
};

/** What wakes the main chat: the reports, the parts that stopped and the decisions made in a part's chat since it last
 *  heard, together. `{ words, why }`, for lookText. @param {(part: Part) => string} seenOf */
export function newsText(goal, owed, seenOf) {
  const said = owed.flatMap(({ k, n }) => {
    if (k === 'decision') {
      const one = goal.decisions.find(decision => decision.n === n);
      const by = one && partOf(goal, one.by);

      return one
        ? [`- Decided in “${by?.title || 'a part'}”: ${one.text}${one.was ? ` (before: ${one.was.text})` : ''}`]
        : [];
    }

    const part = partOf(goal, n);

    return k === 'all' ? OWED.all() : part && (k !== 'report' || part.report) ? OWED[k](part, seenOf(part)) : [];
  });

  return {
    words: [
      'From the parts of the goal, since you last heard:',
      ...said,
      '',
      'Say in a few lines what it means for the whole: what I should look at, what I have to decide. A part to add or change goes on the sheet with goal_plan. Do no part’s work here.',
    ].join('\n'),
    why: `${owed.length} ${owed.length === 1 ? 'thing' : 'things'} from the goal’s parts`,
  };
}
