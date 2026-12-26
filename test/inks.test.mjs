// The small inks hold 4.5:1 (2026-11-01, round XV): Graphite's two halves, the light one in its dark frame too (round
// XVII), each small-text colour measured in the page against the grounds it is set on — the chat's, the header's, a
// bubble's, a tool row's, the code block's, the sidebar's grey and the status bar's, a chip's wash of itself, the
// asking red's, a drawer's sixteen colours on its ground (2026-12-14) — fitted once, in tokens.css; and again under a
// range of your accents and grounds (2026-12-13), from black, white and grey to the corners of sRGB, each fitted by
// the page as it wears them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { CHROME, launchChrome } from '../lib/cdp.mjs';
import { INK_CHECK } from '../lib/inkcheck.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';

test(
  'the small inks hold 4.5:1 on their grounds, in each half and the dark frame',
  { timeout: 60_000, skip: !existsSync(CHROME) && `no Chrome at ${CHROME}` },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const srv = await startTestServer({ claudeDir: fx.dir });
    let cdp = null;

    try {
      cdp = await launchChrome({ key: srv.key });
      await cdp.send('Page.navigate', { url: srv.url });

      await waitFor(
        async () =>
          cdp.exceptions.length || (await cdp.evaluate('window.peix?.state().snapshots > 0').catch(() => false)),
        { timeout: 20_000, what: 'the page' },
      );

      assert.deepEqual(cdp.exceptions, [], 'no exception at load');
      const { looks, worst, checked } = JSON.parse(await cdp.evaluate(INK_CHECK));

      assert.deepEqual(looks, ['dark', 'light', 'light, dark frame'], 'every look');
      assert.ok(checked > 700, `${checked} pairs`); // a row's raised ground went with the raised card (2026-12-14)

      const under = (pairs, what) =>
        pairs
          .filter(pair => pair.ratio < (pair.min ?? 4.5))
          .map(pair => `${what}${pair.look} · ${pair.ink} on ${pair.on} ${pair.ratio}`)
          .join('; ');

      assert.ok(worst[0].ratio >= (worst[0].min ?? 4.5), `the lowest: ${under(worst, '')}`);

      // what an empty box says is in that small ink too, whole (2026-12-26): the app's engine has a grey of its own for it
      const faint = await cdp.evaluate(`(() => {
        const muted = document.body.appendChild(document.createElement('i'));
        muted.style.color = 'var(--muted)';
        return [...document.querySelectorAll(':is(input, textarea)[placeholder]')].filter(box => {
          box.before(muted);
          const hint = getComputedStyle(box, '::placeholder');
          return hint.color !== getComputedStyle(muted).color || hint.opacity !== '1';
        }).map(box => box.id || box.className);
      })()`);

      assert.deepEqual(faint, [], 'every empty box’s hint in the board’s small ink');

      const accents = ['#ffff00', '#0000ff', '#000000', '#ffffff', '#808080', '#00ff00', '#ff00ff', '#ff3b30', null];
      const grounds = ['#ff0000', '#0000ff', '#00ff00', '#ffff00', '#000000', '#ffffff', '#808080', '#8a2be2', null];
      const failed = [];

      for (const [index, accent] of accents.entries()) {
        for (const ground of [grounds[index], grounds[(index + 3) % grounds.length]]) {
          const colors = { ...(accent && { accent }), ...(ground && { ground }) };

          assert.equal(await cdp.evaluate(`window.peix.colors(${JSON.stringify(colors)})`), JSON.stringify(colors));
          const seen = JSON.parse(await cdp.evaluate(INK_CHECK));

          failed.push(under(seen.worst, `${JSON.stringify(colors)} `));
        }
      }

      await cdp.evaluate('window.peix.colors(null)');
      assert.equal(failed.filter(Boolean).join('; '), '', 'every accent and ground: each small ink at 4.5:1');
    } finally {
      await cdp?.close();
      await srv.stop();
    }
  },
);
