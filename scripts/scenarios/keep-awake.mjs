// Keeping the Mac awake (2026-10-08): one cup on the status bar since 2026-12-14 (a cup and the lid's laptop, two
// switches, from 2026-10-09; the chat header's cup and a row of ··· while the bar could be off, until 2026-10-14). Its
// word says which of three holds, and a click opens the three: sleeps as usual, awake while the board runs, awake with
// the lid closed too. What this checks, against the test server's fakes (caffeinate, pmset, no Touch ID nor password):
// the cup says its state in a word, muted at rest; a click opens the three, the one that holds checked and the keys in
// them; each taken switches what the server holds and closes them, the lid's setting asked only when it changes; the
// lid's setting is read from the system, so one changed elsewhere shows by itself; on a charger set never to sleep the
// cup is muted, on or off, and its tooltip and the three say why (2026-10-09).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MAC = process.platform === 'darwin'; // a Linux has inhibitors, and no setting of the system's to read back

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};

  const pmset = join(ctx.server.dir, 'pmset');

  const lid = () => {
    try {
      return readFileSync(pmset, 'utf8');
    } catch {
      return '0'; // the fake has not written it yet: the lid's setting never set
    }
  };

  const power = join(ctx.server.dir, 'pmset-power'); // the fake's power: its source and the idle minutes on it

  const barShot = async label => {
    const rect = await ctx
      .evaluate(
        `JSON.stringify((r => ({ x: r.left - 340, y: r.top - 240, width: innerWidth - r.left + 340, height: r.height + 240 }))(document.querySelector('#sbAwake').getBoundingClientRect()))`,
      )
      .then(JSON.parse);

    await ctx.shot(label, {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    });
  };

  const cup = () =>
    ctx
      .evaluate(
        `JSON.stringify((b => b && { cls: [...b.classList].filter(c => !['seg', 'aw'].includes(c)).join(' '), word: b.textContent, tip: b.dataset.tip ?? b.title })(document.querySelector('#sbAwake')))`,
      )
      .then(JSON.parse);

  const three = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#sbPanel .awp [role="radio"]')].map(r => [r.querySelector('b').textContent, r.getAttribute('aria-checked')]))`,
      )
      .then(JSON.parse);

  const take = async name => {
    await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
    await ctx.waitFor(`document.querySelectorAll('#sbPanel .awp [role="radio"]').length === 3`, { what: 'the three' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#sbPanel .awp [role="radio"]')].find(r => r.querySelector('b').textContent === ${JSON.stringify(name)}).click()`,
    );
  };

  const server = async () => (({ awake, lid }) => ({ awake, lid }))((await ctx.server.api('api/awake')).body);

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length > 0 && !!document.querySelector('#sbAwake')`, {
    what: 'the board and its bar',
  });

  out.rest = await cup();
  ctx.assert.deepEqual([out.rest.cls, out.rest.word], ['sleep', 'sleeps'], 'one cup, saying so, muted at rest');
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#sbar #sbLid').length`), 0, 'no lid of its own');

  await ctx.openChat(ctx.fixture.chats[0].id);

  // a click: the three, the one that holds checked, the keys in them, the cup saying it is open
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
  await ctx.waitFor(`document.querySelectorAll('#sbPanel .awp [role="radio"]').length === 3`, { what: 'the three' });
  out.three = await three();

  ctx.assert.deepEqual(out.three, [
    ['Sleeps as usual', 'true'],
    ['Awake while the board runs', 'false'],
    ['Awake with the lid closed too', 'false'],
  ]);

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[!!document.activeElement?.matches('#sbPanel .awp'), document.querySelector('#sbAwake').getAttribute('aria-expanded')]`,
    ),
    [true, 'true'],
    'the keys in them, the cup saying so',
  );

  await ctx.evaluate(`document.querySelector('#sbAwake').click()`); // again: put away
  await ctx.waitFor(`!document.querySelector('#sbPanel .awp')`, { what: 'the three put away' });

  // awake while the board runs: idle sleep held off, in orange, saying so; the three put away
  await take('Awake while the board runs');
  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'awake'`, { what: 'awake' });
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#sbPanel .awp')`), false, 'the three put away');
  ctx.assert.deepEqual([await server(), lid()], [{ awake: true, lid: false }, '0'], 'the server holds it');

  // with the lid closed too: the lid's setting (the fake's file) and idle sleep both, in amber
  await take('Awake with the lid closed too');
  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'awake, lid closed'`, { what: 'the lid' });

  ctx.assert.deepEqual(
    [await server(), lid()],
    [{ awake: true, lid: true }, MAC ? '1' : '0'],
    'pmset -a disablesleep 1',
  );

  out.lid = await cup();
  ctx.assert.equal(out.lid.cls, 'lid');
  ctx.assert.match(out.lid.tip, /^Awake with the lid closed too: no sleep at all .* — click for the three choices$/);

  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
  await ctx.waitFor(`document.querySelectorAll('#sbPanel .awp [role="radio"]').length === 3`, { what: 'the three' });
  await ctx.settle();
  await barShot('1-three');
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);

  // sleeps as usual: both let go
  await take('Sleeps as usual');
  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'sleeps'`, { what: 'sleeps again' });
  ctx.assert.deepEqual([await server(), lid()], [{ awake: false, lid: false }, '0']);

  if (!MAC) return out; // the rest is pmset's: test/linux-desktop.test.mjs has a Linux's power

  // set elsewhere (pmset by hand, another app): the poll reads it, and the cup says so
  writeFileSync(pmset, '1');

  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'awake, lid closed'`, {
    timeout: 8000,
    what: 'the lid set elsewhere, read back',
  });

  writeFileSync(pmset, '0');

  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'sleeps'`, {
    timeout: 8000,
    what: 'and let go elsewhere',
  });

  // the charger in, set never to sleep on it: nothing for the cup to hold off — muted, saying why, and still the three
  writeFileSync(power, 'ac 0');

  await ctx.waitFor(`document.querySelector('#sbAwake')?.classList.contains('moot')`, {
    timeout: 8000,
    what: 'the cup moot on the charger',
  });

  out.mootOff = await cup();
  ctx.assert.deepEqual([out.mootOff.cls, out.mootOff.word], ['sleep moot', 'sleeps'], 'sleeping and muted');

  ctx.assert.match(
    out.mootOff.tip,
    /^Sleeps as usual: nothing held off\. On power, this Mac is set never to sleep on its own .* — closing the lid still sleeps it — click for the three choices$/,
    'the tooltip says why',
  );

  await take('Awake while the board runs');
  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'awake'`, { what: 'on, on the charger' });
  out.mootOn = await cup();
  ctx.assert.deepEqual([out.mootOn.cls, out.mootOn.word], ['awake moot', 'awake'], 'on, and muted all the same');
  ctx.assert.match(out.mootOn.tip, /; it holds idle sleep off on battery — click for the three choices$/);
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
  await ctx.waitFor(`!!document.querySelector('#sbPanel .awwhy')`, { what: 'the three saying why' });

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#sbPanel .awwhy').textContent`),
    /^On power, this Mac is set never to sleep on its own/,
  );

  await ctx.settle();
  await barShot('2-moot');
  await ctx.evaluate(`document.querySelector('#sbAwake').click()`);
  writeFileSync(power, 'battery 1'); // unplugged: the cup holds idle sleep off, in orange

  await ctx.waitFor(`!document.querySelector('#sbAwake')?.classList.contains('moot')`, {
    timeout: 8000,
    what: 'the cup lit again on battery',
  });

  ctx.assert.equal((await cup()).word, 'awake');
  await take('Sleeps as usual');
  await ctx.waitFor(`document.querySelector('#sbAwake')?.textContent === 'sleeps'`, { what: 'off again' });

  return out;
}
