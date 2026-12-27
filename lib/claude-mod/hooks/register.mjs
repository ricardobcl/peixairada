// Slack in the chat itself (2026-12-27): a plugin the board gives the claude of each drawer it starts, with Settings ›
// Slack on (`--plugin-dir`, server/slack/inchat.mjs). A drawer's terminal covers the board's own transcript, and only
// Claude Code draws in it: so a thread its Claude read is a card under the call that read it, a message it drafted a card
// with its words, Copy and Send….
//
// The words are the chat's own: the connector's answers, read as the board reads them (read.mjs). Kept in memory alone.
// What became of a draft, and a send, are the board's (board.mjs): one ask of the board waits for its
// news, and is asked again once answered. With no board the cards stand, and Copy works.
import { askBoard } from './board.mjs';
import { draftCard, threadCard } from './draw.mjs';
import { readThread } from './read.mjs';

const READ = /^mcp__[\w-]*slack[\w-]*__slack_read_thread$/i;
const DRAFT = /^mcp__[\w-]*slack[\w-]*__slack_send_message_draft$/i;
const MANY = 2; // threads read in one go past which each is a line
const NEWS_MS = 6 * 60_000; // longer than the board holds an ask
const AGAIN_MS = [1000, 2000, 5000, 15_000, 30_000];
const SURE_MS = 600; // a double-click on Send… is not a yes to what it asks

const mine = {
  on: true, // Slack is on, as the board last said: it starts no claude with this while it is off
  ws: null, // the workspace, for a link
  term: '',
  listening: false,
  drafts: new Map(), // a draft's call → what the board says of it
  calls: new Map(), // a call answered → what it read or drafted, in the chat's order
  threads: new Map(), // a thread's key → the thread, as last read
  people: new Map(), // somebody's id in Slack → their name, off the threads read
  level: new Map(), // a card → how much of it shows, once you said
  sure: null, // the draft whose Send… was pressed, and when
  copied: null,
  no: new Map(), // a draft → why a press of yours failed
};

const redraw = $ => $.ui.invalidate('ui.render');

const outputText = output =>
  typeof output === 'string'
    ? output
    : (Array.isArray(output) ? output : [output])
        .map(part => (typeof part === 'string' ? part : part?.text || ''))
        .join('');

/** A call of the connector's that was answered, kept once: a thread's read, or a draft's place. */
function noteCall(id, tool, input, output) {
  if (mine.calls.has(id)) return mine.calls.get(id);
  const { channel_id: channel, thread_ts: root } = input || {};
  let call = null;

  if (READ.test(tool)) {
    const thread = readThread(outputText(output), input || {});
    const key = `${channel}:${thread?.messages[0].ts || input?.message_ts}`;

    if (thread) {
      for (const { id: person, who } of thread.messages) if (person && who) mine.people.set(person, who);
      call = { reads: `${channel}:${input.message_ts}`, key, thread, oldest: input.oldest || '' };
      if (!thread.part || !mine.threads.has(key)) mine.threads.set(key, thread);
    }
  } else if (DRAFT.test(tool) && input?.message?.trim()) {
    call = {
      drafts: `${channel}:${root || ''}`,
      text: input.message,
      inThread: !!root,
      to: draftPlace(output, channel),
    };
  }

  mine.calls.set(id, call);
  return call;
}

function draftPlace(output, channel) {
  const kind = channel?.startsWith('C') ? 'channel' : 'dm';

  try {
    const { channel_info: info } = JSON.parse(outputText(output));

    return { kind: info?.is_dm ? 'dm' : kind, name: String(info?.name || '') };
  } catch {
    return { kind, name: '' }; // an error's words: the board says what it knows
  }
}

/** A draft's words as they read in Slack: who they name, where the chat has read of them. What is copied or sent is as written. */
const named = text =>
  text.replace(/<@([UW][A-Z0-9]+)(?:\|([^<>]*))?>/g, (whole, person, name) => {
    const who = name || mine.people.get(person);

    return who ? `@${who}` : whole;
  });

/** Whether a later call did the same again: a thread read once more, or the draft written over. The last has the card. */
function superseded(id, call) {
  let past = false;

  for (const [other, later] of mine.calls) {
    if (other === id) past = true;
    else if (past && later) {
      if (call.drafts && later.drafts === call.drafts) return true;
      if (call.reads && later.reads === call.reads && (!later.oldest || later.oldest === call.oldest)) return true;
    }
  }

  return false;
}

const linkOf = key => {
  const [channel, ts] = key.split(':');

  return mine.ws && ts ? `https://${mine.ws}.slack.com/archives/${channel}/p${ts.replace('.', '')}` : null;
};

/** A press that opens it in Slack, where Settings › Slack says: the board's page does it. */
const opens = ($, link) =>
  link &&
  (() =>
    askBoard($, 'POST', 'api/slack/beside', { term: mine.term, url: link }).catch(error =>
      $.ui.toast(`Not opened: ${error.message}`),
    ));

const levelSet = ($, id) => level => {
  mine.level.set(id, level);
  redraw($);
};

function cardOf($, event, ui, id, call, line) {
  if (call.thread) {
    return threadCard(ui, {
      id,
      thread: call.thread,
      level: mine.level.get(id) || (line ? 'line' : 'short'),
      press: levelSet($, id),
      open: opens($, linkOf(call.key)),
    });
  }

  const board = mine.drafts.get(id);

  return draftCard(ui, {
    id,
    text: named(call.text),
    to: board?.name ? board : call.to,
    board: { inThread: call.inThread, ...board, ...mine.no.get(id) },
    sure: mine.sure?.id === id,
    copied: mine.copied === id,
    does: { ...draftDoes($, event, id, call.text), open: opens($, board?.sent?.link) },
  });
}

function draftDoes($, event, id, text) {
  return {
    sure: async () => {
      if (!mine.no.get(id)?.maybe) mine.no.delete(id); // one that may have gone says so to the end
      mine.sure = { id, at: await $.clock.now() };
      redraw($);
    },
    unsure: () => {
      mine.sure = null;
      redraw($);
    },
    copy: async () => {
      const { isCopied } = await $.ui.copy({ text, surface: event.surface });

      if (!isCopied) return $.ui.toast('It could not be copied');
      mine.copied = id;
      redraw($);

      $.clock.after(2000, () => {
        mine.copied = null;
        redraw($);
      });
    },
    send: async () => {
      if (mine.sure?.id !== id || (await $.clock.now()) - mine.sure.at < SURE_MS) return;
      mine.sure = null;
      mine.no.set(id, { sending: true });
      redraw($);

      try {
        await askBoard($, 'POST', 'api/slack/send', { chat: await $.session.id(), draft: id, text }, 180_000);
        mine.no.delete(id); // the board's news says when, and where it is
      } catch (error) {
        // no answer at all: the board's claude goes on without it
        const maybe = error.maybe || !error.status;

        mine.no.set(id, {
          sending: false,
          maybe,
          error: error.status
            ? error.message
            : 'It may have gone: the board did not answer. Look in Slack before you send it again',
        });
      }

      redraw($);
    },
  };
}

/** The cards of the calls a row stands for. */
function cardsOf($, event, calls) {
  if (!mine.on) return [];
  const ui = $.ui.resolve(event);
  const found = [];

  for (const { tool_use_id: id, tool, input, output, isRunning, isErrored, isInterrupted } of calls) {
    if (!id || isRunning || isErrored || isInterrupted || !(READ.test(tool) || DRAFT.test(tool))) continue;
    const call = noteCall(id, tool, input, output);

    if (call && !superseded(id, call)) found.push([id, call]);
  }

  const line = found.filter(([, call]) => call.thread).length > MANY;

  return found.map(([id, call]) => cardOf($, event, ui, id, call, line));
}

/** Where a call's own row stands for one of these, the card takes its place; ctrl+o shows the row as it is. */
async function drawCalls($, event, next, calls, only) {
  const cards = event.props.isExpanded ? [] : cardsOf($, event, calls);

  if (!cards.length) return next(event);
  const { Box } = $.ui.resolve(event);

  return h(
    Box,
    { flexDirection: 'column' },
    ...(only && cards.length === calls.length ? [] : [await next(event)]),
    ...cards,
  );
}

/** The board's news of this chat, waited for: what became of its drafts. */
async function listen($, seen = '', failed = 0) {
  let wait = 0;

  try {
    const news = await askBoard($, 'GET', `api/slack/chat?term=${mine.term}&seen=${seen}`, null, NEWS_MS);

    failed = 0;

    if (news.seen !== seen) {
      seen = news.seen;
      mine.on = news.on;
      mine.ws = news.ws;
      mine.drafts = new Map(news.drafts.map(draft => [draft.id, draft]));
      redraw($);
    }
  } catch (error) {
    if (error.status === 410) return; // this plugin loaded anew, and that one asks
    wait = AGAIN_MS[Math.min(failed++, AGAIN_MS.length - 1)]; // the board starts again, or is not there
  }

  $.clock.after(wait, () => listen($, seen, failed));
}

/** What the chat had read and drafted before this one drew it: the order says which of two is the later. */
async function lookBack($) {
  const drawn = [...mine.calls];
  const rows = await $.session.messages();

  mine.calls = new Map();

  for (const { toolUses = [] } of Array.isArray(rows) ? rows : []) {
    for (const use of toolUses) {
      if (!use.isError && (READ.test(use.tool) || DRAFT.test(use.tool))) {
        noteCall(use.tool_use_id, use.tool, use.input, use.result ?? use.text);
      }
    }
  }

  for (const [id, call] of drawn) if (!mine.calls.has(id)) mine.calls.set(id, call);
  redraw($);
}

export const register = on => {
  on('session.start', async ($, event, next) => {
    const started = await next(event);

    if (event.isInteractive && !mine.listening) {
      mine.listening = true;
      mine.term = (await $.env.get('PEIXAIRADA_DRAWER')) || '';
      $.clock.after(0, () => lookBack($).catch(() => {})); // the cards stand by the order they are drawn in
      if (mine.term) $.clock.after(0, () => listen($));
    }

    return started;
  });

  on('ui.render', { component: 'ToolGroup' }, ($, event, next) =>
    drawCalls($, event, next, event.props.calls, event.props.isCallsOnly),
  );

  on('ui.render', { component: 'ToolUse' }, ($, event, next) => drawCalls($, event, next, [event.props], true));

  // under a call that stands alone Claude Code draws the answer: the card has it
  on('ui.render', { component: 'ToolResult' }, ($, event, next) => {
    const call = mine.on && !event.props.isExpanded && mine.calls.get(event.props.tool_use_id);

    return call && !superseded(event.props.tool_use_id, call) ? h($.ui.resolve(event).Box, null) : next(event);
  });
};
