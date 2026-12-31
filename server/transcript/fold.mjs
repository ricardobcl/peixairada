// A transcript line folded into its chat: its status, the last tool call, its entries, a turn's end
// and why it stopped.
import { basename } from 'node:path';
import { MAX_ENTRIES } from '../env.mjs';
import { agentNamed, noteAgentNotices } from '../agents/rows.mjs';
import { noteMateType, SPAWN_TOOLS } from '../agents/team.mjs';
import { EDIT_TOOLS } from '../changes.mjs';
import { bashCmds, branchHeard, noteBranch, noteGitCmd } from '../drift.mjs';
import { noteBranchTicket, noteTickets } from '../jira.mjs';
import { HANDOFF_TEXT, noteContinued, noteFirstLine, noteLaunched } from '../links.mjs';
import { PROMPT_COLORS } from '../looks.mjs';
import { queueNotify } from '../notify.mjs';
import { notePeer, notePeerQueue, noteSend, noteSent, peerOf, pstr } from '../peers.mjs';
import { noteText } from '../plugins.mjs';
import { ALONE, noteActsCalled, noteActsDone } from '../prs/acts.mjs';
import { reviewIn } from '../loops/goals/kinds.mjs';
import { noteOpened, noteOpening, notePr, notePrs } from '../prs/mentions.mjs';
import { tickCleared } from '../registry.mjs';
import { noteTaskCall, noteTaskEvent, startTask, TASK_NOTE_RE } from '../tasks.mjs';
import { noteDraftCall, noteDraftResult } from '../slack/drafts.mjs';
import { noteLinkCall, noteLinkResult, noteLinks } from '../said-links.mjs';
import { noteSlackCall, noteSlackResult, noteSlackWords } from '../slack/threads.mjs';
import { doneMarks } from '../state.mjs';
import { noteSpan } from '../today.mjs';
import { windowResetting } from '../usage.mjs';
import { noteAnswer } from '../asks.mjs';
import { compacted, readBy } from '../heavy.mjs';
import { countYes } from '../counted.mjs';
import { turnOver } from '../pickup.mjs';
import { lookEnded } from '../waits.mjs';
import { heardKeep, noteRound } from '../keep/keeps.mjs';
import { foundNothing, ofWatch } from '../keep/words.mjs';
import {
  argsIn,
  cleanPrompt,
  CLEAR_RE,
  cut,
  fromAgents,
  lookIn,
  nothingNew,
  plainSnippet,
  resultText,
  SKILL_BASE_RE,
  snippet,
  summarizeToolInput,
  SYNTHETIC_RE,
  takenIn,
  textOf,
  toolResultSnippet,
  closingAsk,
  typedIn,
  untagged,
  withoutPastes,
} from './text.mjs';
import { noteWakeCall, startWake, WAKE_TOOLS, wakeFired } from '../wakes.mjs';

const COMMAND_RE = /<command-name>\/([^<\s]+)<\/command-name>/;

const slugged = path => path.replace(/[^a-zA-Z0-9]/g, '-');

/** The folder a chat's claude started in: Claude Code names the transcript's own folder after it. A line's `cwd` is the
 *  shell's, which a `cd` moves, so the first one that gives that name is it. */
export function noteStart(session, cwd) {
  if (!session.startedIn && cwd && session.slug && slugged(cwd) === slugged(session.slug)) session.startedIn = cwd;
}

function setStatus(session, status, ts) {
  if (session.status !== status) {
    session.status = status;
    session.statusSince = ts || new Date().toISOString();
  }
}

/** The last few things a chat did, kept for every chat, open or not (2026-10-10): its tool calls with their
 *  results, its words — short. What the card's live line reads (`doingOf`). */
const RECENT_MAX = 16;
const SAID_MAX = 60;
const SAID_MS = 8 * 86_400_000;

/** Your words, for what you repeat (loops/habits.mjs): the last days', cut, in memory alone. */
function noteWords(session, text, ts) {
  const at = Date.parse(ts);

  if (!(at > Date.now() - SAID_MS)) return;
  session.said.push({ at, text: cut(text, 400) });
  if (session.said.length > SAID_MAX) session.said.shift();
}

const REPLY_MAX = 20_000; // characters kept of Claude's last reply

function noteRecent(session, entry) {
  if (!['tool_use', 'tool_result', 'text', 'interrupt'].includes(entry.kind)) return;

  const row = {
    role: entry.role,
    kind: entry.kind,
    ts: entry.ts,
    text:
      entry.kind === 'text'
        ? plainSnippet(entry.text, 220)
        : snippet(entry.text, entry.kind === 'tool_result' ? 120 : 220),
  };

  if (entry.name) row.name = entry.name;
  if (entry.toolUseId) row.toolUseId = entry.toolUseId;
  if (entry.isError) row.isError = true;
  (session.recent ||= []).push(row);
  if (session.recent.length > RECENT_MAX) session.recent.splice(0, session.recent.length - RECENT_MAX);
}

/** What a turn at work is doing now (2026-10-11), for the card's live line: the newest tool call since your last word
 *  — its tool and what it was given, as the transcript summarizes it — or null when the turn has called none yet. */
export function doingOf(session) {
  const recent = session.recent || [];

  for (let index = recent.length - 1; index >= 0; index--) {
    const row = recent[index];

    if (row.role === 'user' && (row.kind === 'text' || row.kind === 'interrupt')) return null;
    if (row.kind === 'tool_use') return { name: row.name || 'tool', text: row.text || '', ts: row.ts || null };
  }

  return null;
}

/** The chat's own checklist (2026-12-12; Graphite's glyph fills by it, its properties list it): the newest TodoWrite's
 *  list, each item its words and one of todo · doing · done — or null for a chat that has written none, or whose list
 *  is finished (nothing left to show the progress of). Its counts always; its items only when asked (`items`: the
 *  summary sends them for a chat with a claude, TODO_SENT of them, so a board of old chats carries none). */
const TODO_MAX = 40;
const TODO_SENT = 20;

const TODO_ST = new Map([
  ['pending', 'todo'],
  ['in_progress', 'doing'],
  ['completed', 'done'],
]);

function noteTodos(session, input) {
  if (!Array.isArray(input?.todos)) return;

  session.todos = input.todos
    .slice(0, TODO_MAX)
    .map(item => ({ text: snippet(item?.content, 80), st: TODO_ST.get(item?.status) || 'todo' }))
    .filter(item => item.text);
}

export function todoOf(session, items = true) {
  const list = session.todos || [];
  const done = list.filter(item => item.st === 'done').length;

  if (!list.length || done === list.length) return null;
  return { done, total: list.length, items: items ? list.slice(0, TODO_SENT) : [] };
}

const TOUCHED_MAX = 1500;

/** A file a tool of the chat's was given: what a path in its words most likely is (paths.mjs). */
function noteFile(session, block, ts) {
  const path = block.input?.file_path || block.input?.notebook_path;

  if (typeof path !== 'string' || !path.startsWith('/')) return;
  session.touched.delete(path);
  session.touched.set(path, ts);
  if (session.touched.size > TOUCHED_MAX) session.touched.delete(session.touched.keys().next().value);
}

export function pushEntry(session, entry) {
  session.entryCount++;
  noteRecent(session, entry);
  if (!session.loaded) return;
  session.entries.push(entry);
  if (session.aside) return; // read beside the board's own for the whole of it (whole.mjs)
  if (session.entries.length > MAX_ENTRIES) session.entries.splice(0, session.entries.length - MAX_ENTRIES);
  if (!session.reading) session.newEntries.push(entry); // a whole read is nothing new — every entry of it was kept twice until its end
}

/** The chat's last activity moved — but for a look of the board's, till it finds something: a tick stands, and the card
 *  keeps its place. */
function touch(session, ts) {
  if (ts && !session.look) session.lastActivity = ts;
}

const NEEDS_INPUT_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);
const TURN_ENDS = new Set(['end_turn', 'stop_sequence', 'max_tokens', 'refusal']);

/** An assistant message that ends its turn — a chat's, or a sub-agent's (agentRunning): end_turn, or max_tokens or a
 *  refusal (2026-10-03: a turn that ran out of tokens stayed working and its reply was never alerted), unless what ran
 *  out was a tool call Claude Code goes on with. */
export const endsTurn = message =>
  TURN_ENDS.has(message?.stop_reason) &&
  !(
    message.stop_reason === 'max_tokens' &&
    Array.isArray(message.content) &&
    message.content.some(block => block?.type === 'tool_use')
  );

/** Whether an error says the reply was cut off by the Mac: `slept`, its lid shut on it, or `lost`, the connection dropped.
 *  Claude Code names both on the line (`apiError`, `streamCutCause`: 2.1.331 on); its words are the older ones'. */
function cutOf(line, words) {
  if (line.apiError === 'computer_slept' || /^Your computer went to sleep mid-response/.test(words)) return 'slept';
  if (line.streamCutCause === 'stale_connection' || /^Connection lost mid-response/.test(words)) return 'lost';
  return /^Can.t reach the API server\b.*\bENOTFOUND\b/.test(words) ? 'lost' : '';
}

/** A turn that ended on something other than an answer (2026-10-31, round XIII's S4), or null: a plan limit and when it
 *  resets (`why: 'limit'`), an API error Claude Code wrote after its retries — a `<synthetic>` line flagged
 *  `isApiErrorMessage`, its words "API Error: …", `error` a kind (server_error, authentication_failed, invalid_request…)
 *  —, a reply the token limit cut, a refusal. */
function stopOf(line, message, text, ts) {
  // a plan limit (2026-11-29): Claude Code's line says which window and when it resets — `quotaLimits` (or
  // apiErrorParams.rate_limit_info) {rateLimitType: five_hour | seven_day…, resetsAt: unix seconds}
  const quota = line.quotaLimits || line.apiErrorParams?.rate_limit_info;

  if (line.isApiErrorMessage && line.error === 'rate_limit' && Number.isFinite(quota?.resetsAt)) {
    return {
      why: 'limit',
      limit: typeof quota.rateLimitType === 'string' ? quota.rateLimitType : null,
      resetsAt: new Date(quota.resetsAt * 1000).toISOString(),
      text: snippet(String(text || ''), 90) || null,
      kind: 'rate_limit',
      at: ts,
    };
  }

  if (line.isApiErrorMessage) {
    const detail = String(text || '').replace(/^API Error:\s*/i, '');
    const code = /^(\d{3})\b/.exec(detail)?.[1];
    const msg = /"message"\s*:\s*"([^"]+)"/.exec(detail)?.[1];

    const why = msg || detail.replace(/^\d{3}\s*/, '').split(/(?<=[.!?])\s/)[0];

    return {
      why: 'api',
      text: snippet(`${code ? `${code} · ` : ''}${why}`, 90) || null,
      kind: typeof line.error === 'string' ? line.error : null,
      at: ts,
      ...(cutOf(line, detail) && { cut: cutOf(line, detail) }),
    };
  }

  if (message.stop_reason === 'max_tokens') return { why: 'max_tokens', text: null, kind: null, at: ts };
  if (message.stop_reason === 'refusal') return { why: 'refusal', text: null, kind: null, at: ts };
  return null;
}

/** A turn Claude Code let wrap up on a plan limit (2026-12-01). Past the limit mid-turn, it tells the model so in a meta
 *  line (`usageLimitNote: 'wrap_up'`; `'release'` once the limit has reset) and grants it a short grace: a turn the
 *  grace ran out on ends in the `<synthetic>` rate-limit line (stopOf), one the model finished in time in a plain
 *  end_turn — and only the note says that turn, too, stopped on the limit. When it is back comes after it, in
 *  Claude Code's notice (limitNotice). */
const wrapStop = ts => ({ why: 'limit', limit: null, resetsAt: null, text: null, kind: 'wrap_up', at: ts });

const LIMIT_NOTICE_RE = /^Usage limit reached\b/;
const CLOCK_RE = /\bat (\d{1,2})(?::(\d{2}))?\s*([ap]m)?\b/i;

/** The time a notice's words say the limit is back at — "Usage limit reached · set to continue automatically at
 *  1:40am", as 2.1.332 wrote it on 2026-12-01 —, in ms: the next time after `ts` the clock reads so, in this Mac's
 *  zone (Claude Code's). Null for words with no clock time, or a date before it. */
export function noticeReset(words, ts) {
  const clock = CLOCK_RE.exec(words);
  const from = Date.parse(ts);

  if (!clock || !(clock[2] || clock[3]) || !Number.isFinite(from)) return null;
  let hour = Number(clock[1]);
  const minute = Number(clock[2] || 0);

  if (clock[3]) hour = hour >= 1 && hour <= 12 ? (hour % 12) + (/p/i.test(clock[3]) ? 12 : 0) : NaN;
  if (!(hour <= 23) || minute > 59) return null;
  const back = new Date(from);

  back.setHours(hour, minute, 0, 0);
  if (back.getTime() < from - 60_000) back.setDate(back.getDate() + 1);
  return back.getTime();
}

/** Claude Code's notice of a plan limit (`{type: system, subtype: informational}`) after a wrapped-up turn: its words,
 *  when it is back, and which window that is — the polled one resetting then (windowResetting), the reset its own. */
function limitNotice(session, words, ts) {
  const stop = session.stopped;

  if (stop?.kind !== 'wrap_up' || stop.resetsAt || !LIMIT_NOTICE_RE.test(words)) return false;
  const back = noticeReset(words, ts);
  const win = back == null ? null : windowResetting(back);

  session.stopped = {
    ...stop,
    limit: win?.key || null,
    resetsAt: win?.resetsAt || (back == null ? null : new Date(back).toISOString()),
    text: snippet(words, 90) || null,
  };

  return true;
}

/** Whose words a turn began with, and when. */
function begunBy(session, who, ts) {
  session.turnBy = who;
  session.turnAt = ts;
  session.byTask = false;
}

/** A turn the chat's own begins: a task's notice, an agent's word. No word of yours, so a question of its own stands. */
function wokenBy(session, ts) {
  session.woke = ts;
  session.typed = null; // a turn of its own, not the one the board began
  session.byTask = true;
}

/** What agents of the chat say to it (2026-12-31): a row each, theirs, and none of what your words move. */
function noteAgentWords(session, agents, ts) {
  if (!session.turnStart) wokenBy(session, ts);

  for (const { name, text } of agents) {
    pushEntry(session, { role: 'peer', kind: 'peer', agent: true, name, text, ts });
    notePrs(session, text, ts, 'agent');
    noteTickets(session, text, ts, 'agent');
    noteSlackWords(session, text, ts, 'agent');
    noteLinks(session, text, ts);
    noteText(session, text, ts, 'claude'); // the plugins know two that speak
  }

  return true;
}

/** Whether the question a reply ended on still stands as one comes that ends on none (2026-12-28): begun by the chat's own
 *  background task, with no word of yours since it was asked, nor the chat ticked done. */
const stillAsks = session =>
  !!session.closing &&
  session.byTask &&
  !(session.lastUserAt > session.lastReplyAt) &&
  !(doneMarks[session.id] > (session.closingAt || session.lastReplyAt));

/** A turn begun by words, yours or the board's: the files it edits counted from here (the changes tab's `turn`). */
function beginTurn(session, ts) {
  session.turnStart = session.turnFrom = ts;
  session.turnFiles = new Set();
}

/** Fold one JSONL line into the session. Returns true if the session summary changed. */
export function fold(session, line) {
  const ts = line.timestamp || null;

  switch (line.type) {
    case 'ai-title':
      if (line.aiTitle) session.title = line.aiTitle;
      return true;
    case 'continued-in':
      if (line.continuedInSessionId) noteContinued(session, line.continuedInSessionId, ts);
      return false;
    case 'derived-from':
      noteLaunched(session, line);
      return false;
    case 'custom-title':
      session.customTitle = line.customTitle || line.title || null;
      return true;
    case 'agent-color':
      // Claude Code's /color (2.1.345): {type: agent-color, agentColor: red…|default}, the prompt bar's colour — the
      // chat's on the board too while the board gives it none (2026-12-11, round XXXIV's K5); `default` lets go
      session.promptColor = PROMPT_COLORS.has(line.agentColor) ? line.agentColor : null;
      return true;
    case 'agent-setting':
      session.agent = typeof line.agentSetting === 'string' && line.agentSetting ? line.agentSetting : null;
      return true; // the agent it runs as (2026-11-06): --agent, or its folder's setting
    case 'last-prompt':
      if (!session.lastPrompt && line.lastPrompt) {
        session.lastPrompt = plainSnippet(withoutPastes(line.lastPrompt), 200);
      }

      return true; // whole, it was a card's and a search's to carry

    case 'pr-link': {
      const url = line.prUrl || line.url;

      if (url) notePr(session, url, ts, null);
      return true;
    }

    case 'system':
      // Claude Code's own recap of where a chat stands, written as you come back to it (2026-10-31): a handoff's first
      // word on it — `{type: system, subtype: away_summary, content: <text>}`, measured on this Mac's transcripts
      if (line.subtype === 'away_summary' && typeof line.content === 'string' && line.content.trim()) {
        session.away = { text: cut(line.content.trim(), HANDOFF_TEXT), at: ts };
        return false;
      }

      if (line.subtype === 'informational' && typeof line.content === 'string') {
        return limitNotice(session, line.content, ts);
      } // a plan limit's, after a turn it let wrap up (2026-12-01)

      if (line.subtype !== 'compact_boundary') return false;
      session.ctx = 0; // what it holds now, the next reply says
      pushEntry(session, { role: 'system', kind: 'compact', text: 'Conversation compacted', ts });
      if (!session.silent) compacted(session);
      if (!session.compacting) return true; // one Claude Code ran mid-turn on its own: the turn goes on
      // the /compact you typed is done (2026-10-14): no reply ever closes its turn, and the next prompt was taken for
      // part of it — "worked for 182 min", a day's span over the idle hours between
      session.compacting = false;
      noteSpan(session, 'w', session.turnStart, ts);
      session.turnStart = null;
      setStatus(session, 'idle', ts);
      return true;

    case 'user': {
      if (line.isSidechain) return false;
      if (!session.truncatedHead) noteFirstLine(session, line); // a tail's first is not the chat's: headPrs read that
      noteStart(session, line.cwd);
      if (line.cwd) session.cwd = line.cwd;

      if (line.entrypoint) {
        session.entrypoint = line.entrypoint;
        session.entrypointAt = ts;
      }

      if (line.gitBranch) {
        session.gitBranch = line.gitBranch;
        if (line.gitBranch !== session.ticketBranch) noteBranchTicket(session, line.gitBranch, ts);
      }

      noteBranch(session, line, ts);

      // a line once the turn is over begins another — a task's notice, a wake-up, another chat's message, a prompt —,
      // and a plan limit's grace was the turn before's (2026-12-01, the review: a task's turn after it ended stamped a
      // limit). Idle only: a question waits mid-turn, and its answer is still the turn's.
      if (session.wrapUp && session.status === 'idle' && !line.usageLimitNote) session.wrapUp = null;

      if (line.isMeta) {
        const peer = peerOf(line);

        if (peer && !session.turnStart) begunBy(session, 'peer', ts);
        if (peer) return notePeer(session, peer, ts);
      } // another chat's message (2026-10-31): drawn, never your word

      const fired = line.turnOrigin === 'scheduled' && wakeFired(session, ts); // a wake-up it set itself went off (2026-10-31): its prompt is a meta line

      if (line.turnOrigin === 'scheduled' && !session.turnStart) begunBy(session, 'clock', ts);

      if (line.usageLimitNote) session.wrapUp = line.usageLimitNote === 'wrap_up' ? ts : null; // a plan limit's grace, or its end (2026-12-01; wrapStop)

      if (line.isMeta && !line.sourceToolUseID) {
        // a skill you typed (2026-12-12): the command's line is dropped as synthetic; its SKILL.md coming in, meta, says
        // which folder — a line of its own, as Claude's own pick is its Skill call's
        const base = SKILL_BASE_RE.exec(textOf(line.message?.content).trimStart());

        if (base) {
          pushEntry(session, {
            role: 'user',
            kind: 'skill',
            name: session.lastCommand || basename(base[1].trim()),
            dir: base[1].trim(),
            args: session.lastCommand ? session.lastArgs : '',
            ts,
          });

          session.lastCommand = null;
          return true;
        }
      }

      if (line.isMeta || line.isCompactSummary) return fired;
      const content = line.message?.content;
      const blocks = Array.isArray(content) ? content : null;
      const toolResults = blocks ? blocks.filter(block => block?.type === 'tool_result') : [];

      if (toolResults.length) {
        for (const result of toolResults) {
          startTask(session, result, ts);
          if (session.slack?.calls.size) noteSlackResult(session, result, resultText(result), ts);
          if (session.named?.calls.size) noteLinkResult(session, result, resultText(result), ts);
          const draftTo = session.slack && noteDraftResult(session, result, resultText(result), ts);

          if (session.wakeCalls?.size) startWake(session, result, line.toolUseResult, ts);

          pushEntry(session, {
            role: 'user',
            kind: 'tool_result',
            toolUseId: result.tool_use_id,
            isError: !!result.is_error,
            text: toolResultSnippet(result),
            ts,
            ...(toolResults.length === 1 && agentNamed(line.toolUseResult)),
            ...(draftTo && { draftTo }),
          });

          if (session.actsWait.size) noteActsDone(session, result);
          if (session.opening.size) noteOpened(session, result);
          if (session.sends?.size) noteSent(session, result, line.toolUseResult, ts);

          if (session.askOpen?.id === result.tool_use_id) {
            noteSpan(session, 'a', session.askOpen.from, ts);
            session.askOpen = null;
          } // a question and its answer: the time it waited on you
        }

        touch(session, ts);

        if (session.status === 'needs-input') {
          // question answered — that was you
          session.lastActivity = ts;
          session.lastUserAt = ts;
          session.woke = null;
          setStatus(session, 'working', ts);
          // …and the question's line arrived with its answer (see waitingOn): an alert for it now would be after the fact
          session.pendingNotify?.delete('needs-input');
        }

        return true;
      }

      const raw = textOf(content);
      const command = COMMAND_RE.exec(raw);

      // the name a typed skill was called by, and the words after it (above, its folder's line)
      if (command) Object.assign(session, { lastCommand: command[1], lastArgs: argsIn(raw) });
      if (command && !line.isMeta) begunBy(session, 'you', ts);
      if (command?.[1] === 'loop' && !session.silent) heardKeep(session, `/loop ${argsIn(raw)}`, ts);
      if (session.firstPrompt == null) session.toReview ??= reviewIn(raw); // begun to review a PR: a loop is offered (2026-12-14)

      if (raw.startsWith('[Request interrupted')) {
        pushEntry(session, { role: 'user', kind: 'interrupt', text: raw, ts });
        session.look = null;
        session.lastActivity = ts;
        session.lastUserAt = ts; // Escape is you acting on the chat too
        noteSpan(session, 'w', session.turnStart, ts);
        session.askOpen = null;
        session.turnStart = null;
        session.compacting = false;
        session.woke = null;
        session.stopped = null; // stopped by you: no error
        session.wrapUp = null;
        setStatus(session, 'idle', ts);
        return true;
      }

      // The reminder blocks go first: Claude Code puts them at the head of the user's own text, and a prompt that
      // follows one is a prompt (the test that caught it: 2026-09-20). Only what remains is judged synthetic.
      const text = cleanPrompt(raw);

      if (!text) return false;

      if (TASK_NOTE_RE.test(text)) {
        // a monitor's event, or the end of one
        // …and, between turns, what wakes the next one (2026-10-31): a turn begun by the chat's own task stays Watching
        const was = session.woke;

        if (!session.turnStart) {
          if (ofWatch(text)) begunBy(session, 'watch', ts); // …else what you asked for, come back
          wokenBy(session, ts);
        }

        const ended = noteAgentNotices(session, text, ts); // an agent's: how it ended (2026-11-02)

        return noteTaskEvent(session, text, ts) || was !== session.woke || ended;
      }

      const agents = fromAgents(text);

      if (agents) return noteAgentWords(session, agents, ts);

      if (CLEAR_RE.test(text)) {
        session.clearedAt = ts;
        tickCleared(session);
      } // a chat born of /clear: the one it left is done

      if (text.startsWith('<bash-input>')) {
        noteGitCmd(session.gitCmds, /<bash-input>([\s\S]*?)<\/bash-input>/.exec(text)?.[1], ts);
      } // a `!` command of yours: the chat's own

      if (SYNTHETIC_RE.test(text)) return false;

      const look = lookIn(text);

      if (look) {
        // the board's own words into a chat that waits (2026-12-23): a turn, and no word of yours
        pushEntry(session, { role: 'user', kind: 'text', text: look.words, look: look.why, ts, uuid: line.uuid });
        if (line.midTurn) return true; // the turn it came into is as it was
        session.look = { at: ts, why: look.why };
        begunBy(session, 'look', ts);
        beginTurn(session, ts);
        session.stopped = null;
        session.wrapUp = null;
        setStatus(session, 'working', ts);
        return true;
      }

      const typed = typedIn(text);

      if (typed) {
        // the board again, for you (2026-12-24): your standing yes, a turn picked up. What it answers is answered
        pushEntry(session, { role: 'user', kind: 'text', text: typed.words, look: typed.why, ts, uuid: line.uuid });
        if (line.midTurn) return true;
        session.typed = { at: ts, words: typed.words, why: typed.why };
        // a yes is yours, given before; a turn picked up is whose it was
        if (typed.words === 'yes') begunBy(session, 'you', ts);
        else if (typed.why.startsWith('this chat was set to wake on ')) begunBy(session, 'clock', ts);
        if (session.closing) countYes(session, typed.words);
        session.closing = '';
        session.look = null;
        beginTurn(session, ts);
        session.stopped = null;
        session.wrapUp = null;
        setStatus(session, 'working', ts);
        return true;
      }

      session.look = null;
      session.looked = null;
      session.typed = null;

      // …but one its own task has said more under: your words may be to that
      if (session.closing && !session.closingAt && session.lastReplyAt > (session.lastUserAt || '')) {
        noteAnswer(session, text, ts);
        countYes(session, text);
      }

      pushEntry(session, { role: 'user', kind: 'text', text: untagged(text), ts, uuid: line.uuid });
      notePrs(session, text, ts, 'user');
      noteTickets(session, text, ts, 'user');
      noteSlackWords(session, text, ts, 'user');
      noteLinks(session, text, ts);
      noteText(session, text, ts, 'user'); // the plugins' (2026-11-27)
      session.lastPrompt = plainSnippet(withoutPastes(text), 200);
      session.firstPrompt ??= plainSnippet(withoutPastes(text), 400);
      branchHeard(session);

      if (line.turnOrigin !== 'scheduled') {
        // a cron's prompt comes as yours does, and is not your words
        noteWords(session, text, ts);
        begunBy(session, 'you', ts);
        if (!session.silent) heardKeep(session, text, ts);
      }

      // A prompt starts the turn; one typed mid-turn is part of it — and the files it edits (the changes tab's `turn`). Not
      // a turn the claude that began it never closed (2026-10-14): killed or crashed mid-way, and this prompt typed into
      // the claude that resumed the chat since — begun before it started, the prompt after.
      const born = Number(session.live?.startedAt);
      const orphan = session.turnStart && born > Date.parse(session.turnStart) && born <= Date.parse(ts);

      if (orphan) noteSpan(session, 'w', session.turnStart, session.lastActivity); // the turn as far as it went

      if (!line.midTurn && (!session.turnStart || session.status !== 'working' || orphan)) {
        beginTurn(session, ts);
        session.wrapUp = null; // a grace is its turn's: a word typed mid-turn keeps it
      }

      session.compacting = /^\/compact(\s|$)/.test(text);
      if (!line.midTurn) session.lastActivity = ts; // taken in with the tool's result, which is later than when you typed it
      session.lastUserAt = ts;
      session.woke = null;
      session.stopped = null; // your word: the turn is yours, and whatever stopped the last is behind it
      setStatus(session, 'working', ts);
      return true;
    }

    case 'assistant': {
      if (line.isSidechain) {
        for (const command of bashCmds(line)) noteGitCmd(session.gitCmds, command, ts, line.message?.id);
        return false;
      } // a sub-agent's git is the chat's own

      noteStart(session, line.cwd);
      if (line.cwd) session.cwd = line.cwd;

      if (line.entrypoint) {
        session.entrypoint = line.entrypoint;
        session.entrypointAt = ts;
      }

      const message = line.message || {};
      const blocks = Array.isArray(message.content) ? message.content : [];

      if (message.model && message.model !== '<synthetic>') {
        session.model = message.model; // not an API error's line, which is not what the chat runs on
        session.ctx = readBy(message.usage) || session.ctx; // how much it holds (heavy.mjs)
      }

      let needsInput = false;
      let said = null;

      session.turnStart ??= ts; // a turn no word of yours began — a task's notice woke it — starts at its first line

      for (const block of blocks) {
        if (block.type === 'text' && block.text?.trim()) {
          pushEntry(
            session,
            (said = { role: 'assistant', kind: 'text', text: block.text, ts, msgId: message.id, uuid: line.uuid }),
          );

          notePrs(session, block.text, ts, 'claude');
          noteTickets(session, block.text, ts, 'claude');
          noteSlackWords(session, block.text, ts, 'claude');
          noteLinks(session, block.text, ts);
          noteText(session, block.text, ts, 'claude');
        } else if (block.type === 'tool_use') {
          const entry = {
            role: 'assistant',
            kind: 'tool_use',
            name: block.name,
            text: summarizeToolInput(block.name, block.input),
            toolUseId: block.id,
            ts,
          };

          const draft = noteDraftCall(session, block, ts); // a Slack message drafted (2026-12-24)

          if (draft) entry.draft = draft;
          if (block.name === 'SendMessage') noteSend(session, entry, block);
          if (block.name === 'Agent' && pstr(block.input?.name)) entry.who = block.input.name;
          if (SPAWN_TOOLS.has(block.name) && pstr(block.input?.name)) noteMateType(session, block.input);
          if (block.name === 'Skill' && pstr(block.input?.args)) entry.args = snippet(block.input.args, 140); // a fork's words: which PR this review is of
          pushEntry(session, entry);

          noteFile(session, block, ts);

          if (EDIT_TOOLS.has(block.name) && (block.input?.file_path || block.input?.notebook_path)) {
            (session.turnFiles ||= new Set()).add(block.input.file_path || block.input.notebook_path);
          }

          if (NEEDS_INPUT_TOOLS.has(block.name)) {
            const opts = block.input?.questions?.[0]?.options;
            const list = Array.isArray(opts) ? opts : []; // a model's own input: options as a string once (2026-10-14)

            session.askOpen = { id: block.id, from: ts };
            needsInput = true;

            session.ask = {
              tool: block.name,
              text: summarizeToolInput(block.name, block.input),
              options: list.length,
              labels: list.slice(0, 9).map(option => snippet(option?.label, 40)),
            };
          }

          if (block.name === 'Monitor' || (block.name === 'Bash' && block.input?.run_in_background)) {
            noteTaskCall(session, block);
          }

          if (WAKE_TOOLS.has(block.name)) noteWakeCall(session, block, ts);
          if (block.name === 'TodoWrite') noteTodos(session, block.input);

          if (block.name === 'Bash') {
            noteGitCmd(session.gitCmds, block.input?.command, ts, message.id);
            noteActsCalled(session, block, ts, line.gitBranch);
          }

          noteOpening(session, block, ts); // a `gh pr create`, or a GitHub server's own tool
          noteSlackCall(session, block);
          noteLinkCall(session, block);

          if (block.name === 'TaskStop' && session.tasks?.size) {
            const inputJson = JSON.stringify(block.input || '');

            for (const id of [...session.tasks.keys()]) if (inputJson.includes(id)) session.tasks.delete(id);
          }
        }
      }

      noteBranch(session, line, ts);
      if (needsInput) session.look = null; // it needs you after all
      touch(session, ts);

      if (endsTurn(message)) {
        const text = textOf(blocks).trim();
        const quiet = !!session.look && (!text || nothingNew(text)); // a look that found nothing for you is no reply

        if (text && session.look) {
          session.looked = { at: ts, why: session.look.why, quiet };
          session.look = null;
          touch(session, quiet ? null : ts);
          if (!session.silent) lookEnded(session);
        }

        if (text && ALONE.has(session.turnBy)) {
          const out = closingAsk(text) ? 'ask' : quiet || nothingNew(text) || foundNothing(text) ? 'quiet' : 'did';

          noteRound(session, { at: session.turnAt, end: ts, by: session.turnBy, out });
          session.turnBy = null; // Claude Code writes a message a line per block: once
        }

        if (text && !quiet) {
          const asks = closingAsk(text);

          if (!asks && stillAsks(session)) session.closingAt ||= session.lastReplyAt;
          else Object.assign(session, { closing: asks, closingAt: null });
          session.lastReply = plainSnippet(text, 300);
          session.lastReplyAt = ts;
          session.replyText = cut(text, REPLY_MAX);
        }

        // the reply that ends the turn, and how long since your last word it took — the transcript's footer under it
        // (2026-10-08); pushed in this same tick, so the page gets it marked
        if (said) {
          said.turnEnd = true;
          const ms = Date.parse(ts) - Date.parse(session.turnStart);

          if (ms > 0) said.worked = ms;
        }

        noteSpan(session, 'w', session.turnStart, ts); // the day's timeline (2026-10-10): the turn, prompt to reply
        session.turnStart = null;
        session.compacting = false;
        session.woke = null;
        // the grace holds past the turn's end: Claude Code writes a message a line per block, each with its stop_reason
        session.stopped = stopOf(line, message, text, ts) || (session.wrapUp ? wrapStop(ts) : null);
        setStatus(session, 'idle', ts);
        if (!session.silent) turnOver(session);

        // a turn that ends with agents still at work is not the reply yet, unless your own words began it: it answers you
        if (!quiet && (!session.agentsRunning || (session.turnBy === 'you' && !session.byTask))) {
          queueNotify(session, 'reply');
        }
      } else if (needsInput) {
        setStatus(session, 'needs-input', ts);
        queueNotify(session, 'needs-input');
      } else if (message.stop_reason === 'tool_use') {
        setStatus(session, 'working', ts);
      }

      return true;
    }

    case 'attachment': {
      if (line.isSidechain) return false;
      // a message taken in mid-turn: another chat's (2026-10-31), or yours
      const peer = peerOf(line);

      if (peer) return notePeer(session, peer, ts);
      const yours = takenIn(line);

      if (yours) return fold(session, yours);
      const taken = line.attachment;

      // a task's or an agent's notice taken in mid-turn (2026-12-26): what it says, and no turn of its own
      if (taken?.type !== 'queued_command' || taken.commandMode !== 'task-notification') return false;
      const text = textOf(taken.prompt).trim();
      const ended = noteAgentNotices(session, text, ts);

      return noteTaskEvent(session, text, ts) || ended;
    }

    case 'queue-operation':
      return notePeerQueue(session, line, ts);
    default:
      return false;
  }
}
