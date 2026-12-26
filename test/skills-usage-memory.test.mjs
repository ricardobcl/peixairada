// What the pass over the transcripts keeps of them (server/skills-usage.mjs): the few words it noted, never the text they
// were in. A file is read in 4 MB chunks, and a match kept as V8 hands it over holds its whole chunk: the live server grew
// by gigabytes that way. Here every kind of line it notes, in chats and sub-agents longer than a chunk, and the memory
// outside V8's heap — where Node puts a string that long — after a forced collection.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { agentUsage, scanSkills } from '../server.mjs';
import {
  agentCallLines,
  agentFiles,
  agentListingLine,
  agentNoteLine,
  makeFixture,
  skillLines,
  skillListingLine,
} from '../scripts/fixture.mjs';

const MB = 1024 * 1024;
const CHUNK = 4 * MB; // as server/skills-usage.mjs reads

setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc');

/** The memory outside V8's heap, and in it, in bytes, once nothing unreachable is left. */
function held() {
  /./.test('.'); // the engine remembers the last string a regex ran on: this one, not the scan's last line
  collect();
  collect(); // the first one's buffers are freed by the second

  const { external, heapUsed } = process.memoryUsage();

  return { external, heapUsed };
}

test('the pass over the transcripts keeps none of their text in memory', async () => {
  const claudeDir = process.env.CLAUDE_DIR;
  const cwd = '/Users/test/storefront';
  const at = new Date(Date.now() - 3600_000);
  const later = ms => new Date(at.getTime() + ms);
  const steps = Array.from({ length: 75 }, (_, index) => `${index} `.padEnd(100_000, 'words '));
  const calls = [];

  const { chats } = makeFixture(
    claudeDir,
    ['one', 'two'].map(name => {
      const back = agentCallLines({ id: 'x', cwd, type: 'Explore', asked: `Map the code, ${name}`, bg: true, at });
      const quiet = agentCallLines({ id: 'x', cwd, type: 'fork', asked: `Try it out, ${name}`, bg: true, at });

      calls.push(quiet.tool);

      return {
        cwd,
        title: 'Ship it',
        prompt: 'ship it',
        reply: 'shipped',
        at,
        lines: id => [
          skillListingLine({ id, cwd, skills: [['release-the-storefront', 'Ship it '.repeat(MB)]], at }),
          agentListingLine({ id, cwd, agents: [['general-purpose', 'Researches']], builtin: ['general-purpose'], at }),
          ...skillLines({ id, cwd, skill: 'release-the-storefront', dir: '/Users/test/skills/release', at }),
          ...skillLines({
            id,
            cwd,
            skill: 'write-the-release-notes',
            dir: '/Users/test/skills/notes',
            typed: true,
            at,
          }),
          ...back.lines,
          agentNoteLine({
            id,
            cwd,
            tool: back.tool,
            asked: 'Map the code',
            usage: { tokens: 5400, tools: 12, ms: 7000 },
          }),
          ...quiet.lines,
          ...steps.slice(0, 50).map(text => ({ type: 'system', timestamp: later(1000).toISOString(), text })),
        ],
      };
    }),
  );

  const subs = chats.map(
    (lead, index) =>
      agentFiles({
        dir: claudeDir,
        lead,
        at,
        agents: [{ id: `a${index}`, kind: 'fork', asked: 'Try it out', tool: calls[index], steps, said: 'done' }],
      }).files[`a${index}`],
  );

  for (const path of chats.map(chat => chat.file)) assert.ok(statSync(path).size > CHUNK, 'a chat longer than a chunk');

  // …a sub-agent's last moment in another chunk than its first, itself long enough to be kept outside the heap
  for (const path of subs) assert.ok(statSync(path).size > CHUNK + 2 * MB, 'a sub-agent of two chunks');

  const before = held();

  await scanSkills();
  const after = held();
  const kept = (after.external - before.external) / MB;
  const words = (after.heapUsed - before.heapUsed) / MB;
  const runs = agentUsage().runs.filter(run => run.type === 'fork');

  assert.deepEqual(
    runs.map(run => [run.from, run.tools, run.ms]),
    chats.map(() => ['transcript', steps.length, 1000 * (steps.length + 1)]),
    'every file was read, a sub-agent’s from its first moment to its last',
  );

  assert.ok(kept < 1, `${kept.toFixed(1)} MB of the transcripts' text is still held`);
  assert.ok(words < 4, `${words.toFixed(1)} MB more in the heap: a listing is held whole for the words kept of it`);
});
