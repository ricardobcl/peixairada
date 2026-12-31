// A file of the board's that did not read as the server began (2026-12-31), said on the status bar until it is put right:
// a state file that could not be read, then one that made no sense, kept beside itself, whose word a press puts away.
import { chmodSync, readdirSync, writeFileSync } from 'node:fs';

export const meta = { server: true, fixture: 'auto' };

const FOOT = { x: 700, y: 940, width: 1000, height: 60 };

export default async function (ctx) {
  const { STATE_FILE } = ctx.server.env;

  const said = sel =>
    ctx.evaluate(
      `(seg => seg && [seg.textContent, seg.dataset.tip ?? seg.title])(document.querySelector('#sbar ${sel}')) || null`,
    );

  await ctx.server.restart(() => chmodSync(STATE_FILE, 0o000));
  await ctx.reload();
  await ctx.waitFor(`!!document.querySelector('#sbar .unsaved')`, { what: 'the unread state file said' });
  const [words, tip] = await said('.unsaved');

  ctx.assert.equal(words, '!state not read');
  ctx.assert.match(tip, /could not read its state file, .*state\.json: .*nothing you change now is kept/);
  await ctx.shot('1-unread', FOOT);

  await ctx.server.restart(() => {
    chmodSync(STATE_FILE, 0o600);
    writeFileSync(STATE_FILE, '{"done": {');
  });

  await ctx.waitFor(`!!document.querySelector('#sbLost')`, { what: 'the board begun afresh said, with no reload' });
  const [afresh, kept] = await said('#sbLost');

  ctx.assert.equal(afresh, '!started afresh');
  ctx.assert.match(kept, /did not parse on .* It is kept as .*state\.json\.bad-\d+: /);
  await ctx.shot('2-afresh', FOOT);
  await ctx.evaluate(`document.querySelector('#sbLost').click()`);
  await ctx.waitFor(`!document.querySelector('#sbLost')`, { what: 'its word put away' });
  ctx.assert.equal(readdirSync(ctx.server.dir).filter(name => name.includes('.bad-')).length, 1, 'the file stays');
  return { words, tip, afresh, kept };
}
