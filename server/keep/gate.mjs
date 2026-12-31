// The gate every claude the board starts has (2026-12-27, lib/keepgate): a hook asked before each tool that could post,
// merge, set a clock or write in the board's own folder. It stops nothing but in a chat that keeps going, by the file
// this writes: who they are and what each may do alone. Claude Code reads --settings along with yours, so your own hooks
// and permissions stand (tried on 2.1.358: refused in sh -c, by the API, in an agent, with every permission skipped,
// after a resume).
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PORT, ROOT, STATE_FILE } from '../env.mjs';
import { privateDir } from '../key.mjs';

const GATE_FILE = join(dirname(STATE_FILE), 'keeps.json');
const quoted = path => `'${path.replaceAll("'", "'\\''")}'`;

const SETTINGS = JSON.stringify({
  hooks: {
    PreToolUse: [
      {
        matcher: '^(Bash|Monitor|Edit|MultiEdit|Write|NotebookEdit|AskUserQuestion|ScheduleWakeup|CronCreate|mcp__.*)$',
        hooks: [
          {
            type: 'command',
            command: [join(ROOT, 'lib', 'keepgate', 'gate.sh'), process.execPath, GATE_FILE].map(quoted).join(' '),
            timeout: 30,
          },
        ],
      },
    ],
  },
});

export const gateArgs = () => ['--settings', SETTINGS];

let written = null;

/** Who keeps going now, for the gate, and the port the board answers on, which is not theirs to call. No chat, no file.
 *  @param {Record<string, { may: string, over: boolean }>} kept */
export function writeGate(kept) {
  const all = Object.entries(kept).map(([id, may]) => [id, { ...may, port: PORT }]);
  const said = all.length ? JSON.stringify(Object.fromEntries(all)) : '';

  if (said === written) return;

  if (said) {
    privateDir(dirname(GATE_FILE));
    writeFileSync(`${GATE_FILE}.new`, said, { mode: 0o600 });
    renameSync(`${GATE_FILE}.new`, GATE_FILE);
  } else rmSync(GATE_FILE, { force: true });

  written = said;
}
