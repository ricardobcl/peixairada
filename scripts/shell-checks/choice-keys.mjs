// ⌃1 to ⌃9 pressed on a web page inside a plugin's place (2026-12-22, API 9): the app takes them for the place's row of
// choices, as many as it has and one that is only a visit never, while the place is open; with no row or no place, ⌃ and
// a digit are the page's own.
export const meta = {};

const CODES = [18, 19, 20, 21, 23, 22, 26, 28, 25];

export default async function (ctx) {
  await ctx.board();

  const key = at => ctx.ask('hotkey', { code: CODES[at - 1], chars: String(at), mods: ['ctrl'] });

  // what the page posts reaches the shell a moment on: asked until it says so, or 10 s
  const said = async (at, want, what) => {
    const t0 = Date.now();
    let got = await key(at);

    while (JSON.stringify(got) !== JSON.stringify(want) && Date.now() - t0 < 10_000) {
      await new Promise(resolve => setTimeout(resolve, 100));
      got = await key(at);
    }

    ctx.assert.deepEqual(got, want, what);
  };

  ctx.assert.equal(await key(1), null, 'no place open: the page’s');

  await ctx.js(`const options = ['alpha', 'bravo', 'charlie'].map(id => ({ id, label: id }));
    window.__acme = window.peix.ext.register('acme', { places: [{ id: 'home', title: 'Acme', area: 'main', icon: '',
      open: (el, handle) => { el.innerHTML = '<div></div>'; window.__row = handle.choices(el.firstChild, { id: 'stage', options: [...options, { id: 'live', label: 'live', visit: true }], onChange() {} }); } }] });
    window.__acme.openPlace('home'); return true`);

  await said(3, ['Digit3', 'ctrlonly'], 'its row: ⌃3 the third');
  ctx.assert.deepEqual(await key(1), ['Digit1', 'ctrlonly']);
  ctx.assert.equal(await key(4), null, 'the fourth is only a visit: no key');

  ctx.assert.equal(
    await ctx.ask('hotkey', { code: 18, chars: '1', mods: ['ctrl', 'shift'] }),
    null,
    'another key with ⌃: the page’s',
  );

  await ctx.js(`window.peixKey('Digit2', 'ctrlonly'); return true`);
  ctx.assert.equal(await ctx.js(`return window.__row.value`), 'bravo');
  await ctx.js(`window.__acme.closePlace(); return true`);
  await said(3, null, 'the place shut: the page’s again');
  return { ok: true };
}
