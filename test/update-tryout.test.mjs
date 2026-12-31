// The board's own update (2026-12-31): a new server is tried on a copy of what this board keeps, less what acts on this
// Mac or names an outside service, and has to stay up a moment. One that falls over it is held back, and the copy goes.
// The project is test/update-project.mjs's.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { project, TINY } from './update-project.mjs';

const state = {
  pinned: ['/acme/widgets'],
  projects: { fees: { id: 'fees', name: 'Fees', cwds: ['/acme/fees'], createdAt: '2026-12-01T09:00:00.000Z' } },
  worktrees: { '/acme/widgets-login': { repo: '/acme/widgets', branch: 'login', pr: null, head: 'a', at: 'x' } },
};

test('a new server is tried on a copy of your files, and one that does not stay up on them is not kept', async () => {
  const testProject = project();
  const dir = tmpDir('peix-');
  const roots = [{ dir: realpathSync(tmpDir('peix-org-')), org: 'acme' }];
  const saw = join(testProject.root, 'saw.json');

  // the tiny server that writes down what it was handed, `then` a moment after it first answered: up, whoever asks
  const tiny = then => `import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
${TINY}
const dir = dirname(process.env.STATE_FILE);
const [state, config] = ['state.json', 'config.json'].map(name => {
  try { return JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch { return null; }
});
const modes = state && [dir, join(dir, 'state.json'), join(dir, 'config.json')].map(path => statSync(path).mode & 0o777);
writeFileSync(${JSON.stringify(saw)}, JSON.stringify({ dir, state, config, modes }));
s.once('request', () => setTimeout(() => { ${then} }, 100));
`;

  const seen = () => JSON.parse(readFileSync(saw, 'utf8'));

  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));

  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({
      roots,
      jira: { site: 'https://acme.atlassian.net', email: 'ana@acme.example' },
      x: { tools: { host: 'acme.example' } },
      loops: [{ id: 'news', name: 'News', on: true, when: { cron: '* * * * *' }, do: 'brief' }],
      loopRules: { paused: false },
    }),
  );

  const srv = await startTestServer({ dir, env: { ...testProject.env, UPDATE_QUIET_MS: '60000' } });
  const update = async () => (await srv.post('api/update', { apply: true })).body;

  try {
    const before = testProject.head();
    const falls = testProject.push({ 'server.mjs': tiny('state.projects.fees.chat.id;') }, 'falls over');
    let said = await update();

    assert.match(
      said.error,
      new RegExp(`^${falls.slice(0, 7)} was not kept: its server started and did not stay up \\(TypeError: `),
    );

    assert.deepEqual([testProject.head(), said.why], [before, 'held']);
    const tried = seen();

    assert.deepEqual([tried.state.pinned, tried.state.projects], [state.pinned, state.projects]);
    assert.equal('worktrees' in tried.state, false, 'no tree it may take for its own');
    assert.deepEqual(Object.keys(tried.config).sort(), ['loopRules', 'loops', 'roots']);
    assert.deepEqual(tried.config.roots, roots);
    assert.deepEqual([tried.config.loops[0].on, tried.config.loopRules], [false, { paused: true }]);
    assert.deepEqual(tried.modes, [0o700, 0o600, 0o600]);
    assert.notEqual(tried.dir, dir);
    assert.equal(existsSync(tried.dir), false, 'the copy goes with the trial');

    const fine = testProject.push({ 'server.mjs': tiny('') }, 'the fix');

    said = await update();
    assert.deepEqual([testProject.head(), said.held, said.error ?? null], [fine, null, null]);
    assert.equal(existsSync(seen().dir), false);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).pinned, state.pinned);

    // yours unreadable just then: tried on an empty one, as before
    writeFileSync(join(dir, 'state.json'), '{"pinned": [');
    const next = testProject.push({ 'server.mjs': `${tiny('')}// again\n` }, 'another');

    said = await update();
    assert.equal(testProject.head(), next);
    assert.deepEqual([seen().state, existsSync(seen().dir)], [null, false]);
    assert.match(srv.logText(), /tried on an empty state, yours not copied/);
  } finally {
    await srv.stop();
  }
});
