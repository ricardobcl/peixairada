// Your colours (2026-12-13): Settings › Appearance's Accent and Ground over Graphite's, each with Reset — one accent for
// both halves, fitted to read in each, and one tint over both halves' greys, each ground keeping its lightness. What this
// checks: the rows say Graphite's own to begin with, their swatches each half's colour and Reset off; the colour panel
// on Accent previews as it moves and saves at rest into the setup, and the accent is worn in both halves, fitted (a
// dark one lifted in the dark half), the drawer's selection in it; on Ground every ground takes its hue, as light or
// as dark as it was, in both halves and the dark frame; the small inks hold 4.5:1 (lib/inkcheck.mjs); a reload wears
// them from prefs before the snapshot; Increase Contrast's muted ink and lines still win over them; a hand edit of the
// setup reaches the board; Reset gives back Graphite's own, one at a time. The screenshots: the dark half, the light half in the dark frame, and Settings.
import { INK_CHECK } from '../../lib/inkcheck.mjs';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { skinFollow: false, look: 'dark' } };

const ACCENT = '#2f5fd0'; // a dark blue: under 4.5:1 on the dark half's grounds as it is
const GROUND = '#2f9e6a'; // a green

export default async function (ctx) {
  const out = {};
  const [chat] = ctx.fixture.chats;

  const root = property =>
    ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(property)}).trim()`);

  const setup = async () => (await ctx.server.api('api/config')).body.colors;

  /** The two rows as Settings has them: each swatch's halves, its line, whether Reset is on. */
  const rows = () =>
    ctx
      .evaluate(
        `JSON.stringify(['accent', 'ground'].map(k => { const b = document.querySelector('#' + k + 'Pick');
        return [b.style.getPropertyValue('--sd'), b.style.getPropertyValue('--sl'), document.querySelector('#' + k + 'Say').textContent, !document.querySelector('#' + k + 'Reset').disabled]; }))`,
      )
      .then(JSON.parse);

  /** The contrast of a token on another, as painted. */
  const ratio = (ink, ground) =>
    ctx.evaluate(`(() => {
      const cv = document.createElement('canvas').getContext('2d');
      const paint = c => { cv.fillStyle = '#f0f'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const tok = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
      const [a, b] = [lum(paint(tok(${JSON.stringify(ink)}))), lum(paint(tok(${JSON.stringify(ground)})))];
      return +((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2);
    })()`);

  /** OKLCH's lightness and hue of a token, as painted. */
  const lch = token =>
    ctx.evaluate(`(() => {
      const cv = document.createElement('canvas').getContext('2d'); cv.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(token)}).trim(); cv.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
      const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
      return [+(.2104542553 * l + .793617785 * m - .0040720468 * s).toFixed(3), +Math.hypot(A, B).toFixed(3), Math.round((Math.atan2(B, A) * 180 / Math.PI + 360) % 360)];
    })()`);

  const appearance = async mode => {
    await ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);
    await ctx.waitFor(`document.documentElement.dataset.theme === '${mode}'`, { what: `Appearance › ${mode}` });
    await ctx.settle();
  };

  /** The colour panel on a swatch, moved through `hexes` and let go on the last: as the Mac's panel sends them. */
  const pick = async (key, hexes) => {
    await ctx.evaluate(`document.querySelector('#${key}Pick').click()`);

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#colorInput').dataset.look`),
      key,
      `the panel on ${key}`,
    );

    for (const hex of hexes) {
      await ctx.evaluate(
        `(i => { i.value = ${JSON.stringify(hex)}; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#colorInput'))`,
      );

      await ctx.sleep(40);
    }

    await ctx.evaluate(`document.querySelector('#colorInput').dispatchEvent(new Event('change', { bubbles: true }))`);
  };

  const inks = async what => {
    const seen = JSON.parse(await ctx.evaluate(INK_CHECK));

    ctx.assert.ok(
      seen.worst[0].ratio >= 4.5,
      `${what}: ${seen.worst
        .filter(pair => pair.ratio < 4.5)
        .map(pair => `${pair.look} · ${pair.ink} on ${pair.on} ${pair.ratio}`)
        .join('; ')}`,
    );

    return `${seen.checked} pairs, the lowest ${seen.worst[0].ratio} (${seen.worst[0].look} · ${seen.worst[0].ink} on ${seen.worst[0].on})`;
  };

  await ctx.openChat(chat.id);
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stLook').click()`);
  await ctx.waitFor(`!document.querySelector('#spLook').hidden`, { what: 'Appearance' });

  // Graphite's own to begin with: the accent's swatch both halves' colour; the ground's the tint that gives Graphite's
  // greys — worn, the dark ground is Graphite's again, give or take a step; nothing to reset
  out.tint = await ctx.evaluate(`document.querySelector('#groundPick').style.getPropertyValue('--sd')`);
  ctx.assert.match(out.tint, /^#[0-9a-f]{6}$/, `a tint: ${out.tint}`);
  await ctx.evaluate(`window.peix.colors({ ground: '${out.tint}' })`);
  const own = await ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`);

  await ctx.evaluate(`window.peix.colors(null)`);
  const channels = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));

  ctx.assert.ok(
    channels(own).every((channel, index) => Math.abs(channel - channels('#121110')[index]) <= 1),
    `Graphite's ground from its tint: ${own}`,
  );

  ctx.assert.deepEqual(
    await rows(),
    [
      ['#e08a68', '#ad5030', 'Graphite’s terracotta', false],
      [out.tint, out.tint, 'Graphite’s warm greys', false],
    ],
    'Graphite’s own',
  );

  ctx.assert.equal(await setup(), null, 'none in the setup');

  // the accent: previewed as the panel moves, saved at rest
  await pick('accent', ['#d04040', ACCENT]);
  await waitFor(async () => (await setup())?.accent === ACCENT, { what: 'the accent in the setup' });
  await ctx.waitFor(`window.peix.prefs().colors?.accent === '${ACCENT}'`, { what: 'kept in prefs as heard' });
  await ctx.settle();
  out.accent = { dark: await root('--accent') };
  ctx.assert.notEqual(out.accent.dark, ACCENT, 'too dark for the dark half: lifted');
  ctx.assert.ok((await ratio('--accent', '--bg')) >= 4.5, 'the accent at 4.5:1 on the dark ground');

  ctx.assert.equal(
    await root('--term-sel'),
    'rgba(47, 95, 208, 0.3)',
    'the drawer’s selection the accent itself at 30 %',
  );

  const [accentRow] = await rows();

  ctx.assert.deepEqual(
    [accentRow[0], accentRow[2], accentRow[3]],
    [out.accent.dark, 'Yours, fitted to read in each half', true],
    'the row says yours, Reset on',
  );

  // the ground: every ground in the dark half its hue, as dark as it was
  const before = { bg: await lch('--bg'), frame: await lch('--frame') };

  await pick('ground', [GROUND]);
  await waitFor(async () => (await setup())?.ground === GROUND, { what: 'the ground in the setup' });
  await ctx.settle();
  const after = { bg: await lch('--bg'), frame: await lch('--frame') };

  out.ground = { before, after };

  for (const key of ['bg', 'frame']) {
    ctx.assert.ok(Math.abs(after[key][0] - before[key][0]) < 0.01, `${key}: as dark as it was (${after[key]})`);

    ctx.assert.ok(
      Math.abs(after[key][2] - 157) < 20 && after[key][1] > 0.01,
      `${key}: the green's hue (${after[key]})`,
    );
  }

  ctx.assert.deepEqual(await setup(), { accent: ACCENT, ground: GROUND }, 'both in the setup');
  out.inksDark = await inks('both, the dark half');
  out.dark = await ctx.shot('dark');

  // the light half and its dark frame: the same accent fitted to it, its greys the same green
  await appearance('light');
  out.accent.light = await root('--accent');
  ctx.assert.ok((await ratio('--accent', '--bg')) >= 4.5, 'the accent at 4.5:1 on the light ground');
  ctx.assert.ok(Math.abs((await lch('--bg'))[2] - 157) < 20, 'the light ground its hue too');
  out.settings = await ctx.shot('settings-light');
  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.evaluate(`window.peix.prefs().darkFrame || document.querySelector('#darkFrame').click()`);
  await ctx.waitFor(`document.documentElement.dataset.frame === 'dark'`, { what: 'the dark frame' });
  await ctx.settle();

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.querySelector('#sessions')).getPropertyValue('--bg').trim()`),
    await ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--frame').trim()`),
    'the dark frame its tinted dark ground, the list on it',
  );

  out.inksLight = await inks('both, the light half and its dark frame');
  out.lightFramed = await ctx.shot('light-dark-frame');

  // macOS's Increase Contrast wins over your colours (2026-12-14): the muted ink and the lines nearer the ink, in the
  // chat and on the dark frame alike, as without them — the sheet came later and outweighed a11y.css's
  const raised = () =>
    ctx
      .evaluate(
        `JSON.stringify(['body', '#sessions'].map(sel => { const i = document.createElement('i'); document.querySelector(sel).append(i);
        const of = c => { i.style.color = c; return getComputedStyle(i).color; };
        const seen = [of('var(--muted)'), of('color-mix(in srgb, var(--ink) 78%, var(--bg))'), of('var(--line)'), of('color-mix(in srgb, var(--ink) 38%, var(--bg))')]; i.remove(); return seen; }))`,
      )
      .then(JSON.parse);

  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-contrast', value: 'more' }] });
  await ctx.waitFor(`matchMedia('(prefers-contrast: more)').matches`, { what: 'Increase Contrast' });
  out.contrast = await raised();

  for (const [index, where] of ['the chat', 'the dark frame'].entries()) {
    const [muted, wantMuted, line, wantLine] = out.contrast[index];

    ctx.assert.deepEqual([muted, line], [wantMuted, wantLine], `Increase Contrast's muted and line in ${where}`);
  }

  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-contrast', value: 'no-preference' }] });

  // a reload: worn from prefs before the snapshot, then the setup's
  await ctx.reload();
  ctx.assert.equal(await root('--accent'), out.accent.light, 'the accent after a reload');
  ctx.assert.ok(Math.abs((await lch('--bg'))[2] - 157) < 20, 'the ground after a reload');

  // a hand edit of the setup reaches the board: another accent, the ground as it was
  const file = (await ctx.server.api('api/config')).body.file;

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ colors: { accent: '#c03070', ground: GROUND } }),
  });

  await ctx.waitFor(`window.peix.prefs().colors?.accent === '#c03070'`, { what: 'another page’s change heard' });
  out.file = file;

  // Reset, one at a time: the accent Graphite's, the ground still yours; then the ground Graphite's too
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings again' });
  await ctx.evaluate(`document.querySelector('#stLook').click()`);
  await ctx.evaluate(`document.querySelector('#accentReset').click()`);

  await waitFor(async () => JSON.stringify(await setup()) === JSON.stringify({ ground: GROUND }), {
    what: 'the accent reset',
  });

  await ctx.settle();
  ctx.assert.equal(await root('--accent'), '#ad5030', 'Graphite’s accent in the light half again');
  ctx.assert.ok(Math.abs((await lch('--bg'))[2] - 157) < 20, 'the ground still yours');
  await ctx.evaluate(`document.querySelector('#groundReset').click()`);
  await waitFor(async () => (await setup()) === null, { what: 'the ground reset' });
  await ctx.settle();

  ctx.assert.deepEqual(
    [
      await root('--bg'),
      await root('--frame'),
      await ctx.evaluate(`/--(bg|accent):/.test(document.querySelector('#colors').textContent)`),
    ],
    ['#fbfaf7', '#121110', false],
    'Graphite’s own: tokens.css’s, nothing over them',
  );

  ctx.assert.deepEqual(
    (await rows()).map(row => row.slice(2)),
    [
      ['Graphite’s terracotta', false],
      ['Graphite’s warm greys', false],
    ],
    'the rows say so',
  );

  ctx.assert.equal(await ctx.evaluate(`window.peix.prefs().colors`), null, 'and prefs');
  return out;
}
