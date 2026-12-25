// Every agent a chat has run, for its Sub-agents tab: its team, the rest by rounds, a workflow's by run, each with what it
// came to. What the summary carries (rows.mjs) is the last round and 40 agents at most; this is read when the tab asks,
// all of them.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { agentDigest } from './log.mjs';
import { joinedRow, metaOf, nameTaken, roundsOf, rowOf } from './rows.mjs';
import { runDirs, runsOf } from './runs.mjs';
import { agentWork } from './subagents.mjs';
import { rosterOf } from './team.mjs';
import { breather } from '../stalls.mjs';

// Each agent's transcript is read whole once to say what it came to, 8 ms for one at the median here: a chat of 65 would
// be half a second without an answer, so one reads for DIGEST_MS and says how many are left (`reading`). The rest of the
// server is answered meanwhile (2026-12-25): a transcript is read in slices, and the rows are made a few at a time.
const DIGEST_MS = Number(process.env.AGENT_DIGEST_MS || 120);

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
export async function agentList(session, whole = false) {
  const breathe = breather();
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
  const agents = [];
  const files = new Map(); // a row → its transcript

  for (const entry of found) {
    const past = entry.st.mtimeMs < since;
    const taken = nameTaken(dir, entry.n, names); // a name's older file is a job of before: no one on the team
    const row = rowOf(session, dir, entry, { past, roster: taken ? [] : roster, now });
    const agent = { ...row, parent: metaOf(dir, entry.n).parent };

    agents.push(agent);
    files.set(agent, join(dir, entry.n));
    await breathe();
  }

  const ids = new Set(agents.map(agent => agent.id));

  for (const agent of agents) if (!ids.has(agent.parent)) agent.parent = null;
  agents.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));

  const runs = runsOf(session, since, now);
  const at = new Map(runDirs(session).map(run => [run.id, run.dir]));

  const inRuns = runs.flatMap(({ rows }) => rows);

  for (const agent of inRuns) files.set(agent, join(at.get(agent.run), `agent-${agent.id}.jsonl`));
  const until = Date.now() + DIGEST_MS;
  let reading = 0;

  for (const [agent, file] of files) {
    const log = await agentDigest(file, until);

    if (log && !log.whole) reading++;
    else Object.assign(agent, cameTo(log, whole));
    await breathe();
  }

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
