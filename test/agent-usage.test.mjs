// Agent runs and listings, read in the skills' one pass over every transcript: a run's type (none: the default), what it
// was asked, its totals from wherever Claude Code wrote them — the foreground call's result, a background run's notice,
// else summed from its own transcript —; a call written twice counted once; and the agents each chat's model was told of,
// folded delta by delta, Claude Code's own said apart.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentUsage, scanSkills } from '../server.mjs';
import { agentCallLines, agentFiles, agentListingLine, agentNoteLine, makeFixture } from '../scripts/fixture.mjs';

test('agent runs: their type, their totals from the result, the notice or their own lines; the listing folded', async () => {
  const claudeDir = process.env.CLAUDE_DIR;
  const cwd = '/Users/test/storefront';
  const at = new Date(Date.now() - 3600_000);
  const later = ms => new Date(at.getTime() + ms);

  const fore = agentCallLines({
    id: 'x',
    cwd,
    type: 'reviewer',
    asked: 'Review the diff',
    agentId: 'a1',
    at: later(1000),
  });

  const plain = agentCallLines({ id: 'x', cwd, asked: 'Find the flag', agentId: 'a2', tokens: 900, at: later(2000) });

  const back = agentCallLines({
    id: 'x',
    cwd,
    type: 'Explore',
    asked: 'Map the code',
    agentId: 'a3',
    bg: true,
    at: later(3000),
  });

  const quiet = agentCallLines({
    id: 'x',
    cwd,
    type: 'fork',
    asked: 'Try it out',
    agentId: 'a4',
    bg: true,
    at: later(4000),
  });

  const { chats } = makeFixture(claudeDir, [
    {
      cwd,
      title: 'Ship it',
      prompt: 'ship it',
      reply: 'shipped',
      at,
      lines: id => {
        const own = line => ({ ...line, sessionId: id });

        return [
          agentListingLine({
            id,
            cwd,
            at,
            agents: [
              ['Explore', 'Read-only search', 'All tools except Edit'],
              ['general-purpose', 'Researches'],
              ['reviewer', 'Reviews the diff', 'Read, Grep'],
            ],
            builtin: ['Explore', 'general-purpose'],
          }),
          agentListingLine({
            id,
            cwd,
            at: later(500),
            initial: false,
            agents: [['web-fetch', 'Reads a page', 'WebFetch']],
            builtin: ['web-fetch'],
            removed: ['general-purpose'],
          }),
          ...[fore.lines[0], ...fore.lines].map(own), // the call written twice
          ...plain.lines.map(own),
          ...back.lines.map(own),
          agentNoteLine({
            id,
            cwd,
            tool: back.tool,
            asked: 'Map the code',
            at: later(9000).toISOString(),
            usage: { tokens: 54000, tools: 12, ms: 70000 },
          }),
          ...quiet.lines.map(own),
        ];
      },
    },
  ]);

  const lead = chats[0];

  agentFiles({
    dir: claudeDir,
    lead,
    at: later(20_000),
    agents: [
      {
        id: 'a4',
        kind: 'fork',
        asked: 'Try it out',
        tool: quiet.tool,
        ago: 15_000,
        steps: ['one', 'two'],
        said: 'done',
      },
    ],
  });

  await scanSkills();
  const usage = agentUsage();
  const by = Object.fromEntries(usage.runs.map(run => [run.asked, run]));

  assert.deepEqual(
    usage.runs.map(run => [run.asked, run.type, run.chat]),
    [
      ['Review the diff', 'reviewer', lead.id],
      ['Find the flag', 'general-purpose', lead.id],
      ['Map the code', 'Explore', lead.id],
      ['Try it out', 'fork', lead.id],
    ],
    'each run once, oldest first; no subagent_type is the default; fork a type',
  );

  assert.deepEqual(
    [by['Review the diff'].tokens, by['Review the diff'].ms, by['Review the diff'].tools, by['Review the diff'].from],
    [12000, 30000, 4, 'result'],
    "a foreground run's totals, from its result",
  );

  assert.deepEqual(
    [by['Map the code'].tokens, by['Map the code'].tools, by['Map the code'].from, by['Map the code'].bg],
    [54000, 12, 'notice', true],
    "a background run's, from its notice",
  );

  assert.deepEqual(
    [by['Try it out'].tokens, by['Try it out'].tools, by['Try it out'].from, by['Try it out'].agent],
    [1030, 2, 'transcript', 'a4'],
    'one with neither: its last call’s tokens and its tool calls, from its own transcript',
  );

  assert.equal(by['Try it out'].ms, 3000, 'its first moment to its last');

  const listing = usage.listings[lead.id];

  assert.deepEqual(Object.keys(listing.lines), ['Explore', 'reviewer', 'web-fetch'], 'a delta adds and takes away');
  assert.deepEqual(listing.builtin, ['Explore', 'web-fetch'], "Claude Code's own, apart");
  assert.equal(listing.lines.reviewer, '- reviewer: Reviews the diff (Tools: Read, Grep)');
  assert.equal(listing.cwd, cwd);
});
