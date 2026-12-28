// A Slack message as what it says and how it was set (2026-12-28): blocks — a line, a list's item, a quote, code —, each
// with its parts in order: words, bold, code, a name, a link. Slack's own marks, and the few of markdown a draft is
// written in. Pure: what draws them is draw.mjs, and nothing here is markup.
import { emojied } from './emoji.mjs';

const PR = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/;
const TICKET = /^https:\/\/[\w.-]+\/browse\/([A-Z][A-Z0-9_]+-\d+)/;
const SLACK = /^https:\/\/[\w.-]+\.slack\.com\/archives\//;
const ITEM = /^(\s*)([•◦▪*-]|\d{1,3}[.)])\s+(.*)$/;
const LABEL_MAX = 60; // of an address shown as itself

// one mark, the first that starts here: its groups are read in part()
const MARK = new RegExp(
  [
    '`(?<code>[^`\\n]+)`',
    '<@(?<person>[UW][A-Z0-9]+)(?:\\|(?<name>[^<>]*))?>',
    '<(?:#[A-Z0-9]+|!subteam\\^[A-Z0-9]+)\\|(?<group>[^<>]*)>',
    '<!(?<all>here|channel|everyone)(?:\\|[^<>]*)?>',
    '<(?<href>(?:https?:\\/\\/|mailto:)[^<>|\\s]+)(?:\\|(?<label>[^<>]*))?>',
    '\\[(?<text>[^\\]\\n]+)\\]\\((?<to>https?:\\/\\/[^)\\s]+)\\)',
    '(?<bare>https?:\\/\\/[^\\s<>]*[^\\s<>.,;:!?)\'"*_~])',
    '(?<![\\w*_~])(?<way>\\*\\*?|_|~~?)(?=\\S)(?<said>[^\\n]*?\\S)\\k<way>(?![\\w*_~])',
  ].join('|'),
  'g',
);

const unescaped = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** An address as a link: a PR and a ticket by their short names, with what the board can say of them (`thing`). */
function linkTo(href, label) {
  const to = unescaped(href);
  const [pr, , repo, number] = PR.exec(to) || [];
  const ticket = TICKET.exec(to)?.[1];
  const itself = !label || label === href;
  const bare = to.replace(/^(?:https?:\/\/|mailto:)/, '').replace(/\/$/, '');

  const short = pr
    ? `${repo}#${number}`
    : ticket || (SLACK.test(to) ? 'a message in Slack' : bare.length > LABEL_MAX ? `${bare.slice(0, 59)}…` : bare);

  return {
    text: itself ? short : emojied(unescaped(label)),
    href: to,
    ...((pr || ticket) && { thing: pr || ticket }),
  };
}

const WAYS = { '*': 'bold', '**': 'bold', _: 'italic', '~': 'struck', '~~': 'struck' };

/** A line's parts, `set` the marks it is inside of. */
function partsOf(text, me, set = {}) {
  const parts = [];

  const plain = said => {
    if (said) parts.push({ text: emojied(unescaped(said)), ...set });
  };

  let from = 0;

  for (const match of text.matchAll(MARK)) {
    const { code, person, name, group, all, href, label, text: words, to, bare, way, said } = match.groups;

    plain(text.slice(from, match.index));
    from = match.index + match[0].length;

    if (code) parts.push({ text: unescaped(code), code: true, ...set });
    else if (person) {
      const you = person === me;

      parts.push({ text: you ? '@you' : `@${unescaped(name || 'somebody')}`, at: true, ...(you && { you }), ...set });
    } else if (group !== undefined) parts.push({ text: unescaped(group), at: true, ...set });
    else if (all) parts.push({ text: `@${all}`, at: true, ...set });
    else if (way) parts.push(...partsOf(said, me, { ...set, [WAYS[way]]: true }));
    else parts.push({ ...linkTo(href || to || bare, label ?? words), ...set });
  }

  plain(text.slice(from));
  return parts;
}

/** A message's blocks: `{kind: 'line' | 'item' | 'quote', parts, mark?, deep?}` and `{kind: 'code', text}`; a blank line
 *  between two is a line of no parts. `me`: your id in Slack, for a mention of you. */
export function blocksOf(text, me = null) {
  const blocks = [];

  // every other piece is what stood in a fence; the ends of the lines its fences are on are no lines of their own
  String(text || '')
    .split(/\n?```([\s\S]*?)```\n?/)
    .forEach((piece, index, all) => {
      if (index % 2) {
        blocks.push({ kind: 'code', text: unescaped(piece.replace(/^\n|\n$/g, '')) });
        return;
      }

      if (!piece && all.length > 1) return;

      for (const line of piece.split('\n')) {
        const quoted = /^\s*(?:&gt;|>)\s?(.*)$/.exec(line);
        const [, lead, mark, words] = ITEM.exec(line) || [];

        if (quoted) blocks.push({ kind: 'quote', parts: partsOf(quoted[1], me) });
        else if (mark) {
          blocks.push({
            kind: 'item',
            deep: Math.min(3, Math.floor(lead.length / 2)),
            mark: /\d/.test(mark) ? mark : lead.length > 1 ? '◦' : '•',
            parts: partsOf(words, me),
          });
        } else blocks.push({ kind: 'line', parts: partsOf(line.trimEnd(), me) });
      }
    });

  const blank = block => block.kind === 'line' && !block.parts.length;

  return blocks.filter(
    (block, at) =>
      !blank(block) || (at > 0 && at < blocks.length - 1 && !blank(blocks[at - 1]) && blocks[at - 1].kind !== 'code'),
  );
}

/** The PRs and tickets a text links, by the address or key the board knows them by. */
export const thingsIn = text =>
  blocksOf(text).flatMap(({ parts = [] }) => parts.map(part => part.thing).filter(Boolean));
