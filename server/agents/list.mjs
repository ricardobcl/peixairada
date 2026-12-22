// Every agent a chat has run, for its Sub-agents tab: its team, the rest by rounds, a workflow's by run, each with what it
// came to. What the summary carries (rows.mjs) is the last round and 40 agents at most; this is read when the tab asks,
// all of them.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { agentDigest, digested } from './log.mjs';
import { joinedRow, metaOf, nameTaken, roundsOf, rowOf } from './rows.mjs';
import { runDirs, runsOf } from './runs.mjs';
import { agentWork } from './subagents.mjs';
import { rosterOf } from './team.mjs';

// Each agent's transcript is read whole once to say what it came to, 8 ms for one at the median here: a chat of 65 would
// hold every other request half a second, so an answer reads for DIGEST_MS and says how many are left (`reading`).
const DIGEST_MS = 120;

const cameTo = (log, whole) =>
  log && {
    tools: log.tools,
    tokens: log.tokens,
    prs: log.prs,
    files: log.files.size,
    ...(whole ? { report: log.report || log.said, told: log.told } : {}),
  };

/** Every one, by start; the rounds, the newest first, by id, with no teammate and none another agent started (`parent`);
 *  the workflow runs, their agents among the rest with the `run` and the `phase` each was in.
 *  `whole`: each one's report too, and what a teammate told the chat. */
export function agentList(session, whole = false) {
  const { dir, since, work } = agentWork(session);
  const now = Date.now();
  const roster = rosterOf(session);
  const names = new Set();
  const found = [];

  for (const [fileName, on] of work) {
    try {
      const st = statSync(join(dir, fileName));

      if (st.size) found.push({ n: fileName, on, st });
    } catch {
      // gone since the folder was read
    }
  }

  found.sort((left, right) => right.st.mtimeMs - left.st.mtimeMs);
  const until = now + DIGEST_MS;
  let reading = 0;

  const read = (file, size) => {
    if (digested(file, size) || Date.now() < until) return cameTo(agentDigest(file), whole);
    reading++;
    return {};
  };

  const agents = found.map(entry => {
    const file = join(dir, entry.n);
    const past = entry.st.mtimeMs < since;
    const taken = nameTaken(dir, entry.n, names); // a name's older file is a job of before: no one on the team
    const row = rowOf(session, dir, entry, { past, roster: taken ? [] : roster, now });

    return { ...row, parent: metaOf(dir, entry.n).parent, ...read(file, entry.st.size) };
  });

  const ids = new Set(agents.map(agent => agent.id));

  for (const agent of agents) if (!ids.has(agent.parent)) agent.parent = null;
  agents.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));

  const runs = runsOf(session, since, now);
  const at = new Map(runDirs(session).map(run => [run.id, run.dir]));

  const inRuns = runs.flatMap(({ rows }) =>
    rows.map(({ size, ...row }) => ({ ...row, ...read(join(at.get(row.run), `agent-${row.id}.jsonl`), size) })),
  );

  const joined = roster
    .filter(mate => !names.has(mate.name))
    .map(mate => ({ ...joinedRow(session, mate), parent: null }));

  return {
    agents: [...agents, ...inRuns, ...joined],
    rounds: roundsOf(
      agents.filter(agent => !agent.parent),
      now,
    )
      .map(round => round.map(agent => agent.id))
      .reverse(),
    runs: runs.map(({ rows: _, ...run }) => run),
    reading,
  };
}
