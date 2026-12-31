// The kinds of line in the transcripts held against the ones known (scripts/shapes.mjs): a new one is said once, by its type
// and flags and with no word of the chat's, and fails; once kept, it is known. On a made-up ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';
import { defaultFixture } from '../scripts/fixture.mjs';

const at = path => fileURLToPath(new URL(path, import.meta.url));

test('a kind of line nobody has looked at is said, and none of its words', () => {
  const { dir, chats } = defaultFixture(tmpDir('peix-shapes-'));
  const list = join(tmpDir('peix-shapes-list-'), 'shapes.json');

  copyFileSync(at('../scripts/shapes.json'), list);

  const shapes = (...args) => {
    const env = { ...process.env, CLAUDE_DIR: dir, SHAPES_FILE: list };

    const { status, stdout, stderr } = spawnSync(process.execPath, [at('../scripts/shapes.mjs'), ...args], {
      env,
      encoding: 'utf8',
    });

    return { status, out: stdout + stderr };
  };

  const plain = shapes();

  assert.deepEqual([plain.status, /, 0 not on the list$/m.test(plain.out)], [0, true], plain.out);

  const add = line => appendFileSync(chats[0].file, `${JSON.stringify({ version: '9.8.7', ...line })}\n`);

  add({ type: 'tea-break', secret: 'plum' });
  add({ type: 'user', origin: { kind: 'orchard' }, message: { role: 'user', content: 'plum jam' } });

  add({
    type: 'user',
    message: { role: 'user', content: 'Look: <jar_label id="1">plum jam</jar_label id="1"> and more' },
  });

  add({ type: 'user', message: { role: 'user', content: '<div>plum</div>' } }); // yours, and no name of Claude Code's
  add({ type: 'system', subtype: 'words, not a name: plum' });
  const { status, out } = shapes();
  const KINDS = ['tea-break', 'user from:orchard', 'user <jar_label>', 'system ?'];

  assert.equal(status, 1);
  for (const kind of KINDS) assert.ok(out.includes(`       1  ${kind}  (9.8.7)`), `${kind}: ${out}`);
  assert.match(out, /, 4 not on the list$/m);
  assert.doesNotMatch(out, /plum|div/);

  // kept: all but the tag, which could be words of yours, on a list that is public
  assert.equal(shapes('--keep').status, 1);
  const kept = JSON.parse(readFileSync(list, 'utf8'));

  assert.deepEqual(
    KINDS.map(kind => kept.includes(kind)),
    [true, true, false, true],
  );

  writeFileSync(list, JSON.stringify([...kept, 'user <jar_label>']));
  const known = shapes();

  assert.deepEqual([known.status, /, 0 not on the list$/m.test(known.out)], [0, true], known.out);
  assert.equal(shapes('--kep').status, 2);
});
