// A link pasted on the list (2026-12-24): a PR's or a Slack thread's, sent where it belongs with the words you always use
// for that kind of link (the setup's `auto.paste`) — into the chat that has it already, else into a new one in the right
// folder. Nothing begins for HOLD_MS: it stands in the outbox's line meanwhile, where Undo is all it takes.
//   · A PR's chat is its home (ties.mjs); one Claude has in the PRs place, or a loop reviews, is opened there instead.
//   · A thread's chat is the newest one you gave its link to: a chat that only listed it, reading a channel, has not got it.
//   · A new chat's folder is the PR's checkout; for a thread, the last chat's you gave a link of its channel; else the
//     project in view, else none.
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { autoOf } from './auto.mjs';
import { SCRATCH_DIR } from './env.mjs';
import { checkoutOf } from './folders.mjs';
import { placeholder } from './links.mjs';
import { sayLoops } from './loops/engine.mjs';
import { claudeOn } from './loops/goals/desk.mjs';
import { checkoutHere } from './loops/goals/folder.mjs';
import { hiddenRun } from './loops/store.mjs';
import { chatsHolding, prKey, prMatch } from './prs/mentions.mjs';
import { homeChat } from './prs/ties.mjs';
import { setup } from './setup.mjs';
import { forgotten, isRemoved, sessions } from './state.mjs';
import { cannotSay, sayTo } from './terminals/say.mjs';
import { spawnTerm } from './terminals/spawn.mjs';
import { takenIn } from './transcript/text.mjs';

const HOLD_MS = Number(process.env.PASTE_HOLD_MS || 10_000);
const READ_MAX = 12; // chats read for your words, the newest first
const SLACK = /^https:\/\/[\w-]+(?:\.enterprise)?\.slack\.com\/archives\/([A-Z][A-Z0-9]{4,20})\/p(\d{16})(?:\?(\S*))?$/;

/** @typedef {{ kind: 'pr' | 'slack', url: string, label: string, owner?: string, name?: string, channel?: string,
 *    stamps?: string[] }} Link */
/** @typedef {{ id: string, link: Link, words: string, to: string | null, cwd: string, goes: number, timer: any,
 *    error: string }} Paste */

/** What was pasted, when it is one link of a kind the board knows; else null. @returns {Link | null} */
export function linkIn(text) {
  const url = String(text || '').trim();

  if (/\s/.test(url) || url.length > 2000) return null;
  const pr = /^https?:\/\//.test(url) && prMatch(url);

  if (pr?.index === 0) {
    const [, owner, name, number] = pr;

    return { kind: 'pr', url: prKey(owner, name, number), label: `${name}#${number}`, owner, name };
  }

  const slack = SLACK.exec(url);

  if (!slack) return null;
  const root = new URLSearchParams(slack[3] || '').get('thread_ts')?.replace('.', '');

  return {
    kind: 'slack',
    url,
    label: 'a Slack thread',
    channel: slack[1],
    stamps: [...new Set([slack[2], ...(/^\d{16}$/.test(root || '') ? [root] : [])])],
  };
}

const yours = id => {
  const session = sessions.get(id);

  return session && !forgotten(session) && !isRemoved(session) && !hiddenRun(id) ? session : null;
};

/** Whether you gave a chat this link yourself: a line of yours in its transcript has it. */
async function youSaid(session, needles) {
  const stream = createReadStream(session.file, 'utf8');

  try {
    for await (const raw of createInterface({ input: stream, crlfDelay: Infinity })) {
      if (!/"type":"(user|queued_command)"/.test(raw) || !needles.some(needle => raw.includes(needle))) continue;

      try {
        const line = JSON.parse(raw);
        const { type, isMeta, isSidechain, message } = takenIn(line) || line;

        if (type !== 'user' || isMeta || isSidechain) continue;

        const said =
          typeof message?.content === 'string'
            ? message.content
            : (message?.content || []).map(block => (block?.type === 'text' ? block.text : '')).join('\n');

        if (needles.some(needle => said.includes(needle))) return true;
      } catch {
        // a line cut short, or none of Claude Code's: no word of yours
      }
    }
  } catch {
    return false; // a file gone since
  } finally {
    stream.destroy();
  }

  return false;
}

/** The newest chat you gave one of these to, of those whose transcripts hold it at all. */
async function toldChat(tails, needles) {
  const ids = new Set((await Promise.all(tails.map(tail => chatsHolding('slack.com', Buffer.from(tail))))).flat());

  const chats = [...ids]
    .map(yours)
    .filter(Boolean)
    .sort((left, right) => (right.lastActivity || '').localeCompare(left.lastActivity || ''));

  for (const session of chats.slice(0, READ_MAX)) if (await youSaid(session, needles)) return session;
  return null;
}

/** @param {Link} link */
const threadChat = ({ channel, stamps }) => {
  const tails = stamps.map(stamp => `/archives/${channel}/p${stamp}`);

  return toldChat(tails, tails);
};

/** @param {Link} link */
const channelChat = ({ channel }) => toldChat([`/archives/${channel}`], [`/archives/${channel}/`]);

/** A chat's project folder: its worktree's repo, not the worktree. */
const folderOf = session => {
  const cwd = (session?.cwd || '').replace(/\/\.claude\/worktrees\/.*$/, '');

  return cwd && cwd !== SCRATCH_DIR ? checkoutOf(cwd) || cwd : null;
};

/** @type {Map<string, Paste>} */
const pastes = new Map();

const later = paste => {
  paste.goes = Date.now() + HOLD_MS;
  paste.timer = setTimeout(goes, HOLD_MS, paste);
};

/** What was pasted, on its way: where it goes, and in how long. Null when it is no link of the board's to send;
 *  `{ desk }` for a PR that Claude has already, to be opened. @param {string} cwd the project in view, '' for all */
export async function pasted(text, cwd = '') {
  const link = linkIn(text);

  if (!link) return null;
  if (link.kind === 'pr' && claudeOn(link.url)) return { desk: link.url };

  if ([...pastes.values()].some(one => one.link.url === link.url && !one.error)) {
    throw new Error('it is on its way already');
  }

  const chat = link.kind === 'pr' ? yours(homeChat(link.url)?.id) : await threadChat(link);

  const here = chat
    ? null
    : link.kind === 'pr'
      ? checkoutHere({ owner: link.owner, name: link.name })
      : folderOf(await channelChat(link));

  /** @type {Paste} */
  const paste = {
    id: `p${randomUUID().replaceAll('-', '').slice(0, 12)}`,
    link,
    words: `${autoOf(setup).paste[link.kind]} ${link.url}`.trim(),
    to: chat?.id || null,
    cwd: here || (chat ? chat.cwd : cwd) || SCRATCH_DIR,
    goes: 0,
    timer: null,
    error: '',
  };

  pastes.set(paste.id, paste);
  later(paste);
  sayLoops();
  return { id: paste.id };
}

/** Its time came, or you pressed Send now. */
async function goes(paste) {
  clearTimeout(paste.timer);
  paste.goes = 0;
  let error;

  try {
    error = await give(paste);
  } catch (failed) {
    error = failed.message;
  }

  if (error) {
    paste.error = error;
    console.error(`[peixairada] a pasted link did not go — ${error}`);
  } else pastes.delete(paste.id);

  sayLoops();
}

/** Into its chat, or a new one. Answers why not. */
async function give({ to, words, cwd }) {
  const session = to && sessions.get(to);

  if (session) return cannotSay(session) || (await sayTo(session, words)).error;
  const newId = randomUUID();

  placeholder(newId, cwd);
  const spawned = await spawnTerm({ cwd, prompt: words, newId });

  if (spawned.code === 201) return null;
  sessions.delete(newId);
  return spawned.error || 'no chat could be started';
}

/** Undo or Send now on a pasted link. False when `id` is none of them. */
export async function actOnPaste(id, act) {
  const paste = pastes.get(id);

  if (!paste) return false;

  if (act === 'stop') {
    if (!paste.goes && !paste.error) throw new Error('it has gone already');
    clearTimeout(paste.timer);
    pastes.delete(id);
    sayLoops();
    return true;
  }

  if (!paste.goes && !paste.error) throw new Error('it is on its way');
  paste.error = '';
  await goes(paste);
  if (paste.error) throw new Error(paste.error);
  return true;
}

/** The links on their way, for the page: the outbox's first lines. */
export const pastesSaid = () =>
  [...pastes.values()].map(({ id, link, words, to, cwd, goes: at, error }) => ({
    id,
    paste: link.kind,
    label: link.label,
    url: link.url,
    words: words.slice(0, -link.url.length).trim(),
    to,
    cwd,
    goes: at ? new Date(at).toISOString() : null,
    error,
  }));
