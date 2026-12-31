// Slack in the chat itself (2026-12-27): a plugin the board gives the claude of each drawer it starts (`--plugin-dir`,
// server/slack/inchat.mjs), which draws with Settings › Slack on alone. A drawer's terminal covers the board's own transcript, and only
// Claude Code draws in it: so a thread its Claude read is a card under the call that read it, a message it drafted a card
// with its words, Copy and Send…, and a press on a Slack link shows its thread under the message that has it.
//
// The words are the chat's own: the connector's answers, read as the board reads them (read.mjs). Kept in memory alone.
// What became of a draft, a send and a press on a link are the board's (board.mjs): one ask of the board waits for its
// news, and is asked again once answered. With no board the cards stand, and Copy works.
//
// Beside it, whatever Slack is: the tools the board's plugins lend Claude (tools.mjs).
import { askBoard, boardFile } from './board.mjs';
import { draftCard, drawnWith, isLong, placeWords, sayLine, threadCard, whenWords } from './draw.mjs';
import { draftSaid, keptRows, numberOf, threadSaid } from './laid.mjs';
import { filesOf, plainLines, readThread, slackLinks } from './read.mjs';
import { checkLent, drawLent, isLent, lendTools, lentLook, overAsk, runLent, saysLent } from './tools.mjs';
import { withKept } from './under.mjs';
import { thingsIn } from './words.mjs';

const READ = /^mcp__[\w-]*slack[\w-]*__slack_read_thread$/i;
const DRAFT = /^mcp__[\w-]*slack[\w-]*__slack_send_message_draft$/i;
const SEND = /^mcp__[\w-]*slack[\w-]*__slack_send_message$/i;
const LINK = /\.slack\.com\/archives\//;
const LENT = /^mcp__peixairada__/;
const FENCE = /```|~~~/;
const MANY = 2; // threads read in one go past which each is a line
const NEWS_MS = 6 * 60_000; // longer than the board holds an ask
const AGAIN_MS = [1000, 2000, 5000, 15_000, 30_000];
const SURE_MS = 600; // a double-click on Send… is not a yes to what it asks

const mine = {
  on: true, // Slack is on, as the board last said
  ws: null, // the workspace, for a link
  dark: null, // the board's look, as it said: the cards are drawn in it
  me: null, // your id in Slack
  sought: new Set(), // the cards it was looked for with
  term: '',
  listening: false,
  drafts: new Map(), // a draft's call → what the board says of it
  calls: new Map(), // a call answered → what it read or drafted, in the chat's order
  threads: new Map(), // a thread's key → the thread, as last read
  things: null, // where the PRs and tickets they name stand, as the board says
  told: '', // the ones it was told of
  laid: null, // the board draws the cards itself, over ours: `{gen, rows: {[card's number]: rows}}`, or null
  keeps: [], // the rows the board's page needs under a block of a reply (under.mjs)
  unsaid: new Set(), // …and those it is still to be told of
  telling: false,
  said: new Map(), // a card's number → what the board was last told it holds
  people: new Map(), // somebody's id in Slack → their name, off the threads read
  level: new Map(), // a card → how much of it shows, once you said
  seen: new Map(), // a card or a message → the threads it has, and whether it is on screen
  under: new Map(), // a message → the thread shown under it
  sure: null, // the draft whose Send… was pressed, and when
  copied: null,
  no: new Map(), // a draft → why a press of yours failed
  drawn: new Map(), // a card → its tree, as last drawn: gone with whatever changes one
};

const redraw = $ => {
  mine.drawn.clear();
  $.ui.invalidate('ui.render');
};

/** Claude Code's elements in the board's look, as wide as this chat. */
const elementsFor = ($, event) =>
  drawnWith($.ui.resolve(event), {
    dark: mine.dark !== false,
    columns: event.viewport?.columns,
    things: mine.things || {},
  });

/** A card, `draw(ui)`: ours, or, where the board draws its own, the rows that one needs. `holds()` is what the board is
 *  told of it. */
function cardIn($, event, id, holds, draw) {
  const ui = elementsFor($, event);

  if (!mine.laid || !mine.term) return draw(ui);
  const nr = numberOf(id);
  const card = JSON.stringify({ nr, wide: ui.wide, ground: ui.colors.card, ...holds(ui) });

  if (mine.said.get(nr) !== card) {
    mine.said.set(nr, card);
    mine.unsaid.add(nr);
    tellCards($);
  }

  const rows = mine.laid.rows[nr];

  return rows ? keptRows(ui, nr, rows) : draw(ui);
}

/** The cards that changed, told to the board: together, once what is being drawn is. */
function tellCards($) {
  if (mine.telling) return;
  mine.telling = true;

  $.clock.after(10, async () => {
    const nrs = [...mine.unsaid];

    mine.unsaid.clear();
    mine.telling = false;

    await askBoard($, 'POST', 'api/slack/cards', {
      term: mine.term,
      cards: nrs.map(nr => JSON.parse(mine.said.get(nr))),
    }).catch(() => {
      for (const nr of nrs) mine.said.delete(nr); // told again as they are drawn next: the board's news draws them
    });
  });
}

/** Your id in Slack: the connector says it to the model, in what it says of its own sending. Slack is not asked. The
 *  connector comes up some seconds after the chat, or never: looked for a few times, and again with each thread read. */
async function findMe($, tries = 0) {
  if (mine.me) return;
  const send = (await $.tool.list()).find(({ name }) => SEND.test(name));

  mine.me = /user_id is ([UW][A-Z0-9]+)/.exec(send?.description || '')?.[1] || null;
  if (mine.me) redraw($);
  else if (!send && tries < AGAIN_MS.length) $.clock.after(AGAIN_MS[tries], () => lookForMe($, tries + 1));
}

const lookForMe = ($, tries) => findMe($, tries).catch(() => {}); // no id: a name of yours stays a name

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
      files: filesOf(input),
      to: draftPlace(output, channel),
    };
  }

  mine.calls.set(id, call);
  mine.drawn.clear(); // whom it names, or a thread read anew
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

/** The PRs and tickets the threads and drafts name, told to the board: its news says where each stands. */
async function tellThings($) {
  const words = [
    ...[...mine.threads.values()].flatMap(thread => thread.messages.map(message => message.text)),
    ...[...mine.calls.values()].map(call => call?.text || ''),
  ];

  const things = [...new Set(words.flatMap(thingsIn))];
  const told = things.join(' ');

  if (!mine.listening || !mine.term || told === mine.told) return;
  mine.told = told;

  await askBoard($, 'POST', 'api/slack/things', { term: mine.term, things }).catch(() => {
    mine.told = ''; // told again with the board's next news
  });
}

/** A draft's words, whom they mention by name where the chat has read of them: Slack's mark has the id alone. What is
 *  copied or sent is as written. */
const named = text =>
  text.replace(/<@([UW][A-Z0-9]+)>/g, (whole, person) => {
    const who = mine.people.get(person);

    return who ? `<@${person}|${who}>` : whole;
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

const copy = async ($, event, id, text) => {
  const { isCopied } = await $.ui.copy({ text, surface: event.surface });

  if (!isCopied) return $.ui.toast('It could not be copied');
  mine.copied = id;
  redraw($);

  $.clock.after(2000, () => {
    mine.copied = null;
    redraw($);
  });
};

/** A message's plain words, those it is given to Claude with, by who wrote it and where, and its place in Slack. */
function saysOf(message, thread, key) {
  const [channel, root] = key.split(':');
  const words = plainLines(message.text);
  const answer = message.ts && message.ts !== root ? `?thread_ts=${root}&cid=${channel}` : '';
  const at = message.ts && linkOf(`${channel}:${message.ts}`);
  const link = at ? at + answer : null;
  const by = [message.who || 'Somebody', placeWords(thread.place), whenWords(message.at)].filter(Boolean).join(', ');

  return {
    words,
    link,
    give:
      words && [`${by} in Slack:`, ...words.split('\n').map(line => `> ${line}`), ...(link ? [link] : [])].join('\n'),
  };
}

/** What can be done with a message of a thread: its words copied, given to this chat's Claude by the board's own sheet,
 *  which types them unsent, or its place in Slack opened. */
const messageDoes = ($, event, thread, key) => (message, id) => {
  const { words, link, give } = saysOf(message, thread, key);

  const given = () =>
    askBoard($, 'POST', 'api/slack/give', { term: mine.term, title: 'a message in Slack', text: give }).catch(error =>
      $.ui.toast(`Not given: ${error.message}`),
    );

  return [
    words && [mine.copied === id ? 'Copied' : 'Copy', () => copy($, event, id, words)],
    words && mine.term && ['Give to Claude', given],
    link && ['Open', opens($, link)],
  ].filter(Boolean);
};

const levelSet = ($, id) => level => {
  mine.level.set(id, level);
  redraw($);
};

/** A thread's card, under the call that read it or the message that links it. */
function threadIn($, event, id, thread, key, start = 'short') {
  const level = mine.level.get(id) || start;
  const link = linkOf(key);

  return cardIn(
    $,
    event,
    id,
    () =>
      threadSaid({
        ...{ id, key, thread, level, link },
        long: isLong(thread),
        me: mine.me,
        things: mine.things || {},
        says: message => saysOf(message, thread, key),
      }),
    ui =>
      threadCard(ui, {
        ...{ id, thread, level },
        press: levelSet($, id),
        open: opens($, link),
        does: messageDoes($, event, thread, key),
        me: mine.me,
      }),
  );
}

function draftIn($, event, id, call) {
  const board = mine.drafts.get(id);
  const to = board?.name ? board : call.to;
  const text = named(call.text);

  const draw = ui =>
    draftCard(ui, {
      ...{ id, text, to },
      board: { inThread: call.inThread, files: call.files, ...board, ...mine.no.get(id) },
      sure: mine.sure?.id === id,
      copied: mine.copied === id,
      me: mine.me,
      does: { ...draftDoes($, event, id, call.text), open: opens($, board?.sent?.link || board?.url) },
    });

  // one that went is a line, and Claude Code's own does for that
  return board?.sent
    ? draw(elementsFor($, event))
    : cardIn(
        $,
        event,
        id,
        () =>
          draftSaid({
            ...{ id, text: call.text, named: text, to },
            inThread: board?.inThread ?? call.inThread,
            me: mine.me,
            things: mine.things || {},
          }),
        draw,
      );
}

/** A card's tree, built once till something changes. Claude Code asks for a message again at every step of a scroll while
 *  it crosses the edge of the screen, and a long thread unfolded does all along. */
function once(event, id, how, draw) {
  const as = `${how} ${event.surface} ${event.viewport?.columns}`;
  const had = mine.drawn.get(id);

  if (had?.as === as) return had.tree;
  const tree = draw();

  mine.drawn.set(id, { as, tree });
  return tree;
}

function cardOf($, event, id, call, line) {
  if (!call.thread) return once(event, id, 'draft', () => draftIn($, event, id, call));
  mine.seen.set(id, { card: true, keys: [call.key], on: event.props.onScreen, long: isLong(call.thread), line });
  const start = line ? 'line' : 'short';

  return once(event, id, start, () => threadIn($, event, id, call.thread, call.key, start));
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
    copy: () => copy($, event, id, text),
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
  const found = [];
  const known = mine.calls.size;

  for (const { tool_use_id: id, tool, input, output, isRunning, isErrored, isInterrupted } of calls) {
    if (!id || isRunning || isErrored || isInterrupted || !(READ.test(tool) || DRAFT.test(tool))) continue;
    const call = noteCall(id, tool, input, output);

    if (call && !superseded(id, call)) found.push([id, call]);
  }

  if (mine.calls.size > known) tellThings($);

  if (!mine.me && found.length && !mine.sought.has(found.at(-1)[0])) {
    mine.sought.add(found.at(-1)[0]);
    lookForMe($, AGAIN_MS.length);
  }

  const line = found.filter(([, call]) => call.thread).length > MANY;

  return found.map(([id, call]) => cardOf($, event, id, call, line));
}

/** Where a call's own row stands for one of these, the card takes its place; ctrl+o shows the row as it is. */
async function drawCalls($, event, next, calls, only) {
  const rest = calls.filter(call => !isLent(call.tool));

  if (rest.length < calls.length) return drawLent($, event, () => drawCalls($, event, next, rest, false), calls);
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

async function drawSaid($, event, next) {
  const row = await next(event);
  const id = event.requestId;

  mine.seen.set(id, { keys: slackLinks(event.props.text).map(link => link.key), on: event.props.onScreen });
  const under = mine.on && mine.under.get(id);

  if (!under) return row;
  const ui = elementsFor($, event);
  const thread = mine.threads.get(under.key);

  return h(
    ui.Box,
    { flexDirection: 'column' },
    row,
    thread
      ? once(event, id, under.key, () => threadIn($, event, id, thread, under.key))
      : sayLine(ui, under.no || 'Reading the thread in Slack…', !!under.no),
  );
}

/** A message with a block something of the board's stands under. */
function drawKept($, event, next) {
  const own = mine.keeps.filter(keep => keep.uuid === event.requestId && keep.size === event.props.text.length);

  return own.length ? withKept($.ui.resolve(event), event, next, own) : next(event);
}

/** A press on a Slack link in this chat's terminal, as the board heard it: whether it shows here. */
function showHere($, ask) {
  const at = [...mine.seen].filter(([, one]) => one.keys.includes(ask.key) && one.on !== null);
  const card = at.filter(([, one]) => one.card).at(-1);

  if (card) {
    const [id, { long, line }] = card;
    const level = mine.level.get(id) || (line ? 'line' : 'short');

    mine.level.set(id, level === 'line' || (level === 'short' && long) ? 'whole' : 'line');
    redraw($);
    return true;
  }

  const said = at.at(-1);

  if (!said) return false;
  const [id] = said;

  if (mine.under.get(id)?.key === ask.key) mine.under.delete(id);
  else {
    mine.under.set(id, { key: ask.key });
    if (!mine.threads.has(ask.key)) readIt($, id, ask);
  }

  redraw($);
  return true;
}

/** A thread not read in what is drawn here: the board's copy, off an older part of the chat, else Slack's own answer, by
 *  the connector this claude has. The model is not asked, and hears nothing of it. */
async function readIt($, id, { key, channel, thread: root }) {
  const kept = await askBoard(
    $,
    'GET',
    `api/slack/thread?chat=${await $.session.id()}&key=${encodeURIComponent(key)}`,
  ).catch(
    () => null, // not read in this chat, or no board: Slack is asked
  );

  try {
    if (kept?.thread) {
      const { kind, name, count, part, messages } = kept.thread;

      mine.threads.set(key, { place: { kind, name }, count, part, messages });
    } else {
      const tool = (await $.tool.list()).map(one => one.name).find(name => READ.test(name));

      if (!tool) throw new Error('Slack’s connector is not on in this chat: ⌥-click the link to open it');
      const input = { channel_id: channel, message_ts: root };
      const ran = await $.tool.call({ tool, ...input });
      const found = !ran.deny && !ran.isError && readThread(ran.text || outputText(ran.result), input);

      if (!found) {
        throw new Error(`Slack did not give the thread: ${String(ran.deny || ran.text || 'no words').slice(0, 160)}`);
      }

      mine.threads.set(key, found);
      tellThings($);
    }
  } catch (error) {
    const under = mine.under.get(id);

    if (under?.key === key) under.no = error.message;
  }

  redraw($);
}

/** The board's news of this chat, waited for: its drafts, and a press on a link. */
async function listen($, seen = '', failed = 0) {
  let wait = 0;

  try {
    const news = await askBoard($, 'GET', `api/slack/chat?term=${mine.term}&seen=${seen}`, null, NEWS_MS);

    failed = 0;

    if (news.seen !== seen) {
      seen = news.seen;
      if (news.on && !mine.on) $.clock.after(0, () => lookForMe($));
      mine.on = news.on;
      mine.ws = news.ws;
      mine.dark = news.dark ?? mine.dark;
      mine.things = news.things;
      if (news.cards?.gen !== mine.laid?.gen) mine.said.clear(); // a server that knows none of them
      mine.laid = news.cards || null;
      lentLook({ dark: mine.dark });
      if (news.tools) lendTools($, news.tools);
      mine.keeps = news.under || [];
      mine.drafts = new Map(news.drafts.map(draft => [draft.id, draft]));
      redraw($);
    }

    if (!news.things) mine.told = ''; // a server begun since knows of none
    tellThings($);

    if (news.ask) {
      const shown = mine.on && showHere($, news.ask);

      await askBoard($, 'POST', 'api/slack/shown', { ask: news.ask.id, shown });
    }
  } catch (error) {
    if (error.status === 410) return; // this plugin loaded anew, and that one asks
    wait = AGAIN_MS[Math.min(failed++, AGAIN_MS.length - 1)]; // the board starts again, or is not there
  }

  $.clock.after(wait, () => listen($, seen, failed));
}

/** Light or dark before the board said, or with none: Claude Code's own theme, where it is one of the two. */
async function lookOf($) {
  const { value } = (await $.config.list()).find(row => row.key === 'theme') || {};

  mine.dark ??= String(value).startsWith('light') ? false : null;
  lentLook({ dark: mine.dark });
  redraw($);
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
  tellThings($);
  redraw($);
}

export const register = on => {
  on('session.start', async ($, event, next) => {
    const started = await next(event);

    if (event.isInteractive && !mine.listening) {
      mine.listening = true;
      mine.term = (await $.env.get('PEIXAIRADA_DRAWER')) || '';
      const board = await boardFile($).catch(() => null); // none: what it says comes with its news

      mine.on = board?.slack !== false;
      lentLook({ term: mine.term });
      if (mine.term && board?.tools) await lendTools($, board.tools); // before the first prompt
      $.clock.after(0, () => lookBack($).catch(() => {})); // the cards stand by the order they are drawn in
      $.clock.after(0, () => lookOf($).catch(() => {})); // dark, till the board says
      if (mine.on) $.clock.after(0, () => lookForMe($));
      if (mine.term) $.clock.after(0, () => listen($));
    }

    return started;
  });

  on('ui.render', { component: 'ToolGroup' }, ($, event, next) =>
    drawCalls($, event, next, event.props.calls, event.props.isCallsOnly),
  );

  on('ui.render', { component: 'ToolUse' }, ($, event, next) => drawCalls($, event, next, [event.props], true));
  on('ui.render', { component: 'UserMessage', props: { text: LINK } }, drawSaid);
  on('ui.render', { component: 'AssistantMessage', props: { text: LINK } }, drawSaid);
  on('ui.render', { component: 'AssistantMessage', props: { text: FENCE } }, drawKept); // after it, so within it

  // a tool one of the board's plugins lends (tools.mjs)
  on('tool.check', { tool: LENT }, ($, event, next) => (isLent(event.tool) ? checkLent($, event, next) : next(event)));
  on('tool.run', { tool: LENT }, ($, event, next) => (isLent(event.tool) ? runLent($, event) : next(event)));
  on('ui.render', { component: 'AskUserQuestion' }, ($, event, next) => overAsk($, event, next));

  // under a call that stands alone Claude Code draws the answer: the card has it
  on('ui.render', { component: 'ToolResult' }, ($, event, next) => {
    if (saysLent(event.props)) return h($.ui.resolve(event).Box, null);
    const call = mine.on && !event.props.isExpanded && mine.calls.get(event.props.tool_use_id);

    return call && !superseded(event.props.tool_use_id, call) ? h($.ui.resolve(event).Box, null) : next(event);
  });
};
