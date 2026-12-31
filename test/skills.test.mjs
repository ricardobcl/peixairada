// Skills (2026-12-12, night, later still): what a chat on the board can reach and where each lives — a folder's own and
// the one above it to the repo's root, yours, claude.ai's synced, a plugin's —, who wins a name (yours over the
// folder's, a skill over a command), what each may run, the agents that preload it; how chats used them, read from
// every transcript — Claude's pick once though written twice, yours typed, the listing each chat's model saw, Claude
// Code's own counts — and a typed one's line in the chat; and what the board may write, a project's .claude/ alone: a
// state (one key of settings.local.json, the rest kept, never over a file that does not parse, never in CLAUDE_DIR or a
// folder not on the board), a skill begun, a copy. The marketplaces' offer from their clones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { agentFiles, makeFixture, skillLines, skillListingLine } from '../scripts/fixture.mjs';

const put = (srv, path, body) =>
  srv.api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const skillFile = (dir, front, body = '# It\n\nDo it.\n') => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), `---\n${front}\n---\n\n${body}`);
};

test(
  'skills: where each lives, who wins a name, how chats used them, and what the board may write',
  { timeout: 60_000 },
  async () => {
    const root = tmpDir('peix-skills-');
    const repo = join(root, 'storefront');
    const other = join(root, 'billing-api');
    const claudeDir = join(root, 'claude');
    const plugin = join(root, 'plugin-cache', 'tools');
    const market = join(root, 'market');

    // the repo: its own skills (one with a script and a line Claude Code runs), a command its skill shadows, a skill
    // yours shadows, an agent that preloads one; a skill one folder up its tree, from a nested chat's point of view
    mkdirSync(join(repo, '.git'), { recursive: true });
    mkdirSync(join(other, '.git'), { recursive: true });

    skillFile(
      join(repo, '.claude', 'skills', 'deploy'),
      'name: deploy\ndescription: Ship the storefront to production\nallowed-tools:\n  - Bash(git *)\n  - Read\nargument-hint: "[env]"',
      '# Deploy\n\nCheck: !`git status`\n',
    );

    mkdirSync(join(repo, '.claude', 'skills', 'deploy', 'scripts'), { recursive: true });
    writeFileSync(join(repo, '.claude', 'skills', 'deploy', 'scripts', 'go.sh'), 'echo go\n');
    chmodSync(join(repo, '.claude', 'skills', 'deploy', 'scripts', 'go.sh'), 0o755);
    skillFile(join(repo, '.claude', 'skills', 'mine'), 'name: mine\ndescription: The repo’s copy');

    skillFile(
      join(repo, '.claude', 'skills', 'quiet'),
      'name: quiet\ndescription: Only when asked\ndisable-model-invocation: Yes  # yours\nallowed-tools: Read Bash(git *)',
    );

    mkdirSync(join(repo, '.claude', 'commands'), { recursive: true });

    writeFileSync(
      join(repo, '.claude', 'commands', 'deploy.md'),
      '---\ndescription: The old deploy\n---\nDo it the old way.\n',
    );

    mkdirSync(join(repo, '.claude', 'agents'), { recursive: true });

    writeFileSync(
      join(repo, '.claude', 'agents', 'shipper.md'),
      '---\nname: shipper\ndescription: Ships\nskills:\n  - deploy\n---\nShip.\n',
    );

    writeFileSync(
      join(repo, '.claude', 'settings.local.json'),
      `${JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, skillOverrides: { quiet: 'name-only' } }, null, 2)}\n`,
    );

    // yours, claude.ai's, a plugin's
    skillFile(join(claudeDir, 'skills', 'mine'), 'name: mine\ndescription: Your own');
    mkdirSync(join(claudeDir, 'commands'), { recursive: true });

    writeFileSync(
      join(claudeDir, 'commands', 'standup.md'),
      '---\ndescription: The day in a paragraph\n---\nWrite it.\n',
    );

    skillFile(
      join(claudeDir, 'skills', 'synced', 'bucket-1', 'deep-research'),
      'name: deep-research\ndescription: Research a topic',
    );

    writeFileSync(
      join(claudeDir, 'skills', 'synced', 'bucket-1', 'manifest.json'),
      JSON.stringify({ skills: [{ name: 'deep-research', source: 'anthropic' }] }),
    );

    skillFile(join(plugin, 'skills', 'lint'), 'name: lint\ndescription: Lint the code');
    mkdirSync(join(claudeDir, 'plugins'), { recursive: true });

    writeFileSync(
      join(claudeDir, 'plugins', 'installed_plugins.json'),
      JSON.stringify({
        version: 2,
        plugins: { 'tools@acme': [{ scope: 'user', installPath: plugin, version: '1.0.0' }] },
      }),
    );

    writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify({ enabledPlugins: { 'tools@acme': true } }));

    writeFileSync(
      join(claudeDir, '.claude.json'),
      JSON.stringify({ skillUsage: { deploy: { usageCount: 7, lastUsedAt: 1797000000000 } } }),
    );

    // a marketplace you added, cloned: one plugin in the clone with a skill and hooks, one elsewhere
    skillFile(join(market, 'plugins', 'helper', 'skills', 'explain'), 'name: explain\ndescription: Explain the code');
    mkdirSync(join(market, 'plugins', 'helper', 'hooks'), { recursive: true });
    mkdirSync(join(market, '.claude-plugin'), { recursive: true });

    writeFileSync(
      join(market, '.claude-plugin', 'marketplace.json'),
      JSON.stringify({
        name: 'acme',
        plugins: [
          { name: 'helper', description: 'Explains code', source: './plugins/helper', category: 'learning' },
          { name: 'tools', description: 'Tools', source: { source: 'github', repo: 'acme/tools' } },
        ],
      }),
    );

    writeFileSync(
      join(claudeDir, 'plugins', 'known_marketplaces.json'),
      JSON.stringify({ acme: { installLocation: market } }),
    );

    // the chats: one in the repo — Claude picks deploy (written twice), you type mine, its listing —; one in the other
    const at = new Date(Date.now() - 3600_000);
    const deployDir = join(repo, '.claude', 'skills', 'deploy');

    const {
      chats: [, bills],
    } = makeFixture(claudeDir, [
      {
        cwd: repo,
        title: 'Ship it',
        prompt: 'ship it',
        reply: 'shipped',
        at,
        lines: id => [
          skillListingLine({
            id,
            cwd: repo,
            skills: [
              ['deploy', 'Ship the storefront to production'],
              ['mine', 'Your own'],
              ['anthropic-skills:deep-research', 'Research a topic'],
              ['code-review', 'Review the code'],
            ],
            at,
          }),
          ...skillLines({
            id,
            cwd: repo,
            skill: 'deploy',
            dir: deployDir,
            at: new Date(at.getTime() + 5000),
            twice: true,
          }),
          ...skillLines({
            id,
            cwd: repo,
            skill: 'mine',
            dir: join(claudeDir, 'skills', 'mine'),
            typed: true,
            at: new Date(at.getTime() + 9000),
          }),
        ],
      },
      { cwd: other, title: 'Bills', prompt: 'bills', reply: 'billed', at },
    ]);

    // and a workflow's agent of the other one, which picks a skill itself
    agentFiles({
      ...{ dir: claudeDir, lead: bills, run: 'wf_1' },
      agents: [
        { id: 'w1', asked: 'Look it over', calls: [{ name: 'Skill', input: { skill: 'tools:lint' }, result: '' }] },
      ],
    });

    const srv = await startTestServer({ claudeDir });

    try {
      const chats = (await srv.api('api/sessions')).body.sessions;
      const ship = chats.find(chat => chat.cwd === repo);

      assert.ok(ship, 'the repo’s chat is on the board');

      // ---- the list ----
      const list = await srv.api(`api/skills?cwd=${encodeURIComponent(repo)}`);

      assert.equal(list.status, 200);

      const by = (scope, name, kind = 'skill') =>
        list.body.skills.find(skill => skill.scope === scope && skill.name === name && skill.kind === kind);

      assert.deepEqual(
        ['project deploy', 'project mine', 'project quiet', 'personal mine', 'synced deep-research', 'plugin lint'].map(
          key => !!by(...key.split(' ')),
        ),
        [true, true, true, true, true, true],
        `every source: ${list.body.skills.map(skill => `${skill.scope}:${skill.name}`)}`,
      );

      const deploy = by('project', 'deploy');

      assert.deepEqual(deploy.tools, ['Bash(git *)', 'Read'], 'a list in the frontmatter');
      assert.equal(deploy.args, '[env]', 'a quoted value');
      assert.equal(deploy.scripts, true, 'a script in it, by its execute bit');
      assert.equal(deploy.shell, true, 'a line Claude Code runs');
      assert.equal(deploy.files, 2, 'SKILL.md and the script');
      assert.deepEqual(deploy.at, [repo], 'the folder asked about');

      assert.equal(
        by('synced', 'deep-research').call,
        'anthropic-skills:deep-research',
        'claude.ai’s as the listing calls it',
      );

      assert.equal(by('synced', 'deep-research').source, 'anthropic');
      assert.equal(by('plugin', 'lint').call, 'tools:lint', 'a plugin’s under its name');
      assert.equal(by('plugin', 'lint').on, true, 'on in your settings');
      assert.equal(by('project', 'quiet').auto, false, 'only when you type it');
      assert.deepEqual(by('project', 'quiet').tools, ['Read', 'Bash(git *)']);
      assert.ok(by('personal', 'standup', 'command'), 'an old command of yours');

      const here = list.body.projects[repo];

      assert.equal(here.shadowed[by('project', 'mine').id], by('personal', 'mine').id, 'yours wins over the folder’s');
      assert.equal(here.shadowed[by('project', 'deploy', 'command').id], deploy.id, 'a skill over a command');

      assert.deepEqual(here.states.quiet, {
        state: 'name-only',
        from: 'local',
        file: join(repo, '.claude', 'settings.local.json'),
      });

      assert.deepEqual(
        here.agents.map(agent => [agent.name, agent.skills]),
        [['shipper', ['deploy']]],
        'an agent that preloads one',
      );

      assert.equal(here.writable, true);

      // ---- a page ----
      const page = await srv.api(
        `api/skills/page?dir=${encodeURIComponent(deployDir)}&cwd=${encodeURIComponent(repo)}`,
      );

      assert.equal(page.status, 200);
      assert.match(page.body.body, /^# Deploy/);

      assert.deepEqual(
        page.body.files.files.map(file => [file.path, file.script]),
        [
          ['SKILL.md', false],
          ['scripts/go.sh', true],
        ],
      );

      assert.equal(
        (await srv.api(`api/skills/page?dir=${encodeURIComponent('/etc')}`)).status,
        404,
        'a folder no list names is no page',
      );

      // ---- the uses ----
      const usage = await srv.api('api/skills/usage?wait=1');

      assert.deepEqual(
        usage.body.uses.map(use => [use.name, use.how, use.dir, use.chat]),
        [
          ['deploy', 'claude', deployDir, ship.id],
          ['mine', 'you', join(claudeDir, 'skills', 'mine'), ship.id],
          ['tools:lint', 'claude', null, bills.id],
        ],
        'Claude’s pick once, written twice; yours typed; each with its folder; a workflow’s agent’s, its chat’s',
      );

      assert.deepEqual(Object.keys(usage.body.listings[ship.id].chars), [
        'deploy',
        'mine',
        'anthropic-skills:deep-research',
        'code-review',
      ]);

      assert.equal(usage.body.listings[ship.id].chars.deploy, '- deploy: Ship the storefront to production'.length);

      assert.equal(
        usage.body.listings[ship.id].words['code-review'],
        'Review the code',
        'Claude Code’s own, seen only there',
      );

      assert.equal(usage.body.counts.deploy.count, 7, 'Claude Code’s own count');

      const again = await srv.api(`api/skills?cwd=${encodeURIComponent(repo)}`);

      assert.deepEqual(
        again.body.builtins.map(builtin => [builtin.name, builtin.words]),
        [['code-review', 'Review the code']],
        'Claude Code’s own: what a listing named that nothing on disk is',
      );

      const mine = await srv.api(`api/sessions/${ship.id}/skills`);

      assert.deepEqual(
        mine.body.uses.map(use => use.name),
        ['deploy', 'mine'],
        'one chat’s',
      );

      assert.ok(mine.body.listing, 'and its listing');

      // a typed skill is a line in the chat
      const messages = await srv.api(`api/sessions/${ship.id}/messages`);
      const typed = messages.body.entries.find(entry => entry.kind === 'skill');

      assert.deepEqual([typed?.name, typed?.dir], ['mine', join(claudeDir, 'skills', 'mine')]);

      // ---- a state ----
      const settings = join(repo, '.claude', 'settings.local.json');
      const off = await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'off' });

      assert.equal(off.status, 200);

      assert.deepEqual(
        JSON.parse(readFileSync(settings, 'utf8')),
        { permissions: { allow: ['Bash(ls)'] }, skillOverrides: { quiet: 'name-only', deploy: 'off' } },
        'one key, the rest kept',
      );

      await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'on' });
      await put(srv, 'api/skills/state', { cwd: repo, name: 'quiet', state: 'on' });

      assert.deepEqual(
        JSON.parse(readFileSync(settings, 'utf8')),
        { permissions: { allow: ['Bash(ls)'] } },
        'on is no entry, and none left no key',
      );

      assert.equal(
        (await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'loud' })).status,
        400,
        'a state is one of four',
      );

      assert.equal(
        (await put(srv, 'api/skills/state', { cwd: join(root, 'elsewhere'), name: 'deploy', state: 'off' })).status,
        400,
        'a folder not on the board',
      );

      assert.equal(
        (await put(srv, 'api/skills/state', { cwd: claudeDir, name: 'deploy', state: 'off' })).status,
        400,
        'never in CLAUDE_DIR',
      );

      writeFileSync(settings, '{ broken');

      assert.equal(
        (await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'off' })).status,
        409,
        'a file that does not parse',
      );

      assert.equal(readFileSync(settings, 'utf8'), '{ broken', 'is left as it is');

      // one only you can read stays so; one that is a link is written where it leads, and never into CLAUDE_DIR
      const kept = '{ "env": { "TOKEN": "made up" } }';

      writeFileSync(settings, kept);
      chmodSync(settings, 0o600);
      assert.equal((await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'off' })).status, 200);
      assert.equal(statSync(settings).mode & 0o777, 0o600);

      const dotfile = join(root, 'dotfiles', 'local.json');

      mkdirSync(join(root, 'dotfiles'));
      writeFileSync(dotfile, kept, { mode: 0o600 });
      rmSync(settings);
      symlinkSync(dotfile, settings);
      assert.equal((await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'off' })).status, 200);
      assert.equal(readlinkSync(settings), dotfile, 'a link still');

      assert.deepEqual(JSON.parse(readFileSync(dotfile, 'utf8')), {
        env: { TOKEN: 'made up' },
        skillOverrides: { deploy: 'off' },
      });

      assert.equal(statSync(dotfile).mode & 0o777, 0o600);

      const own = join(claudeDir, 'linked.json');

      writeFileSync(own, kept);
      rmSync(settings);
      symlinkSync(own, settings);
      assert.equal((await put(srv, 'api/skills/state', { cwd: repo, name: 'deploy', state: 'off' })).status, 400);
      assert.equal(readFileSync(own, 'utf8'), kept, 'Claude Code’s own is left as it is');
      rmSync(settings);

      // ---- a skill begun, a copy ----
      const made = await srv.post('api/skills', {
        cwd: repo,
        name: 'release-notes',
        description: 'Draft the release notes',
      });

      assert.equal(made.status, 201);

      assert.match(
        readFileSync(join(repo, '.claude', 'skills', 'release-notes', 'SKILL.md'), 'utf8'),
        /^---\nname: release-notes\ndescription: "Draft the release notes"\n---\n\n# Release notes\n/,
      );

      assert.equal(
        (await srv.post('api/skills', { cwd: repo, name: 'release-notes', description: 'again' })).status,
        409,
        'not over one',
      );

      assert.equal(
        (await srv.post('api/skills', { cwd: repo, name: 'Bad Name', description: 'x' })).status,
        400,
        'a name Claude Code takes',
      );

      assert.equal(
        (await srv.post('api/skills', { cwd: repo, name: 'blank', description: ' ' })).status,
        400,
        'a description',
      );

      const copied = await srv.post('api/skills/copy', { dir: deployDir, cwd: other });

      assert.equal(copied.status, 201);
      assert.ok(existsSync(join(other, '.claude', 'skills', 'deploy', 'scripts', 'go.sh')), 'with its files');

      assert.equal(
        (await srv.post('api/skills/copy', { dir: deployDir, cwd: other })).status,
        409,
        'not over one there',
      );

      assert.equal(
        (await srv.post('api/skills/copy', { dir: deployDir, cwd: repo })).status,
        409,
        'not into its own folder',
      );

      assert.equal(
        (await srv.post('api/skills/copy', { dir: '/etc', cwd: other })).status,
        404,
        'only a skill the board knows',
      );

      // one that is a link to its folder: its files, and a link inside it as it is
      const away = join(tmpDir(), 'linked');

      mkdirSync(away, { recursive: true });
      writeFileSync(join(away, 'SKILL.md'), '---\nname: linked\ndescription: Kept elsewhere\n---\n\n# Linked\n');
      writeFileSync(join(away, 'steps.md'), 'one\n');
      symlinkSync('steps.md', join(away, 'again.md'));
      symlinkSync(away, join(claudeDir, 'skills', 'linked'));
      const linked = await srv.post('api/skills/copy', { dir: join(claudeDir, 'skills', 'linked'), cwd: other });
      const there = join(other, '.claude', 'skills', 'linked');

      assert.equal(linked.status, 201, linked.body.error);
      assert.ok(!lstatSync(there).isSymbolicLink(), 'a folder of its own');
      assert.equal(readFileSync(join(there, 'steps.md'), 'utf8'), 'one\n');
      assert.equal(readlinkSync(join(there, 'again.md')), 'steps.md');
      rmSync(join(claudeDir, 'skills', 'linked'));

      // ---- the gallery ----
      const offer = await srv.api('api/skills/gallery');
      const helper = offer.body.markets[0].plugins.find(item => item.name === 'helper');

      assert.equal(offer.body.markets[0].name, 'acme');

      assert.deepEqual(
        helper.brings.skills.map(skill => skill.name),
        ['explain'],
        'what a plugin in the clone brings',
      );

      assert.equal(helper.brings.hooks, true);
      assert.equal(helper.installed, false);

      assert.equal(
        offer.body.markets[0].plugins.find(item => item.name === 'tools').brings,
        undefined,
        'one elsewhere, its words only',
      );
    } finally {
      await srv.stop();
    }
  },
);
