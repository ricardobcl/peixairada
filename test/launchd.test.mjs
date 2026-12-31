// The login agent's plist (scripts/launchd.sh print): what this shell has that the server needs goes into it — the
// headless Chrome, and since 2026-12-31 what signs the app, which the board rebuilds by itself — escaped, and nothing it
// has not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/launchd.sh', import.meta.url));

/** The agent's environment, as macOS reads the plist. */
function agentEnv(env) {
  const plist = execFileSync(SCRIPT, ['print'], { env: { ...process.env, CHROME: '', CODESIGN_ID: '', ...env } });

  const read = execFileSync('plutil', ['-extract', 'EnvironmentVariables', 'json', '-o', '-', '-'], { input: plist });

  return JSON.parse(read.toString());
}

test(
  'the agent has what this shell names: Chrome and the app’s signer',
  { skip: process.platform !== 'darwin' && 'macOS’s own tools' },
  () => {
    const plain = agentEnv({ PORT: '7399', NOTIFY: 'off' });

    assert.deepEqual(Object.keys(plain).sort(), ['NOTIFY', 'PATH', 'PORT']);
    assert.deepEqual([plain.PORT, plain.NOTIFY], ['7399', 'off']);
    const named = agentEnv({ CHROME: '/a/chrome', CODESIGN_ID: 'Apple Development: R&D (ACME1)' });

    assert.deepEqual([named.CHROME, named.CODESIGN_ID], ['/a/chrome', 'Apple Development: R&D (ACME1)']);
  },
);
