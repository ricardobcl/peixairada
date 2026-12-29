// A chat grown heavy (2026-12-24, server/heavy.mjs, chat/foot.js): past 200k tokens its foot offers to compact it, to have
// its PR reviewed in a sub-agent, or both. What this checks: a light chat is offered nothing; a question comes first, and
// the offer once it is put aside; Not now leaves it till the chat has grown well past that; Review types its words; Both
// compacts, and only then asks for the review; compacted, nothing is offered.
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { replyLines } from '../fixture.mjs';

const prs = join(tmpDir('peix-foot-heavy-'), 'prs.json');
const hourAgo = new Date(Date.now() - 3_600_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

writeFileSync(
  prs,
  JSON.stringify({
    'acme/repo-a#12': {
      state: 'OPEN',
      title: 'Retry declined refunds',
      author: { login: 'ana', __typename: 'User' },
      createdAt: hourAgo,
      updatedAt: hourAgo,
      headRefOid: 'aaa1',
      headRefName: 'retry',
    },
    'acme/repo-a#13': { state: 'MERGED' },
  }),
);

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { FAKE_COMPACT: 'unsaid', REGISTRY_POLL_MS: '300', FAKEGH_PRS: prs, PR_WATCH_MS: '300', PR_TTL_MS: '1' },
};

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const { assert } = ctx;
  const row = `document.querySelector('#waitline')`;

  /** A reply, and how much it was given to read. */
  const says = (text, tokens) => {
    const lines = replyLines({ id: chat.id, cwd: chat.cwd, text, at: new Date() });

    for (const { message } of lines) {
      if (message) message.usage = { input_tokens: 10, cache_read_input_tokens: tokens - 10, output_tokens: 20 };
    }

    appendFileSync(chat.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  };

  const shows = (what, test) =>
    ctx.waitFor(`!${row}.hidden && ${test}.test(${row}.innerText.replace(/\\s+/g, ' '))`, { what, timeout: 8000 });

  const press = act => ctx.evaluate(`document.querySelector('#waitline [data-foot="${act}"]').click()`);
  const idle = what => ctx.waitFor(`window.peix.session('${chat.id}').status === 'idle'`, { what });

  const HEAVY =
    '/^240k tokens here Every turn reads them all again Compact Review repo-a#12 in a sub-agent Both Make it a goal Not now$/';

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  await ctx.waitFor(`window.peix.session('${chat.id}').prs.some(pr => pr.number === 12 && pr.state === 'open')`, {
    what: 'GitHub’s word on the PR',
  });

  await shows('a light chat, only the wait’s line', '/^Waits on ana/');

  says('Read it all.\n\nWant me to look at the tests too?', 240_000);
  await shows('the question first', '/^It asks you Want me to look at the tests too/');
  await press('left');
  await shows('then what it holds', HEAVY);
  await ctx.settle();
  await ctx.shot('1-heavy');

  await press('light');
  await shows('put aside', '/^Waits on ana/');
  await ctx.sleep(20);
  says('And the tests.', 300_000);
  await ctx.waitFor(`window.peix.session('${chat.id}').foot?.heavy?.tokens === 300000`, { what: 'a little more' });
  await shows('still aside', '/^Waits on ana/');
  await ctx.sleep(20);
  says('And the docs.', 341_000);
  await shows('much more', '/^341k tokens here/');

  // the review alone
  await press('review');

  await ctx.waitFor(
    `/You said: review https:..github.com.acme.repo-a.pull.12 in a sub-agent/.test(window.peix.screen())`,
    {
      what: 'the review asked for',
    },
  );

  await idle('its answer');
  await shows('no lighter for it', '/^341k tokens here/');

  // both: compacted first
  const asked = await ctx.evaluate(`window.peix.session('${chat.id}').lastUserAt`);

  await press('both');
  await shows('the /compact, on its way', '/^You said “.compact”/');

  await ctx.waitFor(
    `(one => one.lastPrompt.startsWith('review ') && one.lastUserAt > ${JSON.stringify(asked)})(window.peix.session('${chat.id}'))`,
    { what: 'the review, after it', timeout: 12_000 },
  );

  await idle('its answer');
  await shows('light again', '/^Waits on ana/');
  assert.equal(await ctx.evaluate(`window.peix.session('${chat.id}').foot`), null);

  return { ok: true };
}
