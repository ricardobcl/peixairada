// One plugin and another (API 9, 2026-12-22): an offer asked for, its answer a copy, asked as the page loads by a plugin
// that comes before it; a plugin or an offer that is not there, one that throws, what is no plain JSON — each a rejection
// in words; and a place opened with something in hand, by another plugin or a banner's click, told to its `again` when it
// is open, one with none opened anew.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plask-'));
const config = join(box, 'config.json');

const plugin = (name, parts) => {
  const dir = join(box, 'plugins', name);
  const files = Object.keys(parts).map(part => [part, `${part}.${part === 'server' ? 'mjs' : 'js'}`]);

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name, api: 9, ...Object.fromEntries(files) }));
  for (const [part, file] of files) writeFileSync(join(dir, file), parts[part]);
};

plugin('asker', {
  page: `(() => {
  const asker = (window.acmeAsker = window.peix.ext.register('asker', {}));
  asker.ask('keeper:access', { role: 'reader' }).then(answer => { window.acmeEarly = answer; }, error => { window.acmeEarly = error.message; });
})();\n`,
});

plugin('keeper', {
  page: `(() => {
  const held = { list: ['one'] };
  const log = (window.acmeLog = []);
  window.acmeKeeper = window.peix.ext.register('keeper', {
    offers: {
      access: async (args, { from }) => ({ role: args.role, from }),
      held: () => held,
      broken: () => { throw new Error('No role lets you in'); },
      odd: () => 1n,
    },
    places: [
      { id: 'ask', title: 'Ask', icon: '', area: 'main', open: (el, handle, arg) => { el.textContent = 'ask'; log.push(['open', arg]); }, again: arg => log.push(['again', arg]), close: () => log.push(['close']) },
      { id: 'plain', title: 'Plain', icon: '', area: 'list', open: (el, handle, arg) => log.push(['plain', arg]) },
    ],
  });
  window.acmeHeld = held;
})();\n`,
  server: `export const start = ctx => {
  ctx.route(({ path }) => {
    if (path !== '/alert') return null;
    ctx.alert({ id: 'a1', title: 'It fires', open: { place: 'ask', arg: { stage: 'bravo' } } });
    ctx.alert({ id: 'a2', title: 'Too long', open: { place: 'ask', arg: 'x'.repeat(3000) } });
    return { body: {} };
  });
};\n`,
});

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};

  const ask = (what, args) =>
    ctx.evaluate(
      `window.acmeAsker.ask(${JSON.stringify(what)}, ${args || 'undefined'}).then(answer => ({ answer }), error => ({ error: error.message }))`,
    );

  const log = () => ctx.evaluate(`window.acmeLog.splice(0).map(line => line.map(part => part ?? null))`);

  out.early = await ctx.waitFor(`window.acmeEarly`, { what: 'what was asked as the page loaded' });
  ctx.assert.deepEqual(out.early, { role: 'reader', from: 'asker' }, 'a plugin after it, all the same');

  // ---- the answers, copies
  await ctx.evaluate(`window.acmeAsker.ask('keeper:held').then(answer => { answer.list.push('two'); })`);
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeHeld.list`), ['one'], "the asker's copy is its own");

  for (const [what, args, error] of [
    ['nobody:access', '', /^The nobody plugin is not on the board$/],
    ['keeper:nothing', '', /^The keeper plugin does not offer nothing$/],
    ['keeper:toString', '', /^The keeper plugin does not offer toString$/],
    ['keeper:broken', '', /^No role lets you in$/],
    ['keeper', '', /is not <plugin>:<offer>$/],
    ['keeper:odd', '', /^keeper:odd: plain JSON alone/],
    ['keeper:access', '(() => { const round = {}; round.round = round; return round; })()', /^ask: plain JSON alone/],
  ]) {
    ctx.assert.match((await ask(what, args)).error || '', error, what);
  }

  // ---- a place with something in hand
  const open = (id, arg = '') => ctx.evaluate(`window.acmeAsker.openPlace('${id}'${arg && `, ${arg}`})`);

  ctx.assert.equal(await open('keeper:ask', `{ role: 'reader' }`), true);
  ctx.assert.deepEqual(await log(), [['open', { role: 'reader' }]]);
  await open('keeper:ask');
  ctx.assert.deepEqual(await log(), [], 'open already, with nothing in hand');
  await open('keeper:ask', `{ role: 'writer' }`);
  ctx.assert.deepEqual(await log(), [['again', { role: 'writer' }]]);
  await open('keeper:plain', '1');
  await open('keeper:plain', '2');
  ctx.assert.deepEqual(await log(), [['close'], ['plain', 1], ['plain', 2]], 'one with no `again` is opened anew');
  ctx.assert.equal(await open('keeper:nowhere', '1'), false);

  // ---- a banner's click
  await ctx.evaluate(`window.acmeKeeper.api('GET', '/alert')`);
  await ctx.waitFor(`window.peixPluginOpen('keeper:a1')`, { what: 'its banner to open' });
  ctx.assert.deepEqual(await log(), [['open', { stage: 'bravo' }]]);
  await ctx.waitFor(`window.peixPluginOpen('keeper:a2')`, { what: 'the other one' });
  ctx.assert.deepEqual(await log(), [], 'one with too much in hand opens the place alone');
  return out;
}
