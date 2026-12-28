#!/usr/bin/env node
// How your weeks with Claude go, in figures taken the same way every time, for a loop of yours to read once a week and say
// what to change (a claude that reads, told to run this first).
//   node scripts/assess.mjs                 # the figures by week, what was changed and whether it moved them, what was
//                                           # used, what you repeat, what waited longest, the last assessment
//   node scripts/assess.mjs --change foot-yes --on 2026-12-24 --moves goWait --want down --uses yes:foot --what "Yes at a chat's foot"
//   node scripts/assess.mjs --trial fish --on 2027-01-04 --until 2027-01-15 --least 4 --uses fish:open --uses fish:ask --what "…"
//   node scripts/assess.mjs --drop foot-yes # a change, or a trial, no longer followed
//
// A change is held to the weeks before its own and the weeks after: moved only when the middle of those after is outside
// all of those before, and never on fewer than two. Claude Code deletes a transcript a month old, so each week that ended
// is kept, its figures alone, in <state dir>/assess/. A trial is by days: each part used on fewer than --least of them is
// put to you, once it has ended, as one to take out. All of it is read on this Mac; the loop's claude is sent what this
// prints. The words of a chat in no folder are counted, never printed: those are your own affairs.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { askKind, saidYes, yesable } from '../server/asks.mjs';
import { asksToSend } from '../server/asks-send.mjs';
import { CONFIG_FILE, PROJECTS_DIR, SCRATCH_DIR, STATE_FILE } from '../server/env.mjs';
import { readChats, readDb, readJson, readLog } from './assess/read.mjs';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const KEPT_DAYS = 30; // how long Claude Code keeps a transcript, unless its settings say more
const WEEKS_SHOWN = 6;
const AFTER_MIN = 2; // whole weeks after a change, before it is judged
const HEAVY = 200_000; // tokens a turn reads: what the board calls a heavy chat
const NEAR_MS = 15 * 60_000; // you are at it this long either side of a word of yours
const LOOP = process.env.ASSESS_LOOP || 'weekly-assessment';
const DIR = join(dirname(STATE_FILE), 'assess');
const LOG = process.env.APP_LOG || join(homedir(), 'Library', 'Logs', 'peixairada-app.log');
const DB = process.env.DB_FILE || join(dirname(STATE_FILE), 'db', 'board.db');

/** Every figure of a week: its name, what it says, and which way is better ('' for one that is only a fact).
 *  @type {[string, string, 'down' | 'up' | ''][]} */
const FIGURES = [
  ['days', 'Workdays with a word of yours', ''],
  ['words', 'Your words to chats, a workday', ''],
  ['chats', 'Chats you spoke to, a workday', ''],
  ['goes', 'Go-aheads and one-line orders, a workday', 'down'],
  ['goShare', '…% of your words', 'down'],
  ['goWait', 'Minutes a go-ahead came after the reply, the middle one', 'down'],
  ['goLate', '…% after more than an hour', 'down'],
  ['again', '“Check again” by hand, a workday', 'down'],
  ['idle', '% of your time at it with no chat working', 'down'],
  ['idleGo', '…% of that with a chat waiting on a go-ahead', 'down'],
  ['atWork', 'Chats at work at once, while you are at it', 'up'],
  ['banners', 'Banners, a workday', 'down'],
  ['bursts', '…% within a minute of another', 'down'],
  ['prVisits', 'Visits to a PR’s page, a workday', 'down'],
  ['prBack', '…to each PR, on average', 'down'],
  ['prGlance', '…% under ten seconds', 'down'],
  ['prRounds', 'Times a PR came round to you', ''],
  ['prHours', '…hours till you answered, the middle one', 'down'],
  ['firstReview', 'Hours from a PR opened to your first review, the middle one', 'down'],
  ['tokens', 'Tokens, in millions of input’s price', ''],
  ['heavy', '…% spent by turns over 200k', 'down'],
  ['planFriday', '% of the plan used by Friday 18:00', ''],
  ['planOver', 'Hours past 85% of the plan', 'down'],
  ['looks', 'Looks the board typed', ''],
  ['looksNothing', '…% that found nothing new', 'down'],
  ['typed', 'Other words the board typed (a standing yes, a reply gone on)', ''],
  ['stops', 'Replies an error ended', 'down'],
];

const GO =
  /^(?:yes|yep|yeah|ok|okay|sure|do it|go|go ahead|continue|proceed|please do|both|all|do (?:them|it) all|do everything|sounds good|lgtm|correct|right|agreed|perfect|great|sim|força)\b/i;

const ORDER =
  /^(?:post|push|merge|approve|resolve|send|reply|comment|open (?:a |the )?(?:draft )?pr|install|land|deploy|commit|publish|release)\b/i;

const AGAIN =
  /\b(?:check|status|any news|monitor|review)\b.*\b(?:again|agian|now|status)\b|^(?:check|status|what'?s (?:the status|missing|next))\b|\bagain\b/i;

const SHORT = 60;
const SAID_MAX = 300; // characters: words to a chat, not a page pasted into it

const isGo = words => words.length <= SHORT && !words.startsWith('/') && (GO.test(words) || ORDER.test(words));
const isAgain = words => words.length <= SHORT && !words.startsWith('/') && !GO.test(words) && AGAIN.test(words);

const dayOf = at => {
  const date = new Date(at);

  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
};

/** The Monday a time's week began on, at midnight, `weeks` on. */
function monday(at, weeks = 0) {
  const date = new Date(at);

  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7) + weeks * 7);
  return date.getTime();
}

const workday = at => ![0, 6].includes(new Date(at).getDay());

const quantile = (values, part) => {
  const sorted = [...values].sort((left, right) => left - right);

  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))] : null;
};

const middle = values => quantile(values, 0.5);
const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : null);
const each = (count, days) => (days ? Math.round((count / days) * 10) / 10 : null);
const tenth = value => (value == null ? null : Math.round(value * 10) / 10);
const price = row => row.input + 2 * row.wrote + 0.1 * row.read + 5 * row.output; // each kind in input tokens

/** For each minute of a week, how many of the spans cover it. */
function perMinute(spans, from, to) {
  const counts = new Int32Array(Math.ceil((to - from) / 60_000) + 1);

  for (const span of spans) {
    if (span.to < from || span.from >= to) continue;
    counts[Math.floor((Math.max(span.from, from) - from) / 60_000)] += 1;
    counts[Math.min(counts.length - 1, Math.floor((span.to - from) / 60_000) + 1)] -= 1;
  }

  for (let minute = 1; minute < counts.length; minute++) counts[minute] += counts[minute - 1];
  return counts;
}

/** One week's figures, by name; null for one there is nothing to say of. */
function figuresOf(all, from, to) {
  const within = one => one.at >= from && one.at < to;
  const said = all.chats.words.filter(within);
  const yours = said.filter(word => word.by === 'you');
  const days = new Set(yours.filter(word => workday(word.at)).map(word => dayOf(word.at)));
  const goes = yours.filter(word => isGo(word.words));
  const waits = goes.filter(word => word.waited != null).map(word => word.waited / 60_000);
  const looks = said.filter(word => word.by === 'look').length;
  const chatDays = new Set(yours.filter(word => workday(word.at)).map(word => `${dayOf(word.at)} ${word.chat}`));
  const count = days.size;
  const onDays = list => each(list.filter(one => workday(one.at ?? one.from)).length, count);

  // the minutes you are at it, on a workday from 9 to 19 with the board in sight
  const near = perMinute(
    yours.map(({ at }) => ({ from: at - NEAR_MS, to: at + NEAR_MS })),
    from,
    to,
  );

  const away = perMinute(all.log.away, from, to);
  const busy = perMinute(all.chats.turns, from, to);

  const waiting = perMinute(
    goes
      .filter(word => word.waited > 60_000 && word.waited < 8 * HOUR_MS)
      .map(word => ({ from: word.at - word.waited, to: word.at })),
    from,
    to,
  );

  let minutes = 0;
  let idle = 0;
  let idleGo = 0;
  let atWork = 0;

  for (let minute = 0; minute < near.length - 1; minute++) {
    const at = new Date(from + minute * 60_000);

    if (!near[minute] || away[minute] || !workday(at) || at.getHours() < 9 || at.getHours() >= 19) continue;
    minutes++;
    atWork += busy[minute];
    if (busy[minute]) continue;
    idle++;
    if (waiting[minute]) idleGo++;
  }

  const rang = all.log.banners.filter(within).map(({ at }) => at);
  const visits = all.log.visits.filter(visit => visit.from >= from && visit.from < to);
  const rounds = all.rounds.filter(within);
  const answered = rounds.filter(round => round.hours != null).map(round => round.hours);
  const reviews = all.reviews.filter(within).map(review => review.hours);
  const tokens = (all.db?.tokens || []).filter(within);
  const spent = tokens.reduce((sum, row) => sum + price(row), 0);
  const heavy = tokens.filter(row => row.input + row.wrote + row.read > HEAVY);
  const plan = (all.db?.plan || []).filter(within);
  const friday = from + 4 * DAY_MS + 18 * HOUR_MS;
  const byFriday = plan.filter(sample => sample.at <= friday).map(sample => sample.percent);

  const over = plan.reduce((sum, sample, index) => {
    const next = plan[index + 1];

    return sample.percent >= 85 && next ? sum + Math.min(next.at - sample.at, HOUR_MS) : sum;
  }, 0);

  return {
    days: count,
    words: onDays(yours),
    chats: each(chatDays.size, count),
    goes: onDays(goes),
    goShare: share(goes.length, yours.length),
    goWait: tenth(middle(waits)),
    goLate: share(waits.filter(wait => wait > 60).length, waits.length),
    again: onDays(yours.filter(word => isAgain(word.words))),
    idle: share(idle, minutes),
    idleGo: share(idleGo, idle),
    atWork: minutes ? tenth(atWork / minutes) : null,
    banners: onDays(all.log.banners.filter(within)),
    bursts: share(rang.filter((at, index) => index && at - rang[index - 1] < 60_000).length, rang.length),
    prVisits: onDays(visits),
    prBack: visits.length ? tenth(visits.length / new Set(visits.map(visit => visit.pr)).size) : null,
    prGlance: share(visits.filter(visit => visit.to - visit.from < 10_000).length, visits.length),
    prRounds: rounds.length,
    prHours: tenth(middle(answered)),
    firstReview: tenth(middle(reviews)),
    tokens: tokens.length ? Math.round(spent / 1e6) : null,
    heavy: share(
      heavy.reduce((sum, row) => sum + price(row), 0),
      spent,
    ),
    planFriday: byFriday.length && Date.now() > friday ? Math.max(...byFriday) : null,
    planOver: plan.length ? Math.round(over / HOUR_MS) : null,
    looks,
    looksNothing: share(all.chats.replies.filter(reply => within(reply) && reply.nothing).length, looks),
    typed: said.filter(word => word.by === 'typed').length,
    stops: all.chats.stops.filter(within).length,
  };
}

/** Your side of each PR: when it came round to you and how long till you answered, and how long till your first review. */
function prsOf(logs) {
  const rounds = [];
  const reviews = [];

  for (const log of Object.values(logs || {})) {
    for (const round of log.r || []) {
      const at = Date.parse(round.from);

      rounds.push({ at, hours: round.end && round.how === 'answered' ? (Date.parse(round.end) - at) / HOUR_MS : null });
    }

    const events = [...(log.ev || [])].sort((left, right) => Date.parse(left.a) - Date.parse(right.a));
    const opened = events.find(event => event.k === 'opened');
    const first = events.find(event => event.k === 'review' && !event.w); // one with no name is yours

    if (opened?.w && first) {
      const at = Date.parse(first.a);

      reviews.push({ at, hours: (at - Date.parse(opened.a)) / HOUR_MS });
    }
  }

  return { rounds, reviews };
}

/** Kept by the board's own rule: written beside itself and renamed over, this user's alone. */
function keep(name, value) {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const file = join(DIR, name);

  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

const changesKept = () => readJson(join(DIR, 'changes.json'), []);
const trialsKept = () => readJson(join(DIR, 'trials.json'), []);

/** A change against its figure: the weeks before its own, those after, and what may be said of it. */
export function judge(change, weeks) {
  const its = monday(Date.parse(`${change.on}T12:00:00`));
  const whole = weeks.filter(week => week.whole && week.figures[change.moves] != null);
  const before = whole.filter(week => week.from < its).map(week => week.figures[change.moves]);
  const after = whole.filter(week => week.from > its).map(week => week.figures[change.moves]);
  const now = middle(after);

  if (!before.length) return { before, after, said: 'nothing to hold it to: no whole week before it' };

  if (after.length < AFTER_MIN) {
    return { before, after, said: `too early: ${after.length} whole week${after.length === 1 ? '' : 's'} since` };
  }

  const low = Math.min(...before);
  const high = Math.max(...before);

  if (now >= low && now <= high) return { before, after, said: 'no move: inside the weeks before it' };
  const down = now < low;

  return { before, after, said: down === (change.want === 'down') ? 'moved as wanted' : 'moved the wrong way' };
}

const cell = value => (value == null ? '–' : String(value));
const line = cells => `| ${cells.join(' | ')} |`;
const short = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text).replace(/[\s|]+/g, ' ').trim();
const projectOf = cwd => basename(cwd.split('/.claude/worktrees/')[0]) || 'no folder';
const inFolder = word => !!word.cwd && word.cwd !== SCRATCH_DIR; // the others are your own affairs: not quoted

function printWeeks(weeks) {
  const shown = weeks.slice(-WEEKS_SHOWN);
  const days = shown.at(-1).figures.days;

  console.log(`## The weeks, Monday to Sunday\n
The last column is ${shown.at(-1).whole ? 'the week that ended' : `this week so far (${days} workday${days === 1 ? '' : 's'})`}.\n`);

  console.log(line(['Figure', 'Name', 'Better', ...shown.map(week => week.day)]));
  console.log(line(['---', '---', '---', ...shown.map(() => '---:')]));

  for (const [name, says, better] of FIGURES) {
    console.log(line([says, `\`${name}\``, better, ...shown.map(week => cell(week.figures[name]))]));
  }
}

function printChanges(weeks, uses) {
  console.log('\n## What was changed, and the figure it should move\n');
  const changes = changesKept();

  if (!changes.length) console.log('None is followed yet.');

  for (const change of changes) {
    const { before, after, said } = judge(change, weeks);

    const used = (change.uses || []).map(what => {
      const times = uses.filter(use => use.what === what && use.day >= change.on);

      return `${what} ${times.reduce((sum, use) => sum + use.times, 0)}×`;
    });

    console.log(
      `- **${change.id}** (${change.on}) ${change.what} — \`${change.moves}\` should go ${change.want}. Before: ${before.join(', ') || '–'}. After: ${after.join(', ') || '–'}. ${said}.${used.length ? ` Used since: ${used.join(', ')}.` : ''}`,
    );
  }
}

/** What is on trial: on how many of its days each part was used, and, over, which of them were not enough. */
function printTrials(uses, today) {
  const trials = trialsKept();

  if (trials.length) console.log('\n## On trial\n');

  for (const { id, on, until, least, what, uses: parts } of trials) {
    const inIt = uses.filter(use => use.day >= on && use.day <= until);

    const rows = parts.map(part => {
      const its = inIt.filter(use => use.what === part && use.times > 0);

      return { part, days: new Set(its.map(use => use.day)).size, times: its.reduce((sum, use) => sum + use.times, 0) };
    });

    const few = rows.filter(row => row.days < least).map(row => row.part);

    const said =
      today <= until
        ? `Not over: say nothing of it before ${until} is past.`
        : !inIt.length
          ? 'Nothing at all was counted in those days, so it says nothing: ask for new ones.'
          : `Over. Show these counts first, and ask which to take out: ${few.join(', ') || 'none was used too little'}. They decide.`;

    console.log(
      `- **${id}** (${on} to ${until}) ${what} A part stays when it was used on ${least} of those days. ${rows
        .map(row => `${row.part} on ${row.days} (${row.times}×)`)
        .join(', ')}. ${said}`,
    );
  }
}

/** The plugins' places, and their tabs beside a chat, over all the days kept, the one opened on most of them first: whether
 *  a place stays is asked of weeks, not of one. The board's own tabs have no plugin in their name. */
function placesOpened(uses) {
  const places = new Map();

  for (const { what, day, times } of uses) {
    if (!times || !/^(?:place:|tab:[a-z0-9]+-)/.test(what)) continue;
    const name = what.replace(/^place:/, '').replace(/^tab:(.*)/, '$1 beside a chat');
    const had = places.get(name) || { name, days: new Set(), times: 0 };

    had.days.add(day);
    had.times += times;
    places.set(name, had);
  }

  return [...places.values()]
    .map(place => ({ ...place, days: place.days.size }))
    .sort((left, right) => right.days - left.days || right.times - left.times);
}

function printUses(uses, from) {
  const since = dayOf(from);
  const counts = new Map();

  for (const use of uses.filter(one => one.day >= since)) {
    const had = counts.get(use.what) || { times: 0, failed: 0 };

    counts.set(use.what, { times: had.times + use.times, failed: had.failed + use.failed });
  }

  const samples = counts.get('now:samples')?.times;
  const now = name => tenth((counts.get(`now:${name}`)?.times || 0) / samples);

  const rows = [...counts]
    .filter(([what]) => !/^(?:now|place):/.test(what))
    .sort((left, right) => right[1].times - left[1].times);

  console.log(`\n## What you used, since ${since}\n`);
  if (!uses.length) return console.log('Nothing is counted: Settings › Usage › What you open and press is off.');

  console.log(
    `Counted since ${uses[0].day}. ${rows
      .map(([what, { times }]) => `${what} ${times}`)
      .slice(0, 40)
      .join(', ')}.`,
  );

  const failed = rows.filter(([, { failed: bad }]) => bad);

  if (failed.length) {
    console.log(`Failed: ${failed.map(([what, use]) => `${what} ${use.failed} of ${use.times}`).join(', ')}.`);
  }

  const opened = placesOpened(uses);

  if (opened.length) {
    const said = opened.map(({ name, days, times }) => `${name} on ${days} day${days === 1 ? '' : 's'} (${times}×)`);

    console.log(
      `Plugins' places and tabs opened since ${uses[0].day}: ${said.join(', ')}. One not named was never opened.`,
    );
  }

  if (samples) {
    console.log(`At any minute: ${now('asking')} asking, ${now('clauding')} at work, ${now('ready')} ready.`);
  }
}

function printAsks(words) {
  const kinds = new Map();

  for (const word of words.filter(one => one.ask && yesable(one.ask))) {
    const kind = askKind(word.ask);
    const row = kinds.get(kind) || { you: 0, yes: 0, covered: 0, board: 0 };

    if (word.by === 'typed') row.board++;
    else if (word.by === 'you') {
      row.you++;
      if (saidYes(word.words)) row.yes++;
      if (asksToSend(word.ask)) row.covered++;
    }

    kinds.set(kind, row);
  }

  console.log('\n## Questions a yes answers, by what they are about\n');
  console.log(line(['About', 'You answered', 'With a yes', 'A standing yes can take, at most', 'The board answered']));
  console.log(line(['---', '---:', '---:', '---:', '---:']));

  for (const [kind, row] of [...kinds].sort((left, right) => right[1].you - left[1].you)) {
    console.log(line([kind, row.you, row.yes, row.covered, row.board]));
  }
}

function printWords(words) {
  const yours = words.filter(word => word.by === 'you' && inFolder(word) && word.words.length <= SAID_MAX);

  const plain = text =>
    text
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[^\p{L}\p{N}' /-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const times = new Map(); // what was said → the chats it was said in

  const note = (said, chat) => {
    if (!times.has(said)) times.set(said, new Map());
    times.get(said).set(chat, (times.get(said).get(chat) || 0) + 1);
  };

  for (const word of yours) {
    const said = plain(word.words);
    const parts = said.split(' ');

    if (said && said.length <= SHORT) note(said, word.chat);
    else for (let at = 0; at + 4 <= parts.length; at++) note(`…${parts.slice(at, at + 4).join(' ')}…`, word.chat);
  }

  const often = [...times]
    .map(([said, chats]) => ({
      said,
      chats: chats.size,
      times: [...chats.values()].reduce((sum, one) => sum + one, 0),
    }))
    .filter(one => one.chats >= 3)
    .sort((left, right) => right.times - left.times)
    .slice(0, 30);

  console.log('\n## What you say again and again (in three chats or more)\n');
  console.log(often.map(one => `“${one.said}” ${one.times}×`).join(', ') || 'Nothing.');

  const row = word =>
    `- ${projectOf(word.cwd)}, ${dayOf(word.at)}, ${Math.round(word.waited / 60_000)} min: “${short(word.ask, 200)}” → “${short(word.words, 90)}”`;

  const late = yours
    .filter(word => word.ask && word.waited < 12 * HOUR_MS && isGo(word.words))
    .sort((left, right) => right.waited - left.waited);

  const other = yours.filter(
    word => word.ask && yesable(word.ask) && !saidYes(word.words) && word.waited < 12 * HOUR_MS,
  );

  const step = Math.max(1, Math.floor(other.length / 10));

  console.log('\n## Go-aheads that waited longest\n');
  console.log(late.slice(0, 8).map(row).join('\n') || 'None.');
  console.log(`\n## Questions a yes would have answered, and you said something else (${other.length}, ten of them)\n`);

  console.log(
    other
      .filter((_, index) => index % step === 0)
      .slice(0, 10)
      .map(row)
      .join('\n') || 'None.',
  );
}

function printLoops(runs, state, from) {
  const { auto = {}, loops = [] } = readJson(CONFIG_FILE, {});

  console.log('\n## What goes on without you\n');

  for (const [id, list] of Object.entries(runs)) {
    const lately = list.filter(run => Date.parse(run.at) >= from && id !== LOOP);

    if (!lately.length) continue;
    const count = test => lately.filter(test).length;

    console.log(
      `- ${lately.at(-1).name || id}: ${lately.length} runs, ${count(run => run.found)} found something, ${count(run => run.ok === false)} failed, ${count(run => run.landed === 'sent')} sent by themselves.`,
    );
  }

  const on = loops.filter(loop => loop.on !== false).map(loop => loop.name);

  console.log(
    `- Loops on: ${on.join(', ') || 'none'}. Off: ${
      loops
        .filter(loop => loop.on === false)
        .map(loop => loop.name)
        .join(', ') || 'none'
    }.`,
  );

  console.log(
    `- Habits: looks ${auto.looks?.on === false ? 'off' : 'on'}, a cut reply goes on ${auto.pickup?.on === false ? 'off' : 'on'}, early reading ${auto.early?.on ? 'on' : 'off'}, standing yeses ${auto.always?.length || 0}, gathered banners ${state.gather ? 'on' : 'off'}.`,
  );
}

function printLast(runs, words) {
  // one of today's is this one again: nothing in it was passed over yet
  const past = (runs[LOOP] || []).filter(run => run.ok && run.report && dayOf(Date.parse(run.at)) < dayOf(Date.now()));

  console.log('\n## The assessments before this one\n');
  if (!past.length) console.log('None: this is the first.');

  for (const run of past.slice(-3)) {
    const answers = words
      .filter(word => word.chat === run.session && word.by === 'you')
      .map(word => `“${short(word.words, 160)}”`);

    console.log(`### ${run.at.slice(0, 10)}\n\n${short(run.said || '', 300)}\n`);
    if (run === past.at(-1)) console.log(`${run.report.slice(0, 6000).replace(/^#/gm, '####')}\n`);
    console.log(answers.length ? `You answered it: ${answers.join(', ')}.\n` : 'You said nothing to it in its chat.\n');
  }
}

const isDay = day => /^\d{4}-\d\d-\d\d$/.test(day) && Date.parse(day) > 0;

const wrongName = id => !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) && 'a change’s name is small letters, digits and dashes';

function refuse(wrong) {
  console.error(wrong);
  process.exit(2);
}

/** Parts tried between two days, or their line put right. */
function addTrial({ trial: id, on = dayOf(Date.now()), until, least = '4', what, uses = [] }) {
  const wrong =
    wrongName(id) ||
    (!(isDay(on) && isDay(until) && on <= until) && '--on and --until are days, 2027-01-04 and 2027-01-15') ||
    (!(Number(least) > 0) && '--least is how many days') ||
    (!uses.length && '--uses names each part, as Settings › Usage counts it') ||
    (!what && '--what says what is on trial');

  if (wrong) refuse(wrong);
  const trial = { id, on, until, least: Number(least), what, uses };

  keep('trials.json', [...trialsKept().filter(one => one.id !== id), trial]);
  console.log(`${id} is on trial from ${on} to ${until}.`);
}

/** A change followed from now on, or its line put right. */
function addChange(values) {
  const { change: id, on = dayOf(Date.now()), moves, want, what, uses = [] } = values;
  const figure = FIGURES.find(([name]) => name === moves);

  const wrong =
    wrongName(id) ||
    (!figure && `--moves is one of ${FIGURES.map(([name]) => name).join(', ')}`) ||
    (!['down', 'up'].includes(want) && '--want is down or up') ||
    (!isDay(on) && '--on is a day, 2026-12-24') ||
    (!what && '--what says what was changed');

  if (wrong) refuse(wrong);

  keep('changes.json', [...changesKept().filter(change => change.id !== id), { id, on, moves, want, what, uses }]);
  console.log(`${id} is followed: ${moves} should go ${want}, from ${on}.`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      change: { type: 'string' },
      trial: { type: 'string' },
      until: { type: 'string' },
      least: { type: 'string' },
      on: { type: 'string' },
      moves: { type: 'string' },
      want: { type: 'string' },
      what: { type: 'string' },
      uses: { type: 'string', multiple: true },
      drop: { type: 'string' },
    },
  });

  if (values.change) return addChange(values);
  if (values.trial) return addTrial(values);

  if (values.drop) {
    for (const [name, kept] of /** @type {const} */ ([
      ['changes.json', changesKept()],
      ['trials.json', trialsKept()],
    ])) {
      if (kept.some(one => one.id === values.drop)) {
        keep(
          name,
          kept.filter(one => one.id !== values.drop),
        );
      }
    }

    return console.log(`${values.drop} is no longer followed.`);
  }

  const now = Date.now();
  const oldest = monday(now - KEPT_DAYS * DAY_MS, 1); // the first week whose transcripts are all still there
  const state = readJson(STATE_FILE, {});
  const { runs = {} } = readJson(join(dirname(STATE_FILE), 'loops.json'), {});
  const [chats, db] = await Promise.all([readChats(PROJECTS_DIR, oldest), readDb(DB, oldest)]);
  const all = { chats, db, log: readLog(LOG, oldest), ...prsOf(state.prLogs) };
  const kept = readJson(join(DIR, 'weeks.json'), {});
  const weeks = [];

  for (let from = oldest; from <= now; from = monday(from, 1)) {
    const to = monday(from, 1);
    const figures = figuresOf(all, from, Math.min(to, now));

    if (to <= now) kept[dayOf(from)] = figures;
    else if (figures.days) weeks.push({ day: dayOf(from), from, whole: false, figures });
  }

  keep('weeks.json', kept);

  for (const [day, figures] of Object.entries(kept)) {
    weeks.push({ day, from: monday(Date.parse(`${day}T12:00:00`)), whole: true, figures });
  }

  weeks.sort((left, right) => left.from - right.from);
  if (!weeks.length) return console.log('No week to say anything of yet.');

  // what is quoted is the last whole week's, and this one's so far
  const from = monday(now, -1);
  const words = chats.words.filter(word => word.at >= from);

  console.log(`# The figures, ${dayOf(now)}\n`);
  printWeeks(weeks);
  printChanges(weeks, db?.uses || []);
  printTrials(db?.uses || [], dayOf(now));
  printUses(db?.uses || [], from);
  printAsks(words);
  printWords(words);
  printLoops(runs, state, from);
  printLast(runs, chats.words);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
