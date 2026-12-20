#!/usr/bin/env node
// A stand-in for your login shell (2026-12-20), where a plugin's server part reads its environment from
// (PLUGIN_SHELL_BIN, server/shell-env.mjs), for every test server: `-ilc <command>` runs the command through /bin/sh
// with the variables FAKE_SHELL_FILE's `exports` names added, after printing its `noise` (what an rc echoes). Read
// afresh each run, so a test changes what the next reading finds. Its other knobs, there too: `hang` never runs the
// command (and `child` leaves a `sleep` of its own hanging, its pid in `.child`), `exit` ends with that code first. Each run appends a line to FAKE_SHELL_FILE's `.runs` beside it.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const file = process.env.FAKE_SHELL_FILE;
const [flags, command] = process.argv.slice(2);
let knobs = {};

try {
  knobs = file ? JSON.parse(readFileSync(file, 'utf8')) : {};
} catch (error) {
  if (error.code !== 'ENOENT') throw error; // no file is a shell with an empty rc
}

if (file) appendFileSync(`${file}.runs`, `${flags}\n`);
if (knobs.noise) process.stdout.write(knobs.noise);

if (knobs.hang) {
  setInterval(() => {}, 1 << 30);

  // an rc's own command that hangs too: its pid in `.child` beside the file
  if (knobs.child) writeFileSync(`${file}.child`, String(spawn('/bin/sleep', ['600'], { stdio: 'ignore' }).pid));
} else if (knobs.exit) process.exit(knobs.exit);
else {
  const ran = spawnSync('/bin/sh', ['-c', command], { env: { ...process.env, ...knobs.exports }, stdio: 'inherit' });

  process.exit(ran.status ?? 1);
}
