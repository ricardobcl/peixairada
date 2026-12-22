// A chat's workflow runs: scripts of Claude Code's that send agents out by phase, each run's in a folder of its own beside
// the chat's other agents (`subagents/workflows/<run>/`), with a journal of who started, ended and failed. An agent's own
// last lines don't say it ended here (an attachment follows them), so the journal does. What the whole run came to
// (`workflows/<run>.json`: its name, its phases, how it ended) is written once it is over; until then the script, kept
// beside it, has the name and the phases. All of it undocumented: what is missing or unknown is left out.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { rowOf } from './rows.mjs';
import { AGENT_STALE_MS, agentsDir } from './subagents.mjs';
import { jsonOnce, SEEN_MAX } from './team.mjs';
import { pstr } from '../peers.mjs';

const RUN_ID = /^wf_[\w-]+$/;

const names = dir => {
  try {
    return readdirSync(dir);
  } catch {
    return []; // the chat has run none
  }
};

const statOf = file => {
  try {
    return statSync(file);
  } catch {
    return null; // not written yet, or gone since the look
  }
};

/** The runs' folders: { id, dir }. */
export function runDirs(session) {
  const dir = agentsDir(session);
  const root = dir && join(dir, 'workflows');

  return root
    ? names(root)
        .filter(name => RUN_ID.test(name))
        .map(id => ({ id, dir: join(root, id) }))
    : [];
}

const journals = new Map(); // a journal → { mtimeMs, size, by }: read once per change

/** What a run's journal says of its agents, by id: { st, label, phase }, `st` run, done or fail. */
function journalOf(dir) {
  const file = join(dir, 'journal.jsonl');
  const st = statOf(file);

  if (!st) return new Map();
  const hit = journals.get(file);

  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.by;
  const by = new Map();
  let text = '';

  try {
    text = readFileSync(file, 'utf8');
  } catch {
    // gone since the look: nothing known of them
  }

  for (const raw of text.split('\n')) {
    let line;

    try {
      line = JSON.parse(raw);
    } catch {
      continue; // the last line, half written
    }

    const id = pstr(line?.agentId);

    if (!id) continue;

    if (line.type === 'started') by.set(id, { st: 'run', label: pstr(line.label), phase: pstr(line.phase) });
    else if (line.type === 'result' || line.type === 'failed') {
      by.set(id, { ...by.get(id), st: line.type === 'result' ? 'done' : 'fail' });
    }
  }

  if (journals.size >= SEEN_MAX) journals.clear();
  journals.set(file, { mtimeMs: st.mtimeMs, size: st.size, by });
  return by;
}

const titles = phases =>
  (Array.isArray(phases) ? phases : []).map(phase => pstr(phase?.title) || pstr(phase)).filter(Boolean);

const shapeOver = run => ({
  name: pstr(run?.workflowName),
  said: pstr(run?.summary),
  status: pstr(run?.status),
  from: Number(run?.startTime) || 0,
  phases: titles(run?.phases),
  whys: new Map(
    (Array.isArray(run?.workflowProgress) ? run.workflowProgress : [])
      .filter(step => pstr(step?.agentId) && pstr(step?.error))
      .map(step => [step.agentId, step.error]),
  ),
});

/** What the run came to, once it is over: its file is written then. One older than the journal is the run's before it was
 *  resumed. */
function overOf(session, run) {
  const file = join(dirname(session.file), session.id, 'workflows', `${run.id}.json`);
  const st = statOf(file);

  if (!st || st.mtimeMs < (statOf(join(run.dir, 'journal.jsonl'))?.mtimeMs || 0) - 1500) return null;
  return { status: null, whys: new Map(), phases: [], ...jsonOnce(file, shapeOver), at: st.mtimeMs };
}

const scripts = new Map(); // a run's id → what its script's `meta` says: a script is written once

const literal = (text, key) =>
  new RegExp(`\\b${key}\\s*:\\s*(['"\`])((?:\\\\.|(?!\\1).)*)\\1`).exec(text)?.[2].replace(/\\(.)/g, '$1') || null;

/** A run's name, words and phases as its script's `meta` has them, a plain literal: read, never run. */
function scriptOf(session, id) {
  if (scripts.has(id)) return scripts.get(id);
  const dir = join(dirname(session.file), session.id, 'workflows', 'scripts');
  const file = names(dir).find(name => name.endsWith(`-${id}.js`));

  if (!file) return { name: null, said: null, phases: [] };
  let text = '';

  try {
    text = readFileSync(join(dir, file), 'utf8').slice(0, 16_384);
  } catch {
    // gone since the look: its file's name still names it
  }

  const meta = text.slice(Math.max(0, text.indexOf('meta')));
  const phases = /\bphases\s*:\s*\[([\s\S]*?)\]/.exec(meta)?.[1] || '';

  const said = {
    name: file.slice(0, -`-${id}.js`.length),
    said: literal(meta, 'description'),
    phases: phases
      .split('{')
      .map(part => literal(part, 'title'))
      .filter(Boolean),
  };

  if (scripts.size >= SEEN_MAX) scripts.clear();
  scripts.set(id, said);
  return said;
}

const agentsIn = dir =>
  names(dir)
    .filter(name => /^agent-[\w-]+\.jsonl$/.test(name))
    .map(name => ({ n: name, id: name.slice('agent-'.length, -'.jsonl'.length), st: statOf(join(dir, name)) }))
    .filter(entry => entry.st?.size);

/** How many of its agents are at work: what keeps the chat clauding while a run is on. */
export function runsAtWork(session, dirs, since, now) {
  let count = 0;

  for (const run of dirs) {
    if (overOf(session, run)) continue;
    const by = journalOf(run.dir);

    for (const { id, st } of agentsIn(run.dir)) {
      if (by.get(id)?.st === 'run' && st.mtimeMs >= since && now - st.mtimeMs <= AGENT_STALE_MS) count++;
    }
  }

  return count;
}

const OVER = { completed: 'done', failed: 'fail', error: 'fail' };

/** Every run, the newest last: { id, name, said, st, at, end, phases, rows }. A phase is its title, one not reached yet
 *  among them; a row is an agent's (rowOf) with its `run`, its `phase` and its file's `size`. `since`: when the chat's claude began. */
export function runsOf(session, since, now) {
  return runDirs(session)
    .map(run => {
      const over = overOf(session, run);
      const script = over?.name && over.phases.length ? null : scriptOf(session, run.id);
      const by = journalOf(run.dir);
      const entries = agentsIn(run.dir);
      const heard = Math.max(0, statOf(run.dir)?.mtimeMs || 0, ...entries.map(entry => entry.st.mtimeMs));
      const st = over ? OVER[over.status] || 'stop' : heard >= since ? 'run' : 'stop';

      const rows = entries.map(entry => {
        const told = by.get(entry.id);
        const at = told?.st === 'done' || told?.st === 'fail' ? told.st : st === 'run' ? 'run' : 'stop';
        const row = rowOf(session, run.dir, { ...entry, on: at === 'run' }, { past: st !== 'run', now });

        return {
          ...row,
          st: at,
          asked: told?.label || row.asked,
          kind: null,
          type: null, // every one is a `workflow-subagent`
          why: at === 'fail' ? over?.whys.get(entry.id) || null : null,
          parent: null,
          run: run.id,
          size: entry.st.size,
          phase: told?.phase || null,
        };
      });

      rows.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
      const phases = over?.phases.length ? over.phases : script?.phases || [];

      return {
        id: run.id,
        name: over?.name || script?.name || 'A workflow',
        said: over?.said || script?.said || null,
        st,
        at: over?.from ? new Date(over.from).toISOString() : rows[0]?.at || new Date(heard).toISOString(),
        end: st === 'run' ? null : new Date(over?.at || heard).toISOString(),
        phases: [...new Set([...phases, ...rows.map(row => row.phase).filter(Boolean)])],
        rows,
      };
    })
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}
