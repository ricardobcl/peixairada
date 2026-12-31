// ---- Skills: the Agents tab ------------------------------------------------------------------------------------------
// The other half of Skills, behind the switch in its head: every custom agent a chat on the board can reach — a
// folder's own and each above it, yours, the plugins' — and Claude Code's own as the chats' listings name them, grouped
// in the list's place as the skills are; an agent's page in the chat's: its definition, where it lives and who wins its
// name, what is off in it, its line in the listing, every run per chat and the runs at work now, each a click from its
// agent's tab beside its chat. What is on disk is GET /api/skills/agents
// (server/agents/library.mjs), the runs and listings …/agents/usage, both asked with the skills (skLoad). The tab is a
// pref (`skTab`): the rail's book opens the one used last.
const ska = {
  data: null,
  usage: null,
  page: null,
  asking: null,
  tab: 'prompt',
  err: null,
  runsBy: null,
  runsFor: null,
};

const SKA_LABEL = {
  project: 'This project',
  personal: 'Yours',
  plugin: 'From Claude Code plugins',
  builtin: 'Built into Claude Code',
};

/** Whether Skills shows its Agents tab. */
const skaOn = () => prefs.skTab === 'agents';

const skaAsk = cwds => {
  const query = cwds.map(cwd => `cwd=${encodeURIComponent(cwd)}`).join('&');

  return api('GET', `/api/skills/agents${query ? `?${query}` : ''}`);
};

/** Claude Code's own agents, as the listings name them, in the library's shape. */
const skaBuiltins = () =>
  (ska.data?.builtins || []).map(builtin => ({
    id: `builtin-agent:${builtin.name}`,
    name: builtin.name,
    call: builtin.name,
    scope: 'builtin',
    kind: 'agent',
    file: null,
    at: [],
    description: builtin.words,
    words: builtin.words,
    tools: builtin.tools && builtin.tools !== '*' ? [builtin.tools] : [],
    denied: [],
    skills: [],
    color: null,
    problems: [],
    listing: builtin.chars,
    mtime: 0,
  }));

const skaAll = () => [...(ska.data?.agents || []), ...skaBuiltins()];
const skaById = id => skaAll().find(agent => agent.id === id) || null;

const skaDirOf = path => String(path || '').replace(/\/[^/]*$/, '');

/** The folder a project's agent belongs to: its `.claude/agents`'s. */
const skaFolderOf = agent => String(agent.root || '').replace(/\/\.claude\/agents$/, '');

/** The agent a run ran as: the nearest folder's of its name where the chat ran, else yours, a plugin's, Claude Code's. */
function skaRunner(run, all) {
  const named = all.filter(agent => agent.call === run.type);

  const near = named
    .filter(agent => agent.scope === 'project' && run.cwd && inFolder(run.cwd, skaFolderOf(agent)))
    .sort((left, right) => skaFolderOf(right).length - skaFolderOf(left).length)[0];

  return (
    near ||
    named.find(agent => agent.scope === 'personal') ||
    named.find(agent => agent.scope === 'plugin') ||
    named.find(agent => agent.scope === 'builtin') ||
    null
  );
}

/** An agent's runs, oldest first: each run given to the agent it ran as, once per answer from the server. */
function skaRunsOf(agent) {
  if (ska.runsFor !== ska.usage || !ska.runsBy) {
    const all = skaAll();

    ska.runsBy = new Map();
    ska.runsFor = ska.usage;

    for (const run of ska.usage?.runs || []) {
      const runner = skaRunner(run, all);

      if (runner) ska.runsBy.set(runner.id, [...(ska.runsBy.get(runner.id) || []), run]);
    }
  }

  return ska.runsBy.get(agent.id) || [];
}

/** The folder an agent's facts are read in: the one in view, else the first that reaches it. */
const skaHome = agent =>
  sk.cwds.length === 1 ? sk.cwds[0] : agent.scope === 'project' ? agent.at[0] || null : sk.cwds[0] || null;

/** The deny rule that refuses it in a folder, if one does. */
const skaDenied = (agent, cwd) =>
  ska.data?.projects?.[cwd]?.deny.find(rule => rule.name === '*' || rule.name === agent.call) || null;

const SETTING_FILE = { yours: 'your settings.json', project: 'its settings.json', local: 'its settings.local.json' };

/** The newest agent listing a chat in `cwd` saw. */
function skaListingFor(cwd) {
  let best = null;

  for (const listing of Object.values(ska.usage?.listings || {})) {
    if (listing.cwd && projDir(listing.cwd) === cwd && (!best || String(listing.at) > String(best.at))) best = listing;
  }

  return best;
}

/** What the board can say is off with an agent, in the folder in view. */
function skaHealth(agent, runs = skaRunsOf(agent)) {
  const out = [...(agent.problems || [])];
  const cwd = skaHome(agent);
  const project = cwd ? ska.data?.projects?.[cwd] : null;
  const since = ska.usage?.since ? Date.parse(ska.usage.since) : null;
  const days = since ? Math.round((Date.now() - since) / DAY_MS) : 0;
  const shadow = project?.shadowed?.[agent.id];
  const denied = cwd && skaDenied(agent, cwd);

  if (shadow) {
    const winner = skaById(shadow);

    out.push(`another agent takes its name here: ${winner ? skaWhere(winner) : 'a nearer one'}’s`);
  }

  if (project?.twins?.[agent.id]) {
    out.push('another file in its folder has the same name: the docs do not say which one Claude Code takes');
  }

  if (agent.sameAsBuiltin) out.push(`Claude Code has its own ${agent.call}: the docs do not say which one a chat runs`);
  if (denied) out.push(`a deny rule refuses it: ${denied.rule}, in ${SETTING_FILE[denied.from]}`);

  if (agent.scope === 'plugin' && project?.plugins?.[agent.plugin] === false) {
    out.push('its Claude Code plugin is off in this folder');
  }

  if (agent.scope !== 'builtin' && !runs.length && days >= 3 && !ska.usage?.scanning) {
    out.push(`no chat ran it in the ${days} days the transcripts cover`);
  }

  return out;
}

/** Where an agent lives, in a word or two. */
const skaWhere = agent =>
  agent.scope === 'project'
    ? skFolderName(agent.at[0] || skaFolderOf(agent))
    : agent.scope === 'plugin'
      ? (ska.data?.plugins || []).find(plugin => plugin.key === agent.plugin)?.name || SKA_LABEL.plugin
      : SKA_LABEL[agent.scope];

/** The groups as drawn: each folder's own, yours, each plugin's, Claude Code's own — filtered by the box. */
function skaGroups() {
  const agents = skaAll();
  const query = sk.q.trim();

  const worth = skWorth(agents, agent => [agent.call, agent.words || '', SKA_LABEL[agent.scope]]);
  const keep = agent => worth.get(agent) !== null;

  const groups = [];

  for (const cwd of sk.cwds) {
    const own = agents.filter(agent => agent.scope === 'project' && agent.at.includes(cwd) && keep(agent));

    if (own.length || (sk.cwds.length === 1 && !query)) {
      groups.push({
        key: `a-project:${cwd}`,
        label: sk.cwds.length === 1 ? SKA_LABEL.project : skFolderName(cwd),
        path: `${folderName(cwd)}/.claude/agents`,
        agents: own,
        cwd,
      });
    }
  }

  groups.push({
    key: 'a-personal',
    label: SKA_LABEL.personal,
    path: '~/.claude/agents',
    agents: agents.filter(agent => agent.scope === 'personal' && keep(agent)),
  });

  for (const plugin of ska.data?.plugins || []) {
    const own = agents.filter(agent => agent.scope === 'plugin' && agent.plugin === plugin.key && keep(agent));

    if (own.length) {
      groups.push({
        key: `a-plugin:${plugin.key}`,
        label: plugin.name,
        path: `Claude Code plugin · ${plugin.market}`,
        agents: own,
      });
    }
  }

  const builtin = agents.filter(agent => agent.scope === 'builtin' && keep(agent));

  if (builtin.length) {
    groups.push({ key: 'a-builtin', label: SKA_LABEL.builtin, path: 'in the listing', agents: builtin });
  }

  for (const group of groups) group.agents.sort((left, right) => left.call.localeCompare(right.call));
  return query ? skRanked(groups, 'agents', worth) : groups;
}

function skaRowHtml(agent) {
  const cwd = skaHome(agent);
  const project = cwd ? ska.data?.projects?.[cwd] : null;
  const runs = skaRunsOf(agent);
  const health = skaHealth(agent, runs);
  const shadow = project?.shadowed?.[agent.id];
  const denied = cwd && skaDenied(agent, cwd);
  const prefix = agent.call.includes(':') ? agent.call.slice(0, agent.call.lastIndexOf(':') + 1) : '';

  const right = shadow
    ? '<span class="skflag">shadowed</span>'
    : denied
      ? '<span class="skflag quiet">denied</span>'
      : project?.setting?.name === agent.call
        ? '<span class="skflag quiet">every chat</span>'
        : agent.problems?.length
          ? `<span class="skflag">${agent.problems.length} to fix</span>`
          : runs.length
            ? skSpark(runs)
            : '';

  return `<div class="skrow${agent.id === sk.sel ? ' sel' : ''}${shadow ? ' shadow' : ''}" role="option" aria-selected="${agent.id === sk.sel}" data-id="${esc(agent.id)}" title="${esc(`${agent.call} — ${skaWhere(agent)}${health.length ? `\n${health.join('\n')}` : ''}`)}">${agDot(agent.color)}<span class="skn">${prefix ? `<span class="pre">${esc(prefix)}</span>` : ''}${esc(agent.call.slice(prefix.length))}${agent.file && skDrafts()[agent.file] ? '<i class="skdraft" title="An unsaved edit, kept in this browser" aria-label="an unsaved edit"></i>' : ''}${agent.background ? '<span class="skkind">background</span>' : ''}</span><span class="skr">${right}</span><span class="skd">${esc(agent.words || '—')}</span></div>`;
}

function skaListHtml() {
  if (ska.err && !ska.data) return `<p class="skempty">Could not read the agents: ${esc(ska.err)}</p>`;
  if (!ska.data) return '<p class="skempty">Reading the agents…</p>';
  const shut = new Set(prefs.skShut || []);
  const query = !!sk.q.trim();

  const html = skaGroups()
    .map(group => {
      const folded = !query && shut.has(skFoldKey(group.key));

      return `<div class="skg" data-g="${esc(group.key)}"><button type="button" class="skgt" aria-expanded="${!folded}" title="${folded ? 'Unfold' : 'Fold'} — ${esc(group.path)}"><svg class="ic st chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>${esc(group.label)}<span class="n">${group.agents.length}</span></button><span class="path">${esc(group.path)}</span></div>${
        folded
          ? ''
          : group.agents.length
            ? group.agents.map(skaRowHtml).join('')
            : `<p class="sknone">${query ? 'None matches.' : 'None yet.'}</p>`
      }`;
    })
    .join('');

  return html || '<p class="skempty">No agent matches.</p>';
}

// ---- its runs going now: every chat's agent rows of its type, where it is the one that runs ---------------------------
/** The rows of the chats' agents at work as this one, each with its chat. */
function skaNow(agent) {
  const all = skaAll();
  const out = [];

  for (const session of state.sessions.values()) {
    for (const row of session.agentRows || []) {
      if (!['run', 'wait'].includes(row.st) || row.type !== agent.call) continue;
      if (skaRunner({ type: row.type, cwd: session.cwd }, all)?.id === agent.id) out.push({ session, row });
    }
  }

  return out.sort((left, right) => String(right.row.at).localeCompare(String(left.row.at)));
}

function skaNowHtml(now) {
  if (!now.length) return '';

  return `<section class="skanow"><h3>At work now <em>${now.length}</em></h3>${now
    .map(
      ({ session, row }) =>
        `<button type="button" class="skuse" data-anow="${esc(session.id)}" data-arow="${esc(row.id)}" title="Its tab beside the chat: what it does, read-only"><span class="sq" style="--sqc:${esc(chatColor(session) || 'var(--nocolor)')}"></span><span class="t">${esc(row.name || row.asked || 'An agent')} <span class="skmute">· ${chatIcon(session)}${esc(session.title)}</span></span><span class="h">${esc(agQuiet(row) ? AG_SAID.quiet : AG_SAID[row.st] || '')}</span><span class="a">${row.at ? skAgo(row.at) : ''}</span></button>`,
    )
    .join('')}</section>`;
}

// ---- the page ----------------------------------------------------------------------------------------------------------
const skaNum = count => (count >= 10_000 ? `${Math.round(count / 1000)}k` : count.toLocaleString('en'));

const skaTime = ms =>
  ms == null
    ? '—'
    : ms < 60_000
      ? `${Math.round(ms / 1000)} s`
      : ms < 3_600_000
        ? `${Math.round(ms / 60_000)} min`
        : `${(ms / 3_600_000).toFixed(1)} h`;

/** Who runs it, said in words: Claude when it fits, or only when asked by name. */
const skaReach = agent =>
  agent.scope === 'builtin'
    ? 'Claude, when it fits — Claude Code’s own'
    : agent.call.includes(':') && agent.scope !== 'plugin'
      ? 'nobody: a name --agent cannot take'
      : `Claude, when its description fits; a chat as a whole with claude --agent ${agent.call}`;

/** The page's facts: its definition as Claude Code reads it, where it lives, who wins its name, the off switches. */
function skaFactsHtml(agent, runs) {
  const cwd = skaHome(agent);
  const project = cwd ? ska.data?.projects?.[cwd] : null;
  const listing = cwd && skaListingFor(cwd);
  const shadow = project?.shadowed?.[agent.id];
  const denied = cwd && skaDenied(agent, cwd);

  const shadows = Object.entries(project?.shadowed || {})
    .filter(([, winner]) => winner === agent.id)
    .map(([loser]) => skaById(loser))
    .filter(Boolean);

  const tokens = runs.reduce((sum, run) => sum + (run.tokens || 0), 0);
  const timed = runs.filter(run => run.ms != null);
  const said = (key, value) => (value ? [key, value] : null);
  const code = list => list.map(item => `<code>${esc(item)}</code>`).join(' ');

  const rows = [
    [
      'Lives in',
      agent.file
        ? `<button type="button" class="skpath" data-copy="${esc(agent.file)}" title="Copy the path">${esc(homePath(agent.file))}</button>`
        : 'Claude Code itself',
    ],
    ['Run by', esc(skaReach(agent))],
    ['Tools', agent.tools.length ? code(agent.tools) : 'every tool the chat has'],
    said('Not allowed', agent.denied?.length && code(agent.denied)),
    said('Model', agent.model && esc(agent.model === 'inherit' ? 'the chat’s (inherit)' : agent.model)),
    said('Effort', agent.effort && esc(agent.effort)),
    said(
      'Colour',
      agent.colorSaid &&
        `${agDot(agent.color)} ${esc(agent.colorSaid)}${agent.color ? '' : ' <span class="skwarn">not one Claude Code knows</span>'}`,
    ),
    said('Permissions', agent.permissionMode && esc(agent.permissionMode)),
    said('Preloads', agent.skills?.length && code(agent.skills)),
    said('Memory', agent.memory && esc(agent.memory)),
    said('Isolation', agent.isolation && esc(agent.isolation)),
    said('Background', agent.background && 'always: it never holds the chat’s turn'),
    said('Turns', agent.maxTurns && esc(`${agent.maxTurns} at most`)),
    said(
      'Hooks',
      (agent.hooks || agent.mcp) &&
        esc([agent.hooks && 'hooks', agent.mcp && 'MCP servers'].filter(Boolean).join(', ')),
    ),
    [
      'Listing',
      esc(
        `${(listing?.lines?.[agent.call]?.length || agent.listing || 0).toLocaleString('en')} characters${listing?.total ? ` · ${Math.round(((listing.lines[agent.call]?.length || 0) / listing.total) * 100)}% of ${skFolderName(cwd)}’s` : ''}`,
      ),
    ],
    [
      'Runs',
      esc(
        `${runs.length} since ${ska.usage?.since ? dayIn(ska.usage.since) : '—'}${tokens ? ` · ${skaNum(tokens)} tokens` : ''}${timed.length ? ` · ${skaTime(timed.reduce((sum, run) => sum + run.ms, 0) / timed.length)} each` : ''}`,
      ),
    ],
    shadow
      ? [
          'Shadowed by',
          `${esc(skaById(shadow)?.call || 'a nearer agent')} <span class="skmute">(${esc(skaById(shadow) ? skaWhere(skaById(shadow)) : '')})</span>`,
        ]
      : null,
    shadows.length
      ? ['Shadows', shadows.map(loser => `${esc(loser.call)} (${esc(skaWhere(loser))})`).join(', ')]
      : null,
    cwd
      ? [
          'Off switch',
          denied
            ? `<span class="skwarn">${esc(denied.rule)}</span> <span class="skmute">in ${esc(SETTING_FILE[denied.from])}</span>`
            : `<span class="skmute" title="A deny rule in a settings file turns it off there: the board shows it, and writes none">none in ${esc(skFolderName(cwd))} — <code>Agent(${esc(agent.call)})</code> in permissions.deny would be</span>`,
        ]
      : null,
    project?.setting
      ? [
          'Every chat as',
          `<code>${esc(project.setting.name)}</code> <span class="skmute">agent: in ${esc(SETTING_FILE[project.setting.from])}${project.setting.name === agent.call ? ' — this one' : ''}</span>`,
        ]
      : null,
  ].filter(Boolean);

  return `<dl class="skfacts">${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

/** Every run, per chat, the newest chat first: what it was asked, its tokens, its time, its tool calls. */
function skaRunsHtml(runs) {
  if (!runs.length) {
    return `<p class="skmute">${ska.usage?.scanning ? 'Reading the transcripts…' : `No chat ran it since ${ska.usage?.since ? dayIn(ska.usage.since) : 'the oldest transcript kept'}.`}</p>`;
  }

  const chats = new Map();

  for (const run of [...runs].reverse()) chats.set(run.chat, [...(chats.get(run.chat) || []), run]);

  return `<div class="skaruns">${[...chats.entries()]
    .slice(0, 30)
    .map(([id, list]) => {
      const chat = state.sessions.get(id);
      const tokens = list.reduce((sum, run) => sum + (run.tokens || 0), 0);

      return `<section><button type="button" class="skuse" data-chat="${esc(id)}"${chat ? '' : ' disabled'} title="${chat ? 'Open the chat' : 'That chat is no longer on the board'}"><span class="sq" style="--sqc:${esc((chat ? chatColor(chat) : repoColor(list[0].cwd)) || 'var(--nocolor)')}"></span><span class="t">${chat ? chatIcon(chat) : ''}${esc(chat?.title || `a chat in ${folderName(projDir(list[0].cwd || ''))}`)}</span><span class="h">${list.length} run${list.length === 1 ? '' : 's'}${tokens ? ` · ${skaNum(tokens)} tokens` : ''}</span><span class="a">${skAgo(list[0].at)}</span></button>${list
        .slice(0, 12)
        .map(
          run =>
            `<div class="skarun"><span class="q">${esc(run.asked || 'asked nothing it said')}${run.bg ? ' <span class="skkind">background</span>' : ''}${run.sub ? ' <span class="skmute">· by an agent</span>' : ''}</span><span class="z" title="${esc(run.from === 'transcript' ? 'Summed from its own transcript: its notice never came' : 'As Claude Code counted them')}">${run.tokens != null ? `${skaNum(run.tokens)} tokens` : '—'}</span><span class="z">${skaTime(run.ms)}</span><span class="z">${run.tools != null ? `${run.tools} tool${run.tools === 1 ? '' : 's'}` : '—'}</span><span class="a">${skAgo(run.at)}</span></div>`,
        )
        .join('')}${list.length > 12 ? `<p class="skmute">and ${list.length - 12} more</p>` : ''}</section>`;
    })
    .join('')}${chats.size > 30 ? `<p class="skmute">and ${chats.size - 30} more chats</p>` : ''}</div>`;
}

/** Its definition: the header as written, then the prompt it runs with. */
function skaPromptHtml(agent, page) {
  if (agent.scope === 'builtin') {
    return `<p class="skmute">Claude Code’s own: its prompt is inside Claude Code. What the model is told of it:</p><pre class="skaline">${esc(skaListingFor(skaHome(agent) || '')?.lines?.[agent.call] || `- ${agent.call}: ${agent.description}`)}</pre>`;
  }

  if (!page) return '<p class="skmute">Reading…</p>';
  const rendered = md(page.body, skaDirOf(agent.file));
  const readOnly = agent.writeWhy ? `<p class="skro">Read-only here: ${esc(agent.writeWhy)}.</p>` : '';

  return `${readOnly}${skFmHtml(page.fields)}<div class="skmd text ${rendered.cls}">${rendered.html}</div>${page.cut ? '<p class="skmute">…cut at 256 kB.</p>' : ''}`;
}

function skaAgentHtml(agent) {
  const runs = skaRunsOf(agent);
  const health = skaHealth(agent, runs);
  const page = ska.page?.file === agent.file ? ska.page : null;
  const tab = ska.tab;
  const listing = skaListingFor(skaHome(agent) || '');
  const line = listing?.lines?.[agent.call];

  const tabs = `<nav class="sktabs" role="tablist">${[
    ['prompt', agent.scope === 'builtin' ? 'In the listing' : 'Its prompt', ''],
    ['runs', 'Runs', runs.length],
  ]
    .map(
      ([key, label, count]) =>
        `<button type="button" role="tab" data-atab="${key}" aria-selected="${tab === key}">${esc(label)}${count !== '' ? `<em>${count}</em>` : ''}</button>`,
    )
    .join('')}</nav>`;

  // the editor's place (skill-edit.js): its prompt's tab while it is edited, the editor's node put back after each draw
  const key = `${agent.file}\n`;
  const slot = !!agent.file && tab === 'prompt' && (ske.loading === key || (ske.doc?.key === key && ske.doc.editing));

  const head = `<header class="skph"><div class="skpt"><h2>${agDot(agent.color)}<span>${esc(agent.call)}</span></h2><code class="skslash">@${esc(agent.call)}</code><span class="skscopew">${esc(agent.scope === 'project' ? `${skaWhere(agent)} · this project` : skaWhere(agent))}</span></div><div class="skpa">${agent.file && !agent.writeWhy && !slot ? '<button type="button" class="skbtn" data-aact="edit" title="Edit its file here · or double-click its prompt">Edit</button>' : ''}<button type="button" class="skbtn icon" data-aact="more" aria-haspopup="menu" title="More: edit it, open it in your editor, copy its path">${ICON.more}</button></div></header>`;

  if (slot) return `${head}<div class="skedpage">${tabs}<div id="skedslot"></div></div>`;

  return `${head}
  <div class="skpbody"><div class="skpmain">
    <p class="skdesc">${esc(agent.words || 'No description: Claude has nothing to pick it by.')}</p>
    <div class="sktrig"><span>${runs.length ? `<b>Ran ${runs.length} time${runs.length === 1 ? '' : 's'}</b> · last ${skAgo(runs.at(-1).at)}` : ska.usage?.scanning ? 'reading the transcripts…' : 'not run in the transcripts kept'}</span></div>
    ${health.length ? `<ul class="skhealth">${health.map(word => `<li>${esc(word)}</li>`).join('')}</ul>` : ''}
    ${skaNowHtml(skaNow(agent))}
    ${line ? `<div class="skaline" title="What the model is told of it, in ${esc(skFolderName(skaHome(agent)))}’s newest chat"><b>What Claude sees</b> ${esc(line)}</div>` : ''}
    ${tabs}
    <div class="skpane">${tab === 'runs' ? skaRunsHtml(runs) : skaPromptHtml(agent, page)}</div>
  </div><aside class="skside">${skaFactsHtml(agent, runs)}</aside></div>`;
}

/** No agent open: what needs a look and what runs most. */
function skaOverviewHtml() {
  if (!ska.data) {
    return `<div class="skover"><p class="skmute">${ska.err ? esc(ska.err) : 'Reading the agents…'}</p></div>`;
  }

  const scoped = skaAll().filter(agent => agent.scope !== 'project' || agent.at.some(at => sk.cwds.includes(at)));
  const count = scope => scoped.filter(agent => agent.scope === scope).length;

  const looks = scoped
    .map(agent => [agent, skaHealth(agent)])
    .filter(([, health]) => health.length)
    .slice(0, 12);

  const lost = skDraftsLost();

  const ran = scoped
    .map(agent => [agent, skaRunsOf(agent)])
    .filter(([, runs]) => runs.length)
    .sort((left, right) => right[1].length - left[1].length)
    .slice(0, 8);

  const scope = sk.cwds.length === 1 ? skFolderName(sk.cwds[0]) : 'the board';

  return `<div class="skover"><h2>${ICON.book}<span>${scoped.length} agents reach ${esc(scope)}</span></h2>
    <div class="skcounts">${['project', 'personal', 'plugin', 'builtin'].map(key => `<div><b>${count(key)}</b><span>${esc(key === 'project' && sk.cwds.length !== 1 ? 'In projects' : SKA_LABEL[key])}</span></div>`).join('')}</div>
    <p class="skmute">${ska.usage?.since ? `Runs from the transcripts since ${dayIn(ska.usage.since)}${ska.usage.scanning ? ' — still reading' : ''}.` : 'Reading the transcripts…'}</p>
    <div class="skcols"><section><h3>Needs a look <em>${lost.length + looks.length}</em></h3>${skLostHtml(lost)}${lost.length + looks.length ? looks.map(([agent, health]) => `<button type="button" class="skline" data-agent="${esc(agent.id)}"><b>${esc(agent.call)}</b><span>${esc(health[0])}</span></button>`).join('') : '<p class="skmute">Nothing the board can see: no clash, no mistyped key, nothing left unrun for days.</p>'}</section>
    <section><h3>Run most <em>${ran.length}</em></h3>${ran.length ? ran.map(([agent, runs]) => `<button type="button" class="skline" data-agent="${esc(agent.id)}"><b>${esc(agent.call)}</b><span>${runs.length} run${runs.length === 1 ? '' : 's'} · ${skaNum(runs.reduce((sum, run) => sum + (run.tokens || 0), 0))} tokens</span></button>`).join('') : '<p class="skmute">No run in the transcripts kept.</p>'}</section></div>
    <div class="skways"><button type="button" class="skbtn pri" data-new="describe">New agent</button><button type="button" class="skbtn" data-act="budget">What the listing costs</button><button type="button" class="skbtn" data-act="gallery">Gallery</button></div></div>`;
}

const SKA_WARN_TOKENS = 15_000; // Claude Code warns when every agent's description together passes this

/** What the agents' listing costs a folder: each agent's line in its newest chat's, and Claude Code's warning mark. */
function skaBudgetHtml() {
  const folders = sk.cwds.filter(cwd => skaListingFor(cwd)).slice(0, 6);
  const head = `<h2>${ICON.book}<span>What the agents’ listing costs</span></h2>`;

  if (!folders.length) {
    return `<div class="skover">${head}<p class="skmute">${ska.usage?.scanning ? 'Reading the transcripts…' : 'No chat here has an agent listing in its transcript yet: Claude Code writes it as a chat starts.'}</p></div>`;
  }

  const all = skaAll();
  const scopeOf = name => all.find(agent => agent.call === name)?.scope || 'builtin';

  return `<div class="skover">${head}<p class="skmute">Every chat is told each agent’s name, description and tools, so Claude knows when to hand work over. Claude Code warns when the descriptions together pass ${SKA_WARN_TOKENS.toLocaleString('en')} tokens. Read from each folder’s newest chat.</p>${folders
    .map(cwd => {
      const listing = skaListingFor(cwd);
      const rows = Object.entries(listing.lines).sort((left, right) => right[1].length - left[1].length);
      const tokens = Math.round(listing.total / 4);
      const widest = Math.max(listing.total, SKA_WARN_TOKENS * 4 * 1.1);

      return `<section class="skbud"><h3>${esc(skFolderName(cwd))} <em>${listing.total.toLocaleString('en')} characters · ≈${tokens.toLocaleString('en')} tokens · ${rows.length} agents · ${skAgo(listing.at)}</em></h3>
      <div class="skbar" aria-hidden="true">${['project', 'personal', 'plugin', 'builtin']
        .map(scope => {
          const sum = rows
            .filter(([name]) => scopeOf(name) === scope)
            .reduce((total, [, line]) => total + line.length, 0);

          return sum
            ? `<i data-scope="${scope}" style="width:${(sum / widest) * 100}%" title="${esc(SKA_LABEL[scope])}: ${sum.toLocaleString('en')}"></i>`
            : '';
        })
        .join(
          '',
        )}<b class="mark" style="left:${((SKA_WARN_TOKENS * 4) / widest) * 100}%" title="Claude Code’s warning: ≈${(SKA_WARN_TOKENS * 4).toLocaleString('en')} characters"><span>${skaNum(SKA_WARN_TOKENS)} tokens</span></b></div>
      <div class="skbudrows">${rows
        .slice(0, 14)
        .map(
          ([name, line]) =>
            `<button type="button" class="skbudrow" data-acall="${esc(name)}" data-cwd="${esc(cwd)}"><i data-scope="${scopeOf(name)}"></i><span>${esc(name)}</span><span class="z">${line.length.toLocaleString('en')}</span></button>`,
        )
        .join('')}${rows.length > 14 ? `<p class="skmute">and ${rows.length - 14} more</p>` : ''}</div></section>`;
    })
    .join('')}</div>`;
}

async function skaPageFetch(agent) {
  if (!agent?.file || ska.asking === agent.file) return;
  if (ska.page?.file === agent.file && skPageStands(ska.page)) return;
  ska.asking = agent.file;
  const load = sk.loads;

  try {
    const query = sk.cwds.map(cwd => `&cwd=${encodeURIComponent(cwd)}`).join('');
    const page = await api('GET', `/api/skills/agents/page?file=${encodeURIComponent(agent.file)}${query}`);

    if (ska.asking === agent.file) ska.page = { ...page, file: agent.file, load };
  } catch (error) {
    if (ska.asking === agent.file) {
      ska.page = { file: agent.file, load, body: `Could not read it: ${error.message}`, fields: {} };
    }
  } finally {
    if (ska.asking === agent.file) ska.asking = null;
  }

  skPageDraw();
}

/** The chat column on the Agents tab: an agent's page, the cost, the gallery, or the overview. */
function skaPageDraw() {
  const el = $('#skpage');
  const found = sk.sel && !['budget', 'gallery'].includes(sk.sel) ? skaById(sk.sel) : null;
  let agent = found || skEdHeld();
  const open = ske.doc?.key || ske.loading;

  // the editor follows the page: an agent's file stays open in it while its prompt's tab shows; anything else lets it
  // go, an unsaved edit kept as a draft — which comes back on its own
  if (open && (!agent?.file || open !== `${agent.file}\n` || ska.tab !== 'prompt')) {
    skEdClose();
    agent = found;
  }

  if (agent?.file && !ske.doc && !ske.loading && ska.tab === 'prompt' && !agent.writeWhy && skDrafts()[agent.file]) {
    if (ske.refused !== `${agent.file}\n\n${sk.loads}`) skEdOpen(agent, '');
  }

  if (sk.sel === 'gallery') skGalleryFetch();
  if (agent) skaPageFetch(agent);

  const html = agent
    ? skaAgentHtml(agent)
    : sk.sel === 'budget'
      ? skaBudgetHtml()
      : sk.sel === 'gallery'
        ? skGalleryHtml()
        : skaOverviewHtml();

  const box = /** @type {HTMLInputElement} */ (document.activeElement);
  const typing = box?.id === 'skgq' ? box.selectionStart : null;

  if (setHtml(el, html)) {
    fillAges(el);

    if (typing !== null) {
      $('#skgq')?.focus();
      $('#skgq')?.setSelectionRange(typing, typing);
    }
  }

  el.classList.toggle('edlay', !!$('#skedslot'));
  skEdAttach();
}

/** The folders on the board without a file of this agent's name in their own `.claude/agents`. */
function skaFoldersFor(agent) {
  const base = agent.file.split('/').pop();

  return projectList()
    .filter(project => !project.custom && project.key.startsWith('/'))
    .map(project => project.key)
    .filter(
      cwd =>
        !(ska.data?.agents || []).some(
          other => other.scope === 'project' && skaFolderOf(other) === cwd && other.file.split('/').pop() === base,
        ),
    );
}

async function skaCopyInto(agent, cwd) {
  try {
    await api('POST', '/api/skills/agents/copy', { file: agent.file, cwd });
    note($('#skpage'), `Copied into ${skFolderName(cwd)}`);
  } catch (error) {
    note($('#skpage'), `Not copied: ${error.message}`, true);
  }

  skLoad();
}

/** A copy home: a chat that copies it into ~/.claude/agents, which you watch. */
function skaCopyHome(agent) {
  const base = agent.file.split('/').pop();

  skChat(
    agent.scope === 'project' ? skaFolderOf(agent) : sk.cwds[0] || null,
    `Copy the Claude Code agent at ${agent.file} into ~/.claude/agents/${base}, as it is, so it is mine in every project. If a file named ${base} is there already, stop and tell me.${agent.scope === 'plugin' ? ' It is a plugin’s: if it sets hooks, mcpServers or permissionMode, tell me first — a plugin’s agent may not use them, and mine would.' : ''} Then say what you copied.`,
  );
}

/** An agent's menu: the list's right-click and the page's ···. */
function skaMenuRows(agent) {
  if (!agent.file) {
    return [{ t: 'Claude Code’s own', sub: 'its prompt is inside Claude Code: nothing to copy or edit', off: true }];
  }

  const folders = skaFoldersFor(agent);

  const alive =
    agent.scope === 'plugin' ? ['hooks', 'mcpServers', 'permissionMode'].filter(key => agent.keys?.includes(key)) : [];

  return [
    agent.writeWhy
      ? { t: 'Edit it here', sub: `read-only: ${agent.writeWhy}`, off: true }
      : {
          t: 'Edit it here',
          sub: 'its file, in this page · or double-click its prompt',
          fn: () => skEdStart(agent, ''),
        },
    {
      t: `Open in ${editor().name}`,
      sub: homePath(agent.file),
      fn: () => openExternal(fileUrl(agent.file), { s: null }),
    },
    {
      t: 'Copy its path',
      fn: () => copyText(agent.file).then(ok => note($('#skpage'), ok ? 'Path copied' : 'Could not copy it', !ok)),
    },
    { hr: true },
    ...(alive.length
      ? [{ t: 'Copy into a project', sub: `it sets ${alive.join(', ')}, which a project’s agent would run`, off: true }]
      : folders.length
        ? folders.slice(0, 8).map(cwd => ({
            t: `Copy into ${skFolderName(cwd)}`,
            sub: 'the board copies its file into that project’s .claude/agents',
            fn: () => skaCopyInto(agent, cwd),
          }))
        : [{ t: 'Copy into a project', sub: 'every project on the board has one of its name', off: true }]),
    ...(agent.scope !== 'personal'
      ? [
          {
            t: 'Copy to yours…',
            sub: 'a chat copies it into ~/.claude/agents — you watch it',
            fn: () => skaCopyHome(agent),
          },
        ]
      : []),
  ];
}

$('#skpage').addEventListener('click', event => {
  if (!skaOn()) return;
  const target = event.target;
  const agent = sk.sel ? skaById(sk.sel) : null;
  const line = target.closest('[data-agent], [data-acall]');

  if (line) {
    const found = line.dataset.agent
      ? skaById(line.dataset.agent)
      : skaAll().find(
          known =>
            known.call === line.dataset.acall && (known.scope !== 'project' || known.at.includes(line.dataset.cwd)),
        );

    if (found) skSelect(found.id);
    return;
  }

  const now = target.closest('[data-anow]');

  if (now) {
    const session = state.sessions.get(now.dataset.anow);
    const row = session?.agentRows?.find(candidate => candidate.id === now.dataset.arow);

    if (!session || !row) return;
    skClose(); // the chat's column back, its agent's tab in it
    return agOpen(session, row);
  }

  const tab = target.closest('.sktabs [data-atab]');

  if (tab) {
    ska.tab = tab.dataset.atab;
    return skPageDraw();
  }

  const act = target.closest('[data-aact]')?.dataset.aact;

  if (act === 'edit' && agent?.file) return skEdStart(agent, '', { caret: 'body' });

  if (act === 'more' && agent) {
    const box = target.closest('[data-aact]').getBoundingClientRect();

    ctxShow(skaMenuRows(agent), box.right - 220, box.bottom + 4, 'skills');
  }
});

/** The Skills | Agents switch: the other tab, its selection where it was left. */
function skKind(kind) {
  if ((prefs.skTab || 'skills') === kind) return;
  skEdClose(); // an unsaved edit stays a draft
  sk.sels[prefs.skTab || 'skills'] = sk.sel;
  prefs.skTab = kind;
  savePrefs();
  sk.sel = sk.sels[kind] ?? null;
  skDraw();
  $('#sklist').scrollTop = 0;
}

// the runs going now follow the board: the page drawn again when they change, and only then
hear('board:drawn', () => {
  if (!sk.on || !skaOn() || !sk.sel) return;
  const agent = skaById(sk.sel);

  const sig = agent
    ? JSON.stringify(skaNow(agent).map(({ session, row }) => [session.id, row.id, row.st, agQuiet(row)]))
    : '';

  if (sig !== ska.nowSig) {
    ska.nowSig = sig;
    skPageDraw();
  }
});
