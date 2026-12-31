// Chats opened in the first seconds after a start (2026-12-31), while the uses of skills are read out of every transcript:
// each open chat's properties ask for its own, and an answer held till that read is over took one of the browser's six
// connections, so the sixth chat stayed blank. Eight chats are opened here with the read held: each has its words, and
// the properties have the skill it used once the read is let go.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture, skillLines } from '../fixture.mjs';

const dir = tmpDir('peix-scan-');
const held = join(dir, 'held');
const hold = join(dir, 'hold.mjs');

writeFileSync(held, '');

writeFileSync(
  hold,
  `import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
const { open } = fs;
fs.open = async (...how) => {
  if (new Error().stack.includes('skills-usage')) while (existsSync(${JSON.stringify(held)})) await new Promise(done => setTimeout(done, 50));
  return open(...how);
};
syncBuiltinESMExports();
`,
);

export const meta = { server: true, fixture: 'auto', env: { NODE_OPTIONS: `--import=${hold}` } };

export default async function (ctx) {
  const { assert } = ctx;
  const cwd = '/Users/test/widgets';

  const { chats } = makeFixture(
    ctx.fixture.dir,
    Array.from({ length: 8 }, (_, index) => ({
      cwd,
      title: `Chat ${index}`,
      prompt: `Question ${index}`,
      reply: `Answer ${index}`,
      at: new Date(Date.now() - (index + 1) * 60_000),
      lines: id =>
        skillLines({ id, cwd, skill: 'tidy', dir: '/Users/test/.claude/skills/tidy', at: new Date(Date.now() - 1000) }),
    })),
  );

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length >= 8`, { what: 'the cards' });
  const took = [];

  for (const [index, { id }] of chats.entries()) {
    const from = Date.now();

    await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${id}"]').click()`);

    await ctx.waitFor(`document.querySelector('#log').textContent.includes('Answer ${index}')`, {
      what: `chat ${index}, opened`,
      timeout: 5000,
    });

    took.push(Date.now() - from);
  }

  assert.ok(existsSync(held), 'the read was held all along');
  assert.equal(await ctx.evaluate(`!document.querySelector('#props').hidden`), true, 'the properties, which ask');
  rmSync(held);

  await ctx.waitFor(`/tidy/.test(document.querySelector('#props').textContent)`, {
    what: 'the skill it used, once read',
    timeout: 10_000,
  });

  return { took };
}
