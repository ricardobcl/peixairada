// The links of a chat (2026-12-31): every page, artifact and file its words name, yours and Claude's, for the properties
// to list by type. In a long chat the one you want is hours up. Noted as the transcript is folded, of a chat read whole
// alone; an artifact Claude published by a tool too, whose answer has its title. What has a list of its own there is not
// said twice: its PRs, its tickets, its Slack threads. A code block's are code, and a file is one only while it is there.
import { basename, dirname } from 'node:path';
import { shownTickets } from './jira.mjs';
import { inRepo, pathsOf } from './paths.mjs';
import { shownPr } from './prs/refs.mjs';
import { tildePath } from './setup.mjs';
import { slackOn } from './slack/threads.mjs';

const KEPT = 400; // pages, and as many paths: the last said
const WORDS_MAX = 160;

const FENCE = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[ \t]*$|$(?![\s\S]))/gm;
const MD_LINK = /\[([^\]\n]{1,200})\]\(<?((?:[^()\s<>]|\([^()\s<>]*\)){1,2000})>?(?:[ \t]+"[^"\n]{0,200}")?\)/g;
const ADDRESS = /https?:\/\/[^\s<>"'`]+/g;
const CODE = /`([^`\n]{2,400})`/g;

const ROOTED =
  /(?<![\w./~+-])(?:~|\/(?:Users|home|private|tmp|var|opt|etc|usr|Library|Applications|Volumes))(?:\/[\w.@+-]+)+/g;

const AS_PATH = /^(?![-@])[^\s"'<>|;$*{}()[\]…]+$/;
const ARTIFACT = /^https:\/\/claude\.ai\/(?:code\/)?(?:public\/)?artifacts?\/([\w-]{8,})/;
const GH_PULL = /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/;

const DOCS =
  /^(?:[\w-]+\.)?(?:notion\.(?:so|site|com)|figma\.com|linear\.app)$|^(?:docs|drive|sheets|slides)\.google\.com$|^[\w-]+\.atlassian\.net$/;

const MADE_UP = /[{}$*…[\]\\]|^https?:\/\/(?:[^/]*\.)?example(?:\.(?:com|org|net))?(?:[:/]|$)/;
const PLAIN = /^(?:here|link|this|this one|open(?: it)?|page|url|artifact|source)$/i; // words that say nothing of a link

/** The address as said, less what the sentence put after it: a closing parenthesis is its own while it closes one. */
function trimmed(url) {
  let out = url.replace(/[.,;:!?'"*_~\]]+$/, '');

  while (out.endsWith(')') && out.split(')').length > out.split('(').length) {
    out = out.slice(0, -1).replace(/[.,;:!?'"*_~\]]+$/, '');
  }

  return out;
}

const bagOf = session => (session.named ||= { pages: new Map(), paths: new Map(), calls: new Map(), count: 0 });

/** One said again is the newest again, and keeps the best words it was said by. */
function put(map, key, said) {
  const was = map.get(key);

  map.delete(key);
  map.set(key, { ...was, ...said, words: said.words || was?.words || '' });
  if (map.size > KEPT) map.delete(map.keys().next().value);
}

/** A page's address with what is not the page taken off, so a link to a part of it is not another. */
const pageOf = url => (ARTIFACT.exec(url)?.[0] || url).replace(/#.*$/, '').replace(/\/$/, '');

function putPage(bag, address, words, ts) {
  const url = trimmed(address);

  if (MADE_UP.test(url) || !URL.canParse(url)) return;
  const drawn = words.replace(/[`*]/g, '').trim();
  const said = !drawn || /^https?:/.test(drawn) || PLAIN.test(drawn) ? '' : drawn;

  put(bag.pages, pageOf(url), { url, words: said.slice(0, WORDS_MAX), seen: drawn || url, ts });
}

/** A word that may be a path, by the file it would be: the line is a place in it. */
function putPath(bag, word, ts, seen = word) {
  const path = word.replace(/(?:#L\d+.*|:\d+(?::\d+|-\d+)?)$/, '').replace(/[.,;:]+$/, '');

  if (path.length < 3 || !AS_PATH.test(path) || !/[/.]/.test(path) || /^https?:/.test(path)) return;
  put(bag.paths, path, { word, seen: seen.replace(/[`*]/g, ''), ts });
}

/** What a message of the chat's names. */
export function noteLinks(session, text, ts) {
  if (!session.loaded || !/https?:|[`~/]/.test(text)) return;
  const bag = bagOf(session);
  const { pages, paths } = bag;
  const before = [pages.size, paths.size, [...pages.keys()].at(-1), [...paths.keys()].at(-1)].join(' ');

  let rest = text.replace(FENCE, '\n').replace(MD_LINK, (whole, words, to) => {
    if (/^https?:/.test(to)) putPage(bag, to, words, ts);
    else if (!/^[a-z][\w+.-]*:|^#/i.test(to) || to.startsWith('file:')) {
      putPath(bag, decoded(to.replace(/^file:\/\//, '')), ts, words);
    }

    return ' ';
  });

  rest = rest.replace(ADDRESS, url => (putPage(bag, url, '', ts), ' '));
  rest = rest.replace(CODE, (whole, word) => (putPath(bag, word.trim(), ts), ' '));
  for (const [word] of rest.matchAll(ROOTED)) putPath(bag, word, ts);
  if (before !== [pages.size, paths.size, [...pages.keys()].at(-1), [...paths.keys()].at(-1)].join(' ')) bag.count++;
}

function decoded(path) {
  try {
    return decodeURI(path);
  } catch {
    return path; // a % that is no escape
  }
}

// ---- an artifact published ------------------------------------------------------------------------------------------
const PUBLISHES = /^(?:Artifact|mcp__[\w-]*artifacts?[\w-]*__(?:publish_\w+|edit_version|create_from_type))$/i;

export function noteLinkCall(session, block) {
  if (session.loaded && PUBLISHES.test(block.name)) bagOf(session).calls.set(block.id, block.input || {});
}

/** Its answer: where it is, and what it is called. */
export function noteLinkResult(session, block, text, ts) {
  const input = session.named?.calls.get(block.tool_use_id);

  if (!input) return;
  session.named.calls.delete(block.tool_use_id);
  if (block.is_error || (input.action && input.action !== 'publish')) return;
  const url = /https:\/\/claude\.ai\/(?:code\/)?artifact\/[\w-]{8,}/.exec(text)?.[0];

  if (!url) return;
  let title = typeof input.title === 'string' ? input.title : '';
  const said = /"title":("(?:[^"\\]|\\.){1,300}")/.exec(text)?.[1];

  try {
    title ||= said ? JSON.parse(said) : '';
  } catch {
    // an escape that is none: it goes by its words
  }

  put(session.named.pages, pageOf(url), { url, ts, seen: url, ...(title && { title: title.slice(0, WORDS_MAX) }) });
  session.named.count++;
}

// ---- the answer -----------------------------------------------------------------------------------------------------
/** How many times what a chat names has changed: a page that holds another number asks again. */
export const linksCount = session => session.named?.count || 0;

function kindOf(url) {
  const { hostname } = new URL(url);

  if (ARTIFACT.test(url)) return 'artifact';
  if (/^(?:www\.|gist\.)?github\.com$/.test(hostname)) return 'github';
  return DOCS.test(hostname) ? 'doc' : 'web';
}

function pageSaid({ url, words, title, seen, ts }) {
  const kind = kindOf(url);
  const { host, pathname } = new URL(url);
  const site = host.replace(/^www\./, '');
  const path = decoded(pathname).replace(/\/$/, '');
  const link = { kind, url, seen, at: ts };

  if (kind === 'artifact') return { ...link, title: title || words || 'An artifact', sub: '' };
  if (kind === 'github') return { ...link, title: words || path.slice(1) || site, sub: words ? path.slice(1) : '' };
  return { ...link, title: words || `${site}${path}`, sub: words ? site : '' };
}

/** A folder by its end where it is long: a row holds some thirty characters of it. */
function folderSaid(dir) {
  const path = tildePath(dir);

  return path.length > 32 ? `…/${path.split('/').slice(-2).join('/')}` : path;
}

/** Everything a chat read whole names, the last said first: `{ kind, title, sub, seen, at }`, with its `url` or its `path`
 *  and the `word` it was named by; `seen`, what the chat shows of it there. `late`: some paths were not looked at in time. */
export async function linksOf(session) {
  const { pages, paths } = session.named || { pages: new Map(), paths: new Map() };
  const prs = new Set(session.prs.filter(shownPr).map(pr => pr.url.toLowerCase()));
  const tickets = new Set(shownTickets(session).map(ticket => pageOf(ticket.url)));

  const mine = page =>
    !prs.has(GH_PULL.exec(page.url)?.[0].toLowerCase()) &&
    !tickets.has(pageOf(page.url)) &&
    !(slackOn() && /^https:\/\/[\w-]+(?:\.enterprise)?\.slack\.com\/archives\//.test(page.url));

  const named = [...paths].reverse();

  const { answers, late } = await pathsOf(
    session,
    named.map(([path]) => path),
  );

  const files = new Map(); // a file, or a folder, named in two ways is one, by the last

  named.forEach(([, { word, seen, ts }], index) => {
    const said = answers[index];

    if (!['file', 'folder'].includes(said?.kind) || files.has(said.path)) return;
    files.set(said.path, { word, seen, ts, folder: said.kind === 'folder' });
  });

  const here = await inRepo(session, [...files.keys()]);

  const links = [
    ...[...pages.values()].filter(mine).map(pageSaid),
    ...[...files]
      .filter(([path, { folder }]) => !folder || !here.has(path))
      .map(([path, { word, seen, ts, folder }]) => ({
        kind: here.has(path) ? 'repo' : 'file',
        path,
        ...(folder && { folder }),
        word,
        seen,
        at: ts,
        title: basename(path),
        sub: folderSaid(dirname(path)),
      })),
  ];

  return { links: links.sort((left, right) => String(right.at).localeCompare(String(left.at))), late: late.length > 0 };
}
