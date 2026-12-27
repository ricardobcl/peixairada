// Terminals: a real claude in a PTY, held by a process of its own (lib/termhold.mjs) — the drawers the
// board holds, and what the pages are told of them.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT, STATE_FILE } from '../env.mjs';
import { askStarts, SOCK_PATH_MAX, squash } from '../../lib/platform.mjs';
import { binKnob, claudeBin } from '../bins.mjs';
import { kubeGated } from '../keep/kube.mjs';
import { nodePty } from '../pty.mjs';
import { pidAlive } from '../registry.mjs';

// Chatting from the board means running Claude Code itself, not re-implementing its UI: the process
// is the CLI in a pseudo-terminal, the page shows it through xterm.js, and every feature the TUI has
// comes along — permission prompts, questions, plan mode, slash commands. It registers in
// ~/.claude/sessions like any Terminal.app run (entrypoint "cli") and writes the same transcript,
// so the watcher tracks it with no special casing; the rendered chat above the drawer is the reading
// view and the terminal is where you type.
//
// The PTY does not live here. Each drawer is a holder (lib/termhold.mjs), a small process spawned detached
// that owns the PTY and the exact screen (a headless xterm) and listens on a Unix socket under TERMS_DIR;
// this server connects to it and proxies pages to it. So a server restart — `scripts/launchd.sh restart`,
// a crash — leaves every chat running, and on boot the server adopts the holders it finds. Until
// 2026-09-20 the PTY was in-process and every restart ended every drawer, this project's own included.
// A resumed chat keeps its session id; a new one is matched to its session by pid when it registers —
// the holder reports the PTY's pid, and is told the id back so an adoption after a restart knows it too.
export const TERMS_DIR = process.env.TERMS_DIR || join(dirname(STATE_FILE), 'terms');
export const HOLDER = join(ROOT, 'lib', 'termhold.mjs');
export const TERM_LINGER_MS = Number(process.env.TERM_LINGER_MS || 5 * 60_000); // an exited holder keeps its last screen this long (the holder's own timer; this one forgets it here)
export const UNDO_CLOSE_MS = Number(process.env.UNDO_CLOSE_MS ?? 10_000); // a zsh closed from its tab is held this long for its Undo (2026-12-14); 0 ends it at once
export const HOLDER_START_MS = 15_000;
export const SOCK_MAX = SOCK_PATH_MAX;
export const terms = new Map(); // id -> { id, sessionId, cwd, pid, holderPid, resume, startedAt, exited, cols, rows, sock, clients, snapQ, lastSnap }
export const termsAvailable = () => !!nodePty && existsSync(HOLDER);

/** Whether a terminal is up: not exited, nor closed and held for its Undo (`closing`, 2026-12-14). */
export const termUp = term => term.exited === null && !term.closing;

/** The chat's drawer (`shell` false) or its zsh (true) — a live one over an exited or closing one still in `terms`. The
 *  same rule as termIndex, for one chat. An editor's tab (`editor`, 2026-10-21) is a shell's kind, and never its zsh;
 *  nor is a run's (`run`, 2026-12-20). */
function drawerOf(session, shell) {
  let hit = null;

  for (const term of terms.values()) {
    if (
      term.sessionId === session.id &&
      !!term.shell === shell &&
      !term.editor &&
      !term.run &&
      (!hit || (!termUp(hit) && termUp(term)))
    ) {
      hit = term;
    }
  }

  return hit;
}

export const termOf = session => drawerOf(session, false);
export const shellOf = session => drawerOf(session, true);
/** Every zsh of the chat (2026-10-13: ⌘T opens another) and its editors' (vim), the exited ones still lingering too,
 *  oldest first — each its tab. */
const byStart = (left, right) => String(left.startedAt).localeCompare(String(right.startedAt));

export const shellsOf = session =>
  [...terms.values()].filter(term => term.sessionId === session.id && term.shell).sort(byStart);
export const NO_TERMS = Object.freeze({ term: null, shell: null, shells: [] });

/** Every chat's drawer and zsh in one pass, by the same rule — for the summaries of the whole board, which asked
 *  termOf and shellOf per chat, each a walk over every terminal (322 chats × 75 terminals × 2 per snapshot, 2026-09-27). */
export function termIndex() {
  const bySession = new Map();

  for (const term of terms.values()) {
    if (!term.sessionId) continue;
    let entry = bySession.get(term.sessionId);

    if (!entry) bySession.set(term.sessionId, (entry = { term: null, shell: null, shells: [] }));
    const kind = term.shell ? 'shell' : 'term';

    if (!term.editor && !term.run && (!entry[kind] || (!termUp(entry[kind]) && termUp(term)))) entry[kind] = term;
    if (term.shell) entry.shells.push(term);
  }

  for (const entry of bySession.values()) entry.shells.sort(byStart);
  return bySession;
}

/** A claude up that no chat has heard of yet: it asks before it registers (whether you trust the folder, a login). */
export const unbornTerms = () =>
  [...terms.values()].filter(
    term => !term.sessionId && !term.shell && !term.editor && !term.run && term.exited === null,
  );

export function termSummary(term) {
  return term
    ? {
        id: term.id,
        sessionId: term.sessionId,
        cwd: term.cwd,
        pid: term.pid,
        holderPid: term.holderPid,
        resume: term.resume,
        shell: !!term.shell,
        editor: term.editor || null,
        run: term.run?.title ?? null, // a run's title, never its command
        ran: term.run ? (term.ran ?? null) : null,
        task: term.task || null,
        startedAt: term.startedAt,
        exited: term.untold ? null : term.exited, // not before its last words are in (termExited)
        why: term.why ?? null, // what a claude that failed as it started had printed
        closing: term.closing || null,
        cols: term.cols,
        rows: term.rows,
        clients: term.clients.size,
        connected: !!(term.sock && !term.sock.destroyed),
        lastSnapshotChars: term.lastSnap,
        inChat: !!term.inChat, // its claude draws Slack in the chat (slack/inchat.mjs)
        ungated: !!term.task && !term.gate && kubeGated(), // a launcher that starts claude without the board's gate (launcherTakes), which has something to ask about
      }
    : null;
}

// The server's own environment minus anything that says "you are inside a Claude session" — under
// `npm start` from a Claude shell that is exactly what it says, and the CLI refuses to nest. Only the nesting markers
// go: CLAUDECODE and CLAUDE_CODE_*. CLAUDE_DIR is this project's own (a fixture in tests — the fake claude reads it)
// and CLAUDE_BIN the override the server already resolved; neither means anything to the CLI.
export const cleanEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^CLAUDECODE$|^CLAUDE_CODE_/.test(name)));

export function termEnv() {
  const env = cleanEnv();

  // PEIXAIRADA_DRAWER tells a script that its shell is a drawer (launchd.sh and build.sh check it): which one, in a
  // drawer, for the plugin of its claude (slack/inchat.mjs).
  return {
    ...env,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    LANG: env.LANG || 'en_US.UTF-8',
    PEIXAIRADA_DRAWER: '1',
  };
}

// …and minus the board's own configuration, for what you work in — a drawer, a zsh tab, VS Code Web's terminals (2026-10-14):
// PORT is the agent's 7331 or the app's, and a `rails s`, `next dev` or `process.env.PORT || 3000` run there took the
// board's port; HOST, NOTIFY, STATE_FILE, the clocks and the <NAME>_BIN overrides are this server's alone. Every name it
// reads off its environment goes but CLAUDE_DIR and CLAUDE_CONFIG_DIR (Claude Code's own; see above), the ones that are the
// system's or a tool's too (PATH, XDG_*, VSCODE_CLI_DATA_DIR, JIRA_API_TOKEN) and the holder's TERM_LINGER_MS, which the
// holder keeps from its PTY. A knob added to the server joins the list: board-env.test fails one that does not
// (2026-12-01, the review — the drawer's own test caught only what the test server sets).
export const BOARD_ENV = new Set([
  'OPEN_BIN',
  'SLACK_LOOK_MS',
  'SLACK_WATCH_MS',
  'MOD_PROOF_MS',
  'WT_ASK_MS',
  'PS_BIN',
  'FLOCK_BIN',
  'SYSTEMCTL_BIN',
  'BWRAP_BIN',
  'PASTA_BIN',
  'UNDO_CLOSE_MS',
  'PORT',
  'HOST',
  'NOTIFY',
  'USAGE',
  'TRIALS',
  'STATE_FILE',
  'CONFIG_FILE',
  'TERMS_DIR',
  'SCRATCH_DIR',
  'ORG',
  'ORG_DIR',
  'APP_DIRS',
  'FONT_DIRS',
  'DOWNLOADS_DIR',
  'BOARD_APP',
  'AWAKE_ADMIN',
  'MAX_ENTRIES',
  'TAIL_BYTES',
  'OPEN_BYTES',
  'HEAD_BYTES',
  'CHANGES_MAX',
  'PATHS_LIST_MS',
  'PATHS_WAIT_MS',
  'JIRA_TOKEN_FILE',
  'JIRA_CONFIG_FILE',
  'UPDATE_DIR',
  'VSWEB_PORT',
  'VSWEB_UPDATE_URL',
  'CLAUDE_JSON',
  'KEY_MODE',
  'AGENT_STALE_MS',
  'AGENT_WORDS_MS',
  'CLONE_MS',
  'CONFIG_POLL_MS',
  'POWER_POLL_MS',
  'DRAWER_IDLE_MS',
  'MONITOR_MS',
  'PR_TTL_MS',
  'PR_WATCH_MS',
  'PR_MERGE_ASK_MS',
  'DESK_MS',
  'FISH_WAITED_MS',
  'FISH_TICK_MS',
  'WAITS_TICK_MS',
  'HEAVY_TOKENS',
  'GATHER_MS',
  'COUNT_NOW_MS',
  'SAVE_AGAIN_MS',
  'PICKUP_HOST',
  'PICKUP_HOLD_MS',
  'PICKUP_ASK_MS',
  'WAIT_SETTLE_MS',
  'WAIT_OWN_MS',
  'KEEP_REPO_MS',
  'KEEP_GRACE_MS',
  'WAIT_TAKEN_MS',
  'REGISTRY_POLL_MS',
  'SHARE_MS',
  'TASK_GRACE_MS',
  'TASK_ASK_MAX_MS',
  'SEA_REST_MS',
  'RELOAD_IDLE_MS',
  'OUTBOX_MINUTE_MS',
  'STANDING_HEARD_MS',
  'TYPE_GAP_MS',
  'TASK_MAX_MS',
  'TICKET_TTL_MS',
  'UPDATE_EVERY_MS',
  'UPDATE_QUIET_MS',
  'TRYOUT_MS',
  'APP_LOOK_MS',
  'VSWEB_FRESH_MS',
  'WT_SWEEP_MS',
  'UPDATE_RESTART_BIN',
  'UPDATE_BUILD_BIN',
  'EARLY_SETTLE_MS',
  'PEIX_TEST_PARENT',
  'GITHUB_API',
  'CHAT_FAST_MS',
  'CHAT_SLOW_MS',
  'CHAT_GAP_MS',
  'CHAT_INVITES_MS',
  'PASTE_HOLD_MS',
  'LUNCH_TICK_MS',
  'INSTAGRAM_BIN',
  'READER_BIN',
  'VIM_BIN',
  'DISCLAIM',
  'DB_FILE',
  'USAGE_POLL_MS',
  'UPDATE_CHANNEL',
  'HABITS_MS',
  'AGENT_PAST_DAYS',
  'PAST_PER_POLL',
  'AGENT_DIGEST_MS',
  'PR_CONFIRM_MS',
  'WAKE_GRACE_MS',
  'WAKE_OFF_MS',
  'CHAT_PICS_AGAIN_MS',
  'PIC_KEEP_MAX',
  'GITHUB_UPLOADS',
  'PTY_HELPER',
  'LOOPS_TICK_MS',
  ...['GOAL_TICK_MS', 'GOAL_SETTLE_MS', 'GOAL_STUCK_MS', 'GOAL_PR_MS', 'GOAL_LOOK_MS', 'GOAL_TRUST_MS'],
  'LOOP_TIMEOUT_MS',
  'LOOP_BIN',
  'LOOP_BOX',
  'LOOP_ROUND_MS',
  'LOOP_AGAIN_MS',
  'LOOP_AT_ONCE',
  'LOOP_LIST_MS',
  'LOOP_PR_MS',
  'LOOP_SETTLE_MS',
  'AWAY_MS',
  'GOAT_API',
  'GOAT_EVERY_MS',
  'GOAT_RETRY_MS',
  'PLUGIN_START_MS',
  'PLUGIN_BEAT_MS',
  'PLUGIN_ROUTE_MS',
  'PLUGIN_WATCH_MS',
  'PLUGIN_AUTO_MS',
  'PLUGIN_RETRY_MS',
  'PLUGIN_GITHUB',
  'PLUGIN_SHELL_BIN',
  'PLUGIN_SHELL_MS',
  'POWER_SUPPLY_DIR',
  'BOARD_OS',
  'PEIXAIRADA_UNIT',
  'SYSTEMD_EXEC_PID',
  ...[
    'claude',
    'gh',
    'git',
    'task',
    'code',
    'npm',
    'brew',
    'caffeinate',
    'pmset',
    'lsregister',
    'lsof',
    'ps',
    'osascript',
    'cc',
    'ioreg',
    'zsh',
    'xdg-open',
    'zenity',
    'busctl',
    'gsettings',
    'secret-tool',
    'systemd-inhibit',
    'systemd-run',
    'gnome-session-inhibit',
  ].map(binKnob),
]); // findBin's

export const drawerEnv = () => Object.fromEntries(Object.entries(termEnv()).filter(([name]) => !BOARD_ENV.has(name)));

// Take a chat over from wherever it runs — iTerm, VS Code: end that claude, then resume the chat here.
// Nothing respawns a CLI process, and VS Code's extension does not respawn its own either (see inVsCode),
// so the transcript has one writer again the moment it is gone. SIGTERM first, which is what closing the
// terminal amounts to (claude exits and drops its registry entry); SIGKILL if it is still there after
// 5 s. Whatever Claude was mid-way through is lost, and the page says so before the click. The caller
// re-reads the registry afterwards; this only ends the process.
const TAKEOVER_WAIT_MS = 10_000;

/** Whether `pid` is still the process the registry entry was written by: the entry's procStart is the process's start
 *  as this system gives it (askStarts). A dead claude's file lingers until claude's housekeeping, and
 *  its pid can be handed to any other process of yours meanwhile — Done and Take over signalled it, an editor say
 *  (2026-10-03). Asked afresh, never the liveness's kept verdict: a signal follows. An entry without a procStart (an
 *  older claude) is taken at its word. Null when ps gave no answer: no signal goes on that, and it has not ended. */
function sameProcess({ pid, procStart }) {
  if (!procStart) return true;
  const starts = askStarts([pid]);

  return starts && starts.get(Number(pid)) === squash(procStart);
}

/** A background session's job (2026-11-04): what `claude attach` and `claude stop` take, as the registry names it. */
export const jobOf = entry => (entry?.kind === 'bg' && /^[0-9a-f]{8}$/.test(entry.jobId || '') ? entry.jobId : null);

export function endClaude(entry) {
  const { pid } = entry;

  return new Promise(resolve => {
    // a pid as a registry file could hold it (2026-11-27, an outside audit's note): -1 signals every process of yours, 0
    // this server's group — never one that is not a process's own
    if (!Number.isInteger(pid) || pid <= 1) return resolve({ code: 400, error: `${pid} is no process's id` });

    const same = sameProcess(entry);

    if (!same) {
      return resolve({
        code: 409,
        error:
          same === null
            ? `the Mac did not say whether pid ${pid} is still that claude — try again`
            : `pid ${pid} is no longer that claude — its registry file outlived it`,
      });
    }

    // A background session is the daemon's (2026-11-04): one SIGTERMed reads *crashed*, and the daemon may start it again
    // (measured: 11 s later, one run in two). Its own stop keeps the conversation, and the wait below still holds.
    const job = jobOf(entry);
    const bin = job && claudeBin();

    if (bin) {
      execFile(bin, ['stop', job], { env: drawerEnv(), timeout: 15_000 }, err => {
        if (err) console.error(`[peixairada] claude stop ${job}: ${err.message}`);
      });
    }
    // gone between the look and the signal (2026-11-06) — a drawer's claude ends with its holder, which the delete ends
    // first — is ended: what was asked
    else {
      try {
        process.kill(pid, 'SIGTERM');
      } catch (error) {
        return resolve(
          error.code === 'ESRCH' ? { ok: true } : { code: 500, error: `could not signal pid ${pid}: ${error.message}` },
        );
      }
    }

    const t0 = Date.now();
    let hard = false;

    const tick = () => {
      if (!pidAlive(pid)) return resolve({ ok: true });
      if (Date.now() - t0 > TAKEOVER_WAIT_MS) return resolve({ code: 504, error: `pid ${pid} is still running` });

      if (!hard && Date.now() - t0 > 5000) {
        hard = true;
        const still = sameProcess(entry);

        if (still === false) return resolve({ ok: true }); // it ended, and the pid is another's now: not that one

        try {
          if (still) process.kill(pid, 'SIGKILL');
        } catch {
          // it ended meanwhile: the next look sees it gone
        }
      }

      setTimeout(tick, 200);
    };

    setTimeout(tick, 200);
  });
}
