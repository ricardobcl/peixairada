// Sub-agents at work: <slug>/<id>/subagents/agent-*.jsonl — one at work keeps the chat clauding.
import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { agentEnded, noteAgents } from './rows.mjs';
import { runDirs, runsAtWork } from './runs.mjs';
import { schedulePush } from '../sse.mjs';
import { held } from '../stalls.mjs';
import { indexing, sessions } from '../state.mjs';
import { endsTurn } from '../transcript/fold.mjs';
import { textOf } from '../transcript/text.mjs';

// Claude Code writes each sub-agent's transcript beside the session's (every line isSidechain, a .meta.json with
// requestShape 'background' or not). A foreground agent holds the main transcript at a tool_use, so the chat stays
// working; a background one answers at once and the main turn ends — the card went ready while agents worked
// (2026-09-20). An agent's last lines say whether it is done: an assistant end_turn; or, since agents hand their
// report back through a tool (2026-10-03), the result of its SubagentHandback call — no end_turn ever follows it, and
// such an agent counted for AGENT_STALE_MS more, the card clauding and the chat's own reply never alerted; or an
// interrupt (Esc). One that went quiet AGENT_STALE_MS ago is not counted (a killed agent never writes its end) — its row
// says quiet all the same, till its file or Claude Code says it ended (agentOut) —, nor one last written before the chat's claude started (2026-10-14: `since` — a take-over or a resume while agents ran left
// the dead claude's agents clauding the card, its reply unalerted, for AGENT_STALE_MS). An agent's turn ends as the
// chat's does (endsTurn). Only the status is touched — not the order, not the transcript, not the alerts beyond
// holding the 'reply' one back until the agents are done.
export const AGENT_STALE_MS = Number(process.env.AGENT_STALE_MS || 15 * 60_000);

const isHandback = (line, id) =>
  line?.type === 'assistant' &&
  Array.isArray(line.message?.content) &&
  line.message.content.some(
    block => block?.type === 'tool_use' && block.name === 'SubagentHandback' && block.id === id,
  );

/** A chat with no claude, its agents as they were (2026-11-24): Space's pods, a resume's. Read again only when its folder of
 *  agents changed, and only for a chat with a word in the last AGENT_PAST_DAYS — the rest wait for a look of their own. On
 *  the poll alone, PAST_PER_POLL chats a poll (2026-11-24, review): a boot with a hundred such chats read them all before
 *  it answered, and a backlog is spread out; the newest first, the server answering between two (pastSweep). */
const AGENT_PAST_DAYS = Number(process.env.AGENT_PAST_DAYS ?? 14);
const PAST_PER_POLL = Number(process.env.PAST_PER_POLL || 20);

function pastAgents(session) {
  if (
    session.alive ||
    !session.file ||
    !(Date.now() - Date.parse(session.lastActivity || 0) < AGENT_PAST_DAYS * 86_400_000)
  ) {
    return false;
  }

  let at;

  try {
    at = statSync(agentsDir(session)).mtimeMs;
  } catch {
    at = 0;
  }

  if (at === session.agentDirAt) return false;
  session.agentDirAt = at;
  if (!at && !session.agentAll && !session.agentRows) return false; // none, and none before: nothing read
  scanAgents(session);
  return true;
}

let sweeping = false;

export async function pastSweep() {
  if (sweeping) return; // the poll before's, on a busy Mac
  sweeping = true;
  let left = PAST_PER_POLL;

  const todo = [...sessions.values()]
    .filter(session => !session.alive && session.file)
    .sort((first, second) => String(second.lastActivity || '').localeCompare(String(first.lastActivity || '')));

  try {
    for (const { id } of todo) {
      const session = sessions.get(id); // as it is by now: gone, or read again

      if (!session || !held('the agents of a chat at rest', () => pastAgents(session))) continue;
      if (--left <= 0) break;
      await new Promise(resolve => setImmediate(resolve));
    }
  } finally {
    sweeping = false;
  }
}

const outSeen = new Map(); // an agent's transcript → { mtimeMs, size, out }: a silent one's tail is read once, not on every poll

/** Its own last lines say no end, and its claude is the chat's: out, however long it has been silent. */
export function agentOut(file, since = 0) {
  let st;

  try {
    st = statSync(file);
  } catch {
    outSeen.delete(file);
    return false;
  }

  if (st.mtimeMs < since || !st.size) return false;
  const hit = outSeen.get(file);

  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.out;
  const out = tailOut(file, st);

  if (outSeen.size > 4000) outSeen.clear();
  outSeen.set(file, { mtimeMs: st.mtimeMs, size: st.size, out });
  return out;
}

const lately = (file, now) => {
  try {
    return now - statSync(file).mtimeMs <= AGENT_STALE_MS;
  } catch {
    return false; // gone since the look
  }
};

/** Out, and heard from in the last AGENT_STALE_MS: what counts as at work. */
export const agentRunning = (file, now = Date.now(), since = 0) => lately(file, now) && agentOut(file, since);

function tailOut(file, st) {
  const len = Math.min(st.size, 65536);
  const buf = Buffer.alloc(len);

  const fd = openSync(file, 'r');

  try {
    readSync(fd, buf, 0, len, st.size - len);
  } finally {
    closeSync(fd);
  }

  const tail = buf
    .toString('utf8')
    .trim()
    .split('\n')
    .slice(-8)
    .map(line => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    });

  const last = tail.at(-1);

  if (!last) return true; // a line still being written: at work
  if (last.type === 'assistant') return !endsTurn(last.message);
  if (last.type !== 'user') return true; // an attachment (a token reminder) is an agent mid-way
  const content = last.message?.content;

  if (textOf(content).startsWith('[Request interrupted')) return false;
  const res = Array.isArray(content) && content.find(block => block?.type === 'tool_result');

  return !(res && tail.some(line => isHandback(line, res.tool_use_id)));
}

export const agentsDir = session => (session.file ? join(dirname(session.file), session.id, 'subagents') : null);
/** A scan soon, for a chat whose agents moved: from the transcripts' watcher and from a notice folded (noteAgentNotices), so
 *  it lives out here (2026-11-04: inside main(), a notice threw and its line was skipped). */
const pendingAgents = new Map();

export function agentsSoon(session) {
  if (indexing || session.silent) return; // the boot's scan, a re-read: its own scan follows
  clearTimeout(pendingAgents.get(session.id));

  pendingAgents.set(
    session.id,
    setTimeout(() => {
      pendingAgents.delete(session.id);
      scanAgents(sessions.get(session.id) ?? session);
    }, 200),
  ); // the chat as it is then: a re-read (indexFile) replaces the object
}

/** The chat's agents' transcripts, each with whether its agent is out still. */
export function agentWork(session) {
  const dir = agentsDir(session);
  let names = [];

  if (dir) {
    try {
      names = readdirSync(dir);
    } catch {
      // no folder yet: the chat has started no sub-agent
    }
  }

  // the oldest claude on the chat: an agent from before it died with the one before — the rows' and the count's; one with no
  // claude, all of them before (its past alone: Space's pods, 2026-11-24)
  const since = session.alive
    ? Math.min(...[session.live, ...(session.rivals || [])].map(claude => Number(claude?.startedAt) || 0))
    : Infinity;

  const work = new Map(
    names
      .filter(fileName => fileName.endsWith('.jsonl'))
      .map(fileName => [fileName, agentOut(join(dir, fileName), since) && !agentEnded(session, dir, fileName)]),
  );

  return { dir, since, work };
}

export function scanAgents(session) {
  const { dir, since, work } = agentWork(session);
  const now = Date.now();
  const runs = runDirs(session);

  const running =
    [...work].filter(([fileName, out]) => out && lately(join(dir, fileName), now)).length +
    (session.alive ? runsAtWork(session, runs, since, now) : 0);

  if (runs.length !== (session.agentRuns || 0)) {
    session.agentRuns = runs.length;
    schedulePush(session);
  }

  if (running !== (session.agentsRunning || 0)) {
    session.agentsRunning = running;
    schedulePush(session);
  }

  if (noteAgents(session, dir, work, since, now)) schedulePush(session); // a row each (2026-11-02)
}
