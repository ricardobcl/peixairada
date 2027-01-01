// A drawer's environment is the board's minus every knob the server reads (2026-10-14; `BOARD_ENV`, `drawerEnv`). Held
// here by reading the server, not a drawer (2026-12-01, the review): terminals.test lists a real zsh's environment, which
// catches only a knob the test server happens to set — DB_FILE and USAGE_POLL_MS went in unlisted, and eight before them.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { BOARD_ENV } = await import('../server.mjs');
const { binKnob } = await import('../server/bins.mjs');

// what a drawer keeps on purpose: Claude Code's own folders, the system's and a tool's names, and the holder's
// TERM_LINGER_MS, which the holder takes off its PTY itself
const KEEP = new Set([
  'SSH_AUTH_SOCK', // what signs, and the session's folder: a goal's box lets the first in and shuts the other (linux/box.mjs)
  'GNUPGHOME',
  'XDG_RUNTIME_DIR',
  'CLAUDE_DIR',
  'CLAUDE_CONFIG_DIR',
  'PATH',
  'XDG_CONFIG_HOME',
  'XDG_STATE_HOME',
  'XDG_DATA_HOME',
  'XDG_CURRENT_DESKTOP',
  'DISPLAY',
  'WAYLAND_DISPLAY',
  'VSCODE_CLI_DATA_DIR',
  'XPC_SERVICE_NAME',
  'JIRA_API_TOKEN',
  'TERM_LINGER_MS',
]);

test('every name the server reads off its environment is stripped from a drawer, or kept on purpose', () => {
  const src = [
    'server.mjs',
    ...readdirSync(join(ROOT, 'server'), { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.mjs'))
      .map(file => join('server', file)),
  ]
    .map(file => readFileSync(join(ROOT, file), 'utf8'))
    .join('\n');

  const reads = new Set([...src.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)].map(match => match[1]));

  for (const match of src.matchAll(/findBin\('([a-z-]+)'/g)) reads.add(binKnob(match[1]));

  assert.ok(reads.has('PORT') && reads.has('DB_FILE') && reads.size > 60, `the server read: ${reads.size} names`);

  assert.deepEqual(
    [...reads].filter(name => !BOARD_ENV.has(name) && !KEEP.has(name)).sort(),
    [],
    'a knob of the server that a drawer would inherit: add it to BOARD_ENV (server/terminals/terms.mjs)',
  );

  assert.deepEqual(
    [...KEEP].filter(name => BOARD_ENV.has(name)),
    [],
    'a name both kept and stripped',
  );
});
