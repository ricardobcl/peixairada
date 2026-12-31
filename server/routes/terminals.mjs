// Routes: drawers — a zsh, what a new chat can start with, a new chat, attach, resume, branch, take over, end.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { SCRATCH_DIR } from '../env.mjs';
import { cloneRepo, rootFolders } from '../folders.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { boardKey } from '../key.mjs';
import { addLink, agentText, placeholder } from '../links.mjs';
import { loadRegistry } from '../registry.mjs';
import { homeOf, summary } from '../sessions.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import { boardConfig, tildePath } from '../setup.mjs';
import { putBackOnBoard, removedMarks, removeHolds, removing, sessions } from '../state.mjs';
import { AGENT_NAME, agentsFor } from '../agents/library.mjs';
import { agentLog } from '../agents/log.mjs';
import { claudeTrusts, launchersFor, launcherWhy, taskfileOf } from '../terminals/launchers.mjs';
import { killTerm, spawnOnce, spawnTerm, whyNotHere } from '../terminals/spawn.mjs';
import {
  endClaude,
  jobOf,
  shellOf,
  termOf,
  terms,
  TERMS_DIR,
  termsAvailable,
  termSummary,
  termUp,
  UNDO_CLOSE_MS,
} from '../terminals/terms.mjs';

const PAGE_SAYS = ['error', 'rejection', 'drawer', 'ask', 'plugin', 'find'];

/** The page's own words, for one line of the log: no key, no control or format character, `max` long at most. */
function pageWords(value, max) {
  let text = typeof value === 'string' ? value : '';

  if (boardKey) text = text.replaceAll(boardKey, '…');

  text = text
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/(key|tkn|ticket)=[^\s&#'"]*/gi, '$1 …')
    .trim();

  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** A terminal changed, told: its own event, and its chat's summary. */
function termTold(term) {
  broadcast('terminal', termSummary(term));
  const session = term.sessionId && sessions.get(term.sessionId);

  if (session) schedulePush(session);
}

const RUN_MAX = 8000; // a run's command, in characters
const RUN_TITLE_MAX = 60;

/** A run's command as given, its words alone: a tab and a newline kept, every other control character gone. */
const runWords = text =>
  String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
    .trim();

/** ⌥⌘T and ⌘T: a zsh in the chat's folder; a plugin's run in a tab of its own. */
export async function shellRoute(req, res, url, path) {
  let match;

  // ⌥⌘T: a zsh in the chat's folder, in the pane's zsh tab — a holder like the claude one (`zsh -l -i` in the PTY),
  // alive until `exit` or a DELETE. The inline "new tab in iTerm" (2026-09-20): the chat's zsh, started once and
  // answered with ever after — and `fresh` (⌘T, 2026-10-13) another one beside it, every time: a second zsh harms
  // nothing, so it is not one spawn at a time as the first is.
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/shell$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });

    const body = await jsonBody(req);

    const spec = {
      cwd: homeOf(session),
      sessionId: session.id,
      cols: body.cols,
      rows: body.rows,
      shell: true,
    };

    // the in-app editor's vim (2026-10-21): in the chat's folder, or `dir` — a worktree of its PR's branch —, one start
    // per folder at a time; the page shows one it has before asking for another
    if (body.vim === true) {
      if (typeof body.dir === 'string' && body.dir) {
        if (!isAbsolute(body.dir)) return json(res, 400, { error: 'dir must be an absolute path' });
        spec.cwd = body.dir;
      }

      const spawned = await spawnOnce(`${session.id}:vim:${spec.cwd}`, () => spawnTerm({ ...spec, editor: 'vim' }));

      return json(res, spawned.code, spawned);
    }

    // a plugin's run (runInTab, 2026-12-20): its command in a tab of its own, through the shell a drawer's claude goes
    // through (lib/termhold.mjs RUN_SH) — the one running with that title and command shown, never a second beside it
    if (body.run !== undefined) {
      const command = typeof body.run === 'string' ? runWords(body.run) : '';
      const title = (typeof body.title === 'string' ? runWords(body.title).replace(/\s+/g, ' ') : '') || 'run';

      if (!command) return json(res, 400, { error: 'run: a command to run' });
      if (command.length > RUN_MAX) return json(res, 413, { error: `run: a command of ${RUN_MAX} characters at most` });

      const run = { command, title: title.slice(0, RUN_TITLE_MAX) };

      const have = [...terms.values()].find(
        term =>
          term.sessionId === session.id &&
          termUp(term) &&
          term.ran == null &&
          term.run?.command === run.command &&
          term.run.title === run.title,
      );

      if (have) return json(res, 200, { terminal: termSummary(have), again: true });

      const spawned = await spawnOnce(`${session.id}:run:${run.title}:${run.command}`, () =>
        spawnTerm({ ...spec, run }),
      );

      return json(res, spawned.code, spawned);
    }

    if (body.fresh === true) {
      const spawned = await spawnTerm(spec);

      return json(res, spawned.code, spawned);
    }

    const have = shellOf(session);

    if (have && termUp(have)) return json(res, 200, { terminal: termSummary(have) });
    const result = await spawnOnce(`${session.id}:shell`, () => spawnTerm(spec));

    return json(res, result.code, result);
  }

  return NEXT;
}

/** What a new chat can start with: the drawers, a folder's launchers and agents, the roots' folders, a clone. */
export async function startRoutes(req, res, url, path) {
  if (req.method === 'GET' && path === '/api/terminals') {
    return json(res, 200, {
      terminals: [...terms.values()].map(termSummary),
      available: termsAvailable(),
      dir: TERMS_DIR,
    });
  }

  if (req.method === 'GET' && path === '/api/launchers') {
    // the folder's Taskfile tasks that launch claude, if any (see launchersFor)
    const cwd = url.searchParams.get('cwd') || '';

    if (!cwd.startsWith('/')) return json(res, 400, { error: 'cwd must be an absolute path' });
    return json(res, 200, {
      cwd,
      launchers: await launchersFor(cwd),
      untrusted: !!taskfileOf(cwd) && !claudeTrusts(cwd),
    }); // a Taskfile left unasked (2026-10-16)
  }

  if (req.method === 'GET' && path === '/api/agents') {
    // who a new chat there can start as (agentsFor), and whether its Taskfile starts it instead
    const cwd = url.searchParams.get('cwd') || '';

    if (!cwd.startsWith('/')) return json(res, 400, { error: 'cwd must be an absolute path' });
    return json(res, 200, { cwd, ...agentsFor(cwd), launchers: (await launchersFor(cwd)).length });
  }

  if (req.method === 'GET' && path === '/api/folders') {
    return json(res, 200, { roots: boardConfig().roots, folders: rootFolders() });
  }

  if (req.method === 'POST' && path === '/api/clone') {
    // a repo of a root's org, cloned into that root — then the page starts a chat in it
    const body = await jsonBody(req);

    return cloneRepo(
      typeof body.name === 'string' ? body.name.trim() : '',
      typeof body.root === 'string' ? body.root : null,
      result =>
        result.error
          ? json(res, result.code, { error: result.error })
          : json(res, result.code, { cwd: result.cwd, cloned: result.cloned }),
    );
  }

  return NEXT;
}

/** Drawers: a new chat, attach or resume, branch, take over, end. */
export async function terminalRoutes(req, res, url, path) {
  let match;

  if (req.method === 'POST' && path === '/api/terminals') {
    // a new chat in a folder — `claude`, or `task <name>` when the folder launches it so
    const body = await jsonBody(req);

    const cwd = typeof body.cwd === 'string' ? body.cwd : null;
    const task = typeof body.task === 'string' && body.task ? body.task : null;

    const notLaunched = task && (await launcherWhy(cwd, task));

    if (notLaunched) return json(res, 400, { error: notLaunched });

    // a merge (2026-10-31): the handoff you read and started as the new chat's first prompt, under an id the board picks,
    // so the chats it came from are tied to it at once (addLink)
    const prompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt : null;

    const from = Array.isArray(body.from)
      ? [...new Set(body.from.filter(id => typeof id === 'string' && sessions.has(id)))]
      : [];

    if ((prompt || from.length) && task) return json(res, 400, { error: 'a launcher takes no first prompt' });
    // `agent` (2026-11-06): one of the folder's (agentsFor), or '' for none over its settings' own; a folder not there yet
    // is spawnTerm's to answer (a clone), and the ask after it is checked — but the no-folder chats' own, which spawnTerm
    // makes, is checked at once: yours, the plugins', Claude Code's
    const agent = typeof body.agent === 'string' ? body.agent : null;

    if (agent !== null && task) {
      return json(res, 400, { error: `a launcher takes no agent — task ${task} starts claude its own way` });
    }

    if (
      agent &&
      (!AGENT_NAME.test(agent) ||
        (cwd && (existsSync(cwd) || cwd === SCRATCH_DIR) && !agentsFor(cwd).agents.some(known => known.name === agent)))
    ) {
      return json(res, 400, { error: `no agent named ${agent} for a chat in ${cwd ? tildePath(cwd) : 'no folder'}` });
    }

    if (!prompt && !from.length) {
      const spawned = await spawnTerm({ cwd, cols: body.cols, rows: body.rows, task, agent });

      return json(res, spawned.code, spawned);
    }

    const newId = randomUUID();

    placeholder(newId, cwd);
    const of = from.find(id => cwd === (sessions.get(id).live?.cwd || sessions.get(id).cwd)) || null; // whose folder it is
    const result = await spawnTerm({ cwd, cols: body.cols, rows: body.rows, prompt, newId, agent, of });

    if (result.code !== 201) {
      sessions.delete(newId);
      return json(res, result.code, result);
    }

    if ('back' in result) sessions.get(newId).cwd = result.back.cwd;
    for (const id of from) addLink('merge', id, newId);
    return json(res, result.code, { ...result, sessionId: newId });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/terminal$/))) {
    // attach to, or resume, this chat
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });

    // `prompt` (2026-10-31, Send to…): the words go in as the resumed claude's first prompt — `prompted` says they did;
    // a drawer already there, or a resume another ask started, has not had them, and the page types them in instead
    const body = await jsonBody(req);
    const prompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt : null;

    if (removedMarks[session.id] && (!removing.has(session.id) || removeHolds.has(session.id))) putBackOnBoard(session); // resumed from where ⌥⌘K found it (2026-11-04)
    const have = termOf(session);

    if (have && have.exited === null) return json(res, 200, { terminal: termSummary(have), prompted: false });
    // In the background (2026-11-04): attached, not a second claude — the one running, in this drawer
    const job = session.alive && session.live?.pid && jobOf(session.live);

    if (job) {
      const spawned = await spawnOnce(`${session.id}:claude`, () =>
        spawnTerm({
          cwd: session.live.cwd || session.cwd,
          sessionId: session.id,
          attach: job,
          claudePid: session.live.pid,
          cols: body.cols,
          rows: body.rows,
        }),
      );

      return json(res, spawned.code, { ...spawned, prompted: false });
    }

    // Live elsewhere: same rule as replies — a second claude on one transcript is how it gets mangled.
    if (!session.alive && !session.file) {
      return json(res, 409, { error: 'nothing in it to resume: its claude ended before a first word' });
    } // claude would say so and exit, on a drawer nobody sees (2026-11-04)

    if (session.alive) {
      return json(res, 409, {
        error: `this chat is live in ${session.live?.entrypoint === 'claude-vscode' ? 'VS Code' : 'another terminal'} — take it over, or continue it there`,
      });
    }

    let mine = false;

    const result = await spawnOnce(`${session.id}:claude`, async () => {
      mine = true;
      return spawnTerm({
        cwd: homeOf(session),
        sessionId: session.id,
        cols: body.cols,
        rows: body.rows,
        prompt,
      });
    });

    return json(res, result.code, { ...result, prompted: !!prompt && mine && result.code === 201 });
  }

  // Branch from here (2026-10-31): a copy of the chat in a drawer of its own — `claude --resume <id> --fork-session
  // --session-id <new>`, the new id the board's, so the tie holds before Claude Code writes the copy. The chat itself is
  // read, not written to: a chat live anywhere, even elsewhere, can be branched.
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/branch$/))) {
    const session = sessions.get(match[1]);
    const body = await jsonBody(req);

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (!session.file) return json(res, 409, { error: 'nothing in it to branch yet' });

    const cwd = homeOf(session);
    const newId = randomUUID();

    placeholder(newId, cwd, session.id);
    const result = await spawnTerm({ cwd, fork: session.id, newId, cols: body.cols, rows: body.rows });

    if (result.code !== 201) {
      sessions.delete(newId);
      return json(res, result.code, result);
    }

    if ('back' in result) sessions.get(newId).cwd = result.back.cwd;
    addLink('branch', session.id, newId);
    return json(res, result.code, { ...result, sessionId: newId });
  }

  // An agent that has ended, made a chat (2026-12-22): a new one in its chat's folder, tied to it, its first prompt what
  // the agent was asked and what it reported, read from its transcript here. `asked`, the page's short words for it.
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/agents\/([\w-]+)\/chat$/))) {
    const session = sessions.get(match[1]);
    const log = session && (await agentLog(session, match[2]));
    const body = await jsonBody(req);

    if (!log) return json(res, 404, { error: 'no such agent' });

    const cwd = homeOf(session);
    const newId = randomUUID();

    const prompt = agentText({
      title: summary(session).title,
      asked: typeof body.asked === 'string' ? body.asked.slice(0, 200).trim() : '',
      prompt: log.prompt,
      report: log.report || (log.told.length ? log.told.map(({ text }) => text).join('\n\n') : log.said),
      file: tildePath(log.file),
    });

    placeholder(newId, cwd);
    const result = await spawnTerm({ cwd, cols: body.cols, rows: body.rows, prompt, newId });

    if (result.code !== 201) {
      sessions.delete(newId);
      return json(res, result.code, result);
    }

    addLink('agent', session.id, newId);
    return json(res, result.code, { ...result, sessionId: newId });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/takeover$/))) {
    // end every claude it is live in elsewhere, resume it here
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);
    const have = termOf(session);

    if (have && have.exited === null) {
      // Already here: this ends the others — VS Code's, when the chat was opened there again after a take-over.
      const others = session.rivals;

      for (const rival of others) {
        const result = await endClaude(rival);

        if (!result.ok) return json(res, result.code, { error: result.error });
        if (rival.status === 'busy') session.cutAt = Date.now();
      }

      loadRegistry();
      return json(res, 200, { terminal: termSummary(have), ended: others.map(rival => rival.pid) });
    }

    if (!session.alive || !session.live?.pid) {
      return json(res, 409, { error: 'not live anywhere — open a terminal on it instead' });
    }

    const cwd = session.live.cwd || session.cwd; // before the registry entry goes
    const why = whyNotHere(cwd, session); // before it is ended: what cannot start here would take its place

    if (why) return json(res, why.code, why);

    for (const entry of [session.live, ...session.rivals]) {
      const result = await endClaude(entry);

      if (!result.ok) return json(res, result.code, { error: result.error });
    }

    loadRegistry();

    const term = await spawnOnce(`${session.id}:claude`, () =>
      spawnTerm({ cwd, sessionId: session.id, cols: body.cols, rows: body.rows }),
    );

    return json(res, term.code, term);
  }

  // A drawer's GPU context let go (2026-12-13, term-gpu.js): one line in the log a loss, for a crash nobody saw. Only what
  // is checked goes in it — the drawer's id, its kind, numbers —, never the body's own words.
  if (req.method === 'POST' && path === '/api/gpu-lost') {
    const body = await jsonBody(req);
    const id = typeof body.term === 'string' && /^[\w-]{1,64}$/.test(body.term) ? body.term : '?';
    const kind = body.kind === 'shell' ? 'zsh' : 'claude';
    const count = value => (Number.isInteger(value) && value > 0 && value < 1e7 ? value : '?');

    console.log(
      `[peixairada] drawer ${id} (${kind}): the GPU let go of its context${
        body.back !== undefined && count(body.back) !== '?'
          ? `, given back after ${body.back} ms`
          : ` for good (loss ${count(body.losses)}): as text${count(body.again) === '?' ? ' until the board is opened again' : `, tried again at an attach from ${Math.round(body.again / 1000)} s on`}`
      }`,
    );

    return json(res, 200, { ok: true });
  }

  // The page's word for the log (2026-12-19, page-errors.js): a throw nobody caught, a promise nobody caught, a drawer put
  // right (term-heal.js). The app's web view has no inspector, so this is all there is of them. The page's own words, so
  // every line is the server's, a field a line: no control character in them (a line's end among them), no key.
  if (req.method === 'POST' && path === '/api/page-error') {
    const body = await jsonBody(req);
    const kind = PAGE_SAYS.includes(body.kind) ? body.kind : pageWords(body.kind, 300) || '?';
    const where = pageWords(body.where, 300);
    const stack = pageWords(body.stack, 2000);
    const drawers = Array.isArray(body.drawers) ? body.drawers.slice(0, 8).map(line => pageWords(line, 2000)) : [];

    console.log(
      `[peixairada] the page (${kind}): ${pageWords(body.message, 500) || '?'}${where ? ` at ${where}` : ''}`,
    );

    if (stack) console.log(`[peixairada]   stack: ${stack}`);
    for (const line of drawers.filter(Boolean)) console.log(`[peixairada]   ${line}`);
    return json(res, 200, { ok: true });
  }

  // A zsh closed from its tab (2026-12-14, `?undo=1`): its end held UNDO_CLOSE_MS for the tab's Undo (…/keep), hidden
  // meanwhile (`closing`, when it ends), then ended as ever. A claude, a vim, any other DELETE, or a hold of 0, at once.
  if (req.method === 'DELETE' && (match = path.match(/^\/api\/terminals\/([\w-]+)$/))) {
    const term = terms.get(match[1]);

    if (!term) return json(res, 404, { error: 'unknown terminal' });

    if (
      url.searchParams.get('undo') === '1' &&
      term.shell &&
      !term.editor &&
      term.exited === null &&
      UNDO_CLOSE_MS > 0
    ) {
      if (!term.closing) {
        term.closing = Date.now() + UNDO_CLOSE_MS;
        term.closeTimer = setTimeout(() => killTerm(term), UNDO_CLOSE_MS); // `closing` kept: it is never up again
        termTold(term);
      }

      return json(res, 200, { ok: true, closing: term.closing });
    }

    clearTimeout(term.closeTimer);
    killTerm(term);
    return json(res, 200, { ok: true });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/terminals\/([\w-]+)\/keep$/))) {
    const term = terms.get(match[1]);

    if (!term?.closing || term.exited !== null) return json(res, 409, { error: 'it has ended' });
    clearTimeout(term.closeTimer);
    term.closing = null;
    termTold(term);
    return json(res, 200, { ok: true, terminal: termSummary(term) });
  }

  return NEXT;
}
