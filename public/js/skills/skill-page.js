// ---- Skills: the chat column (2026-12-12, night, later still) ------------------------------------------------------
// The open skill's page — what it does, whether Claude picks it, what it may run, its SKILL.md, its files, the chats
// that used it, its facts and its state here —, or, with none open, the overview: what needs a look, what is used.
// Two more views from the list's head: what the listing costs each folder (budget), and the marketplaces' offer
// (gallery, skill-new.js's to install). A page's SKILL.md is asked when it opens (GET /api/skills/page), kept while it
// is the one in view.
const skp = { tab: 'md', page: null, asking: null, gallery: null, gq: '', dropping: null };

const skScopeWord = skill =>
  skill.scope === 'project'
    ? `${skFolderName(skill.at[0] || '')} · this project`
    : skill.scope === 'plugin'
      ? `plugin ${skill.plugin}`
      : SK_LABEL[skill.scope];

const skReach = skill =>
  !skill.auto && !skill.typed
    ? 'nobody: neither Claude nor you'
    : !skill.auto
      ? `you alone, as /${skill.call}`
      : !skill.typed
        ? 'Claude alone: it is not in the / menu'
        : `Claude, and you as /${skill.call}`;

const skAgo = at => (at ? `<span data-at="${esc(new Date(at).toISOString())}"></span>` : '—');

function skUsesSay(uses) {
  const picked = uses.filter(use => use.how === 'claude').length;
  const last = uses.at(-1)?.at;

  if (!uses.length) return sk.usage?.scanning ? 'reading the transcripts…' : 'not used in the transcripts kept';
  return `<b>Claude picked it ${picked} time${picked === 1 ? '' : 's'}</b>, you typed it ${uses.length - picked} · last ${skAgo(last)}`;
}

/** The state control: four states for the folder the page is about, said in words, or why it has none. */
function skStateHtml(skill) {
  const cwd = skHome(skill);

  if (!cwd) return '<span class="skstate none" title="Pick a project: a state is a folder’s">no project in view</span>';
  if (skill.kind === 'command') return '<span class="skstate none">a command: no state of its own</span>';

  if (skill.scope === 'plugin') {
    const on = sk.data?.projects?.[cwd]?.plugins?.[skill.plugin];

    return `<span class="skstate none" title="A Claude Code plugin’s skills follow it: /plugin turns it on or off">Claude Code plugin ${on === false ? 'off' : 'on'} in ${esc(skFolderName(cwd))}</span>`;
  }

  const state = skStateIn(skill, cwd);
  const said = sk.data?.projects?.[cwd]?.states?.[skill.call];
  const can = sk.data?.projects?.[cwd]?.writable;

  return `<div class="skstate" role="radiogroup" aria-label="${esc(`Its state in ${skFolderName(cwd)}`)}">${[
    'on',
    'name-only',
    'user-invocable-only',
    'off',
  ]
    .map(
      value =>
        `<button type="button" role="radio" data-state="${value}" aria-checked="${state === value}"${can ? '' : ' disabled'} title="${esc(`${SK_STATE[value][0]} in ${skFolderName(cwd)} — ${SK_STATE[value][1]}`)}">${esc(SK_STATE[value][0])}</button>`,
    )
    .join(
      '',
    )}</div><span class="skwhere2">in ${esc(skFolderName(cwd))}${said ? ` · <span title="${esc(said.file)}">${said.from === 'local' ? 'its settings.local.json' : said.from === 'project' ? 'its settings.json' : 'your settings.json'}</span>` : ''}${state === 'denied' ? ' · a deny rule refuses it' : ''}</span>`;
}

function skFactsHtml(skill, uses) {
  const cwd = skHome(skill);
  const project = cwd && sk.data?.projects?.[cwd];
  const listing = cwd && skListingFor(cwd);

  const agents = [...(project?.agents || []), ...(sk.data?.personal?.agents || [])].filter(
    agent => agent.skills.includes(skill.call) || agent.skills.includes(skill.name),
  );

  const shadow = project?.shadowed?.[skill.id];

  const shadows = Object.entries(project?.shadowed || {})
    .filter(([, winner]) => winner === skill.id)
    .map(([loser]) => skById(loser))
    .filter(Boolean);

  const counted = sk.usage?.counts?.[skill.call];

  const runs = [
    skill.scripts && 'scripts',
    skill.shell && 'shell lines it runs first',
    skill.hooks && 'hooks',
    skill.tools.some(tool => /^Bash\b/.test(tool)) && 'Bash',
  ].filter(Boolean);

  const rows = [
    [
      'Lives in',
      skill.dir
        ? `<button type="button" class="skpath" data-copy="${esc(skill.dir)}" title="Copy the path">${esc(homePath(skill.dir))}</button>`
        : 'Claude Code itself',
    ],
    ['Reached by', esc(skReach(skill))],
    [
      'Tools',
      skill.tools.length ? skill.tools.map(tool => `<code>${esc(tool)}</code>`).join(' ') : 'what the chat allows',
    ],
    skill.model || skill.effort
      ? ['Model', esc([skill.model, skill.effort && `${skill.effort} effort`].filter(Boolean).join(' · '))]
      : null,
    skill.context === 'fork' ? ['Runs in', esc(`its own agent${skill.agent ? `, ${skill.agent}` : ''}`)] : null,
    runs.length ? ['Runs code', `<span class="skwarn">${esc(runs.join(', '))}</span>`] : null,
    skill.scope !== 'builtin'
      ? [
          'Size',
          esc(
            `${skill.lines || 0} lines${skill.kind === 'skill' ? ` · ${skill.files} file${skill.files === 1 ? '' : 's'}` : ''}`,
          ),
        ]
      : null,
    [
      'Listing',
      esc(
        `${skill.listing || 0} characters${listing?.total ? ` · ${Math.round(((listing.chars[skill.call] || 0) / listing.total) * 100)}% of ${skFolderName(cwd)}’s` : ''}`,
      ),
    ],
    [
      'Used',
      esc(`${uses.length} time${uses.length === 1 ? '' : 's'} since ${sk.usage?.since ? dayIn(sk.usage.since) : '—'}`) +
        (counted
          ? ` <span class="skmute" title="Claude Code’s own count, in ~/.claude.json, over its whole life">· Claude Code counts ${counted.count}</span>`
          : ''),
    ],
    shadow
      ? [
          'Shadowed by',
          `${esc(
            skById(shadow)?.call || 'a nearer skill',
          )} <span class="skmute">(${esc(SK_LABEL[skById(shadow)?.scope] || '')})</span>`,
        ]
      : null,
    shadows.length
      ? ['Shadows', shadows.map(loser => `${esc(SK_LABEL[loser.scope])}’s ${esc(loser.call)}`).join(', ')]
      : null,
    [
      'Preloaded by',
      agents.length
        ? agents.map(agent => `<code title="${esc(agent.file)}">${esc(agent.name)}</code>`).join(' ')
        : '<span class="skmute">no agent lists it in skills:</span>',
    ],
  ].filter(Boolean);

  return `<dl class="skfacts">${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function skUsesHtml(uses) {
  if (!uses.length) {
    return `<p class="skmute">${sk.usage?.scanning ? 'Reading the transcripts…' : `No chat used it since ${sk.usage?.since ? dayIn(sk.usage.since) : 'the oldest transcript kept'}.`}</p>`;
  }

  return `<div class="skuses">${[...uses]
    .reverse()
    .map(use => {
      const chat = state.sessions.get(use.chat);

      return `<button type="button" class="skuse" data-chat="${esc(use.chat)}" data-tu="${esc(use.id || '')}"${chat ? '' : ' disabled'} title="${chat ? 'Open the chat at that turn' : 'That chat is no longer on the board'}"><span class="sq" style="--sqc:${esc((chat ? chatColor(chat) : repoColor(use.cwd)) || 'var(--nocolor)')}"></span><span class="t">${chat ? chatIcon(chat) : ''}${esc(chat?.title || `a chat in ${folderName(projDir(use.cwd || ''))}`)}${use.sub ? ' <span class="skmute">· an agent of it</span>' : ''}</span><span class="h">${use.how === 'claude' ? 'Claude picked it' : 'you typed it'}</span><span class="a">${skAgo(use.at)}</span></button>`;
    })
    .join('')}</div>`;
}

/** Its files: a click opens one here (skill-edit.js), a link in your editor; an unsaved edit of one is a dot. */
function skFilesHtml(page) {
  if (!page) return '<p class="skmute">Reading…</p>';
  const drafts = skDrafts();

  return `<div class="skfiles">${page.files.files
    .map(
      file =>
        `<button type="button" class="skfile" data-path="${esc(file.path)}"${file.link ? ` data-file="${esc(`${page.skill.dir}/${file.path}`)}" title="A link: open it in ${esc(editor().name)}"` : ''}><span class="p">${esc(file.path)}${drafts[`${page.skill.dir}/${file.path}`] ? '<i class="skdraft" title="An unsaved edit, kept in this browser"></i>' : ''}</span>${file.script ? '<span class="skwarn">runs</span>' : ''}${file.link ? '<span class="skmute">a link</span>' : ''}<span class="z">${file.size < 1024 ? `${file.size} B` : `${Math.round(file.size / 1024)} kB`}</span></button>`,
    )
    .join('')}${page.files.more ? `<p class="skmute">and ${page.files.more} more</p>` : ''}</div>`;
}

/** A SKILL.md's header, its fields as written: the page's, and the editor's preview. */
function skFmHtml(fields) {
  return Object.keys(fields).length
    ? `<div class="skfm">${Object.entries(fields)
        .map(
          ([key, value]) =>
            `<div><b>${esc(key)}:</b> ${esc(Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? value.text : String(value))}</div>`,
        )
        .join('')}</div>`
    : '';
}

function skMdHtml(skill, page) {
  if (skill.scope === 'builtin') {
    return `<p class="skmute">Claude Code’s own: its SKILL.md is inside Claude Code. What its listing line says is above.</p>`;
  }

  if (!page) return '<p class="skmute">Reading…</p>';
  const rendered = md(page.body, skill.dir);

  // where the board may not write it, said where Edit would be (2026-12-12): and the way to a copy that can be edited
  const readOnly = skill.writeWhy
    ? `<p class="skro">Read-only here: ${esc(skill.writeWhy)}.${skill.kind === 'skill' && skill.scope !== 'project' ? ' ··· copies it into a project, where it is yours to edit.' : ''}</p>`
    : '';

  return `${readOnly}${skFmHtml(page.fields)}<div class="skmd text ${rendered.cls}">${rendered.html}</div>${page.cut ? '<p class="skmute">…cut at 256 kB.</p>' : ''}`;
}

function skSkillHtml(skill) {
  const uses = skUsesOf(skill);
  const picked = uses.filter(use => use.how === 'claude').length;
  const health = skHealth(skill, uses);
  const page = skp.page?.dir === skill.dir ? skp.page : null;
  const tab = skill.scope === 'builtin' && skp.tab === 'files' ? 'md' : skp.tab;

  const tabs = `<nav class="sktabs" role="tablist">${[
    ['md', skill.kind === 'command' ? 'The command' : 'SKILL.md', ''],
    ...(skill.scope === 'builtin' || skill.kind === 'command' ? [] : [['files', 'Files', skill.files]]),
    ['uses', 'Used in', uses.length],
  ]
    .map(
      ([key, label, count]) =>
        `<button type="button" role="tab" data-tab="${key}" aria-selected="${tab === key}">${esc(label)}${count !== '' ? `<em>${count}</em>` : ''}</button>`,
    )
    .join('')}</nav>`;

  // the editor's place (2026-12-12, skill-edit.js): the SKILL.md tab while it is edited, a file of the Files tab —
  // the page's own parts step aside for it, and the editor's node, kept, is put back in after every draw
  const main = `${skill.dir}\n${skMainPath(skill)}`;

  const slot =
    (tab === 'md' && (ske.loading === main || (ske.doc?.key === main && ske.doc.editing))) ||
    (tab === 'files' && !!skp.file);

  const head = `<header class="skph"><div class="skpt"><h2>${ICON.book}<span>${esc(skill.call)}</span></h2>${skill.typed ? `<code class="skslash">/${esc(skill.call)}</code>` : ''}<span class="skscopew">${esc(skScopeWord(skill))}</span></div><div class="skpa">${skill.dir && !skill.writeWhy && !slot ? '<button type="button" class="skbtn" data-act="edit" title="Edit its SKILL.md here · or double-click its text">Edit</button>' : ''}<button type="button" class="skbtn icon" data-act="more" aria-haspopup="menu" title="More: open it in your editor, copy it, move it, ask Claude to improve it">${ICON.more}</button></div></header>`;

  if (slot) return `${head}<div class="skedpage">${tabs}<div id="skedslot"></div></div>`;

  return `${head}
  <div class="skpbody"><div class="skpmain">
    <p class="skdesc">${esc(skill.description || 'No description: Claude has nothing to pick it by.')}</p>${skill.when ? `<p class="skwhen"><b>When:</b> ${esc(skill.when)}</p>` : ''}
    <div class="sktrig"><span class="skmeter" aria-hidden="true"><i class="c" style="width:${uses.length ? (picked / uses.length) * 100 : 0}%"></i><i class="y" style="width:${uses.length ? ((uses.length - picked) / uses.length) * 100 : 0}%"></i></span><span>${skUsesSay(uses)}</span></div>
    ${health.length ? `<ul class="skhealth">${health.map(word => `<li>${esc(word)}</li>`).join('')}</ul>` : ''}
    <div class="skstaterow">${skStateHtml(skill)}</div>
    ${tabs}
    <div class="skpane">${tab === 'files' ? skFilesHtml(page) : tab === 'uses' ? skUsesHtml(uses) : skMdHtml(skill, page)}</div>
  </div><aside class="skside">${skFactsHtml(skill, uses)}</aside></div>`;
}

/** The unsaved edits whose file is gone, each to copy or to let go, asked first as the editor asks. */
const skLostHtml = lost =>
  lost
    .map(
      ({ file, root, yours, name, at }) =>
        `<div class="skline lost" data-lost="${esc(file)}" title="${esc(homePath(file))} · edited ${dayIn(at)}"><b>${esc(name)}<i class="skdraft"></i></b>${
          skp.dropping === file
            ? '<span>Discard your edit? It goes for good.</span><button type="button" class="skbtn" data-lose="drop">Discard</button><button type="button" class="skbtn pri" data-lose="keep">Keep it</button>'
            : `<span>${yours ? 'yours' : esc(skFolderName(root))} · unsaved, its file gone</span><button type="button" class="skbtn" data-lose="copy">Copy</button><button type="button" class="skbtn" data-lose="ask">Discard…</button>`
        }</div>`,
    )
    .join('');

/** A press on one of them. */
function skLose(file, act, button) {
  if (act === 'copy') return skEdCopy(skDrafts()[file]?.text || '', button);
  skp.dropping = act === 'ask' ? file : null;
  if (act === 'drop') skDraftSet(file, null);
  skPageDraw();
  $(`#skpage [data-lost="${CSS.escape(file)}"] ${act === 'ask' ? '[data-lose="keep"]' : 'button'}`)?.focus();
}

/** No skill open: what needs a look and what is used, and the ways to the rest. */
function skOverviewHtml() {
  if (!sk.data) {
    return `<div class="skover"><p class="skmute">${sk.err ? esc(sk.err) : 'Reading the skills…'}</p></div>`;
  }

  const skills = [...sk.data.skills, ...skBuiltins()].filter(skill => skill.kind === 'skill');
  const scoped = skills.filter(skill => skill.scope !== 'project' || skill.at.some(at => sk.cwds.includes(at)));
  const count = scope => scoped.filter(skill => skill.scope === scope).length;

  const looks = scoped
    .map(skill => [skill, skHealth(skill)])
    .filter(([, health]) => health.length)
    .slice(0, 12);

  const lost = skDraftsLost();

  const used = scoped
    .map(skill => [skill, skUsesOf(skill)])
    .filter(([, uses]) => uses.length)
    .sort((left, right) => right[1].length - left[1].length)
    .slice(0, 8);

  const scope = sk.cwds.length === 1 ? skFolderName(sk.cwds[0]) : 'the board';

  return `<div class="skover"><h2>${ICON.book}<span>${scoped.length} skills reach ${esc(scope)}</span></h2>
    <div class="skcounts">${['project', 'personal', 'synced', 'plugin', 'builtin'].map(key => `<div><b>${count(key)}</b><span>${esc(key === 'project' && sk.cwds.length !== 1 ? 'In projects' : SK_LABEL[key])}</span></div>`).join('')}</div>
    <p class="skmute">${sk.usage?.since ? `Uses from ${sk.usage.transcripts} transcripts, since ${dayIn(sk.usage.since)}${sk.usage.scanning ? ' — still reading' : ''}.` : 'Reading the transcripts…'}</p>
    <div class="skcols"><section><h3>Needs a look <em>${lost.length + looks.length}</em></h3>${skLostHtml(lost)}${lost.length + looks.length ? looks.map(([skill, health]) => `<button type="button" class="skline" data-id="${esc(skill.id)}"><b>${esc(skill.call)}</b><span>${esc(health[0])}</span></button>`).join('') : '<p class="skmute">Nothing the board can see: no clash, no cut, nothing left unused for days.</p>'}</section>
    <section><h3>Used most <em>${used.length}</em></h3>${used.length ? used.map(([skill, uses]) => `<button type="button" class="skline" data-id="${esc(skill.id)}"><b>${esc(skill.call)}</b><span>${uses.length} use${uses.length === 1 ? '' : 's'} · ${uses.filter(use => use.how === 'claude').length} by Claude</span></button>`).join('') : '<p class="skmute">No use in the transcripts kept.</p>'}</section></div>
    <div class="skways"><button type="button" class="skbtn pri" data-new="describe">New skill</button><button type="button" class="skbtn" data-act="budget">What the listing costs</button><button type="button" class="skbtn" data-act="gallery">Gallery</button></div></div>`;
}

/** @type {[number, string][]} */
const SK_CONTEXTS = [
  [200_000, '200k'],
  [1_000_000, '1M'],
];

/** What the listing costs a folder: each skill's line in its newest chat's listing, by source, and the budget's mark
 *  at 1 % of a 200k and of a 1M context (Claude Code's default share; past it, the least-used descriptions go). */
function skBudgetHtml() {
  const folders = sk.cwds.filter(cwd => skListingFor(cwd)).slice(0, 6);

  if (!folders.length) {
    return `<div class="skover"><h2>${ICON.book}<span>What the listing costs</span></h2><p class="skmute">${sk.usage?.scanning ? 'Reading the transcripts…' : 'No chat here has a listing in its transcript yet: Claude Code writes it as a chat starts.'}</p></div>`;
  }

  const all = [...(sk.data?.skills || []), ...skBuiltins()];
  const scopeOf = name => all.find(skill => skill.call === name)?.scope || 'unknown'; // a plugin's, gone since

  return `<div class="skover"><h2>${ICON.book}<span>What the listing costs</span></h2><p class="skmute">Every chat starts with each skill’s name and description in its context. Claude Code keeps the listing within a budget — 1% of the model’s context by default — and past it drops the descriptions of the skills used least. Read from each folder’s newest chat.</p>${folders
    .map(cwd => {
      const listing = skListingFor(cwd);
      const rows = Object.entries(listing.chars).sort((left, right) => right[1] - left[1]);
      const tokens = Math.round(listing.total / 4);
      const widest = Math.max(listing.total, 44_000); // the 1M mark short of the end, its label in

      const missing = all.filter(
        skill =>
          skill.kind === 'skill' &&
          skill.scope !== 'builtin' &&
          (skill.scope !== 'project' || skill.at.includes(cwd)) &&
          !(skill.call in listing.chars) &&
          ['on', 'name-only'].includes(skStateIn(skill, cwd)) &&
          skill.mtime < Date.parse(listing.at),
      );

      return `<section class="skbud"><h3>${esc(skFolderName(cwd))} <em>${listing.total.toLocaleString()} characters · ≈${tokens.toLocaleString()} tokens · ${rows.length} skills · ${skAgo(listing.at)}</em></h3>
      <div class="skbar" aria-hidden="true">${['project', 'personal', 'synced', 'plugin', 'builtin', 'unknown']
        .map(scope => {
          const sum = rows.filter(([name]) => scopeOf(name) === scope).reduce((total, [, chars]) => total + chars, 0);

          return sum
            ? `<i data-scope="${scope}" style="width:${(sum / widest) * 100}%" title="${esc(SK_LABEL[scope] || 'Not found here now')}: ${sum.toLocaleString()}"></i>`
            : '';
        })
        .join(
          '',
        )}${SK_CONTEXTS.map(([context, label]) => `<b class="mark" style="left:${(((context / 100) * 4) / widest) * 100}%" title="1% of a ${label} context: ≈${((context / 100) * 4).toLocaleString()} characters"><span>1% of ${label}</span></b>`).join('')}</div>
      <div class="skbudrows">${rows
        .slice(0, 14)
        .map(
          ([name, chars]) =>
            `<button type="button" class="skbudrow" data-call="${esc(name)}" data-cwd="${esc(cwd)}"><i data-scope="${scopeOf(name)}"></i><span>${esc(name)}${scopeOf(name) === 'unknown' ? ' <span class="skmute">not found</span>' : ''}</span><span class="z">${chars.toLocaleString()}</span></button>`,
        )
        .join('')}${
        rows.length > 14
          ? `<p class="skmute">and ${rows.length - 14} more, ${rows
              .slice(14)
              .reduce((total, [, chars]) => total + chars, 0)
              .toLocaleString()} characters</p>`
          : ''
      }</div>
      ${missing.length ? `<p class="skwarn">Not in it, though on: ${missing.map(skill => esc(skill.call)).join(', ')} — cut past the budget, or added since.</p>` : ''}</section>`;
    })
    .join('')}</div>`;
}

function skGalleryHtml() {
  const gallery = skp.gallery;

  if (!gallery) {
    return `<div class="skover"><h2>${ICON.book}<span>Gallery</span></h2><p class="skmute">Reading the marketplaces…</p></div>`;
  }

  if (gallery.error) {
    // a server that could not answer is said, never read as none added (2026-12-12): the gallery again asks again
    return `<div class="skover"><h2>${ICON.book}<span>Gallery</span></h2><p class="skmute">Could not read the marketplaces: ${esc(gallery.error)}</p></div>`;
  }

  if (!gallery.markets.length) {
    return `<div class="skover"><h2>${ICON.book}<span>Gallery</span></h2><p class="skmute">No marketplace added: <code>/plugin marketplace add</code> in a chat adds one.</p></div>`;
  }

  const query = skp.gq.trim();

  return `<div class="skover"><h2>${ICON.book}<span>Gallery</span></h2><p class="skmute">The Claude Code plugins the marketplaces you added offer, read from their copies on this Mac — as fresh as Claude Code last made them. Installing is a chat that runs <code>claude plugin install</code>, so you see and approve it there.</p>
    <div class="skfind gq"><svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.3"/><path d="m10.3 10.3 3.2 3.2"/></svg><input id="skgq" type="search" placeholder="name, words, category" autocomplete="off" spellcheck="false" value="${esc(skp.gq)}"></div>
    ${gallery.markets
      .map(market => {
        const plugins = market.plugins.filter(
          plugin =>
            !query ||
            fuzzy(
              [
                plugin.name,
                plugin.description,
                plugin.category,
                plugin.author,
                ...(plugin.brings?.skills || []).map(skill => skill.name),
              ],
              query,
            ) !== null,
        );

        return `<section class="skmarket"><h3>${esc(market.name)} <em>${plugins.length} of ${market.plugins.length}</em></h3>${plugins
          .slice(0, query ? 60 : 30)
          .map(plugin => {
            const brings = plugin.brings;

            const parts = brings
              ? [
                  brings.skills.length && `${brings.skills.length} skill${brings.skills.length === 1 ? '' : 's'}`,
                  brings.agents && `${brings.agents} agent${brings.agents === 1 ? '' : 's'}`,
                  brings.commands && `${brings.commands} command${brings.commands === 1 ? '' : 's'}`,
                  brings.hooks && 'hooks',
                  brings.mcp && 'MCP servers',
                ].filter(Boolean)
              : [];

            return `<article class="skplug"><header><b>${esc(plugin.name)}</b>${plugin.category ? `<span class="skcat">${esc(plugin.category)}</span>` : ''}${plugin.installed ? '<span class="skin">installed</span>' : ''}<span class="grow"></span>${plugin.installed ? `<button type="button" class="skbtn" data-plugin="${esc(plugin.key)}" data-do="remove">Remove…</button>` : `<button type="button" class="skbtn" data-plugin="${esc(plugin.key)}" data-do="install">Install…</button>`}</header><p>${esc(plugin.description)}</p><p class="skmute">${plugin.author ? `by ${esc(plugin.author)} · ` : ''}${brings ? `brings ${parts.length ? esc(parts.join(', ')) : 'nothing it lists'}${brings.scripts ? ' · <span class="skwarn">runs scripts</span>' : ''}` : 'its parts are elsewhere: known once installed'}${plugin.homepage ? ` · <a href="${esc(plugin.homepage)}">its page</a>` : ''}</p>${brings?.skills.length ? `<p class="skplugskills">${brings.skills.map(skill => `<code title="${esc(skill.description)}">${esc(skill.name)}</code>`).join(' ')}</p>` : ''}</article>`;
          })
          .join(
            '',
          )}${plugins.length > (query ? 60 : 30) ? `<p class="skmute">and ${plugins.length - (query ? 60 : 30)} more — narrow it by a word</p>` : ''}</section>`;
      })
      .join('')}</div>`;
}

/** Whether a page read stands: until the lists are read again — a chat may have rewritten the file since (2026-12-26) —,
 *  or while it is edited here, the editor asking the disk itself. */
const skPageStands = page => page.load === sk.loads || !!ske.doc?.editing;

async function skPageFetch(skill) {
  if (!skill?.dir || skp.asking === skill.dir) return;
  if (skp.page?.dir === skill.dir && skPageStands(skp.page)) return;
  skp.asking = skill.dir;
  const load = sk.loads;

  try {
    const query = sk.cwds.map(cwd => `&cwd=${encodeURIComponent(cwd)}`).join('');
    const page = await api('GET', `/api/skills/page?dir=${encodeURIComponent(skill.dir)}${query}`);

    if (skp.asking === skill.dir) skp.page = { ...page, dir: skill.dir, load };
  } catch (error) {
    if (skp.asking === skill.dir) {
      skp.page = {
        dir: skill.dir,
        load,
        body: `Could not read it: ${error.message}`,
        fields: {},
        files: { files: [], more: 0 },
        skill,
      };
    }
  } finally {
    if (skp.asking === skill.dir) skp.asking = null;
  }

  skPageDraw();
}

async function skGalleryFetch() {
  if (skp.gallery || skp.gAsking) return;
  skp.gAsking = true;

  try {
    skp.gallery = await api('GET', '/api/skills/gallery');
  } catch (error) {
    skp.gallery = { markets: [], error: error.message };
  } finally {
    skp.gAsking = false;
  }

  skPageDraw();
}

function skPageDraw() {
  if (!sk.on) return;
  if (skaOn()) return skaPageDraw(); // the Agents tab's (agents.js)
  const el = $('#skpage');
  const found = sk.sel && !['budget', 'gallery'].includes(sk.sel) ? skById(sk.sel) : null;
  let skill = found || skEdHeld();

  // the editor follows the page (2026-12-12): a skill's SKILL.md stays open in it while that skill is and no other file
  // of it is, a file while the Files tab shows it; anything else lets it go, an unsaved edit kept as a draft — which
  // comes back on its own
  const open = ske.doc?.key || ske.loading;

  if (open) {
    const [dir, path] = open.split('\n');

    if (skill?.dir !== dir || path !== (skp.tab === 'files' && skp.file ? skp.file : skMainPath(skill))) {
      skEdClose();
      skill = found;
    }
  }

  if (skill?.dir && !ske.doc && !ske.loading) {
    const draft = skp.tab === 'md' && !skill.writeWhy && skDrafts()[skill.file];
    const path = skp.tab === 'files' ? skp.file : draft ? skMainPath(skill) : null;

    if (path !== null && ske.refused !== `${skill.dir}\n${path}\n${sk.loads}`) skEdOpen(skill, path);
  }

  if (sk.sel === 'gallery') skGalleryFetch();
  if (skill) skPageFetch(skill);

  const html = skill
    ? skSkillHtml(skill)
    : sk.sel === 'budget'
      ? skBudgetHtml()
      : sk.sel === 'gallery'
        ? skGalleryHtml()
        : skOverviewHtml();

  const box = /** @type {HTMLInputElement} */ (document.activeElement);
  const typing = box?.id === 'skgq' ? box.selectionStart : null;

  if (setHtml(el, html)) {
    fillAges(el);

    if (typing !== null) {
      $('#skgq')?.focus();
      $('#skgq')?.setSelectionRange(typing, typing);
    } // the gallery's box keeps its caret through a redraw
  }

  el.classList.toggle('edlay', !!$('#skedslot'));
  skEdAttach();
}

/** A skill's menu: the list's right-click and the page's ···. */
function skMenuRows(skill) {
  if (!skill.dir) {
    return [{ t: 'Claude Code’s own', sub: 'its SKILL.md is inside Claude Code: nothing to copy or edit', off: true }];
  }

  const folders = boardFoldersFor(skill);
  const where = skill.scope === 'project' ? skill.at[0] : sk.cwds[0] || null;

  const inEditor = ske.doc?.dir === skill.dir ? ske.doc : null;

  return [
    ...(skill.dir
      ? [
          skill.writeWhy
            ? { t: 'Edit it here', sub: `read-only: ${skill.writeWhy}`, off: true }
            : {
                t: 'Edit it here',
                sub: 'its SKILL.md, in this page · or double-click its text',
                fn: () => skEdStart(skill),
              },
          {
            // your editor, out of the way, for a big edit (2026-12-12): the file open here, else its SKILL.md
            t: `Open in ${editor().name}`,
            sub: inEditor?.path || 'its SKILL.md',
            fn: () => openExternal(fileUrl(inEditor?.file || skill.file), { s: null }),
          },
          {
            t: 'Copy its path',
            fn: () => copyText(skill.dir).then(ok => note($('#skpage'), ok ? 'Path copied' : 'Could not copy it', !ok)),
          },
        ]
      : []),
    { hr: true },
    ...(skill.dir && skill.kind === 'skill'
      ? folders.length
        ? folders.slice(0, 8).map(cwd => ({
            t: `Copy into ${skFolderName(cwd)}`,
            sub: 'the board copies its folder into that project’s .claude/skills',
            fn: () => skCopyInto(skill, cwd),
          }))
        : [{ t: 'Copy into a project', sub: 'every project on the board has it already', off: true }]
      : []),
    ...(skill.dir && skill.kind === 'skill' && skill.scope !== 'personal'
      ? [
          {
            t: 'Copy to yours…',
            sub: 'a chat copies it into ~/.claude/skills — you watch it',
            fn: () => skChatDo('copy', skill, where),
          },
        ]
      : []),
    ...(skill.scope === 'project' && skill.kind === 'skill'
      ? [
          {
            t: 'Move to yours…',
            sub: 'a chat copies it home, then asks before it leaves the project',
            fn: () => skChatDo('move', skill, where),
          },
        ]
      : []),
    ...(skill.dir && ['project', 'personal'].includes(skill.scope)
      ? [
          { hr: true },
          {
            t: 'Improve it with Claude…',
            sub: 'a chat reads it and its uses, and proposes a better description',
            fn: () => skChatDo('improve', skill, where),
          },
        ]
      : []),
  ];
}

/** The folders on the board that do not have this skill's folder yet. */
function boardFoldersFor(skill) {
  const name = skill.dir ? skill.dir.split('/').pop() : skill.name;

  return projectList()
    .filter(
      project =>
        !project.custom &&
        project.key.startsWith('/') &&
        !(skill.scope === 'project' && skill.at.includes(project.key)),
    )
    .map(project => project.key)
    .filter(
      cwd =>
        !(sk.data?.skills || []).some(
          other => other.scope === 'project' && other.at.includes(cwd) && other.dir.split('/').pop() === name,
        ),
    );
}

async function skCopyInto(skill, cwd) {
  try {
    await api('POST', '/api/skills/copy', { dir: skill.dir, cwd });
    note($('#skpage'), `Copied into ${skFolderName(cwd)}`);
  } catch (error) {
    note($('#skpage'), `Not copied: ${error.message}`, true);
  }

  skLoad();
}

async function skSetState(skill, value) {
  const cwd = skHome(skill);

  if (!cwd) return;

  try {
    await api('PUT', '/api/skills/state', { cwd, name: skill.call, state: value });
  } catch (error) {
    note($('#skpage .skstate') || $('#skpage'), `Not set: ${error.message}`, true);
  }

  await skLoad();
}

$('#skpage').addEventListener('click', event => {
  const skill = sk.sel && !['budget', 'gallery'].includes(sk.sel) ? skById(sk.sel) : null;
  const target = event.target;
  const link = target.closest('a[href]');

  if (link) {
    event.preventDefault();
    return openExternal(link.getAttribute('href'), { s: null });
  }

  const copy = target.closest('.codebox .copy');

  if (copy) {
    return copyText(copy.closest('.codebox').querySelector('pre').innerText).then(ok =>
      note(copy, ok ? 'Copied' : 'Could not copy it', !ok),
    );
  }

  const lose = target.closest('[data-lose]');

  if (lose) return skLose(lose.closest('[data-lost]').dataset.lost, lose.dataset.lose, lose);

  const line = target.closest('.skline[data-id], .skbudrow[data-call]');

  if (line) {
    const found = line.dataset.id
      ? skById(line.dataset.id)
      : [...(sk.data?.skills || []), ...skBuiltins()].find(
          known =>
            known.call === line.dataset.call && (known.scope !== 'project' || known.at.includes(line.dataset.cwd)),
        );

    if (found) return skSelect(found.id);
    if (line.dataset.call) note(line, 'The board finds no file for it: its plugin may be gone since that chat');
    return;
  }

  const tab = target.closest('.sktabs [data-tab]');

  if (tab) {
    skp.tab = tab.dataset.tab;
    if (skp.tab === 'files') skp.file = null; // the tab is its list
    return skPageDraw();
  }

  const state = target.closest('.skstate [data-state]');

  if (state && skill) return skSetState(skill, state.dataset.state);

  const path = target.closest('[data-copy]');

  if (path) return copyText(path.dataset.copy).then(ok => note(path, ok ? 'Path copied' : 'Could not copy it', !ok));
  const file = target.closest('.skfile');

  if (file) {
    if (file.dataset.file) return openExternal(fileUrl(file.dataset.file), { s: null }); // a link: where it points
    if (file.dataset.path === 'SKILL.md') skp.tab = 'md';
    else skp.file = file.dataset.path; // opened here, read-only till Edit (skill-edit.js)
    return skPageDraw();
  }

  const use = target.closest('.skuse:not([disabled])');

  if (use) return skOpenUse(use.dataset.chat, use.dataset.tu);
  const plugin = target.closest('[data-plugin]');

  if (plugin) return skPluginDo(plugin.dataset.plugin, plugin.dataset.do);
  if (target.closest('[data-new]')) return skNewOpen({ mode: target.closest('[data-new]').dataset.new });
  const act = target.closest('[data-act]')?.dataset.act;

  if (act === 'budget' || act === 'gallery') return skSelect(act);
  if (act === 'edit' && skill?.file) return skEdStart(skill, skMainPath(skill), { caret: 'body' });

  if (act === 'more' && skill) {
    const box = target.closest('[data-act]').getBoundingClientRect();

    ctxShow(skMenuRows(skill), box.right - 220, box.bottom + 4, 'skills');
  }
});

$('#skpage').addEventListener('input', event => {
  if (event.target.id !== 'skgq') return;
  skp.gq = event.target.value;
  skPageDraw();
});

/** A use clicked: its chat, and the call's line in it once the transcript is in. */
async function skOpenUse(id, toolUseId) {
  await openSession(id);
  if (!toolUseId) return;

  for (let tries = 0; tries < 20; tries++) {
    const line = document.querySelector(`#log .skcall[data-tu="${CSS.escape(toolUseId)}"]`);

    if (line) {
      line.scrollIntoView({ block: 'center' });
      line.classList.add('lit');
      setTimeout(() => line.classList.remove('lit'), 1600);
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 150));
  }
}
