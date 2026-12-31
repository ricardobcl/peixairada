// A goal's plan and the words the board writes from it (2026-12-29, server/goal/model.mjs): what a plan has to hold, what
// stays of the parts a chat has, the decisions a part does not know of, a report's four lines. The parts at work: goal.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './env.mjs';
import {
  briefText,
  cutPart,
  decide,
  newsText,
  notTold,
  planned,
  reported,
  sheetText,
  stopSaid,
  tellText,
  waitsFor,
} from '../server/goal/model.mjs';
import { lookIn, lookText, typedIn, typedText } from '../server/transcript/text.mjs';

const at = minute => `2026-12-29T10:${String(minute).padStart(2, '0')}:00.000Z`;

const goalWith = (parts = []) =>
  /** @type {any} */ ({
    ...{ id: 'g', chat: 'main', aim: 'Limits per account', doneWhen: 'every client asks the new service', width: 2 },
    ...{ parts, decisions: [], moves: [], owed: [] },
  });

const asked = (title, more = {}) => ({ title, brief: `Do ${title}`, done_when: 'it is merged', ...more });
const here = folder => (folder === '/nowhere' ? null : folder || '/code/widgets');

test('a plan is taken whole, or not at all', () => {
  const goal = goalWith();

  const { parts } = planned(
    goal,
    [asked('Clients ask it', { after: ['the service'] }), asked('The service', { branch: 'limits/service' })],
    here,
  );

  assert.deepEqual(
    parts.map(({ n, title, folder, branch, after, st }) => ({ n, title, folder, branch, after, st })),
    [
      { n: 1, title: 'Clients ask it', folder: '/code/widgets', branch: 'clients-ask-it', after: [2], st: 'plan' },
      { n: 2, title: 'The service', folder: '/code/widgets', branch: 'limits/service', after: [], st: 'plan' },
    ],
  );

  const no = said => planned(goal, said, here).error;

  assert.match(no([asked('One', { folder: '/nowhere' })]), /“One”: there is no folder \/nowhere/);
  assert.match(no([asked('One'), asked('one')]), /two parts are called “one”/);
  assert.match(no([asked('One', { after: ['Two'] })]), /waits for “Two”, which is no part/);
  assert.match(no([asked('One', { after: ['Two'] }), asked('Two', { after: ['One'] })]), /waits for itself/);
  assert.match(no([asked('One', { brief: ' ' })]), /its brief is empty/);
  assert.match(no(Array.from({ length: 13 }, (_, index) => asked(`Part ${index}`))), /more than 12 parts/);
  assert.match(no([{ brief: 'x' }]), /has no title/);
});

test('a plan said again leaves the parts a chat has, and drops those it no longer names', () => {
  const goal = goalWith();

  goal.parts = planned(goal, [asked('One'), asked('Two'), asked('Three', { after: ['One'] })], here).parts;
  goal.parts[0].st = 'on';
  goal.parts[0].chat = 'c1';
  goal.parts[2].st = 'wait';

  const { parts, begun, gone } = planned(
    goal,
    [asked('Four', { after: ['One'] }), asked('One', { brief: 'another' }), asked('Three', { after: ['One'] })],
    here,
  );

  assert.deepEqual(
    parts.map(({ n, title, st, brief }) => [n, title, st, brief]),
    [
      [1, 'One', 'on', 'Do One'],
      [3, 'Three', 'wait', 'Do Three'],
      [4, 'Four', 'plan', 'Do Four'],
    ],
    'Two had not begun: it goes; a number is never given twice',
  );

  assert.deepEqual([begun, gone], [['One'], []]);

  assert.ok(
    parts[0] === goal.parts[0] && parts[1] === goal.parts[2],
    'the parts themselves: a start holds on to its own',
  );

  // one that waits for its turn, said otherwise, is to be read again; no longer named, it is left out
  const other = planned(goal, [asked('Three', { after: ['One'], brief: 'Another thing' })], here).parts;

  assert.deepEqual([other[1].n, other[1].st], [3, 'plan']);
  const without = planned(goal, [asked('Four')], here);

  assert.deepEqual([without.gone, without.parts.find(({ n }) => n === 3).st], [['Three'], 'cut']);
  assert.equal(goal.parts[2].st, 'wait', 'nothing is changed by the asking');

  goal.parts = parts;
  cutPart(goal, goal.parts[0]);
  assert.deepEqual(waitsFor(goal, goal.parts[2]), [], 'what waits for a part left out waits no longer');
});

test('a goal that goes on takes more parts: the ones done count no longer against the most it may have', () => {
  const goal = goalWith(
    planned(
      goalWith(),
      Array.from({ length: 12 }, (_, one) => asked(`Part ${one + 1}`)),
      here,
    ).parts,
  );

  const add = (...titles) =>
    planned(
      goal,
      titles.map(title => asked(title)),
      here,
    );

  for (const part of goal.parts) Object.assign(part, { st: 'on', chat: `c${part.n}` });
  assert.match(add('One more').error, /more than 12 parts not done/);
  goal.parts[0].landed = at(1);
  assert.equal(add('One more').parts.length, 13);
  assert.match(add('One more', 'And another').error, /more than 12 parts not done/);
  for (const part of goal.parts) part.landed = at(1);
  assert.equal(add(...Array.from({ length: 12 }, (_, one) => `More ${one + 1}`)).parts.length, 24);
});

test('a decision changed names the parts that began before it', () => {
  const goal = goalWith(planned(goalWith(), [asked('One'), asked('Two'), asked('Three')], here).parts);

  Object.assign(goal.parts[0], { st: 'on', told: at(1) });
  Object.assign(goal.parts[1], { st: 'on', told: at(3) });
  const { decision: first } = decide(goal, { text: 'Keep the old column', by: null, at: at(0) });

  assert.deepEqual(notTold(goal, first), [], 'both began after it');
  const { decision } = decide(goal, { text: 'Drop it at once', instead: 1, by: null, at: at(2), said: 'no, drop it' });

  assert.deepEqual([decision.n, decision.was.text], [1, 'Keep the old column']);
  assert.deepEqual(goal.decisions, [decision]);

  assert.deepEqual(
    notTold(goal, decision).map(({ title }) => title),
    ['One'],
  );

  assert.match(tellText([decision]), /- Drop it at once \(before: Keep the old column\)/);
  assert.match(decide(goal, { text: 'x', instead: 7, at: at(4) }).error, /no decision 7/);
  assert.match(decide(goal, { text: '', at: at(4) }).error, /empty/);

  const { decision: own } = decide(goal, { text: 'Two’s own', by: 2, at: at(5) });

  assert.deepEqual(
    notTold(goal, own).map(({ title }) => title),
    ['One'],
    'not the part it was made in',
  );
});

test('a report is four lines, each said', () => {
  const said = {
    ...{ finished: true, done: 'The table', checked: 'npm test: 214 pass' },
    ...{ assumed: 'nothing', open: 'nothing' },
  };

  assert.deepEqual(reported(said, at(1)).report, { ...said, at: at(1) });
  assert.match(reported({ ...said, open: ' ' }, at(1)).error, /open is empty/);
  assert.match(reported({ ...said, finished: undefined }, at(1)).error, /is your part finished/);
  assert.match(reported({ finished: true, done: 'x' }, at(1)).error, /checked, assumed and open are empty/);
});

test('a turn that stopped short is said, a plan’s limit with when it is back', () => {
  const now = new Date(2026, 11, 29, 21, 0).getTime();
  const iso = (...time) => new Date(2026, 11, ...time).toISOString();
  const limit = more => ({ why: 'limit', limit: 'five_hour', resetsAt: null, at: iso(29, 20, 0), ...more });

  assert.equal(stopSaid(limit({ resetsAt: iso(29, 23, 5) }), now), 'stopped on the session limit, back at 23:05');
  assert.match(stopSaid(limit({ resetsAt: iso(30, 1, 0) }), now), /back Wed,? 30, 01:00$/);
  assert.equal(stopSaid(limit({ resetsAt: iso(29, 20, 30) }), now), 'stopped on the session limit, back by now');

  // one that does not say when: a session's five hours at most
  assert.equal(stopSaid(limit({ limit: null }), now), 'stopped on the plan’s limit');
  assert.equal(stopSaid(limit({ limit: null, at: iso(29, 15, 0) }), now), 'stopped on the plan’s limit, back by now');
  assert.equal(stopSaid({ why: 'api', text: '529 · Overloaded' }), 'stopped on an error: 529 · Overloaded');
  assert.equal(stopSaid({ why: 'refusal', text: null }), 'Claude declined to answer');
});

test('what the board types is read back as its own, whatever is in it', () => {
  const goal = goalWith(planned(goalWith(), [asked('One'), asked('Two', { after: ['One'] })], here).parts);

  decide(goal, { text: 'Per account, not per user', by: null, at: at(0) });

  const { report } = reported(
    { finished: true, done: 'The table', checked: 'all green', assumed: 'a day', open: 'nothing' },
    at(1),
  );

  Object.assign(goal.parts[0], { st: 'on', report });
  const built = [{ title: 'One', report, prs: ['https://github.com/acme/widgets/pull/12'] }];
  const brief = briefText(goal, goal.parts[1], { tree: 'two', built });

  assert.match(brief, /The goal: Limits per account\n/);
  assert.match(brief, /- Per account, not per user/);
  assert.match(brief, /Your part: Two\n\nDo Two\n\nIt is done when: it is merged/);
  assert.match(brief, /- One \(https:\/\/github.com\/acme\/widgets\/pull\/12\): The table\. Assumed: a day/);
  assert.match(brief, /worktree of your own, on the branch two/);
  assert.equal(typedIn(typedText(brief, 'a part of a goal, One is merged')).words, brief);

  const { words, why } = newsText(
    goal,
    [
      { k: 'report', n: 1 },
      { k: 'all', n: 0 },
    ].map(one => ({ ...one, at: '' })),
    () => 'widgets#12 merged',
  );

  assert.match(
    words,
    /- “One” reports\.\n {2}Done: The table\n {2}Checked: all green \(the board sees: widgets#12 merged\)/,
  );

  assert.equal(lookIn(lookText(words, why)).words, words);

  const sheet = sheetText(goal, part => ({ k: 'work', said: part.n === 1 ? 'merged' : 'after One' }));

  assert.match(sheet, /1\. Per account, not per user/);
  assert.match(sheet, /- One: merged\n {2}Done: The table/);
  assert.match(sheet, /- Two: after One/);
});
