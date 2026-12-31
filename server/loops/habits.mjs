// What you repeat by hand, offered as a loop (2026-12-24): one line on Home, at most one a day. It counts the words you
// typed into your chats in the last week, which the transcripts already have (`session.said`): no claude reads them, and
// nothing of them is kept or leaves the Mac. Four things are noticed, each only while nothing does it for you yet:
//   · rebase — asked for in chats, over two PRs or more → keep my open PRs rebased
//   · early  — a review of a PR you were asked for on GitHub, asked of a chat later → read it as soon as it is asked
//   · again  — "check again", while the chats that wait do not look by themselves → they do
//   · words  — the same words, on three days or more at about the same time in one project → a clock says them
// One that stands is there for its day; passed by, it rests a week. Never is by what it does, or by its words however
// they are put (`alike`), and stays.
import { autoOf } from '../auto.mjs';
import { prStatus } from '../prs/status.mjs';
import { projectDir } from '../sessions.mjs';
import { setup } from '../setup.mjs';
import { indexing, prLogs, sessions, trialOn } from '../state.mjs';
import { boardLoops, sayLoops } from './engine.mjs';
import { prsIn, reviewIn } from './goals/kinds.mjs';
import { hiddenRun, saveStore, store } from './store.mjs';

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const TICK_MS = Number(process.env.HABITS_MS || 10 * 60_000);
const REST_MS = WEEK_DAYS * DAY_MS;
const TIMES_MIN = 3; // by hand this often is a habit
const ORDER_MAX = 300; // characters: a word to a chat, not a page pasted into it
const SAME_MS = 90 * 60_000; // "about the same time": this far from the middle one, at most

/** The start of a day, `back` days before now. */
export const dayStart = (now, back = 0) => {
  const date = new Date(now);

  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - back);
  return date.getTime();
};

export const weekStart = now => dayStart(now, WEEK_DAYS - 1);

const several = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** Your words of the last week, each once however many copies of a chat have it. @returns {{ at: number, text: string,
 *  chat: any }[]} */
export function wordsLately(now) {
  const since = weekStart(now);
  const all = new Map();

  for (const session of sessions.values()) {
    if (!session.said?.length || hiddenRun(session.id)) continue;

    for (const { at, text } of session.said) {
      if (at >= since && at <= now) all.set(`${at}|${text}`, { at, text, chat: session });
    }
  }

  return [...all.values()].sort((left, right) => left.at - right.at);
}

/** The PRs a word of yours is about: those it names, else its chat's own when it has one alone. */
export function prsOf({ text, chat }) {
  const named = prsIn(text);

  if (named.length) return named;
  const own = (chat.prs || []).filter(pr => pr.home);

  return own.length === 1 ? [own[0].url] : [];
}

/** The words that ask for a rebase. */
export const rebaseWords = words =>
  words.filter(({ text }) => text.length <= ORDER_MAX && /\brebas(?:e|ed|ing|a|ar)\b/i.test(text));

const AGAIN =
  /^\W*(?:(?:ok|and|now|please|can you)\W+)*(?:(?:check|look|review|verify)\b.{0,40}\bagain\b|re-?(?:check|review)\b)|\b(?:vê|verifica|revê|check|review)\b.{0,40}\b(?:outra vez|de novo|novamente)\b/iu;

const median = list => [...list].sort((left, right) => left - right)[Math.floor(list.length / 2)];
const ago = ms => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : `${Math.round(ms / 3_600_000)} h`);

const tokens = text =>
  new Set(
    text
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, ' ')
      .match(/\p{L}{2,}/gu) || [],
  );

/** Two ways of saying one thing: half of their words are the same. */
export function alike(left, right) {
  const [one, other] = [tokens(left), tokens(right)];
  const both = [...one].filter(word => other.has(word)).length;

  return both > 0 && both / new Set([...one, ...other]).size >= 0.5;
}

const minuteOf = at => new Date(at).getHours() * 60 + new Date(at).getMinutes();

const clock = minutes =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** The same words on three days or more, at about the same time, in one project: the oftenest. */
function sameWords(words) {
  const groups = [];

  for (const word of words) {
    // three words or more: a yes, a "push it" is an answer, not a habit
    if (word.text.length > ORDER_MAX || tokens(word.text).size < 3 || prsIn(word.text).length) continue;
    const cwd = projectDir(word.chat.cwd);

    if (!cwd) continue;
    const group = groups.find(one => one.cwd === cwd && alike(one.words[0].text, word.text));

    if (group) group.words.push(word);
    else groups.push({ cwd, words: [word] });
  }

  return groups
    .map(({ cwd, words: said }) => {
      const middle = median(said.map(({ at }) => minuteOf(at)));
      const near = said.filter(({ at }) => Math.abs(minuteOf(at) - middle) * 60_000 <= SAME_MS);
      const days = new Set(near.map(({ at }) => new Date(at).getDay()));

      return { cwd, days, text: near.at(-1)?.text || '', at: Math.floor(middle / 15) * 15 };
    })
    .filter(({ days }) => days.size >= TIMES_MIN)
    .sort((left, right) => right.days.size - left.days.size)[0];
}

/** Each habit: whether something does it already, what the week has of it, and what a yes makes. */
const KINDS = {
  rebase: {
    done: () =>
      !trialOn('kinds') || boardLoops().some(loop => loop.goal === 'rebase' || (loop.goal === 'mine' && loop.on)),

    find(words) {
      const asked = rebaseWords(words);
      const prs = new Set(asked.flatMap(prsOf));

      return asked.length >= TIMES_MIN && prs.size > 1
        ? {
            times: asked.length,
            says: `You typed “rebase” ${asked.length} times in the last week, for ${prs.size} PRs`,
            asks: 'Keep your open PRs rebased? A clean rebase is pushed, after 5 min in the outbox. A conflict it had to settle asks you.',
          }
        : null;
    },

    make: () => ({ loop: { do: 'goal', goal: 'rebase', args: {} } }),
  },

  early: {
    done: () => autoOf(setup).early.on,

    find(words) {
      const waited = new Map();

      for (const { text, at } of words) {
        const url = reviewIn(text);

        if (!url || waited.has(url) || prStatus.get(url)?.facts?.mine) continue;

        const asked = (prLogs[url]?.ev || [])
          .filter(entry => entry.k === 'ask' && Date.parse(entry.a) < at)
          .map(entry => Date.parse(entry.a));

        if (asked.length) waited.set(url, at - Math.max(...asked));
      }

      return waited.size >= TIMES_MIN
        ? {
            times: waited.size,
            says: `You asked for a review of ${waited.size} PRs in the last week, ${ago(median([...waited.values()]))} after each was asked of you, on the median`,
            asks: 'Have a PR read as soon as somebody asks for your review? Nothing is posted: what Claude would say waits for you in PRs.',
          }
        : null;
    },

    make: () => ({ auto: { early: { ...autoOf(setup).early, on: true } } }),
  },

  again: {
    done: () => autoOf(setup).looks.on,

    find(words) {
      const asked = words.filter(({ text }) => text.length <= ORDER_MAX && AGAIN.test(text));

      return asked.length >= TIMES_MIN
        ? {
            times: asked.length,
            says: `You typed “check again” ${asked.length} times in the last week, in ${several(new Set(asked.map(({ chat }) => chat.id)).size, 'chat')}`,
            asks: 'Have a chat that waits on somebody look again by itself, once its PR moves?',
          }
        : null;
    },

    make: () => ({ auto: { looks: { ...autoOf(setup).looks, on: true } } }),
  },

  words: {
    done: found => boardLoops().some(loop => loop.prompt && alike(loop.prompt, found.text)),

    find(words) {
      const same = sameWords(words);

      if (!same) return null;
      const weekdays = [...same.days].every(day => day > 0 && day < 6);
      const said = same.text.length > 80 ? `${same.text.slice(0, 80).trim()}…` : same.text;
      const project = same.cwd.split('/').at(-1);

      return {
        times: same.days.size,
        text: same.text,
        cwd: same.cwd,
        cron: `${same.at % 60} ${Math.floor(same.at / 60)} * * ${weekdays ? '1-5' : '*'}`,
        says: `You typed “${said}” on ${same.days.size} days in the last week, around ${clock(same.at)}, in ${project}`,
        asks: `Have it run ${weekdays ? 'on weekdays' : 'every day'} at ${clock(same.at)}? It only reads, and leaves what it found here.`,
      };
    },

    make: found => ({
      loop: {
        name: found.text.slice(0, 40).trim(),
        do: 'read',
        prompt: found.text,
        cwd: found.cwd,
        when: { cron: found.cron },
        land: 'home',
      },
    }),
  },
};

const isNever = (kind, found) =>
  store.habits.never.some(one => one.kind === kind && (kind !== 'words' || alike(one.words || '', found.text)));

/** The week's habits that nothing does yet and you did not turn down, the oftenest first. */
export function noticed(now = Date.now()) {
  const words = wordsLately(now);

  return Object.entries(KINDS)
    .map(([kind, { find, done }]) => {
      const found = find(words);

      return found && !isNever(kind, found) && !done(found) ? { kind, ...found } : null;
    })
    .filter(Boolean)
    .sort((left, right) => right.times - left.times);
}

let lookedAt = 0;

/** The clock: today's offer, while its day lasts and nothing does it yet; a new one, when today had none. */
export function habitsTick(now = Date.now()) {
  if (indexing || now - lookedAt < TICK_MS) return;
  lookedAt = now;
  const { habits } = store;
  const today = dayStart(now);

  if (habits.now) {
    if (habits.now.at >= today && !KINDS[habits.now.kind]?.done(habits.now)) return;
    habits.now = null;
    saveStore();
    sayLoops();
  }

  if (habits.day >= today) return;
  const next = noticed(now).find(({ kind }) => !(now - habits.last[kind] < REST_MS));

  if (!next) return;
  habits.now = { ...next, at: now };
  habits.day = today;
  habits.last[next.kind] = now;
  saveStore();
  sayLoops();
}

/** What Home says of it, and what a yes would make: the week played back is of that. */
export function habitSaid() {
  const { now } = store.habits;

  return now
    ? {
        kind: now.kind,
        says: now.says,
        asks: now.asks,
        at: new Date(now.at).toISOString(),
        ...KINDS[now.kind].make(now),
      }
    : null;
}

/** Your answer to the offer that stands: `never` keeps it from coming back; either takes it off Home. */
export function habitOver(never) {
  const { habits } = store;

  if (never && habits.now) {
    habits.never.push({ kind: habits.now.kind, words: habits.now.text, at: new Date().toISOString() });
  }

  habits.now = null;
  saveStore();
  sayLoops();
}
