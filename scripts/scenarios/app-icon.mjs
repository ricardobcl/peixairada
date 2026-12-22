// The app's icon (2026-12-21): Settings › Appearance › App icon — each drawn, terracotta by day and on graphite at
// night, the one picked marked; a pick saved in the setup, worn by the browser's tab and About at once, and put on the
// installed app (a stand-in here), which the row says as it goes; a hand edit of the setup followed. The screenshots: the
// row in both halves, and About in each.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const root = tmpDir('peix-icon-');
const plist = join(root, 'peixAIrada.app/Contents/Info.plist');
const build = join(root, 'build');

mkdirSync(join(root, 'peixAIrada.app/Contents'), { recursive: true });
writeFileSync(plist, '<key>PeixIcon</key><string>thinking</string>\n');

// build.sh's part, held a moment so the row can be read as it goes
writeFileSync(
  build,
  `#!/bin/sh\nsleep 1\nprintf '<key>PeixIcon</key><string>surface</string>\\n' > "${plist}"\necho "installed → it"\n`,
  { mode: 0o755 },
);

export const meta = {
  server: true,
  prefs: { skinFollow: false, look: 'light' },
  env: { UPDATE_BUILD_BIN: build, BOARD_APP: join(root, 'peixAIrada.app') },
};

export default async function (ctx) {
  const say = () => ctx.evaluate(`document.querySelector('#iconSay').textContent`);
  const picked = () => ctx.evaluate(`document.querySelector('#iconPick [aria-checked="true"]').dataset.icon`);
  const tab = () => ctx.evaluate(`document.querySelector('link[rel="icon"]').getAttribute('href')`);

  const pane = async (name, label, sel) => {
    await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="${name}"]').click()`);
    await ctx.settle();

    const clip = await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('${sel}').getBoundingClientRect())`,
    );

    await ctx.shot(label, clip);
  };

  const look = mode => ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'Settings' });

  ctx.assert.deepEqual(
    await ctx.evaluate(`[...document.querySelectorAll('#iconPick button')].map(b => b.textContent)`),
    ['Thinking', 'Breath', 'Surface', 'Spinnaker'],
  );

  ctx.assert.equal(await picked(), 'thinking', 'the default');
  ctx.assert.equal(await tab(), '/favicon.ico?thinking');
  ctx.assert.match(await say(), /^In the Dock.*closes the app and opens it again$/);

  // every copy's gradients and masks are its own
  const ids = await ctx.evaluate(`[...document.querySelectorAll('.logo [id]')].map(e => e.id)`);

  ctx.assert.equal(new Set(ids).size, ids.length, 'no id twice');
  await pane('look', 'row-light', '#iconRow');
  await pane('about', 'about-light', '#about .ahero');

  await ctx.evaluate(`document.querySelector('#iconPick [data-icon="surface"]').click()`);
  await ctx.waitFor(`document.querySelector('#iconSay').textContent.startsWith('Going on the app')`, { what: 'the row saying it goes on' }); // prettier-ignore
  ctx.assert.equal(await picked(), 'surface');
  ctx.assert.equal(await tab(), '/favicon.ico?surface');
  ctx.assert.equal((await ctx.server.api('api/config')).body.icon, 'surface');

  await ctx.waitFor(`document.querySelector('#iconSay').textContent.startsWith('In the Dock')`, {
    what: 'it on the app',
  });

  await look('dark');
  await ctx.waitFor(`document.documentElement.dataset.theme === 'dark'`, { what: 'the dark half' });
  await pane('look', 'row-dark', '#iconRow');
  await pane('look', 'pane-dark', '#settings');
  await pane('about', 'about-dark', '#about .ahero');

  // the setup edited by hand; the app is not followed here, its stand-in always ends in Surface
  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ icon: 'spinnaker' }),
  });

  await ctx.waitFor(`document.querySelector('#iconPick [aria-checked="true"]').dataset.icon === 'spinnaker'`, { what: 'another page’s pick' }); // prettier-ignore
  await ctx.waitFor(`document.querySelector('#iconSay').textContent.startsWith('Not on the app yet')`, { what: 'the app in another' }); // prettier-ignore
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="look"]').click()`);
  await pane('about', 'about-spinnaker', '#about .ahero');

  return { picked: await picked(), say: await say() };
}
