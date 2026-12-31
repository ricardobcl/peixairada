// A file of the board's that did not read as the server began (2026-12-31), said on the status bar until it is put right:
// a state file that could not be read, then one that made no sense, kept beside itself, whose word a press puts away; and
// a setup that does not parse, which holds every loop where the board started without it.
import { chmodSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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

  // the setup, broken before a start: a press opens where Settings says it, and Loops says what it holds
  const setup = join(ctx.server.dir, 'config.json');

  await ctx.server.restart(() => writeFileSync(setup, '{ oops'));
  await ctx.waitFor(`!!document.querySelector('#sbSetup')`, { what: 'the unread setup said' });
  const [unread, why] = await said('#sbSetup');

  ctx.assert.equal(unread, '!setup not read');
  ctx.assert.match(why, /config\.json does not parse — .*started without it: .*nothing runs by itself/);
  await ctx.shot('3-setup', FOOT);
  await ctx.evaluate(`document.querySelector('#sbSetup').click()`);
  await ctx.waitFor(`document.querySelector('#setupError')?.checkVisibility()`, { what: 'Settings › Projects' });
  await ctx.settle();
  const settings = await ctx.evaluate(`document.querySelector('#setupError').textContent`);

  ctx.assert.match(settings, /the board started with none of it: until the file reads the defaults stand/);
  await ctx.shot('4-settings');
  await ctx.evaluate(`document.querySelector('#settings').close(), window.peix.loops()`);

  await ctx.waitFor(`/till the setup file reads/.test(document.querySelector('#lphold')?.textContent)`, {
    what: 'Loops saying so',
  });

  await ctx.settle();
  await ctx.shot('5-loops');

  // mended, then broken as the board runs: it keeps what it had
  writeFileSync(setup, '{}');

  await ctx.waitFor(`!document.querySelector('#sbSetup') && !document.querySelector('#lphold').textContent`, {
    what: 'the setup read, the loops let go',
  });

  writeFileSync(setup, '{ oops');

  await ctx.waitFor(
    `/The board keeps what it had/.test((seg => seg && (seg.dataset.tip ?? seg.title))(document.querySelector('#sbSetup')))`,
    { what: 'the setup broken again' },
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#lphold').textContent`), '');
  return { words, tip, afresh, kept, unread, why, settings };
}
