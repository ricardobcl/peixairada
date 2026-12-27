// The boot, only when run as the program: the port first, then the state, the transcripts, the holders, the
// registry — and the polls.
import { findTouched, startFind } from './find/index.mjs';
import { existsSync, rmSync, watch } from 'node:fs';
import { dirname, join } from 'node:path';
import { CLAUDE_DIR, HOST, NOTIFY, PORT, PROJECTS_DIR, REGISTRY_POLL_MS, SESSIONS_DIR, STATE_FILE } from './env.mjs';
import { agentsSoon, pastSweep, scanAgents } from './agents/subagents.mjs';
import { keepAwake, keepLid, POWER_POLL_MS, readPower } from './awake.mjs';
import { sweepOpenPages } from './linux/desktop.mjs';
import { chat, chatReset } from './chat.mjs';
import { sweepHeads } from './drift.mjs';
import { booted, server } from './http.mjs';
import { sweepTickets } from './jira.mjs';
import { KEY_FILE, keyFile, keyRequired, privateDir, requireKey, setBoardKey } from './key.mjs';
import { endReadersWithUs, LUNCH_DIR, LUNCH_TICK_MS, lunchTick } from './lunch.mjs';
import { LOOPS_TICK_MS, loopsTick } from './loops/engine.mjs';
import { loadStore } from './loops/store.mjs';
import { lookAtBox } from './loops/goals/box.mjs';
import { adoptRounds } from './loops/goals/engine.mjs';
import { FISH_TICK_MS, fishTick, initFish } from './fish/waits.mjs';
import { GOAL_TICK_MS, goalsBoot, goalTick } from './goal/engine.mjs';
import { initGoals } from './goal/store.mjs';
import { lendGoalTools } from './goal/tools.mjs';
import { DESK_TICK_MS, deskSoon, deskTick, initDesk } from './prs/desk.mjs';
import { initPrStore, sweepPrs } from './prs/status.mjs';
import { settleTies } from './prs/ties.mjs';
import { sweepPictures } from './pictures.mjs';
import { wipeShares } from './shares.mjs';
import { WATCH_TICK_MS, watchTick } from './slack/watch.mjs';
import { loadRegistry, scanProjects } from './registry.mjs';
import { loadPlugins } from './plugins.mjs';
import { lookPlugins } from './plugin-auto.mjs';
import { pollRepos, REPOS_POLL_MS } from './repos.mjs';
import { CONFIG_POLL_MS, loadConfig, reloadConfig } from './setup.mjs';
import { armSnoozes, wakeAll } from './snooze.mjs';
import { standingTick } from './standing.mjs';
import { COUNT_NOW_MS, countNow } from './counted.mjs';
import { WAITS_TICK_MS, waitsTick } from './waits.mjs';
import { keepsBoot, keepsTick } from './keep/keeps.mjs';
import { overhear, schedulePush } from './sse.mjs';
import {
  awakeOn,
  holdState,
  loadState,
  lostState,
  pruneChatMarks,
  saveState,
  seenSince,
  sessions,
  setIndexing,
  setSeenSince,
  tracked,
} from './state.mjs';
import { every, held, watchStalls } from './stalls.mjs';
import { cpuBusy } from './stats.mjs';
import { bootDb, scrubDb } from './db.mjs';
import { findTasks, pruneTasks, sweepTasks } from './tasks.mjs';
import { dropUntracked, initTokenStore, scanTokens, tallyTokens, tokensTouched } from './tokens.mjs';
import { holderSend } from './terminals/holder.mjs';
import { sweepDrawers } from './terminals/idle.mjs';
import { refreshMod } from './slack/inchat.mjs';
import { adoptHolders } from './terminals/spawn.mjs';
import { terms, TERMS_DIR } from './terminals/terms.mjs';
import { readDays } from './transcript/day.mjs';
import { tailFile } from './transcript/read.mjs';
import { forgetUsage, initUsageStore, pollUsage } from './usage.mjs';
import { forgetUses, initUseStore } from './uses.mjs';
import { APP_DIR, APP_LOOK_MS, checkUpdate, lookApp, lookCheckout, UPDATE_EVERY_MS, watchBuild } from './update.mjs';
import { endVsWebWithUs, freshenVsWeb, VSWEB_FRESH_MS } from './vsweb.mjs';
import { settleTrials } from './trials.mjs';
import { tendWakes } from './wakes-kept.mjs';
import { sweepWorktrees, WT_SWEEP_MS, wtSweptAt } from './worktrees.mjs';

const READ_TRIES = 10; // of a state file that could not be read
const BOX_WAIT_MS = 2000; // the box of a goal's round looked at, before anything is answered

export async function main() {
  endVsWebWithUs();
  endReadersWithUs();

  // A test's server goes with its test (2026-10-14): lib/testserver.mjs hands it a pipe for stdin and PEIX_TEST_PARENT,
  // and the pipe's end is that process gone — killed, timed out, crashed before its stop() — so the server ends its
  // drawers, which nobody else will now, and itself. A server run any other way never reads its stdin.
  if (process.env.PEIX_TEST_PARENT) {
    let gone = false;

    const orphaned = () => {
      if (gone) return;
      gone = true;

      console.error(
        `[peixairada] the test that started this server (pid ${process.env.PEIX_TEST_PARENT}) is gone — ending its drawers and stopping`,
      );

      for (const term of terms.values()) holderSend(term, { t: 'quit' });
      setTimeout(() => process.exit(0), 500);
    };

    process.stdin.once('end', orphaned).once('error', orphaned).resume();
  }

  // The port first, and nothing else until it is ours (2026-10-03): a server waiting on a busy port — the agent behind
  // the app's own, an `npm start` beside the agent — adopted every holder, polled GitHub, posted alerts and wrote its
  // boot-time copy of the state file over the live server's ticks, all while serving nobody. A busy port is waited
  // for, not died on: the launchd agent starts while the app's own server still holds 7331, and the handoff is the app
  // quitting a moment later — a crash here would only make launchd throttle and retry with noise in the log.
  server.on('error', (/** @type {NodeJS.ErrnoException} */ error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error(`[peixairada] port ${PORT} is busy — trying again in 3 s`);
    setTimeout(() => server.listen(PORT, HOST), 3000);
  });

  await /** @type {Promise<void>} */ (new Promise(res => server.listen(PORT, HOST, res)));
  console.log(`[peixairada] listening on http://${HOST}:${PORT}  (notify=${NOTIFY}, terminals in ${TERMS_DIR})`);
  privateDir(dirname(STATE_FILE)); // before anything is read or written in it (2026-11-06)
  await holdState(); // a server on another port may have it
  loadState(); // now, not at import: what a server busy on the port saved while this one waited is in it

  for (let tries = 1; lostState?.unread && tries < READ_TRIES; tries++) {
    await new Promise(resolve => setTimeout(resolve, 300)); // a fault that passes
    loadState();
  }

  // the board's database (2026-12-01): opened here, never at an import; each feature's tables from its own init
  await bootDb([
    initUsageStore,
    initTokenStore,
    initUseStore,
    initPrStore, // the merged PRs' answers, before the transcripts name them (2026-12-07)
    initGoals, // the goals and their parts (2026-12-29)
    initDesk, // the PRs place's list as it was, and what was known of each in it
    // what each switch off would delete, deleted (2026-12-03): left by a board stopped before its delete, or a state file
    // set by hand; off the disk too. Never while the switches are a fresh board's and not yours (2026-12-31)
    ...(tracked('usage') || lostState ? [] : [forgetUsage]),
    ...(tracked('uses') || lostState ? [] : [forgetUses]),
    ...(lostState ? [] : [dropUntracked, scrubDb]),
  ]);

  setBoardKey(keyFile(KEY_FILE));
  if (!keyRequired() && !existsSync(APP_DIR)) requireKey(`no app at ${APP_DIR} to wait for`);
  const t0 = Date.now();
  const boxed = lookAtBox(); // a goal may be asked for as soon as anything is

  if (!seenSince) {
    setSeenSince(new Date().toISOString());
    saveState();
  } // a reply before the board kept what it showed is no new one (2026-10-12)

  loadConfig();
  loadStore(); // the loops' runs (2026-12-14): before the transcripts, so a run's chat is known for one as it is read
  settleTrials(); // what is on trial, before anything of it begins (2026-12-31)
  // The setup's plugins (2026-11-27) start in processes of their own, about half a second for all of them, and the
  // transcripts are read meanwhile (2026-12-26): one up after some were read is told all that was said in them (noteText).
  const plugs = loadPlugins();

  plugs.catch(() => {}); // heard where it is awaited, below: not an unhandled one before that
  rmSync(join(LUNCH_DIR, 'chrome'), { recursive: true, force: true }); // lunch's Instagram login, a Chrome profile, gone with the login (2026-11-23)
  // The transcripts are watched before they are read (2026-10-14): FSEvents tells only of what comes after the watch
  // starts, and a reply written while the scan or the adoption ran stayed unread until the file's next line.
  const pendingFiles = new Map();
  const early = new Set(); // what changed while they were read, looked at once they are
  let reading = true;

  function onFsEvent(_ev, rel) {
    if (!rel) return;

    if (reading) {
      early.add(rel);
      return;
    }

    findTouched(String(rel)); // its words, for ⇧⌘F (2026-12-21)
    tokensTouched(rel); // a chat's or its agent's replies, for their token counts (2026-11-29)
    const parts = String(rel).split('/');

    if (
      (parts[2] === 'subagents' && parts.at(-1).endsWith('.jsonl')) ||
      (parts.length === 4 && parts[2] === 'workflows' && parts[3].endsWith('.json'))
    ) {
      // <slug>/<id>/subagents/agent-*.jsonl, …/subagents/workflows/<run>/*.jsonl; <slug>/<id>/workflows/<run>.json, a run's end
      const session = sessions.get(parts[1]);

      if (!session) return;
      agentsSoon(session);
      return;
    }

    if (parts.length !== 2 || !parts[1].endsWith('.jsonl')) return; // ignore memory/, <id>/subagents/*.meta.json, etc.
    const file = join(PROJECTS_DIR, rel);

    clearTimeout(pendingFiles.get(file));

    pendingFiles.set(
      file,
      setTimeout(() => {
        pendingFiles.delete(file);

        try {
          held("a transcript's new lines", () => tailFile(file));
        } catch (error) {
          console.error('[peixairada] tail error', file, error);
        }
      }, 40),
    );
  }

  // The transcripts' folder, watched from when there is one (2026-11-04: a Mac whose first chat came after the boot had no watch at
  // all, and that chat's transcript was not read until a restart — a card with no words and no Resume).
  let projectsWatch = null;

  function watchProjects() {
    if (!projectsWatch && existsSync(PROJECTS_DIR)) projectsWatch = watch(PROJECTS_DIR, { recursive: true }, onFsEvent);
    return !!projectsWatch;
  }

  watchProjects();
  await scanProjects();
  await plugs;
  reading = false;
  for (const rel of early) onFsEvent('change', rel);
  setTimeout(scanTokens, 1000); // after the boot's own reading: what was written since, a slice a turn (2026-12-03)
  setTimeout(startFind, 2000); // the words of every chat (2026-12-21), on a thread of its own
  pollUsage(); // the plan's windows, polled whether or not a page is open, for the panel's graph (2026-11-29)
  keepsBoot(); // what a chat may do alone, on disk before a claude can ask
  lendGoalTools(); // …before the first claude is told what it is lent (2026-12-29)
  await adoptHolders(); // before the registry: a drawer's own process is what makes a chat's live process "mine"
  refreshMod(); // the plugin their claudes run, as this server has it (2026-12-27)
  adoptRounds(); // the loops' rounds still at work (2026-12-14): known for the board's own before the registry names their claudes
  loadRegistry();
  sweepHeads(Date.now(), true); // the checkouts' branches as they stand, judged in silence: a move from before the restart is no news

  setIndexing(false);
  if (pruneChatMarks()) saveState(); // the top priority and snoozes of chats the board no longer has (2026-11-24, round XXX)
  settleTies(); // each PR's home among the chats read (2026-12-14): before the first look at GitHub says a move
  armSnoozes(); // the nearest snooze's time; one that came while the board was down, a moment on
  // Statuses alone could wait for a chat to be opened; titles cannot — they head every card, so the whole
  // board needs them up front. Batched 40 to a GraphQL call, in the background, the recent chats' first.
  sweepPrs();
  deskSoon();
  sweepTickets();
  chat.live = true;
  chat.invitesAt = Date.now();
  chatReset(); // the chat's repo read; with none, an invitation looked for CHAT_INVITES_MS on (or as Settings › Chat opens): no gh at boot for a board with no chat

  if (awakeOn) {
    keepAwake(true).catch(error => console.error(`[peixairada] could not keep the Mac awake: ${error.message}`));
  } // the switch outlives a restart

  keepLid();
  sweepOpenPages();
  readPower();
  cpuBusy(); // the first sample: the status bar's first ask has a share to give
  pollRepos();
  every(pollRepos, REPOS_POLL_MS);
  every(reloadConfig, CONFIG_POLL_MS);
  every(lunchTick, LUNCH_TICK_MS);
  overhear.add(event => event === 'trials' && lunchTick());
  every(loopsTick, LOOPS_TICK_MS);
  every(countNow, COUNT_NOW_MS); // how many chats ask, work and are ready, while Settings › Usage counts (2026-12-24)
  every(standingTick, WAITS_TICK_MS); // …and those whose question a standing yes answers (2026-12-24)
  goalsBoot(); // the goals (2026-12-29): what waits starts, who holds one is told
  every(goalTick, GOAL_TICK_MS);
  every(keepsTick, WAITS_TICK_MS); // the chats that keep going (2026-12-27): begun, over, their repos listed
  every(waitsTick, WAITS_TICK_MS); // the chats that wait on somebody: one whose PR moved looks again (2026-12-23)
  every(watchTick, WATCH_TICK_MS); // the threads your open chats came from (2026-12-24), while Settings › Slack says so
  initFish();
  every(fishTick, FISH_TICK_MS); // who has waited on you, for the status bar's fish (2026-12-24)
  every(deskTick, DESK_TICK_MS); // the PRs place's reader: GitHub asked only as its own clock says, while a page is there
  setTimeout(loopsTick, Math.min(5000, LOOPS_TICK_MS)); // the loops' clock (2026-12-14): a run due, and one the Mac slept through
  setTimeout(lunchTick, Math.min(5000, LUNCH_TICK_MS)); // lunch's clock (2026-10-18): the morning's looks, the reminder   // a stat against the board's own record of it: a save-by-rename, a file not there yet, one made and gone between two looks

  if (VSWEB_FRESH_MS > 0) {
    setTimeout(freshenVsWeb, Math.min(90_000, VSWEB_FRESH_MS));
    every(freshenVsWeb, VSWEB_FRESH_MS);
  } // VS Code Web on the newest build, before you open it, if you do

  sweepPictures(); // the pictures of pages past their day (2026-12-24), at boot and each hour
  every(sweepPictures, 3600_000);
  wipeShares();
  lookCheckout(); // where the checkout stands, for the settings, before the first look
  every(lookApp, APP_LOOK_MS);
  watchBuild(); // an app's rebuild that outlived the restart it came with

  if (UPDATE_EVERY_MS > 0) {
    setTimeout(checkUpdate, Math.min(60_000, UPDATE_EVERY_MS));
    every(checkUpdate, UPDATE_EVERY_MS);
    setTimeout(lookPlugins, Math.min(60_000, UPDATE_EVERY_MS));
    every(lookPlugins, UPDATE_EVERY_MS);
  } // the board's own new commits (checkUpdate), and the plugins' from GitHub along with them (plugin-auto.mjs)

  for (const session of sessions.values()) if (session.alive) scanAgents(session); // the past agents of the chats with no claude: the poll's, a few at a time (pastSweep)

  // An agent gone quiet stops counting; a task past its expiry stops running. Both are only visible on a push, and
  // a chat whose last word was "monitor started" has nothing else to push.
  const poll = () => {
    if (!projectsWatch && watchProjects()) {
      scanProjects().catch(error => console.error('[peixairada] the transcripts’ folder', error));
    }

    // a live chat's file looked at: what an event never told of is read (2026-10-14) — a stat when nothing was
    for (const file of [...sessions.values()]
      .filter(session => session.alive && session.file)
      .map(session => session.file)) {
      try {
        tailFile(file);
      } catch (error) {
        console.error('[peixairada] tail error', file, error);
      }
    }

    try {
      held('findTasks', findTasks);
    } catch (error) {
      console.error('[peixairada] findTasks', error);
    }

    for (const session of sessions.values()) {
      if ([pruneTasks(session), tendWakes(session)].includes(true)) schedulePush(session); // both asked, each its own pruning

      if (session.alive) {
        scanAgents(session);
        session.agentDirAt = null;
      } else if (session.agentsRunning) {
        session.agentsRunning = 0;
        schedulePush(session);
      } // its claude is gone, and its agents with it — a stale card read "2 agents" until a restart
    }

    for (const sweep of [tallyTokens, pastSweep, sweepTasks, sweepDrawers]) held(sweep.name, sweep);
    held('sweepHeads', () => sweepHeads());
    wakeAll(); // a snooze whose time came while the Mac slept, or whose event no push told of (2026-11-24, round XXX)
    if (Date.now() - wtSweptAt > WT_SWEEP_MS) sweepWorktrees(); // the trees made for a PR since merged or closed
    held('settleTies', settleTies); // a chat ticked for good, or back from it, since: no hook says so
    held('sweepPrs', sweepPrs);
    held('sweepTickets', sweepTickets);
  };

  every(poll, REGISTRY_POLL_MS);

  every(readPower, POWER_POLL_MS); // the lid's setting and idle sleep are the system's: whoever changes them, or the charger, the marks follow

  console.log(
    `[peixairada] indexed ${sessions.size} sessions (${[...sessions.values()].filter(session => session.alive).length} alive) from ${CLAUDE_DIR} in ${Date.now() - t0}ms`,
  );

  if (existsSync(SESSIONS_DIR)) {
    let regTimer;

    watch(SESSIONS_DIR, () => {
      clearTimeout(regTimer);
      regTimer = setTimeout(loadRegistry, 100);
    });
  }

  every(loadRegistry, REGISTRY_POLL_MS);
  void readDays(); // what of today lies before the end the boot read of a chat, for Home's day (2026-12-31)
  await Promise.race([boxed, new Promise(resolve => setTimeout(resolve, BOX_WAIT_MS))]);
  booted.resolve();
  watchStalls();
}
