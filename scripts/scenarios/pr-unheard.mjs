// A chat's PR that GitHub has not answered for (2026-12-26), a gh signed out here: nothing on the chat guesses its state.
// What this checks: the properties have it under "Not heard from GitHub yet", not under Waiting, and its chip in the
// timeline says it is not known yet, not that it is open; once GitHub answers, both say what it said.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const dir = tmpDir('peix-unheard-');
const prs = join(dir, 'prs.json');
const signedOut = join(dir, 'signed-out');

writeFileSync(prs, JSON.stringify({ 'acme/shop#12': { state: 'MERGED', title: 'Fix the checkout' } }));
writeFileSync(signedOut, 'To get started with GitHub CLI, please run:  gh auth login');

const fixture = makeFixture(join(dir, 'claude'), [
  { cwd: '/Users/test/shop', prompt: 'look at https://github.com/acme/shop/pull/12', reply: 'Looked at.' },
]);

export const meta = {
  server: true,
  fixture: fixture.dir,
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: prs,
    FAKEGH_FAIL: signedOut,
    PR_TTL_MS: '1',
  },
};

export default async function (ctx) {
  const [chat] = fixture.chats;
  const { assert } = ctx;
  const text = selector => ctx.evaluate(`document.querySelector('${selector}')?.textContent.trim()`);
  const chip = () => text('.tvc[data-url$="/pull/12"] .st');

  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('#props .gpsec')`, { what: 'its PRs in the properties' });
  assert.equal(await text('#props .gpsec .stg'), 'Not heard from GitHub yet');
  await ctx.key('KeyJ');
  await ctx.waitFor(`document.querySelector('.tvc[data-url$="/pull/12"] .st')`, { what: 'its chip in the timeline' });
  assert.equal(await chip(), 'not known yet');
  await ctx.settle();
  await ctx.shot('unheard');

  // signed in: opened again, its chat asks at once; and again, since one asked while a refusal is on its way is dropped
  rmSync(signedOut);

  await waitFor(
    async () => {
      await ctx.server.api(`api/sessions/${chat.id}/messages`);

      return (await chip()) === 'merged';
    },
    { what: 'what GitHub said' },
  );

  assert.equal(await text('#props .gpfold span:not(.chev)'), 'Done');
}
