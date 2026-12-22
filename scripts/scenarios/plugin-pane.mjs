// Settings › Plugins with a repo of thirteen (2026-12-21), as a workplace's is: a line each, what is not running first,
// what an update brings said a plugin at a time with one button, Back…, Remove and the switch on the source's own row, a
// switch a plugin. A line unfolds its words, its places' switches and its own settings; the settings' search finds
// those folded, and shows them. Stills in both appearances: up to date, an update waiting, one held for a newer board,
// some not running.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_API } from '../../lib/plugin-range.mjs';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plugpane-'));
const dev = join(box, 'dev');
const origin = join(box, 'github', 'acme', 'tools.git');
const config = join(box, 'config.json');

const WORDS = {
  alerts: 'What pages the team, and who has it',
  builds: 'Each branch’s last build, its log a tab beside the chat',
  deploys: 'Where each chat’s branch is deployed, and how far behind',
  docs: 'The handbook, searched from the launcher',
  feeds: 'The events a chat’s service sends, as they come',
  login: 'Signs you in to the shop, the office and the phone app, as whom you choose',
  logs: 'A service’s log, live, filtered by what the chat is about',
  metrics: 'A service’s numbers, before and after the branch',
  notes: 'Meeting notes that name a chat’s ticket',
  queues: 'What waits in each queue, and what failed',
  reviews: 'The PRs that wait on your team, by age',
  sims: 'A phone’s simulator on the chat’s branch',
  tunnels: 'The clusters’ ports on this Mac, opened when a chat wants one',
};

const NAMES = Object.keys(WORDS);

const git = (...args) =>
  execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-C', dev, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@example.com',
    },
  }).trim();

/** A plugin as the repo has it: its manifest, with `more` over it. */
const manifest = (name, more = {}) =>
  writeFileSync(
    join(dev, name, 'plugin.json'),
    JSON.stringify({
      name,
      api: 8,
      version: '0.3.0',
      description: WORDS[name],
      page: 'page.js',
      ...(name === 'logs' || name === 'sims' ? { server: 'server.mjs' } : {}),
      ...more,
    }),
  );

const commit = words => {
  git('add', '-A');
  git('commit', '-q', '-m', words);
};

for (const name of NAMES) {
  mkdirSync(join(dev, name), { recursive: true });
  manifest(name);

  const place = ['deploys', 'sims'].includes(name)
    ? `places: [{ id: 'main', title: '${name}', icon: '<circle cx="8" cy="8" r="5"/>', area: 'main', open() {} }],`
    : '';

  const settings =
    name === 'login'
      ? `settings: () => '<div class="srow set"><label class="sl" for="loginLast"><b>Remember whom you signed in as</b><small>For each app, until you pick another</small></label><input type="checkbox" class="sw" role="switch" id="loginLast"></div>',`
      : '';

  writeFileSync(join(dev, name, 'page.js'), `window.peix.ext.register('${name}', { ${place} ${settings} });\n`);
}

// two with a server part, each falling over when asked to
for (const name of ['logs', 'sims']) {
  writeFileSync(
    join(dev, name, 'server.mjs'),
    `export const start = ctx => ctx.route(() => { setTimeout(() => { throw new Error('${name === 'logs' ? 'its cluster answered nothing' : 'no simulator is installed'}'); }, 10); return { body: {} }; });\n`,
  );
}

git('init', '-q', '-b', 'main');
commit('first');
mkdirSync(join(box, 'github', 'acme'), { recursive: true });
execFileSync('git', ['clone', '-q', '--bare', dev, origin]);
git('remote', 'add', 'origin', origin);
writeFileSync(config, '{}');

const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'hello' }]);

export const meta = {
  server: true,
  fixture: fixture.dir,
  env: { CONFIG_FILE: config, PLUGIN_GITHUB: join(box, 'github') },
};

export default async function (ctx) {
  const out = {};
  const { look } = (await ctx.server.post('api/plugins/look', { source: 'acme/tools' })).body;

  await ctx.server.post('api/plugins/install', { look: look.id });
  await ctx.reload();
  const check = () => ctx.server.post('api/plugins/check', {});
  const text = sel => `document.querySelector('${sel}')?.innerText.replace(/\\s+/g, ' ').trim()`;

  /** What a list's lines say: a name and a version, and the words after them. */
  const lines = where =>
    ctx.evaluate(
      `[...document.querySelectorAll('${where} .xline')].filter(row => row.checkVisibility()).map(row => row.querySelector('b').textContent)`,
    );

  /** A still in each appearance. */
  const stills = async name => {
    for (const theme of ['light', 'dark']) {
      await ctx.evaluate(`document.documentElement.dataset.theme = '${theme}'`);
      await ctx.evaluate(`document.querySelector('#sbody').scrollTop = 0`);
      await ctx.settle();
      await ctx.shot(`${name}-${theme}`);
    }

    await ctx.evaluate(`document.documentElement.dataset.theme = 'light'`);
  };

  // up to date: thirteen lines, each one line high, and what a source can be told at its top
  await check();
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  await ctx.waitFor(`/Up to date/.test(${text('#plugUpd')})`, { what: 'the look' });
  await ctx.settle();
  out.lines = await lines('#plugList');

  ctx.assert.deepEqual(
    out.lines,
    NAMES.map(name => `${name} 0.3.0`),
  );

  out.pane = await ctx.evaluate(`(() => {
    const body = document.querySelector('#sbody');
    const tops = [...document.querySelectorAll('#plugList .xline')].map(row => Math.round(row.getBoundingClientRect().height));
    return { tallest: Math.max(...tops), content: body.scrollHeight, view: body.clientHeight,
      removeAt: Math.round(document.querySelector('#plugList [data-xact="remove"]').getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop),
      folded: document.querySelectorAll('#plugList .sfolded .srow').length, shown: [...document.querySelectorAll('#plugList .sfolded')].filter(el => el.checkVisibility()).length,
      stats: document.querySelectorAll('#plugList .xstat').length }; })()`);

  ctx.assert.ok(out.pane.tallest <= 36, `a line each: ${out.pane.tallest} px`);

  ctx.assert.ok(
    out.pane.removeAt < out.pane.view,
    `Remove without a scroll: at ${out.pane.removeAt} of ${out.pane.view}`,
  );

  ctx.assert.deepEqual([out.pane.shown, out.pane.stats], [0, 0], 'folded, and nothing said of what is well');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#plugBad').hidden`), true);
  await stills('up-to-date');

  // a click unfolds one, by the keyboard too; its settings are its own part's
  const line = name => `document.querySelector('#plugSet .xplug[data-name="${name}"]')`;

  await ctx.evaluate(`${line('login')}.querySelector('.xopen').click()`);

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[${line('login')}.querySelector('.xopen').getAttribute('aria-expanded'), document.querySelector('#loginLast').checkVisibility(), ${line('logs')}.querySelector('.sfolded').checkVisibility()]`,
    ),
    ['true', true, false],
  );

  await ctx.evaluate(`document.querySelector('#loginLast').click()`);
  await ctx.settle();
  await ctx.shot('unfolded');

  // the search, into what is folded: a place's switch, under the plugin it is of, and only that
  await ctx.evaluate(`${line('login')}.querySelector('.xopen').click()`);
  await ctx.fill('#sq', 'on the rail');

  await ctx.waitFor(`document.querySelector('#settings').classList.contains('finding')`, { what: 'the search' });

  ctx.assert.deepEqual(await lines('#plugList'), ['deploys 0.3.0', 'sims 0.3.0'], 'found folded, their plugins said');

  ctx.assert.equal(
    await ctx.evaluate(`document.getElementById('plugRail-x:deploys:main').checkVisibility()`),
    true,
    'and shown',
  );

  await ctx.fill('#sq', 'remember whom');
  ctx.assert.deepEqual(await lines('#plugList'), ['login 0.3.0'], 'a plugin’s own setting');
  await ctx.settle();
  await ctx.shot('found');
  await ctx.fill('#sq', '');
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#loginLast').checked`),
    true,
    'the row kept, what was set in it too',
  );

  ctx.assert.equal((await lines('#plugList')).length, 13, 'folded again');

  // an update: a plugin at a time, its commits a click away; more than three counted
  for (const name of ['login', 'logs']) {
    manifest(name, { version: '0.4.0' });
    commit(`${name}: the next one`);
  }

  git('push', '-q', 'origin', 'main');
  await check();
  await ctx.waitFor(`/0\\.4\\.0/.test(${text('#plugUpd')})`, { what: 'the update' });
  out.update = await ctx.evaluate(text('#plugUpd .srow'));

  ctx.assert.match(
    out.update,
    /^login 0\.3\.0 → 0\.4\.0 · logs 0\.3\.0 → 0\.4\.0 acme\/tools@main.* 2 commits Update…$/,
  );

  await ctx.evaluate(`document.querySelector('#plugUpd summary').click()`);
  await stills('update');

  // …one that wants a newer board: held, in words, the way to it the button
  for (const name of NAMES) manifest(name, { api: PLUGIN_API + 1, version: '0.5.0' });
  commit('every plugin on the next API');
  git('push', '-q', 'origin', 'main');
  await check();
  await ctx.waitFor(`/newer board/.test(${text('#plugUpd')})`, { what: 'the hold' });
  out.held = await ctx.evaluate(text('#plugUpd .srow'));

  ctx.assert.match(
    out.held,
    /and 10 more .*needs a newer board: alerts, builds, deploys and 10 more ask for .*The board’s update$/,
  );

  await stills('held');
  await ctx.evaluate(`document.querySelector('#plugUpd [data-xact="board"]').click()`);
  await ctx.waitFor(`document.querySelector('#spSystem').checkVisibility()`, { what: 'the board’s own updates' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);

  // one switched off alone: its source and the rest run on, and it says so by its switch
  await ctx.evaluate(`${line('notes')}.querySelector('.xline .sw').click()`);
  await ctx.waitFor(`/12 plugins, 1 off/.test(${text('#plugList .xhead')})`, { what: 'one off' });
  ctx.assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).plugins[0].without, ['notes']);
  ctx.assert.equal((await lines('#plugList')).length, 13, 'its line where it was');

  // two fall over: above all else, in full, the way back beside them
  for (const name of ['logs', 'sims']) await ctx.server.api(`api/x/${name}/`);
  await ctx.waitFor(`document.querySelectorAll('#plugBad .xline').length === 2`, { what: 'the two, first' });
  out.bad = await ctx.evaluate(text('#plugBad'));

  ctx.assert.match(
    out.bad,
    /^Not running logs 0\.3\.0 Error: its cluster answered nothing Start again sims 0\.3\.0 Error: no simulator is installed Start again$/,
  );

  ctx.assert.ok(
    await ctx.evaluate(
      `!!(document.querySelector('#plugBad').compareDocumentPosition(document.querySelector('#plugUpd')) & Node.DOCUMENT_POSITION_FOLLOWING)`,
    ),
    'above the updates',
  );

  ctx.assert.match(await ctx.evaluate(text('#plugList .xhead')), /^10 of 12 running, 1 off/);
  await stills('not-running');
  await ctx.evaluate(`${line('logs')}.querySelector('.xline [data-xact="restart"]').click()`);
  await ctx.waitFor(`document.querySelectorAll('#plugBad .xline').length === 1`, { what: 'one back in its place' });
  ctx.assert.equal((await lines('#plugList'))[6], 'logs 0.3.0', 'where it was among them');

  // Remove asks once more, on the button: it is beside the switch
  await ctx.evaluate(`document.querySelector('#plugList [data-xact="remove"]').click()`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#plugList [data-xact="remove"]').textContent`),
    'Remove all 13?',
  );

  ctx.assert.equal((await ctx.server.api('api/plugins')).body.entries.length, 1, 'still there');

  // none running is never said to be up to date
  git('reset', '-q', '--hard', 'HEAD~3');
  git('push', '-q', '--force', 'origin', 'main');
  await check();
  await ctx.waitFor(`/Up to date/.test(${text('#plugUpd')})`, { what: 'nothing new' });
  const file = JSON.parse(readFileSync(config, 'utf8'));

  file.plugins[0].without = NAMES.filter(name => name !== 'sims');
  writeFileSync(config, JSON.stringify(file));

  out.none = await ctx.waitFor(`(said => /None of it is running/.test(said) && said)(${text('#plugUpd .srow')})`, {
    what: 'said as it is',
  });

  return out;
}
