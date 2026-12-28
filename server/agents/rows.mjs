// A chat's agents, a row each (2026-11-02): what each was asked, what it does, how it ended.
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_STALE_MS, agentsSoon } from './subagents.mjs';
import { jsonOnce, jsonSeen, mateLast, mateType, rosterOf, SEEN_MAX } from './team.mjs';
import { queueNotify } from '../notify.mjs';
import { pstr } from '../peers.mjs';
import { TASK_MAX_MS } from '../tasks.mjs';
import { agentColor } from './library.mjs';
import { cleanPrompt, snippet, textOf } from '../transcript/text.mjs';

// ---- its agents: a row each (2026-11-02, round XX) ------------------------------------------------------------------
// What a card says of a chat's sub-agents, teammates among them: what each was asked, what it does now, how it ended. Read
// from what Claude Code writes beside the chat: the .meta.json (`description`, `name`, `agentType`, `toolUseId`, `finished`,
// `stoppedByUser`, `worktreeBranch`, `worktreePath`, `model`), the transcript's last lines (mateLast) and first (agentBorn),
// and, for how one ended, the `<task-notification>` it sends the chat (noteAgentNotices): its `status`, and in its summary
// the reason a `failed` one gives, or that it `is waiting on its own background work`. One taken in mid-turn
// is an attachment's (fold); with none written, `finished` in the meta is what ends it, and a row says done.
// Only the last round shows: the agents out at one time, a new round being one that starts after all before it ended. A failure
// from a round before stays with it (`old`), for the page to keep until the chat is opened (seenAt), and so does one still
// out, silent since: it is `run` till its file, its meta or its notice says it ended, or the chat's claude quits; the page
// calls it quiet. A teammate on the roster (`team`) is of no round: between jobs it is `idle`, gone from the roster it ended.
// Words hold AGENT_WORDS_MS:
// a tool call every 6.6 s here (the median over 247 agents) would flicker, and a new one must not push for each step.
const typeOf = (session, type) => ({ type, color: agentColor(session.live?.cwd || session.cwd, type) });

const AGENT_WORDS_MS = Number(process.env.AGENT_WORDS_MS ?? 15_000);
const AGENT_FILES = 40;

/** The agent a tool's result names (2026-11-02): an Agent call's, a forked Skill's. How the transcript gets back to it, whatever became of its row. */
export const agentNamed = result =>
  typeof result?.agentId === 'string' && /^[\w-]+$/.test(result.agentId)
    ? {
        agent: {
          id: result.agentId,
          name: pstr(result.name) || pstr(result.commandName),
          asked: pstr(result.description),
        },
      }
    : null;

const agentMetaOf = meta =>
  !meta || typeof meta !== 'object'
    ? {}
    : {
        name: pstr(meta.name),
        asked: pstr(meta.description),
        kind: pstr(meta.agentType),
        spawned: pstr(meta.spawnedAgentType) || pstr(meta.customAgentType),
        mate: meta.taskKind === 'in_process_teammate' || !!pstr(meta.teamName),
        model: pstr(meta.model),
        branch: pstr(meta.worktreeBranch),
        tree: pstr(meta.worktreePath),
        tool: pstr(meta.toolUseId),
        parent: pstr(meta.parentAgentId), // the agent that started it, by its id
        finished: meta.finished === true,
        stopped: meta.stoppedByUser === true,
      };

const metaFile = (dir, fileName) => join(dir, `${fileName.slice(0, -'.jsonl'.length)}.meta.json`);

export const metaOf = (dir, fileName) => jsonOnce(metaFile(dir, fileName), agentMetaOf) || {};
export const agentIdOf = fileName => fileName.slice(0, -'.jsonl'.length).replace(/^agent-/, '');

/** A teammate's name another of its files, a newer one, has had: one name twice is the newest. */
export function nameTaken(dir, fileName, names) {
  const { mate, name } = metaOf(dir, fileName);

  if (!mate || !name) return false;
  if (names.has(name)) return true;
  names.add(name);
  return false;
}

/** Claude Code says it ended — its meta, or the notice it sent the chat — and nothing was written since: an agent ended by an
 *  API error or stopped by Claude writes no end of its own. A resumed one writes on, and is at work again. */
export function agentEnded(session, dir, fileName) {
  const mf = metaFile(dir, fileName);
  const meta = jsonOnce(mf, agentMetaOf);
  const told = meta?.tool ? Date.parse(session.agentEnds?.get(meta.tool)?.ts) || 0 : 0;
  const at = Math.max(told, meta?.finished ? jsonSeen.get(mf)?.mtimeMs || 0 : 0);

  try {
    return at > 0 && at >= statSync(join(dir, fileName)).mtimeMs - 1500;
  } catch {
    return false;
  }
}

const TM_BODY = /<teammate-message\b[^>]*>\s*([\s\S]*?)\s*<\/teammate-message>/;

// a workflow's agent is asked in a frame: words of the harness's, then the task, each line of it indented
const WF_FRAME = /^\[Workflow harness\b[^\]]*\][^\n]*:\n/;

export const agentPrompt = text => {
  const said = cleanPrompt(String(text || ''));
  const cleaned = WF_FRAME.test(said) ? said.replace(WF_FRAME, '').replace(/^ {2}/gm, '') : said;

  return TM_BODY.exec(cleaned)?.[1] ?? cleaned;
};

const bornSeen = new Map(); // an agent's transcript → { at, prompt }: its first line, read once

/** When it began and what it was asked: its first line's. Past the first 64 KB, its file's birth. */
function agentBorn(file, st) {
  const hit = bornSeen.get(file);

  if (hit) {
    bornSeen.delete(file);
    bornSeen.set(file, hit);
    return hit;
  }

  let at = null;
  let prompt = null;

  try {
    const fd = openSync(file, 'r');
    const buf = Buffer.alloc(Math.min(st.size, 65536));

    try {
      readSync(fd, buf, 0, buf.length, 0);
    } finally {
      closeSync(fd);
    }

    const firstLine = JSON.parse(buf.toString('utf8').split('\n')[0]);

    at = pstr(firstLine.timestamp);
    prompt = agentPrompt(textOf(firstLine.message?.content));
  } catch {
    // gone since the look, or its first line not written whole yet: no time, no prompt
  }

  const born = { at: at || new Date(st.birthtimeMs || st.mtimeMs).toISOString(), prompt };

  if (bornSeen.size >= SEEN_MAX) bornSeen.delete(bornSeen.keys().next().value);
  bornSeen.set(file, born);
  return born;
}

/** How an agent's notices in the chat's own transcript say it ended, by the call that started it. A notice comes each time it
 *  stops with nothing of its own running, so the last one speaks. */
const AGENT_NOTE = /<summary>Agent "([^"]*)"\s*([\s\S]*?)<\/summary>/;

export function noteAgentNotices(session, text, ts) {
  let any = false;

  for (const [, notice] of text.matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)) {
    const tool = /<tool-use-id>([^<]+)</.exec(notice)?.[1];
    const sum = AGENT_NOTE.exec(notice);

    if (!tool || !sum) continue;

    const status = /<status>([^<]+)</.exec(notice)?.[1] || null;
    const said = sum[2].trim();
    const why = status === 'failed' ? snippet(said.replace(/^failed:\s*/i, ''), 120) : null;

    const was = session.agentEnds?.get(tool);

    (session.agentEnds ||= new Map()).set(tool, { status, waiting: /waiting on its own/i.test(said), why, ts });

    if (status === 'failed' && was?.status !== 'failed') {
      session.agentFail = { what: sum[1], why };
      queueNotify(session, 'agent-failed');
    } // the one word of an agent's that is news: one done is not, the chat's reply is

    any = true;
  }

  if (any) agentsSoon(session);
  return any;
}

/** A teammate the roster names that has written nothing yet. */
export const joinedRow = (session, mate) => ({
  id: `mate-${mate.name}`,
  name: mate.name,
  asked: null,
  kind: null,
  mate: true,
  team: true,
  ...typeOf(session, mateType(session, mate.name, null, mate.kind)),
  st: 'joined',
  last: null,
  at: null,
  end: null,
  lastAt: null,
  why: null,
  branch: null,
  tree: null,
  tool: null,
});

/** The rounds of `rows`, by start: the agents out together, a round starting after all before it ended. One silent for
 *  AGENT_STALE_MS holds no round open: what starts after it is a round of its own. */
export function roundsOf(rows, now) {
  const rounds = [];
  let far = -Infinity;

  for (const row of rows) {
    if (row.team) continue;
    const from = Date.parse(row.at);
    const last = Date.parse(row.lastAt);
    const over = row.end || (row.st === 'run' && now - last > AGENT_STALE_MS);

    if (!rounds.length || from > far) rounds.push([]);
    rounds.at(-1).push(row);
    far = Math.max(far, over ? last : Infinity);
  }

  return rounds;
}

const lastRound = (rows, now) => new Set(roundsOf(rows, now).at(-1));

/** One agent's row, from its files: `out` as agentOut has it; `team`, a teammate still on the roster; `past`, a claude's before
 *  this one; `bare`, without its last words, whose reading is the dear part. */
export function rowOf(
  session,
  dir,
  { n: fileName, on, st },
  { past = false, bare = false, roster = [], now = Date.now() } = {},
) {
  const meta = metaOf(dir, fileName);
  const file = join(dir, fileName);
  const id = agentIdOf(fileName);
  const end = meta.tool ? session.agentEnds?.get(meta.tool) : null;
  const born = agentBorn(file, st);
  const team = !past && !!meta.mate && roster.some(mate => mate.name === meta.name);

  const state = on
    ? 'run'
    : end?.status === 'failed'
      ? 'fail'
      : meta.stopped || end?.status === 'stopped' || end?.status === 'killed'
        ? 'stop'
        : !past && end?.waiting && now - st.mtimeMs < TASK_MAX_MS
          ? 'wait'
          : team
            ? 'idle'
            : 'done'; // one from a claude before this one waits on nothing

  return {
    id,
    name: meta.name,
    asked: meta.asked || snippet(born.prompt, 80) || null,
    kind: meta.kind && meta.kind !== 'general-purpose' ? meta.kind : null,
    mate: !!meta.mate,
    st: state,
    last: bare ? null : mateLast(file, st),
    // its type as Claude Code named it — a teammate's, the category it was spawned as (mateType, 2026-11-18, v6) — and the
    // colour that type's definition gives (Space's pods): none for a built-in
    ...typeOf(
      session,
      meta.mate ? mateType(session, meta.name, meta.spawned, meta.kind) : meta.spawned || meta.kind || null,
    ),
    // when it ended: not its last line alone — an API error writes none, and you may have opened the chat since that line (the page keeps a failure until then)
    at: born.at,
    end:
      state === 'run' || state === 'wait'
        ? null
        : new Date(
            Math.max(
              st.mtimeMs,
              Date.parse(end?.ts) || 0,
              meta.finished ? jsonSeen.get(metaFile(dir, fileName))?.mtimeMs || 0 : 0,
            ),
          ).toISOString(),
    lastAt: new Date(st.mtimeMs).toISOString(),
    why: state === 'fail' ? end?.why || null : null,
    branch: meta.branch,
    tree: meta.tree,
    tool: meta.tool,
    ...(team ? { team } : {}),
    ...(past ? { past: true } : {}),
  };
}

/** The agents past AGENT_FILES, which have no row, as their round counts them: how many, by state, since when, and when
 *  the last of them to fail did. */
function tally(rows) {
  const by = {};

  for (const row of rows) by[row.st] = (by[row.st] || 0) + 1;
  const failed = rows.filter(row => row.st === 'fail').map(row => row.end);

  return { n: rows.length, by, from: rows.map(row => row.at).sort()[0], failAt: failed.sort().at(-1) || null };
}

/** The chat's rows as they stand; true when they changed. */
export function noteAgents(session, dir, work, since, now) {
  const files = [];
  const earlier = [];

  for (const [fileName, on] of work) {
    let st;

    try {
      st = statSync(join(dir, fileName));
    } catch {
      continue;
    }

    if (st.size) (st.mtimeMs >= since ? files : earlier).push({ n: fileName, on, st });
  }

  files.sort((left, right) => right.st.mtimeMs - left.st.mtimeMs);
  earlier.sort((left, right) => right.st.mtimeMs - left.st.mtimeMs);

  const names = new Set();
  const rows = [];
  const roster = session.alive ? rosterOf(session) : []; // its claude not heard of yet, or gone: every file is a past one's

  const had = new Map((session.agentRows || []).map(agentRow => [agentRow.id, agentRow]));
  const said = (session.agentSaid ||= new Map());

  for (const entry of files.slice(0, AGENT_FILES)) {
    if (nameTaken(dir, entry.n, names)) continue;
    const agentRow = rowOf(session, dir, entry, { roster, now });
    const was = had.get(agentRow.id);

    if (agentRow.st === 'run' && was?.st === 'run' && was.last && now - (said.get(agentRow.id) || 0) < AGENT_WORDS_MS) {
      agentRow.last = was.last;
    } // it holds its words
    else if (JSON.stringify(agentRow.last) !== JSON.stringify(was?.last ?? null)) said.set(agentRow.id, now);
    rows.push(agentRow);
  }

  // the agents of the claudes before this one (2026-11-24): a resume is a new claude, and its rows start over, but Space's pods
  // are every agent the chat has run — ended, a step back; the newest, up to AGENT_FILES in all
  const pastNames = new Set();
  const past = [];

  for (const entry of earlier.slice(0, Math.max(0, AGENT_FILES - rows.length))) {
    if (!nameTaken(dir, entry.n, pastNames)) past.push(rowOf(session, dir, entry, { past: true, now }));
  }

  past.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
  rows.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));

  const beyond = files
    .slice(AGENT_FILES)
    .filter(entry => !nameTaken(dir, entry.n, names))
    .map(entry => rowOf(session, dir, entry, { roster, now, bare: true }));

  const last = lastRound(
    [...rows, ...beyond].sort((left, right) => Date.parse(left.at) - Date.parse(right.at)),
    now,
  );

  const uncounted = beyond.filter(agentRow => last.has(agentRow));
  const more = uncounted.length ? tally(uncounted) : null;
  const before = rows.filter(agentRow => !agentRow.team && !last.has(agentRow));
  const failed = before.filter(agentRow => agentRow.st === 'fail').slice(-3);

  const kept = rows.flatMap(agentRow =>
    agentRow.team || last.has(agentRow)
      ? [agentRow]
      : !agentRow.end || failed.includes(agentRow)
        ? [{ ...agentRow, old: true }]
        : [],
  );

  const joined = roster.filter(mate => !names.has(mate.name)).map(mate => joinedRow(session, mate)); // named, no file of its own yet

  kept.push(...joined);
  // every agent its claude has run, rounds before the last too (2026-11-18, v9): Space's pods, which gather them by type
  // round the chat; only when there were rounds before, else the same as the rows
  const all = before.length || past.length ? [...past, ...rows, ...joined] : null;

  // what changed: `lastAt` only by the minute, or every line of every agent would push the card
  const sig = JSON.stringify([
    kept.map(({ lastAt, ...rest }) => [rest, Math.floor(Date.parse(lastAt) / 60_000)]),
    all && [...past, ...before].map(agentRow => [agentRow.id, agentRow.st, agentRow.type]),
    more,
  ]);

  if (sig === (session.agentSig ?? null) || (!kept.length && !session.agentRows && !all && !session.agentAll)) {
    return false;
  }

  session.agentRows = kept.length ? kept : null;
  session.agentAll = all;
  session.agentMore = more;
  session.agentSig = sig;
  return true;
}
