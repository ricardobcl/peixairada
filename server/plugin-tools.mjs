// What a plugin lends Claude (`ctx.tool`, API 13, 2026-12-28): a tool in the chats the board starts, by the board's own
// plugin of Claude Code (lib/claude-mod/hooks/tools.mjs), as `mcp__peixairada__<plugin>_<name>`. The plugin says whether a
// call asks you first, and the question's words; **the answers and what they do are the board's**, the same for every tool.
//
// A call comes twice. Asked (`askTool`): run it unasked, put this question up, or a no with its reason. Then `runTool`, once
// a call, with the input the question was put for and never another. In a turn no word of yours began nothing asks and
// nothing runs: Claude ends its answer with the question. What a tool answers goes through this server and stays nowhere
// in it: no log, no state, no index has a row, a query or an error's words.
//
// The board lends some of its own the same way (`lendOwn`, 2026-12-29: a goal's, server/goal/tools.mjs), run here and
// never asked first: each writes nothing but the board's own record.
import { execFileP, ROOT } from './env.mjs';
import { newsAgain } from './slack/inchat.mjs';
import { terms } from './terminals/terms.mjs';
import { unseenEach, unseenOut } from './terminals/typable.mjs';
import { join } from 'node:path';

const SHORT = /^[a-z][a-z0-9_]{0,30}$/;
const LONGEST = 64 - 'mcp__peixairada__'.length; // the API's own limit for a tool's name
const TITLE = 80;
const WHY = 200;
const CHIP = 12;
const AROUND = 11; // rows of Claude Code's dialog that are not the question, and those under the chat's header
const ROWS = 500;
const COLUMNS = 60;
const CELL = 2000;
const WHOLE = 100_000; // characters of an answer: what Claude reads of it stays in its context
const KEEP_MS = 24 * 3600_000; // a question may wait a night

/** @type {Map<string, Map<string, any>>} a plugin's name → its tools by their short names */
const lent = new Map();

/** @typedef {{ name: string, title: string, description: string, input: any,
 *    run: (input: any, at: { chat: string, prompt: string }) => any }} OwnTool `prompt`: the id of the one it answers */

/** @type {Map<string, OwnTool>} the board's own, by name */
const own = new Map();
const calls = new Map(); // `<drawer> <call>` → what was asked of it, until it runs

const OF_THE_BOARD =
  'The board may put a question to the user first, where they type, and answers for them while they are away: call it and it sorts that out. A no is an answer: do not look for another way to the same thing.';

/** Tools of the board's own, lent or taken back (`on`). No plugin's takes the name of one. @param {OwnTool[]} tools */
export function lendOwn(tools, on = true) {
  for (const tool of tools) {
    if (on) own.set(tool.name, tool);
    else own.delete(tool.name);
  }

  newsAgain();
}

/** The tools as a chat's Claude is offered them: by name, whichever plugin came up first. */
export const toolsLent = () =>
  [
    ...[...own.values()].map(({ name, title, description, input }) => ({ name, title, description, input })),
    ...[...lent].flatMap(([plugin, tools]) =>
      [...tools.values()]
        .filter(({ name }) => !own.has(`${plugin}_${name}`))
        .map(({ name, title, description, input }) => ({
          name: `${plugin}_${name}`,
          title,
          description: `${description}\n\n${OF_THE_BOARD}`,
          input,
        })),
    ),
  ].sort((one, two) => (one.name < two.name ? -1 : 1));

const oneLine = (text, most) => {
  const line = unseenEach(String(text ?? ''), () => '')
    .replace(/\s+/g, ' ')
    .trim();

  return line.length > most ? `${line.slice(0, most - 1)}…` : line;
};

/** Why a tool a plugin said is none, or ''. */
function toolWhy(plugin, { name, title, description, input }) {
  if (!SHORT.test(name)) return 'its name is a-z, 0-9 and _';
  if (`${plugin}_${name}`.length > LONGEST) return `its name and the plugin’s are over ${LONGEST} letters together`;
  if (!title || title !== oneLine(title, 64)) return 'its title is one line of 64 letters at most';
  if (typeof description !== 'string' || !description.trim() || description.length > 3000) return 'no description';
  if (input?.type !== 'object' || typeof input.properties !== 'object') return 'its input is a schema of an object';

  const taken = Object.keys(input.properties).find(key =>
    /^(?:tool|tool_use_id|agentId|consent|requestMeta)$/.test(key),
  );

  return taken ? `its input cannot name a “${taken}”` : '';
}

/** One tool of a plugin's, said as it starts, or again in other words. */
export function toolSaid(plugin, tool) {
  const why = toolWhy(plugin, tool);

  if (why) throw new Error(`the tool ${oneLine(tool.name, 40)}: ${why}`);
  if (!lent.has(plugin)) lent.set(plugin, new Map());
  if (JSON.stringify(lent.get(plugin).get(tool.name)) === JSON.stringify(tool)) return;
  lent.get(plugin).set(tool.name, tool);
  newsAgain();
}

/** Only these of a plugin's tools are there; none, once it is off. */
export function toolsOnly(plugin, names = []) {
  const tools = lent.get(plugin);
  const gone = [...(tools?.keys() || [])].filter(name => !names.includes(name));

  if (!gone.length) return;
  for (const name of gone) tools.delete(name);
  if (!tools.size) lent.delete(plugin);
  newsAgain();
}

/** Only these plugins are on. */
export function toolsOf(plugins) {
  for (const plugin of [...lent.keys()]) if (!plugins.includes(plugin)) toolsOnly(plugin);
}

// ---- a call ----

/** The plugin's process asked, as server/plugins.mjs does it: its answer's body, or a throw in its words.
 *  @type {(plugin: string, message: any) => Promise<any>} */
let useTool = null;

export const setUseTool = use => {
  useTool = use;
};

function toolOf(full) {
  for (const [plugin, tools] of lent) {
    const tool = full.startsWith(`${plugin}_`) && tools.get(full.slice(plugin.length + 1));

    if (tool) return { plugin, tool };
  }

  return null;
}

/** Whether nobody is here: no word of yours began the turn at work. Read in a process of its own, as the gate reads it
 *  (lib/keepgate/turn.mjs): it waits for the prompt's line, and a long turn is megabytes. Not known is nobody. */
const nobodyHere = (path, chat, prompt) =>
  execFileP(process.execPath, [join(ROOT, 'lib', 'keepgate', 'turn.mjs'), path, chat, prompt], {
    timeout: 10_000,
  }).then(
    ({ stdout }) => stdout !== 'yours',
    () => true,
  );

const AWAY =
  'Nobody is here to answer, so nothing ran. Do not look for another way. End your answer with the question: what you want to run, word for word, and why.';

/** The question as Claude Code's dialog has it in a drawer of that size, or why it cannot be put: what is asked about
 *  shows whole, or is not asked. */
function questionOf(asked, agent, { cols, rows }) {
  const title = oneLine(asked.title, TITLE);
  const why = oneLine(asked.why, WHY);

  const code = String(asked.code ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s+$/, '');

  const lines = code ? code.split('\n') : [];

  if (!title) return { no: 'the plugin asked nothing', short: 'its plugin asked nothing' };

  if (unseenOut(code) !== code) {
    return { no: 'it has characters that do not show: write it without them', short: 'some of it does not show' };
  }

  const says = agent ? 'An agent of this chat' : 'Claude';

  const text = [
    title,
    ...(why ? [`${says} says: ${why}`] : agent ? [`${says} asks.`] : []),
    ...(lines.length ? ['', ...lines.map(line => `  ${line}`), ' '] : []),
  ];

  const high = text.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / Math.max(10, cols - 8))), 0);
  const room = rows - AROUND;

  if (high > room) {
    return {
      no: `it is too long to be shown whole to the user: ${high} lines, and their window has room for ${Math.max(0, room)}. Ask for less at a time, or ask them to make the window taller`,
      short: 'too long to show whole here',
    };
  }

  return {
    ask: {
      chip: oneLine(asked.chip, CHIP) || 'The board',
      tone: asked.tone === 'production' ? 'production' : null,
      title,
      code,
      text: text.join('\n'),
    },
  };
}

/** A call of a chat's Claude, before anything runs: `{ run }`, `{ ask }` or `{ no, short }`, for Claude and for you; null for no drawer of the board's. */
export async function askTool({ term, call, tool: full, input, chat, path, prompt, agent }) {
  const drawer = terms.get(term);

  if (!drawer || drawer.exited !== null || !call) return null;

  if (own.has(String(full))) {
    // a sub-agent has its own task, and not the chat's word on the whole
    if (agent) {
      return { no: 'Only the chat itself calls this: say it in your report.', short: 'an agent’s, not the chat’s' };
    }

    const does = { own: own.get(String(full)), input: input && typeof input === 'object' ? input : {} };

    const from = { chat: String(chat || ''), prompt: String(prompt || '') };

    calls.set(`${term} ${call}`, { what: { ...does, at: from }, asks: false, at: Date.now() });
    return { run: true };
  }

  const found = toolOf(String(full));

  if (!found) return { no: 'the board has no such tool any more: its plugin is off', short: 'its plugin is off' };
  const given = input && typeof input === 'object' ? input : {};
  const what = { plugin: found.plugin, name: found.tool.name, input: given, at: { chat: String(chat || '') } };
  const asked = await useTool(found.plugin, { t: 'use', what: 'ask', name: what.name, input: given, at: what.at });

  for (const [key, { at }] of calls) if (Date.now() - at > KEEP_MS) calls.delete(key);

  if (!asked) {
    calls.set(`${term} ${call}`, { what, asks: false, at: Date.now() });
    return { run: true };
  }

  if (await nobodyHere(String(path || ''), what.at.chat, String(prompt || ''))) {
    return { no: AWAY, short: 'nobody was here' };
  }

  const question = questionOf(asked, !!agent, drawer);

  if (question.ask) calls.set(`${term} ${call}`, { what, asks: true, at: Date.now() });
  return question.no ? { ...question, no: `Nothing ran: ${question.no}.` } : question;
}

const cellOf = value =>
  value === null || typeof value === 'number' || typeof value === 'boolean'
    ? value
    : cut(typeof value === 'string' ? value : (JSON.stringify(value) ?? ''), CELL);

const cut = (text, most) => (text.length > most ? `${text.slice(0, most)}…` : text);

/** What a tool answered, plain and no longer than Claude should read: `more`, the rows left out. */
function plainAnswer(said) {
  const { columns, rows, text, note } = said && typeof said === 'object' ? said : {};
  const names = Array.isArray(columns) ? columns.slice(0, COLUMNS).map(name => oneLine(name, 80)) : null;
  const all = names && Array.isArray(rows) ? rows.filter(Array.isArray) : [];
  const kept = [];
  let size = 0;

  for (const row of all.slice(0, ROWS)) {
    const cells = names.map((_, index) => cellOf(row[index] ?? null));

    size += JSON.stringify(cells).length;
    if (size > WHOLE) break;
    kept.push(cells);
  }

  return {
    ...(names && { columns: names, rows: kept, more: all.length - kept.length }),
    ...(typeof text === 'string' && text && { text: cut(text, WHOLE) }),
    ...(note && { note: oneLine(note, 120) }),
  };
}

/** …and run, once, as it was asked: `said`, your answer, where it asked: `see` or `yes`. Null for a call not asked for. */
export async function runTool({ term, call, said }) {
  const key = `${term} ${call}`;
  const one = calls.get(key);

  if (!one || !terms.has(term) || (one.asks && said !== 'see' && said !== 'yes')) return null;
  calls.delete(key);

  if (one.what.own) {
    const answer = await one.what.own.run(one.what.input, one.what.at);

    // drawn in place of the words, which are Claude's
    return {
      ...plainAnswer(answer),
      ...(answer?.goal && { goal: answer.goal }),
      ...(answer?.goalNote && { goalNote: answer.goalNote }),
    };
  }

  const { plugin, name, input, at } = one.what;

  return plainAnswer(await useTool(plugin, { t: 'use', what: 'run', name, input, at }));
}
