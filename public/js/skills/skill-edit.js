// ---- Skills: the editor (2026-12-12, the editor's picks) -----------------------------------------------------------
// A skill's files edited where they are read. Edit — or a double-click on the text — turns the SKILL.md tab into its
// source; a file from the Files tab opens read-only, and Edit makes it writable. One text field over a copy of its
// text coloured by highlight.js (YAML for the header, markdown below, a script by its extension): you type into the
// field and read the copy, so undo, input methods, dictation and VoiceOver stay the browser's own, and past ED_COLOUR
// it is a plain text field. The two layers share font, padding and wrapping exactly (skill-edit.mjs holds them, with
// emoji, a tab and a word too long for a line). ⌘S saves and stays, Save saves and goes back to reading: PUT
// /api/skills/file over the hash it opened, so a change made since — a chat, a pull — is shown, never written over;
// untouched, the editor takes the new text and says so. Around it: what Claude sees of the skill as you type, its
// header as a form, Write · Split · Preview, find and replace (⌘F), an unsaved edit kept in this browser (a dot on its
// row, back on a reload), Ask Claude about a selection. Where the board may write is the server's word (`writeWhy`).
// A file gone under an unsaved edit — a branch switched, a folder renamed — leaves the edit up, said over it (`gone`);
// one let go since is on the overview (skLostHtml), to copy or discard.
// An agent's file is edited the same way: what differs by kind — where a file is asked and saved, its header's keys and
// form, what Claude sees of it, the page drawn again after a save — is in ED_KIND, never named in the editor itself.
const ED_COLOUR = 100_000; // characters: past this, colouring each key would lag, and the text is a plain text field
const ED_POLL_MS = 3000; // an open file asked whether it moved on disk
const ED_DRAFTS = 'peixairada-skill-drafts'; // localStorage: a file's path → { text, orig, hash, at }
const ED_CAP = 1536; // what the listing keeps of a description and when_to_use together (server: LISTING_DESC_MAX)
const ED_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

// the frontmatter keys Claude Code reads (code.claude.com/docs/en/skills); another is said, not refused
const ED_KEYS = new Set([
  'name',
  'description',
  'when_to_use',
  'argument-hint',
  'allowed-tools',
  'disallowed-tools',
  'model',
  'effort',
  'context',
  'agent',
  'paths',
  'disable-model-invocation',
  'user-invocable',
  'hooks',
  'license',
  'compatibility',
  'metadata',
  'version',
]);

const ED_LANGS = {
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  rb: 'ruby',
  go: 'go',
  swift: 'swift',
  sql: 'sql',
  css: 'css',
  html: 'xml',
  xml: 'xml',
  svg: 'xml',
  toml: 'ini',
  ini: 'ini',
  pl: 'perl',
  php: 'php',
  lua: 'lua',
  rs: 'rust',
  kt: 'kotlin',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  diff: 'diff',
};

// the keys Claude Code documents for an agent (server/agents/library.mjs: AGENT_KEYS)
const ED_AGENT_KEYS = new Set([
  'name',
  'description',
  'tools',
  'disallowedTools',
  'model',
  'effort',
  'color',
  'permissionMode',
  'skills',
  'memory',
  'isolation',
  'background',
  'omitClaudeMd',
  'hooks',
  'mcpServers',
  'maxTurns',
]);

const ED_AGENT_COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'];
const ED_AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** What the editor knows of each kind of file: its id (a skill's folder, an agent's file), its main file's path, where
 *  it is asked and saved, its header's keys and the one its tools are under, what Claude sees of it, the page it
 *  belongs to drawn again after a save, and what a chat is told it is. */
const ED_KIND = {
  skill: {
    id: item => item.dir,
    main: item => (item.kind === 'command' ? '' : 'SKILL.md'),
    url: (doc, known = '') =>
      `/api/skills/file?dir=${encodeURIComponent(doc.dir)}&path=${encodeURIComponent(doc.path || '')}${known ? `&known=${known}` : ''}`,
    put: doc => ['/api/skills/file', { dir: doc.dir, path: doc.path }],
    keys: ED_KEYS,
    tools: 'allowed-tools',
    toolsIn: value => toolsOf(value),
    sees: doc => doc.item.kind === 'skill' && skEdSees,
    saved: () => {
      skp.page = null; // the page reads it again
      skLoad(); // its description, its problems
    },
    words: item => `the Claude Code skill at ${item.dir}`,
  },
  agent: {
    id: item => item.file,
    main: () => '',
    url: (doc, known = '') =>
      `/api/skills/agents/file?file=${encodeURIComponent(doc.file)}${known ? `&known=${known}` : ''}`,
    put: doc => ['/api/skills/agents/file', { file: doc.file }],
    keys: ED_AGENT_KEYS,
    tools: 'tools',
    toolsIn: value => edList(value), // apart by commas alone
    sees: () => skEdAgentSees,
    saved: () => {
      ska.page = null;
      skLoad();
    },
    words: item => `the Claude Code agent at ${item.file}`,
  },
};

/** The kind of a skill, a command or an agent. */
const edKind = item => ED_KIND[item.kind === 'agent' ? 'agent' : 'skill'];

const ske = { doc: null, loading: '', refused: '', pollT: 0 };
let skDraftMap = null;

const unCr = text => text.replace(/\r\n?/g, '\n'); // the text field's own line ends; the server writes CRLF back where it was
const skMainPath = item => edKind(item).main(item);

// ---- drafts: an unsaved edit, kept in this browser per file ---------------------------------------------------------
function skDrafts() {
  if (skDraftMap) return skDraftMap;

  try {
    skDraftMap = JSON.parse(localStorage.getItem(ED_DRAFTS) || '{}') || {};
  } catch {
    skDraftMap = {};
  }

  return skDraftMap;
}

/** A file's draft kept (or let go, `draft` null); the library's dot drawn again when a skill gains or loses one. */
function skDraftSet(file, draft) {
  const all = skDrafts();
  const had = !!all[file];

  if (draft) all[file] = draft;
  else delete all[file];

  try {
    localStorage.setItem(ED_DRAFTS, JSON.stringify(all));
  } catch {
    // storage refused (full, private): the draft lives while the page does
  }

  if (had !== !!draft) skDraw();
}

const skDraftOf = skill =>
  !!skill.dir && Object.keys(skDrafts()).some(file => file === skill.file || file.startsWith(`${skill.dir}/`));

/** What a draft's path says of it: whose `.claude` it is in (`root`; yours is Claude Code's own), a skill or an agent, and
 *  the name it goes by. */
function skDraftAt(file) {
  const home = (sk.data?.personal?.dir || '').replace(/\/skills$/, '');
  const yours = !!home && file.startsWith(`${home}/`);
  const root = yours ? home : file.slice(0, file.lastIndexOf('/.claude/'));
  const [kind, ...rest] = file.slice(root.length + (yours ? 1 : '/.claude/'.length)).split('/');

  return { root, yours, agent: kind === 'agents', name: rest.join('/').replace(/\/SKILL\.md$|\.md$/, '') };
}

/** Whether the lists would have a file, were it there: yours always, a project's while its folder is among those asked. */
const skAsked = ({ root, yours }) => yours || sk.cwds.some(cwd => inFolder(cwd, root));

/** The drafts whose file is no longer there, the tab's own, the newest first. */
function skDraftsLost() {
  const items = skaOn() ? ska.data?.agents : sk.data?.skills;

  if (!items || !sk.data) return [];
  const listed = file => items.some(item => file === item.file || (!skaOn() && file.startsWith(`${item.dir}/`)));

  return Object.entries(skDrafts())
    .map(([file, draft]) => ({ file, at: draft.at, ...skDraftAt(file) }))
    .filter(draft => draft.agent === skaOn() && skAsked(draft) && !listed(draft.file))
    .sort((left, right) => right.at - left.at);
}

const skEdDirty = doc => doc.text !== null && doc.buf !== doc.base.text;

/** The skill or agent of the edit on screen, when the lists have it no longer and the edit is not saved: its page stays. */
function skEdHeld() {
  const { doc } = ske;

  if (!doc || doc.item.id !== sk.sel || !skEdDirty(doc)) return null;
  if (!doc.gone && !skAsked(skDraftAt(doc.file))) return null; // another project came into view
  skEdGone(doc, true);
  return doc.item;
}

/** Whether an open file is still on the disk, said over it as that changes. */
function skEdGone(doc, gone) {
  if (!!doc.gone === gone) return;
  doc.gone = gone;
  skEdPaint(doc);
}

function skDraftNow(doc) {
  clearTimeout(doc.draftT);
  if (doc.text === null) return;

  skDraftSet(
    doc.file,
    doc.buf !== doc.base.text ? { text: doc.buf, orig: doc.base.text, hash: doc.base.hash, at: Date.now() } : null,
  );
}

// ---- the header, read as the server reads it (skillFront), and written one key at a time ---------------------------
const YAML_ESCAPES = { n: '\n', r: '\r', t: '\t' };

const unquote = value =>
  /^'[\s\S]*'$/.test(value) && value.length > 1
    ? value.slice(1, -1).replace(/''/g, "'")
    : /^"[\s\S]*"$/.test(value) && value.length > 1
      ? value
          .slice(1, -1)
          .replace(/\\(?:x([\da-fA-F]{2})|u([\da-fA-F]{4})|([\s\S]))/g, (all, two, four, one) =>
            one ? (YAML_ESCAPES[one] ?? one) : String.fromCharCode(parseInt(two || four, 16)),
          )
      : value;

/** A line of the header without the YAML comment at its end: after a space, and never inside quotes. */
const uncomment = line =>
  /^["'[]/.test(line)
    ? line.replace(/^("(?:\\[\s\S]|[^"\\])*"|'(?:''|[^'])*'|\[[^\]]*\])\s+#[\s\S]*$/, '$1')
    : line.replace(/(?:^|\s+)#.*$/, '');

function skFront(text) {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);

  if (!match) return { fields: null, body: text, opened: /^---[ \t]*\r?\n/.test(text), head: '' };

  const fields = {};
  const lines = match[1].split(/\r?\n/);
  const indented = index => index < lines.length && (/^\s/.test(lines[index]) || !lines[index].trim());

  for (let index = 0; index < lines.length; index++) {
    const kv = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(lines[index]);

    if (!kv) continue;
    /** @type {any} a line's text, a block's, a list, or a map kept as its text */
    let value = uncomment(kv[2].trim());
    const under = lines.slice(index + 1).find(line => line.trim()) || '';

    const text = /^\s/.test(under) && !/^\s*(?:-|[\w.-]+:|(["']).*?\1:)(?:\s|$)/.test(under); // no list, no map

    // a value going on over the indented lines under it, folded as YAML folds it: a space, or the breaks blank lines make
    if (value ? !/^[|>][+-]?$/.test(value) : text) {
      let gap = '';

      while (indented(index + 1)) {
        const raw = lines[++index].trim();
        const line = /^["'[]/.test(value) ? raw : uncomment(raw);

        if (line) value += (gap || (value && ' ')) + line;
        gap = line ? '' : `${gap}\n`;
      }

      value = uncomment(value);
    }

    if (/^[|>][+-]?$/.test(value)) {
      const body = [];

      while (indented(index + 1)) body.push(lines[++index].trim());
      value = body.join(value[0] === '>' ? ' ' : '\n').trim();
    } else if (!value && index + 1 < lines.length && /^\s*-\s/.test(lines[index + 1])) {
      value = [];

      while (index + 1 < lines.length && /^\s*-\s/.test(lines[index + 1])) {
        value.push(unquote(uncomment(lines[++index].replace(/^\s*-\s+/, '').trim())));
      }
    } else if (!value && indented(index + 1) && lines[index + 1]?.trim()) {
      const body = [];

      while (indented(index + 1)) body.push(lines[++index]);
      value = { text: body.join('\n') };
    } else if (/^\[.*\]$/.test(value)) {
      value = value
        .slice(1, -1)
        .split(',')
        .map(item => unquote(item.trim()))
        .filter(Boolean);
    } else value = unquote(value);

    fields[kv[1]] = value;
  }

  return { fields, body: text.slice(match[0].length), opened: true, head: match[0] };
}

const edString = value => (typeof value === 'string' ? value : '');

const edList = value =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string' && value
      ? value
          .split(/,(?![^(]*\))/)
          .map(item => item.trim())
          .filter(Boolean)
      : [];

/** A yes or a no of the header, in each way Claude Code takes one; `other` for anything else. */
const flagOf = (value, other) => {
  const said = String(value ?? '').toLowerCase();

  return /^(?:true|yes|on|1)$/.test(said) || (/^(?:false|no|off|0)$/.test(said) ? false : other);
};

/** A skill's tools: a list, or a line of them apart by commas or spaces, those inside brackets a tool's own. */
const toolsOf = value =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string'
      ? value.match(/(?:\((?:[^()]|\([^()]*\))*\)|[^\s,])+/g) || []
      : [];

/** A value as YAML writes it on one line: bare where that reads back the same, else in double quotes. */
function skYaml(value, quoted = false) {
  const text = String(value);

  const bare =
    !quoted &&
    text &&
    /^[^\s\-?:,[\]{}#&*!|>'"%@`]/.test(text) &&
    !/:\s|\s#|:$|\s$|\n/.test(text) &&
    !/^(?:true|false|yes|no|on|off|null|~|[-+]?\.?\d[\d._]*(?:e[-+]?\d+)?)$/i.test(text);

  return bare ? text : JSON.stringify(text);
}

/** The text with one key of its header as `lines` (none: the key gone), the rest as written — a header made if none. */
function skYamlSet(text, key, lines) {
  const head = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);

  if (!head) return lines.length ? `---\n${lines.join('\n')}\n---\n\n${text}` : text;
  const start = head[0].indexOf('\n') + 1;
  const inner = head[1].split('\n');
  const at = inner.findIndex(line => line.startsWith(`${key}:`));

  if (at >= 0) {
    let end = at + 1;

    while (
      end < inner.length &&
      (/^[ \t]/.test(inner[end]) ||
        /^-\s/.test(inner[end]) ||
        (!inner[end].trim() && end + 1 < inner.length && /^[ \t]/.test(inner[end + 1])))
    ) {
      end++;
    }

    inner.splice(at, end - at, ...lines);
  } else if (lines.length) {
    const name = inner.findIndex(line => line.startsWith('name:'));

    // a name leads, a description follows it, the rest go last
    inner.splice(key === 'name' ? 0 : key === 'description' ? name + 1 : inner.length, 0, ...lines);
  }

  return `${text.slice(0, start)}${inner.join('\n')}${text.slice(start + head[1].length)}`;
}

// ---- colour: highlight.js's own markup, under the text field ----------------------------------------------------------
function skEdLang(doc) {
  if (doc.md) return 'markdown';
  const ext = (/\.([\w]+)$/.exec(doc.path) || [])[1]?.toLowerCase();
  const lang = ED_LANGS[ext] || (/^makefile$/i.test(doc.path.split('/').pop()) ? 'makefile' : null);

  return lang && typeof hljs !== 'undefined' && hljs.getLanguage(lang) ? lang : null;
}

function skEdColour(doc, text) {
  // a last line break draws no line in a <pre>; a space after it makes the line the text field has
  const tail = !text || text.endsWith('\n') ? ' ' : '';

  if (!doc.lang || text.length > ED_COLOUR) return esc(text) + tail;

  try {
    const head = doc.md ? /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(text)?.[0] || '' : '';
    const body = text.slice(head.length);

    return (
      (head ? hljs.highlight(head, { language: 'yaml', ignoreIllegals: true }).value : '') +
      (body ? hljs.highlight(body, { language: doc.lang, ignoreIllegals: true }).value : '') +
      tail
    );
  } catch {
    return esc(text) + tail;
  }
}

// ---- open, build, close ------------------------------------------------------------------------------------------------
/** A skill's file in the editor: `path` inside its folder ('' a command's own), writable at once with `edit`, the
 *  caret put by `caret` ('description', 'body', or {start, end}). A draft of it comes back, writable, said so. */
async function skEdOpen(skill, path, { edit = false, caret = null } = {}) {
  const kind = edKind(skill);
  const key = `${kind.id(skill)}\n${path}`;

  if (ske.doc?.key === key) {
    if (edit) skEdEdit(ske.doc, caret);
    return;
  }

  skEdClose();
  ske.loading = key;
  skPageDraw();
  let got;

  try {
    got = await api('GET', kind.url({ dir: skill.dir, file: skill.file, path }));
  } catch (error) {
    if (ske.loading !== key) return;
    ske.loading = '';
    ske.refused = `${key}\n${sk.loads}`; // not asked again by itself till the lists are read anew
    if (path && skp.file === path) skp.file = null;
    skPageDraw();
    note($('#skpage .skph') || $('#skpage'), `Could not open it: ${error.message}`, true);
    return;
  }

  if (ske.loading !== key) return;
  ske.loading = '';
  const text = got.text === undefined ? null : unCr(got.text);
  const main = path === skMainPath(skill);

  const doc = {
    key,
    kind,
    item: skill,
    dir: skill.dir || String(got.file).replace(/\/[^/]*$/, ''),
    path: got.path,
    file: got.file,
    main,
    md: main || /\.(?:md|markdown)$/i.test(got.path),
    text,
    disk: { text, hash: got.hash },
    base: { text, hash: got.hash },
    buf: text,
    editing: false,
    writeWhy: got.writeWhy,
    big: got.big,
    script: got.script,
    clash: null,
    flash: '',
    savedAt: got.mtime,
  };

  doc.lang = text === null ? null : skEdLang(doc);
  const draft = text !== null && !doc.writeWhy ? skDrafts()[doc.file] : null;

  if (draft && draft.text !== text) {
    doc.base = { text: draft.orig ?? text, hash: draft.hash };
    doc.buf = draft.text;
    doc.editing = true;
    doc.flash = `Your unsaved edit from ${rel(draft.at)} ago is back: save it, or Cancel to let it go.`;
    if (draft.hash !== got.hash) doc.clash = { text, hash: got.hash };
  } else {
    if (draft) skDraftSet(doc.file, null); // the disk has it already
    doc.editing = edit && !doc.writeWhy && text !== null;
  }

  ske.doc = doc;
  skEdBuild(doc);
  skPageDraw();
  if (doc.editing) skEdFocus(doc, caret);
  clearInterval(ske.pollT);
  ske.pollT = setInterval(skEdPoll, ED_POLL_MS);
}

/** Edit pressed: a page's SKILL.md (or a file) in the editor, writable. */
function skEdStart(skill, path = skMainPath(skill), opts = {}) {
  if (skill.writeWhy) return note($('#skpage .skph') || $('#skpage'), `Read-only here: ${skill.writeWhy}`, true);

  if (skill.kind === 'agent') ska.tab = 'prompt';
  else if (path === skMainPath(skill)) skp.tab = 'md';
  else {
    skp.tab = 'files';
    skp.file = path;
  }

  skEdOpen(skill, path, { ...opts, edit: true });
}

/** The editor let go: an unsaved edit kept as a draft. */
function skEdClose() {
  const doc = ske.doc;

  clearInterval(ske.pollT);
  ske.loading = '';
  if (!doc) return;
  ske.doc = null; // first: the draft's dot redraws the page, which must not find it
  clearTimeout(doc.pvT);
  skEdMarks(null);
  skEdAskMark(null);
  doc.root.remove();
  skDraftNow(doc);
}

function skEdHtml(doc) {
  const views = doc.md
    ? `<div class="skedviews" role="group" aria-label="Write, split or preview">${[
        ['write', 'Write'],
        ['split', 'Split'],
        ['preview', 'Preview'],
      ]
        .map(([view, label]) => `<button type="button" data-view="${view}" aria-pressed="false">${label}</button>`)
        .join('')}</div>`
    : '';

  const agent = doc.item.kind === 'agent';

  const form = doc.main
    ? `<div class="skedform" hidden>${
        doc.item.kind === 'command'
          ? ''
          : '<label class="skf name"><span class="skl">Name</span><input data-f="name" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Name"></label>'
      }${agent ? '' : '<div class="skf sw"><span class="skl">Who calls it</span><label><input type="checkbox" data-f="auto"> Claude, when it fits</label><label><input type="checkbox" data-f="typed"> <span class="skedtyped">You, as a / command</span></label></div>'}<label class="skf desc"><span class="skl">Description <em class="skedcount"></em></span><textarea data-f="description" rows="2" aria-label="Description: what it does and when to use it"></textarea></label><div class="skf tools"><span class="skl">${agent ? 'The tools it has — none listed, every one the chat has' : 'Tools it may use without asking'}</span><div class="skedchips"><span class="chips"></span><input data-f="tool" placeholder="add one — Read, Bash(git *)" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Add a tool"></div></div></div>`
    : '';

  const body =
    doc.text === null
      ? `<div class="skedno"><p>${esc(doc.big ? 'Over 256 kB: too big to edit here.' : 'Not text: the board edits text files alone.')}</p><button type="button" class="skbtn" data-ed="outside">Open in ${esc(editor().name)}</button></div>`
      : `<div class="skedwrap"><div class="skedsrc"><div class="skedstack"><pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="soft" aria-label="${esc(doc.path)}"></textarea></div></div><div class="skedpv" aria-label="Preview"></div></div>`;

  return `<div class="skedbar">${
    doc.main
      ? ''
      : `<button type="button" class="skbtn icon" data-ed="back" title="Back to its files" aria-label="Back to its files">‹</button><code class="skedname">${esc(doc.path)}</code>${doc.script ? '<span class="skwarn">runs</span>' : ''}`
  }<span class="skedstate" role="status"><i></i><span></span></span><span class="grow"></span>${views}${
    doc.main && doc.text !== null
      ? '<button type="button" class="skbtn" data-ed="form" aria-pressed="false" title="Its header as a form, over the text">Header</button>'
      : ''
  }<button type="button" class="skbtn" data-ed="ask" title="Select a passage, then ask Claude to change it — a chat in the project">Ask Claude…</button><button type="button" class="skbtn" data-ed="edit">Edit</button><button type="button" class="skbtn" data-ed="cancel">Cancel</button><button type="button" class="skbtn pri" data-ed="save" title="Save and go back to reading · ⌘S saves and stays">Save</button></div>
    <p class="skedro" hidden></p>
    <div class="skedconfirm" hidden><span>Discard your edit? It goes for good.</span><button type="button" class="skbtn" data-ed="discard">Discard</button><button type="button" class="skbtn pri" data-ed="keep">Keep editing</button></div>
    <div class="skedclash" hidden><p><b>A chat changed this file while you were editing it.</b> Saving now would wipe out its change, so Save waits for you to choose.</p><pre class="skeddiff" hidden></pre><div class="acts"><button type="button" class="skbtn" data-ed="diff">Show what it changed</button><button type="button" class="skbtn" data-ed="theirs">Take theirs</button><button type="button" class="skbtn pri" data-ed="mine">Save mine over it</button></div></div>
    <div class="skedgone" hidden><p><b>The board no longer finds this file.</b> A branch was switched, or a chat moved it. Your edit stays here and in this browser: copy it, or save it once the file is back.</p><button type="button" class="skbtn" data-ed="copy">Copy your edit</button></div>
    <p class="skedflash" hidden></p>
    <form class="skedask" hidden><label><span class="skl"></span><textarea rows="2" placeholder="Make this step check the migration against a copy first"></textarea></label><div class="acts"><button type="button" class="skbtn" data-ed="askno">Cancel</button><button type="submit" class="skbtn pri"></button></div></form>
    ${form}
    <div class="skedfind" role="search" hidden><input class="skedq" placeholder="Find in the file" aria-label="Find in the file" spellcheck="false" autocomplete="off"><span class="skedn" aria-live="polite"></span><button type="button" class="skbtn icon" data-ed="prev" title="The one before · ⇧⏎" aria-label="The one before">↑</button><button type="button" class="skbtn icon" data-ed="next" title="The next · ⏎" aria-label="The next">↓</button><span class="skedrep"><input class="skedr" placeholder="Replace with" aria-label="Replace with" spellcheck="false" autocomplete="off"><button type="button" class="skbtn" data-ed="rep">Replace</button><button type="button" class="skbtn" data-ed="repall">All</button></span><button type="button" class="skx" data-ed="findx" aria-label="Close find" title="Close · esc">×</button></div>
    ${body}
    ${
      doc.main && doc.kind.sees(doc)
        ? `<div class="skedsees" hidden><div class="top"><b>What Claude sees</b><span>this line, in every chat’s list of ${agent ? 'agents' : 'skills'}</span><span class="grow"></span><span class="count"></span></div><div class="meter"><i></i></div><p class="line"></p><ul class="checks"></ul></div>`
        : ''
    }
    <div class="skedfoot"><code>${esc(homePath(doc.file))}</code><span class="grow"></span><span class="skedpos"></span></div>`;
}

function skEdBuild(doc) {
  const root = document.createElement('div');

  root.className = 'sked';
  root.innerHTML = skEdHtml(doc);
  doc.root = root;
  doc.area = root.querySelector('.skedstack textarea');
  doc.pre = root.querySelector('.skedstack pre');
  doc.src = root.querySelector('.skedsrc');

  if (doc.area) {
    doc.area.value = doc.buf;
    skEdWire(doc);
    skEdPaintText(doc);
  }

  skEdPaint(doc);
}

/** After the page is drawn: the editor into its slot, the keys where they were. */
function skEdAttach() {
  const slot = $('#skedslot');

  if (!slot) return;

  if (!ske.doc) {
    if (ske.loading) slot.innerHTML = '<p class="skmute">Reading…</p>';
    return;
  }

  if (slot.firstChild === ske.doc.root) return;

  const had = /** @type {HTMLInputElement | null} */ (
    ske.doc.root.contains(document.activeElement) ? document.activeElement : null
  );

  const sel = had && 'selectionStart' in had ? [had.selectionStart, had.selectionEnd] : null;
  const top = ske.doc.src?.scrollTop || 0;

  slot.replaceChildren(ske.doc.root);
  if (ske.doc.src) ske.doc.src.scrollTop = top;

  if (had) {
    had.focus({ preventScroll: true });

    try {
      if (sel) had.setSelectionRange(sel[0], sel[1]);
    } catch {
      // a checkbox has no selection to put back
    }
  }

  skEdPaint(ske.doc);
}

// ---- the text field and its copy ---------------------------------------------------------------------------------------
const ED_LIST = /^(\s*)([-*+]|(\d+)[.)])(\s+)(.*)$/;

function skEdInsert(doc, text) {
  const area = doc.area;

  area.focus({ preventScroll: true });
  if (document.execCommand('insertText', false, text)) return; // its own input event follows, and ⌘Z takes it back
  area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end');
  area.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The text made `next` by the one stretch that differs, as typed — undo takes it back — the keys left where they were. */
function skEdReplace(doc, next, holder = document.activeElement) {
  const prev = doc.area.value;

  if (next === prev) return;
  let start = 0;
  let tail = 0;

  while (start < prev.length && start < next.length && prev[start] === next[start]) start++;

  while (
    tail < prev.length - start &&
    tail < next.length - start &&
    prev[prev.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail++;
  }

  const field = /** @type {HTMLInputElement} */ (holder);

  const sel =
    field && field !== doc.area && 'selectionStart' in field ? [field.selectionStart, field.selectionEnd] : null;

  const top = doc.src.scrollTop;

  doc.area.focus({ preventScroll: true });
  doc.area.setSelectionRange(start, prev.length - tail);
  skEdInsert(doc, next.slice(start, next.length - tail));
  doc.src.scrollTop = top;

  if (field && field !== doc.area && field.isConnected) {
    field.focus({ preventScroll: true });

    try {
      if (sel) field.setSelectionRange(sel[0], sel[1]);
    } catch {
      // a checkbox has no selection to put back
    }
  }
}

function skEdPaintText(doc) {
  doc.pre.innerHTML = skEdColour(doc, doc.buf);
  if (doc.find?.open) skEdSearch(doc, true);
}

/** The text field's own keys: Tab indents, a list goes on at ⏎ and an empty item ends it, ⌘S saves, esc leaves it. */
function skEdKeys(doc, event) {
  const area = doc.area;

  if ((event.metaKey || event.ctrlKey) && !event.altKey && keyOf(event) === 'KeyS') {
    event.preventDefault();
    skEdSave(true);
    return;
  }

  if (event.key === 'Escape' && !event.metaKey && !event.altKey && !event.ctrlKey) {
    event.preventDefault();
    area.blur();
    return;
  }

  if (!doc.editing || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
  const lineStart = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;

  if (event.key === 'Tab') {
    event.preventDefault();

    if (!event.shiftKey) return skEdInsert(doc, '  ');
    const spaces = /^ {1,2}/.exec(area.value.slice(lineStart))?.[0].length || 0;

    if (!spaces) return;
    const caret = area.selectionStart;

    area.setSelectionRange(lineStart, lineStart + spaces);
    skEdInsert(doc, '');
    area.setSelectionRange(Math.max(lineStart, caret - spaces), Math.max(lineStart, caret - spaces));
    return;
  }

  if (event.key !== 'Enter' || event.shiftKey) return;
  const line = area.value.slice(lineStart, area.selectionStart);
  const list = ED_LIST.exec(line);

  if (!list || area.selectionStart !== area.selectionEnd || (area.value[area.selectionStart] ?? '\n') !== '\n') return;
  event.preventDefault();

  if (!list[5].trim()) {
    area.setSelectionRange(lineStart, area.selectionStart); // an empty item ends the list
    skEdInsert(doc, '');
    return;
  }

  skEdInsert(doc, `\n${list[1]}${list[3] ? `${Number(list[3]) + 1}${list[2].slice(-1)}` : list[2]}${list[4]}`);
}

function skEdWire(doc) {
  const area = doc.area;
  const root = doc.root;

  area.addEventListener('input', () => {
    doc.buf = area.value;
    area.scrollTop = area.scrollLeft = 0; // the field never scrolls itself: the box round both layers does
    skEdPaintText(doc);
    doc.flash = '';
    doc.confirm = false;
    doc.ask = null; // its lines have moved
    clearTimeout(doc.draftT);
    doc.draftT = setTimeout(() => skDraftNow(doc), 250);
    skEdPaint(doc);
  });

  area.addEventListener('scroll', () => {
    area.scrollTop = area.scrollLeft = 0;
  });

  area.addEventListener('keydown', event => skEdKeys(doc, event));

  for (const type of ['keyup', 'mouseup', 'select', 'focus']) {
    area.addEventListener(type, () => skEdPos(doc));
  }

  root.addEventListener('click', event => {
    const view = event.target.closest('[data-view]')?.dataset.view;

    if (view) {
      prefs.skView = view;
      savePrefs();
      return skEdPaint(doc);
    }

    const chip = event.target.closest('.skedchips [data-tool]');

    if (chip) return skEdTools(doc, tools => tools.filter(tool => tool !== chip.dataset.tool));
    const act = event.target.closest('[data-ed]')?.dataset.ed;

    if (act) skEdAct(doc, act, event.target.closest('[data-ed]'));
  });

  root.addEventListener('input', event => {
    if (event.target.matches('[data-f="name"], [data-f="description"]')) skEdField(doc, event.target);
    if (event.target.matches('.skedq')) skEdSearch(doc);
  });

  root.addEventListener('change', event => {
    if (event.target.matches('[data-f="auto"], [data-f="typed"]')) skEdField(doc, event.target);
  });

  root.addEventListener('keydown', event => {
    const field = event.target;

    if (field.matches('[data-f="description"]') && event.key === 'Enter') event.preventDefault(); // one paragraph

    if (field.matches('[data-f="tool"]')) {
      if ((event.key === 'Enter' || event.key === ',') && field.value.trim()) {
        event.preventDefault();
        const tool = field.value.trim();

        field.value = '';
        skEdTools(doc, tools => (tools.includes(tool) ? tools : [...tools, tool]));
      } else if (event.key === 'Backspace' && !field.value) skEdTools(doc, tools => tools.slice(0, -1));
    }

    if (field.matches('.skedq')) {
      if (event.key === 'Enter') {
        event.preventDefault();
        skEdFindGo(doc, event.shiftKey ? -1 : 1);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        skEdFindClose(doc);
      }
    }

    if (field.matches('.skedr')) {
      if (event.key === 'Enter') {
        event.preventDefault();
        skEdAct(doc, 'rep', field);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        skEdFindClose(doc);
      }
    }

    if (field.closest('.skedask') && event.key === 'Escape') {
      event.preventDefault();
      skEdAct(doc, 'askno', field);
    }

    if (field.closest('.skedask textarea') && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      field.form.requestSubmit();
    }
  });

  root.querySelector('.skedask').addEventListener('submit', event => {
    event.preventDefault();
    skEdAskGo(doc, event.target.querySelector('textarea').value.trim());
  });
}

/** Where the caret is, in the foot: line and column, and how much is selected. */
function skEdPos(doc) {
  const area = doc.area;
  const before = area.value.slice(0, area.selectionStart);
  const picked = area.selectionEnd - area.selectionStart;
  const pos = doc.root.querySelector('.skedpos');

  pos.textContent = `line ${before.split('\n').length}, column ${area.selectionStart - before.lastIndexOf('\n')}${picked ? ` · ${picked} selected` : ''}`;
  doc.root.querySelector('[data-ed="ask"]').disabled = !picked || !!doc.writeWhy;
}

/** The copy's text nodes, each with where it starts in the text: what a range for a place in the text is made from. */
function skEdNodes(doc) {
  const nodes = [];
  const walker = document.createTreeWalker(doc.pre, NodeFilter.SHOW_TEXT);
  let at = 0;

  for (let node = /** @type {Text} */ (walker.nextNode()); node; node = /** @type {Text} */ (walker.nextNode())) {
    nodes.push({ node, start: at, end: at + node.data.length });
    at += node.data.length;
  }

  return nodes;
}

function skEdRange(nodes, start, end) {
  const from = nodes.find(entry => start >= entry.start && start <= entry.end);
  const to = nodes.find(entry => end >= entry.start && end <= entry.end);

  if (!from || !to) return null;
  const range = new Range();

  range.setStart(from.node, start - from.start);
  range.setEnd(to.node, end - to.start);
  return range;
}

/** A place in the text scrolled into sight in the box round both layers. */
function skEdReveal(doc, start, end = start) {
  if (!doc.src?.isConnected) return;
  const range = skEdRange(skEdNodes(doc), start, Math.max(end, Math.min(start + 1, doc.buf.length)));
  const rect = range?.getClientRects()[0] || range?.getBoundingClientRect();

  if (!rect) return;
  const box = doc.src.getBoundingClientRect();
  const margin = 28;

  if (rect.top < box.top + margin) doc.src.scrollTop -= box.top + margin - rect.top;
  else if (rect.bottom > box.bottom - margin) doc.src.scrollTop += rect.bottom - box.bottom + margin;
}

function skEdFocus(doc, caret) {
  const area = doc.area;

  if (!area) return;
  let range = null;

  if (caret === 'description') {
    const line = /^description:[ \t]*(.*)$/m.exec(doc.buf);

    if (line) {
      const end = line.index + line[0].length - (/["']$/.test(line[1]) && line[1].length > 1 ? 1 : 0);

      range = [end, end];
    }
  } else if (caret === 'body') {
    const head = skFront(doc.buf).head;
    const at = head.length + (/^\n*/.exec(doc.buf.slice(head.length))?.[0].length || 0);

    range = [at, at];
  } else if (caret && typeof caret === 'object') range = [caret.start, caret.end];

  area.focus({ preventScroll: true });
  if (range) area.setSelectionRange(...range);
  requestAnimationFrame(() => skEdReveal(doc, area.selectionStart, area.selectionEnd));
  skEdPos(doc);
}

/** Writable: an open file made so (Edit, a double-click). */
function skEdEdit(doc, caret = null) {
  if (doc.writeWhy || doc.text === null) return;
  doc.editing = true;
  skEdPaint(doc);
  skEdFocus(doc, caret);
}

// ---- what everything around the text says ------------------------------------------------------------------------------
function skEdPaint(doc) {
  const root = doc.root;
  const $in = sel => root.querySelector(sel);
  const dirty = skEdDirty(doc);

  const state = doc.gone
    ? 'gone'
    : doc.clash
      ? 'clash'
      : doc.saving
        ? 'saving'
        : dirty
          ? 'dirty'
          : doc.editing
            ? 'saved'
            : 'read';

  const chip = $in('.skedstate');

  chip.dataset.s = state;

  chip.lastChild.textContent =
    { gone: 'Gone from the disk', clash: 'Changed on disk', saving: 'Saving…', dirty: 'Unsaved' }[state] ||
    (state === 'saved'
      ? `Saved${doc.savedAt ? ` ${Date.now() - doc.savedAt < 10_000 ? 'just now' : `${rel(doc.savedAt)} ago`}` : ''}`
      : doc.writeWhy
        ? 'Read-only'
        : 'Reading');

  if (doc.area) {
    doc.area.readOnly = !doc.editing;
    root.dataset.shown = doc.md ? prefs.skView : 'write';

    for (const button of root.querySelectorAll('[data-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.view === root.dataset.shown));
    }
  }

  root.classList.toggle('editing', doc.editing);
  $in('[data-ed="edit"]').hidden = doc.editing || !!doc.writeWhy || doc.text === null;
  $in('[data-ed="cancel"]').hidden = $in('[data-ed="save"]').hidden = !doc.editing;
  $in('[data-ed="save"]').disabled = !dirty || !!doc.gone || !!doc.clash || !!doc.saving;
  $in('[data-ed="ask"]').hidden = !!doc.writeWhy || doc.text === null;
  const form = $in('[data-ed="form"]');

  if (form) {
    form.hidden = !doc.editing;
    form.setAttribute('aria-pressed', String(prefs.skForm));
  }

  const readOnly = $in('.skedro');

  readOnly.hidden = !doc.writeWhy;
  readOnly.textContent = doc.writeWhy ? `Read-only here: ${doc.writeWhy}.` : '';
  $in('.skedconfirm').hidden = !doc.confirm;
  $in('.skedgone').hidden = !doc.gone || !dirty;
  $in('.skedclash').hidden = !doc.clash || !!doc.gone;
  const flash = $in('.skedflash');

  flash.hidden = !doc.flash;
  flash.textContent = doc.flash;
  const ask = $in('.skedask');

  ask.hidden = !doc.ask;
  skEdAskMark(doc);

  if (doc.ask) {
    const [from, to] = [
      doc.buf.slice(0, doc.ask.start).split('\n').length,
      doc.buf.slice(0, doc.ask.end).split('\n').length,
    ];

    ask.querySelector('.skl').textContent =
      `Ask Claude about ${from === to ? `line ${from}` : `lines ${from}–${to}`} of ${doc.path}: what should change?`;

    ask.querySelector('[type="submit"]').textContent = dirty ? 'Save, then start the chat' : 'Start the chat';
  }

  const fields = $in('.skedform');

  if (fields) {
    fields.hidden = !doc.editing || !prefs.skForm;
    if (!fields.hidden) skEdFormSync(doc);
  }

  const sees = $in('.skedsees');

  if (sees) {
    sees.hidden = !doc.editing;
    if (doc.editing) doc.kind.sees(doc)(doc);
  }

  if (doc.area) {
    skEdPos(doc);
    clearTimeout(doc.pvT);
    if (root.dataset.shown !== 'write') doc.pvT = setTimeout(() => skEdPreview(doc), doc.pvDrawn ? 150 : 0);
  }
}

/** The page as the skill's page draws it: its header's fields, then its body. */
function skEdPreview(doc) {
  const { fields, body } = doc.main ? skFront(doc.buf) : { fields: null, body: doc.buf };
  const rendered = md(body.replace(/^(?:[ \t]*\n)+/, ''), doc.dir);

  doc.pvDrawn = true;

  doc.root.querySelector('.skedpv').innerHTML =
    `${fields ? skFmHtml(fields) : ''}<div class="skmd text ${rendered.cls}">${rendered.html}</div>`;
}

/** What Claude sees of it, as typed: its line in the listing, its share of the 1,536 characters, what is off. */
function skEdSees(doc) {
  const box = doc.root.querySelector('.skedsees');
  const { fields, opened } = skFront(doc.buf);
  const folder = doc.dir.split('/').pop();
  const name = edString(fields?.name).trim() || folder;
  const description = edString(fields?.description).trim();
  const listed = [description, edString(fields?.when_to_use).trim()].filter(Boolean).join(' ');
  const hidden = flagOf(fields?.['disable-model-invocation'], false);
  const checks = [];

  if (!fields) {
    checks.push([
      'fail',
      opened
        ? 'The header never closes: Claude sees no name or description'
        : 'No header: Claude goes by the folder’s name and the first paragraph',
    ]);
  } else {
    checks.push(['ok', 'The header closes']);
    const own = edString(fields.name).trim();

    if (!own) checks.push(['info', `No name: the folder’s, ${folder}, stands in`]);
    else if (!ED_NAME.test(own)) checks.push(['warn', 'A name is lowercase letters, digits and hyphens, 64 at most']);
    else if (own !== folder) checks.push(['warn', `Named ${own} in a folder called ${folder}`]);
    else checks.push(['ok', 'Named as its folder']);

    checks.push(
      description ? ['ok', 'Has a description'] : ['fail', 'No description: Claude has nothing to pick it by'],
    );

    if (listed.length > ED_CAP) {
      checks.push(['warn', `The listing cuts it at ${ED_CAP.toLocaleString('en')} characters`]);
    }

    for (const key of Object.keys(fields).filter(known => !doc.kind.keys.has(known))) {
      checks.push(['info', `${key} isn’t one of Claude Code’s keys`]);
    }

    if (hidden) checks.push(['info', `disable-model-invocation: only you call it, as /${name}`]);

    if (!flagOf(fields['user-invocable'], true)) {
      checks.push(['info', 'user-invocable: false, so it isn’t in the / menu']);
    }
  }

  box.querySelector('.count').textContent = hidden
    ? 'not listed'
    : `${Math.min(listed.length, ED_CAP).toLocaleString('en')} of ${ED_CAP.toLocaleString('en')} characters`;

  box.querySelector('.meter').classList.toggle('over', listed.length > ED_CAP);
  box.querySelector('.meter i').style.width = hidden ? '0%' : `${Math.min(100, (listed.length / ED_CAP) * 100)}%`;
  const line = box.querySelector('.line');

  line.classList.toggle('none', hidden || !listed);

  line.innerHTML = hidden
    ? esc(`Nothing: Claude isn’t told of it, so it loads only when you type /${name}.`)
    : !listed
      ? esc(`- ${name}: (nothing for Claude to go by)`)
      : `${esc(`- ${name}: ${listed.slice(0, ED_CAP)}`)}${listed.length > ED_CAP ? `<span class="cut">${esc(listed.slice(ED_CAP, ED_CAP + 120))}…</span>` : ''}`;

  box.querySelector('.checks').innerHTML = checks
    .map(([kind, text]) => `<li${kind === 'ok' ? '' : ` class="${kind}"`}>${esc(text)}</li>`)
    .join('');
}

/** What Claude sees of an agent, as typed: its line in every chat's list of agents, and what Claude Code would not read. */
function skEdAgentSees(doc) {
  const box = doc.root.querySelector('.skedsees');
  const { fields, opened } = skFront(doc.buf);
  const own = edString(fields?.name).trim();
  const name = own || doc.path.replace(/\.md$/, '');
  const description = edString(fields?.description).trim();
  const tools = edList(fields?.tools);
  const denied = edList(fields?.disallowedTools);
  const said = tools.length ? tools.join(', ') : denied.length ? `All tools except ${denied.join(', ')}` : '*';
  const line = `- ${name}: ${description} (Tools: ${said})`;
  const color = edString(fields?.color).trim();
  const loose = key => key.toLowerCase().replace(/[-_]/g, '');
  const checks = [];

  if (!fields) {
    checks.push([
      'fail',
      opened
        ? 'The header never closes: Claude Code reads no agent in it'
        : 'No header: Claude Code reads no agent in it',
    ]);
  } else {
    checks.push(['ok', 'The header closes']);
    if (!own) checks.push(['warn', 'No name: the docs ask for one']);
    else if (!ED_AGENT_NAME.test(own)) checks.push(['warn', 'A name is lowercase letters, digits and hyphens']);
    else checks.push(['ok', 'Named']);

    checks.push(
      description ? ['ok', 'Has a description'] : ['fail', 'No description: Claude has nothing to pick it by'],
    );

    for (const key of Object.keys(fields).filter(known => !ED_AGENT_KEYS.has(known))) {
      const meant =
        loose(key) === 'allowedtools' ? 'tools' : [...ED_AGENT_KEYS].find(known => loose(known) === loose(key));

      checks.push(
        meant ? ['warn', `${key}: Claude Code reads ${meant}`] : ['info', `${key} isn’t one of Claude Code’s keys`],
      );
    }

    if (color && !ED_AGENT_COLORS.includes(color)) {
      checks.push(['warn', `colour ${color}: Claude Code knows ${ED_AGENT_COLORS.join(', ')}`]);
    }
  }

  box.querySelector('.count').textContent = `${line.length.toLocaleString('en')} characters`;
  box.querySelector('.meter').hidden = true; // an agent's line has no cap of its own
  const shown = box.querySelector('.line');

  shown.classList.toggle('none', !description);
  shown.textContent = line;

  box.querySelector('.checks').innerHTML = checks
    .map(([kind, text]) => `<li${kind === 'ok' ? '' : ` class="${kind}"`}>${esc(text)}</li>`)
    .join('');
}

// ---- the header as a form: each control writes its own lines of the text, which stays the source -------------------
function skEdFormSync(doc) {
  const form = doc.root.querySelector('.skedform');
  const fields = skFront(doc.buf).fields || {};

  const put = (key, value) => {
    const control = form.querySelector(`[data-f="${key}"]`);

    if (control && control !== doc.formAt && control !== document.activeElement && control.value !== value) {
      control.value = value; // never under the hand that types in it
    }
  };

  put('name', edString(fields.name));
  put('description', edString(fields.description));
  const listed = [edString(fields.description).trim(), edString(fields.when_to_use).trim()].filter(Boolean).join(' ');
  const count = form.querySelector('.skedcount');

  if (doc.item.kind === 'agent') count.textContent = `${listed.length.toLocaleString('en')} characters`;
  else {
    form.querySelector('[data-f="auto"]').checked = !flagOf(fields['disable-model-invocation'], false);

    form.querySelector('[data-f="typed"]').checked = flagOf(fields['user-invocable'], true);
    const name = edString(fields.name).trim() || doc.dir.split('/').pop();

    form.querySelector('.skedtyped').textContent = `You, as /${doc.item.kind === 'command' ? doc.item.call : name}`;
    count.textContent = `${listed.length.toLocaleString('en')} of ${ED_CAP.toLocaleString('en')}`;
    count.classList.toggle('over', listed.length > ED_CAP);
  }

  setHtml(
    form.querySelector('.chips'),
    doc.kind
      .toolsIn(fields[doc.kind.tools])
      .map(
        tool =>
          `<button type="button" class="skchip" data-tool="${esc(tool)}" title="Take it off">${esc(tool)}<span aria-hidden="true">×</span></button>`,
      )
      .join(''),
  );
}

/** A control of the form changed: its key's lines written over in the text, as typed. */
function skEdField(doc, control) {
  const key = control.dataset.f;
  const head = skFront(doc.buf).head;
  const value = control.value;
  let lines;

  if (key === 'name') lines = value.trim() ? [`name: ${skYaml(value.trim(), /^name:[ \t]*["']/m.test(head))}`] : [];
  else if (key === 'description') {
    const words = value.replace(/\s*\n\s*/g, ' ');
    const block = /^description:[ \t]*[|>][+-]?[ \t]*$/m.test(head);

    lines = !words.trim()
      ? []
      : block
        ? ['description: >-', `  ${words.trim()}`]
        : [`description: ${skYaml(words, /^description:[ \t]*["']/m.test(head))}`];
  } else if (key === 'auto') lines = control.checked ? [] : ['disable-model-invocation: true'];
  else if (key === 'typed') lines = control.checked ? [] : ['user-invocable: false'];

  doc.formAt = control;

  skEdReplace(
    doc,
    skYamlSet(doc.buf, key === 'auto' ? 'disable-model-invocation' : key === 'typed' ? 'user-invocable' : key, lines),
    control,
  );

  doc.formAt = null;
}

/** Its tools, changed by `change`, written in the style they were: a list of lines, [a, b], or a, b. */
function skEdTools(doc, change) {
  const { fields, head } = skFront(doc.buf);
  const key = doc.kind.tools;
  const tools = change(doc.kind.toolsIn(fields?.[key]));

  const style = new RegExp(`^${key}:[ \\t]*(?:#.*)?\\n[ \\t]*-`, 'm').test(head)
    ? 'lines'
    : new RegExp(`^${key}:[ \\t]*\\[`, 'm').test(head)
      ? 'flow'
      : 'comma';

  const lines = !tools.length
    ? []
    : style === 'lines'
      ? [`${key}:`, ...tools.map(tool => `  - ${skYaml(tool)}`)]
      : style === 'flow'
        ? [`${key}: [${tools.map(tool => skYaml(tool)).join(', ')}]`]
        : [`${key}: ${skYaml(tools.join(', '))}`];

  const input = doc.root.querySelector('[data-f="tool"]');

  skEdReplace(doc, skYamlSet(doc.buf, key, lines), input);
  input.focus({ preventScroll: true });
}

// ---- find and replace: the matches painted on the copy by the Highlight API ----------------------------------------
function skEdFindOpen(doc) {
  const bar = doc.root.querySelector('.skedfind');
  const input = bar.querySelector('.skedq');
  const picked = doc.area?.value.slice(doc.area.selectionStart, doc.area.selectionEnd);

  doc.find = { open: true, hits: [], at: -1 };
  bar.hidden = false;
  bar.querySelector('.skedrep').hidden = !doc.editing;
  if (picked && !picked.includes('\n')) input.value = picked;
  input.focus();
  input.select();
  skEdSearch(doc);
}

function skEdSearch(doc, keep = false) {
  const query = doc.root.querySelector('.skedq').value;
  const hits = [];

  if (query) {
    const hay = doc.buf.toLowerCase();
    const needle = query.toLowerCase();

    for (let at = hay.indexOf(needle); at >= 0 && hits.length < 5000; at = hay.indexOf(needle, at + needle.length)) {
      hits.push(at);
    }
  }

  const from = doc.area.selectionStart;
  const had = doc.find.hits[doc.find.at];

  doc.find.hits = hits;
  doc.find.length = query.length;

  doc.find.at = !hits.length
    ? -1
    : keep && had !== undefined
      ? Math.max(
          0,
          hits.findIndex(at => at >= had),
        )
      : Math.max(
          0,
          hits.findIndex(at => at >= from),
        );

  if (doc.find.at < 0 && hits.length) doc.find.at = 0;
  skEdFindShow(doc, !keep);
}

function skEdFindShow(doc, reveal) {
  const { hits, at, length } = doc.find;

  doc.root.querySelector('.skedn').textContent = !doc.root.querySelector('.skedq').value
    ? ''
    : hits.length
      ? `${at + 1} of ${hits.length}`
      : 'none';

  const nodes = skEdNodes(doc);
  const ranges = hits.map(start => skEdRange(nodes, start, start + length)).filter(Boolean);

  skEdMarks(ranges, ranges[at] || null);

  if (reveal && hits[at] !== undefined) {
    doc.area.setSelectionRange(hits[at], hits[at] + length);
    skEdReveal(doc, hits[at], hits[at] + length);
  }
}

/** The passage asked about, painted while the ask is open: the text field's own selection hides once it loses the keys. */
function skEdAskMark(doc) {
  if (!window.CSS?.highlights || typeof Highlight === 'undefined') return;
  const range = doc?.ask && skEdRange(skEdNodes(doc), doc.ask.start, doc.ask.end);

  if (range) CSS.highlights.set('skask', new Highlight(range));
  else CSS.highlights.delete('skask');
}

/** The find's paint: every match, and the one it is at; null takes both off. */
function skEdMarks(ranges, now = null) {
  if (!window.CSS?.highlights || typeof Highlight === 'undefined') return;

  if (!ranges) {
    CSS.highlights.delete('skmatch');
    CSS.highlights.delete('skmatchnow');
    return;
  }

  CSS.highlights.set('skmatch', new Highlight(...ranges));
  CSS.highlights.set('skmatchnow', new Highlight(...(now ? [now] : [])));
}

function skEdFindGo(doc, step) {
  if (!doc.find?.hits.length) return;
  doc.find.at = (doc.find.at + step + doc.find.hits.length) % doc.find.hits.length;
  skEdFindShow(doc, true);
}

function skEdFindClose(doc) {
  const hit = doc.find?.hits[doc.find.at];

  doc.root.querySelector('.skedfind').hidden = true;
  if (doc.find) doc.find.open = false;
  skEdMarks(null);
  doc.area.focus({ preventScroll: true });
  if (hit !== undefined) doc.area.setSelectionRange(hit, hit + doc.find.length);
}

// ---- save, cancel, a change on disk ----------------------------------------------------------------------------------
/** ⌘S (`stay`) or Save (back to reading, unless you wrote on meanwhile). True once the disk has it. */
async function skEdSave(stay) {
  const doc = ske.doc;

  if (!doc?.editing || doc.saving) return false;

  if (doc.gone) {
    note(
      doc.root.querySelector('.skedgone'),
      'Its file is gone: copy your edit, or save it once the file is back',
      true,
    );

    return false;
  }

  if (doc.clash) {
    note(doc.root.querySelector('.skedclash'), 'Choose first: take theirs, or save yours over it', true);
    return false;
  }

  if (doc.buf === doc.base.text) {
    if (!stay) skEdStop(doc);
    return true;
  }

  const sent = doc.buf; // what is typed while it is on its way is not saved with it

  doc.saving = true;
  skEdPaint(doc);

  try {
    const [route, which] = doc.kind.put(doc);
    const out = await api('PUT', route, { ...which, text: sent, base: doc.base.hash });

    doc.base = doc.disk = { text: sent, hash: out.hash };
    doc.savedAt = Date.now();
    doc.flash = '';
    skDraftNow(doc);
  } catch (error) {
    if (error.status === 409 && error.body?.hash) {
      doc.clash = { text: unCr(error.body.text || ''), hash: error.body.hash };
    } else {
      if (error.status === 404) doc.gone = true;
      note(doc.root.querySelector('[data-ed="save"]'), `Not saved: ${error.message}`, true);
    }

    return false;
  } finally {
    doc.saving = false;
    if (ske.doc === doc) skEdPaint(doc);
  }

  if (doc.main) doc.kind.saved();

  if (!stay && doc.buf === sent && ske.doc === doc) skEdStop(doc);
  return true;
}

/** Back to reading: a SKILL.md its page, a file read-only. */
function skEdStop(doc) {
  doc.editing = doc.confirm = false;
  doc.ask = null;
  doc.flash = '';
  if (doc.find?.open) skEdFindClose(doc);

  if (doc.main || doc.gone) {
    if (!doc.main) skp.file = null;
    skEdClose();
    skp.page = ska.page = null;
    skPageDraw();
    return;
  }

  skEdPaint(doc);
}

/** The disk moved under it (`text`, `hash`): taken quietly when nothing of yours is lost, else shown. */
function skEdMoved(doc, text, hash) {
  doc.disk = { text, hash };

  if (hash === doc.base.hash || doc.buf === text) {
    doc.base = { text, hash };
    doc.clash = null;
    if (doc.buf === text) skDraftSet(doc.file, null);
  } else if (doc.buf === doc.base.text) {
    const caret = [doc.area.selectionStart, doc.area.selectionEnd];

    doc.base = { text, hash };
    doc.buf = doc.area.value = text;
    doc.area.setSelectionRange(...caret.map(at => Math.min(at, text.length)));
    doc.savedAt = Date.now();
    skEdPaintText(doc);

    if (doc.editing) {
      doc.flash = 'A chat changed this file just now. You hadn’t typed anything, so this is its version.';
    }
  } else doc.clash = { text, hash };

  skEdPaint(doc);
}

async function skEdPoll() {
  const doc = ske.doc;

  if (!doc || doc.text === null || doc.saving || doc.polling || !sk.on || document.visibilityState !== 'visible') {
    return;
  }

  doc.polling = true;

  try {
    const got = await api('GET', doc.kind.url(doc, doc.disk.hash));

    if (ske.doc !== doc) return;
    skEdGone(doc, false);
    if (!got.same && !doc.saving && got.text !== undefined) skEdMoved(doc, unCr(got.text), got.hash);
  } catch (error) {
    if (error.status === 404 && ske.doc === doc) skEdGone(doc, true); // else the server away: the next poll asks again
  } finally {
    doc.polling = false;
  }
}

/** A line diff of what the file was when opened and what it is now: small, as a skill's files are. */
function skEdDiff(before, after) {
  const left = before.split('\n');
  const right = after.split('\n');

  if (left.length * right.length > 4_000_000) return 'Too long to compare here.';
  const table = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));

  for (let row = left.length - 1; row >= 0; row--) {
    for (let col = right.length - 1; col >= 0; col--) {
      table[row][col] =
        left[row] === right[col] ? table[row + 1][col + 1] + 1 : Math.max(table[row + 1][col], table[row][col + 1]);
    }
  }

  const out = [];
  let row = 0;
  let col = 0;

  while (row < left.length || col < right.length) {
    if (row < left.length && col < right.length && left[row] === right[col]) {
      row++;
      col++;
    } else if (row < left.length && (col === right.length || table[row + 1][col] >= table[row][col + 1])) {
      out.push(`<span class="del">− ${esc(left[row++])}</span>`); // what went, then what came
    } else out.push(`<span class="add">+ ${esc(right[col++])}</span>`);
  }

  return out.join('\n') || 'No difference.';
}

// ---- the bar's buttons -------------------------------------------------------------------------------------------------
function skEdAct(doc, act, button) {
  const dirty = skEdDirty(doc);

  if (act === 'edit') return skEdEdit(doc);
  if (act === 'save') return skEdSave(false);

  if (act === 'cancel') {
    if (!dirty) return skEdStop(doc);
    doc.confirm = true;
    skEdPaint(doc);
    return doc.root.querySelector('[data-ed="keep"]').focus();
  }

  if (act === 'discard') {
    doc.buf = doc.area.value = doc.base.text;
    doc.clash = null;
    skDraftSet(doc.file, null);
    skEdPaintText(doc);
    return skEdStop(doc);
  }

  if (act === 'copy') return skEdCopy(doc.buf, button);

  if (act === 'keep') {
    doc.confirm = false;
    skEdPaint(doc);
    return doc.area.focus({ preventScroll: true });
  }

  if (act === 'back') {
    skp.file = null;
    return skPageDraw();
  }

  if (act === 'form') {
    prefs.skForm = !prefs.skForm;
    savePrefs();
    return skEdPaint(doc);
  }

  if (act === 'diff') {
    const box = doc.root.querySelector('.skeddiff');

    box.hidden = !box.hidden;
    if (!box.hidden) box.innerHTML = skEdDiff(doc.base.text, doc.clash?.text ?? doc.disk.text);
    button.textContent = box.hidden ? 'Show what it changed' : 'Hide what it changed';
    return;
  }

  if (act === 'theirs') {
    doc.base = { ...doc.clash };
    doc.buf = doc.area.value = doc.clash.text;
    doc.clash = null;
    doc.root.querySelector('.skeddiff').hidden = true;
    skDraftSet(doc.file, null);
    skEdPaintText(doc);
    return skEdPaint(doc);
  }

  if (act === 'mine') {
    doc.base = { text: doc.clash.text, hash: doc.clash.hash };
    doc.clash = null;
    doc.root.querySelector('.skeddiff').hidden = true;
    return skEdSave(true);
  }

  if (act === 'ask') {
    const [start, end] = [doc.area.selectionStart, doc.area.selectionEnd];

    if (start === end) return note(button, 'Select a passage first', true);
    doc.ask = { start, end };
    skEdPaint(doc);
    return doc.root.querySelector('.skedask textarea').focus();
  }

  if (act === 'askno') {
    doc.ask = null;
    skEdPaint(doc);
    return doc.area.focus({ preventScroll: true });
  }

  if (act === 'outside') return openExternal(fileUrl(doc.file), { s: null });
  if (act === 'findx') return skEdFindClose(doc);
  if (act === 'next' || act === 'prev') return skEdFindGo(doc, act === 'next' ? 1 : -1);

  if (act === 'rep' || act === 'repall') {
    const query = doc.root.querySelector('.skedq').value;
    const field = doc.root.querySelector('.skedr');

    if (!query || !doc.editing || !doc.find?.hits.length) return;

    if (act === 'repall') {
      let next = '';
      let from = 0;

      for (const at of doc.find.hits) {
        next += doc.buf.slice(from, at) + field.value;
        from = at + query.length;
      }

      return skEdReplace(doc, next + doc.buf.slice(from), field); // one change: one ⌘Z takes them all back
    }

    const at = doc.find.hits[doc.find.at];

    doc.area.setSelectionRange(at, at + query.length);
    skEdInsert(doc, field.value);
    field.focus({ preventScroll: true });
    skEdFindShow(doc, true);
  }
}

const skEdCopy = (text, button) => copyText(text).then(ok => note(button, ok ? 'Copied' : 'Could not copy it', !ok));

/** Ask Claude about the selection: a chat in the project with the file, the passage and your words — saved first. */
async function skEdAskGo(doc, words) {
  const box = doc.root.querySelector('.skedask');

  if (!words) return note(box.querySelector('textarea'), 'Say what should change', true);
  if (doc.buf !== doc.base.text && !(await skEdSave(true))) return;
  const { start, end } = doc.ask;
  const passage = doc.buf.slice(start, end);
  const [from, to] = [doc.buf.slice(0, start).split('\n').length, doc.buf.slice(0, end).split('\n').length];
  const fence = '`'.repeat(Math.max(3, ...[...passage.matchAll(/`+/g)].map(run => run[0].length + 1)));
  const skill = doc.item;
  const cwd = skill.scope === 'project' ? skill.at[0] : sk.cwds.length === 1 ? sk.cwds[0] : null;

  skEdClose();

  skChat(
    cwd,
    `In ${doc.kind.words(skill)}, change ${doc.file}. ${from === to ? `Line ${from} reads` : `Lines ${from}–${to} read`}:\n\n${fence}\n${passage}\n${fence}\n\nWhat I want: ${words}\n\nEdit the file in place and keep the rest as it is. Show me the change when it is done.`,
  );
}

// ---- the page's hooks ------------------------------------------------------------------------------------------------------
/** Esc on the page, outside a box: the editor's first — editing with nothing to lose, back to reading; a file, back to
 *  the list. True when it took it. */
function skEdEscape() {
  const doc = ske.doc;

  if (!doc) return false;

  if (doc.editing && doc.buf === doc.base.text && !doc.clash) {
    skEdStop(doc);
    return true;
  }

  if (!doc.main && !doc.editing) {
    skp.file = null;
    skPageDraw();
    return true;
  }

  return false;
}

/** ⌘F with the editor in view: its find, the library's box elsewhere. */
function skEdFindKey() {
  const doc = ske.doc;

  if (!doc?.area || !doc.root.isConnected) return false;
  skEdFindOpen(doc);
  return true;
}

// ⌘S anywhere on the page while a file is open in the editor: its save, never the browser's
$('#skpage').addEventListener('keydown', event => {
  if (!ske.doc || !(event.metaKey || event.ctrlKey) || event.altKey || keyOf(event) !== 'KeyS') return;
  if (event.target === ske.doc.area) return; // the field's own keys have it
  event.preventDefault();
  skEdSave(true);
});

// a double-click on a SKILL.md's text: its source, the caret on the word clicked as near as the source has it
$('#skpage').addEventListener('dblclick', event => {
  const text = event.target.closest('.skpane .skmd, .skpane .skfm');
  const skill = sk.sel && (skaOn() ? skaById(sk.sel) : skById(sk.sel));

  if (!text || !(skill?.dir || skill?.file) || skill.writeWhy || (skaOn() ? ska.tab !== 'prompt' : skp.tab !== 'md')) {
    return;
  }

  const word = String(getSelection()).trim();
  const ratio = (event.clientY - text.getBoundingClientRect().top) / Math.max(1, text.offsetHeight);

  skEdOpen(skill, skMainPath(skill), { edit: true }).then(() => {
    const doc = ske.doc;

    if (!doc?.editing || !word) return;
    const spots = [];

    for (let at = doc.buf.indexOf(word); at >= 0 && spots.length < 500; at = doc.buf.indexOf(word, at + 1)) {
      spots.push(at);
    }

    if (!spots.length) return;
    const head = text.matches('.skfm') ? 0 : skFront(doc.buf).head.length;
    const aim = head + ratio * (doc.buf.length - head);
    const near = spots.reduce((best, at) => (Math.abs(at - aim) < Math.abs(best - aim) ? at : best));

    skEdFocus(doc, { start: near, end: near + word.length });
  });
});

addEventListener('pagehide', () => ske.doc && skDraftNow(ske.doc));

// the state's age, while a file is open
setInterval(() => ske.doc?.editing && ske.doc.root.isConnected && skEdPaint(ske.doc), 15_000);
