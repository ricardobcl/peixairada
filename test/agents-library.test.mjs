// The one agent reader: every custom agent a chat can reach — a folder's own and each above it to the repo's root, yours,
// a plugin's (its subfolder part of the name) —, read three folders deep; who wins a name (the nearest folder, then yours),
// two files of one folder under one name, Claude Code's own from the chats' listings; what is off in a file (no
// description, a bad name, a key Claude Code does not read or one mistyped, a colour it does not know, what a plugin's
// agent may not set); a folder's deny rules and default agent, read; where the board may write.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { agentLibrary, agentsFor, scanSkills } from '../server.mjs';
import { agentCallLines, agentListingLine, makeFixture } from '../scripts/fixture.mjs';

const agent = (file, front, body = 'You do the thing.') => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `---\n${front}\n---\n\n${body}\n`);
};

test('the library: where each agent lives, who wins its name, what is off in it, what the folder says', async () => {
  const claudeDir = process.env.CLAUDE_DIR;
  const top = realpathSync(tmpDir('peix-agentlib-'));
  const repo = join(top, 'storefront');
  const web = join(repo, 'web');
  const kit = join(top, 'kit');

  mkdirSync(join(repo, '.git'), { recursive: true });
  agent(join(repo, '.claude', 'agents', 'reviewer.md'), 'name: reviewer\ndescription: Reviews the diff\ncolor: purple');
  agent(join(web, '.claude', 'agents', 'reviewer.md'), 'name: reviewer\ndescription: Reviews the web part');
  agent(join(web, '.claude', 'agents', 'deep', 'auditor.md'), 'name: auditor\ndescription: Audits\ntools: Read, Grep');
  agent(join(web, '.claude', 'agents', 'auditor-copy.md'), 'name: auditor\ndescription: The same name');

  agent(
    join(web, '.claude', 'agents', 'messy.md'),
    'name: Messy_One\ndisallowed-tools: Bash\nallowed-tools: Read\ncolour: red\ncolor: teal\nskills:\n  - deploy',
  );

  agent(join(web, '.claude', 'agents', 'Explore.md'), 'name: Explore\ndescription: My own explorer');
  writeFileSync(join(web, '.claude', 'agents', 'README.md'), '# What these are\n');
  agent(join(claudeDir, 'agents', 'reviewer.md'), 'name: reviewer\ndescription: Yours');
  agent(join(claudeDir, 'agents', 'scout.md'), 'name: scout\ndescription: Reads only');

  agent(
    join(kit, 'agents', 'review', 'deep.md'),
    'name: deep\ndescription: Deep review\nhooks:\n  Stop: []\npermissionMode: acceptEdits\nmodel: opus',
  );

  mkdirSync(join(claudeDir, 'plugins'), { recursive: true });

  writeFileSync(
    join(claudeDir, 'plugins', 'installed_plugins.json'),
    JSON.stringify({ version: 2, plugins: { 'kit@acme': [{ scope: 'user', installPath: kit }] } }),
  );

  writeFileSync(
    join(claudeDir, 'settings.json'),
    JSON.stringify({ enabledPlugins: { 'kit@acme': true }, permissions: { deny: ['Agent(scout)'] } }),
  );

  mkdirSync(join(web, '.claude'), { recursive: true });

  writeFileSync(
    join(web, '.claude', 'settings.local.json'),
    JSON.stringify({ agent: 'reviewer', permissions: { deny: ['Task(auditor)', 'Bash(rm *)'] } }),
  );

  // a chat's listing names Claude Code's own
  makeFixture(claudeDir, [
    {
      cwd: web,
      title: 'Web',
      prompt: 'go',
      reply: 'gone',
      lines: id => [
        agentListingLine({
          id,
          cwd: web,
          agents: [
            ['Explore', 'Read-only search', 'All tools except Edit'],
            ['general-purpose', 'Researches'],
            ['claude', 'The chat itself'],
            ['reviewer', 'Reviews the web part'],
          ],
          builtin: ['Explore', 'general-purpose', 'claude'],
        }),
      ],
    },
  ]);

  await scanSkills();
  const lib = agentLibrary([web]);

  const by = (scope, call, near = '') =>
    lib.agents.find(one => one.scope === scope && one.call === call && one.file.includes(near));

  const here = lib.projects[web];

  assert.deepEqual(
    lib.agents.map(one => `${one.scope}:${one.call}`).sort(),
    [
      'personal:reviewer',
      'personal:scout',
      'plugin:kit:review:deep',
      'project:Explore',
      'project:Messy_One',
      'project:auditor',
      'project:auditor',
      'project:reviewer',
      'project:reviewer',
    ],
    'every source, three folders deep; a plugin’s subfolder in its name; a note with no frontmatter is none',
  );

  const near = by('project', 'reviewer', '/web/');
  const above = by('project', 'reviewer', '/storefront/.claude/');

  assert.equal(here.shadowed[above.id], near.id, 'the nearest folder’s wins');
  assert.equal(here.shadowed[by('personal', 'reviewer').id], near.id, 'a folder’s over yours');
  assert.equal(Object.keys(here.twins).length, 1, 'two files of one folder under one name');
  assert.deepEqual([near.description, near.at], ['Reviews the web part', [web]]);
  assert.deepEqual(by('project', 'auditor', '/deep/').tools, ['Read', 'Grep']);
  assert.equal(by('project', 'Explore').sameAsBuiltin, true, 'a name Claude Code’s own has too');

  assert.deepEqual(by('project', 'Messy_One').problems, [
    'no description: Claude has nothing to pick it by',
    'named Messy_One: a name is lowercase letters, digits and hyphens',
    'disallowed-tools: Claude Code reads disallowedTools',
    'allowed-tools: Claude Code reads tools',
    'colour: not one of the keys Claude Code documents',
    'colour teal: Claude Code knows red, orange, yellow, green, cyan, blue, purple, pink',
  ]);

  const deep = by('plugin', 'kit:review:deep');

  assert.deepEqual(
    deep.problems,
    ['hooks: Claude Code ignores it in a plugin’s agent', 'permissionMode: Claude Code ignores it in a plugin’s agent'],
    'what a plugin’s agent may not set',
  );

  assert.deepEqual([deep.plugin, deep.on, deep.model], ['kit@acme', true, 'opus']);

  assert.deepEqual(
    here.deny.map(rule => [rule.name, rule.from]),
    [
      ['scout', 'yours'],
      ['auditor', 'local'],
    ],
    'Agent(…) and Task(…) deny rules, nothing else',
  );

  assert.deepEqual([here.setting.name, here.setting.from], ['reviewer', 'local'], 'the default agent');

  assert.deepEqual(
    lib.builtins.map(builtin => [builtin.name, builtin.words, builtin.tools]),
    [
      ['claude', 'The chat itself', '*'],
      ['Explore', 'Read-only search', 'All tools except Edit'],
      ['general-purpose', 'Researches', '*'],
    ],
    'Claude Code’s own, from the listing',
  );

  assert.equal(by('personal', 'scout').writeWhy, null, 'yours, in ~/.claude/agents');
  assert.equal(deep.writeWhy, 'its plugin’s update rewrites it');
  assert.equal(near.writeWhy, 'not a folder on the board', 'a folder with no chat on the board');

  // the new chat's picker: nearest first, a name once, a plugin's subfolder, Claude Code's own from the listing but `claude`
  assert.deepEqual(
    agentsFor(web).agents.map(one => [one.name, one.source]),
    [
      ['auditor', 'folder'],
      ['Explore', 'folder'],
      ['Messy_One', 'folder'],
      ['reviewer', 'folder'],
      ['scout', 'user'],
      ['kit:review:deep', 'plugin'],
      ['general-purpose', 'builtin'],
    ],
  );
});

test('the routes: the library for a folder on the board, an agent’s page, every run', { timeout: 60_000 }, async () => {
  const root = realpathSync(tmpDir('peix-agentroutes-'));
  const claudeDir = join(root, 'claude');
  const repo = join(root, 'storefront');

  mkdirSync(join(repo, '.git'), { recursive: true });

  agent(
    join(repo, '.claude', 'agents', 'reviewer.md'),
    'name: reviewer\ndescription: Reviews the diff\ntools: Read, Grep\nmodel: sonnet',
    'You review diffs.\n\n## How\n\nRisks first.',
  );

  makeFixture(claudeDir, [
    {
      cwd: repo,
      title: 'Ship it',
      prompt: 'ship it',
      reply: 'shipped',
      lines: id => agentCallLines({ id, cwd: repo, type: 'reviewer', asked: 'Review the diff', agentId: 'a1' }).lines,
    },
  ]);

  const srv = await startTestServer({ claudeDir });

  try {
    const list = await srv.api(`api/skills/agents?cwd=${encodeURIComponent(repo)}`);
    const reviewer = list.body.agents.find(one => one.call === 'reviewer');

    assert.equal(list.status, 200);
    assert.deepEqual([reviewer.scope, reviewer.writeWhy, list.body.projects[repo].writable], ['project', null, true]);

    const page = await srv.api(
      `api/skills/agents/page?file=${encodeURIComponent(reviewer.file)}&cwd=${encodeURIComponent(repo)}`,
    );

    assert.equal(page.status, 200);
    assert.match(page.body.body, /^You review diffs\./, 'its prompt, the frontmatter apart');
    assert.equal(page.body.fields.model, 'sonnet');

    assert.equal(
      (await srv.api(`api/skills/agents/page?file=${encodeURIComponent('/etc/hosts')}`)).status,
      404,
      'a file no list names is no page',
    );

    const usage = await srv.api('api/skills/agents/usage?wait=1');

    assert.deepEqual(
      usage.body.runs.map(run => [run.type, run.asked, run.tokens]),
      [['reviewer', 'Review the diff', 12000]],
    );
  } finally {
    await srv.stop();
  }
});

test(
  'an agent’s file, read and saved: over the hash it was opened at, in a project on the board and in yours, never a plugin’s',
  { timeout: 60_000 },
  async () => {
    const root = realpathSync(tmpDir('peix-agentfile-'));
    const claudeDir = join(root, 'claude');
    const repo = join(root, 'storefront');
    const kit = join(root, 'kit');
    const reviewer = join(repo, '.claude', 'agents', 'reviewer.md');
    const scout = join(claudeDir, 'agents', 'scout.md');
    const deep = join(kit, 'agents', 'deep.md');

    mkdirSync(join(repo, '.git'), { recursive: true });
    agent(reviewer, 'name: reviewer\ndescription: Reviews the diff');
    agent(scout, 'name: scout\ndescription: Reads only');
    agent(deep, 'name: deep\ndescription: Deep review');
    mkdirSync(join(claudeDir, 'plugins'), { recursive: true });

    writeFileSync(
      join(claudeDir, 'plugins', 'installed_plugins.json'),
      JSON.stringify({ version: 2, plugins: { 'kit@acme': [{ scope: 'user', installPath: kit }] } }),
    );

    makeFixture(claudeDir, [{ cwd: repo, title: 'Ship it', prompt: 'ship it', reply: 'shipped' }]);
    const srv = await startTestServer({ claudeDir });

    const put = body =>
      srv.api('api/skills/agents/file', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    try {
      const opened = await srv.api(`api/skills/agents/file?file=${encodeURIComponent(reviewer)}`);

      assert.equal(opened.status, 200);
      assert.equal(opened.body.writeWhy, null, 'a project’s, in a folder on the board');
      const next = opened.body.text.replace('Reviews the diff', 'Reviews the diff, risks first');

      assert.equal((await put({ file: reviewer, text: next, base: opened.body.hash })).status, 200);
      assert.equal(readFileSync(reviewer, 'utf8'), next);

      const stale = await put({ file: reviewer, text: 'mine', base: opened.body.hash });

      assert.deepEqual([stale.status, stale.body.text], [409, next], 'a change made since: refused, with the text now');

      const same = await srv.api(
        `api/skills/agents/file?file=${encodeURIComponent(reviewer)}&known=${stale.body.hash}`,
      );

      assert.equal(same.body.same, true, 'asked whether it moved');
      const yours = await srv.api(`api/skills/agents/file?file=${encodeURIComponent(scout)}`);

      assert.equal(yours.body.writeWhy, null, 'yours, in ~/.claude/agents');

      assert.equal(
        (await put({ file: scout, text: `${yours.body.text}\nMore.\n`, base: yours.body.hash })).status,
        200,
      );

      const plugin = await srv.api(`api/skills/agents/file?file=${encodeURIComponent(deep)}`);

      assert.equal(plugin.body.writeWhy, 'its plugin’s update rewrites it');

      assert.equal((await put({ file: deep, text: 'x', base: plugin.body.hash })).status, 403, 'never a plugin’s');

      assert.equal((await srv.api(`api/skills/agents/file?file=${encodeURIComponent('/etc/hosts')}`)).status, 404);
    } finally {
      await srv.stop();
    }
  },
);

test(
  'an agent begun blank, in a project or yours; one copied into a project, never over one, never a plugin’s that would come alive',
  { timeout: 60_000 },
  async () => {
    const root = realpathSync(tmpDir('peix-agentnew-'));
    const claudeDir = join(root, 'claude');
    const repo = join(root, 'storefront');
    const other = join(root, 'billing');
    const kit = join(root, 'kit');

    for (const dir of [repo, other]) mkdirSync(join(dir, '.git'), { recursive: true });
    agent(join(kit, 'agents', 'deep.md'), 'name: deep\ndescription: Deep review\nhooks:\n  Stop: []');
    agent(join(kit, 'agents', 'plain.md'), 'name: plain\ndescription: A plain review');
    mkdirSync(join(claudeDir, 'plugins'), { recursive: true });

    writeFileSync(
      join(claudeDir, 'plugins', 'installed_plugins.json'),
      JSON.stringify({ version: 2, plugins: { 'kit@acme': [{ scope: 'user', installPath: kit }] } }),
    );

    makeFixture(claudeDir, [
      { cwd: repo, title: 'Ship it', prompt: 'ship it', reply: 'shipped' },
      { cwd: other, title: 'Bills', prompt: 'bills', reply: 'billed' },
    ]);

    const srv = await startTestServer({ claudeDir });

    try {
      const made = await srv.post('api/skills/agents', {
        cwd: repo,
        name: 'release-checker',
        description: 'Checks a release',
      });

      assert.equal(made.status, 201);

      assert.equal(
        readFileSync(join(repo, '.claude', 'agents', 'release-checker.md'), 'utf8'),
        '---\nname: release-checker\ndescription: "Checks a release"\n---\n\n# Release checker\n\n',
      );

      assert.equal(
        (await srv.post('api/skills/agents', { cwd: repo, name: 'release-checker', description: 'again' })).status,
        409,
      );

      assert.equal(
        (await srv.post('api/skills/agents', { cwd: repo, name: 'Bad Name', description: 'x' })).status,
        400,
      );

      assert.equal((await srv.post('api/skills/agents', { cwd: repo, name: 'quiet', description: ' ' })).status, 400);

      assert.equal(
        (await srv.post('api/skills/agents', { cwd: join(root, 'elsewhere'), name: 'x', description: 'x' })).status,
        400,
        'a folder not on the board',
      );

      const yours = await srv.post('api/skills/agents', { name: 'scout', description: 'Reads only', where: 'yours' });

      assert.deepEqual([yours.status, yours.body.file], [201, join(claudeDir, 'agents', 'scout.md')]);

      const copied = await srv.post('api/skills/agents/copy', {
        file: join(repo, '.claude', 'agents', 'release-checker.md'),
        cwd: other,
      });

      assert.equal(copied.status, 201);

      assert.ok(
        readFileSync(join(other, '.claude', 'agents', 'release-checker.md'), 'utf8').includes('Checks a release'),
      );

      assert.equal(
        (
          await srv.post('api/skills/agents/copy', {
            file: join(repo, '.claude', 'agents', 'release-checker.md'),
            cwd: other,
          })
        ).status,
        409,
        'not over one',
      );

      assert.equal(
        (
          await srv.post('api/skills/agents/copy', {
            file: join(repo, '.claude', 'agents', 'release-checker.md'),
            cwd: repo,
          })
        ).status,
        409,
        'not into its own folder',
      );

      assert.equal(
        (await srv.post('api/skills/agents/copy', { file: join(kit, 'agents', 'plain.md'), cwd: repo })).status,
        201,
        'a plugin’s',
      );

      const alive = await srv.post('api/skills/agents/copy', { file: join(kit, 'agents', 'deep.md'), cwd: repo });

      assert.equal(alive.status, 409, 'one whose hooks a project would run');
      assert.match(alive.body.error, /sets hooks/);
      assert.equal((await srv.post('api/skills/agents/copy', { file: '/etc/hosts', cwd: repo })).status, 404);
    } finally {
      await srv.stop();
    }
  },
);
