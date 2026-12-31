#!/usr/bin/env node
// peixAIrada — a local board for every Claude Code session on this machine (VS Code extension and CLI alike). Tails
// ~/.claude/projects/**/*.jsonl, tracks which sessions are alive via ~/.claude/sessions/*.json, serves a live web UI
// over SSE and fires native macOS notifications when Claude finishes a reply or needs your input.
//
//   node server.mjs                # http://127.0.0.1:7331
//   npm start                       # same thing
//   PORT=8000 STATE_FILE=/tmp/board/state.json NOTIFY=off node server.mjs   # a second one, with a state of its own
//   CLAUDE_DIR=/path/to/fixture node server.mjs   # point at a different ~/.claude (tests)
//
// The server is server/, a module per concern (2026-11-25); this file is its entry. Run, it boots (server/boot.mjs);
// imported — the tests —, it gives the parts they take and does nothing.
import { isMain } from './server/env.mjs'; // first: it is the module every other one needs, and it sets the log up
import { main } from './server/boot.mjs';

// What the tests take from the server, imported without booting it
export { agentRunning, pastSweep } from './server/agents/subagents.mjs';
export { gatheredSaid } from './server/gather.mjs';
export { asksToSend } from './server/asks-send.mjs';
export { askKind, longerYes, saidYes, usualYes, yesable } from './server/asks.mjs';
export { lidRuns } from './server/awake.mjs';
export {
  addedPatch,
  branchWhere,
  changesOf,
  parseNameStatus,
  parseNumstat,
  parseWorktrees,
  patchStat,
  splitPatch,
  worktreeBases,
  worktreesFor,
} from './server/changes.mjs';
export { knownCommits } from './server/commits.mjs';
export { emojiChar, picSnippet, pollBody, pollOf, REACTIONS } from './server/chat.mjs';
export { picType, picUrl } from './server/chat-pics.mjs';
export { driftOf, headOf, noteHead, settleDrift } from './server/drift.mjs';
export { asideOf } from './server/aside.mjs';
export { coveredWhy, fileOf, pictureOf } from './server/files.mjs';
export { folderBack, putBack } from './server/folders.mjs';
export { ticketsIn } from './server/jira.mjs';
export { agentText, handoffText } from './server/links.mjs';
export {
  cleanLunch,
  closedOn,
  dayKey,
  dishesOn,
  lunchPhase,
  readerArgs,
  readerDenies,
  readerEnv,
} from './server/lunch.mjs';
export { away, idleMs } from './server/loops/away.mjs';
export { holdOf, loopRules, loopsSummary, loopsTick, pastLine, startRun } from './server/loops/engine.mjs';
export { cleanLoop, cleanLoops, cleanRules, cronWords, inQuiet, quietEnd } from './server/loops/model.mjs';
export { alwaysFor, noteYes, reaches, sendsOf } from './server/loops/outbox.mjs';
export { linkIn } from './server/paste.mjs';
export { pathsOf } from './server/paths.mjs';
export { loadStore, markOf, runsOf, store as loopStore } from './server/loops/store.mjs';
export { goalSentence, reviewIn, TEMPLATES } from './server/loops/goals/kinds.mjs';
export { newsOf } from './server/loops/goals/prs.mjs';
export { alike, rebaseWords } from './server/loops/habits.mjs';
export { freshFiles, scratchDir } from './server/loops/goals/review.mjs';
export { roundArgs, roundEnv } from './server/loops/goals/round.mjs';
export { staleSweep, sweepAct } from './server/loops/sweep.mjs';
export { loopArgs } from './server/loops/work.mjs';
export { foreignTo } from './server/origin.mjs';
export { prActs, prAlertChat } from './server/prs/acts.mjs';
export { ciEvent, logEvents, noteRounds, prEvents } from './server/prs/ledger.mjs';
export { notePr, notePrs, unlinkPr } from './server/prs/mentions.mjs';
export { forgetRef, prTitle } from './server/prs/refs.mjs';
export { duePrs, initPrStore, prStatus, setPrInfo } from './server/prs/status.mjs';
export { prFacts, prStep, reviewOf, threadsFor } from './server/prs/step.mjs';
export { opinionOf, opinionPrompt, opinionsOn } from './server/prs/opinion.mjs';
export { dropTies, noteHeld, settleTie, settleTies } from './server/prs/ties.mjs';
export { moveTurn, prChecks, prPeople, prRefs, prTurn, pruneLogs, waiveTurn } from './server/prs/turn.mjs';
export { ghRepoOf } from './server/repos.mjs';
export { homeOf, newSession, projectDir, projectInput, summary } from './server/sessions.mjs';
export { autoOf, cleanAuto, cleanRule } from './server/auto.mjs';
export { cleanSetup, setSetup } from './server/setup.mjs';
export { agentUsage, scanSkills } from './server/skills-usage.mjs';
export { wakeWhy } from './server/snooze.mjs';
export { overhear, schedulePush } from './server/sse.mjs';
export { sendsInChat } from './server/standing.mjs';
export {
  doneMarks,
  forGoodMarks,
  isDone,
  mutedChats,
  pinned,
  prHomes,
  prLogs,
  prTurns,
  sessions,
  setTracking,
  setUsagePoll,
  snoozed,
  tracking,
  unlinked,
  worktreesMade,
} from './server/state.mjs';
export { findTasks, pruneTasks, sweepTasks } from './server/tasks.mjs';
export { noteKeys, promptOn } from './server/terminals/draft.mjs';
export { AGENT_NAME, agentFront, agentLibrary, agentsFor } from './server/agents/library.mjs';
export { TASK_NAME } from './server/terminals/launchers.mjs';
export { steadyClaude } from './server/terminals/spawn.mjs';
export { BOARD_ENV, terms, termSummary } from './server/terminals/terms.mjs';
export { dayOf } from './server/today.mjs';
export { readDay } from './server/transcript/day.mjs';
export { doingOf, fold, noticeReset, todoOf } from './server/transcript/fold.mjs';
export { indexFile } from './server/transcript/read.mjs';
export {
  cleanPrompt,
  closingAsk,
  lookIn,
  lookText,
  typedIn,
  typedText,
  nothingNew,
  plain,
  snippet,
  summarizeToolInput,
  textOf,
  toolResultSnippet,
} from './server/transcript/text.mjs';
export { updateParts } from './server/update.mjs';
export { closeDb, db, migrate, openDb, stmt, tx } from './server/db.mjs';
export {
  forgetTokens,
  initTokenStore,
  scanTokens,
  tallyTokens,
  tokensSince,
  tokensTouched,
  trackingChanged,
} from './server/tokens.mjs';
export {
  holdGap,
  initUsageStore,
  keepSamples,
  noteSamples,
  planUsage,
  sampleGapMs,
  usagePollMs,
  usageHistory,
  usageSamples,
  usageWindows,
  windowResetting,
} from './server/usage.mjs';
export { movedSaid } from './server/waits.mjs';
export { carryWakes, tendWakes } from './server/wakes-kept.mjs';
export { cronNext, keepDraft, nextWake, pruneWakes } from './server/wakes.mjs';
export { ensureWorktree, sweepWorktrees, switchGuard } from './server/worktrees.mjs';

if (isMain) {
  main().catch(error => {
    console.error('[peixairada] boot failed:', error);
    process.exit(1);
  });
}
