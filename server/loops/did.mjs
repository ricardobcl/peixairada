// What each thing that goes on without you did in the last seven days (2026-12-24), in a line for its sentence in Loops:
// how often, and what of it reached you. Read off the runs the store keeps; '' for a week with none.
import { autoOf, LOOKS_ID } from '../auto.mjs';
import { setup } from '../setup.mjs';
import { runSaid } from './engine.mjs';
import { REVIEW_ID } from './goals/desk.mjs';
import { goalOf } from './goals/items.mjs';
import { reviews } from './goals/kinds.mjs';
import { runsOf } from './store.mjs';

const WEEK_MS = 7 * 86_400_000;

const several = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const lately = (runs, now) => runs.filter(run => run.end && run.why !== 'try' && Date.parse(run.at) > now - WEEK_MS);
const count = (runs, test) => runs.filter(test).length;
const said = parts => parts.filter(Boolean).join(', ');
const failed = runs => count(runs, run => run.ok === false) && `${count(runs, run => run.ok === false)} failed`;

/** The runs behind one of the board's own habits, or a standing yes. */
export const habitRuns = id =>
  id === 'early'
    ? runsOf(REVIEW_ID).filter(run => run.why === 'early')
    : id === 'looks'
      ? runsOf(LOOKS_ID)
      : runsOf(id);

/** The same for its page in Loops: each with the PR it was of, while the board still has it. */
export function habitRunsSaid(id) {
  const items = id === 'early' ? goalOf(REVIEW_ID).items : [];

  return habitRuns(id).map(run => {
    const of = items.find(item => item.id === run.item);

    return { ...runSaid(run), ...(of && { url: of.url, title: of.title }) };
  });
}

function goalDid(loop, runs) {
  const asked = count(runs, run => run.landed === 'ask' && run.ok !== false);

  if (loop.goal === 'env') {
    const clean = count(runs, run => run.ok !== false && run.landed !== 'ask');

    return said([clean && `${clean} clean`, asked && `${asked} asked you`, failed(runs)]);
  }

  // git alone, or a claude for a conflict
  if (loop.goal === 'rebase') {
    const alone = count(runs, run => run.ok !== false && !run.session);
    const settled = count(runs, run => run.ok !== false && !!run.session);

    return said([
      alone && `${several(alone, 'rebase')} with no conflict`,
      settled && `${several(settled, 'conflict')} settled`,
      failed(runs),
    ]);
  }

  if (reviews(loop)) {
    const ready = count(runs, run => run.sends === 'approve');

    return said([
      `${several(runs.length, 'round')} on ${several(new Set(runs.map(run => run.item)).size, 'PR')}`,
      ready && `${ready} found ready`,
      failed(runs),
    ]);
  }

  return said([several(runs.length, 'round'), asked && `${asked} asked you`, failed(runs)]);
}

/** A loop's last seven days. */
export function didOf(loop, now = Date.now()) {
  const runs = lately(runsOf(loop.id), now);

  if (!runs.length) return '';
  if (loop.do === 'goal') return goalDid(loop, runs);
  if (loop.do === 'asker') return several(runs.length, 'reminder');
  const found = count(runs, run => !!run.found);

  return said([several(runs.length, 'run'), found && `${found} found something`, failed(runs)]);
}

/** The board's own habits and your standing yeses: as they stand, and what each did. */
export function autoSaid(now = Date.now()) {
  const auto = autoOf(setup);
  const looks = lately(habitRuns('looks'), now);
  const early = lately(habitRuns('early'), now);
  const picked = lately(habitRuns('pickup'), now);
  const told = count(looks, run => run.landed === 'told');
  const ready = count(early, run => run.sends === 'approve');

  return {
    looks: {
      ...auto.looks,
      did: looks.length ? said([several(looks.length, 'look'), `${told || 'none'} had something for you`]) : '',
    },
    pickup: { ...auto.pickup, did: picked.length ? said([`${picked.length} picked up`, failed(picked)]) : '' },
    early: {
      ...auto.early,
      did: early.length
        ? said([`${early.length} read`, ready && `${ready} of them ready as they were`, failed(early)])
        : '',
    },
    always: auto.always.map(rule => {
      const sent = lately(habitRuns(rule.id), now);

      return { ...rule, did: sent.length ? `${sent.length} sent` : '' };
    }),
  };
}
