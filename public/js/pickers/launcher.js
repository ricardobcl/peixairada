// ---- ⌥⌘L: the launcher, and the sheet of every key (2026-10-10) -------------------------------------------
// Walker and the Omarchy menu: one box for every chat, project, skill, PR, ticket, action and switch, fuzzy, in
// sections — `>` narrows it to the actions and switches, `#` to the PRs, `@` to the projects, `!` to the tickets, `/`
// to the skills (2026-12-13). Empty, it is a menu: → or ⏎ goes into a row with ›, ← (or ⌫ on an empty box) comes back
// out of one opened from here (ctx.back).
// Switches holds every one of the settings, ⏎ flips one and the menu stays. The rows are the pickers' own (#pick).

/** Turned off, what it kept is deleted: that is read, and pressed, in Settings. */
const switchLoses = id => id === 'findIndex' || Object.values(TRACK).includes(`#${id}`);

/** Every switch of the settings, read off its row there (2026-12-26: a list kept here by hand had fallen behind, under
 *  names of its own), with its pane and, where it is greyed, why. A plugin's are its pane's alone, most of them named On. */
const settingSwitches = () =>
  [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('#sbody input[role="switch"][id]'))]
    .filter(input => !input.closest('#spPlugins, .srow[hidden], .sgrp[hidden], .spane.shut'))
    .map(input => {
      const row = /** @type {HTMLElement} */ (input.closest('.csub, .srow'));
      const pane = /** @type {HTMLElement} */ (input.closest('.spane'));
      const say = row.querySelector('small')?.textContent || '';

      return {
        kind: 'toggle',
        id: `tg:${input.id}`,
        name: row.querySelector('b').textContent,
        words: row.dataset.kw || '',
        hint: pane.querySelector('.sph').textContent,
        say,
        why: input.disabled ? row.title || say : '',
        on: () => input.checked,
        flip: () => {
          if (!input.checked || !switchLoses(input.id)) return input.click();
          $('#pick').close();
          settingsAt(pane.dataset.tab, `.srow:has(#${input.id})`);
        },
      };
    });

/** The settings' panes, each found by its name and by its rows' that are no switch, which are rows of their own here. */
const settingPanes = () => {
  const switches = new Set(settingSwitches().map(toggle => toggle.name));

  return [
    .../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#settings .stabs [data-tab]:not([hidden])')),
  ].map(tab => ({
    name: `Settings › ${tab.querySelector('span').textContent}`,
    words: [...document.querySelectorAll(`#sbody [data-tab="${tab.dataset.tab}"] .srow b`)]
      .map(name => name.textContent)
      .filter(name => !switches.has(name))
      .join(' '),
    fn: () => settingsAt(tab.dataset.tab),
  }));
};

/** What a row is found by: its names, then its other words that begin as one typed does — whole, there are too many to
 *  hunt letter by letter. */
const launchFields = (item, query) => [
  item.name,
  item.sub || '',
  ...(item.words || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => query.split(/\s+/).some(typed => typed && word.startsWith(typed))),
];

const toggleRows = () => [
  {
    kind: 'toggle',
    id: 'tg:awake',
    name: 'Keep the Mac awake',
    hint: 'idle sleep held off',
    on: () => state.awake.awake,
    flip: () => setAwake({ awake: !state.awake.awake }),
  },
  {
    kind: 'toggle',
    id: 'tg:lid',
    name: '…with the lid closed',
    hint: 'Touch ID or your password',
    on: () => state.awake.lid,
    flip: () => state.lidAsking || setAwake({ lid: !state.awake.lid }),
  },
  ...settingSwitches(),
  // what else the status bar says, as its right-click has it (2026-12-14: every right-click action in the launcher)
  ...BAR_STATS.map(([key, label]) => ({
    kind: 'toggle',
    id: `tg:bar:${key}`,
    name: `${label} in the status bar`,
    on: () => barShows().includes(key),
    flip: () => setBarStats(barShows().includes(key) ? barShows().filter(stat => stat !== key) : [...barShows(), key]),
  })),
  {
    kind: 'toggle',
    id: 'tg:skinFollow',
    name: 'Appearance follows macOS',
    hint: 'Settings › Appearance › Auto',
    on: () => !!prefs.skinFollow,
    flip: () => setLook(prefs.skinFollow ? (sysDark() ? 'dark' : 'light') : 'auto'),
  },
];

/** What ⏎ does with the dialog: `stay` re-fills it (another picker), else it closes first and the action runs. */
const actionRows = () => {
  const session = state.sessions.get(state.current);
  const of = session ? ` — ${session.title}` : '';

  return [
    ...(fishOn()
      ? [
          {
            name: fishTalks() ? 'Ask the fish' : 'The fish — what waits on you',
            sub: fishTalks() ? ' — what waits on you, and a talk about the board' : ' — a word to each chat that asks',
            fn: () => setTimeout(fishOpen, 0), // after the launcher's own press, which would put it away
          },
        ]
      : []),
    fishing.until
      ? { name: 'Come back from fishing', fn: backFromFishing }
      : { name: `Go fishing, ${FISH_MIN} min`, sub: ' — questions still ring, the rest waits', fn: () => goFishing() },
    { name: 'New chat', hint: '⌥⌘N', fn: () => pickOpen('new'), stay: true },
    {
      name: 'Find what was said in every chat',
      also: 'Search every chat', // its switch's name, which it leads
      words: 'search',
      hint: '⇧⌘F',
      fn: () => everyOpen(),
    },
    ...(askingNow().length
      ? [{ name: 'Chats asking you', sub: ' — longest wait first', fn: () => pickOpen('asking'), stay: true }]
      : []), // the status bar's list (2026-12-14)
    { name: 'Send to a chat…', sub: ' — a message of yours, as its prompt', fn: sendPick, stay: true }, // chats that talk (2026-10-31)
    {
      name: 'Merge chats into a new one…',
      sub: ' — where each stands, its first prompt',
      fn: () => mergePick(state.current ? [state.current] : [], 'launch'),
      stay: true,
    },
    ...filterList()
      .filter(([key]) => prefs.listFilter !== key)
      .map(([key, filter]) => ({
        name: `Show only: ${filter.name.toLowerCase()}`,
        sub: ` — ${filter.tip}`,
        fn: () => setFilter(key),
      })),
    ...(prefs.listFilter
      ? [
          {
            name: 'Show every chat again',
            sub: ` — no ${listFilter().name.toLowerCase()} filter`,
            fn: () => setFilter(null),
          },
        ]
      : []),
    { name: prefs.listHidden ? 'Show the chat list' : 'Hide the chat list', hint: '⌥⌘B', fn: toggleList },
    ...(session && !prefs.space
      ? [{ name: propsShown() ? 'Hide the properties' : 'Show the properties', hint: '⌥⌘F', fn: hotProps }]
      : []),
    ...(usage.off
      ? [
          {
            name: 'Plan usage',
            sub: ' — off: Settings › Usage asks for it',
            fn: () => settingsAt('usage', '#planOn'),
          },
        ]
      : [
          {
            name: 'Plan usage',
            sub: ' — the status bar’s panel: each window, its pace, its graph',
            fn: () => setTimeout(() => barPanel('usage'), 0), // after the launcher's click, which would put it away
          },
        ]),
    { name: 'Settings', hint: '⌘,', fn: () => settingsOpen(true) },
    { name: 'Every key', words: 'keyboard shortcuts', hint: '?', fn: keysOpen },
    { name: 'Take the tour', sub: ' — the board’s main parts, one at a time', fn: tourStart },
    { name: 'What’s new', sub: ` — ${NEWS.name}, four examples`, fn: () => newsOpen(0) },
    { name: 'Release notes', sub: ' — what the newest releases brought', fn: relNotesOpen },
    ...(trialOn('space')
      ? [
          {
            name: prefs.space ? 'Leave Space' : 'Space — every chat as a node of its agents',
            sub: ' · experimental',
            hint: '⌥⌘X',
            fn: spToggle,
          },
        ]
      : []),
    { name: skillsOn() ? 'Leave Skills' : 'Skills — every skill your chats can reach', hint: '⌥⌘A', fn: skillsToggle },
    {
      name: listFilter() === FILTERS.keeps ? 'Every chat again' : 'Keeps going — the chats that go on without you',
      hint: '⌥⌘Z',
      fn: hotKeeps,
    },
    {
      name: 'Loops',
      sub: ' — what runs on a clock, and your standing yeses',
      fn: () => settingsAt('loops', '#lrOwn'),
    },
    {
      name: prsOn() ? 'Leave PRs' : 'PRs — what waits on you on GitHub',
      words: 'pull requests',
      hint: '⌥⌘Y',
      fn: prsToggle,
    },
    ...PLACES.filter(spec => spec.launcher).map(spec => ({
      name: spec.on() ? `Leave ${spec.title}` : spec.title,
      sub: ' — a plugin’s place',
      fn: () => placePress(spec, 'launcher'),
    })), // a plugin's places (2026-12-19)
    ...(sitAll().length
      ? [
          {
            name: 'Answer what asks you',
            sub: ` — ${sitAll().length}, one at a time`,
            fn: () => setTimeout(() => sitOpen(), 0),
          },
        ]
      : []),
    {
      name: 'New loop',
      sub: trialOn('kinds') ? ' — say what it should keep doing' : ' — on a clock: a command, or a claude',
      fn: () => lgBox(),
    },
    { name: 'Home — the day', hint: '⌥⌘0', fn: hotHome },
    { name: 'About peixAIrada', fn: aboutOpen },
    ...(state.chat.on ? [{ name: 'The chat', sub: ` — ${state.chat.repo}`, fn: () => chatOpen() }] : []),
    ...(!session
      ? []
      : [
          { name: 'Its Claude, in its drawer', sub: of, hint: '⌥⌘C', fn: hotClaude },
          { name: `A ${shName()} in its folder`, sub: of, hint: '⌥⌘T', fn: hotShell },
          ...(shellLive(session)
            ? [{ name: `Another ${shName()} beside it`, sub: of, hint: '⌘T', fn: () => startShell(session, true) }]
            : []),
          ...(keepable(session).length && !handing(session)
            ? [
                {
                  name: 'Keep going at its PRs',
                  sub: ' — it looks again by itself till you stop it',
                  fn: () => keepAsk(session),
                },
              ]
            : []),
          ...[reopenRow(session)].filter(Boolean).map(row => ({ name: row.t, sub: of, hint: row.k, fn: row.fn })),
          ...(session.prs?.length ? [{ name: 'Its PR on GitHub', sub: of, hint: '⌥⌘G', fn: hotGh }] : []),
          ...(tilesOn(session) && isSplit(session)
            ? [{ name: 'Tidy the panes', sub: ' — Claude’s on the left, the bigger ones left and up', fn: hotTidy }]
            : []),
          { name: 'Its timeline — the chat and its PRs in one order', sub: of, hint: '⌥⌘J', fn: hotTimeline },
          ...(hasAgents(session)
            ? [{ name: 'Its sub-agents — its team, its rounds, their reports', sub: of, hint: '⇧⌘A', fn: hotAgents }]
            : []),
          ...(inApp || onVim() ? [{ name: `Its folder in ${inEdName()}`, sub: of, hint: '⌥⌘E', fn: hotVsCode }] : []),
          ...(session.cwd
            ? [{ name: `Its folder in ${editor().name} — its own window`, sub: of, hint: '⌥⌘V', fn: hotEditorApp }]
            : []),
          // Done and Bring back, the header's slot (2026-12-14), as its words say them
          ...(session.done
            ? [{ name: 'Bring it back — untick it', sub: of, fn: () => tickDone(session.id, false, $('#shead')) }]
            : canTick(session)
              ? [
                  {
                    name: watchEnds(session) ? `Tick it done — ends ${endsIts(session)}` : 'Tick it done',
                    words: 'mark done', // as ··· and the properties have it
                    sub: of,
                    fn: () => tickDone(session.id, true, $('#shead')),
                  },
                ]
              : []),
          ...(canTick(session) && session.prs?.length && !session.forGood
            ? [
                {
                  name: 'Done for good — its PRs forgotten',
                  sub: of,
                  fn: () => tickDone(session.id, true, $('#shead'), null, true),
                },
              ]
            : []),
          session.removed
            ? { name: 'Put it back on the board', sub: of, fn: () => restoreChat(session.id) }
            : {
                name: 'Delete it from the board — its claude ends, the transcript stays',
                sub: of,
                fn: () => removeChat(session.id, $('#shead')),
              },
          {
            name: session.muted ? 'Unmute it' : 'Mute it — no banner, sound or count, questions too',
            sub: of,
            fn: () => setMuted(session.id, !session.muted),
          },
          // the chat's pin and its project's, together and worded as the card's menu words them (2026-12-14)
          {
            name: inPrio(session)
              ? 'Unpin this chat'
              : 'Pin this chat — the list bar’s pin shows the pinned alone, in your order',
            sub: of,
            hint: '⌥⌘I',
            fn: () => prioPut(session, !inPrio(session), null, $('#shead')),
          }, // 2026-11-24, round XXX's A4
          ...[projPinRow(session, $('#shead'))]
            .filter(Boolean)
            .map(row => ({ name: `${row.t} — ${row.sub}`, fn: row.fn })),
          ...(asking(session)
            ? []
            : [
                asleep(session)
                  ? {
                      name: 'Wake it now',
                      sub: ` — snoozed ${snoozeSay(session.snooze)}`,
                      fn: () => snoozeIt(session, { undo: true }, $('#shead')),
                    }
                  : {
                      name: 'Snooze it…',
                      sub: ' — till a time, or till something happens',
                      hint: '⌥⌘S',
                      fn: () => setTimeout(() => snoozeMenu(session), 0),
                    },
              ]),
          // what was the pointer's alone (2026-10-12): a rename, a PR taken off, a tab moved across, a colour let go
          { name: 'Rename it', sub: of, fn: () => editTitle(session) },
          // its icon and colour (2026-12-11, round XXXIV): the popover under the header's mark, at its search or its
          // colours
          {
            name: iconOf(session) ? `Icon… ${iconOf(session)}` : 'Icon…',
            sub: of,
            fn: () => setTimeout(() => lookOpen(session, lookAt()), 0),
          },
          { name: 'Colour…', sub: of, fn: () => setTimeout(() => lookOpen(session, lookAt(), 'colour'), 0) },
          ...(iconOf(session) ? [{ name: 'No icon', sub: of, fn: () => setChatLook(session.id, { icon: '' }) }] : []),
          ...(lookOf(session, 'color')
            ? [{ name: 'Let go of its own colour', sub: of, fn: () => setChatLook(session.id, { color: null }) }]
            : []),
          ...(!foldFromWhy(session)
            ? [{ name: 'Fold it into another chat…', sub: of, fn: () => foldPick(session, 'launch'), stay: true }]
            : []), // 2026-10-31
          ...(session.file
            ? [{ name: 'Branch it — a copy in a drawer of its own', sub: of, fn: () => branchChat(session) }]
            : []),
          ...(session.prs || []).filter(shownHere).map(pr => ({
            name: `Take ${pr.label.replace(/^.*?#/, '#')} off it`,
            sub: ` — ${pr.title || pr.label}`,
            fn: () => unlinkUrl(session, pr.url),
          })),
          ...tabActions(session, of), // the tab's menu (2026-12-14): its right-click's and its pane's control's rows
          ...(session.cwd && ownColor(session.cwd)
            ? [
                {
                  name: 'Let go of its project’s colour',
                  sub: ` — ${session.project}`,
                  fn: () => clearColor(colorKey(session.cwd)),
                },
              ]
            : []),
          ...(session.cwd
            ? [
                {
                  name: 'Copy its folder’s path',
                  sub: ` — ${homePath(session.cwd)}`,
                  fn: () =>
                    navigator.clipboard?.writeText(session.cwd).then(
                      () => note($('#shead'), 'Path copied'),
                      () => {},
                    ),
                },
              ]
            : []),
          ...fill('chat:rows', session, 'launcher')
            .filter(row => !row.hr && !row.off)
            .map(row => ({ name: row.t, sub: row.sub ? ` — ${row.sub}` : '', fn: row.fn })),
        ]),
    ...settingPanes(),
  ].map(action => ({ kind: 'action', id: `ac:${action.name}`, ...action }));
};

const LAUNCH_MENU = () => {
  const yours = allPrs().filter(needsYou).length; // each PR once, its home's
  const asks = askingNow().length;

  return [
    // the status bar's list of the chats asking (2026-12-14), while one asks
    ...(asks
      ? [
          {
            name: 'Asking you',
            hint: `${asks}, longest wait first`,
            icon: ICON.ask,
            go: () => pickOpen('asking', { back: 'launch' }),
          },
        ]
      : []),
    { name: 'Find', hint: '⌥⌘K', icon: ICON.find, go: () => pickOpen('chat', { back: 'launch' }) },
    { name: 'Find what was said', hint: '⇧⌘F', icon: ICON.find, go: () => everyOpen(), leaf: true },
    { name: 'Projects', hint: '⌥⌘P', icon: ICON.folder, go: () => pickOpen('project', { back: 'launch' }) },
    { name: 'New chat', hint: '⌥⌘N', icon: '＋', go: () => pickOpen('new', { back: 'launch' }) },
    {
      name: 'The chats’ PRs',
      hint: yours ? `${yours} need${yours === 1 ? 's' : ''} you` : 'every chat’s',
      icon: ICON.pr,
      go: () => pickOpen('prs', { back: 'launch' }),
    },
    {
      name: 'Switches',
      hint: 'every one of the settings',
      icon: '⏻',
      go: () => pickOpen('toggle', { back: 'launch' }),
    },
    { name: 'Settings', hint: '⌘,', icon: ICON.cog, go: () => settingsOpen(true), leaf: true },
    { name: 'Keys', hint: '?', icon: ICON.key, go: keysOpen, leaf: true },
    { name: 'Tour', hint: 'the main parts', icon: '⇢', go: tourStart, leaf: true },
    { name: 'What’s new', hint: NEWS.name, icon: '✦', go: () => newsOpen(0), leaf: true },
    { name: 'Release notes', hint: 'the newest', icon: '✦', go: relNotesOpen, leaf: true },
    { name: 'Home', hint: '⌥⌘0', icon: '⌂', go: hotHome, leaf: true },
    { name: 'PRs — what waits on you', hint: '⌥⌘Y', icon: ICON.pr, go: prsToggle, leaf: true },
    ...(trialOn('space') ? [{ name: 'Space', hint: '⌥⌘X', icon: '◎', go: spToggle, leaf: true }] : []),
    { name: 'Skills', hint: '⌥⌘A', icon: ICON.book, go: skillsToggle, leaf: true },
    { name: 'Keeps going', hint: '⌥⌘Z', icon: '↻', go: hotKeeps, leaf: true },
    ...PLACES.filter(spec => spec.launcher).map(spec => ({
      name: spec.title,
      hint: 'a plugin’s',
      icon: '◇',
      go: () => placePress(spec, 'launcher'),
      leaf: true,
    })),
    { name: 'About peixAIrada', icon: '·', go: aboutOpen, leaf: true },
  ].map(item => ({ kind: 'menu', id: `mn:${item.name}`, ...item }));
};

/** Every chat's PRs, one row each — the most recent chat to mention it is where it opens. */
function allPrs() {
  const seen = new Map();

  for (const session of [...state.sessions.values()].filter(visible).sort(byWord)) {
    for (const pr of session.prs || []) {
      if (!seen.has(pr.url) || pr.home) seen.set(pr.url, { ...pr, chatId: session.id, chat: session.title }); // its home's, over the first to name it
    }
  }

  return [...seen.values()];
}

function allTickets() {
  const seen = new Map();

  for (const session of [...state.sessions.values()].filter(visible).sort(byWord)) {
    for (const ticket of session.tickets || []) {
      if (!seen.has(ticket.key)) seen.set(ticket.key, { ...ticket, chatId: session.id, chat: session.title });
    }
  }

  return [...seen.values()];
}

/** A new tab's address, typed into (⌘T on a page): an address as given, a bare host over https (localhost and the loopback over http), and
 *  anything else a search — a browser's address bar. */
function typedPage(raw) {
  const url = typedUrl(raw);

  return url ? { kind: 'url', id: 'url:typed', url, name: `Open ${bareUrl(url)}` } : searchPage(raw);
}

/** The address a text is, or null when it is none. */
const typedUrl = raw =>
  /^[a-z][\w+.-]*:\/\//i.test(raw)
    ? raw
    : /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?([/?#]\S*)?$/i.test(raw)
      ? `http://${raw}`
      : /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/.test(raw)
        ? `https://${raw}`
        : null;

const searchPage = raw => ({
  kind: 'url',
  id: 'url:search',
  url: `https://www.google.com/search?q=${encodeURIComponent(raw)}`,
  name: `Search the web for “${raw}”`,
});

/** The open chat's own pages that are not on a tab of it: its PRs, its tickets, its repository on GitHub. */
function chatPages(session) {
  if (!session) return [];

  const open = url => !!pageTab(session, url);
  const repo = session.cwd && state.repos[session.cwd]; // on a tab: a tab still at it

  return [
    ...(session.prs || []).filter(pr => !open(pr.url)).map(pr => ({ kind: 'pr', id: `pr:${pr.url}`, pr })),
    ...(session.tickets || [])
      .filter(ticket => ticket.url && !open(ticket.url))
      .map(ticket => ({ kind: 'ticket', id: `tk:${ticket.key}`, t: ticket })),
    ...(repo && !open(repo)
      ? [
          {
            kind: 'url',
            id: `url:${repo}`,
            url: repo,
            name: `${bareUrl(repo).replace(/^github\.com\//, '')} on GitHub`,
          },
        ]
      : []),
  ];
}

const LAUNCH_SECTIONS = {
  chat: 'Chats',
  project: 'Projects',
  pr: 'Pull requests',
  ticket: 'Tickets',
  skill: 'Skills',
  action: 'Actions',
  toggle: 'Switches',
  tab: 'Open tabs',
  file: 'Files',
  url: 'Pages',
  menu: '',
};

const launchSec = item => item?.sec ?? LAUNCH_SECTIONS[item?.kind];

/** The launcher's rows for a query (none: the menu): each section's best matches, best first, at most six — all of
 *  them under a prefix. */
function launchRows(raw) {
  const pre = /^\/[^\s/]+\//.test(raw) ? '' : /^[>#@!/]/.exec(raw)?.[0] || ''; // a path from the root is no skill's /
  const query = raw.slice(pre.length).trim().toLowerCase();

  if (!raw.trim()) return LAUNCH_MENU();
  const thread = slackAsked(raw);

  // a Slack thread's link: its chats alone, those its transcript names after those that say so (namedAsk)
  if (thread) {
    const known = slackChats(thread);

    const named = (pick.named?.ids || [])
      .map(id => state.sessions.get(id))
      .filter(chat => chat && !known.includes(chat));

    return [...known, ...named.sort(byWord)].map(session => ({
      kind: 'chat',
      id: session.id,
      s: session,
      why: slackWhy(session, thread) || '<span class="cur ids">named in its transcript</span>',
    }));
  }

  const best = (items, fields) => {
    const hits = [];

    items.forEach((item, index) => {
      const match = query ? fuzzy(fields(item), query) : { score: 0 };

      if (match) hits.push([match.score, index, item]);
    });

    return hits
      .sort((left, right) => right[0] - left[0] || left[1] - right[1])
      .map(hit => hit[2])
      .slice(0, pre ? 400 : 6);
  };

  const want = kind =>
    !pre ||
    { '>': ['action', 'toggle'], '#': ['pr'], '@': ['project'], '!': ['ticket'], '/': ['skill'] }[pre].includes(kind);

  const chats = !want('chat')
    ? []
    : best(
        [...state.sessions.values()]
          .filter(visible)
          .sort((left, right) => RANK[rankOf(left)] - RANK[rankOf(right)] || byWord(left, right)),
        chatFields,
      ).map(session => ({ kind: 'chat', id: session.id, s: session }));

  const projects = !want('project')
    ? []
    : best(projectList(), project => [project.name]).map(project => ({
        kind: 'project',
        id: `pj:${project.key}`,
        p: project,
      }));

  const prs = !want('pr')
    ? []
    : best(allPrs(), pr => [pr.label, pr.title || '', pr.chat || '']).map(pr => ({
        kind: 'pr',
        id: `pr:${pr.url}`,
        pr,
      }));

  const tickets = !want('ticket')
    ? []
    : best(allTickets(), ticket => [ticket.key, ticket.summary || '', ticket.chat || '']).map(ticket => ({
        kind: 'ticket',
        id: `tk:${ticket.key}`,
        t: ticket,
      }));

  const skills = !want('skill')
    ? []
    : best(skFindable(), skFields).map(skill => ({ kind: 'skill', id: `sk:${skill.id}`, k: skill }));

  const agents =
    !want('action') || !query ? [] : best(agentActs(), action => [agentShort(action.agent.name), action.agent.name]); // by an agent's name (2026-11-06)

  const actions = !want('action') ? [] : best(actionRows(), action => launchFields(action, query));

  const toggles = !want('toggle') ? [] : best(toggleRows(), toggle => launchFields(toggle, query));

  const words = foldText(query).split(/\s+/);
  const whole = row => [row?.name, row?.also].some(name => name && foldText(name) === foldText(query));

  /** What a section leads by with no prefix (2026-12-31), its best row being what ⏎ takes: an action or a switch typed by
   *  its whole name, then each word as it is typed, then letters scattered. */
  const worth = (rows, fields) =>
    !rows.length || pre
      ? 0
      : ['action', 'toggle'].includes(rows[0].kind) && whole(rows[0])
        ? 2
        : +words.every(word => fields(rows[0]).some(field => field && foldText(field).includes(word)));

  const launch = row => launchFields(row, query);
  const does = [actions, toggles];

  if (whole(toggles[0]) && !whole(actions[0])) does.reverse(); // so does a switch over an action with its letters alone

  const known = [
    { rows: chats, worth: worth(chats, row => chatFields(row.s)) },
    { rows: projects, worth: worth(projects, row => [row.p.name]) },
    { rows: skills, worth: worth(skills, row => skFields(row.k)) },
    { rows: prs, worth: worth(prs, row => [row.pr.label, row.pr.title, row.pr.chat]) },
    { rows: tickets, worth: worth(tickets, row => [row.t.key, row.t.summary, row.t.chat]) },
    { rows: agents, worth: worth(agents, row => [row.agent.name]) },
    ...does.map(rows => ({ rows, worth: worth(rows, launch) })),
  ]
    .sort((left, right) => right.worth - left.worth)
    .flatMap(section => section.rows);

  if (pre && !'#!'.includes(pre)) return known;

  // what the text itself is over the sections, what it names beside the chat under them, the web last (open-box.js)
  const rows = openRows(state.sessions.get(state.current), pre === '!' ? query.toUpperCase() : raw, 'launch').filter(
    row => row.tier !== 'found' || !['pr', 'ticket'].includes(row.kind),
  );

  const exact = rows
    .filter(row => row.tier === 'exact' && (!pre || /^(?:pr|tk):/.test(row.id)))
    .map(row => ({ ...row, sec: 'Open' }));

  const ids = new Set(exact.map(row => row.id));
  const rest = known.filter(row => !ids.has(row.id));

  if (pre) return [...exact, ...rest];
  const found = rows.filter(row => row.tier === 'found').map(row => (row.at ? { ...row, sec: 'Downloads' } : row));
  const secs = [...new Set(found.map(launchSec))];

  return [
    ...exact,
    ...rest,
    ...secs.flatMap(sec => found.filter(row => launchSec(row) === sec)),
    ...rows.filter(row => row.tier === 'web').map(row => ({ ...row, sec: 'The web' })),
  ];
}

const swHtml = on => `<span class="lsw${on ? ' on' : ''}"><i></i></span>`;

/** One launcher row; a section's first carries its head — the launcher's, not a new tab's list of pages. */
function launchRow(item, index, sel, mark, heads = pick.mode === 'launch') {
  const head =
    heads && launchSec(item) && launchSec(pick.list[index - 1]) !== launchSec(item)
      ? `<div class="pkhd">${launchSec(item)}</div>`
      : '';

  const row = (cls, glyph, label, num, tail, style = '') =>
    `${head}<div class="pkrow lx ${cls}${sel(index)}" data-i="${index}"${style}><span class="g">${glyph}</span><span class="n">${label}</span><span class="num">${num}</span><span class="t">${tail}</span></div>`;

  if (item.kind === 'chat') {
    const session = item.s;

    return row(
      'chat',
      '<span class="sq"></span>',
      `${chatIcon(session)}${ticks(mark(session.title))}${session.id === state.current ? '<span class="cur">current</span>' : ''}${item.asks ? `<span class="cur">${esc(askWords(session))}</span>` : ''}${item.why || ''}`,
      projSaid(session) ? `${projIcon(session.project)}${mark(session.project)}` : '',
      item.asks // the asking list's (2026-12-14): how long it has waited
        ? `<span class="st" data-state="asking" data-at="${esc(new Date(askedAt(session)).toISOString())}"></span>`
        : `<span class="st" data-state="${chatState(session)}">${chatState(session)}</span>`,
      ` style="${repoStyle(chatColor(session))}" title="${esc(session.cwd || '')}"`,
    );
  }

  if (item.kind === 'project') {
    return row(
      'project',
      '<span class="sq"></span>',
      `${projIcon(item.p.name)}${mark(item.p.name)}${item.p.pinned ? '<span class="cur">pinned</span>' : ''}${item.p.key === prefs.project ? '<span class="cur">current</span>' : ''}`,
      '',
      '',
      ` style="${repoStyle(projColor(item.p))}"`,
    );
  }

  if (item.kind === 'pr') {
    const pr = item.pr;

    return row(
      'pr',
      `<span class="lpr" data-state="${esc(pr.state || '')}">${esc(pr.label.replace(/^.*?#/, '#'))}</span>`,
      `${pr.title ? mark(pr.title) : esc(pr.label)}<span class="cur">${esc(pr.label.replace(/#\d+$/, ''))}</span>`,
      needsYou(pr) ? stepTag(stepK(pr)) : esc(pr.chat || ''),
      `<span class="st">${esc((pr.state || '').toLowerCase())}</span>${pr.refs ? `<button type="button" class="pkchat" data-url="${esc(pr.url)}" data-chat="${esc(pr.chatId)}" title="A new chat on its branch — in the folder that has it out, else a worktree of its own · ⌥⏎">Chat</button>` : ''}`,
      ` title="${esc(pr.url)}"`,
    );
  }

  if (item.kind === 'ticket') {
    const ticket = item.t;

    return row(
      'ticket',
      `<span class="ltk" data-cat="${esc(ticket.cat)}">${esc(ticket.key)}</span>`,
      mark(ticket.summary || ticket.key),
      esc(ticket.chat || ''),
      `<span class="st">${esc((ticket.status || '').toLowerCase())}</span>`,
      ` title="${esc(ticket.url)}"`,
    );
  }

  if (item.kind === 'skill') {
    const skill = item.k;

    return row(
      'skill',
      ICON.book,
      `${mark(skill.call)}${skill.description ? `<span class="cur">${mark(skill.description)}</span>` : ''}`,
      esc(skWhere(skill)),
      '',
      ` title="${esc(skill.description || skill.call)}"`,
    );
  }

  if (item.kind === 'action') {
    return row(
      'action',
      '<span class="ac">&gt;</span>',
      `${mark(item.name)}${item.sub ? `<span class="cur">${esc(item.sub)}</span>` : ''}`,
      item.hint ? `<kbd>${esc(item.hint)}</kbd>` : '',
      '',
    );
  }

  if (item.kind === 'toggle') {
    return row(
      `toggle${item.why ? ' off' : ''}`,
      '<span class="ac">⏻</span>',
      `${mark(item.name)}${item.why ? `<span class="cur"> — ${esc(item.why)}</span>` : ''}`,
      item.hint ? esc(item.hint) : '',
      swHtml(item.on()),
      item.say ? ` title="${esc(item.say)}"` : '',
    );
  }

  if (item.kind === 'url') {
    return row(
      'url',
      item.icon || ICON.globe,
      /^url:(?:typed|search|port)$/.test(item.id) ? esc(item.name) : mark(item.name),
      esc(item.tail || ''),
      '',
      ` title="${esc(item.url)}"`,
    );
  } // a new tab's: a page

  if (item.kind === 'tab') {
    return row('tab', boxGlyph(item), mark(item.name), 'open tab', '', ` title="${esc(item.url || item.name)}"`);
  }

  if (item.kind === 'file') {
    const more = [item.line && `line ${item.line}`, item.ref && 'on a branch'].filter(Boolean).join(' · ');

    return row(
      'file',
      boxGlyph(item),
      `${mark(item.name)}${more ? `<span class="cur">${more}</span>` : ''}`,
      item.sec === 'Downloads' ? '' : `<bdi>${esc(item.dir)}</bdi>`,
      item.at ? `<span data-at="${esc(new Date(item.at).toISOString())}"></span>` : '',
      ` title="${esc(`${homePath(item.path)}${heads ? `\n${linkWays('', true)}` : ''}`)}"`,
    );
  }

  return row(
    'menu',
    item.icon || '',
    mark(item.name),
    item.hint ? `<kbd>${esc(item.hint)}</kbd>` : '',
    item.leaf ? '' : '›',
  ); // a menu row
}

function launchChoose(item, way = 'beside') {
  const dlg = $('#pick');

  if (!item) return dlg.close();

  if (item.kind === 'toggle') {
    return void Promise.resolve(item.flip()).finally(() => {
      if (dlg.open) pickRender(true);
    });
  }

  if (item.kind === 'menu') {
    if (item.leaf) dlg.close();
    return item.go();
  }

  if (item.kind === 'action' && item.stay) return item.fn();
  dlg.close();
  if (item.kind === 'chat') return openSession(item.id, { locate: true });
  if (item.kind === 'project') return selectProject(item.p.key);
  if (item.kind === 'skill') return skillsAt(item.k.id);

  if (item.here || ['url', 'tab', 'file'].includes(item.kind)) {
    return openRow(state.sessions.get(state.current), item, way);
  }

  // the page once its chat is in, and only if that chat is still the one open (2026-10-14): a late answer opened it
  // over whichever chat was open by then
  if (item.kind === 'pr') {
    return openSession(item.pr.chatId, { locate: true }).then(() => {
      if (state.current === item.pr.chatId) showPr(item.pr.url);
    });
  }

  if (item.kind === 'ticket') {
    return openSession(item.t.chatId, { locate: true }).then(() => {
      if (state.current === item.t.chatId) openExternal(item.t.url, { s: state.sessions.get(item.t.chatId) });
    });
  }

  if (item.kind === 'action') return item.fn();
}

// ?: the sheet of every key — Omarchy's Super+K — from anywhere but a box or a terminal, or the launcher's Keys. The
// settings' Keys pane is its source, so the list is kept in one place; the box narrows it.
// Every key in one table (2026-10-12; typed by hand into the Keys pane before, beside HOTKEYS and Keys.swift's
// boardKeys): [what you press, its group, what it does in a line, the rest for its tooltip, the codes it is in
// HOTKEYS (alt:) or CMDKEYS (cmd:)]. The Keys pane and the ? sheet are drawn from it, grouped, and `npm run check`
// holds HOTKEYS, CMDKEYS and the app's forwarder to it (scripts/check-page.mjs). A row with an id is one the setup
// rewrites (⌥⌘O's project, ⌥⌘N's folders).
// A table, a row a line: left as written (2026-11-25)
// prettier-ignore
const KEYS = [
  ['⌥⌘K', 'Go to', 'find — a chat in any project, fuzzy: <em>chk rtr</em> finds <em>checkout retry</em>', 'asking, clauding or ready, in the list\'s order · typed, done chats too · a PR\'s number, its link or a ticket\'s key finds the chat that has it, a PR\'s link or a ticket\'s key every chat whose transcript names it · / (or the box\'s Skills, or ⇥) a skill or agent instead', ['alt:KeyK']],
  ['⌥⌘L', 'Go to', 'anything — chats, projects, files, PRs, tickets, ports, actions and switches', 'a path, or a file of the repo by its name · #13, shop#13 · KEY-123 · 3000 · an open tab · the newest in Downloads · the web last · > actions and switches, # PRs, @ projects, ! tickets, / skills · empty, a menu: → into a row, ← back', ['alt:KeyL']],
  ['⌥⌘P', 'Go to', 'a project — or a click on the project\'s chip in the list\'s bar', 'pressed twice: every project, and from there back · ✎ edits a named one, ＋ makes one', ['alt:KeyP']],
  ['⌥⌘N', 'Go to', 'a new chat — the project in view first', 'or one in no folder (the first row), a project, a folder of your repos, or ＋ clone one · then its open chats or ＋ a new one — in the folder, or (←→) in a new worktree on a branch of its own · @ or ＋’s chip: an agent to run it (claude --agent) · ✕ takes a row off the board', ['alt:KeyN'], 'newKey'],
  ['⌥⌘O', 'Go to', 'a new chat in the setup\'s quick project', 'its environments first, when its Taskfile has some', ['alt:KeyO'], 'quickKey'],
  ['⌥⌘↑↓', 'Go to', 'the chat above / below in the list', 'in a chat with panes cut by ⌘D, ⇧⌘D or Auto-tiling, while it has them: the pane above / below', ['alt:ArrowUp', 'alt:ArrowDown']],
  ['⌥⌘U', 'Go to', 'the pinned only, and every chat again', 'the list is the pinned alone, in your order, as the list bar\'s pin and count · drag them, ⌥⌘⇧↑↓ or Clear done there · the list bar\'s Filter has it too', ['alt:KeyU']],
  ['⌥⌘X', 'Go to', 'Space: the board\'s other layout, every chat as a node of its agents', 'experimental · in the chat list\'s place, the chats by state, each with a pod per agent type · a click opens the chat on its right, every key as ever, its × or ⌘W closes it · ⌘+ ⌘− zoom the nodes · its agents as lanes under them · again, or ⌥⌘B, back to the list · the rail\'s switch over the list\'s, and Settings › Space\'s, too', ['alt:KeyX']],
  ['⌥⌘A', 'Go to', 'Skills: every skill your chats can reach', 'in the chat list\'s place, by where each lives — this project, yours, claude.ai\'s, a Claude Code plugin\'s, Claude Code\'s own —, the project in view\'s · a skill\'s page in the chat\'s: its SKILL.md, files, the chats that used it, whether Claude picks it, its state here · ⌘F finds one, ↑↓ walk them · Cost, what the listing costs · Gallery, the marketplaces\' plugins · ＋, a new one: described, from a chat or blank · the Agents tab, the same for custom agents · again or esc, back to the chat', ['alt:KeyA']],
  ['⌥⌘Z', 'Go to', 'the chats that keep going, and every chat again', 'the list is those alone, of every project: what each keeps at, what wakes it next, what it did last · Stop is at a chat\'s foot, or say it there · the list bar\'s Filter has it too · what runs on a clock is in Settings › Loops', ['alt:KeyZ']],
  ['⌥⌘Y', 'Go to', 'PRs: every PR on GitHub that waits on you, by what to do', 'over the whole window — Reply, Fix, Review, Merge —, then theirs and your teams\' · ↑↓ move, ⏎ the main thing, E not now, / find · esc or again, back to where you were', ['alt:KeyY']],
  ['⌥⌘0', 'Go to', 'home — what wants you, and why', 'no chat open · a row opens its chat', ['alt:Digit0']],
  ['⌥⌘M', 'Go to', 'lunch — today\'s menus, on a chalkboard', 'the places you go, read each morning · Going and In 15 min at lunch time · again closes it · Settings › Lunch sets it up', ['alt:KeyM']],
  ['⌘F', 'Go to', 'find in what you last clicked or typed in', 'the open chat, a terminal, its changes or timeline, the list, PRs, Loops: the box sits where it searches · ⏎ steps to the next match, ⇧⏎ back; a chat and a terminal are read from the end, so the next one is older · capitals and accents don\'t count · esc closes it · a chat Claude runs in here turns to its transcript meanwhile, Claude working on · in a browser a second ⌘F is the browser\'s own', ['cmd:KeyF']],
  ['⇧⌘F', 'Go to', 'find what was said in every chat', 'yours or Claude\'s words, done chats too, in the chat list\'s place · by who, by when, the project in view alone · a match opens its chat at that message, the matches staying · it takes the word ⌘F\'s box has · Settings › General turns its index off', ['cmdshift:KeyF']],
  ['⌘G ⇧⌘G', 'Go to', 'the next match, the one before', 'with the box open or closed — closed, it opens on the last word and leaves the keys where they are', ['cmd:KeyG', 'cmdshift:KeyG']],
  ['?', 'Go to', 'this list, on a sheet of its own', 'outside a box or a terminal', []],
  ['⌥⌘C', 'This chat', 'its Claude, in its drawer', 'starts it, or takes over one running elsewhere · again from it: its pane fills the column, and back', ['alt:KeyC']],
  ['⌘T', 'This chat', 'a new tab — another shell, or from a web page or a file a blank one', 'from claude\'s drawer, a shell, the transcript or the changes, a shell in its folder · from a GitHub page, a file or VS Code Web, a blank tab with the keys in its address — an address, a file, a PR, a port, as ⌥⌘L takes them, or words to search · it opens beside the chat', ['cmd:KeyT']],
  ['⌘L', 'This chat', 'the address of the page in front, to type another', 'as in Safari: ⏎ goes there on the same tab, esc puts it back · in the app; VS Code Web keeps its own ⌘L', ['cmd:KeyL']],
  ['⇧⌘T', 'This chat', 'the tab you closed last, back where it was', 'as a browser\'s: again, the one before it · in its pane and its place, a page at the address it stood at · a shell comes back only within ten seconds of its close · a tab\'s strip and ＋\'s list have it too · in VS Code Web it is its own', ['cmdshift:KeyT']],
  ['⌥⌘⇧T', 'This chat', 'a new shell on a tab where the keys are', 'in the pane you are in, beside its tabs — never a new pane, never a split · ⌃⌘←→ go round them', ['shift:KeyT']],
  ['⌥⌘⏎', 'This chat', 'what you selected, or its last reply\'s query or command, taken where it runs', 'a command is typed in its zsh, not run, and a query opens where a plugin takes it, or is read there and answered under it when the button says so · of several, a short list · a selection counts in the transcript and in Claude\'s terminal, while it is lit · never sends a draft', ['alt:Enter']],
  ['⌥⌘⇧⏎', 'This chat', 'the answer under a query or a command, put away', 'the last one pressed, then the one before it', ['shift:Enter']],
  ['⌥⌘T', 'This chat', 'a shell in its folder, on a tab', 'shown if it has one — ⌘T opens another · again from it: its pane fills the column, and back', ['alt:KeyT']],
  ['⌥⌘E', 'This chat', 'its folder in the in-app editor, on a tab', 'VS Code Web, or vim in a terminal — Settings › General › In-app editor · again from it: its pane fills the column, and back', ['alt:KeyE']],
  ['⌥⌘V', 'This chat', 'its folder in the external editor, its own window', 'VS Code, or Zed — Settings › General › External editor · outside the board: ⌥⌘E is VS Code Web on a tab · with no chat open, the project in view when it is a folder', ['alt:KeyV']],
  ['⌥⌘G', 'This chat', 'its PR on GitHub, on a tab', 'the repo when it has none · a picker with several — from one of them, the next selected, and ⌥⌘G once more fills the column · a tab followed elsewhere leaves it a new one · again from its page: its pane fills the column, and back', ['alt:KeyG']],
  ['⌥⌘J', 'This chat', 'its timeline, on a tab — the chat and its PRs in one order', 'your prompts, each of Claude\'s turns as a line, the PRs\' events between them, a lane per PR · the Now bar says each one\'s round · a turn clicked shows it in the transcript · again from it: its pane fills the column, and back', ['alt:KeyJ']],
  ['⇧⌘A', 'This chat', 'its sub-agents, on a tab', 'every agent it has run: its team, then its rounds, the newest first, beside the one picked · or their reports, one after another · Tell it… and Stop type into its Claude, unsent · again from it: its pane fills the column, and back', ['cmdshift:KeyA']],
  ['⇧⌘C', 'This chat', 'what it changed, on a tab', 'its last turn\'s edits, the uncommitted tree or the branch against its base · Commit… and Push type into its shell · + on a line sends Claude a note · again from it: its pane fills the column, and back · ⌥⌘D too, once macOS\'s own shortcut for the Dock is off', ['cmdshift:KeyC', 'alt:KeyD']],
  ['⌥⌘I', 'This chat', 'pin it, or unpin it', 'its pin shows on its card · the list bar\'s pin or ⌥⌘U shows the pinned alone, in your order · a card\'s pin, its right-click and the header\'s ··· too', ['alt:KeyI']],
  ['⌥⌘⇧↑↓', 'This chat', 'its card a place up / down among the pinned', 'a card\'s right-click: to the top, to the bottom · or, the pinned alone, drag it between two of them · in a chat split by ⌘D, ⇧⌘D or Auto-tiling: the pane moved up / down', ['shift:ArrowUp', 'shift:ArrowDown']],
  ['⌥⌘S', 'This chat', 'snooze it — till a time, or till something happens', '1–9 pick · it waits in Snoozed, counted nowhere, and comes back at the top of its lane, marked back · a question from it or a word of yours wakes it · Settings › Chat list says when mornings start', ['alt:KeyS']],
  ['⌘W', 'This chat', 'close the tab the keys are in', 'the shell ends, a page goes, VS Code Web once no editor is open in it (its ⌘W closes them first) · on the chat\'s own tab, its pane closes — with one pane, the window\'s own key · a dialog up closes first, then PRs, Skills, Loops or a plugin\'s place', ['cmd:KeyW']],
  ['⌥⌘W', 'This chat', 'close the tab the keys are in, never more', 'as ⌘W, but on the chat\'s tab it says so, and never closes a pane or the window', ['alt:KeyW']],
  ['⌘1 ⌘2', 'Layout', 'the left pane, the right one', '⌘2 splits the chat side by side the first time; stacked, either turns it back · the digit is the pane, the modifier the layout · the header\'s layout control has them too · in PRs, the PR and its chat\'s Claude beside it', ['cmd:Digit1', 'cmd:Digit2']],
  ['⌥⌘1 ⌥⌘2', 'Layout', 'the top pane, the bottom one', '⌥⌘2 splits the chat stacked the first time; side by side, either turns it', ['alt:Digit1', 'alt:Digit2']],
  ['⌥⌘←→', 'Layout', 'the tab to the left / right', 'across the panes\' strips · drag a tab onto another pane to move it there · in a chat split by ⌘D, ⇧⌘D or Auto-tiling: past its strip\'s end, the pane that way by where it stands, at its first / last tab', ['alt:ArrowLeft', 'alt:ArrowRight']],
  ['⌥⌘⇧←→', 'Layout', 'the pane the keys are in moved left / right', 'in a chat split by ⌘D, ⇧⌘D or Settings › Terminal › Auto-tiling · the rest close over the room it left · two side by side trade places · ↑↓ the same up and down', ['shift:ArrowLeft', 'shift:ArrowRight']],
  ['⌘D ⇧⌘D', 'Layout', 'split: a new zsh in a pane beside the one the keys are in, or below it', 'as iTerm, Auto-tiling on or off · ⌘D side by side, ⇧⌘D stacked, whatever its shape · the pane keys work in the chat while it has those panes · in VS Code Web they are its own', ['cmd:KeyD', 'cmdshift:KeyD']],
  ['⌥⌘⇧ + drag', 'Layout', 'a whole pane moved by the mouse', 'in a chat split by ⌘D, ⇧⌘D or Auto-tiling: held, the pointer the move cursor (four arrows) · press anywhere on a pane and drag — onto another\'s middle or tabs its tabs join them, onto its outer quarter it goes to that side · its strip\'s grip does the same with no key held, in any split', []],
  ['⌃⌥⌘T', 'Layout', 'the tab in front out into a pane of its own', 'with ⌘D, ⇧⌘D or Auto-tiling about: split from its pane along the longer side, as a new terminal is — a zsh, a page, the chat · ⌥⌘⇧T the other way, a zsh onto this pane', ['ctrlalt:KeyT']],
  ['⌃⌘←→', 'Layout', 'the tab to the left / right in this pane', 'its own strip alone, round from the end to the start · drag a tab onto another to move it there', ['ctrl:ArrowLeft', 'ctrl:ArrowRight']],
  ['⌘0', 'Layout', 'only this pane — the rest close', 'with one pane, the chat\'s size back to normal', ['cmd:Digit0']],
  ['⇧⌘⏎', 'Layout', 'the pane the keys are in fills the column, and back', 'as iTerm\'s Maximize Active Pane: the rest kept behind it, the list where it is · again, all back · a strip\'s fill button too; filled, its strip says 1 of N · Show all · in a drawer it is never a ⏎ · a text box keeps it, as does VS Code Web', ['cmdshift:Enter']],
  ['⌥⌘B', 'Layout', 'hide the chat list, and show it again', 'the chat takes the whole width · the rail\'s list switch too', ['alt:KeyB']],
  ['⌥⌘F', 'Layout', 'the open chat\'s properties, shown or hidden', 'the switch at the header\'s right end too, over the column · in a window too narrow for it, laid over the chat till a click elsewhere', ['alt:KeyF']],
  ['⌃⌘F', 'Layout', 'full screen, in the app — up to the notch, or in a Space of its own', 'Settings › General picks which · the green button too · up to the notch, ⌥-click zooms, and the lights come down with the menu bar after a hold at the top edge · remembered across launches', []],
  ['⌥⌘R', 'Look', 'reload the board', 'the chat you are on kept · ⇧⌘R restarts the server too, in the app · ⌘R is a web page\'s own', ['alt:KeyR']],
  ['⌘,', 'Look', 'the settings', 'the rail\'s cog too', ['cmd:Comma']],
  ['⌘+ ⌘−', 'In the drawer', 'the chat\'s and the drawer\'s size', '', []],
  ['⌘K', 'In the drawer', 'clear the drawer', 'on the server\'s copy of its screen too, so it stays clear', []],
  ['⇧⏎', 'In the drawer', 'a newline in the prompt', '', []],
  ['⌘← ⌘→', 'In the drawer', 'the line\'s start / end, as in iTerm', '⌥← ⌥→ a word · ⌘⌫ ⌘⌦ delete to the start / end · ⌥⌫ ⌥⌦ a word', []],
  ['⌃1 … ⌃9', 'In a plugin’s place', 'one of the choices in its row, by its place there', 'the row at the top of a place that has one: hold ⌃ and each says its number · the one pressed is yours in every place with that row · one that is only ever a visit has no key · macOS keeps ⌃ and a digit to itself where System Settings › Keyboard › Shortcuts › Mission Control has Switch to Desktop on', ['ctrlonly:Digit1', 'ctrlonly:Digit2', 'ctrlonly:Digit3', 'ctrlonly:Digit4', 'ctrlonly:Digit5', 'ctrlonly:Digit6', 'ctrlonly:Digit7', 'ctrlonly:Digit8', 'ctrlonly:Digit9']],
  ['esc', 'In a page', 'back to the chat from a page\'s tab', 'closes a picker or a popover first', []],
  ['⌘R', 'In a page', 'reload the page on the tab', 'VS Code Web hears its own ⌘R · ⌥⌘R reloads the board', []],
  ['⌘F · ⌘G', 'In a page', 'find on the page', 'the same box and the same word, with how many there are · ⏎ ⇧⏎ or ⌘G ⇧⌘G step the matches · esc closes it · VS Code Web has its own · in the app', []],
  ['pinch', 'In a page', 'zoom a page, as in Safari', 'its address sits in the strip: a click edits it, the copy button beside it copies it', []],
];

// …but a part's that is on trial and off (settings/trials.js): no key at all
const TRIAL_KEYS = { 'alt:KeyX': 'space', 'alt:KeyM': 'lunch' };
const keyOff = code => !!TRIAL_KEYS[code] && !trialOn(TRIAL_KEYS[code]);
const keysNow = () => KEYS.filter(([, , , , codes]) => ![codes].flat().some(keyOff));

const keysHtml = (rows, row) =>
  [...new Set(rows.map(entry => entry[1]))]
    .map(
      group =>
        `<span class="kh">${esc(group)}</span>${rows
          .filter(entry => entry[1] === group)
          .map(row)
          .join('')}`,
    )
    .join('');

// what the setup says of a key (⌥⌘O's project, ⌥⌘N's folders), by the row's id — renderSetup writes it
const keyNotes = {};

function keysOpen() {
  const dlg = $('#keysheet');

  if (dlg.open) return;
  if (inApp) post({ type: 'focus' });

  $('#ksbody').innerHTML = keysHtml(keysNow(), ([press, , does, more, , id]) => {
    const keyNote = keyNotes[id] || {};
    const tip = keyNote.title || more;

    return `<div class="kr"><kbd>${press}</kbd><span>${keyNote.html || does}${tip ? `<i>${esc(tip)}</i>` : ''}</span></div>`;
  }).replace(/<span class="kh">/g, '<span class="kh ksh">');

  $('#ksq').value = '';
  ksFilter();
  dlg.showModal();
  repostPane();
  $('#ksq').focus();
}

function ksFilter() {
  const words = $('#ksq').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0; // every word somewhere in the row: a sheet this long matches anything fuzzily

  let head = null;
  let any = false; // a group's head stands while any of its rows does (2026-10-12)

  for (const row of $('#ksbody').children) {
    if (row.classList.contains('ksh')) {
      if (head) head.hidden = !any;
      head = row;
      any = false;
      continue;
    }

    const text = row.textContent.toLowerCase();
    const on = words.every(word => text.includes(word));

    row.hidden = !on;
    shown += on;
    any ||= on;
  }

  if (head) head.hidden = !any;
  $('#ksnone').hidden = !!shown;
}

$('#ksq').addEventListener('input', ksFilter);

$('#keysheet').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});

document.addEventListener('keydown', event => {
  if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) {
    return;
  }

  if (/** @type {Element} */ (event.target).closest?.('input, textarea, select, [contenteditable], .tbody')) return;
  event.preventDefault();
  keysOpen();
});

// ⌥⌘ + a letter, from anywhere — the drawer included: capture phase, so its xterm never sees them; e.code,
// because with ⌥ held e.key is a symbol ('ø' for O) on a Mac. One letter per place the open chat lives: T a
// fresh zsh in its folder (the pane's zsh tab — a holder like claude's), E the editor — VS Code Web in the pane, the
// web button's route —, V the folder in VS Code's own window (2026-10-14), G the chat's PR on GitHub — straight to it
// with one, the picker with several — every time, a tab open or not, the one showing marked (2026-09-20); each PR is
// its own tab, so nothing reloads —, C the claude session: the >_ button's path (the drawer shown or started,
// arm-and-take-over included, so a chat live elsewhere takes two presses). W closes the tab the keys are in
// (hotCloseTab, 2026-09-28) — a half with one tab has no strip, so no ×. O is a new oracle chat, opening on its
// environments (hotOracle), P the project picker, K the chat picker (every ready or clauding chat, searched), N a new
// chat anywhere (the project, then the folder, then the environment
// when the folder's Taskfile launches claude); ↑ and ↓ open the chat above or below in the list; ← and → the tab to
// the left or right in the strip (chat | zsh | GitHub pages | VS Code, wrapping); 1 and 2 the halves of the chat
// column stood one over the other (2026-09-27) — ⌘1 / ⌘2 are the same halves side by side: the digit is the pane, the
// modifier the layout, and a key pressed on the other layout turns it (hotGroup). A modal up (the picker, the project
// editor) swallows them all. In the app the pane is a native view with its own web views, so a key pressed there
// never reaches this page: the shell forwards ⌥⌘ + these keys through peixKey (the same list, kept by hand there).
// ⌥⌘D is macOS's own at first, the Dock's: the changes' key is ⇧⌘C, and this one theirs where that is off (2026-12-31).
const HOTKEYS = {
  KeyM: lunchToggle,
  KeyJ: hotTimelineKey,
  KeyT: hotShellKey,
  KeyE: hotVsCodeKey,
  KeyV: hotEditorApp,
  KeyG: hotGhKey,
  KeyC: hotClaudeKey,
  KeyW: hotCloseTab,
  KeyR: hotReload,
  KeyO: hotOracle,
  KeyP: () => pickOpen('project'),
  KeyK: () => pickOpen('chat'),
  KeyN: () => pickOpen('new'),
  KeyB: toggleList,
  KeyF: hotProps,
  KeyL: () => pickOpen('launch'),
  KeyD: hotDiffKey,
  KeyX: spToggle,
  KeyA: skillsToggle,
  KeyZ: hotKeeps,
  KeyY: prsToggle,
  Digit0: hotHome,
  KeyI: hotPrio,
  KeyS: hotSnooze,
  KeyU: hotFocus,
  ArrowUp: () => (tileKeysOn() ? hotTileGo('ArrowUp') : hotMove(-1)),
  ArrowDown: () => (tileKeysOn() ? hotTileGo('ArrowDown') : hotMove(1)),
  ArrowLeft: () => (tileKeysOn() ? hotTileTab(-1) : hotTab(-1)),
  ArrowRight: () => (tileKeysOn() ? hotTileTab(1) : hotTab(1)),
  Digit1: () => hotGroup(0, true),
  Digit2: () => hotGroup(1, true),
  Enter: hotOffer,
};

// Plain ⌘ + a key, the board's own layout keys: ⌘1 / ⌘2 the halves. They are a separate map because the
// modifier is: ⌥⌘ is "this chat, over there", ⌘ alone is "this window, this shape". ⌘K is not here — the drawer
// takes it for the terminal's clear — and neither are ⌘+ and ⌘−, which are chatZoomKey's. ⌘0 is both: the other
// half goes and the one the keys are in becomes the column (2026-09-22), and with one half there is nothing to close,
// so it is still what it always was — the chat's size back to normal.
// ⌘T and ⌘W are the tabs' (2026-10-13), a browser's and iTerm's: a new one of the kind the keys are in, and that one closed.
const CMDKEYS = {
  Digit1: () => hotGroup(0),
  Digit2: () => hotGroup(1),
  Digit0: hotOnlyHalf,
  KeyT: hotNewTab,
  KeyW: hotClose,
  KeyD: () => hotSplitTile('row'),
  KeyF: hotFind,
  KeyG: () => hotFindStep(1),
  KeyL: hotAddress,
  Comma: settingsToggle,
};

// ⇧⌘ (2026-11-25): ⇧⌘D, ⌘D's other way — one over the other. ⇧⌘⏎ (2026-12-11), iTerm's too: the half or tile the
// keys are in fills the column, and back.
const CMDSHIFTKEYS = {
  KeyA: hotAgentsKey,
  KeyC: hotDiffKey,
  KeyD: () => hotSplitTile('col'),
  KeyF: () => everyOpen(),
  KeyG: () => hotFindStep(-1),
  KeyT: hotReopen,
  Enter: hotZoomPane,
};

// ⌥⌘⇧ (2026-11-24, round XXX's R3): the open chat's card a place up or down in Top priority — ⌥⌘↑↓ walk the cards.
// Tiled (2026-11-25, tileKeysOn): the tile the keys are in moved that way, ←→ too. ⌥⌘⇧T: a zsh on a tab in the half or
// tile the keys are in — never a new tile, never a split.
// ⌃⌘ (2026-11-25): the tabs of the half or tile the keys are in, its strip alone, round — ⌥⌘←→ go on into the next tile.
const CTRLKEYS = { ArrowLeft: () => hotStripTab(-1), ArrowRight: () => hotStripTab(1) };
// ⌃⌥⌘ (2026-11-25): ⌃⌥⌘T, the tab in front out into a tile of its own — with tiles about (tilesOn).
const CTRLALTKEYS = { KeyT: hotUntab };

// ⌃ alone (2026-12-22, API 9): the choices of the row in a plugin's open place, by their place in it (plugin/choices.js).
const CHOICEKEYS = {
  Digit1: () => hotChoice(0),
  Digit2: () => hotChoice(1),
  Digit3: () => hotChoice(2),
  Digit4: () => hotChoice(3),
  Digit5: () => hotChoice(4),
  Digit6: () => hotChoice(5),
  Digit7: () => hotChoice(6),
  Digit8: () => hotChoice(7),
  Digit9: () => hotChoice(8),
};

// The tiles' own keys are no keys while they have nothing to do (2026-11-25): ⌃⌥⌘T with no tiles about, ⌥⌘⇧←→ but
// tiled — the key goes on, to a page or the browser, and the app forwards none of them (`tiles`, Keys.swift's tileKeys).
// ⌘D ⇧⌘D are ever the board's (2026-12-10, iTerm's split), but in VS Code Web, whose own they stay (Keys.swift). ⌃ and a
// digit with no row to press, or no such choice in it, is whoever's has the keys.
const keyLive = (code, mods) =>
  mods === 'ctrlonly'
    ? !!choiceAt(Number(code.slice(-1)) - 1)
    : mods === 'ctrlalt'
      ? tilesOn(state.sessions.get(state.current))
      : mods === 'shift' && (code === 'ArrowLeft' || code === 'ArrowRight')
        ? tileKeysOn()
        : mods === 'altcmd'
          ? !keyOff(`alt:${code}`)
          : mods !== 'cmd' || code !== 'KeyL' || inApp; // a browser's ⌘L is its own

// …and the app's forwarder knows which (`tiles`, Keys.swift): `on` the chat's tiles about (tilesOn), `arrows` ⌥⌘⇧←→
// while they move a tile (2026-11-26: tileKeysOn — the column split too, else a pane page keeps them). Posted on a
// change of either, from applySplit — every change of split or chat goes through it — and the switch.
const postTiles = () => {
  const on = tilesOn(state.sessions.get(state.current));
  const arrows = tileKeysOn();

  if (!inApp || (postTiles.on === on && postTiles.arrows === arrows)) return;
  Object.assign(postTiles, { on, arrows });
  post({ type: 'tiles', on, arrows });
};

postTiles.on = null;
postTiles.arrows = null;

const SHIFTKEYS = {
  KeyT: hotTabHere,
  Enter: hotAnswerAway,
  ArrowUp: () => (tileKeysOn() ? hotTileMove('ArrowUp') : hotPrioMove(-1)),
  ArrowDown: () => (tileKeysOn() ? hotTileMove('ArrowDown') : hotPrioMove(1)),
  ArrowLeft: () => (tileKeysOn() ? hotTileMove('ArrowLeft') : false),
  ArrowRight: () => (tileKeysOn() ? hotTileMove('ArrowRight') : false),
};

// Every hotkey says whether it took the key, and ⌘W is the one that is asked: in the app it arrives as the
// Window menu's own ⌘W, which closes the window when the board has nothing to close instead (see Menus.swift).
// A dialog up swallows the rest, as it always did — but not ⌘W, which is how you close the dialog.
const KEYMAPS = {
  altcmd: HOTKEYS,
  cmd: CMDKEYS,
  cmdshift: CMDSHIFTKEYS,
  shift: SHIFTKEYS,
  ctrlcmd: CTRLKEYS,
  ctrlalt: CTRLALTKEYS,
  ctrlonly: CHOICEKEYS,
}; // by peixKey's mods

// With a place over the chat's column (PRs, Skills, Loops, a plugin's) the keys of the ? sheet's This chat and Layout
// would act on a chat nobody sees (2026-12-26: they started shells there, typed into them, unpinned it). One that opens
// something leaves the place first, then opens it; one that ends, types into, pins or lays out what is hidden only
// brings the chat back, and acts at the next press. Not held: ⌘W and ⌥⌘W, which close the place (closePlace), ⌥⌘V,
// which opens outside the board, the list's own ⌥⌘B, and in Loops, the list beside it, what is done to the chat's card.
const CHATS_KEYS = new Set(
  KEYS.filter(([, group]) => group === 'This chat' || group === 'Layout').flatMap(([, , , , codes]) => codes),
);

for (const own of ['cmd:KeyW', 'alt:KeyW', 'alt:KeyV', 'alt:KeyB']) CHATS_KEYS.delete(own);

const OPENS_IN_CHAT = new Set(
  'alt:KeyC alt:KeyT alt:KeyE alt:KeyG alt:KeyJ alt:KeyD cmdshift:KeyC cmdshift:KeyA cmd:KeyT cmdshift:KeyT shift:KeyT cmd:KeyD cmdshift:KeyD cmd:KeyL'.split(
    ' ',
  ),
);

const CARDS_KEYS = new Set(['alt:KeyI', 'alt:KeyS', 'shift:ArrowUp', 'shift:ArrowDown']);
let placeLeft = false; // the key at work left a place first: its tab was out of sight, so it is no second press of it

/** What a key is to the chat behind the open place: 'open', 'back' (the chat brought back, no more), or null; 'here'
 *  when the place shows that chat, and the key acts on it there. */
function overPlace(code, mods) {
  const spec = placeOpen('main');

  if (!spec || !openChat()) return null;
  const key = `${USE_MODS[mods] || mods}:${code}`;
  const moves = tileKeysOn(); // its arrows go by pane then, not by card
  const here = spec.chat?.seen() && key !== 'alt:KeyF'; // its properties have no room there

  if (OPENS_IN_CHAT.has(key)) return here ? 'here' : 'open';
  if (spec.beside && !prefs.listHidden && CARDS_KEYS.has(key) && !(moves && mods === 'shift')) return null;
  if (!CHATS_KEYS.has(key) && !(moves && (key === 'alt:ArrowUp' || key === 'alt:ArrowDown'))) return null;
  return here ? 'here' : 'back';
}

const runHotkey = (code, mods = 'altcmd') => {
  if (code === 'Escape') return hotEscape();
  const fn = KEYMAPS[mods]?.[code];

  if (!fn || !keyLive(code, mods)) return false;

  if (fn === hotClose && $('#ctxm').open) {
    $('#ctxm').close();
    return true;
  } // a menu goes before what it was opened from, the two below among them

  if ($('#hmenu').open) {
    $('#hmenu').close();
    if (fn === hotClose) return true;
  } // the header's menu is a dialog, but not one that should swallow a key — ⌘W's aside, which closes it alone, as any dialog

  if (headBox.open) {
    headBox.close();
    if (fn === hotClose) return true;
  } // …nor is the box under the header's mark (2026-12-28)

  if ($('#room').open) {
    $('#room').close();
    if (fn === hotClose) return true;
  } // …nor is the chat's panel (2026-10-17): a key is back to work

  if (code === 'KeyP' && mods === 'altcmd' && $('#pick').open && pick.mode === 'project') {
    projectAgain();
    return true;
  }

  if (fn === hotGhKey && $('#pick').open && pick.mode === 'pr' && pick.ctx.sid) {
    prPickAgain();
    return true;
  } // the PRs' picker from one of them: ⌥⌘G again is the column's

  if (
    fn !== hotClose &&
    !((fn === settingsToggle || fn === hotFind) && $('#settings').open) &&
    !(fn === lunchToggle && $('#lunchd').open) &&
    document.querySelector('dialog[open]')
  ) {
    return false;
  }

  if (placeOpen('main')?.hot?.(code, mods)) {
    used(`key:${mods}:${code}`, { place: 'key' });
    return true;
  }

  const over = overPlace(code, mods);

  if (over === 'here') placeOpen('main').chat.take();
  else if (over) placeShut(null, 'main');
  if (over === 'back') return true;

  uses.key = true; // what it opens is by a key: the shell's own press is no event here
  placeLeft = over === 'open';
  const took = fn() !== false;

  uses.key = placeLeft = false;
  if (took) used(`key:${mods}:${code}`, { place: 'key' });
  return took;
};

document.addEventListener(
  'keydown',
  event => {
    const alone = event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey; // ⌃ and nothing else

    const linux = onLinux && !alone ? linuxKey(event) : null;

    if (!alone && !linux && (!event.metaKey || (event.ctrlKey && event.shiftKey))) return;

    const mods = alone
      ? 'ctrlonly'
      : linux
        ? linux[0]
        : event.ctrlKey
          ? event.altKey
            ? 'ctrlalt'
            : 'ctrlcmd'
          : event.shiftKey
            ? event.altKey
              ? 'shift'
              : 'cmdshift'
            : event.altKey
              ? 'altcmd'
              : 'cmd';

    // ⌥ types a symbol of its own
    const code = linux ? linux[1] : mods === 'cmd' || mods === 'cmdshift' ? keyOf(event) : event.code;

    if (!KEYMAPS[mods][code] || !keyLive(code, mods)) return;
    const boxed = code === 'Enter' && boxKeeps(event.target);

    if (boxed && mods === 'cmdshift') return; // a box's own ⇧⌘⏎: the changes' note sent alone
    event.stopPropagation();
    if (boxed) return event.preventDefault(); // ⌥⌘⏎ never sends a draft: to the box it would be its ⌘⏎ or ⏎
    if (event.repeat && !code.startsWith('Arrow')) return event.preventDefault(); // a key held down is one press — the arrows walk on

    // ⌘W the board did not take — one half, on the chat's tab, nothing up — is left alone (2026-10-14): in the app the
    // web view hands an unprevented key equivalent on to the Window menu, whose Close asks again and closes the window
    // (closeHalfOrWindow); prevented, it was spent and the window stayed. ⌘F and ⌘G the same (2026-12-21): a page's
    // find in the app, the browser's own in a tab
    if (runHotkey(code, mods) !== false || mods !== 'cmd' || !['KeyW', 'KeyF', 'KeyG'].includes(code)) {
      event.preventDefault();
    }
  },
  true,
);

// A text box's ⏎ is its own, ⇧⌘ held or not — but a terminal's is never: xterm's box sends a ⏎ with ⌘ held (2026-12-11).
const boxKeeps = target =>
  !!target?.closest?.('input, textarea, select, [contenteditable]') && !target.closest('.xterm');

window.peixKey = runHotkey;

// …and tells the page whether the pane is up and where its edge is (points = this view's CSS px) — the board
// cannot see a native view over it, and window.peix reports it so the harness can.
window.peixPane = (visible, left) => {
  state.paneVisible = !!visible;
  state.paneLeft = Number(left) || 0;
};

// …and whether the window fills the screen (⌃⌘F in the app) and, on a screen with a camera housing, where that is —
// the strip's height and the x range the housing covers, in this page's px — or null on a screen without one (layoutNotch).
window.peixFill = (on, notch) => {
  const was = state.fill;
  const heard = state.fillHeard;

  state.fillHeard = true;
  state.fill = !!on;
  state.notch = on && notch && notch.top > 0 ? notch : null;
  layoutNotch();
  fitHeadPrs(); // renderHead's order: the chips fold for the new geometry
  if (on && !was && heard) fillHint();
  else if (!on) $('#fillHint')?.remove();
};

// ⌃⌘F's word on the way in (2026-10-13): the fill gone on while this page heard it off — ⌃⌘F, the green button, the
// fish's menu — never on a load or a launch that finds it on (the first word a page hears), and the first FILL_HINTS
// times in all (prefs.fillHints). Under the head row, centred on the housing; a status, so a reader says it too.
const FILL_HINTS = 3;
const FILL_HINT_MS = 3200;

function fillHint() {
  if ((prefs.fillHints || 0) >= FILL_HINTS) return;
  prefs.fillHints = (prefs.fillHints || 0) + 1;
  savePrefs();
  $('#fillHint')?.remove();

  const notch = state.notch;
  const head = $('#shead').getBoundingClientRect();
  const el = document.createElement('div');

  el.id = 'fillHint';
  el.setAttribute('role', 'status');
  el.innerHTML = `<b>Full screen</b>${notch ? ', up to the notch' : ''} · <kbd>⌃⌘F</kbd> leaves it, or the green light after a hold at the top edge`; // beside a housing too (2026-11-01)
  el.style.left = `${notch ? (notch.left + notch.right) / 2 : innerWidth / 2}px`;
  el.style.top = `${Math.round(Math.max(head.bottom, notch?.top || 0) + 10)}px`;
  document.body.append(el);

  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, FILL_HINT_MS);
}

// The timeline's word (2026-10-17): a chat with PRs opened while its timeline was never seen says it is there, under
// the head row — once a page load, TV_HINTS times in all, never again once the tab has shown (prefs.tvSeen).
const TV_HINTS = 3;
const TV_HINT_MS = 6000;

function tvHint(session) {
  if (
    prefs.tvSeen ||
    (prefs.tvHints || 0) >= TV_HINTS ||
    tvHint.done ||
    !(session.prs || []).length ||
    timelineOpen.has(session.id)
  ) {
    return;
  }

  tvHint.done = true;

  setTimeout(() => {
    if (state.current !== session.id || prefs.tvSeen || document.querySelector('dialog[open]')) {
      tvHint.done = false;
      return;
    }

    prefs.tvHints = (prefs.tvHints || 0) + 1;
    savePrefs();

    const head = $('#shead').getBoundingClientRect();
    const el = document.createElement('div');

    el.id = 'tvHint';
    el.setAttribute('role', 'status');
    el.innerHTML = `<b>New</b> · <kbd>⌥⌘J</kbd> shows this chat and its PRs in one order — or click a <b>your move</b>`;
    el.style.left = `${Math.round(head.left + head.width / 2)}px`;
    el.style.top = `${Math.round(head.bottom + 10)}px`;
    document.body.append(el);

    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
    }, TV_HINT_MS);
  }, 800);
}

const noChat = () => note($('#shead'), 'Open a chat first');

// A chat's own key pressed again from the tab it brings up, the keys in it (2026-10-13): that half fills the column,
// the other kept behind it, and again the two come back — a ⌘0 that undoes itself (toggleZoom). ⌥⌘C on a claude that
// runs here, ⌥⌘T on a zsh, ⌥⌘G on a page at the chat's PR (its repo with none: a page followed elsewhere is not what ⌥⌘G
// brings up), ⌥⌘E on the editor, ⇧⌘C on the changes; with one half, what it always did.
function zoomAgain(on) {
  if (placeLeft) return false;
  const session = state.sessions.get(state.current);

  return !!(session && on(tabOf(session), session) && toggleZoom(session));
}

function hotClaudeKey() {
  if (placeLeft) drawer.arm = null; // a take-over armed before the place covered it asks again, in sight
  return zoomAgain((tab, session) => tab === 'chat' && termLive(session)) || hotClaude();
}

function hotShellKey() {
  return zoomAgain((tab, session) => isShellTab(tab) && !isVimTab(session, tab)) || hotShell();
}

const ghPages = session =>
  session.prs?.length
    ? session.prs.map(pr => pr.url)
    : session.cwd && state.repos[session.cwd]
      ? [state.repos[session.cwd]]
      : []; // what ⌥⌘G opens

// With several PRs (2026-10-16), ⌥⌘G again from one of them is their picker, the next one selected — ⏎ goes there, and
// ⌥⌘G once more (prPickAgain) fills the column: the other PRs were a mouse's two clicks away while it zoomed at once.
const atPrOf = (session, tab) =>
  isPageTab(tab) ? (session.prs || []).find(pr => atPage(paneUrl(tab), pr.url)) || null : null;

function hotGhKey() {
  const session = state.sessions.get(state.current);
  const at = !placeLeft && session && session.prs?.length > 1 && atPrOf(session, tabOf(session));

  if (at) {
    return pickOpen('pr', {
      at: at.url,
      sid: session.id,
      zoom: isSplit(session) ? (zoomed.get(session.id) === focusG ? 'back' : 'fill') : null,
    });
  }

  return zoomAgain((tab, chat) => isPageTab(tab) && ghPages(chat).some(url => atPage(paneUrl(tab), url))) || hotGh();
}

/** ⌥⌘G with its picker up, opened from a PR's page: the picker goes, and that page's half fills the column — or gives it back. */
function prPickAgain() {
  const session = state.sessions.get(pick.ctx.sid);

  $('#pick').close();
  if (session && session.id === state.current) toggleZoom(session);
}

function hotVsCodeKey() {
  return zoomAgain((tab, session) => /^ide:/.test(tab || '') || isVimTab(session, tab)) || hotVsCode();
}

function hotDiffKey() {
  // on one commit (openCommit) the key is for the changes again; from those, the pane fills the column
  return (!changes.commit.has(state.current) && zoomAgain(tab => tab === 'changes')) || hotDiff();
}

/** ⌥⌘R (2026-10-13; ⌘R's before, which is the page's in the pane now): the board, reloaded where it is. */
function hotReload() {
  location.reload();
}

const focusBoard = () => {
  if (inApp) post({ type: 'focus' });
}; // the key may have come from the pane: the board needs the keyboard back

function hotClaude() {
  const session = state.sessions.get(state.current);

  if (!session) return noChat();
  const tb = $('#termBtn');

  if (!tb) return;
  if (tb.disabled) return note(seen(tb), tb.title, true); // live somewhere it cannot be attached from — the tooltip says where
  focusBoard();
  termAction(session);
}

// ⌥⌘O (2026-09-20):
// ⌥⌘N with its project answered and the environment brought forward — oracle's environments first, then that
// environment's open chats with ＋ new chat among them (2026-09-21). The folder is the project the cog names for ⌥⌘O
// (state.config.quick — oracle here, written into this file until 2026-09-28): a folder of its own, a pin or a named
// set of folders. None named, or nothing has run there in 30 days and it is off the board — a note then, and ⌥⌘N is
// the way in.
function hotOracle() {
  const name = state.config.quick;

  if (!name) {
    return note(
      $('#shead'),
      'No project for ⌥⌘O yet — Settings › Projects names one (⌘,) · ⌥⌘N starts a chat anywhere',
    );
  }

  const project = projectList().find(candidate => candidate.name === name && candidate.cwds.length);

  if (!project) return note($('#shead'), `No ${name} folder on the board — ⌥⌘N starts a chat anywhere`);
  focusBoard();
  if (project.cwds.length === 1) newChatIn(project.cwds[0], 'chats');
  else pickOpen('folder', { cwds: project.cwds, then: 'chats' }); // one folder: straight to the environments
}

// Esc with a page's tab on (2026-09-20): the chat tab, and the pane
// goes. Reaches here from the shell (peixKey('Escape'), pressed on a page in the pane, which the shell swallows) and
// from the page's own Esc with the pane up, outside a terminal or a box (2026-10-14) — a dialog (the settings are one)
// closes first.
// Split, the chat is in the left half and the keys go there; the page beside it stays up (showChat).
function hotEscape() {
  if (renderBoard.held) {
    cdEnd(false);
    return true;
  } // a card in the hand goes back first (2026-11-02)

  const dlg = frontDialog();

  if (dlg) {
    dlg.close();
    return true;
  }

  if (pointLeave()) return true; // a click in a page was waited for (page-give.js)
  if (!tabHeld() && placeBack()) return true; // Skills, Loops or a plugin's place gives the column back, a step within it first

  const session = state.sessions.get(state.current);

  if (session && isBlankTab(tabOf(session))) {
    blankEscape(session, tabOf(session));
    return true;
  } // the keys on the board but not in its box, which has its own esc

  if (session && xTabHeld(session)) {
    keysToClaude(session);
    return true;
  } // a page over a plugin's tab: Claude's pane has the keys, the tab stays

  if (!session || !isPaneTab(tabOf(session))) return false;
  showChat(session);
  syncTerm(session);
  focusBoard();
  return true;
}

function hotVsCode() {
  const session = state.sessions.get(state.current);

  if (!session?.cwd) return noChat();
  if ($('#hmenu').open) $('#hmenu').close();
  openEditorAt(session, session.cwd, null, $('#shead'));
}

// ⌥⌘V (2026-10-14): the folder in the external editor — VS Code, or Zed when that is picked (2026-10-21; VS Code
// whatever the pick before) —, its own window, outside the board; ⌥⌘E is the board's own, on a tab. The open chat's
// folder, else the project in view when that is a folder.
function hotEditorApp() {
  const dir = state.sessions.get(state.current)?.cwd || (prefs.project?.startsWith('/') ? prefs.project : null);

  if (!dir) return note($('#shead'), 'Open a chat first — or pick a project that is a folder');
  if (zedMissing()) return zedNote($('#shead'));
  openExternal(fileUrl(dir));
}

// ⌥⌘↑ / ⌥⌘↓ (2026-09-20): the chat above or below in the list as it stands — filters and order included; from no
// chat, or one the list does not show, the top or the bottom; the ends stop.
function hotMove(dir) {
  const cards = [...document.querySelectorAll('#slist > .card')];

  if (!cards.length) return note($('#shead'), 'No chats in this list');
  const index = cards.findIndex(card => card.dataset.id === state.current);

  const next =
    cards[index < 0 ? (dir > 0 ? 0 : cards.length - 1) : Math.max(0, Math.min(cards.length - 1, index + dir))];

  if (next.dataset.id !== state.current) openSession(next.dataset.id);
}

// ✓ and ↩ — the card's, and the chats step's ✓. Ticking the open chat moves on (2026-09-30): to the card below it in
// the list as shown, the one that slides into its place, else the one above; done cards are skipped, and a chat
// ticked while another is open moves nothing. The move is made at the click, not on the answer: an empty chat's
// `session` event would leave it first.
// A tick is felt (2026-10-11, Things' checkbox): the ✓ fills and draws its stroke where it was clicked, and the
// server is told once it has (TICK_MS) — the card is then drawn done or gone at once (the page's copy, 2026-12-05), which
// would take the mark with it. A quicker ✓ (2026-12-05): the stroke 100 ms (card-marks.css' tkdraw); the wait 125
// (2026-12-06), the whole ✓ a frame or two before the move.
const TICK_MS = 125;
const TICK_MAX_MS = 600; // …and never longer, whatever the stroke (afterStroke)
const TICK_SPRING_MS = 240; // the mark's dip and spring back, cut where the redraw comes
// Done for good (2026-10-11; ··· , a card's menu and the launcher): the server forgets the chat's PRs while the tick stands.
// A watching chat's ✓ asks once more (2026-10-31, round XIII): Done ends the chat's processes, its monitor or command
// with them, so a first tick of one arms it — the card's ✓ says what it ends, elsewhere a note — and only a second
// within ARM_MS ticks. Every way to tick comes through here: the card's ✓, the chats step's, the menus', the
// notification's Done. It ends nothing itself.
const ARM_MS = 5000;

function tickGate(id, anchor, found) {
  const session = state.sessions.get(id);
  const ends = session && watchEnds(session, found);

  if (armedOn(id) || !ends) {
    tickArmed.delete(id);
    foundEnds.delete(id);
    return true;
  }

  tickArmed.set(id, performance.now() + ARM_MS);
  foundEnds.set(id, found);
  noteMotion(id, 'arm');

  if (!anchor?.closest?.('#slist .card')) {
    note(
      anchor?.isConnected
        ? anchor
        : document.querySelector(`#slist > .card[data-id="${CSS.escape(id)}"]`) || $('#shead'),
      `Done ends ${endsIts(session, ' — ')}. Tick it again to end it`,
    );
  }

  const redraw = () => {
    renderBoard();
    if ($('#pick').open) pickRender(true);
    const now = id === state.current && state.sessions.get(id);

    if (now) renderHead(now);
  };

  setTimeout(() => {
    if (tickArmed.has(id) && !armedOn(id)) {
      tickArmed.delete(id);
      foundEnds.delete(id);
      redraw();
    }
  }, ARM_MS + 30);

  redraw();
  return false;
}
