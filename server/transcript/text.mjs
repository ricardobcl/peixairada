// A transcript's words: a prompt cleaned, a snippet, markdown as a sentence (plain), a tool call said
// in a line.

export const SYNTHETIC_RE =
  /^\s*<(local-command|command-name|command-message|command-args|bash-input|bash-stdout|bash-stderr|user-memory-input|system-reminder|task-notification)\b/;
export const CLEAR_RE = /^\s*<command-name>\/(clear|reset|new)<\/command-name>/; // the head of a transcript /clear began
const STRIP_RE = /<(system-reminder|ide_selection|ide_opened_file)>[\s\S]*?<\/\1>/g;

export function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(block => block?.type === 'text')
    .map(block => block.text || '')
    .join('\n');
}

/** A word of an agent of the chat's to it, a teammate's or a sub-agent's: a prompt as yours is, with nothing on its line that
 *  says so, and none of yours (2026-12-30). */
export const FROM_AGENT_RE = /^\s*Another Claude session sent a message:\s*<(?:teammate|agent)-message\b/;

const AGENT_WORDS_RE = /<((?:teammate|agent)-message)\b((?:[^>"]|"[^"]*")*)>([\s\S]*?)(?:<\/\1>|$)/g;

/** Such a prompt as what each agent in it said, `{ name, text }`, or null for any other. */
export const fromAgents = text =>
  FROM_AGENT_RE.test(text)
    ? [...text.matchAll(AGENT_WORDS_RE)].map(([, , tag, words]) => ({
        name: /\s(?:teammate_id|from|name)="([^"]*)"/.exec(tag)?.[1] || null,
        text: words.trim(),
      }))
    : null;

/** Your words taken in while Claude worked, as the `user` line they would have been between turns, or null: Claude Code
 *  writes them as a `queued_command` attachment, at the time you typed them (2.1.358, read in the sealed lab). */
export function takenIn(line) {
  const { type, commandMode, origin, prompt } = (line.type === 'attachment' && line.attachment) || {};

  return type === 'queued_command' && commandMode === 'prompt' && origin?.kind === 'human'
    ? { ...line, type: 'user', midTurn: true, message: { role: 'user', content: prompt } }
    : null;
}

const ARGS_RE = /<command-args>([\s\S]*)<\/command-args>/;

/** What you typed after a `/name`. */
export const argsIn = text => ARGS_RE.exec(text)?.[1].trim() || '';

export const SKILL_BASE_RE = /^Base directory for this skill:\s*(\S[^\n]*)/; // a skill's SKILL.md as it comes into the chat

// What the board types into a chat that waits (2026-12-23, server/waits.mjs): your words, and under them who typed it,
// what moved, and how to answer when it comes to nothing. The transcript keeps it, so a restart reads the same.
const LOOK_RE =
  /^([\s\S]*?)\n+\[peixAIrada typed this: ([\s\S]*?)\. (?:This chat keeps going by itself\b[\s\S]*? )?(?:Say only what changed\. )?If nothing here needs me, begin your answer with “Nothing new”\.\]$/;

const NOTHING_RE = /^[\s*_#>“"']*nothing new\b/i;

/** `keeps`: what a chat that keeps going may do by itself, a sentence that begins with that (keep/keeps.mjs). */
export const lookText = (words, why, still = 0, keeps = '') =>
  `${words}\n\n[peixAIrada typed this: ${why}. ${keeps && `${keeps} `}${still ? 'Say only what changed. ' : ''}If nothing here needs me, begin your answer with “Nothing new”.]`;

/** A prompt the board typed: `{ words, why }`, or null for one of yours. */
export function lookIn(text) {
  const match = LOOK_RE.exec(text);

  return match && { words: match[1].trim(), why: match[2] };
}

// …and what it types on a standing yes of yours, or once the network is back (2026-12-24, standing.mjs, pickup.mjs)
const TYPED_RE = /^([\s\S]*?)\n+\[peixAIrada typed this: ([^\n]*)\.\]$/;

export const typedText = (words, why) => `${words}\n\n[peixAIrada typed this: ${why}.]`;

/** The same of these: a turn begun by the board, whose answer is a reply like any. */
export function typedIn(text) {
  const match = !LOOK_RE.test(text) && TYPED_RE.exec(text);

  return match ? { words: match[1].trim(), why: match[2] } : null;
}

/** A look's answer that found nothing for you. */
export const nothingNew = text => NOTHING_RE.test(text);

export function cleanPrompt(text) {
  return text.replace(STRIP_RE, '').trim();
}

const PASTED_RE = /<pasted_content\b[^>]*>\n?([\s\S]*?)(?:\n?<\/pasted_content[^>]*>|$)/g;

/** A prompt with what you pasted in it as you pasted it: Claude Code puts it in tags, the closing one with its id too. */
export const untagged = text => text.replace(PASTED_RE, '$1');

/** …and what you said alone, for a line: the paste's own words where there are no others. */
export const withoutPastes = text => text.replace(PASTED_RE, ' ').trim() || untagged(text);

/** At most `max` UTF-16 units, never half an emoji: a cut between a surrogate pair left a lone one, a U+FFFD on the page. */
export const cut = (text, max) => (text.length > max ? text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '') : text);

export function snippet(text, max = 240) {
  const oneLine = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();

  return oneLine.length > max ? `${cut(oneLine, max - 1)}…` : oneLine;
}

/** Text as ⌘F compares it (2026-12-21), the page's own rule (find/words.js: change both): lower case, no accents, any
 *  space a space, and as long as it was. */
export const foldText = text =>
  text.replace(/[^ -~]/g, char => (/\s/.test(char) ? ' ' : char.normalize('NFD')[0].toLowerCase()[0])).toLowerCase();

const GIVEN_ROWS_RE = /^(`{3,})(?:rows|output)[ \t]*\n[\s\S]*?(?:^\1[ \t]*$|$(?![\s\S]))/gm;

/** Your words without what was given with them, in a fence that says `rows`, a database's, or `output`, a command's:
 *  never the index's. */
export const withoutRows = text => (/```(?:rows|output)/.test(text) ? text.replace(GIVEN_ROWS_RE, '') : text);

// a fenced block with its language, to its end or the text's, and code in a line, which stops at an empty one
const CODE_RE =
  /^[ \t>]*(`{3,}|~{3,})([^`\n]*\n[\s\S]*?)(?:\n[ \t>]*\1[`~]*[ \t]*$|$(?![\s\S]))|(?<![\\`])(`+)(?!`)((?:[^`\n]+(?=[`\n])|\n(?![ \t]*\n)|(?<!`)(?!\3(?!`))`+(?!`)){1,200})\3(?!`)/gm;

/** Markdown's marks that a match may stand across, taken out: what is left reads as the page draws it, code as it is
 *  written (2026-12-31): a glob lost its `**`, and no search for it found it. */
export function drawnText(text) {
  const code = [];

  const marked = text.replace(CODE_RE, (whole, fence, block, ticks, words) => {
    code.push(fence ? block : words.replace(/^[ \n]([\s\S]*\S[\s\S]*)[ \n]$/, '$1'));
    return `\0${code.length - 1}\0`;
  });

  return marked
    .replace(/!?\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/(^|[\s(])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/\0(\d+)\0/g, (whole, at) => code[at] ?? whole);
}

/** Markdown as a sentence (2026-10-12): a card, a picker and an alert show the start of a prompt or a reply, and the
 *  syntax was drawn as it stood — `[a link](https://…)`, `## a heading`, `- an item`, a PR's whole URL over three lines.
 *  A link is its words, a heading or a quote loses its marker, an item starts with ·, a table's cells are put in a row,
 *  bold and emphasis go; a GitHub PR or issue URL is `repo#n` (the board's own short reference), any other URL loses its
 *  scheme and its long segments. Inline code keeps its backticks: the page draws them as code. */
const GH_URL_RE = /https?:\/\/(?:www\.)?github\.com\/[\w.-]+\/([\w.-]+)\/(?:pull|issues)\/(\d+)[^\s)\]>]*/g;
const ITEM_RE = /^\s*(?:[-*+]|\d{1,3}[.)])\s+/;

export function plain(text) {
  return String(text || '')
    .replace(/^\s*(?:```|~~~).*$/gm, '')
    .split('\n')
    .map(line => {
      if (/^[\s:|-]*$/.test(line) && line.includes('--')) return ''; // a table's rule, or a --- one — two tests, linear: as one regex a long run of dashes and a letter after took seconds (2026-10-14)
      line = line.replace(/^\s*(?:>\s?)+/, '').replace(/^\s{0,3}#{1,6}\s+/, '');
      const item = ITEM_RE.test(line);

      if (item) line = line.replace(ITEM_RE, '');

      line = line.replace(/^\s*\|(.*)\|\s*$/, (_, row) =>
        row
          .split('|')
          .map(cell => cell.trim())
          .filter(Boolean)
          .join(' · '),
      );

      return (item ? '· ' : '') + line;
    })
    .join('\n')
    .replace(/!?\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/`[^`\n]*`|(\*\*|__)(?=\S)([^\n]*?\S)\1/g, (whole, mark, words) => (mark ? words : whole)) // `__init__.py` is a name
    .replace(/(^|[\s(])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(GH_URL_RE, '$1#$2')
    .replace(/https?:\/\/(?:www\.)?([^\s)\]>]+)/g, (_, rest) =>
      rest
        .replace(/\/$/, '')
        .split('/')
        .map(seg => (seg.length > 24 ? `${seg.slice(0, 12)}…` : seg))
        .join('/'),
    );
}

export const plainSnippet = (text, max) => snippet(plain(String(text || '').slice(0, Math.max(2000, max * 8))), max); // the start is all a snippet shows: a long reply is not walked whole

export function summarizeToolInput(name, input = {}) {
  try {
    switch (name) {
      case 'Bash':
        return input.description || (input.command || '').split('\n')[0];
      case 'Read':
      case 'Edit':
      case 'MultiEdit':
      case 'Write':
        return input.file_path || '';
      case 'NotebookEdit':
        return input.notebook_path || input.file_path || ''; // a notebook's path has a name of its own (2026-10-14)
      case 'Grep':
      case 'Glob':
        return `${input.pattern || ''}${input.path ? `  in ${input.path}` : ''}`;
      case 'Agent':
        return input.description || snippet(input.prompt, 100);
      case 'Monitor':
        return input.description || (input.command || '').split('\n')[0];
      case 'WebFetch':
        return input.url || '';
      case 'WebSearch':
        return input.query || '';
      case 'AskUserQuestion':
        return input.questions?.[0]?.question || '';
      case 'Skill':
        return input.skill || '';
      case 'SendMessage':
        return `to ${input.to || '?'}: ${snippet(input.message, 80)}`;
      default:
        return snippet(JSON.stringify(input), 140);
    }
  } catch {
    return '';
  }
}

export function resultText(block) {
  const content = block.content;

  return typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .filter(part => part.type === 'text')
          .map(part => part.text)
          .join('\n')
      : '';
}

export function toolResultSnippet(block) {
  return snippet(resultText(block), 200);
}

/** A reply's last paragraph, as a sentence. */
export const lastWords = text =>
  plain(
    String(text || '')
      .replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, '')
      .trim()
      .split(/\n\s*\n/)
      .at(-1) || '',
  ).trim();

// an offer, which is a question whatever is said after it; any other with words after it is mostly one Claude answers
const OFFERS =
  /^(?:(?:so|then|and|also)[, ]+)?(?:do you want|want me|should (?:i|we)|shall (?:i|we)|would you like|can i|may i|ok(?:ay)? to|queres|posso|devo)\b/i;

// …unless that is its own answer
export const ANSWERED = /^(?:no|not|nope|yes|yeah|probably|perhaps|maybe|only|never|não|sim|talvez)\b/i;

// the links it read, in a list under it all. Each line is taken one way alone: two ways, and a list with words after it
// would hold the server up for minutes
const SOURCES = /\n[ \t]*(?:#+[ \t]*)?\**sources?\b[:* \t]*\n(?:[ \t]*(?:[-*] [^\n]*)?\n)*[ \t]*(?:[-*] [^\n]*)?$/i;

/** A reply without that list. */
export const unsourced = text => String(text || '').replace(SOURCES, '');

const ASK_MAX = 400;

/** The question a reply ends on, as a sentence or its whole last paragraph when that is short, or '' for none: what a
 *  chat waits on you for with no dialog up. An offer may have a sentence or two after it, which come with it: they may be
 *  its condition. A line of code, a heading, a list's item and a message it wrote for you to send (a quote) are none. */
export function closingAsk(text) {
  const reply = unsourced(text);

  if (/^\s*>/.test(reply.trimEnd().split('\n').at(-1))) return '';
  const last = lastWords(reply);

  if (/\?["”'’)*_\s]*$/.test(last)) {
    if (last.length <= ASK_MAX) return last;
    return (/(?:^|[.!?:]\s+)([^.!?]*\?["”'’)*_\s]*)$/.exec(last)?.[1] || last.slice(-ASK_MAX)).trim();
  }

  const said = last.split(/(?<=[.!?]["”'’)*_]*)\s+/);
  const asks = one => /\?["”'’)*_]*$/.test(one);
  const at = said.findLastIndex(one => asks(one) && OFFERS.test(one));

  if (at < 0 || ANSWERED.test(said[at + 1])) return '';
  const ask = said.slice(said.findIndex(asks)).join(' '); // from the first it asks: a yes would be read as one to each

  return ask.length > ASK_MAX ? '' : ask;
}
