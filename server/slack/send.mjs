// A draft, or an answer written in a thread's card (2026-12-28), sent at your press (2026-12-24), through Claude's Slack connector: a small claude that may make one call, once,
// with exactly the place and the words the press had (lib/loopgate), as the loops' approved messages go. What became of
// it is read off the tool's own answer, not off what the claude says. Slack writes "Sent using @Claude" under it.
// Its claude outlives the server: that a send began is on disk before it starts, and off once its end is known, so one
// cut by a restart is said to maybe have gone, and goes again only at a press that knew (2026-12-26).
import { mkdirSync } from 'node:fs';
import { SCRATCH_DIR } from '../env.mjs';
import { newRunId } from '../loops/engine.mjs';
import { runRound } from '../loops/goals/round.mjs';
import { schedulePush } from '../sse.mjs';
import { dropSlack, keepSlack, slackKept } from '../state.mjs';
import { answerKey, answerPlace, answerStands } from './answers.mjs';
import { draftOf, linkIn } from './drafts.mjs';
import { lastTold, toldKey } from './lastword.mjs';
import { withFiles } from './read.mjs';

export const MESSAGE_MAX = 4900; // the connector's own limit is 5000

const NOTE =
  "You make one tool call for the user's board, once, and answer whether it worked. Find the tool with ToolSearch. Every field goes in exactly as given, to the letter: a call that differs is refused. Never call it a second time, whatever it answers.";

const SCHEMA = {
  type: 'object',
  properties: { sent: { type: 'boolean' }, trouble: { type: 'string', description: 'When it was not sent: why' } },
  required: ['sent'],
};

let sending = false; // one at a time, whatever the chat

const said = text => String(text).replace(/\s+/g, ' ').trim().slice(0, 200);

/** Slack asked to post one message: `{link}`, or a throw saying why not — `maybe` on it when it may have gone. */
async function post({ channel, thread, text }) {
  mkdirSync(SCRATCH_DIR, { recursive: true });
  const input = { channel_id: channel, message: text, ...(thread && { thread_ts: thread }) };

  const { answer, error, called } = await runRound(newRunId(), {
    session: '',
    resume: false,
    look: true,
    cwd: SCRATCH_DIR,
    tell: `Call the connector's \`slack_send_message\` once, with exactly this input:\n\n${JSON.stringify(input, null, 2)}`,
    note: NOTE,
    may: { call: { tool: 'slack_send_message', input } },
    schema: SCHEMA,
    model: 'haiku',
    effort: 'low',
  });

  if (called?.made && called.text != null && !called.failed) return { link: linkIn(called.text, channel) };

  if (called?.made) {
    const why = called.text == null ? 'no answer came from Slack' : `Slack answered: ${said(called.text)}`;

    throw Object.assign(new Error(`It may have gone: ${why}. Look in Slack before you send it again`), { maybe: true });
  }

  throw new Error(`Not sent: ${said(answer?.trouble || error || 'its claude made no call')}`);
}

const no = (status, words) => Object.assign(new Error(words), { status });

/** A message of the chat's on its way, one at a time: that it began is kept by `key` till its end is known. `stands(how)`
 *  hears where it is, `{sending}` then `{error, maybe?}`, `went(link)` that it went. */
async function sendOnce(session, { key, place, text, stands, went }) {
  if (!text.trim()) throw no(400, 'there is nothing to send');
  if (text.length > MESSAGE_MAX) throw no(400, `too long for one message: ${text.length} characters of ${MESSAGE_MAX}`);
  if (sending) throw no(409, 'another message is on its way: one at a time');
  const before = slackKept.maybe[key]; // an earlier press may have sent it, whatever becomes of this one

  sending = true;
  stands({ sending: true });
  keepSlack('maybe', key, new Date().toISOString());
  schedulePush(session);

  try {
    const { link } = await post({ ...place, text });

    went(link);
    dropSlack('maybe', key);
    return { link };
  } catch (error) {
    const maybe = !!(error.maybe || before);

    if (!maybe) dropSlack('maybe', key);
    stands({ error: error.message, ...(maybe && { maybe }) });
    throw Object.assign(error, { status: error.status || 502, maybe });
  } finally {
    sending = false;
    schedulePush(session);
  }
}

/** The chat's draft sent with these words, to where the draft goes and nowhere else. Throws, its `status` the route's. */
export async function sendDraft(session, id, text) {
  const bag = session.slack;
  const draft = draftOf(session, id);

  if (!draft) throw no(404, 'that draft is not in this chat');
  if (slackKept.sent[id] || bag.sent.has(id)) throw no(409, 'it was sent already');
  if (draft.files) throw no(409, `it goes ${withFiles(draft.files)}, which only Slack can send: open it there`);

  return sendOnce(session, {
    key: draft.own ? toldKey(session) : id, // a last word's own id is not known to the next server
    place: { channel: draft.channel, thread: draft.thread },
    text,
    stands: how => bag.sending.set(id, how),
    went: link => {
      bag.sending.delete(id);
      if (draft.own) lastTold(session);
      // when, its link, and whether you had changed its words: not the words
      keepSlack('sent', id, { at: new Date().toISOString(), link, ...(text !== draft.text && { edited: true }) });
    },
  });
}

/** Your answer in a thread this chat has, `key` its `channel:ts`: to that thread and nowhere else. */
export async function sendAnswer(session, key, text) {
  const place = answerPlace(session, key);

  if (!place) throw no(404, 'that thread is not in this chat');

  return sendOnce(session, {
    key: answerKey(session, key),
    place,
    text,
    stands: how => answerStands(session, key, how),
    went: link => answerStands(session, key, { sent: { at: new Date().toISOString(), link } }),
  });
}
