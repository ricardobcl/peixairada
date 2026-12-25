// What held the server up (server/stalls.mjs), as the log says it: a piece by its name, a poll by the step that took it,
// the heartbeat's only where no name accounts for it, and no id of a request's.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { held, routeName, stallWords } from '../server/stalls.mjs';

const busy = ms => {
  for (const until = performance.now() + ms; performance.now() < until;);
  return ms;
};

/** The words without how long: a loaded machine takes longer. */
const said = late => stallWords(late).replace(/\d+ ms/g, 'N ms');

test('a piece that kept the thread is named, once however often', () => {
  assert.equal(
    held('quick', () => busy(1)),
    1,
    'what it runs is handed back',
  );

  assert.equal(said(), '', 'nothing long, nothing said');
  held('sweep', () => busy(60));
  held('sweep', () => busy(60));
  assert.equal(said(), 'N ms by sweep (the longest of 2)');
  assert.equal(said(), '', 'said once');
});

test('a poll is told by the step that took it, or by itself where none did', () => {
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

  held('after', () => busy(60));
  assert.deepEqual(said().split(', ').sort(), ['N ms by after', 'N ms by broken'], 'a throw leaves nothing open');
});

test('the heartbeat speaks only for what has no name, and never for a Mac that slept', () => {
  assert.equal(said(80), 'N ms by something with no name here');
  assert.equal(said(20), '');
  assert.equal(said(3_600_000), '');
  held('sweep', () => busy(60));
  assert.equal(said(55), 'N ms by sweep', 'the same one');
});

test('a request is named by its path’s words alone', () => {
  assert.equal(
    routeName('GET', '/api/sessions/0b1c6c22-7484-4b00-9d11-aa00bb11cc22/messages'),
    'GET /api/sessions/…/messages',
  );

  assert.equal(routeName('POST', '/api/x/acme/Some%20File.txt/more/words'), 'POST /api/x/acme/…');
});
