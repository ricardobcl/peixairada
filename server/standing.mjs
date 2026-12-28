// Your standing yes, in a chat (2026-12-24): what a chat's last reply asks to post, approve or push, answered with your
// yes once it has stood in the outbox (loops/outbox.mjs), in sight there and at the chat's foot. A rule of its own kind,
// given beside a chat's Yes (`chats: true`): one given to a loop or in the PRs place answers no chat.
//   · Which questions: those asks-send.mjs can read to the last word, about one open PR — the one the question names, else
//     the only one the chat works on — a push to your own alone; every kind in it under a rule older than the reply.
//   · What takes it back, and it is a question again: a word of yours there, or one begun in its prompt; the chat put
//     away; its PR pushed to, merged or closed since; a yes that could not be typed. Stop takes the rule with it.
//   · While the loops are paused nothing goes, and what the Mac slept past waits its whole time again.
//   · It is typed as what it is (typedText): the transcript says who said yes, Claude that it covers this alone, and
//     nothing counts it as a word of yours. The turn it begins calls you back only with another question (notify.mjs).
// Held in memory: after a restart the question is read again, and waits its whole time again. One given back to you, or
// answered, stays so over it (the store's `left`).
import { randomUUID } from 'node:crypto';
import { asksToSend } from './asks-send.mjs';
import { alwaysOf } from './auto.mjs';
import { startedByClaude } from './links.mjs';
import { loopRules, newRunId, sayLoops } from './loops/engine.mjs';
import { reaches, ruleOff } from './loops/outbox.mjs';
import { addRun, hiddenRun, saveStore, store } from './loops/store.mjs';
import { queueNotify } from './notify.mjs';
import { prKey, prMatch } from './prs/mentions.mjs';
import { refsIn, shownPr } from './prs/refs.mjs';
import { prStatus, queuePr } from './prs/status.mjs';
import { closingOf, statusOf } from './sessions.mjs';
import { setup } from './setup.mjs';
import { schedulePush } from './sse.mjs';
import { forgotten, indexing, isRemoved, sessions, snoozed } from './state.mjs';
import { cannotSay, drawerOf, sayTo } from './terminals/say.mjs';
import { lastWords, typedText } from './transcript/text.mjs';

const MINUTE = Number(process.env.OUTBOX_MINUTE_MS || 60_000);
const LATE_MS = 60_000; // past its time by more: the Mac slept, or no server ran
const LOOK_MS = 2000; // between two looks at what might take one back
const HEARD_MS = Number(process.env.STANDING_HEARD_MS || 10 * 60_000); // for GitHub to say the PR is as it was

/** @typedef {{ id: string, goes: number, hold: number, rules: string[], needs: string[], url: string, label: string,
 *    head: string, mark: string, at: number, asked?: number, sending?: boolean }} Held */

/** @type {Map<string, Held>} */
const held = new Map(); // chat → its yes, on its way

/** Out of the outbox for good: that reply's question is answered, or yours to answer. */
function leave(id, one) {
  held.delete(id);
  store.left[id] = one.mark;
  saveStore(true); // at once: a restart reads the question again
}

const open = pr => pr && ['open', 'draft'].includes(pr.state || '');

/** The one PR a question is about: named in it, else the only one its chat works on; none for one the board has not got,
 *  or several. */
function prAsked(session, question) {
  const shown = session.prs.filter(shownPr);
  const at = url => shown.find(pr => pr.url === url);
  const link = prMatch(question);
  const named = new Set(refsIn(session, question).map(ref => at(ref.url)));

  if (link) named.add(at(prKey(link[1], link[2], link[3])));

  // "backend PR 20302", "pull request 336", "backend 19028"
  for (const [, word, says, number] of question.matchAll(/([\w.-]+)[ \t]+(prs?|pull request)?[ \t]*(\d{1,6})\b/gi)) {
    const same = shown.filter(pr => pr.url.endsWith(`/${number}`));

    const its =
      same.find(pr => pr.url.includes(`/${word}/`)) || (says || /^(?:prs?|request)$/i.test(word) ? same[0] : null);

    if (its) named.add(its);
    else if (says) return null;
  }

  if (named.size) return named.size === 1 ? [...named][0] : null;
  const works = shown.filter(pr => pr.home && (pr.tie === 'owns' || pr.tie === 'works') && open(pr));

  return works.length === 1 ? works[0] : null;
}

/** What a chat's question would send, and where: null for one no standing yes is given for. */
export function sendsInChat(session) {
  const mark = session.lastReplyAt;

  // `asksRead`, never `sends`: that one is the messages on their way to other chats (peers.mjs)
  if (session.asksRead?.mark !== mark) {
    // one whose last paragraph is not all there to be read is not read, nor one its own task has had it say more under
    const whole = !!session.closing && !session.closingAt && lastWords(session.replyText) === session.closing;

    session.asksRead = { mark, read: whole ? asksToSend(session.closing, session.replyText) : null };
  }

  const { read } = session.asksRead;

  if (!read) return null;
  const pr = prAsked(session, read.question);
  const known = pr && prStatus.get(pr.url);

  if (!known?.facts || !open(known)) return null;
  const { mine } = known.facts;

  if (read.needs.some(kind => (kind === 'push' ? !mine : kind !== 'comment' && mine))) return null;
  return { needs: read.needs, url: pr.url, label: pr.label };
}

const rulesOf = () => alwaysOf(setup).filter(rule => rule.chats && rule.on !== false);
const ruleFor = (what, url) => rulesOf().find(rule => rule.what === what && reaches(rule.where, url)) || null;

/** What Always would cover from a chat's question, for its foot to offer; null for one it is not given for. */
export function alwaysInChat(session) {
  const sends = sendsInChat(session);
  const missing = sends?.needs.filter(kind => !ruleFor(kind, sends.url));

  if (missing?.length !== 1) return null;
  const [, org, name, number] = prMatch(sends.url);

  return { what: missing[0], org, repo: `${org}/${name}`, pr: `${org}/${name}#${number}`, offer: 0, chats: true };
}

/** The rules that answer a chat's question as it stands, or null. */
function covering(session, sends) {
  const rules = sends.needs.map(kind => ruleFor(kind, sends.url));

  return rules.every(rule => rule && session.lastReplyAt > (rule.since || '')) ? rules : null;
}

/** Whether a chat may be answered for you now: it asks, in a drawer here, with none of your words begun in it. */
const answerable = session =>
  !!closingOf(session, statusOf(session)) &&
  !hiddenRun(session.id) &&
  !isRemoved(session) &&
  !forgotten(session) &&
  !snoozed[session.id] &&
  !startedByClaude(session.id) &&
  !!drawerOf(session) &&
  !drawerOf(session).draft;

let timer = null;

function arm() {
  clearTimeout(timer);
  timer = null;
  if (!held.size) return;
  const first = Math.min(...[...held.values()].filter(one => !one.sending).map(one => one.goes));

  timer = setTimeout(standingTick, Math.min(LOOK_MS, Math.max(20, first - Date.now())));
}

/** A chat's question answered by a standing yes, if one covers it: into the outbox. True while it stands there. */
export function takeUp(session, now = Date.now()) {
  const had = held.get(session.id);

  if (had?.mark === session.lastReplyAt) return true;
  if (indexing || !store.loaded || !rulesOf().length) return false;
  if (store.left[session.id] === session.lastReplyAt || !answerable(session)) return false;
  const sends = sendsInChat(session);
  const rules = sends && covering(session, sends);

  if (!rules) return false;
  const hold = Math.max(...rules.map(rule => rule.hold));

  held.set(session.id, {
    id: `y${randomUUID().replaceAll('-', '').slice(0, 12)}`,
    at: now,
    goes: now + hold * MINUTE,
    hold,
    rules: rules.map(rule => rule.id),
    ...sends,
    head: prStatus.get(sends.url).refs?.headOid || '',
    mark: session.lastReplyAt,
  });

  queuePr(sends.url, 0); // as it is by then
  arm();
  schedulePush(session);
  sayLoops();
  return true;
}

/** Out of the outbox: the question is yours. `why` says what came in its way, and calls you as a question does. */
function back(session, one, why = '') {
  leave(session.id, one);

  if (why) {
    console.log(`[peixairada] chat ${session.id}: not answered for you — ${why}`);
    queueNotify(session, 'reply');
  }

  schedulePush(session);
  sayLoops();
}

const YES_WHY = /^a standing yes to /;
const SAID = { changes: 'asking for changes', comment: 'commenting', approve: 'approving', push: 'pushing' };
const DID = { changes: 'ask for changes', comment: 'comment', approve: 'approve it', push: 'push' };
const listed = words => (words.length < 2 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** Typed now: its time came, or you pressed Send now. Answers why not. */
async function goes(session, one) {
  if (one.sending) return 'it is on its way';
  one.sending = true;
  let no;

  try {
    const why = `a standing yes to ${listed(one.needs.map(kind => SAID[kind]))} on ${one.label}, and to nothing else`;

    no = cannotSay(session) || (await sayTo(session, typedText('yes', why))).error;
  } catch (error) {
    no = error.message;
  }

  if (no) {
    back(session, one, no);
    return no;
  }

  leave(session.id, one);
  const at = new Date().toISOString();

  for (const rule of one.rules) {
    addRun({
      id: newRunId(),
      loop: rule,
      name: 'A yes in a chat',
      do: 'sent',
      at,
      end: at,
      why: 'event',
      ok: true,
      found: true,
      landed: 'sent',
      chat: session.id,
      said: `Said yes: ${listed(one.needs.map(kind => DID[kind]))}, ${one.label}`,
      url: one.url,
    });
  }

  console.log(`[peixairada] chat ${session.id}: said yes for you — ${one.label}`);
  schedulePush(session);
  sayLoops();
  return null;
}

/** What came in the way of one that stands, in words; '' for a word of yours, null for nothing. */
function inTheWay(session, one, now) {
  if (session.lastReplyAt !== one.mark || !answerable(session)) return '';
  const known = prStatus.get(one.url);

  if (!open(known)) return `${one.label} is ${known?.state || 'gone'} by now`;
  if ((known.refs?.headOid || '') !== one.head) return `${one.label} was pushed to since`;
  if (one.asked && now - one.asked > HEARD_MS) return `GitHub did not say how ${one.label} stands`;
  return null;
}

/** The clock: what came in the way of one takes it back, and what is due is typed. The rest of the board's chats are
 *  looked at too, for a question whose PR GitHub had not shown yet as its reply came. */
export async function standingTick() {
  const now = Date.now();

  if (indexing || !store.loaded) return;

  if (rulesOf().length) {
    for (const session of sessions.values()) if (session.closing && session.alive) takeUp(session, now);
  }

  for (const [id, one] of [...held]) {
    const session = sessions.get(id);

    if (one.sending || held.get(id) !== one) continue; // stopped while the one before it was typed

    if (!session) {
      held.delete(id);
      continue;
    }

    const why = inTheWay(session, one, now);

    if (why !== null) back(session, one, why);
    else if (one.goes <= now && !loopRules().paused) {
      if (!one.asked && now - one.goes > LATE_MS) {
        Object.assign(one, { at: now, goes: now + one.hold * MINUTE });
        sayLoops();
        schedulePush(session);
      } else if ((prStatus.get(one.url).checkedAt || 0) < one.at) {
        one.asked ||= now; // it goes once GitHub has said how the PR stands
        queuePr(one.url, 0);
      } else await goes(session, one);
    }
  }

  for (const id of Object.keys(store.left)) if (!sessions.has(id)) delete store.left[id];
  arm();
}

const found = id => {
  const chat = [...held].find(([, one]) => one.id === id)?.[0];
  const session = chat && sessions.get(chat);

  return session ? { session, one: held.get(chat) } : null;
};

/** Whether the turn a chat is in, or ended last, was begun by a standing yes. */
export const saidForYou = session => !!session.typed && YES_WHY.test(session.typed.why);

/** Whether a thing in the outbox is a chat's. */
export const standingAt = id => !!found(id);

/** Send now, pressed. */
export async function sendStanding(id) {
  const { session, one } = found(id);
  const no = await goes(session, one);

  if (no) throw new Error(`not sent: ${no}`);
}

/** Stop, pressed: a question again, and the yes that answered it off. The setup's change, for the route to save. */
export function stopStanding(id) {
  const { session, one } = found(id);

  if (one.sending) throw new Error('it is on its way');
  back(session, one);

  return {
    always: alwaysOf(setup).map(rule => (one.rules.includes(rule.id) ? ruleOff(rule) : rule)),
    loop: null,
  };
}

/** What a standing yes put in the outbox, back as questions. */
export function backChats(rule) {
  for (const [id, one] of [...held]) {
    const session = sessions.get(id);

    if (one.rules.includes(rule) && session && !one.sending) back(session, one);
  }
}

const lineOf = one => ({
  id: one.id,
  what: one.needs[0],
  needs: one.needs,
  label: one.label,
  url: one.url,
  goes: new Date(one.goes).toISOString(),
});

/** What the board is about to answer for you in a chat, for its foot. */
export const standingSaid = session => (held.has(session.id) ? lineOf(held.get(session.id)) : null);

/** The same of every chat, the outbox's lines. */
export const standingsSaid = () =>
  [...held].map(([chat, one]) => ({ ...lineOf(one), chat, says: sessions.get(chat)?.closing || '' }));
