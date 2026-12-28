// One row of the PRs place (2026-12-22), pure: what a search and a look say of a PR, turned into whose turn it is,
// which of the four things there is to do, and why in a few plain words. No clock, no GitHub, no state in here.
//   tab    yours — it waits on you · theirs — on someone else · done — merged or closed within the day
//   group  yours: reply · fix · review · merge, what the place sorts by; theirs: mine · others · draft
//   who    who waits on you, a login and a face; null for a PR of yours that only you can move
//   talk   how many comments and threads wait on you, as far as the board has read them
//   old    no news in two weeks: folded, and never what lights the rail
//   away   put away till something new happens (`awayKey` says what "new" is)

/** @typedef {{ url: string, repo: string, number: number, title: string, author: string, avatar: string | null,
 *    mine: boolean, asked: boolean, draft: boolean, updated: string, created: string, checks: string | null,
 *    goneAt?: number }} Light what a search, or a chat, says of a PR; `goneAt` since when no search has it */

export const OLD_MS = 14 * 24 * 60 * 60_000;
export const DONE_MS = 24 * 60 * 60_000;

export const GROUPS = ['reply', 'fix', 'review', 'merge'];

const people = list => (list.length > 2 ? `${list[0]} and ${list.length - 1} others` : list.join(' and '));
const count = (number, one) => (number === 1 ? `a ${one}` : `${number} ${one}s`);

/** Someone else's PR: whether the author changed it after you approved it. */
const afterYes = facts => /^(APPROVED|DISMISSED)$/.test(facts.reviewed?.state || '');

/** What there is to do and why, off a PR's step (prStep) and the facts under it, in the place's own words. */
function said(info) {
  const { facts, step } = info;
  const reasons = facts.r || {};
  const base = facts.base || 'its base';
  const author = facts.author || 'its author';

  if (step.k === 'reply') {
    const waits = info.threads?.wait || 0;

    if (reasons.changes?.length) return `${people(reasons.changes)} asked for changes`;
    if (reasons.talk === 1) return `${people(reasons.talkBy)} commented`;
    if (reasons.talk) return `${reasons.talk} comments from ${people(reasons.talkBy)}`;
    if (waits) return `${count(waits, 'comment')} wait${waits === 1 ? 's' : ''} on you`;
    if (reasons.pushed) return `${reasons.pushed} pushed to it`;
  }

  if (step.k === 'fix') {
    if (facts.checks === 'fail') {
      return facts.merge.conflict ? `a check fails and it conflicts with ${base}` : 'a check fails';
    }

    return facts.merge.conflict ? `it conflicts with ${base}` : `it’s behind ${base}`;
  }

  if (step.k === 'review') {
    if (reasons.pushed) return afterYes(facts) ? 'changed after you approved' : 'changed since your review';
    if (reasons.again) return `${author} asked you again`;
    return `${author} asked you`;
  }

  if (step.k === 'merge') return facts.by.length ? `${people(facts.by)} approved it` : 'no review was asked';
  return step.why;
}

/** Who waits on you: whoever wrote, the longest there when several did, or pushed; the author, for a review. A check to
 *  fix and a merge of your own keep nobody. */
function whoWaits(info, mine, author) {
  if (info?.step?.k !== 'reply') return mine ? null : author;
  const { changes, talkBy, pushed } = info.facts?.r || {};

  return changes?.[0] || talkBy?.[0] || info.threads?.by?.[0] || pushed || (mine ? null : author);
}

/** What says a PR put away has something new: its step, its head, whatever came round on it, and Claude's work on it. */
const awayKey = (group, info, turnKey, claude) =>
  [group, info?.refs?.headOid || '', turnKey || '', info?.facts?.askedAt || '', claude?.n || ''].join('|');

/** What Claude's work on a PR leaves to do, over whatever GitHub says of it: a review or a fix that waits on you. */
function claudeSays(claude) {
  if (claude?.state === 'ready') {
    if (claude.kind === 'fix') return ['fix', 'Claude’s fix is ready'];
    const points = claude.points ? `${claude.points} ${claude.points === 1 ? 'point' : 'points'}` : '';

    return ['review', `Claude read it: ${points || (claude.event === 'COMMENT' ? 'a comment' : 'ready')}`];
  }

  const group = claude?.kind === 'fix' ? 'fix' : 'review';

  if (claude?.state === 'ask') return [group, 'Claude asks you something'];
  if (claude?.state === 'failed') return [group, `Claude’s ${group} did not finish`];
  return null;
}

/**
 * @param {Light} light
 * @param {any} info what the board knows of it from a look (prStatus), or null for none yet
 * @param {{ now?: number, turnKey?: string, awayAs?: string | null, claude?: any, chat?: any }} [more]
 */
export function deskRow(
  light,
  info,
  { now = Date.now(), turnKey = '', awayAs = null, claude = null, chat = null } = {},
) {
  const facts = info?.facts || null;
  const step = info?.step || null;
  const mine = facts ? facts.mine : light.mine;
  const state = info?.state || (light.draft ? 'draft' : 'open');
  const updated = [light.updated, info?.updated].filter(Boolean).sort().at(-1) || '';
  const checks = facts ? facts.checks : light.checks;
  const author = facts?.author || light.author;
  let tab = 'theirs';
  let group = state === 'draft' && mine ? 'draft' : mine ? 'mine' : 'others';
  let why = '';

  if (state === 'merged' || state === 'closed') {
    tab = 'done';
    group = 'done';
    why = state;
  } else if (facts && step) {
    why = said(info);

    if (GROUPS.includes(step.k)) {
      tab = 'yours';
      group = step.k;
    }
  } else if (light.asked && !light.draft) {
    // asked by name and not looked at yet: a first review, as far as a search can say
    tab = 'yours';
    group = 'review';
    why = `${author} asked you`;
  }

  // a review nobody can finish yet is its author's turn
  if (group === 'review' && (state === 'draft' || checks === 'fail')) {
    tab = 'theirs';
    group = 'others';
    why = `${why}, but ${state === 'draft' ? 'it’s a draft' : 'its checks fail'}`;
  }

  const work = tab === 'done' ? null : claudeSays(claude);

  if (work) {
    tab = 'yours';
    [group, why] = work;
  }

  const waiter = tab === 'yours' ? whoWaits(info, mine, author) : null;

  const who = waiter && {
    login: waiter,
    avatar:
      (info?.people || []).find(person => person.login === waiter)?.avatar || (waiter === author ? light.avatar : null),
  };

  const key = tab === 'yours' ? awayKey(group, info, turnKey, claude) : '';
  const quiet = now - (Date.parse(updated) || 0) > OLD_MS;

  const at =
    group === 'reply' || (group === 'review' && facts?.r?.pushed)
      ? info?.turn?.at || updated
      : (group === 'review' && !work && facts?.askedAt) || updated;

  return {
    url: light.url,
    repo: light.repo,
    number: light.number,
    title: info?.title || light.title,
    author,
    bot: !!facts?.bot, // its author is no person: nobody waits (server/fish/model.mjs)
    avatar: light.avatar,
    mine,
    state,
    tab,
    group,
    why,
    who,
    talk: tab === 'yours' ? Math.max(info?.threads?.wait || 0, facts?.r?.talk || 0) : 0,
    at,
    updated,
    old: quiet && !work,
    away:
      tab === 'yours'
        ? awayAs === key || (!!awayAs && !facts) // not looked at yet: it stands
        : !!info?.turn?.waived && tab === 'theirs',
    key,
    checks,
    head: info?.refs?.headOid || null,
    stack: info?.stack || null,
    refs: info?.refs ? { head: info.refs.head, base: info.refs.base } : null,
    looked: !!facts,
    chat,
    claude: claude && {
      kind: claude.kind,
      state: claude.state,
      loop: claude.loop,
      item: claude.item,
      since: claude.since,
      ...(claude.goes && { goes: claude.goes }),
      ...(claude.early && { early: true }),
    },
  };
}

/** Whether a row waits on you now: what the rail's dot and Your turn's number go by. */
export const waits = row => row.tab === 'yours' && !row.old && !row.away && !atWork(row);

/** Claude is at it, or what it wrote goes without you: nothing for you to do until it ends. */
export const atWork = row => ['work', 'line', 'out'].includes(row.claude?.state);
