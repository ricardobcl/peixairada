// Alerts: a system notification, and the alert said to every page — quiet when muted or switched off.
import { execFile } from 'node:child_process';
import { IS_LINUX, IS_MAC } from '../lib/platform.mjs';
import { NOTIFY, SCRATCH_DIR } from './env.mjs';
import { driftOf } from './drift.mjs';
import { foldedIn } from './goal/engine.mjs';
import { startedByClaude } from './links.mjs';
import { namedTitle } from './looks.mjs';
import { gathers } from './gather.mjs';
import { boardUrl } from './key.mjs';
import { notify as notifyLinux } from './linux/notify.mjs';
import { statusOf, summary } from './sessions.mjs';
import { broadcast, sseClients } from './sse.mjs';
import { indexing, isRemoved, mutedChats, notificationsOn, snoozed } from './state.mjs';
import { hiddenRun } from './loops/store.mjs';
import { pickingUp } from './pickup.mjs';
import { saidForYou, takeUp } from './standing.mjs';

/** What an alert names a chat's project by: nothing for a chat in no folder (2026-12-13), as its card and header do —
 *  `no folder` is the name of a group of them, not of one. */
export const alertProject = sum => (sum.cwd === SCRATCH_DIR ? '' : sum.project);
/** A heading with its project after a dot, or alone. */
export const headed = (words, project) => (project ? `${words} · ${project}` : words);

/** `chat` is the one a press opens, on Linux. There a browser's tab that may show its own does, and nothing here: its
 *  press brings that tab to the front, where a program can only open another. */
export function nativeNotify(title, subtitle, body, chat = null) {
  if (NOTIFY !== 'native') return;

  if (IS_LINUX) {
    if (![...sseClients].some(res => res.banners)) notifyLinux(title, subtitle, body, `${boardUrl()}#${chat || ''}`);
    return;
  }

  if (!IS_MAC) return;

  execFile(
    'osascript',
    [
      '-e',
      'on run argv',
      '-e',
      'display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv) sound name "Glass"',
      '-e',
      'end run',
      '--',
      title,
      subtitle,
      body, // never an option (2026-11-06): a heading that began with -e would be a line of script
    ],
    () => {},
  );
}

/** An alert that says its own heading, posted by the server. */
export const nativeAlert = evt => nativeNotify(evt.heading, evt.title, evt.snippet, evt.sessionId);

/** What an alert of this chat says of itself (2026-11-02): off for every chat (the cog), or this chat muted — or snoozed
 *  (2026-11-24, round XXX): what does not wake it calls you on nothing. A goal's main chat muted mutes its parts. */
export function hushOf(session) {
  const muted = !!mutedChats[session.id] || !!mutedChats[foldedIn(session.id)?.chat];
  const asleep = !!snoozed[session.id];

  return { quiet: !notificationsOn || muted || asleep, muted, ...(asleep && { snoozed: true }) };
}

export function queueNotify(session, kind) {
  if (indexing || session.silent || isRemoved(session) || hiddenRun(session.id)) return; // the boot's scan, or a chat being re-read (indexFile): nothing in it is news; one deleted from the board, or a loop's run off the list, calls nobody
  if (session.forkAt && String(session.lastActivity || '') < session.forkAt) return; // a branch's copied past, however its lines come in (2026-10-31)
  (session.pendingNotify ||= new Set()).add(kind); // one of each kind (2026-10-14): a branch's move and a reply in one window were one alert, the other lost — and a move is said once
  clearTimeout(session.notifyTimer);
  // Debounce: the thinking block and the text block of one reply land as separate lines.
  session.notifyTimer = setTimeout(() => fireNotify(session), 400);
}

function fireNotify(session) {
  const kinds = session.pendingNotify;

  session.pendingNotify = null;
  for (const kind of kinds || []) alertOf(session, kind);
}

// what a dialog wants, where the transcript has its input alone or nothing of it: in the page's words (askWords)
const WANTS = { ExitPlanMode: 'Wants its plan approved', 'permission prompt': 'Wants your permission' };

const askedOf = ask =>
  WANTS[ask?.tool] ||
  ask?.text ||
  WANTS[ask?.waitingFor] ||
  (ask?.waitingFor ? `Waiting on you: ${ask.waitingFor}` : 'Waiting for your input');

function alertOf(session, kind) {
  if (kind === 'needs-input' && statusOf(session) !== 'needs-input') return; // answered within the debounce: nothing to say
  if (kind === 'drift') return driftNotify(session);
  if (kind === 'agent-failed') return agentFailNotify(session);
  const forYou = kind === 'reply' && takeUp(session); // a standing yes answers it (2026-12-24)
  const sum = summary(session);

  const yes = kind === 'reply' && !!sum.foot?.ask; // it ends on a question a yes answers: the banner has one, under that question

  const evt = {
    kind,
    sessionId: session.id,
    project: alertProject(sum),
    title: namedTitle(sum),
    name: session.live?.name || null,
    cwd: session.cwd,
    snippet: kind !== 'reply' ? askedOf(sum.ask) : yes ? sum.closing : sum.lastReply,
    ts: new Date().toISOString(),
    ...(yes && { yes }),
    ...hushOf(session),
    ...((forYou || (kind === 'reply' && saidForYou(session) && !sum.closing)) && { quiet: true }), // …nor does what came of one
    ...(kind === 'reply' && pickingUp(session) && { quiet: true }), // cut off, and about to go on by itself (2026-12-24)
    ...(kind === 'reply' && startedByClaude(session.id) && { quiet: true }), // the chat that started it hears it; its question is still yours
    // …as a goal's main chat hears its parts' (2026-12-29), but for one that stopped short: that is yours to go on with
    ...(kind === 'reply' && !sum.closing && !sum.stopped && foldedIn(session.id) && { quiet: true }),
  };

  // it only reports: said with the others of its quarter of an hour, if you have them gathered (2026-12-24)
  const reports = kind === 'reply' && !evt.quiet && (!sum.closing || !!sum.closingAt) && !sum.stopped;

  if (reports && gathers(session, { name: evt.title, project: evt.project, snippet: evt.snippet }, nativeAlert)) {
    evt.quiet = true;
  }

  broadcast('alert', evt);

  if (!evt.quiet) {
    nativeNotify(
      headed(kind === 'reply' ? 'Claude replied' : 'Claude is asking you', alertProject(sum)),
      namedTitle(sum),
      evt.snippet || '',
      session.id,
    );
  }
}

/** The branch moved under a chat at work (2026-10-13): said with a heading of its own, as a PR's turn is. */
function driftNotify(session) {
  const drift = driftOf(session);

  if (!drift) return; // gone, or said you know, within the debounce

  const sum = summary(session);
  const heading = headed('Branch moved', alertProject(sum));
  const peerCount = (session.peers || []).length;

  const snippet = `${drift.to} now · was ${drift.from}${peerCount ? ` — ${peerCount} other chat${peerCount === 1 ? ' runs' : 's run'} in this checkout` : ''}`;

  const evt = {
    kind: 'drift',
    sessionId: session.id,
    project: alertProject(sum),
    title: namedTitle(sum),
    heading,
    name: session.live?.name || null,
    cwd: session.cwd,
    snippet,
    ts: new Date().toISOString(),
    ...hushOf(session),
  };

  broadcast('alert', evt);
  if (!evt.quiet) nativeNotify(heading, namedTitle(sum), snippet, session.id);
}

/** A goal reached (2026-12-29): every part of it is over, said once, by the chat that holds it. */
export function goalNotify(session, aim, parts) {
  const sum = summary(session);
  const heading = headed('Goal reached', alertProject(sum));
  const snippet = parts === 1 ? 'Its one part is done' : `All ${parts} parts are done`;

  const evt = {
    kind: 'goal',
    sessionId: session.id,
    project: alertProject(sum),
    title: aim,
    heading,
    name: session.live?.name || null,
    cwd: session.cwd,
    snippet,
    ts: new Date().toISOString(),
    ...hushOf(session),
  };

  broadcast('alert', evt);
  if (!evt.quiet) nativeNotify(heading, aim, snippet);
}

/** An agent of a chat's failed (2026-11-02): said with a heading of its own, as a moved branch is. */
function agentFailNotify(session) {
  const failure = session.agentFail;

  if (!failure) return;
  session.agentFail = null;

  const sum = summary(session);
  const heading = headed('An agent failed', alertProject(sum));
  const text = failure.why ? `${failure.what}: ${failure.why}` : failure.what;

  const evt = {
    kind: 'agent-failed',
    sessionId: session.id,
    project: alertProject(sum),
    title: namedTitle(sum),
    heading,
    name: session.live?.name || null,
    cwd: session.cwd,
    snippet: text,
    ts: new Date().toISOString(),
    ...hushOf(session),
  };

  broadcast('alert', evt);
  if (!evt.quiet) nativeNotify(heading, namedTitle(sum), text, session.id);
}
