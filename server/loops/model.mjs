// Loops (2026-12-14): what a loop of the board's is, said and checked — no state, no I/O but the folder check.
//
// A loop belongs to the board, not to a chat: kept in the setup (`loops`, the user's file), run on the board's clock,
// its runs in the state folder (store.mjs), handed to you as a chat only when it needs you. Five answers make one:
// when (a cron, or a chat asking while you are away), on what (a project's folder, or every project), what does the
// work (the board alone, a command, a claude that reads, a claude that edits in a worktree of its own), and where the
// result lands (Home, a question to you, a card, or only its history). The limits every loop obeys are `loopRules`.
import { isAbsolute, resolve } from 'node:path';
import { COMPUTER } from '../../lib/platform.mjs';
import { inClaudeDir } from '../env.mjs';
import { isDir } from '../folders.mjs';
import { cronNext } from '../wakes.mjs';
import { cleanGoal, endsItself, GOALS, goalName } from './goals/kinds.mjs';

/** @typedef {{ id: string, name: string, on: boolean, when: { cron?: string, asking?: number }, do: string,
 *    land: string, recipe?: string, cmd?: string, prompt?: string, allow?: string[], cwd?: string, tree?: string,
 *    perDay?: number, goal?: string, say?: string, args?: import('./goals/kinds.mjs').GoalArgs, skill?: string,
 *    night?: boolean, made?: string, offAt?: string }} Loop `offAt` since when it is off */

/** What does the work. The board alone: `brief` (Morning catch), `sweep` (Stale sweep), `asker` (a chat asking while
 *  you are away); else `shell` a command, `read` a claude that only reads, `edit` a claude that edits a worktree — and
 *  `goal`, which keeps at something in rounds until it is done (goals/). */
export const LOOP_DO = ['brief', 'sweep', 'asker', 'shell', 'read', 'edit', 'goal'];
export const BOARD_DO = new Set(['brief', 'sweep', 'asker']);
export const CLAUDE_DO = new Set(['read', 'edit']);
const SPENDS = new Set([...CLAUDE_DO, 'goal']);

/** …and every loop that spends your plan, one a chat answers among them: the week's usage line holds these. */
export const spends = loop => SPENDS.has(loop.do) || loop.land === 'chat';
/** Where a run that found something lands: Home, a question to you, a card in the list, or its history alone — or the run
 *  is the next message of one chat (chat.mjs), for a brief and a claude that reads. */
export const LOOP_LAND = ['home', 'ask', 'card', 'quiet', 'chat'];
const CHAT_DO = new Set(['brief', 'read']);

export const LOOP_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

const RESERVED = new Set([
  'rules',
  'try',
  'runs',
  'keep',
  'offers',
  'understand',
  'handover',
  'week',
  'habits',
  'looks',
  'early',
  'pickup',
]); // the routes' own words under /api/loops/, and the board's own habits' runs

const LOOPS_MAX = 50;

// The recipes the composer starts from, and the loops a setup that never named any has (DEFAULT_LOOPS): three,
// off till you turn one on: none costs a token but the morning's one short turn, in its chat. The rest the proposal of 2026-12-12 offered wait (docs/DECISIONS.md).
export const RECIPES = [
  {
    id: 'morning-catch',
    name: 'Morning catch',
    when: { cron: '45 8 * * 1-5' },
    do: 'brief',
    land: 'chat',
    says: 'Before you sit down: what merged overnight, which PRs came round to you, which chats ask, how much of the week’s plan is left.',
  },
  {
    id: 'stale-sweep',
    name: 'Stale sweep',
    when: { cron: '0 17 * * 5' },
    do: 'sweep',
    land: 'home',
    says: 'Fridays: worktrees whose work landed, branches merged and untouched for two weeks, shells idle for days. A button each; nothing goes on its own.',
  },
  {
    id: 'away-asker',
    name: 'Asking while you’re out',
    when: { asking: 15 },
    do: 'asker',
    land: 'ask',
    says: `A chat has waited on your answer for a quarter of an hour while you were away from the ${COMPUTER}: one more notification, and the question first on Home.`,
  },
];

export const DEFAULT_LOOPS = RECIPES.map(recipe => ({
  id: recipe.id,
  name: recipe.name,
  on: false,
  when: recipe.when,
  do: recipe.do,
  land: recipe.land,
  recipe: recipe.id,
}));
export const DEFAULT_RULES = { paused: false, usageLine: 85, quiet: { from: '22:00', to: '08:00' }, perDay: 20 };

const WEEKDAY = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const pad = number => String(number).padStart(2, '0');

/** A five-field cron as words, for the forms the composer writes; any other, the cron itself. */
export function cronWords(cron) {
  const fields = String(cron || '')
    .trim()
    .split(/\s+/);

  if (fields.length !== 5) return String(cron || '');
  const [minute, hour, monthDay, month, weekDay] = fields;
  const plain = /^\d+$/;

  if (monthDay === '*' && month === '*' && plain.test(minute) && plain.test(hour)) {
    const at = `${pad(hour)}:${pad(minute)}`;

    if (weekDay === '*') return `every day ${at}`;
    if (weekDay === '1-5') return `weekdays ${at}`;
    if (weekDay === '0,6' || weekDay === '6,0') return `weekends ${at}`;
    if (/^[0-7]$/.test(weekDay)) return `${WEEKDAY[+weekDay % 7]} ${at}`;
  }

  if (monthDay === '*' && month === '*' && weekDay === '*') {
    if (plain.test(minute) && hour === '*') return 'every hour';
    if (plain.test(minute) && /^\*\/\d+$/.test(hour)) return `every ${hour.slice(2)} h`;
    if (/^\*\/\d+$/.test(minute) && hour === '*') return `every ${minute.slice(2)} min`;
  }

  // a day's hours, every so many minutes of them (a goal loop's looks at Slack)
  const hours = /^(\d+)-(\d+)$/.exec(hour);
  const days = { '*': 'every day', '1-5': 'weekdays' }[weekDay];

  if (monthDay === '*' && month === '*' && hours && days && /^(?:0|\*\/\d+)$/.test(minute)) {
    const pace = minute === '0' ? 'every hour' : `every ${minute.slice(2)} min`;

    return `${pace}, ${days} ${pad(hours[1])}:00 to ${minute === '0' ? `${pad(hours[2])}:00` : `${pad(+hours[2] + 1)}:00`}`;
  }

  return `cron ${fields.join(' ')}`;
}

/** What sets a loop off, in words. */
export const whenWords = loop =>
  loop.when.asking
    ? `when a chat has asked ${loop.when.asking} min while you’re away`
    : loop.when.news
      ? 'when GitHub has news'
      : cronWords(loop.when.cron);

/** A run's start after `after` (ms), NaN for a loop with no clock. */
export const nextDue = (loop, after) => (loop.when.cron ? cronNext(loop.when.cron, after) : NaN);

const slug = name =>
  String(name)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'loop';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minutesOf = hhmm => {
  const match = HHMM.exec(hhmm);

  return match ? +match[1] * 60 + +match[2] : NaN;
};

/**
 * One loop as the setup or a PUT hands it over, down to what the board runs. `strict` says what is wrong instead of
 * dropping the loop, and asks whether its folder is one here. `taken`: the ids other loops have.
 * @returns {{ loop?: Loop, error?: string }}
 */
export function cleanLoop(raw, strict = false, taken = new Set()) {
  const fail = error => ({ error });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('a loop is {name, when, do, land}');
  const work = LOOP_DO.includes(raw.do) ? raw.do : null;
  const aim = work === 'goal' ? cleanGoal(raw) : null;

  if (aim?.error) return fail(aim.error);

  const name =
    (typeof raw.name === 'string' && raw.name.trim().slice(0, 60)) || (aim ? goalName({ ...aim, cwd: raw.cwd }) : '');

  if (!name) return fail('a loop needs a name');

  if (!work) return fail(`${name}: do is one of ${LOOP_DO.join(', ')}`);
  const when = {};

  if (work === 'asker') {
    const minutes = Math.round(Number(raw.when?.asking));

    if (!(minutes >= 5 && minutes <= 240)) return fail(`${name}: asking is minutes, 5 to 240`);
    when.asking = minutes;
  } else if (work === 'goal' && !GOALS[raw.goal]?.clock) when.news = true;
  else {
    if (work === 'goal' && !raw.when?.cron) raw = { ...raw, when: { cron: GOALS[raw.goal].clock } };
    const cron = typeof raw.when?.cron === 'string' ? raw.when.cron.trim().replace(/\s+/g, ' ') : '';

    if (!(cronNext(cron, Date.now()) > 0)) return fail(`${name}: "${cron}" is not a cron the board reads`);
    when.cron = cron;
  }

  /** @type {Loop} */
  const loop = { id: '', name, on: raw.on !== false, when, do: work, land: 'home' };

  loop.land = LOOP_LAND.includes(raw.land) ? raw.land : work === 'asker' ? 'ask' : 'home';
  if (loop.land === 'chat' && !CHAT_DO.has(work)) loop.land = 'home';
  if (typeof raw.recipe === 'string' && RECIPES.some(recipe => recipe.id === raw.recipe)) loop.recipe = raw.recipe;

  if (work === 'shell') {
    const cmd = typeof raw.cmd === 'string' ? raw.cmd.trim() : '';

    if (!cmd || cmd.length > 2000) return fail(`${name}: a command, 2000 characters at most`);
    loop.cmd = cmd;
  }

  if (CLAUDE_DO.has(work)) {
    const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';

    if (!prompt || prompt.length > 8000) return fail(`${name}: what the claude is told, 8000 characters at most`);
    loop.prompt = prompt;

    if (Array.isArray(raw.allow)) {
      const allow = raw.allow.filter(rule => typeof rule === 'string' && rule.trim() && rule.length <= 200);

      if (allow.length) loop.allow = allow.slice(0, 30).map(rule => rule.trim());
    }
  }

  if (aim) {
    Object.assign(loop, aim, { land: 'ask' });
    if (typeof raw.say === 'string' && raw.say.trim()) loop.say = raw.say.trim().slice(0, 600);
    if (raw.night === true && when.cron) loop.night = true; // it runs in the quiet hours; what it asks waits for their end
    if (typeof raw.skill === 'string' && /^[\w:.-]{1,80}$/.test(raw.skill)) loop.skill = raw.skill;
    if (typeof raw.made === 'string' && Date.parse(raw.made) > 0) loop.made = raw.made;
  }

  if (!BOARD_DO.has(work) && (!aim || raw.cwd)) {
    const cwd = typeof raw.cwd === 'string' && isAbsolute(raw.cwd.trim()) ? resolve(raw.cwd.trim()) : '';

    if (!cwd) return fail(`${name}: which folder it runs in`);
    if (inClaudeDir(cwd)) return fail(`${name}: a folder in Claude Code's own — the board runs nothing there`);
    if (strict && !isDir(cwd)) return fail(`${name}: ${cwd} is not a folder here`);
    loop.cwd = cwd;
    if (!aim) loop.tree = work === 'edit' ? 'fresh' : 'folder'; // a loop that edits gets a worktree of its own, always
  }

  if (!loop.on && typeof raw.offAt === 'string' && Date.parse(raw.offAt) > 0) loop.offAt = raw.offAt; // since when

  if (raw.perDay != null) {
    const perDay = Math.round(Number(raw.perDay));

    if (perDay >= 1 && perDay <= 100) loop.perDay = perDay;
    else if (strict) return fail(`${name}: runs a day, 1 to 100`);
  }

  let id = typeof raw.id === 'string' && LOOP_ID.test(raw.id) && !RESERVED.has(raw.id) ? raw.id : slug(name);

  if (taken.has(id) || RESERVED.has(id)) {
    if (strict && raw.id === id) return fail(`${name}: another loop is ${id} already`);
    const stem = id.slice(0, 36);

    for (let suffix = 2; taken.has(id) || RESERVED.has(id); suffix++) id = `${stem}-${suffix}`;
  }

  loop.id = id;
  return { loop };
}

/** Every loop of the setup: shaped, one id each. */
export function cleanLoops(raw, strict = false) {
  if (!Array.isArray(raw)) return strict ? { error: 'loops: expected a list' } : { loops: [] };
  const taken = new Set();
  const loops = [];

  for (const one of raw.slice(0, LOOPS_MAX)) {
    const { loop, error } = cleanLoop(one, strict, taken);

    if (loop && endsItself(loop)) continue; // one that ends by itself is the board's to keep (store.once), not the setup's

    if (error) {
      if (strict) return { error: `loops: ${error}` };
      continue;
    }

    taken.add(loop.id);
    loops.push(loop);
  }

  return { loops };
}

/** The limits every loop obeys, as given: `paused`, `usageLine` (a percent of the week's plan, null for none),
 *  `quiet` ({from, to}, HH:MM, null for none), `perDay` (runs a day for each loop that sets none of its own,
 *  null for no cap). */
export function cleanRules(raw, strict = false) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return strict ? { error: 'loopRules: expected {paused, usageLine, quiet, perDay}' } : { rules: {} };
  }

  const rules = {};

  if ('paused' in raw) rules.paused = raw.paused === true;

  if ('usageLine' in raw) {
    const line = raw.usageLine === null ? null : Math.round(Number(raw.usageLine));

    if (line === null || (line >= 10 && line <= 100)) rules.usageLine = line;
    else if (strict) return { error: 'loopRules.usageLine: a percent, 10 to 100, or null' };
  }

  if ('quiet' in raw) {
    const quiet = raw.quiet;

    if (quiet === null) rules.quiet = null;
    else if (HHMM.test(quiet?.from) && HHMM.test(quiet?.to) && quiet.from !== quiet.to) {
      rules.quiet = { from: quiet.from, to: quiet.to };
    } else if (strict) return { error: 'loopRules.quiet: {from, to} as HH:MM, or null' };
  }

  if ('perDay' in raw) {
    const perDay = raw.perDay === null ? null : Math.round(Number(raw.perDay));

    if (perDay === null || (perDay >= 1 && perDay <= 500)) rules.perDay = perDay;
    else if (strict) return { error: 'loopRules.perDay: 1 to 500, or null' };
  }

  return { rules };
}

/** Whether `ms` falls in the quiet hours (a span may cross midnight). */
export function inQuiet(rules, ms) {
  if (!rules.quiet) return false;
  const from = minutesOf(rules.quiet.from);
  const to = minutesOf(rules.quiet.to);
  const day = new Date(ms);
  const now = day.getHours() * 60 + day.getMinutes();

  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** When the quiet hours that `ms` is in end. */
export function quietEnd(rules, ms) {
  const to = minutesOf(rules.quiet?.to);
  const day = new Date(ms);
  let end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(to / 60), to % 60).getTime();

  if (end <= ms) {
    end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, Math.floor(to / 60), to % 60).getTime();
  }

  return end;
}

/** The local day `ms` is in, as YYYY-MM-DD: what a day's count of runs is kept by. */
export const dayOf = ms => {
  const day = new Date(ms);

  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
};
