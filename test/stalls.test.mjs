// What held the server up (server/stalls.mjs), as the log says it: a piece by its name, a poll by the step that took it,
// the heartbeat's only where no name accounts for it, and no id of a request's.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breather, every, held, routeName, stallWords } from '../server/stalls.mjs';
import { waitFor } from '../lib/testserver.mjs';

// Work on a clock of its own: on the machine's, 20 ms of it took 50 where the thread was put aside, and was told too
let clock = 0;

performance.now = () => clock;

const busy = ms => {
  clock += ms;
  return ms;
};

const turned = () => new Promise(resolve => setImmediate(resolve)); // as a poll's next run, or the next request

/** The words without how long: a loaded machine takes longer. */
const said = late => stallWords(late).replace(/\d+ ms/g, 'N ms');

test('a piece that kept the thread is named, once however often', async () => {
  assert.equal(
    held('quick', () => busy(1)),
    1,
    'what it runs is handed back',
  );

  assert.equal(said(), '', 'nothing long, nothing said');
  held('sweep', () => busy(60));
  await turned();
  held('sweep', () => busy(60));
  assert.equal(said(), 'N ms by sweep (the longest of 2)');
  assert.equal(said(), '', 'said once');
});

test('a poll is told by the step that took it, or by itself where none did', async () => {
  held('poll', () => {
    held('one', () => busy(5));
    held('two', () => busy(70));
  });

  assert.equal(said(), 'N ms by poll › two');
  held('poll', () => ['one', 'two', 'three', 'four'].forEach(name => held(name, () => busy(20))));
  assert.equal(said(), 'N ms by poll');

  assert.throws(() =>
    held('broken', () => {
      busy(60);
      throw new Error('no');
    }),
  );

  await turned();
  held('after', () => busy(60));
  assert.deepEqual(said().split(', ').sort(), ['N ms by after', 'N ms by broken'], 'a throw leaves nothing open');
});

test('pieces one after another are told together; slices that let the rest be answered are not', async () => {
  for (const name of ['one', 'two', 'three', 'four']) held(name, () => busy(name === 'three' ? 35 : 20));
  assert.equal(said(95), 'N ms by several in a row, the longest three', 'and not by something with no name');

  held('long', () => busy(60));
  for (let at = 0; at < 4; at++) held('short', () => busy(20));
  await turned();
  assert.equal(said(), 'N ms by several in a row, the longest long, N ms by long', 'one of them long too');

  for (let at = 0; at < 5; at++) {
    held('slice', () => busy(20));
    await turned();
  }

  assert.equal(said(), '');
  held('slice', () => busy(20));
  assert.equal(said(90), 'N ms by something with no name here', 'slices hide nothing');
});

test('the heartbeat speaks only for what has no name, and never for a Mac that slept', () => {
  assert.equal(said(80), 'N ms by something with no name here');
  assert.equal(said(20), '');
  assert.equal(said(3_600_000), '');
  held('sweep', () => busy(60));
  assert.equal(said(55), 'N ms by sweep', 'the same one');
});

test('work of many small pieces lets the rest in between two, once it has had the thread a while', async () => {
  const breathe = breather();
  let turns = 0;

  let beat = setImmediate(function next() {
    turns++;
    beat = setImmediate(next);
  });

  await breathe();
  assert.equal(turns, 0, 'no wait for a piece that took nothing');

  for (let at = 0; at < 20; at++) {
    busy(5);
    await breathe();
  }

  clearImmediate(beat);
  assert.ok(turns >= 5, `${turns} turns of the loop in 100 ms of work`);
});

test('a request is named by its path’s words alone', () => {
  assert.equal(
    routeName('GET', '/api/sessions/0b1c6c22-7484-4b00-9d11-aa00bb11cc22/messages'),
    'GET /api/sessions/…/messages',
  );

  assert.equal(routeName('POST', '/api/x/acme/Some%20File.txt/more/words'), 'POST /api/x/acme/…');
});

test('a clock that throws, or whose promise does, runs again at its time and says so once', async context => {
  const { mock } = context.mock.method(console, 'error', () => {});
  let times = 0;

  const breaks = () => {
    if (++times < 4) throw new Error('no');
  };

  const breaksLater = async () => {
    await null;
    throw new Error('not yet');
  };

  const clocks = [every(breaks, 5), every(breaksLater, 5)];

  try {
    await waitFor(() => times > 5, { every: 10, what: 'the clock going on' });
  } finally {
    clocks.forEach(clearInterval);
  }

  assert.deepEqual(mock.calls.map(call => call.arguments.map(String).join(' ')).sort(), [
    '[peixairada] breaks: Error: no',
    '[peixairada] breaksLater: Error: not yet',
  ]);
});
