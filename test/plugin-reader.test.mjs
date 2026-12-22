// Claude asked by a plugin's server part (API 9, ctx.reader; server/plugin-reader.mjs), on the fake reader: the answer in
// the schema's shape or a rejection in words, one at a time, its prompt never in argv nor in the log, nothing of the
// board's or yours for it to reach, and its end with the plugin's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const SERVER = `export function start(ctx) {
  ctx.route(async ({ path, body }) => {
    if (path !== '/ask') return null;
    try {
      return { body: { answer: await ctx.reader(body) } };
    } catch (error) {
      return { body: { why: error.message } };
    }
  });
}
`;

const schemaOf = title => ({ title, type: 'object', properties: { query: { type: 'string' } }, required: ['query'] });

/** The fake's processes whose argv has `words`. */
const running = words =>
  execFileSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .filter(line => line.includes('fakereader.mjs') && line.includes(words));

test('plugins: ctx.reader asks Claude once, and holds it to that', { timeout: 60_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-ask');
  const dir = realpathSync(tmpDir('peix-'));
  const config = join(dir, 'config.json');

  mkdirSync(folder, { recursive: true, mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-ask', api: 9, server: 'server.mjs' }));
  writeFileSync(join(folder, 'server.mjs'), SERVER);
  writeFileSync(config, JSON.stringify({ plugins: [plugs] }));

  const srv = await startTestServer({ dir });

  writeFileSync(
    srv.env.FAKEREADER_FILE,
    JSON.stringify({
      reads: { 'the widgets sold': { query: 'select 1' } },
      fail: 'BREAK',
      hold: 'HOLD-THESE-WORDS',
      prose: 'IN-PROSE',
    }),
  );

  try {
    const schema = schemaOf('acme-answer');
    const ask = async body => (await srv.post('api/x/acme-ask/ask', body)).body;

    assert.deepEqual(await ask({ prompt: 'A query for the widgets sold', schema }), { answer: { query: 'select 1' } });

    // ---- what cannot be asked, in words
    assert.match((await ask({ prompt: ' ', schema })).why, /no prompt/);
    assert.match((await ask({ prompt: 'a', schema: { type: 'string' } })).why, /schema of an object/);
    assert.match((await ask({ prompt: 'a'.repeat(60_001), schema })).why, /too much to ask Claude/);
    assert.match((await ask({ prompt: 'a', schema, model: '--mcp-config' })).why, /no such model/);
    assert.equal((await ask({ prompt: 'BREAK', schema })).why, 'claude: fake failure');

    const prose = await ask({ prompt: 'IN-PROSE please', schema });

    assert.equal(prose.why, 'claude did not answer in the shape asked for', 'nothing of what it said');
    assert.match((await ask({ prompt: 'HOLD-THESE-WORDS', schema, timeout: 1000 })).why, /no answer in 1 s/);

    // ---- one at a time, what it is started with, and its end with the plugin
    const held = schemaOf('acme-held');
    const waiting = ask({ prompt: 'HOLD-THESE-WORDS', schema: held });
    const [line] = await waitFor(() => running('acme-held').length && running('acme-held'), { what: 'the reader' });

    assert.ok(!line.includes('HOLD-THESE-WORDS'), 'the prompt is not in argv');
    assert.match(line, /--permission-mode dontAsk --strict-mcp-config --setting-sources project --tools/);
    assert.match((await ask({ prompt: 'the widgets sold', schema })).why, /one at a time/);

    const pid = Number.parseInt(line, 10);

    writeFileSync(config, JSON.stringify({ plugins: [{ dir: plugs, off: true }] }));
    await waitFor(() => !alive(pid), { what: 'the reader ended with its plugin' });
    await waiting;

    writeFileSync(config, JSON.stringify({ plugins: [plugs] }));

    const again = await waitFor(
      async () => {
        const got = await ask({ prompt: 'the widgets sold', schema });

        return got?.answer && got;
      },
      { what: 'the plugin back' },
    );

    assert.deepEqual(again.answer, { query: 'select 1' }, 'the one that was held holds nothing up');

    const log = readFileSync(srv.log, 'utf8');

    assert.match(log, /plugin acme-ask asks Claude/);
    assert.doesNotMatch(log, /HOLD-THESE-WORDS|widgets sold|IN-PROSE/, 'none of the words are logged');
  } finally {
    await srv.stop();
  }
});
