// The core names nothing of Graphite's (2026-12-12): public/js/graphite.js is the last part of the page before the
// stream and the boot, it hears the board's hooks and fills the cards' slots, and no other part reads a name it
// declares — so the board runs the same with the file gone, and a change to it cannot break the core at load.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { assemblePage } from '../lib/page.mjs';

test('no part of the page but graphite.js reads a name graphite.js declares', () => {
  const parts = assemblePage().parts.filter(part => part.endsWith('.js'));
  const own = parts.find(part => basename(part) === 'graphite.js');

  assert.ok(own, 'graphite.js is a part of the page');
  assert.ok(parts.indexOf(own) > parts.findIndex(part => basename(part) === 'transcript.js'), 'and among the last');

  const names = [...readFileSync(own, 'utf8').matchAll(/^(?:function|const|let) ([A-Za-z_$][\w$]*)/gm)].map(
    match => match[1],
  );

  assert.ok(names.includes('graphiteSync') && names.length > 20, `its names were read: ${names.length}`);

  for (const part of parts) {
    if (part === own) continue;

    const text = readFileSync(part, 'utf8');

    for (const name of names) {
      assert.doesNotMatch(
        text,
        new RegExp(`(?<![\\w$.'"-])${name.replace('$', '\\$')}(?![\\w$'"-])`),
        `${basename(part)} reads ${name}`,
      );
    }
  }
});
