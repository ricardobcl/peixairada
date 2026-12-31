// Routes: the board's own lists — pinned and hidden projects, Pinned chats, named projects — and its switches,
// notifications, icons from titles and what is on trial.
import { findState, switchFind } from '../find/index.mjs';
import { sayGathered } from '../gather.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { nativeAlert } from '../notify.mjs';
import { projectInput, projectList } from '../sessions.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import {
  autoIcons,
  hiddenProjects,
  isRemoved,
  gatherOn,
  lostState,
  notificationsOn,
  pinned,
  priority,
  PRIORITY_MAX,
  projects,
  saveState,
  sessions,
  setAutoIcons,
  setHiddenProjects,
  setGatherOn,
  setLostState,
  setNotificationsOn,
  setPinned,
  setPriority,
  TRIAL_KINDS,
  trials,
} from '../state.mjs';
import { kindsGoOn, switchTrials } from '../trials.mjs';

/** The board's lists and its switches: pinned projects, Pinned chats, hidden projects, notifications, icons from titles. */
export async function boardRoutes(req, res, url, path) {
  if (req.method === 'PUT' && path === '/api/pins') {
    // the pinned projects, in order — the whole list each time; folder cwds and c:<id>
    const body = await jsonBody(req);

    if (!Array.isArray(body.pins)) return json(res, 400, { error: 'expected {pins: [key]}' });

    setPinned(
      [
        ...new Set(
          body.pins.filter(key => typeof key === 'string' && /^(\/|c:\w+$)/.test(key)).map(key => key.slice(0, 1000)),
        ),
      ].slice(0, 200),
    );

    saveState();
    broadcast('pins', { pins: pinned });
    return json(res, 200, { ok: true, pins: pinned });
  }

  if (req.method === 'PUT' && path === '/api/priority') {
    // top priority (2026-11-24, round XXX): the chats at the list's head, in order — the whole list each time
    const body = await jsonBody(req);

    if (!Array.isArray(body.ids)) return json(res, 400, { error: 'expected {ids: [chat id]}' });

    setPriority(
      [
        ...new Set(
          body.ids.filter(
            id => typeof id === 'string' && /^[\w-]+$/.test(id) && sessions.has(id) && !isRemoved(sessions.get(id)),
          ),
        ),
      ].slice(0, PRIORITY_MAX),
    );

    saveState();
    broadcast('priority', { priority });
    return json(res, 200, { ok: true, priority });
  }

  if (req.method === 'PUT' && path === '/api/hidden') {
    // the projects taken off the board, the whole list each time — same keys as the pins
    const body = await jsonBody(req);

    if (!Array.isArray(body.hidden)) return json(res, 400, { error: 'expected {hidden: [key]}' });

    setHiddenProjects(
      [
        ...new Set(
          body.hidden.filter(key => typeof key === 'string' && /^(\/|c:\w+$)/.test(key)).map(key => key.slice(0, 1000)),
        ),
      ].slice(0, 500),
    );

    saveState();
    broadcast('hidden', { hidden: hiddenProjects });
    return json(res, 200, { ok: true, hidden: hiddenProjects });
  }

  if (req.method === 'PUT' && path === '/api/notifications') {
    // the cog's switch: system notifications on or off, for every page and the app; `gather`, the replies that ask
    // nothing in one banner (2026-12-24)
    const { on, gather } = await jsonBody(req);

    if (typeof on !== 'boolean' && typeof gather !== 'boolean') {
      return json(res, 400, { error: 'expected {on: true|false} or {gather: true|false}' });
    }

    if (typeof on === 'boolean') setNotificationsOn(on);
    if (typeof gather === 'boolean') setGatherOn(gather);
    saveState();
    if (gather === false) sayGathered(nativeAlert); // none left unsaid
    broadcast('notifications', { on: notificationsOn, gather: gatherOn });
    return json(res, 200, { ok: true, on: notificationsOn, gather: gatherOn });
  }

  if (req.method === 'PUT' && path === '/api/trials') {
    // Settings › Experimental (2026-12-31): the parts on trial, those named switched
    const body = await jsonBody(req);
    const asked = TRIAL_KINDS.filter(kind => typeof body[kind] === 'boolean');

    if (!asked.length) return json(res, 400, { error: `expected one of ${TRIAL_KINDS.join(', ')}, true or false` });

    if (body.kinds === false && kindsGoOn()) {
      return json(res, 409, { error: 'one of them is on: switch it off first, in Settings › Loops' });
    }

    switchTrials(Object.fromEntries(asked.map(kind => [kind, body[kind]])));
    return json(res, 200, { ok: true, trials });
  }

  // the bar's word of a state file that did not parse, put away: the file stays where it was kept
  if (req.method === 'DELETE' && path === '/api/lost-state') {
    if (lostState?.unread) return json(res, 409, { error: 'the state file still waits to be read' });
    setLostState(null);
    saveState();
    broadcast('lost', null);
    return json(res, 200, { ok: true });
  }

  // Settings' Search every chat (2026-12-21): the index of what was said, kept or deleted; and how it stands
  if (path === '/api/find-index' && (req.method === 'PUT' || req.method === 'GET')) {
    if (req.method === 'PUT') {
      const body = await jsonBody(req);

      if (typeof body.on !== 'boolean') return json(res, 400, { error: 'expected {on: true|false}' });
      if (body.on !== findState().on) await switchFind(body.on);
    }

    return json(res, 200, findState());
  }

  if (req.method === 'PUT' && path === '/api/auto-icons') {
    // Settings' Icons from titles (2026-12-11, round XXXIV's F5): every chat's summary says its icon anew
    const body = await jsonBody(req);

    if (typeof body.on !== 'boolean') return json(res, 400, { error: 'expected {on: true|false}' });
    setAutoIcons(body.on);
    saveState();
    broadcast('autoIcons', { on: autoIcons });
    for (const session of sessions.values()) schedulePush(session);
    return json(res, 200, { ok: true, on: autoIcons });
  }

  return NEXT;
}

/** Named projects: listed, made, changed, deleted. */
export async function projectRoutes(req, res, url, path) {
  let match;

  if (req.method === 'GET' && path === '/api/projects') return json(res, 200, { projects: projectList() });

  if (req.method === 'POST' && path === '/api/projects') {
    const body = await jsonBody(req);
    const input = projectInput(body, { cwds: [] });

    if (input.error) return json(res, 400, { error: input.error });
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

    projects[id] = { id, ...input, createdAt: new Date().toISOString() };
    saveState();
    broadcast('projects', { projects: projectList() });
    return json(res, 201, { project: projects[id] });
  }

  if ((req.method === 'PUT' || req.method === 'DELETE') && (match = path.match(/^\/api\/projects\/(\w+)$/))) {
    const prev = projects[match[1]];

    if (!prev) return json(res, 404, { error: 'unknown project' });

    if (req.method === 'DELETE') {
      delete projects[match[1]];

      if (pinned.includes(`c:${match[1]}`)) {
        setPinned(pinned.filter(key => key !== `c:${match[1]}`));
        broadcast('pins', { pins: pinned });
      }

      saveState();
      broadcast('projects', { projects: projectList() });
      return json(res, 200, { ok: true });
    }

    const body = await jsonBody(req);
    const input = projectInput(body, prev);

    if (input.error) return json(res, 400, { error: input.error });
    projects[match[1]] = { ...prev, ...input };
    saveState();
    broadcast('projects', { projects: projectList() });
    return json(res, 200, { project: projects[match[1]] });
  }

  return NEXT;
}
