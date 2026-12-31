// Routes over the chats: reading them, and what is done to one from the board.
import { CLAUDE_DIR, NOTIFY } from '../env.mjs';
import { agentList } from '../agents/list.mjs';
import { agentLog } from '../agents/log.mjs';
import { ATTACH_MAX, readRaw, saveAttachment } from '../attach.mjs';
import { driftKey, rawDrift } from '../drift.mjs';
import { findBack, findDropped, findSaid } from '../find/index.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import { jiraPauseUntil, queueTicket, ticketWanted } from '../jira.mjs';
import { addLink, handoffItem, handoffText, linksOf } from '../links.mjs';
import { iconHints } from '../looks.mjs';
import { resolvePeers } from '../peers.mjs';
import { findPeople, iconLogin, personOf } from '../people.mjs';
import { chatsNaming, chatsNamingSlack, chatsNamingTicket, prMatch, TICKET_KEY, unlinkPr } from '../prs/mentions.mjs';
import { isConversation, isTs } from '../slack/read.mjs';
import { shownPr } from '../prs/refs.mjs';
import { queueSessionPrs } from '../prs/status.mjs';
import { undoOpinion } from '../prs/opinion.mjs';
import { homeChat, settleTie } from '../prs/ties.mjs';
import { unwaiveTurn, waiveTurn } from '../prs/turn.mjs';
import { loadRegistry } from '../registry.mjs';
import { repoUrls } from '../repos.mjs';
import { projectList, sortedSummaries, summary } from '../sessions.mjs';
import { armSnoozes, snoozeOf } from '../snooze.mjs';
import { setWait } from '../waits.mjs';
import { answerOld } from '../wakes-kept.mjs';
import { setKeep } from '../keep/keeps.mjs';
import { broadcast, schedulePush } from '../sse.mjs';
import {
  autoIcons,
  callsChat,
  chatLooks,
  doneMarks,
  driftAcks,
  dropRemoveHold,
  favChats,
  forGoodMarks,
  forgotten,
  hiddenProjects,
  isDone,
  isRemoved,
  markRemoved,
  mutedChats,
  notificationsOn,
  pinned,
  priority,
  prHomes,
  prLogs,
  putBackOnBoard,
  removedMarks,
  removeHolds,
  removing,
  saveState,
  seen,
  sessions,
  setPriority,
  snoozed,
  titles,
  unlinked,
  woke,
} from '../state.mjs';
import { pressedAt } from '../counted.mjs';
import { lighten } from '../heavy.mjs';
import { pickUp } from '../pickup.mjs';
import { endsWith } from '../terminals/ends.mjs';
import { cannotSay, sayTo } from '../terminals/say.mjs';
import { killTerm } from '../terminals/spawn.mjs';
import { endClaude, terms } from '../terminals/terms.mjs';
import { dayOf } from '../today.mjs';
import { openChat } from '../transcript/open.mjs';
import { cut } from '../transcript/text.mjs';
import { findOlder, olderEntries } from '../transcript/whole.mjs';

const SAY_MAX = 20_000; // characters of an answer

/** Opening a chat refreshes its PRs' statuses and its tickets', and keeps them polled; the SSE push carries them in. */
function askNamed(session) {
  queueSessionPrs(session);

  for (const ticket of session.tickets) {
    if (ticketWanted(ticket.key) && Date.now() >= jiraPauseUntil) queueTicket(ticket.key);
  }
}

/** The chats as the pages read them: the list, a chat's entries and agents, the day, a handoff, the chats naming a
 *  PR. */
export async function chatReadRoutes(req, res, url, path) {
  let match;

  if (req.method === 'GET' && path === '/api/sessions') {
    return json(res, 200, {
      sessions: sortedSummaries(),
      projects: projectList(),
      pins: pinned,
      priority,
      hidden: hiddenProjects,
      repos: repoUrls(),
      claudeDir: CLAUDE_DIR,
      notify: NOTIFY,
      notifications: notificationsOn,
      autoIcons,
    });
  }

  // what Done or a delete would end that the chat's summary cannot say, asked at the press
  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/ends$/))) {
    const session = sessions.get(match[1]);

    return session ? json(res, 200, await endsWith(session)) : json(res, 404, { error: 'unknown session' });
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/messages$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });

    const { session: cur, entries, gen, upto, rest } = openChat(session);

    cur.openedAt = Date.now();
    resolvePeers(cur, entries); // who sent a message, where one went (2026-10-31)
    askNamed(cur);
    rest?.then(whole => whole && askNamed(whole)); // a long one's others, named further up
    return json(res, 200, { session: summary(cur), entries, gen, upto, ...(rest && { more: true }) }); // the entries end at upto
  }

  // Claude's last reply, whole: what the sitting shows over its question (2026-12-24)
  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/reply$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    return json(res, 200, { text: session.replyText || '', at: session.lastReplyAt || null });
  }

  // ⌘F in a chat longer than what a page is given (2026-12-21): where a word stands before the entry it has, and those
  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/(find|entries)$/))) {
    const session = sessions.get(match[1]);
    const at = name => Math.max(0, Math.trunc(Number(url.searchParams.get(name))) || 0);

    if (!session?.file) return json(res, 404, { error: 'unknown session' });

    if (match[2] === 'entries') {
      const entries = await olderEntries(session, at('from'), Math.min(at('to'), session.entryCount), at('since'));

      resolvePeers(session, entries);
      return json(res, 200, { gen: session.gen, entries });
    }

    const who = url.searchParams.get('who');

    return json(res, 200, {
      gen: session.gen,
      ...(await findOlder(
        session,
        url.searchParams.get('q') || '',
        who === 'all' ? '' : who,
        Math.min(at('before'), session.entryCount),
      )),
    });
  }

  // ⇧⌘F (2026-12-21): every chat a word was said in, the board's own copy of the words read (server/find/)
  if (req.method === 'POST' && path === '/api/find') {
    const { q, who, since, ids, count } = await jsonBody(req);

    return json(
      res,
      200,
      await findSaid({
        q: String(q || '').slice(0, 200),
        who: who === 'you' ? 1 : who === 'claude' ? 2 : 0,
        since: Number(since) || 0,
        ids: Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : null,
        count: count === true,
      }),
    );
  }

  // every agent of a chat's, for its Sub-agents tab
  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/agents$/))) {
    const session = sessions.get(match[1]);

    return session
      ? json(res, 200, await agentList(session, url.searchParams.has('reports')))
      : json(res, 404, { error: 'no such chat' });
  }

  // one agent of a chat's (2026-11-02): the hover card's totals; `after`, its transcript's entries past that many
  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/agents\/([\w-]+)$/))) {
    const session = sessions.get(match[1]);
    const log = session && (await agentLog(session, match[2]));

    if (!log) return json(res, 404, { error: 'no such agent' });
    const after = url.searchParams.get('after');

    return json(res, 200, {
      prompt: log.prompt,
      tools: log.tools,
      tokens: log.tokens,
      model: log.model,
      prs: log.prs,
      files: [...log.files].map(([file, made]) => ({ path: file, made })),
      upto: log.entries.length,
      ...(after === null ? {} : { entries: log.entries.slice(Number(after) || 0) }),
    });
  }

  // the home's day (2026-10-10): every chat's spans since the page's midnight
  if (req.method === 'GET' && path === '/api/today') {
    const since = Number(url.searchParams.get('since')) || new Date().setHours(0, 0, 0, 0);

    return json(
      res,
      200,
      dayOf(
        [...sessions.values()].filter(session => !isRemoved(session)),
        since,
      ),
    );
  }

  // a handoff (2026-10-31): where these chats stand, for the box a merge or a fold is read and changed in before it goes
  if (req.method === 'GET' && path === '/api/handoff') {
    const ids = [...new Set((url.searchParams.get('ids') || '').split(',').filter(Boolean))].slice(0, 12);
    const gone = ids.filter(id => !sessions.has(id));

    if (!ids.length || gone.length) {
      return json(res, 404, { error: ids.length ? `not on the board: ${gone.join(', ')}` : 'which chats? ?ids=a,b' });
    }

    const items = ids.map(id => handoffItem(sessions.get(id)));

    return json(res, 200, {
      text: handoffText(items, url.searchParams.get('kind') === 'fold' ? 'fold' : 'merge'),
      chats: items.map(item => ({ id: item.id, title: item.title, cwd: item.cwd })),
    });
  }

  // ⌥⌘K's box holding a PR's link (2026-11-03), a ticket's key or link (2026-12-03), a Slack thread's (2026-12-24): every
  // chat whose transcript names it
  if (req.method === 'GET' && path === '/api/named') {
    const ticket = url.searchParams.get('ticket');

    if (ticket !== null) {
      if (!TICKET_KEY.test(ticket)) return json(res, 400, { error: "that is not a ticket's key" });
      return json(res, 200, { ids: await chatsNamingTicket(ticket) });
    }

    const slack = url.searchParams.get('slack');

    if (slack !== null) {
      const [channel, thread] = slack.split(':');

      if (!isConversation(channel) || !isTs(thread)) return json(res, 400, { error: "that is not a Slack thread's" });
      return json(res, 200, { ids: await chatsNamingSlack(channel, thread) });
    }

    const pr = prMatch(url.searchParams.get('pr') || '');

    if (!pr) return json(res, 400, { error: "that is not a PR's link" });
    return json(res, 200, { ids: await chatsNaming(pr[1], pr[2], pr[3]) });
  }

  return NEXT;
}

/** Why GitHub gave nobody: its own words, or that it could not be reached. */
const ghWhy = error => (error.status || /^GitHub: /.test(error.message) ? error.message : 'GitHub did not answer');

const lookColor = text => (/^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : '');
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** A chat's icon: the first grapheme of what was given — an emoji whole, its joiners, skin tone or flag's tags with it —,
 *  never a control, a bidi mark or only blanks and format characters, and short. */
function lookIcon(text) {
  const first = GRAPHEMES.segment(text)[Symbol.iterator]().next().value?.segment || '';

  return first.length > 32 ||
    /^[\p{Cf}\p{Z}]*$/u.test(first) ||
    /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(first)
    ? ''
    : first;
}

// A tick or a delete that can be taken back (2026-12-12; a delete too, 2026-12-14): `hold`, ms, is how long what it ends
// waits for the Undo.
const HOLD_MAX = 10_000;
const holdOf = body => Math.min(Math.max(Number(body.hold) || 0, 0), HOLD_MAX);
const doneHolds = new Map(); // chat → the timer of a tick whose ending is held back

/** A tick's hold let go; whether there was one. */
function dropDoneHold(id) {
  clearTimeout(doneHolds.get(id));
  return doneHolds.delete(id);
}

/** What a tick ends: the chat's drawers and its claude wherever it lives. */
function endDone(session) {
  for (const term of terms.values()) if (term.sessionId === session.id && term.exited === null) killTerm(term);

  if (session.alive && session.live?.pid) {
    for (const entry of [session.live, ...(session.rivals || [])]) endClaude(entry).then(() => loadRegistry());
  }
}

/** A deleted chat's claudes and drawers ended, and its mark again once they have; why it could not be, when it could not. */
async function endRemoved(session) {
  const { id } = session;
  const mine = [...terms.values()].filter(term => term.sessionId === id && term.exited === null);

  for (const term of mine) killTerm(term);

  const ended = session.alive
    ? await Promise.all([session.live, ...session.rivals].filter(entry => entry?.pid).map(endClaude))
    : [];

  const vim = mine.filter(term => term.editor);

  for (let attempt = 0; attempt < 20 && vim.some(term => term.exited === null); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  loadRegistry();
  if (!removing.delete(id)) return null; // put back while it was ending: its card stays
  const now = sessions.get(id) || session; // a re-read meanwhile replaces it

  const stuck =
    ended.find(result => !result.ok && result.code !== 409)?.error ||
    (now.alive && `pid ${now.live?.pid} is still running`) ||
    (vim.some(term => term.exited === null) && 'vim has unsaved work: save or quit it first');

  if (stuck) {
    putBackOnBoard(now);
    return stuck;
  }

  markRemoved(now);
  findDropped(id);

  if (snoozed[id]) {
    delete snoozed[id];
    armSnoozes();
  } // gone, it is neither put away nor at the top (2026-11-24, round XXX)

  if (priority.includes(id)) {
    setPriority(priority.filter(other => other !== id));
    broadcast('priority', { priority });
  }

  saveState();
  schedulePush(now);
  return null;
}

/** A delete's hold is over: ended now, unless the chat is back, by a tick or an untick (its marks say so) or a word of
 *  yours in it. Nobody waits for the answer any more, so a failure is every page's to say. */
async function endHeldRemove(id) {
  const session = sessions.get(id);

  dropRemoveHold(id);

  if (!session || !removedMarks[id] || removedMarks[id] !== doneMarks[id]) return void removing.delete(id);
  if (String(session.lastUserAt || '') > removedMarks[id]) return putBackOnBoard(session);

  const stuck = await endRemoved(session);

  if (stuck) broadcast('removefail', { id, error: stuck });
}

/** A delete taken back. Within its hold the chat is as it was, its ticks too; after it, a chat with no tick. */
function takeBackRemove(session) {
  const { id } = session;
  const was = removeHolds.get(id)?.was;

  if (!removedMarks[id]) return; // on the board already
  putBackOnBoard(session);
  findBack(session.id);
  if (!was?.done) return;
  doneMarks[id] = was.done;
  if (was.forGood) forGoodMarks[id] = was.forGood;
  saveState();
  if (was.ending && isDone(session)) endDone(session); // deleted within its tick's hold: that tick stands, and ends it
}

/** What is done to a chat from the board: a file attached, its title, done, deleted, folded, seen, its drift known,
 *  starred, muted, snoozed, a round let go, its PRs' ledgers, a PR taken off. */
export async function chatActionRoutes(req, res, url, path) {
  let match;

  if (req.method === 'PUT' && path === '/api/attach') {
    // a dropped file's bytes (browsers only — the app knows the path); ?session=<id>&name=<file>
    const sid = url.searchParams.get('session') || '';
    const name = url.searchParams.get('name') || 'file';

    let buf;

    try {
      buf = await readRaw(req, ATTACH_MAX);
    } catch (error) {
      res.setHeader('connection', 'close');
      return json(res, 413, {
        error:
          error.message === 'too large' ? `larger than ${ATTACH_MAX / 1048576} MB` : String(error.message || error),
      });
    }

    try {
      return json(res, 200, { ok: true, path: saveAttachment(sid, name, buf), bytes: buf.length });
    } catch (error) {
      return json(res, 500, { error: `could not save: ${error.message || error}` });
    }
  }

  if (req.method === 'PUT' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/title$/))) {
    // a title typed on the board; empty clears it
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);

    const title = cut(
      String(body.title ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
      120,
    );

    if (title) titles[session.id] = title;
    else delete titles[session.id];
    for (const id of Object.keys(titles)) if (!sessions.has(id)) delete titles[id];
    saveState();
    schedulePush(session);
    const sum = summary(session);

    return json(res, 200, {
      ok: true,
      title: sum.title,
      icon: sum.icon,
      iconFrom: sum.iconFrom,
      boardTitle: titles[session.id] || null,
    });
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/look$/))) {
    // the icons its title's words call for (round XXXIV's F2): the popover's first row
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    return json(res, 200, { hints: iconHints(summary(session).title) });
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/people$/))) {
    // who `?q=` is on GitHub (2026-12-14): the popover's `@…`, for an icon that is a person's face
    const session = sessions.get(match[1]);
    const words = cut((url.searchParams.get('q') || '').trim(), 60);

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (!words) return json(res, 400, { error: 'say who: ?q=' });

    try {
      return json(res, 200, { people: await findPeople(session, words) });
    } catch (error) {
      return json(res, 502, { error: ghWhy(error) });
    }
  }

  if (req.method === 'PUT' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/look$/))) {
    // its own colour and icon (2026-12-11): a key given sets it; a colour empty or null lets it go; an icon empty is
    // none on purpose (over its title's and Icons from titles), null lets it go; a key not given stands. An icon that is
    // `@login` is that person, their face kept beside it
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);
    const login = typeof body.icon === 'string' ? iconLogin(body.icon.trim()) : null;
    let person = null;

    if (login) {
      try {
        person = await personOf(login);
      } catch (error) {
        return json(res, 502, { error: ghWhy(error) });
      }

      if (!person) return json(res, 400, { error: `GitHub knows no @${login}` });
    }

    const look = { ...chatLooks[session.id] };

    for (const key of /** @type {const} */ (['color', 'icon'])) {
      if (!(key in body)) continue;

      const raw = typeof body[key] === 'string' ? body[key].trim() : body[key];

      if (key === 'icon') delete look.face;

      if (key === 'icon' && person) {
        look.icon = `@${person.login}`;
        if (person.face) look.face = person.face;
        continue;
      }

      if (raw === null || (key === 'color' && raw === '')) {
        delete look[key];
        continue;
      }

      const value = typeof raw !== 'string' ? null : key === 'color' ? lookColor(raw) : raw && lookIcon(raw);

      if (value === null || (raw && !value)) {
        return json(res, 400, { error: key === 'color' ? 'a colour is #rrggbb' : 'an icon is one emoji or character' });
      }

      look[key] = value; // an icon '' is none on purpose
    }

    if (Object.keys(look).length) chatLooks[session.id] = look;
    else delete chatLooks[session.id];
    for (const id of Object.keys(chatLooks)) if (!sessions.has(id)) delete chatLooks[id];
    saveState();
    schedulePush(session);
    const sum = summary(session);

    return json(res, 200, {
      ok: true,
      color: sum.color,
      icon: sum.icon,
      iconFrom: sum.iconFrom,
      face: sum.face,
      title: sum.title,
    });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/done$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);
    const done = body.done !== false;

    if (done) {
      const at = (doneMarks[session.id] = new Date().toISOString());

      if (body.forGood === true) forGoodMarks[session.id] = at;
      else delete forGoodMarks[session.id]; // done for good (2026-10-11)

      if (snoozed[session.id]) {
        delete snoozed[session.id];
        armSnoozes();
      } // done is no snooze (2026-11-24, round XXX)

      // Done means done: the claude behind it stops too (2026-09-20) — the drawer's, and one live elsewhere (SIGTERM,
      // as closing that terminal would; a VS Code tab goes dead). Not awaited: the registry notices on its own.
      // Held (`hold`), it is done at once, but nothing is ended till the hold is over — and not then if it was unticked,
      // ticked again or spoken to meanwhile.
      const hold = holdOf(body);

      dropDoneHold(session.id);

      if (hold) {
        const id = session.id;

        doneHolds.set(
          id,
          setTimeout(() => {
            const now = sessions.get(id);

            doneHolds.delete(id);
            if (now && doneMarks[id] === at && isDone(now)) endDone(now);
          }, hold).unref(),
        );
      } else endDone(session);
    } else {
      dropDoneHold(session.id);
      delete doneMarks[session.id];
      delete forGoodMarks[session.id];
    }

    for (const id of Object.keys(doneMarks)) if (!sessions.has(id)) delete doneMarks[id]; // prune forgotten sessions
    for (const id of Object.keys(forGoodMarks)) if (forGoodMarks[id] !== doneMarks[id]) delete forGoodMarks[id]; // and ticks since replaced
    for (const id of Object.keys(removedMarks)) if (removedMarks[id] !== doneMarks[id]) delete removedMarks[id];
    saveState();
    schedulePush(session);
    return json(res, 200, { ok: true, done: isDone(session), forGood: forgotten(session) });
  }

  // Delete from the board (2026-11-04; ⌥-click on any card's button, its menus): whatever the chat is doing. Its claudes and
  // drawers end, as Done's do but awaited; the mark again once they have, since what an ending writes is dated before that.
  // The transcript stays, and `{undo}` is the way back. Vim is asked to quit, and with unsaved work the chat stays.
  // Held (`hold`), it is off the board at once and everything in it runs on till the hold is over.
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/remove$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });

    const body = await jsonBody(req);

    if (body.undo === true) {
      takeBackRemove(session);
      return json(res, 200, { ok: true, removed: false });
    }

    const { id } = session;

    // as it stood, for {undo}: deleted already, the first delete's word for it; a tick's own hold is this one's now
    const held = dropRemoveHold(id);

    const was = isRemoved(session)
      ? held?.was || {}
      : { done: doneMarks[id], forGood: forGoodMarks[id], ending: dropDoneHold(id) };

    markRemoved(session);
    removing.add(id);
    saveState();
    schedulePush(session);

    const hold = holdOf(body);

    if (hold) {
      const end = () =>
        endHeldRemove(id).catch(error => console.error(`[peixairada] a deleted chat not ended: ${error.message}`));

      removeHolds.set(id, { was, timer: setTimeout(end, hold).unref() });
      return json(res, 200, { ok: true, removed: true });
    }

    const stuck = await endRemoved(session);

    return stuck ? json(res, 409, { error: stuck }) : json(res, 200, { ok: true, removed: isRemoved(session) });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/fold$/))) {
    // folded into another chat (2026-10-31): the tie, said to both — the page ticks it done
    const session = sessions.get(match[1]);
    const body = await jsonBody(req);
    const into = typeof body.into === 'string' ? sessions.get(body.into) : null;

    if (!session || !into) {
      return json(res, 404, { error: !session ? 'unknown session' : 'expected {into: <the chat it went into>}' });
    }

    if (into === session) return json(res, 400, { error: 'a chat is not folded into itself' });
    addLink('fold', session.id, into.id);
    return json(res, 200, { ok: true, links: linksOf(session.id) });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/seen$/))) {
    // the board showed the chat (2026-10-12)
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    seen[session.id] = new Date().toISOString();
    for (const id of Object.keys(seen)) if (!sessions.has(id)) delete seen[id];
    saveState();
    schedulePush(session);
    return json(res, 200, { ok: true, seenAt: seen[session.id] });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/drift$/))) {
    // the branch moved under it, and you know (2026-10-13)
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const drift = rawDrift(session);

    if (!drift) return json(res, 409, { error: 'its branch has not moved under it' });
    driftAcks[session.id] = driftKey(drift);
    session.driftSaid = null;
    for (const id of Object.keys(driftAcks)) if (!sessions.has(id)) delete driftAcks[id];
    saveState();
    schedulePush(session);
    return json(res, 200, { ok: true, acked: driftAcks[session.id] });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/favorite$/))) {
    // starred in Space, or not (2026-11-18, v11)
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);

    if (typeof body.on !== 'boolean') return json(res, 400, { error: 'expected {on: true|false}' });
    if (body.on) favChats[session.id] = new Date().toISOString();
    else delete favChats[session.id];
    for (const id of Object.keys(favChats)) if (!sessions.has(id)) delete favChats[id];
    saveState();
    schedulePush(session);
    return json(res, 200, { ok: true, fav: !!favChats[session.id] });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/mute$/))) {
    // this chat's alerts silent, or back (2026-11-02)
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);

    if (typeof body.on !== 'boolean') return json(res, 400, { error: 'expected {on: true|false}' });
    if (body.on) mutedChats[session.id] = new Date().toISOString();
    else delete mutedChats[session.id];
    for (const id of Object.keys(mutedChats)) if (!sessions.has(id)) delete mutedChats[id];
    saveState();
    schedulePush(session);
    return json(res, 200, { ok: true, muted: !!mutedChats[session.id] });
  }

  // your answer to what its last reply asked, from the sitting (2026-12-24): typed into its drawer, or into one it is
  // resumed in; refused when the chat went on since `at`, the reply you read
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/say$/))) {
    const session = sessions.get(match[1]);
    const { text, at, by } = await jsonBody(req); // `by`: where it was pressed, for the counts (counted.mjs)

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (typeof text !== 'string' || !text.trim()) return json(res, 400, { error: 'say something' });

    if (session.lastReplyAt !== at || session.lastUserAt > at) {
      return json(res, 409, { error: 'the chat went on since: read it first' });
    }

    pressedAt(session, by);
    const no = cannotSay(session) || (await sayTo(session, text.slice(0, SAY_MAX), { lands: true })).error;

    return no ? json(res, 409, { error: `not sent: ${no}` }) : json(res, 200, { ok: true });
  }

  // a heavy chat's foot (2026-12-24, heavy.mjs): `compact`, `review` its PR in a sub-agent, or one after the other
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/lighten$/))) {
    const session = sessions.get(match[1]);
    const { compact, review } = await jsonBody(req);

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (compact !== true && review !== true) return json(res, 400, { error: 'expected {compact} or {review}' });
    const no = cannotSay(session) || (await lighten(session, { compact: compact === true, review: review === true }));

    return no ? json(res, 409, { error: `not sent: ${no}` }) : json(res, 200, { ok: true });
  }

  // a reply cut off (2026-12-24, pickup.mjs): `go` types `continue` now, else it is left as it is
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/pickup$/))) {
    const session = sessions.get(match[1]);
    const { go, at } = await jsonBody(req);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const no = await pickUp(session, { go: go === true, at });

    return no ? json(res, 409, { error: `not sent: ${no}` }) : json(res, 200, { ok: true });
  }

  // Snoozed (2026-11-24, round XXX): {until} a time (ISO or epoch ms), {on} an event of its own — `pr` with {pr}: that PR
  // come round to you, `ci` with {pr}: its checks done, `reply`, `mon` —, or both, whichever first; {undo} wakes it, no mark.
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/wait$/))) {
    // whether it looks again by itself, and in which words (2026-12-23, waits.mjs)
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    return json(res, 200, { ok: true, wait: setWait(session, await jsonBody(req)) });
  }

  // a schedule from before the board kept them (2026-12-31, wakes-kept.mjs): {keep}, the board's from now on, or let go
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/old-wake$/))) {
    const session = sessions.get(match[1]);
    const { keep } = await jsonBody(req);

    if (!session) return json(res, 404, { error: 'unknown session' });
    if (typeof keep !== 'boolean') return json(res, 400, { error: 'expected {keep}' });
    if (!answerOld(session, keep)) return json(res, 409, { error: 'it has no schedule to answer for now' });
    schedulePush(session);
    return json(res, 200, { ok: true });
  }

  // it keeps going till you stop it (2026-12-27, keep/keeps.mjs): {on}, and {may}, what it does alone
  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/keep$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const untold = await setKeep(session, await jsonBody(req));

    return json(res, 200, { ok: true, untold, keep: summary(session).keep || null });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/snooze$/))) {
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);

    if (body.undo === true) {
      delete snoozed[session.id];
      saveState();
      armSnoozes();
      schedulePush(session);
      return json(res, 200, { ok: true, snooze: null });
    }

    const result = snoozeOf(session, body);

    if (result.error) return json(res, result.code, { error: result.error });
    snoozed[session.id] = result.snooze;
    delete woke[session.id];
    for (const marks of [snoozed, woke]) for (const id of Object.keys(marks)) if (!sessions.has(id)) delete marks[id];
    saveState();
    armSnoozes();
    schedulePush(session);
    return json(res, 200, { ok: true, snooze: result.snooze });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/waive$/))) {
    // the chat's PRs at your move, let go this round (2026-10-12)
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });

    // one PR's round alone, or taken back (2026-10-15: { url, undo }); no url, every one at your move, as ⌥-click does
    const body = await jsonBody(req);
    const one = typeof body.url === 'string' ? body.url : null;

    if (one && !session.prs.some(pr => pr.url === one)) return json(res, 404, { error: 'not a PR of this chat' });

    if (one && body.undo) {
      if (!unwaiveTurn(one)) return json(res, 409, { error: 'not let go' });
      saveState();
      return json(res, 200, { ok: true, back: [one] });
    }

    const urls = (one ? [one] : session.prs.filter(callsChat).map(pr => pr.url)).filter(waiveTurn);

    if (!urls.length) return json(res, 409, { error: 'nothing at your move' });
    saveState();
    return json(res, 200, { ok: true, waived: urls });
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/prlog$/))) {
    // its PRs' ledgers (2026-10-15): the events and the rounds
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    // every PR the chat shows, with a ledger or not (2026-10-17): `state` GitHub's spelling, `older` that it has more before
    return json(res, 200, {
      prs: session.prs.filter(shownPr).map(pr => ({
        url: pr.url,
        label: pr.label,
        state: pr.state ? pr.state.toUpperCase() : null,
        ev: (prLogs[pr.url]?.ev || []).map(event =>
          event.u && !/^https?:/.test(event.u) ? { ...event, u: pr.url + event.u } : event,
        ),
        rounds: prLogs[pr.url]?.r || [],
        older: !!prLogs[pr.url]?.older,
      })),
      said: session.prSaid || [],
    });
  }

  if (req.method === 'POST' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/unlink$/))) {
    // a PR taken off the chat (2026-10-11): { url }
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);

    if (!unlinkPr(session, String(body.url || ''))) return json(res, 404, { error: "not one of this chat's PRs" });
    for (const id of Object.keys(unlinked)) if (!sessions.has(id)) delete unlinked[id];
    saveState();
    schedulePush(session);
    return json(res, 200, { ok: true, prs: session.prs.filter(shownPr).length });
  }

  if (req.method === 'PUT' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/pr-home$/))) {
    // a PR's home by hand (2026-12-14): { url } makes this chat it, whatever the chats did; { url, clear: true } lets
    // what they did say again
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);
    const url = String(body.url || '');

    if (!session.prs.some(pr => pr.url === url)) return json(res, 404, { error: "not one of this chat's PRs" });
    if (body.clear) delete prHomes[url];
    else if (forgotten(session)) return json(res, 409, { error: 'this chat is done for good: its PRs are forgotten' });
    else prHomes[url] = session.id;
    settleTie(url);
    saveState();
    return json(res, 200, { ok: true, home: homeChat(url)?.id || null });
  }

  if (req.method === 'PUT' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/pr-opinion$/))) {
    // a reader's opinion of this chat and a PR (2026-12-14, prs/opinion.mjs), undone: { url } — the rules' own tie
    // again, the verdict kept so it is not asked for twice; { url, undo: false } takes the undo back
    const session = sessions.get(match[1]);

    if (!session) return json(res, 404, { error: 'unknown session' });
    const body = await jsonBody(req);
    const url = String(body.url || '');

    if (!undoOpinion(session.id, url, body.undo !== false)) {
      return json(res, 404, { error: 'no opinion of that PR here' });
    }

    settleTie(url);
    return json(res, 200, { ok: true, opinion: session.prs.find(pr => pr.url === url)?.opinion || null });
  }

  return NEXT;
}
