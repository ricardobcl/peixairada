// A round's shell (2026-12-14): the round's own gh and git come first on the PATH of every command its claude runs. A
// SessionStart hook, since Claude Code's shell sets the PATH of your login shell over the one it was started with; what
// is written to CLAUDE_ENV_FILE runs after that. Should this fail, the real gh is signed in nowhere and git's pushes go
// nowhere (server/loops/goals/round.mjs): less works, and nothing gets out.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

const quoted = text => `'${text.replaceAll("'", `'\\''`)}'`;

if (process.env.CLAUDE_ENV_FILE) {
  appendFileSync(process.env.CLAUDE_ENV_FILE, `export PATH=${quoted(join(import.meta.dirname, 'bin'))}:"$PATH"\n`);
}
