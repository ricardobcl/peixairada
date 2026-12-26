// The browser harness's own waits (lib/cdp.mjs), on a page of one box: every scenario stands on them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { CHROME, launchChrome } from '../lib/cdp.mjs';

/** `run` with a Chrome on a page that holds one box. */
async function onPage(run) {
  const server = createServer((_, response) => {
    response.setHeader('content-type', 'text/html');
    response.end('<!doctype html><title>a box</title><div id="box">a box</div>');
  });

  await /** @type {Promise<void>} */ (new Promise(resolve => server.listen(0, '127.0.0.1', resolve)));
  let cdp = null;

  try {
    cdp = await launchChrome();
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/` });
    await cdp.waitFor(`document.querySelector('#box')`);
    await run(cdp);
  } finally {
    await cdp?.close();
    server.closeAllConnections();
    server.close();
  }
}

const needsChrome = { timeout: 60_000, skip: !existsSync(CHROME) && `no Chrome at ${CHROME}` };

test('a wait outlives a reload under it, whatever the call was at', needsChrome, () =>
  onPage(async cdp => {
    for (const [what, old] of [
      ['awaiting a promise', 'new Promise(() => {})'],
      ['between two looks', 'false'],
    ]) {
      await cdp.evaluate('window.__old = true; setTimeout(() => location.reload(), 50); 0');

      assert.equal(
        await cdp.waitFor(`window.__old ? ${old} : document.querySelector('#box')?.textContent`, { every: 5 }),
        'a box',
        what,
      );
    }

    await assert.rejects(cdp.waitFor('nothing.like.it'), /nothing is not defined/, "the page's own error is one still");
  }),
);

test("settled is after what an animation's end does, and the move that begins", needsChrome, () =>
  onPage(async cdp => {
    // over as it is looked at, and its end heard on the next frame: the moment a look can land in
    await cdp.evaluate(`(() => {
      const box = document.querySelector('#box'), all = document.getAnimations.bind(document);
      const first = box.animate([{ opacity: 1 }, { opacity: 0 }], 60_000);
      first.onfinish = () => { box.animate([{ opacity: 0 }, { opacity: 1 }], 100).onfinish = () => box.remove(); };
      document.getAnimations = () => { first.finish(); return all(); };
    })()`);

    await cdp.settle();
    assert.equal(await cdp.evaluate(`!!document.querySelector('#box')`), false, 'the box taken out by the second');
  }),
);
