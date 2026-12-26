// The frame (2026-11-01, round XV's T3; Graphite's since 2026-12-13): the chat laid in a frame — the window's ground, the
// list, the rail and the status bar —, a sheet in it; and the frame of the other appearance a switch, Settings ›
// Appearance › Dark frame (T5's Ink, round XVII's D1). A project painted blue and a chat in it. What this checks: in
// light the frame is Graphite's light crust round the chat, a sheet 8 px in, rounded. The dark frame turns it Graphite's
// dark round the light chat: the list, the rail and the status bar in the dark half's tokens, the cards reading the
// frame's appearance (their colour lifted as on dark), a card's age in the frame's ink, the chat and its header light;
// Skills, in the list's place, wears it too; a reload paints it at once (the head's script); in dark the switch is off
// and says why. The small inks hold 4.5:1 in every look, measured in the page (lib/inkcheck.mjs, as test/inks.test.mjs
// does).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { INK_CHECK } from '../../lib/inkcheck.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-frame-');
const cwd = join(dir, 'blue-repo');

const BLUE = '#3b7ddd';

mkdirSync(join(cwd, '.claude', 'skills', 'paint'), { recursive: true });

writeFileSync(
  join(cwd, '.claude', 'skills', 'paint', 'SKILL.md'),
  '---\nname: paint\ndescription: Paint a thing blue\n---\n\nPaint it.\n',
);

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projects: { 'blue-repo': { color: BLUE } } }),
  });

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'A blue chat',
      prompt: 'paint it',
      reply: 'Painted.\n\n```js\nconst blue = 1;\n```',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const [chat] = chats;
  const card = `#slist > .card[data-id="${chat.id}"]`;

  await ctx.waitFor(`document.querySelector('${card}')?.style.getPropertyValue('--repo') === '${BLUE}'`, {
    what: "the project's blue",
    timeout: 10000,
  });

  await ctx.openChat(chat.id);
  const click = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);

  const attrs = () =>
    ctx.evaluate(
      `(({ theme, frame, skin }) => ({ theme, frame, skin: skin ?? null }))(document.documentElement.dataset)`,
    );

  /** The grounds as drawn: the window's, the list's, the chat's, the status bar's, the rail's; the sheet's shape;
   *  the list's ink; the dark frame's row as Settings has it. */
  const look = () =>
    ctx.evaluate(`(() => { const cs = s => getComputedStyle(document.querySelector(s));
    return { body: cs('body').backgroundColor, list: cs('#sessions').backgroundColor, chat: cs('#chat').backgroundColor,
      bar: cs('#sbar').backgroundColor, rail: cs('#rail').getPropertyValue('--frame').trim(), sheet: [cs('#chat').marginTop, cs('#chat').marginRight, cs('#chat').borderTopLeftRadius].join(' '), ink: cs('#sessions').getPropertyValue('--ink').trim(),
      lift: getComputedStyle(document.querySelector('${card}')).getPropertyValue('--lift').includes('max(l') ? 'dark' : 'light',
      say: document.querySelector('#frameRow small').textContent, off: document.querySelector('#frameRow').classList.contains('off'),
      ages: (c => [cs(\`\${c} .trow .title\`).color, cs(\`\${c} .trow .time\`).color])('#slist > .card:not(.active)'),
      on: document.querySelector('#darkFrame').checked, can: !document.querySelector('#darkFrame').disabled }; })()`);

  const darkFrame = async on => {
    await click('#darkFrame');
    await ctx.waitFor(`window.peix.prefs().darkFrame === ${on}`, { what: `the dark frame ${on ? 'on' : 'off'}` });
    await ctx.settle();
  };

  const appearance = async mode => {
    await click(`#lookPick [data-look="${mode}"]`);
    await ctx.waitFor(`document.documentElement.dataset.theme === '${mode}'`, { what: `Appearance › ${mode}` });
    await ctx.settle();
  };

  // light: the frame is the window's ground, the list's and the status bar's; the chat a sheet in it
  await appearance('light');

  ctx.assert.deepEqual(await attrs(), { theme: 'light', frame: 'light', skin: null }, 'Graphite, light');

  let seen = await look();

  ctx.assert.deepEqual(
    [seen.body, seen.list, seen.bar],
    ['rgb(241, 240, 236)', 'rgb(241, 240, 236)', 'rgb(241, 240, 236)'],
    'the frame round the chat',
  );

  ctx.assert.deepEqual(
    [seen.chat, seen.sheet],
    ['rgb(251, 250, 247)', '8px 8px 12px'],
    'the chat a sheet 8 px in, rounded',
  );

  ctx.assert.deepEqual(
    [seen.on, seen.can, seen.off, seen.say],
    [false, true, false, 'A dark frame round the light chat: the list, the rail and the status bar in the dark half'],
    'Settings › Dark frame: off, to be switched on',
  );

  out.light = await ctx.shot('light');

  // the dark frame round the light chat — the list, the rail and the status bar in the dark half's tokens, the cards on dark
  await darkFrame(true);

  ctx.assert.deepEqual(await attrs(), { theme: 'light', frame: 'dark', skin: null }, 'the frame dark, the chat light');

  seen = await look();

  ctx.assert.deepEqual(
    [seen.body, seen.list, seen.bar, seen.chat, seen.ink, seen.lift],
    ['rgb(18, 17, 16)', 'rgb(18, 17, 16)', 'rgb(18, 17, 16)', 'rgb(251, 250, 247)', '#f4f2ec', 'dark'],
    'the dark half round the light chat, its ink on the list, the card lifted as on dark',
  );

  // a card's age in the frame's ink, as its title (2026-11-29: the chat's, dark on the dark card)
  ctx.assert.equal(seen.ages[1], seen.ages[0], 'the age in the frame’s ink, as the title');

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.querySelector('#sessions')).colorScheme`),
    'dark',
    'the list’s own controls dark',
  );

  out.darkFrame = await ctx.shot('dark-frame');

  // Skills takes the list's place on the frame, and wears its half as the list does (2026-12-26: the light chat's inks)
  await click('#rail [data-place="skills"]');
  await ctx.waitFor(`document.querySelector('#sklist .skrow')`, { what: 'Skills on the dark frame' });

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(style => [style.backgroundColor, style.color, style.colorScheme])(getComputedStyle(document.querySelector('#skills')))`,
    ),
    ['rgb(18, 17, 16)', 'rgb(244, 242, 236)', 'dark'],
    'Skills in the dark half’s inks',
  );

  await click('#sklist .skrow');
  await ctx.waitFor(`document.querySelector('#sklist .skrow.sel')`, { what: 'a skill open, its row lit' });
  out.skills = await ctx.shot('dark-frame-skills');
  await click('#rail [data-place="skills"]');
  await ctx.settle();
  await ctx.reload();
  ctx.assert.equal((await attrs()).frame, 'dark', 'the dark frame after a reload');

  // the head's script paints the first frame in it, in light only
  out.head = JSON.parse(
    await ctx.evaluate(`JSON.stringify((src => [[{ look: 'light', darkFrame: true }, false], [{ look: 'dark', darkFrame: true }, false],
    [{ skinFollow: true, darkFrame: true }, false], [{ skinFollow: true, darkFrame: true }, true], [{ look: 'light' }, true]].map(([p, dark]) => {
    const doc = { documentElement: { dataset: {} } };
    new Function('localStorage', 'matchMedia', 'document', src)({ getItem: () => JSON.stringify(p) }, () => ({ matches: dark }), doc);
    return doc.documentElement.dataset.theme + ' ' + doc.documentElement.dataset.frame;
  }))(document.head.querySelector('script').textContent))`),
  );

  ctx.assert.deepEqual(
    out.head,
    ['light dark', 'dark dark', 'light dark', 'dark dark', 'light light'],
    'the first paint: the dark frame in light',
  );

  // in dark the switch is off, and says why: the frame Graphite's darkest round the chat
  await appearance('dark');
  ctx.assert.deepEqual(await attrs(), { theme: 'dark', frame: 'dark', skin: null });
  seen = await look();

  ctx.assert.deepEqual(
    [seen.body, seen.list, seen.bar, seen.chat],
    ['rgb(11, 10, 9)', 'rgb(11, 10, 9)', 'rgb(11, 10, 9)', 'rgb(18, 17, 16)'],
    'dark: the frame its darkest, the chat a step lighter',
  );

  ctx.assert.deepEqual(
    [seen.on, seen.can, seen.off, seen.say],
    [true, false, true, 'Only in light: in dark the frame is dark already'],
    'the switch kept, off in dark, with why',
  );

  out.dark = await ctx.shot('dark');

  // the inks: every look, each small ink against its grounds in the page
  const inks = JSON.parse(await ctx.evaluate(INK_CHECK));

  ctx.assert.ok(
    inks.worst[0].ratio >= 4.5,
    `inks under 4.5: ${inks.worst
      .filter(contrast => contrast.ratio < 4.5)
      .map(contrast => `${contrast.look} · ${contrast.ink} on ${contrast.on} ${contrast.ratio}`)
      .join('; ')}`,
  );

  ctx.assert.deepEqual(await attrs(), { theme: 'dark', frame: 'dark', skin: null }, 'put back');

  out.inks = `${inks.checked} pairs in ${inks.looks.length} looks, the lowest ${inks.worst[0].ratio} (${inks.worst[0].look} · ${inks.worst[0].ink} on ${inks.worst[0].on})`;
  return out;
}
