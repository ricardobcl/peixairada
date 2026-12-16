// The goat (2026-12-16, server/goat.mjs): Ronaldo's official goals read from the article's Career statistics — the
// clubs' Career total and the senior team's Total, never the youth teams' sums —, kept between reads, the last count
// kept through a failed one. Against a fake MediaWiki (scripts/fakes/fakewiki.mjs); a test server's own reads nowhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalsIn } from '../server/goat.mjs';
import { startFakeWiki, statsWikitext } from '../scripts/fakes/fakewiki.mjs';
import { startTestServer, waitFor } from '../lib/testserver.mjs';

test('goat: the clubs’ Career total and the senior team’s Total, figures with commas too', () => {
  assert.deepEqual(goalsIn(statsWikitext(843, 146)), { goals: 989, club: 843, country: 146 });
  assert.deepEqual(goalsIn(statsWikitext(1004, 150)), { goals: 1154, club: 1004, country: 150 }, '1,004 is a figure');
});

test('goat: a page that reads otherwise is no count', () => {
  const text = statsWikitext(843, 146);

  assert.equal(goalsIn(''), null);
  assert.equal(goalsIn(text.replace('Career total', 'Totals')), null, 'no Career total row');

  assert.equal(
    goalsIn(text.replace('[[Portugal national football team|Portugal]]', 'Portugal')),
    null,
    'no senior team to read: not the youth teams’ Total',
  );

  assert.equal(goalsIn(statsWikitext(43, 146)), null, 'far below the count: a table read wrong');
});

test(
  'goat: read when asked, kept between reads, the last count kept through a failure',
  { timeout: 30_000 },
  async () => {
    const wiki = await startFakeWiki({ club: 843, country: 146 });
    const srv = await startTestServer({ env: { GOAT_API: wiki.url, GOAT_EVERY_MS: '0', GOAT_RETRY_MS: '0' } });

    try {
      assert.deepEqual(wiki.calls, [], 'nothing read until a page asks');
      const first = (await srv.api('api/goat')).body;

      assert.deepEqual(first, { goals: 989, club: 843, country: 146, at: first.at, error: null });
      assert.deepEqual(wiki.calls, ['sections', 'wikitext'], 'the sections, then the one section');

      wiki.set(844, 146);
      await waitFor(async () => (await srv.api('api/goat')).body.goals === 990, { what: 'a goal' });

      wiki.fail(503);

      const failed = await waitFor(
        async () => {
          const body = (await srv.api('api/goat')).body;

          return body.error && body;
        },
        { what: 'the failure said' },
      );

      assert.equal(failed.error, 'Wikipedia: HTTP 503');
      assert.equal(failed.goals, 990, 'the last count kept');
    } finally {
      await srv.stop();
      await wiki.close();
    }
  },
);

test('goat: one read for every ask while it is fresh; none with nothing to read', { timeout: 30_000 }, async () => {
  const wiki = await startFakeWiki();
  const srv = await startTestServer({ env: { GOAT_API: wiki.url } });

  try {
    await Promise.all([srv.api('api/goat'), srv.api('api/goat')]);
    assert.equal((await srv.api('api/goat')).body.goals, 989);
    assert.deepEqual(wiki.calls, ['sections', 'wikitext'], 'asked three times, read once');
  } finally {
    await srv.stop();
    await wiki.close();
  }

  const nowhere = await startTestServer();

  try {
    const none = (await nowhere.api('api/goat')).body;

    assert.equal(none.goals, null);
    assert.match(none.error, /^Wikipedia: unreachable \(.+\)$/, 'why there is no count');
  } finally {
    await nowhere.stop();
  }
});
