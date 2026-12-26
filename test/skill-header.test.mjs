// A skill's header, read and written (2026-12-26): the server (skillFront) and the page's editor (skFront) read the same
// values out of it — quotes with their escapes, words going on over the next lines, a block, a list, a map —, and one of
// them written by the form reads back as it was typed, every other line of the file left as it stood.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { skillFront } from '../server/skills.mjs';

const page = readFileSync(new URL('../public/js/skills/skill-edit.js', import.meta.url), 'utf8');
const from = page.indexOf('// ---- the header, read as the server reads it');
const to = page.indexOf('// ---- colour:');

const { skFront, skYaml, skYamlSet } = new Function(
  `${page.slice(from, to)}\nreturn { skFront, skYaml, skYamlSet };`,
)();

const file = lines => `---\n${lines.join('\n')}\n---\n\n# Hi\n`;

test('a header’s values are read as YAML reads them, by the server and the page alike', () => {
  for (const [lines, want] of /** @type {[string[], object][]} */ ([
    [['description: "Use for \\"ship it\\" or \\\\n."'], { description: 'Use for "ship it" or \\n.' }],
    [["description: 'It''s the one'"], { description: "It's the one" }],
    [['description: "caf\\u00e9 \\x41\\tb"'], { description: 'café A\tb' }],
    [
      ['description: Draft the notes from the commits', '  since the last tag.', '', '  Then ask.', 'name: x'],
      { description: 'Draft the notes from the commits since the last tag.\nThen ask.', name: 'x' },
    ],
    [['description: "Draft \\"the', '  notes\\""', 'model: opus'], { description: 'Draft "the notes"', model: 'opus' }],
    [['description:', '  Draft the notes: all', '  of them'], { description: 'Draft the notes: all of them' }],
    [['description: >-', '  Draft', '  the notes', 'name: x'], { description: 'Draft the notes', name: 'x' }],
    [['allowed-tools: Read,', '  Grep'], { 'allowed-tools': 'Read, Grep' }],
    [['allowed-tools: [Read,', '  "Bash(git *)"]'], { 'allowed-tools': ['Read', 'Bash(git *)'] }],
    [['allowed-tools:', '  - Read', "  - 'It''s'"], { 'allowed-tools': ['Read', "It's"] }],
    [['metadata:', '  owner: me', '  team: x'], { metadata: { text: '  owner: me\n  team: x' } }],
    [["description: '", 'name: "'], { description: "'", name: '"' }],
  ])) {
    assert.deepEqual(skillFront(file(lines)).fields, want, lines.join(' | '));
    assert.deepEqual(skFront(file(lines)).fields, want, `the page: ${lines.join(' | ')}`);
  }
});

test('a value the form writes reads back as typed, and nothing else of the file moves', () => {
  const around = value => ['# a note', 'name: x', ...value, "argument-hint: '[a]'", 'metadata:', '  owner:   me'];

  for (const value of [
    ['description: "Use for \\"ship it\\"."'],
    ["description: 'It''s the one'"],
    ['description: Draft the notes', '  since the last tag.'],
    ['description:', '  Draft the notes'],
    ['description: >-', '  Draft', '  the notes'],
  ]) {
    const text = file(around(value));
    const typed = `${skFront(text).fields.description}!`;
    const written = skYamlSet(text, 'description', [`description: ${skYaml(typed)}`]);

    assert.equal(skillFront(written).fields.description, typed, value.join(' | '));
    assert.equal(written.replace(/^description: .*\n/m, ''), file(around([])), 'the rest as it stood');
  }
});
