// The outbox (2026-12-23): what the board sends on GitHub without asking waits here first, in sight, and goes unless you
// stop it. Two things let it go alone: a loop of yours whose `asks` says so (reviews.mjs), and a standing yes of yours
// (the setup's `auto.always`), given beside an answer: this kind of thing, in this PR, repo or org, after so many minutes.
//   · A thing in it is a question still (its item asks, `item.out` says when it goes), so what you press on it, a push of
//     its author's or a server restarted finds it as it was. It goes by the road your press takes: write.mjs, answerItem.
//   · Whether it may go is asked again until it does: a loop switched off or told to ask, or a push of its author's, makes
//     it a question.
//   · Stop takes the yes back with it: that kind asks again from then on, and the thing is a question in front of you.
//   · What GitHub refuses is a question again. While every loop is paused nothing goes; one the Mac slept past waits its
//     whole time again, since nobody could have seen it.
// A chat's question answered on a standing yes waits here too, by a clock of its own (standing.mjs).
// It also counts your yeses in a row, for the one offer of a standing yes (YES_MIN).
import { randomUUID } from 'node:crypto';
import { alwaysOf } from '../auto.mjs';
import { prKey } from '../prs/mentions.mjs';
import { approve, postClaude, pushClaude } from '../prs/write.mjs';
import { setup } from '../setup.mjs';
import { everyLoop, loopRules, newRunId, sayLoops } from './engine.mjs';
import { alertAsk, answerItem } from './goals/engine.mjs';
import { goalOf, patchItem } from './goals/items.mjs';
import { prParts, reviews } from './goals/kinds.mjs';
import { postsAlone } from './goals/reviews.mjs';
import { addRun, patchRun, runsOf, saveStore, store } from './store.mjs';

const MINUTE = Number(process.env.OUTBOX_MINUTE_MS || 60_000);
const HOLD = 5; // minutes, for what a loop posts on its own `asks`
const LATE_MS = MINUTE; // past its time by more: the Mac slept, or no server ran
const YES_MIN = 5;

/** @typedef {import('./model.mjs').Loop & { desk?: boolean }} Loop */
/** @typedef {import('./goals/items.mjs').Item} Item */

/** What a question would send, as a standing yes names it: `changes` · `comment` · `approve` · `push`, or null. */
export function sendsOf(item) {
  const { ask } = item;

  if (!ask || !prParts(item.url || '')) return null;
  if (ask.kind === 'push' || ask.kind === 'answers') return 'push';
  if (ask.kind !== 'review') return null;
  return { REQUEST_CHANGES: 'changes', APPROVE: 'approve', '': 'approve' }[ask.event || ''] || 'comment';
}

const repoOf = item => {
  const pr = prParts(item.url);

  return `${pr.owner}/${pr.name}`;
};

/** Whether a standing yes reaches a PR: `where` is one PR, a repo or an org. */
export function reaches(where, url) {
  const pr = prParts(url);

  if (!pr) return false;
  const repo = `${pr.owner}/${pr.name}`;

  return [pr.owner, repo, `${repo}#${pr.number}`].some(one => one.toLowerCase() === where.toLowerCase());
}

const ruleFor = (what, url) =>
  alwaysOf(setup).find(rule => rule.on !== false && !rule.chats && rule.what === what && reaches(rule.where, url)) ||
  null;

/** What of Claude's goes on a PR by a standing yes of yours, and after how many minutes, as its row in PRs
 *  carries it: `{ yeses: { changes: 5 } }`, or nothing. */
export function yesesOn(url) {
  const all = ['changes', 'comment', 'approve', 'push'].map(what => [what, ruleFor(what, url)?.hold]);
  const given = all.filter(([, hold]) => hold);

  return given.length ? { yeses: Object.fromEntries(given) } : {};
}

/** How long a question waits in the outbox before it goes, and on whose word, or null: it asks. Asked again till it goes
 *  (takeBack): a loop switched off sends nothing, on a standing yes neither, nor does what its author has pushed over. */
function goesAlone(loop, item) {
  const what = sendsOf(item);

  if (!what || (!loop.on && !loop.desk) || item.news) return null;
  const rule = ruleFor(what, item.url);

  if (rule) return { hold: rule.hold, rule: rule.id };

  // a rebase git had no question about, which its loop lets go
  if (loop.goal === 'rebase' && what === 'push' && item.data?.clean && !loop.args.asks) {
    return { hold: HOLD, rule: null };
  }

  return !loop.desk && reviews(loop) && postsAlone(loop, item.ask.event) ? { hold: HOLD, rule: null } : null;
}

/** Every thing in it, the first to go leading: `[loop, item]`. */
const waiting = () =>
  everyLoop()
    .filter(loop => loop.do === 'goal')
    .flatMap(loop => goalOf(loop.id).items.map(item => /** @type {[Loop, Item]} */ ([loop, item])))
    .filter(([, item]) => item.out && item.state === 'ask')
    .sort(([, left], [, right]) => left.out.goes - right.out.goes);

let timer = null;
const sending = new Set();

function arm() {
  clearTimeout(timer);
  const [first] = waiting();

  if (first) timer = setTimeout(outboxTick, Math.min(Math.max(20, first[1].out.goes - Date.now()), 30_000));
}

/** A question of a round's just written: into the outbox when it may go alone. True when it went there. */
export function intoOutbox(loop, item, now = Date.now()) {
  const alone = item.state === 'ask' && !item.out && goesAlone(loop, item);

  if (!alone) return false;
  patchItem(loop.id, item, { out: { at: now, goes: now + alone.hold * MINUTE, hold: alone.hold, rule: alone.rule } });
  arm();
  return true;
}

const SENT = { changes: 'Asked for changes', comment: 'Commented', approve: 'Approved', push: 'Pushed' };

/** Sent, by the road your own press takes. Throws what GitHub or the board said no to. */
async function send(loop, item) {
  const head = item.saw?.head || '';

  if (!loop.desk) {
    return answerItem(loop, item, { choice: item.ask.kind === 'push' ? 'push' : 'post' }, { alone: true });
  }

  const pr = prParts(item.url);
  const url = prKey(pr.owner, pr.name, pr.number);

  if (item.ask.kind !== 'review') return pushClaude(url, { head, answers: [] }, true);
  if (!item.ask.event) return approve(url, head);
  const event = item.ask.event === 'THREADS' ? 'COMMENT' : item.ask.event;

  return postClaude(url, { head, event, points: [], body: null }, true);
}

/** One thing sent now: its time came, or you pressed Send now. */
async function goes(loop, item) {
  if (sending.has(item.id)) return;
  sending.add(item.id);
  const what = sendsOf(item);
  const { rule } = item.out;

  item.out = { ...item.out, sending: true };
  saveStore(true); // at once: a restart in the middle of it finds it by this (cutShort)
  const last = runsOf(loop.id).findLast(run => run.item === item.id);

  try {
    await send(loop, item);
    item.out = null;

    if (last && item.state !== 'work') {
      patchRun(last, { said: `${last.said || ''} ${what === 'push' ? 'Pushed' : 'Posted'} without asking.`.trim() });
    }

    if (rule && item.state !== 'work') {
      addRun({
        id: newRunId(),
        loop: rule,
        name: 'Without asking',
        do: 'sent',
        at: new Date().toISOString(),
        end: new Date().toISOString(),
        why: 'event',
        ok: true,
        found: true,
        landed: 'sent',
        said: `${SENT[what]}: ${item.title}`,
        url: item.url,
      });
    }
  } catch (error) {
    // nothing went, or not all of it: a question after all
    patchItem(loop.id, item, {
      out: null,
      ...(item.state === 'ask' && { said: `It could not post: ${error.message}` }),
    });

    if (item.state === 'ask') alertAsk(loop, goalOf(loop.id), item);
  } finally {
    sending.delete(item.id);
    saveStore();
    sayLoops();
  }
}

/** What the server before this one was sending as it went: it may be on GitHub, so it is never sent again by itself. */
function cutShort() {
  for (const [loop, item] of waiting()) {
    if (!item.out.sending || sending.has(item.id)) continue;

    patchItem(loop.id, item, {
      out: null,
      said: 'The board restarted as this went, so it may be on GitHub already: look there first.',
    });

    alertAsk(loop, goalOf(loop.id), item);
  }
}

/** What would not go in by now, back as a question: its loop switched off or told to ask, its PR pushed to. */
function takeBack() {
  for (const [loop, item] of waiting()) {
    if (sending.has(item.id) || goesAlone(loop, item)) continue;
    patchItem(loop.id, item, { out: null });
    sayLoops();
  }
}

const found = itemId => waiting().find(([, item]) => item.id === itemId) || null;

/** The clock, and a loop just changed: what may not go any more is a question, what is due goes, one after the other. */
export async function outboxTick() {
  const now = Date.now();

  cutShort();
  takeBack();

  for (const [, { id }] of waiting()) {
    const one = loopRules().paused ? null : found(id); // as it is by now: sending the one before it took a while

    if (!one || sending.has(id)) continue; // stopped meanwhile, or paused
    const [loop, item] = one;
    const { out } = item;

    if (out.goes > now) break;
    if (!goesAlone(loop, item)) continue; // changed as the one before it went: takeBack has it next

    if (now - out.goes > Math.max(LATE_MS, 60_000)) {
      patchItem(loop.id, item, { out: { ...out, at: now, goes: now + out.hold * MINUTE } });
      sayLoops();
    } else await goes(loop, item);
  }

  arm();
}

/** Send now, pressed. */
export async function sendNow(itemId) {
  const one = found(itemId);

  if (!one) throw new Error('it is not in the outbox any more');
  await goes(...one);
  if (one[1].state === 'ask') throw new Error(one[1].said);
}

/**
 * Stop: back in front of you, and that kind asks again. Answers the setup's change — the standing yes off, or the loop
 * that asks before it posts from now on — for the route to save.
 * @returns {{ always?: any[], loop?: Loop }}
 */
export function stopOut(itemId) {
  const one = found(itemId);

  if (!one) throw new Error('it is not in the outbox any more');
  if (sending.has(itemId)) throw new Error('it is on its way');
  const [loop, item] = one;
  const { rule } = item.out;

  if (rule) {
    backAll(rule);
    return { always: alwaysOf(setup).map(had => (had.id === rule ? ruleOff(had) : had)) };
  }

  const approves = sendsOf(item) === 'approve';

  for (const other of goalOf(loop.id).items) {
    if (other.out && !other.out.rule && (!approves || sendsOf(other) === 'approve')) {
      patchItem(loop.id, other, { out: null });
    }
  }

  arm();
  const asks = loop.goal === 'rebase' ? 'push' : approves ? 'approve' : undefined;

  return { loop: { ...loop, args: { ...loop.args, asks } } };
}

/** What a standing yes put in the outbox, back as questions. */
export function backAll(rule) {
  for (const [loop, item] of waiting()) if (item.out.rule === rule) patchItem(loop.id, item, { out: null });
  arm();
}

/** A standing yes switched off: kept, for its sentence in Loops, and heard by nothing. */
export const ruleOff = rule => ({ ...rule, on: false, offAt: new Date().toISOString() });

/** A standing yes as the page gives it, whole. */
export const newRule = ({ what, where, hold, chats }) => ({
  id: `always-${randomUUID().slice(0, 8)}`,
  what,
  where,
  hold,
  ...(chats && { chats: true }),
  since: new Date().toISOString(),
});

// ---- your yeses in a row -------------------------------------------------------------------------------------------------

/** An answer of yours to what a question would send, counted: a plain yes is one more, an edit or a no begins anew. */
export function noteYes(item, { choice, points = [], body = null, event = null }) {
  const what = sendsOf(item);

  if (!what) return;
  const { ask } = item;
  const had = (store.yes[`${what} ${repoOf(item)}`] ||= { n: 0 });
  const was = new Map((ask.points || []).map(point => [point.id, point]));

  const plain =
    (choice === 'post' || choice === 'push') &&
    !points.some(
      point => point.drop || (point.text != null && point.text.trim() !== String(was.get(point.id)?.text ?? '').trim()),
    ) &&
    (body == null || body.trim() === String(ask.body || '').trim()) &&
    (!event || !ask.event || event === ask.event);

  if (had.n >= YES_MIN) had.told = true; // the offer stood beside this one: said once
  had.n = plain ? had.n + 1 : 0;
}

/** What Always would cover from a question, for the page to offer: null for one the board sends nothing of. */
export function alwaysFor(item) {
  const what = item.state === 'ask' ? sendsOf(item) : null;

  if (!what || ruleFor(what, item.url)) return null;
  const pr = prParts(item.url);
  const repo = repoOf(item);
  const yes = store.yes[`${what} ${repo}`];

  return { what, org: pr.owner, repo, pr: `${repo}#${pr.number}`, offer: yes?.n >= YES_MIN && !yes.told ? yes.n : 0 };
}

/** The outbox for the page: what goes, where, when, and whose word lets it. */
export const outboxSaid = () =>
  waiting().map(([loop, item]) => {
    const { ask } = item;

    return {
      id: item.id,
      loop: loop.id,
      desk: !!loop.desk,
      name: loop.desk ? '' : loop.name,
      title: item.title,
      sub: item.sub || '',
      url: item.url,
      what: sendsOf(item),
      points: ask.points?.length || 0,
      goes: new Date(item.out.goes).toISOString(),
      rule: item.out.rule,
    };
  });
