// The pond of the PRs place. Where its fish are is numbers alone (public/lazy/pond.js), so it is stocked and swum here:
// deeper for a longer wait, longer for more lines, the same pond from the same PRs, a school together, nobody out of the
// water or under the depths' names, and a press finds the fish that is there. How many lines a PR changes is asked of GitHub
// by its own call (server/prs/lines.mjs): once a commit, for PRs alone, and one GitHub would not give is no zero.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { startTestServer, waitFor } from '../lib/testserver.mjs';
import { prDesk, prUrl } from '../scripts/pr-desk.mjs';

// by its address, so that tsc checks it where the browser's types are (public/lazy/tsconfig.json) and not here
const { depthOf, lengthOf, Pond } = await import(new URL('../public/lazy/pond.js', import.meta.url).href);

const pr = (key, more = {}) => ({ key, school: '', days: 1, lines: 40, talk: 0, step: 'review', ...more });

const filled = (prs, width = 600, height = 800) => {
  const pond = new Pond();

  pond.stock(prs);
  pond.size(width, height);
  pond.swim(3, 0.03);
  return pond;
};

test('deeper for a longer wait, and longer for more lines; one not measured yet is between', () => {
  const days = [0, 0.1, 1, 3, 7, 14, 30, 45];
  const depths = days.map(depthOf);

  assert.deepEqual(
    depths,
    [...depths].sort((left, right) => left - right),
  );

  assert.deepEqual([depthOf(-1), depthOf(0), depthOf(45), depthOf(900)], [0, 0, 1, 1]);
  assert.ok(lengthOf(0) < lengthOf(100) && lengthOf(100) < lengthOf(2000));
  assert.equal(lengthOf(1e6), lengthOf(1e9), 'none fills the pond');
  assert.ok(lengthOf(null) > lengthOf(0) && lengthOf(null) < lengthOf(1000));
});

test('the same PRs are the same pond, everybody in the water, and few on each other', () => {
  const prs = Array.from({ length: 60 }, (_, at) =>
    pr(`pr${at}`, { school: at < 20 ? 'joel' : at % 3 ? '' : 'mara', days: (at * 7) % 50, lines: (at * 97) % 3000 }),
  );

  for (const [width, height] of [
    [340, 420],
    [600, 800],
    [1100, 900],
  ]) {
    const pond = filled(prs, width, height);
    const places = () => pond.fish.map(one => [one.homeX, one.homeY, one.goal]);

    assert.deepEqual(
      places(),
      filled(prs, width, height).fish.map(one => [one.homeX, one.homeY, one.goal]),
    );

    for (let at = 0; at < 300; at++) pond.swim(3 + at / 10, 0.1);

    for (const one of pond.fish) {
      assert.ok(Object.values(one).every(held => typeof held !== 'number' || Number.isFinite(held)));
      assert.ok(one.x > 60 && one.x < width, `${one.key} is at ${one.x} of ${width}`);
      assert.ok(one.y > 26 && one.y < height - 60, `${one.key} is ${one.y} down of ${height}`);
    }
  }

  const pond = filled(prs);
  const joels = pond.fish.filter(one => one.school === 'joel');

  assert.equal(new Set(joels.map(one => one.way)).size, 1, 'a school turns as one');
});

test('a press finds the fish that is there, the nearest of two, and nothing in the water between', () => {
  const pond = filled([pr('new', { days: 0 }), pr('old', { days: 40, lines: 900 })]);
  const [fresh, old] = pond.fish;

  assert.equal(pond.hit(fresh.x, fresh.y).key, 'new');
  assert.equal(pond.hit(old.x + old.long * 0.4, old.y).key, 'old');
  assert.equal(pond.hit(300, (fresh.y + old.y) / 2), null);
});

test('one that was there goes on from where it is, and a new one is at its place', () => {
  const pond = filled([pr('one', { days: 1 })]);
  const { y } = pond.fish[0];

  pond.stock([pr('one', { days: 20 }), pr('two', { days: 20 })]);
  pond.swim(3.03, 0.03);
  const [one, two] = pond.fish;

  assert.ok(one.y > y && one.y < y + 60, 'on its way down');
  assert.ok(two.y > one.y + 100, 'there at once');
  for (let at = 0; at < 100; at++) pond.swim(3 + at / 10, 0.1);
  assert.ok(Math.abs(pond.fish[0].y - pond.fish[0].homeY) < 4, 'and down');
});

test('the lines of a PR: asked once a commit, many in a call, and only of PRs', async () => {
  const board = prDesk();
  const srv = await startTestServer({ env: board.env });
  const asked = () => board.asked().filter(line => line.startsWith('lines'));
  const lines = urls => srv.post('api/prs/lines', { urls });
  const [first, second, none] = ['acme/widgets#61', 'acme/widgets#72', 'acme/widgets#9999'].map(prUrl);

  try {
    await srv.api('api/prs/desk?read=open');

    await waitFor(async () => (await srv.api('api/prs/desk')).body.rows.filter(row => row.looked).length > 8, {
      what: 'the list',
    });

    const { body } = await lines([first, second, none, first, 'https://example.com/pull/1', 7]);

    assert.deepEqual(body.lines, { [first]: 17, [second]: 7, [none]: null });
    assert.deepEqual(asked(), ['lines 3']);
    assert.deepEqual((await lines([second, first])).body.lines, { [second]: 7, [first]: 17 });
    assert.equal(asked().length, 1, 'known');

    // another commit on one of them: that one alone
    board.write(prs => {
      Object.assign(prs['acme/widgets#72'], { headRefOid: board.oid('72c'), updatedAt: board.iso(0) });
      prs['acme/widgets#72'].look.additions = 90;
    });

    await waitFor(
      async () => {
        const { body: list } = await srv.api('api/prs/desk?read=now');

        return list.rows.find(row => row.url === second).head === board.oid('72c');
      },
      { what: 'its new commit' },
    );

    assert.deepEqual((await lines([first, second])).body.lines, { [first]: 17, [second]: 90 });
    assert.deepEqual(asked(), ['lines 3', 'lines 1']);

    // GitHub away: said, and nothing of it kept
    writeFileSync(board.env.FAKEGH_FAIL, 'HTTP 502: Bad Gateway');
    const third = prUrl('acme/bravo#18');

    assert.equal((await lines([third])).status, 502);
    rmSync(board.env.FAKEGH_FAIL);
    assert.deepEqual((await lines([third])).body.lines, { [third]: 1 });
    assert.deepEqual((await lines('all of them')).body.lines, {});
  } finally {
    await srv.stop();
  }
});
