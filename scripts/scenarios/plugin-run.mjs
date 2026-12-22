// A plugin's command run in a tab of its own (runInTab, API 7, 2026-12-20): in front, its title the tab's, its output
// shown; ended well, its tab goes and the plugin hears 0; failed, a zsh stays on its output, the code on its tab, and
// the plugin hears it. The same run pressed again while it runs is the one shown, never a second. Pressed in a place that
// covers the chat, the place gives the column back once the run has started; one that did not start leaves it up.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plrun-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'builds');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'builds', api: 8, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  const builds = window.peix.ext.register('builds', { places: [{ id: 'home', title: 'Builds', icon: '', area: 'main',
    open: el => { el.innerHTML = '<p>Builds</p>'; } }] });
  window.acmeBuilds = builds;
  window.acmeRuns = [];
  window.acmeRun = (command, title) =>
    builds.runInTab(builds.current(), command, { title }).then(
      ran => window.acmeRuns.push({ title, ...ran }),
      error => window.acmeRuns.push({ title, error: error.message }),
    );
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

const LABELS = `JSON.stringify([...document.querySelectorAll('#ptabs .ptab, #ptabsB .ptab')].map(b => ({ on: b.classList.contains('on'), label: [...b.childNodes].find(n => n.nodeType === 3)?.textContent || '' })))`;

export default async function (ctx) {
  const [chat] = fixture.chats;
  const out = {};
  const screen = async () => [...(await ctx.screen(0)), ...(await ctx.screen(1))].join('\n');
  const runs = () => ctx.evaluate(`window.acmeRuns.length`);

  await ctx.openChat(chat.id);
  await ctx.waitFor(`typeof window.acmeRun === 'function'`, { what: 'the plugin up' });

  // ended well: in front while it runs, its output shown, then its tab gone and 0 heard
  await ctx.evaluate(`void window.acmeRun('echo acme-built-$((40 + 2)); sleep 2', 'Build it')`);

  out.running = await waitFor(
    async () => JSON.parse(await ctx.evaluate(LABELS)).find(tab => tab.label === 'Build it' && tab.on) || null,
    { what: 'its tab, in front', timeout: 20_000 },
  );

  out.built = await waitFor(async () => (/acme-built-42/.test(await screen()) ? await screen() : null), {
    what: 'its output',
    timeout: 20_000,
  });

  ctx.assert.match(out.built, /\$ echo acme-built-\$\(\(40 \+ 2\)\); sleep 2/, 'its line said first');
  await ctx.shot('running');
  await ctx.waitFor(`window.acmeRuns.length === 1`, { what: 'its end heard', timeout: 20_000 });
  out.ended = await ctx.evaluate(`window.acmeRuns[0]`);
  ctx.assert.deepEqual(out.ended, { title: 'Build it', code: 0 });

  await waitFor(
    async () => (JSON.parse(await ctx.evaluate(LABELS)).some(tab => tab.label === 'Build it') ? null : true),
    { what: 'its tab gone', timeout: 10_000 },
  );

  // failed: the code heard, a zsh left on its output, the code on its tab
  await ctx.evaluate(`void window.acmeRun('echo acme-broke; (exit 3)', 'Break it')`);
  await ctx.waitFor(`window.acmeRuns.length === 2`, { what: 'the failure heard', timeout: 20_000 });
  out.failed = await ctx.evaluate(`window.acmeRuns[1]`);
  ctx.assert.deepEqual(out.failed, { title: 'Break it', code: 3 });

  out.stays = await waitFor(
    async () => JSON.parse(await ctx.evaluate(LABELS)).find(tab => tab.label === 'Break it · exit 3') || null,
    { what: 'its tab staying, with the code', timeout: 10_000 },
  );

  await waitFor(async () => (/acme-broke/.test(await screen()) && /exit 3/.test(await screen())) || null, {
    what: 'its output and its code on screen',
    timeout: 10_000,
  });

  await ctx.shot('failed');

  // pressed twice while it runs: one tab
  const before = await ctx.evaluate(`(window.peix.session(${JSON.stringify(chat.id)}).shells || []).length`);

  await ctx.evaluate(`void window.acmeRun('sleep 3', 'Wait')`);

  await waitFor(async () => (JSON.parse(await ctx.evaluate(LABELS)).some(tab => tab.label === 'Wait') ? true : null), {
    what: 'the first press’s tab',
    timeout: 20_000,
  });

  await ctx.evaluate(`void window.acmeRun('sleep 3', 'Wait')`);
  await ctx.waitFor(`window.acmeRuns.length === 4`, { what: 'both presses heard its end', timeout: 20_000 });
  out.twice = await ctx.evaluate(`window.acmeRuns.slice(2)`);

  ctx.assert.deepEqual(out.twice, [
    { title: 'Wait', code: 0 },
    { title: 'Wait', code: 0 },
  ]);

  const shells = await ctx.evaluate(
    `(window.peix.session(${JSON.stringify(chat.id)}).shells || []).filter(term => term.run === 'Wait').length`,
  );

  ctx.assert.equal(shells, 1, `one run, never two (${before} before)`);
  ctx.assert.equal(await runs(), 4);

  // pressed in a place over the chat that is open: the place goes, the tab is in sight with the keys
  const covered = () => ctx.evaluate(`document.querySelector('#main').classList.contains('xmain')`);

  for (const first of ['', 'window.acmeBuilds.closePlace(); ']) {
    const title = first ? 'Shut first' : 'From a place';

    await ctx.evaluate(`window.acmeBuilds.openPlace('home')`);
    ctx.assert.equal(await covered(), true);
    await ctx.evaluate(`${first}void window.acmeRun('sleep 2', ${JSON.stringify(title)})`);

    await waitFor(
      async () => JSON.parse(await ctx.evaluate(LABELS)).find(tab => tab.label === title && tab.on) || null,
      { what: `${title}: its tab, in front`, timeout: 20_000 },
    );

    ctx.assert.equal(await covered(), false, `${title}: nothing over it`);

    await ctx.waitFor(`!!document.activeElement.closest('.tbody') && document.activeElement.checkVisibility()`, {
      what: `${title}: the keys in it`,
    });
  }

  await ctx.waitFor(`window.acmeRuns.length === 6`, { what: 'both heard', timeout: 20_000 });
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeRuns.slice(4).map(run => run.code)`), [0, 0]);

  // one that could not start: said where it was asked, its place still there
  await ctx.evaluate(`window.acmeBuilds.openPlace('home')`);
  await ctx.evaluate(`void window.acmeRun('echo ' + 'a'.repeat(9000), 'Too long')`);
  await ctx.waitFor(`window.acmeRuns.length === 7`, { what: 'the refusal heard' });
  out.refused = await ctx.evaluate(`window.acmeRuns[6]`);
  ctx.assert.match(out.refused.error, /8000 characters at most/);
  ctx.assert.equal(await covered(), true, 'the place stays');
  return out;
}
