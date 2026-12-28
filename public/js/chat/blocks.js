// ---- a reply's blocks, and what each can be used for ------------------------------------------------------------------
// A query or a command in Claude's reply is a thing to run somewhere: in the chat's zsh, on a plugin's database. The page
// has it as Claude wrote it, in the transcript, drawn or behind the terminal: replyBlocks reads the newest reply's, each
// with its kind, and `chat:blocks` (core.js) asks the board's parts and the plugins what they can do with one (blockOffers).
// The button on a block, ⌥⌘⏎ and the rows of ＋ all draw from this one list, and every press goes through pressOffer.
// A block, as an offer is handed it (lib/plugin-api.d.ts, PluginBlock):
//   {id, kind: 'sql' | 'shell' | 'other', lang, text, at, before, from: 'reply' | 'selection'}
const SQL_LANGS = /^(?:sql|psql|pgsql|postgres(?:ql)?|plpgsql|mysql|mariadb|sqlite3?|tsql|plsql)$/;
const SHELL_LANGS = /^(?:sh|bash|zsh|fish|shell|shellscript|shell-?session|sh-session|console|terminal)$/;
const PLAIN_LANGS = /^(?:|te?xt|plain(?:text)?)$/; // a fence that says nothing of what it holds

// A statement at the start of a text, its comments skipped: a query says FROM, SET or INTO a name, or calls something.
const SQL_NOTES = /^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/;

const SQL_SAYS =
  /^(?:select\b[\s\S]*?\bfrom\s+["\w.(]|select\s+[\w.]+\s*\(|with\s+(?:recursive\s+)?["\w]+\s*(?:\([^)]*\)\s*)?as\s+(?:(?:not\s+)?materialized\s+)?\(|insert\s+into\s|update\s+(?:only\s+)?["\w.]+\s+(?:as\s+)?(?:\w+\s+)?set\s|delete\s+from\s|explain\s+(?:\(|analy[sz]e|verbose|select|with|insert|update|delete)|(?:create|alter|drop|truncate)\s+(?:or\s+replace\s+|unique\s+|temp(?:orary)?\s+)*(?:table|index|view|materialized|function|type|schema|sequence)\b)/i;

const PROSE_CASE = /^[A-Z][a-z]/; // `Select the row from the list`

// Commands a fence with no language, or a selection inside code, is known by: its first word, past VAR=… and sudo
const SHELL_WORDS = new Set(
  (
    'git gh npm npx pnpm yarn bun node deno python python3 pip pip3 uv poetry ruby bundle rake rails go cargo rustc java ' +
    'mvn gradle make cmake task just docker docker-compose podman kubectl kubectx kubens helm k9s tsh tctl aws gcloud az ' +
    'terraform ansible psql pg_dump mysql sqlite3 redis-cli mongosh curl wget http ssh scp rsync brew apt apt-get jq yq ' +
    'sed awk grep egrep rg fd find xargs ls cd cat bat less head tail cp mv rm mkdir rmdir touch chmod chown ln tar zip ' +
    'unzip export source echo printf open pbcopy pbpaste kill pkill killall lsof ps top du df launchctl defaults swift ' +
    'xcodebuild xcrun codesign security claude code zed vim nano env time nohup tmux screen crontab systemctl journalctl ' +
    'grpcurl nats nsqadmin protoc eslint prettier tsc jest vitest pytest'
  ).split(' '),
);

const PROMPT = /^\s*(?:[$%❯]|\w+[@:][^\s$%]*[$%])\s+(?=\S)/; // a prompt drawn before a command: `$ `, `me@mac:~$ `

/** The first word a line of a shell would run, or ''. */
function shellHead(text) {
  const line = text.split('\n').find(row => row.trim() && !/^\s*#/.test(row)) || '';
  const words = line.replace(PROMPT, '').trim().split(/\s+/);

  while (words.length && /^(?:sudo|\w+=\S*)$/.test(words[0])) words.shift();
  return words[0] || '';
}

/** What a text is: a query, a command, or something else. By its language where it says one — a query in a `bash` block is
 *  a command that carries it —, else by what it says; `code`: it stood in code, so a word such as `find` is a command. */
function blockKind(text, lang = '', code = true) {
  const said = lang.toLowerCase();

  if (SQL_LANGS.test(said)) return 'sql';
  if (SHELL_LANGS.test(said)) return 'shell';
  if (!PLAIN_LANGS.test(said)) return 'other';
  const body = String(text).replace(SQL_NOTES, '');

  if (SQL_SAYS.test(body) && !PROSE_CASE.test(body)) return 'sql';
  if (!code) return 'other';
  const head = shellHead(text);

  return /^!\s*\S/.test(text.trim()) ||
    PROMPT.test(text) ||
    SHELL_WORDS.has(head) ||
    /^(?:\.{1,2}|~)?\/[\w./-]+$/.test(head)
    ? 'shell'
    : 'other';
}

const BEFORE_MOST = 2000;
const BLOCK_LINES = new Set(['P', 'LI', 'TR', 'DIV', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BR', 'HR']);
const blockEls = new Map(); // a block's id → its `pre`, of those last read

/** The blocks of a turn of Claude's, its messages in order: each with the words above it in that turn. */
function turnBlocks(session, msgs) {
  const out = [];
  let words = '';

  const walk = (node, msg) => {
    if (node.nodeType === Node.TEXT_NODE) {
      words += node.data;
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('.vh, svg, .ansc')) return;

    if (node.matches('.codebox, .codefold')) {
      const pre = /** @type {HTMLElement} */ (node.querySelector('pre'));
      const text = (pre?.querySelector('code') || pre)?.textContent.replace(/\n$/, '') || '';

      if (!text.trim()) return;
      const lang = pre.dataset.lang || '';

      out.push({
        id: `${session.id}:${msg.dataset.ts || ''}:${out.length}`,
        kind: blockKind(text, lang),
        lang,
        text,
        at: msg.dataset.ts || null,
        before: words.trim().slice(-BEFORE_MOST),
        from: 'reply',
      });

      blockEls.set(out.at(-1).id, pre);
      return;
    }

    if (BLOCK_LINES.has(node.nodeName) && words && !words.endsWith('\n')) words += '\n';
    for (const child of node.childNodes) walk(child, msg);
  };

  for (const msg of msgs) {
    walk(msg.querySelector('.text'), msg);
    if (words && !words.endsWith('\n')) words += '\n';
  }

  return out;
}

const blocksRead = { of: '', arr: null, count: 0, list: [] }; // the last read, and the transcript it was of

/** The open chat's newest reply with a block: its blocks, in order. The newest turn that has one, no further back than
 *  your last word — a turn that woke by itself and said two words takes nothing away —, or, while the answer to that word
 *  is still coming with none in it, the turn before. */
function replyBlocks() {
  const log = $('#log');
  const session = state.sessions.get(state.current);

  if (!session || log.dataset.sid !== session.id) return [];

  if (
    blocksRead.of === session.id &&
    blocksRead.arr === logView.arr &&
    blocksRead.count === logView.n &&
    (!blocksRead.list.length || blockEls.get(blocksRead.list[0].id)?.isConnected)
  ) {
    return blocksRead.list;
  }

  let turn = [];
  let ended = false; // a whole reply went by since your last word
  let list = [];

  const read = () => {
    list = turn.some(msg => msg.querySelector('pre')) ? turnBlocks(session, turn) : [];
    ended ||= !!turn.at(-1)?.querySelector('.turnfoot');
    turn = [];
    return list.length > 0;
  };

  blockEls.clear();

  for (let el = log.lastElementChild; el; el = el.previousElementSibling) {
    if (!el.matches('.msg')) continue;
    const claudes = el.matches('.assistant');

    if (turn.length && (!claudes || el.querySelector('.turnfoot')) && read()) break;
    if (claudes) turn.unshift(el);
    else if (ended && el.matches('.user')) break;
  }

  if (turn.length) read();
  Object.assign(blocksRead, { of: session.id, arr: logView.arr, count: logView.n, list });
  return list;
}

// What can be done with a block (`chat:blocks`): asked once a block, and again once what the plugins know of the chat (its
// `x`) or its branch changed. An answer may be a promise: what has come is `list`, in the parts' order, and those drawing
// from it hear of the rest (`offers:changed`).
const offersHad = new Map(); // a block's id → {of, list, all}
const OFFERS_MOST = 200;

const goodOffer = offer =>
  !!offer && typeof offer.label === 'string' && [offer.fn, offer.answer].some(one => typeof one === 'function');

function blockOffers(block, session = state.sessions.get(state.current)) {
  const of = JSON.stringify([block.text, block.before, session?.id, session?.gitBranch, session?.x ?? null]);
  const had = offersHad.get(block.id);

  if (had?.of === of) return had;

  const given = session ? fill('chat:blocks', block, session) : [];
  const got = given.map(offer => (typeof offer?.then === 'function' ? null : offer));
  const entry = { of, list: got.filter(goodOffer), all: null };

  entry.all = Promise.all(
    given.map(async (offer, index) => {
      if (typeof offer?.then !== 'function') return;

      try {
        got[index] = await offer;
      } catch (error) {
        console.error('[peixairada] an offer for a block:', error);
      }

      if (!goodOffer(got[index])) return;
      entry.list = got.filter(goodOffer);
      if (offersHad.get(block.id) === entry) emit('offers:changed', block.id);
    }),
  ).then(() => entry.list);

  offersHad.delete(block.id);
  offersHad.set(block.id, entry);
  if (offersHad.size > OFFERS_MOST) offersHad.delete(offersHad.keys().next().value);
  return entry;
}

/** Every block asked again: a plugin came up, or was replaced. */
function offersAnew() {
  offersHad.clear();
  emit('offers:changed');
}

/** What can be done with a block, the ways of each offer: one that answers under it may open somewhere too, not run. */
const offerWays = list =>
  list.flatMap(offer =>
    offer.answer && offer.fn
      ? [offer, { ...offer, answer: null, first: null, label: 'Open it, not run', tip: 'To look at or change first' }]
      : [offer],
  );

const offersOut = new Set(); // those pressed and not done: {plugin, chat}
const chatWaits = new Set(); // {chat, back}

/** For a tab a plugin opens in a chat its offer was pressed in, and which you have left since: till you are back in it, so
 *  that nothing pulls you there. Null when there is nothing to wait for. */
function offerWaits(plugin, chat) {
  if (state.current === chat || ![...offersOut].some(out => out.plugin === plugin && out.chat === chat)) return null;
  return new Promise(back => chatWaits.add({ chat, back }));
}

hear('chat:current', id => {
  for (const one of [...chatWaits].filter(({ chat }) => chat === id)) {
    chatWaits.delete(one);
    one.back();
  }
});

/** An offer pressed, on a block, from wherever it was: its failure said where the press was. One that is not certain asks
 *  first, and the row picked is handed on as `block.pick`. */
async function pressOffer(offer, block, { at = $('#shead'), place = usePlace() } = {}) {
  if (offer.first?.length && !block.pick) {
    const box = at.getBoundingClientRect();

    const rows = offer.first.map(({ t, sub, id }, index) => ({
      ...{ t, sub, key: index < 9 ? index + 1 : undefined },
      fn: () => void pressOffer(offer, { ...block, pick: id }, { at, place }),
    }));

    return ctxShow([{ head: offer.label }, ...rows], box.left, box.bottom + 4, 'offer-first');
  }

  const what = `offer:${block.kind}`;
  const out = { plugin: offer.plugin, chat: state.current };

  offersOut.add(out);

  try {
    await (offer.answer ? answerOffer(offer, block) : offer.fn(block));
    used(what, { place });
  } catch (error) {
    used(what, { failed: true, place });
    note(at, `${offer.label}: ${error?.message || error}`, true);
  } finally {
    offersOut.delete(out);
  }
}
