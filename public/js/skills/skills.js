// ---- Skills (2026-12-12, night, later still): every skill a chat on the board can reach, in the list's place -------
// ⌥⌘A, the rail's book, the launcher. The list column holds the library — grouped by where each skill lives, narrowed
// by the project in view (the list's own) —, the chat column the open skill's page (skill-page.js): what it does, what
// it may run, who uses it and how, its state here. What is on disk is asked on every open and every 30 s while it
// shows (server/skills.mjs); the uses from every transcript (server/skills-usage.mjs), read whole once by the server
// and then as they grow. Anything that goes to a chat or another place closes it, and the chat open before is where
// it was: Skills never leaves it. Its head's switch shows the agents instead (agents.js), in the same two columns.
const sk = {
  on: false,
  data: null, // GET /api/skills, for sk.cwds
  cwds: [],
  usage: null, // GET /api/skills/usage
  sel: null, // the tab's: a skill's id (its folder) or an agent's (its file), 'budget', 'gallery', or null: the overview
  sels: { skills: null, agents: null }, // each tab's, while the other shows
  q: '',
  loading: null,
  loads: 0, // how many times the lists were read: a page read before the last is read again (skPageFetch)
  usageT: 0,
  timer: 0,
  chats: new Map(), // a chat's own, for its properties: id → { at, data }
};

const SK_LABEL = {
  project: 'This project',
  personal: 'Yours',
  synced: 'From claude.ai',
  plugin: 'From Claude Code plugins',
  builtin: 'Built into Claude Code',
};

const SK_STATE = {
  on: ['On', 'Claude picks it, and you can type it'],
  'name-only': ['Name only', 'listed without its description: it costs less, and triggers less'],
  'user-invocable-only': ['/ only', 'only when you type it: Claude never picks it'],
  off: ['Off', 'not listed, not typed: as if it were not there'],
  denied: ['Denied', 'a permission rule in the settings refuses it'],
  plugoff: ['Plugin off', 'its Claude Code plugin is off for this folder'],
};

/** Whether Skills has the columns: read off the page, so a part loaded before this one may ask (postPane does, at load). */
function skillsOn() {
  return document.getElementById('main').classList.contains('skills');
}

/** The folders the library is for: the project in view's, else every folder on the board. */
function skFolders() {
  if (prefs.project !== ALL) {
    const project = projectList().find(entry => entry.key === prefs.project);

    return (project?.cwds?.length ? project.cwds : prefs.project.startsWith('/') ? [prefs.project] : []).filter(
      Boolean,
    );
  }

  return projectList()
    .filter(project => !project.custom && project.key.startsWith('/'))
    .map(project => project.key);
}

const skFolderName = cwd =>
  state.projects.find(project => project.cwds?.length === 1 && project.cwds[0] === cwd)?.name || folderName(cwd);

/** What is on disk for these folders. */
const skAsk = cwds => {
  const query = cwds.map(cwd => `cwd=${encodeURIComponent(cwd)}`).join('&');

  return api('GET', `/api/skills${query ? `?${query}` : ''}`);
};

/** What is on disk for the folders in view, and the uses — the skills' and the agents': one ask at a time, a second
 *  caller waits on it. */
function skLoad() {
  if (sk.loading) return sk.loading;

  sk.loading = (async () => {
    const cwds = skFolders();

    const agents = Promise.all([skaAsk(cwds), api('GET', '/api/skills/agents/usage')]).then(
      ([data, usage]) => {
        ska.data = data;
        ska.usage = usage;
        ska.err = null;
        if (usage.scanning) skUsageSoon();
      },
      error => {
        ska.err = error.message;
      },
    );

    try {
      const [data, usage] = await Promise.all([skAsk(cwds), api('GET', '/api/skills/usage')]);

      sk.data = data;
      sk.cwds = cwds;
      sk.usage = usage;
      sk.err = null;
      if (usage.scanning) skUsageSoon();
    } catch (error) {
      sk.err = error.message;
    }

    await agents;
    if (!sk.err) sk.loads++;

    skDraw();
  })().finally(() => {
    sk.loading = null;
  });

  return sk.loading;
}

// ---- found by Find (⌥⌘K, after a /) and the launcher (2026-12-13): the skills Skills would list, by their name and words ------
/** What the library holds now: the skills, then the agents. */
const skFindable = () => [...(sk.data ? [...sk.data.skills, ...skBuiltins()] : []), ...(ska.data ? skaAll() : [])];

const skFields = skill => [
  skill.call,
  skill.kind === 'agent' ? skill.words || '' : skill.description || '',
  skill.when || '',
];

/** A find box opening asks again — the list alone, a find needs no uses — and is drawn again with the answer. Skills
 *  open keeps the list fresh itself. */
function skFindLoad() {
  if (sk.on || sk.loading) return;
  const cwds = skFolders();

  Promise.allSettled([skAsk(cwds), skaAsk(cwds)]).then(([skills, agents]) => {
    if (sk.on || sk.loading) return; // Skills' own ask has it
    // what failed, the box goes on without, or with what it had: Skills says so when it is opened
    if (skills.status === 'fulfilled') sk.data = skills.value;
    if (agents.status === 'fulfilled') ska.data = agents.value;
    sk.cwds = cwds;
    if ($('#pick').open) pickRender(true);
  });
}

/** Where a skill lives, in a word or two: its folder's name, yours, claude.ai's, its plugin's, Claude Code's. An
 *  agent's says it is one. */
const skWhere = skill =>
  skill.kind === 'agent'
    ? `agent · ${skaWhere(skill)}`
    : skill.scope === 'project'
      ? skFolderName(skill.at[0] || '')
      : skill.scope === 'plugin'
        ? (sk.data?.plugins || []).find(plugin => plugin.key === skill.plugin)?.name || SK_LABEL.plugin
        : SK_LABEL[skill.scope];

/** The uses again once the server has read the transcripts through: the first read is a few seconds. */
function skUsageSoon() {
  clearTimeout(sk.usageT);

  sk.usageT = setTimeout(async () => {
    try {
      [sk.usage, ska.usage] = await Promise.all([
        api('GET', '/api/skills/usage?wait=1'),
        api('GET', '/api/skills/agents/usage?wait=1'),
      ]);
    } catch {
      // the server away: the uses it had stand, and the load below says so
    }

    if (sk.on) {
      await skLoad(); // Claude Code's own skills are named by the listings the read found
    }
  }, 600);
}

/** A skill's uses: by its folder when the transcript said it, else by the name a chat called, in a folder that reaches it. */
const skUsesOf = skill =>
  (sk.usage?.uses || []).filter(use =>
    use.dir
      ? use.dir === skill.dir
      : use.name === skill.call && (skill.scope !== 'project' || skill.at.some(dir => inFolder(use.cwd, dir))),
  );

/** The newest listing a chat in `cwd` saw. */
function skListingFor(cwd) {
  let best = null;

  for (const listing of Object.values(sk.usage?.listings || {})) {
    if (listing.cwd && projDir(listing.cwd) === cwd && (!best || String(listing.at) > String(best.at))) best = listing;
  }

  return best;
}

/** A skill's state in a folder, as the settings set it: their word on it, its plugin's, a deny rule. On is none. */
function skStateIn(skill, cwd) {
  const project = sk.data?.projects?.[cwd];

  if (!project) return 'on';
  if (project.deny.some(rule => rule.name === '*' || rule.name === skill.call)) return 'denied';
  if (skill.scope === 'plugin' && project.plugins[skill.plugin] === false) return 'plugoff';
  if (skill.scope === 'builtin' && project.bundledOff) return 'off';
  return project.states[skill.call]?.state || 'on';
}

/** Who reaches it there, for its dot: its state, or its frontmatter's word where the settings say nothing. */
function skReachIn(skill, cwd) {
  const state = skStateIn(skill, cwd);

  return state === 'on' && !skill.auto ? 'user-invocable-only' : state;
}

/** The folder a skill's state is read in and set for: the one in view, else the first that reaches it. */
const skHome = skill =>
  sk.cwds.length === 1 ? sk.cwds[0] : skill.scope === 'project' ? skill.at[0] || null : sk.cwds[0] || null;

const DAY_MS = 86_400_000;

/** What the board can say is wrong with a skill, as the transcripts and the folder in view have it. */
function skHealth(skill, uses = skUsesOf(skill)) {
  const out = [...(skill.problems || [])];
  const cwd = skHome(skill);
  const shadow = cwd && sk.data?.projects?.[cwd]?.shadowed?.[skill.id];
  const since = sk.usage?.since ? Date.parse(sk.usage.since) : null;
  const days = since ? Math.round((Date.now() - since) / DAY_MS) : 0;
  const picked = uses.filter(use => use.how === 'claude').length;
  const typed = uses.length - picked;

  if (shadow) {
    const winner = skById(shadow);

    out.push(
      `another skill takes its name here: ${winner ? `${SK_LABEL[winner.scope].toLowerCase()}’s ${winner.call}` : 'a nearer one'}`,
    );
  }

  if (
    skill.kind === 'skill' &&
    skill.auto &&
    !picked &&
    days >= 3 &&
    skill.scope !== 'builtin' &&
    !sk.usage?.scanning
  ) {
    out.push(
      typed
        ? `only you call it: Claude has not picked it in the ${days} days the transcripts cover — its description may not say when`
        : `nobody used it in the ${days} days the transcripts cover`,
    );
  }

  const listing = cwd && skListingFor(cwd);
  const state = cwd ? skStateIn(skill, cwd) : 'on';

  if (
    listing &&
    !(skill.call in listing.chars) &&
    skill.scope !== 'builtin' &&
    skill.auto &&
    ['on', 'name-only'].includes(state) &&
    skill.mtime < Date.parse(listing.at)
  ) {
    out.push(`not in the listing ${skFolderName(cwd)}’s newest chat saw: cut past the budget, or off there`);
  }

  return out;
}

const skById = id =>
  (sk.data?.skills || []).find(skill => skill.id === id) || skBuiltins().find(skill => skill.id === id) || null;

/** Claude Code's own skills, as the listings name them, in the library's shape. */
const skBuiltins = () =>
  (sk.data?.builtins || []).map(builtin => ({
    id: `builtin:${builtin.name}`,
    name: builtin.name,
    call: builtin.name,
    scope: 'builtin',
    kind: 'skill',
    dir: null,
    at: [],
    description: builtin.words,
    auto: true,
    typed: true,
    tools: [],
    problems: [],
    listing: builtin.chars,
    files: 0,
    mtime: 0,
  }));

/** What the box's words are worth in each of these — null: not there —, matched fuzzily as the pickers do. */
const skWorth = (items, fields) =>
  new Map(items.map(item => [item, sk.q.trim() ? (fuzzy(fields(item), sk.q.trim())?.score ?? null) : 0]));

/** The groups with the best match first, in each and among them, as the pickers rank (2026-12-26): a fuzzy match keeps
 *  many rows, so by name the one meant could be far down. */
function skRanked(groups, key, worth) {
  const best = group => worth.get(group[key][0]) ?? -1;

  for (const group of groups) group[key].sort((left, right) => worth.get(right) - worth.get(left));
  return groups.sort((left, right) => best(right) - best(left));
}

/** The library's groups as drawn: a folder's own each (the project in view's, or every folder with any), yours,
 *  claude.ai's, each plugin's, Claude Code's own — filtered by the box, the best match first while it holds words. */
function skGroups() {
  const skills = [...(sk.data?.skills || []), ...skBuiltins()];
  const query = sk.q.trim();
  const worth = skWorth(skills, skill => [skill.call, skill.description, skill.when || '', SK_LABEL[skill.scope]]);
  const keep = skill => worth.get(skill) !== null;

  const groups = [];

  for (const cwd of sk.cwds) {
    const own = skills.filter(skill => skill.scope === 'project' && skill.at.includes(cwd) && keep(skill));

    if (own.length || (sk.cwds.length === 1 && !query)) {
      groups.push({
        key: `project:${cwd}`,
        label: sk.cwds.length === 1 ? SK_LABEL.project : skFolderName(cwd),
        path: `${folderName(cwd)}/.claude/skills`,
        skills: own,
        cwd,
      });
    }
  }

  const personal = skills.filter(skill => skill.scope === 'personal' && keep(skill));

  groups.push({ key: 'personal', label: SK_LABEL.personal, path: '~/.claude/skills', skills: personal });

  const synced = skills.filter(skill => skill.scope === 'synced' && keep(skill));

  if (synced.length) groups.push({ key: 'synced', label: SK_LABEL.synced, path: 'synced', skills: synced });

  for (const plugin of sk.data?.plugins || []) {
    const own = skills.filter(skill => skill.scope === 'plugin' && skill.plugin === plugin.key && keep(skill));

    if (own.length) {
      groups.push({
        key: `plugin:${plugin.key}`,
        label: plugin.name,
        path: `Claude Code plugin · ${plugin.market}`,
        skills: own,
      });
    }
  }

  const builtin = skills.filter(skill => skill.scope === 'builtin' && keep(skill));

  if (builtin.length) groups.push({ key: 'builtin', label: SK_LABEL.builtin, path: 'in the listing', skills: builtin });

  for (const group of groups) {
    group.skills.sort(
      (left, right) =>
        Number(left.kind === 'command') - Number(right.kind === 'command') || left.call.localeCompare(right.call),
    );
  }

  return query ? skRanked(groups, 'skills', worth) : groups;
}

/** Ten bars over the days the transcripts cover: when it was used. */
function skSpark(uses) {
  if (!uses.length || !sk.usage?.since) return '';
  const from = Date.parse(sk.usage.since);
  const span = Math.max(DAY_MS, Date.now() - from);
  const bins = new Array(10).fill(0);

  for (const use of uses) bins[Math.min(9, Math.floor(((Date.parse(use.at) - from) / span) * 10))]++;
  const top = Math.max(...bins);

  return `<span class="skspark${uses.some(use => Date.now() - Date.parse(use.at) < 3 * DAY_MS) ? ' hot' : ''}" aria-hidden="true">${bins.map(count => `<i style="height:${count ? Math.max(18, Math.round((count / top) * 100)) : 0}%"></i>`).join('')}</span>`;
}

function skRowHtml(skill) {
  const cwd = skHome(skill);
  const state = skStateIn(skill, cwd);
  const reach = skReachIn(skill, cwd);
  const uses = skUsesOf(skill);
  const health = skHealth(skill, uses);
  const shadow = cwd && sk.data?.projects?.[cwd]?.shadowed?.[skill.id];
  const prefix = skill.call.includes(':') ? skill.call.slice(0, skill.call.lastIndexOf(':') + 1) : '';
  const runs = skill.scripts || skill.shell || skill.hooks;

  const right = shadow
    ? '<span class="skflag">shadowed</span>'
    : state !== 'on'
      ? `<span class="skflag quiet">${esc(SK_STATE[state][0].toLowerCase())}</span>`
      : health.some(word => word.startsWith('only you') || word.startsWith('nobody'))
        ? `<span class="skflag">${uses.length ? 'only you' : 'unused'}</span>`
        : uses.length
          ? skSpark(uses)
          : '';

  return `<div class="skrow${skill.id === sk.sel ? ' sel' : ''}${shadow ? ' shadow' : ''}" role="option" aria-selected="${skill.id === sk.sel}" data-id="${esc(skill.id)}" title="${esc(`${skill.call} — ${SK_STATE[reach][0]}: ${SK_STATE[reach][1]}${health.length ? `\n${health.join('\n')}` : ''}`)}"><i class="skst" data-st="${reach}" aria-label="${esc(SK_STATE[reach][0])}"></i><span class="skn">${prefix ? `<span class="pre">${esc(prefix)}</span>` : ''}${esc(skill.call.slice(prefix.length))}${skDraftOf(skill) ? '<i class="skdraft" title="An unsaved edit, kept in this browser" aria-label="an unsaved edit"></i>' : ''}${skill.kind === 'command' ? '<span class="skkind">command</span>' : ''}${runs ? `<span class="skruns" title="It runs code: ${[skill.scripts && 'scripts', skill.shell && 'shell lines', skill.hooks && 'hooks'].filter(Boolean).join(', ')}">${ICON.term}</span>` : ''}</span><span class="skr">${right}</span><span class="skd">${esc(skill.description || '—')}</span></div>`;
}

/** A group's key as folding keeps it: a folder's own, one for every folder. */
const skFoldKey = key => (/^(?:a-)?project:/.test(key) ? key.split(':')[0] : key);

function skListHtml() {
  if (skaOn()) return skaListHtml();
  if (sk.err && !sk.data) return `<p class="skempty">Could not read the skills: ${esc(sk.err)}</p>`;
  if (!sk.data) return '<p class="skempty">Reading the skills…</p>';
  const shut = new Set(prefs.skShut || []);
  const query = !!sk.q.trim();

  const html = skGroups()
    .map(group => {
      const folded = !query && shut.has(skFoldKey(group.key));

      return `<div class="skg" data-g="${esc(group.key)}"><button type="button" class="skgt" aria-expanded="${!folded}" title="${folded ? 'Unfold' : 'Fold'} — ${esc(group.path)}"><svg class="ic st chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>${esc(group.label)}<span class="n">${group.skills.length}</span></button><span class="path">${esc(group.path)}</span></div>${
        folded
          ? ''
          : group.skills.length
            ? group.skills.map(skRowHtml).join('')
            : `<p class="sknone">${group.cwd ? `None in this folder. <button type="button" class="sklink" data-new="blank">Begin one</button>` : query ? 'None matches.' : 'None yet.'}</p>`
      }`;
    })
    .join('');

  return html || '<p class="skempty">No skill matches.</p>';
}

/** The list, its head and the page: drawn as the data and the selection say, only what changed. */
function skDraw() {
  if (!sk.on) return;
  const all = [...(sk.data?.skills || []), ...skBuiltins()];

  const scope =
    sk.cwds.length === 1
      ? skFolderName(sk.cwds[0])
      : prefs.project === ALL
        ? 'Every project'
        : projectList().find(project => project.key === prefs.project)?.name || '';

  setHtml(
    $('#skills .skscope'),
    `<span class="skwhere" title="${prefs.project === ALL ? 'Every folder on the board' : 'The project in view — the list’s own; ⌥⌘P picks another'}">${esc(scope)}</span>${prefs.project === ALL ? '' : '<button type="button" class="skx" data-act="all" title="Every project" aria-label="Every project">×</button>'}`,
  );

  setHtml(
    $('#skhd .n'),
    skaOn()
      ? ska.data
        ? String(skaAll().length)
        : ''
      : sk.data
        ? String(all.filter(skill => skill.kind === 'skill').length)
        : '',
  );

  for (const tab of document.querySelectorAll('#skhd [data-kind]')) {
    tab.setAttribute('aria-selected', String(tab.dataset.kind === (prefs.skTab || 'skills')));
  }

  $('#skNew').setAttribute('aria-label', skaOn() ? 'New agent' : 'New skill');

  $('#skNew').title = skaOn()
    ? 'New agent — described to Claude, learnt from a chat, or begun blank in a project'
    : 'New skill — described to Claude, learnt from a chat, or begun blank in a project';

  $('#skBudget').setAttribute('aria-pressed', String(sk.sel === 'budget'));
  $('#skGallery').setAttribute('aria-pressed', String(sk.sel === 'gallery'));
  setHtml($('#sklist'), skListHtml());
  skPageDraw();
}

function skOpen(sel = sk.sel) {
  placeShut('skills'); // one place at a time
  sk.on = true;
  sk.sel = sel;
  skp.tab = 'md';
  ska.tab = 'prompt';
  skp.file = null;
  $('#main').classList.add('skills');
  $('#skills').hidden = $('#skpage').hidden = false;
  emit('place:changed');
  clearInterval(sk.timer);
  sk.timer = setInterval(() => document.visibilityState === 'visible' && skLoad(), 30_000);
  skDraw();
  skLoad();
  repostPane(); // the chat's pages go: its column is the skill's now
  $('#skq').focus({ preventScroll: true }); // typing finds one, ↑↓ walk them, esc leaves
}

function skClose() {
  if (!sk.on) return;
  skEdClose(); // an unsaved edit stays a draft, its row's dot
  sk.on = false;
  clearInterval(sk.timer);
  $('#main').classList.remove('skills');
  $('#skills').hidden = $('#skpage').hidden = true;
  emit('place:changed');
  const session = state.sessions.get(state.current);

  if (session) {
    drawn.head = null;
    renderHead(session);
    syncTerm(session);
  } else repostPane();
}

/** ⌥⌘A: Skills, or back where you were. */
function skillsToggle() {
  if (sk.on) skClose();
  else skOpen();
  return true;
}

/** Skills open on one: a page by its folder, or by the name a chat called in its folder — or an agent's by its id. */
async function skillsAt(dir, name = null, cwd = null) {
  const agent = dir && skaById(dir);

  if (agent || skaOn()) skKind(agent ? 'agents' : 'skills');
  if (!sk.on) skOpen(dir || null);
  await skLoad();

  if (agent) {
    sk.sel = agent.id;
    skDraw();
    $(`#sklist .skrow[data-id="${CSS.escape(sk.sel)}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }

  const skill =
    (dir && skById(dir)) ||
    (name &&
      [...(sk.data?.skills || []), ...skBuiltins()].find(
        known => known.call === name && (!cwd || known.scope !== 'project' || known.at.some(at => inFolder(cwd, at))),
      ));

  if ((skill?.id || null) !== sk.sel) {
    skp.tab = 'md';
    skp.file = null;
  }

  sk.sel = skill?.id || null;
  skDraw();
  $(`#sklist .skrow[data-id="${CSS.escape(sk.sel || '')}"]`)?.scrollIntoView({ block: 'nearest' });
}

function skSelect(id) {
  if (id !== sk.sel) {
    skp.tab = 'md'; // another skill opens on its SKILL.md
    skp.file = null;
    ska.tab = 'prompt';
  }

  if (id === 'gallery' && skp.gallery?.error) skp.gallery = null; // a failed read is tried again
  sk.sel = id;
  skDraw();
}

// what goes to a chat leaves Skills, as another place does (placeShut); the list's project changing asks again
hear('chat:opened', () => sk.on && skClose());

place({
  id: 'skills',
  area: 'main',
  byProject: true,
  on: skillsOn,
  open: () => skOpen(),
  shut: skClose,
  back: skEdEscape, // its box empties first, the editor stops first (skill-edit.js)
  find: {
    id: 'skills',
    // its box; with a file open in the editor, the editor's find (skill-edit.js)
    own() {
      if (skEdFindKey()) return;
      $('#skq').focus();
      $('#skq').select();
    },
  },
  rail: {
    tip: 'Skills — every skill your chats can reach, by where it lives · ⌥⌘A',
    icon: '<path d="M8 4.200C6.600 3.100 4.600 2.800 2.500 3.100v9.400c2.100-.300 4.100 0 5.500 1.100 1.400-1.100 3.400-1.400 5.500-1.100V3.100c-2.100-.300-4.100 0-5.500 1.100Z"/><path d="M8 4.200v9.400"/>',
    code: 'KeyA',
    mods: 'altcmd',
  },
});

hear('board:drawn', () => {
  if (sk.on && skFolders().join('\n') !== sk.cwds.join('\n')) skLoad();
});

$('#skills').addEventListener('click', event => {
  const row = event.target.closest('.skrow');

  if (row) return skSelect(row.dataset.id);
  const fold = event.target.closest('.skgt');

  const kind = event.target.closest('#skhd [data-kind]');

  if (kind) return skKind(kind.dataset.kind);

  if (fold) {
    const key = skFoldKey(fold.closest('.skg').dataset.g);
    const shut = new Set(prefs.skShut || []);

    if (shut.has(key)) shut.delete(key);
    else shut.add(key);
    prefs.skShut = [...shut];
    savePrefs();
    return skDraw();
  }

  const act = event.target.closest('[data-act]')?.dataset.act;

  if (act === 'all') return selectProject(ALL);
  if (act === 'close') return skClose();
  if (event.target.closest('#skBudget')) return skSelect(sk.sel === 'budget' ? null : 'budget');
  if (event.target.closest('#skGallery')) return skSelect(sk.sel === 'gallery' ? null : 'gallery');

  if (event.target.closest('#skNew, [data-new]')) {
    return skNewOpen({ mode: event.target.closest('[data-new]')?.dataset.new || 'describe' });
  }
});

$('#sklist').addEventListener('contextmenu', event => {
  const row = event.target.closest('.skrow');

  if (!row) return;
  event.preventDefault();
  const agent = skaOn() && skaById(row.dataset.id);

  if (agent) return ctxShow(skaMenuRows(agent), event.clientX, event.clientY, 'skills');
  const skill = skById(row.dataset.id);

  if (skill) ctxShow(skMenuRows(skill), event.clientX, event.clientY, 'skills');
});

$('#skq').addEventListener('input', event => {
  sk.q = event.target.value;
  skDraw();
});

// ↑↓ walk the rows as drawn and open each, ⏎ in the box the best match; esc empties the box, then leaves Skills
$('#skills').addEventListener('keydown', event => {
  const rows = [...document.querySelectorAll('#sklist .skrow')];
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

  if (step && rows.length) {
    event.preventDefault();
    const at = rows.findIndex(row => row.dataset.id === sk.sel);
    const next = rows[at < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + step))];

    skSelect(next.dataset.id);
    $(`#sklist .skrow[data-id="${CSS.escape(next.dataset.id)}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }

  if (event.key === 'Enter' && event.target.id === 'skq' && sk.q.trim() && rows.length && !event.isComposing) {
    event.preventDefault();
    skSelect(rows[0].dataset.id);
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();

    if (sk.q) {
      sk.q = $('#skq').value = '';
      skDraw();
    } else skClose();
  }
});

/** A chat's own skills, for its properties (chat/props.js): what it called and the listing it had, asked again a minute on. */
function skillsOfChat(id, then) {
  const had = sk.chats.get(id);

  if (had && Date.now() - had.at < 60_000) return had.data;

  if (!had?.asking) {
    sk.chats.set(id, { ...(had || {}), at: had?.at || 0, asking: true, data: had?.data || null });

    api('GET', `/api/sessions/${encodeURIComponent(id)}/skills`)
      .then(data => {
        sk.chats.set(id, { at: data.scanning ? 0 : Date.now(), data });
        if (sk.chats.size > 50) sk.chats.delete(sk.chats.keys().next().value);
        then?.();
      })
      .catch(() => sk.chats.set(id, { at: Date.now(), data: had?.data || null }));
  }

  return had?.data || null;
}
