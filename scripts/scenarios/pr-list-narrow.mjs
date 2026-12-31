// The chat's PR list in a narrow window (2026-12-31): a title is one line with room to read it, and no cell of a row lies
// over another. A rule that wraps prose had undone its one line, and the place and the controls beside it left it 50 px in
// a window of 1000, a word a line, and none in one of 760, the least the app allows.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = realpathSync(tmpDir('peix-prnar-'));
const file = join(dir, 'prs.json');
const cwd = join(dir, 'storefront');

mkdirSync(cwd);
execFileSync('git', ['-C', cwd, 'init', '-q', '-b', 'main']);
execFileSync('git', ['-C', cwd, 'remote', 'add', 'origin', 'https://github.com/acme/storefront.git']);

writeFileSync(
  file,
  JSON.stringify({
    'acme/storefront#482': {
      state: 'OPEN',
      title: 'Retry declined card payments with backoff, and say so on the receipt',
      headRefName: 'feat/retry-declined',
      baseRefName: 'main',
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
    },
    'acme/ledger#91': { state: 'OPEN', title: 'Keep a payment’s attempts in one row' },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { prsOpen: true },
  env: { GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)), FAKEGH_PRS: file, PR_TTL_MS: '300' },
};

export default async function (ctx) {
  const { assert } = ctx;

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Payments that are declined',
      prompt: 'See https://github.com/acme/storefront/pull/482 and https://github.com/acme/ledger/pull/91',
      reply: 'Both read.',
      at: new Date(),
    },
  ]);

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chats[0].id}"]')`, { what: 'the card' });
  await ctx.openChat(chats[0].id);

  await ctx.waitFor(
    `document.querySelectorAll('#prlist .prline .prrow .t:not(.pending)').length === 2 && document.querySelectorAll('#prlist .prwhere').length === 2`,
    { what: 'both rows, with where they are', timeout: 20_000 },
  );

  const out = {};

  for (const width of [1440, 1000, 760]) {
    await ctx.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await ctx.settle();

    const rows = await ctx.evaluate(`[...document.querySelectorAll('#prlist .prline')].map(line => {
      const cells = [...line.querySelectorAll('.prrow > :not(.prcopy), .prwhere, .pract')].map(cell => ({ name: cell.className, box: cell.getBoundingClientRect() })).filter(({ box }) => box.width);
      const title = line.querySelector('.t').getBoundingClientRect();
      const over = cells.flatMap((one, at) => cells.slice(at + 1).filter(({ box }) => Math.min(box.right, one.box.right) - Math.max(box.left, one.box.left) > 1 && Math.min(box.bottom, one.box.bottom) - Math.max(box.top, one.box.top) > 6).map(other => one.name + ' over ' + other.name));
      return { title: Math.round(title.width), tall: Math.round(title.height), line: Math.round(line.getBoundingClientRect().height), over, out: line.scrollWidth - line.clientWidth };
    })`);

    await ctx.shot(String(width));
    out[width] = rows;

    for (const row of rows) {
      assert.ok(row.title >= 150, `${width}: room for a title: ${JSON.stringify(rows)}`);
      assert.ok(row.tall < 24, `${width}: in one line: ${JSON.stringify(rows)}`);
      assert.deepEqual([row.over, row.out], [[], 0], `${width}: each cell in its own place`);
    }
  }

  assert.ok(out[1440][0].line < 30, 'a wide row is one line still');
  return out;
}
