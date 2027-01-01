// The last seven days with a loop, had it been on (2026-12-24): when it would have run, on what, and whether it would
// have asked you. Read off what the board has: a clock's times, the PRs' history (prLogs), a repo's commits, the words
// you typed. It runs nothing, asks nobody and costs no tokens, so it says when a round would have begun and never what
// it would have found; `note` says which part of the week it cannot know.
// A run is `done` (it would have acted alone), `ask` (a question for you), `off` (nothing to do) or `run` (it would have
// looked: what it would have found is not kept).
import { COMPUTER } from '../../lib/platform.mjs';
import { gitOr, originDefault } from '../changes.mjs';
import { prStatus } from '../prs/status.mjs';
import { prLogs } from '../state.mjs';
import { autoOf } from '../auto.mjs';
import { setup } from '../setup.mjs';
import { dayStart, prsOf, rebaseWords, weekStart, wordsLately } from './habits.mjs';
import { asksOf, prParts, reviews } from './goals/kinds.mjs';
import { nextDue } from './model.mjs';

const BURST_MS = 20 * 60_000; // pushes and words this close together are one round
const NAMED_MAX = 4; // a clock that runs more often than this in a day is a count

/** @typedef {{ at: number, s: string, name: string, why: string }} Run `s`: done · ask · off · run */

const several = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const label = url => prParts(url)?.label || url;
const eventsOf = url => (prLogs[url]?.ev || []).map(entry => ({ ...entry, at: Date.parse(entry.a) }));

const isMine = url =>
  !!prStatus.get(url)?.facts?.mine || (prLogs[url]?.ev || []).some(entry => entry.k === 'opened' && entry.w === '');

const inRepo = (url, repo) => {
  const pr = prParts(url);

  return !repo || (!!pr && `${pr.owner}/${pr.name}`.toLowerCase() === repo.toLowerCase());
};

/** A PR's events as the rounds they would have begun: those close together are one, by its last. */
function rounds(url, state, found) {
  /** @type {Run[]} */
  const runs = [];

  for (const { at, why } of found.sort((left, right) => left.at - right.at)) {
    const last = runs.at(-1);

    if (last && at - last.at < BURST_MS) Object.assign(last, { at, why });
    else runs.push({ at, s: state, name: label(url), why });
  }

  return runs;
}

const during = (since, now) => entry => entry.at >= since && entry.at <= now;

/** Someone else's PRs, reviewed: as each opens, and again when its author pushes or asks. */
function reviewed(urls, state, isIn) {
  const why = { opened: 'opened', ready: 'up for review', push: 'pushed to', ask: 'your review was asked for' };

  return urls.flatMap(url =>
    rounds(
      url,
      state,
      eventsOf(url)
        .filter(entry => isIn(entry) && why[entry.k] && entry.w !== '')
        .map(({ at, k }) => ({ at, why: why[k] })),
    ),
  );
}

/** Your own PRs: what a reviewer or CI said that calls for a fix. */
function looked(urls, isIn) {
  const why = entry =>
    entry.k === 'ci' && entry.s === 'fail'
      ? 'CI went red'
      : entry.k === 'review' && entry.s === 'CHANGES_REQUESTED' && entry.w
        ? `${entry.w} asked for changes`
        : entry.k === 'comment' && entry.w
          ? `${entry.w} commented`
          : '';

  return urls.flatMap(url =>
    rounds(
      url,
      'ask',
      eventsOf(url)
        .filter(entry => isIn(entry) && why(entry))
        .map(entry => ({ at: entry.at, why: why(entry) })),
    ),
  );
}

/** A clock's times since `since`. */
function times(loop, since, now) {
  const all = [];

  for (let at = nextDue(loop, since - 1); at <= now && all.length < 2000; at = nextDue(loop, at)) all.push(at);
  return all;
}

/** A clock that only looks: each day's times, or their count when they are many. @returns {Run[]} */
function looks(loop, since, now, what, more = `${what}s`) {
  const byDay = Map.groupBy(times(loop, since, now), at => dayStart(at));

  return [...byDay.values()].flatMap(list =>
    list.length > NAMED_MAX
      ? [{ at: list[0], s: 'run', name: several(list.length, what, more), why: '' }]
      : list.map(at => ({ at, s: 'run', name: what, why: '' })),
  );
}

/** An environment rebase at each of its times: to do when the default branch had moved since the time before. */
async function envRuns(loop, since, now) {
  const main = `refs/remotes/origin/${await originDefault(loop.cwd)}`;

  const log = await gitOr(
    loop.cwd,
    ['log', '--no-show-signature', '--first-parent', '--format=%ct', `--since=${since / 1000 - 86_400 * 3}`, main],
    '',
  );

  const landed = log
    .split('\n')
    .filter(Boolean)
    .map(seconds => Number(seconds) * 1000);

  const due = times(loop, since, now);
  const name = loop.cwd.split('/').at(-1);

  return due.map((at, index) => {
    const from = due[index - 1] ?? at - 3 * 86_400_000;
    const count = landed.filter(time => time > from && time <= at).length;

    return {
      at,
      s: count ? 'done' : 'off',
      name,
      why: count ? `${several(count, 'merge')} since the time before` : 'nothing had merged',
    };
  });
}

/** Morning catch at each of its times: what had merged and who had asked since the time before. */
function briefRuns(loop, since, now) {
  const events = Object.keys(prLogs).flatMap(eventsOf);
  const due = times(loop, since, now);

  return due.map((at, index) => {
    const from = due[index - 1] ?? at - 86_400_000;
    const heard = kind => events.filter(entry => entry.k === kind && entry.at > from && entry.at <= at).length;
    const [merged, asked] = [heard('merged'), heard('ask')];
    const why = [merged && `${merged} merged`, asked && `${asked} asked for you`].filter(Boolean).join(', ');

    return { at, s: why ? 'done' : 'off', name: why || 'nothing', why: '' };
  });
}

const PRS_NOTE = 'From the PRs this board knew that week. What a round would have found, only a round can say.';
const CLOCK_NOTE = 'What each run would have found, only a run can say.';

/** What a loop, or one of the board's own habits (`auto`), would have done: its runs, each state's words, a note. */
async function runsOf({ loop, auto }, since, now) {
  const urls = Object.keys(prLogs);
  const isIn = during(since, now);
  const theirs = urls.filter(url => !isMine(url));
  const own = urls.filter(isMine);

  if (auto === 'early') {
    const asked = theirs.flatMap(url =>
      rounds(
        url,
        'ask',
        eventsOf(url)
          .filter(entry => entry.k === 'ask' && isIn(entry))
          .map(({ at }) => ({ at, why: 'your review was asked for' })),
      ),
    );

    return {
      runs: asked,
      words: { ask: 'read, and waiting for you' },
      note: `${PRS_NOTE} At most ${autoOf(setup).early.perDay} a day.`,
    };
  }

  if (auto === 'looks') {
    const seen = theirs.filter(url =>
      (prLogs[url].ev || []).some(entry => entry.w === '' && /^(?:review|comment)$/.test(entry.k)),
    );

    const runs = [...reviewed(seen, 'done', isIn), ...looked(own, isIn).map(run => ({ ...run, s: 'done' }))];

    return { runs, words: { done: 'PRs that moved' }, note: PRS_NOTE };
  }

  if (loop.do === 'brief') {
    return {
      runs: briefRuns(loop, since, now),
      words: { done: 'with something in it', off: 'with nothing' },
      note: `${PRS_NOTE.split('. ')[0]}.`,
    };
  }

  if (loop.do === 'asker') {
    return {
      runs: [],
      note: `It runs when a chat asks while you are away from the ${COMPUTER}, and that is not kept.`,
    };
  }

  if (loop.do !== 'goal') return { runs: looks(loop, since, now, loop.name, 'runs'), note: CLOCK_NOTE };

  if (reviews(loop) && loop.goal !== 'slack') {
    const which =
      loop.goal === 'pr'
        ? urls.filter(url => url === loop.args.url)
        : theirs.filter(url => inRepo(url, loop.args.repo));

    const alone = asksOf(loop) !== 'post';

    return {
      runs: reviewed(which, alone ? 'done' : 'ask', isIn),
      words: { ask: 'to post on your word', done: 'by way of the outbox' },
      note: PRS_NOTE,
    };
  }

  if (loop.goal === 'mine') {
    return {
      runs: looked(
        own.filter(url => inRepo(url, loop.args.repo)),
        isIn,
      ),
      words: { ask: 'a push on your word' },
      note: PRS_NOTE,
    };
  }

  if (loop.goal === 'rebase') {
    const asked = rebaseWords(wordsLately(now)).flatMap(word =>
      prsOf(word)
        .filter(url => inRepo(url, loop.args.repo))
        .map(url => [url, word.at]),
    );

    return {
      runs: [...Map.groupBy(asked, ([url]) => url)].flatMap(([url, list]) =>
        rounds(
          url,
          'done',
          list.map(([, at]) => ({ at, why: 'you asked for its rebase' })),
        ),
      ),
      words: { done: 'asked for by hand' },
      note: 'From the times you typed “rebase”. Which of them had a conflict is not kept: those it would have asked you about.',
    };
  }

  if (loop.goal === 'env') {
    return {
      runs: await envRuns(loop, since, now),
      words: { done: 'with branches to rebase', off: 'with nothing to do' },
      note: 'From what merged in the repo. Which rebase had a conflict to judge, only a rebase can say.',
    };
  }

  if (loop.when.cron) {
    return {
      runs: looks(loop, since, now, 'look at Slack', 'looks at Slack'),
      note: 'What people wrote that week is not read for this.',
    };
  }

  return { runs: [], note: 'It begins with a message you approve, so there is no last week to it.' };
}

/** The last seven days with it: `{ days: [{ at, runs }], said, note }`, today the last. */
export async function weekOf(what, now = Date.now()) {
  const since = weekStart(now);
  /** @type {{ runs: Run[], note: string, words?: Record<string, string> }} */
  const { runs, words = {}, note } = await runsOf(what, since, now);

  const days = Array.from({ length: 7 }, (_, index) => {
    const start = dayStart(now, 6 - index);
    const end = dayStart(now, 5 - index);

    return {
      at: new Date(start).toISOString(),
      runs: runs
        .filter(run => run.at >= start && run.at < end)
        .sort((left, right) => left.at - right.at)
        .map(({ at, s, name, why }) => ({ at: new Date(at).toISOString(), s, name, why })),
    };
  });

  const count = runs.length;

  const parts = Object.entries(words)
    .map(([state, said]) => ({ some: runs.filter(run => run.s === state).length, said }))
    .filter(({ some }) => some);

  // of one sort, they are said once: "3 times: all with something in it"
  const said =
    parts.length === 1
      ? `: ${count > 1 ? 'all ' : ''}${parts[0].said}`
      : parts.length
        ? `: ${parts.map(({ some, said: each }) => `${some} ${each}`).join(', ')}`
        : '';

  const often = count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;

  return {
    days,
    said: count ? `It would have run ${often}${said}.` : 'It would not have run.',
    note,
  };
}
