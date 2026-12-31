// What a Claude Code plugin brings that a chat calls by name, each where Claude Code finds it: its skills and commands in
// their own folders, in those its manifest says, or the one skill a plugin is.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CLAUDE_DIR } from '../server/env.mjs';
import { skillsFor } from '../server/skills.mjs';

const put = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

const word = name => `---\n${name ? `name: ${name}\n` : ''}description: What it does\n---\n\nDo it.\n`;
const plugins = {};

/** A plugin installed and on, its files by path, `manifest` its plugin.json. */
const plugin = (name, manifest, files) => {
  const at = join(CLAUDE_DIR, 'plugins', 'cache', 'acme', name, '1.0.0');

  plugins[`${name}@acme`] = [{ scope: 'user', installPath: at, version: '1.0.0' }];
  if (manifest) put(join(at, '.claude-plugin', 'plugin.json'), JSON.stringify({ name, ...manifest }));
  for (const [path, text] of Object.entries(files)) put(join(at, path), text);
};

const calls = name =>
  skillsFor([])
    .skills.filter(skill => skill.plugin === `${name}@acme`)
    .map(skill => `${skill.kind} ${skill.call}`)
    .sort();

test('a plugin’s skills and commands are found where Claude Code finds them', () => {
  // the usual folders, with no manifest at all; a skill over a command of its name
  plugin('review', null, {
    'commands/review-pr.md': word(''),
    'commands/team/notes.md': word(''),
    'commands/lint.md': word(''),
    'skills/lint/SKILL.md': word('lint'),
  });

  // folders the manifest adds for skills, and names instead for commands; none outside the plugin
  plugin(
    'kit',
    { skills: ['./more', './one', '../review/1.0.0/skills'], commands: ['./extra', './tour.md'] },
    {
      'skills/pack/SKILL.md': word('pack'),
      'more/wrap/SKILL.md': word('wrap'),
      'one/SKILL.md': word('single'),
      'commands/left.md': word(''),
      'extra/right.md': word(''),
      'tour.md': word(''),
    },
  );

  // commands by name, one of them with no file
  plugin(
    'named',
    { commands: { status: { source: './docs/how.md' }, about: { content: 'Say it.' } } },
    {
      'docs/how.md': word(''),
    },
  );

  // a plugin that is one skill; a SKILL.md at its root is nothing once it has a folder of them
  plugin('solo', null, { 'SKILL.md': word('solo-run') });
  plugin('both', null, { 'SKILL.md': word('root'), 'skills/in/SKILL.md': word('in') });

  put(join(CLAUDE_DIR, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins }));

  put(
    join(CLAUDE_DIR, 'settings.json'),
    JSON.stringify({ enabledPlugins: Object.fromEntries(Object.keys(plugins).map(key => [key, key !== 'solo@acme'])) }),
  );

  assert.deepEqual(calls('review'), ['command review:review-pr', 'command review:team:notes', 'skill review:lint']);

  assert.deepEqual(calls('kit'), [
    'command kit:right',
    'command kit:tour',
    'skill kit:pack',
    'skill kit:single',
    'skill kit:wrap',
  ]);

  assert.deepEqual(calls('named'), ['command named:status']);
  assert.deepEqual(calls('solo'), ['skill solo:solo-run']);
  assert.deepEqual(calls('both'), ['skill both:in']);

  const { skills } = skillsFor([]);
  const at = call => skills.find(skill => skill.call === call);

  assert.deepEqual([at('review:review-pr').name, at('review:review-pr').on], ['review-pr', true]);
  assert.match(at('review:review-pr').writeWhy, /plugin’s update rewrites it/, 'read-only');
  assert.equal(at('solo:solo-run').on, false, 'off in your settings');
});
