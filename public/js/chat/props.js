// ---- the properties (2026-12-12): the open chat's facts in a column at its right ------------------------------------
// #props: state, whether it is pinned and where, project, folder, branch, model, where it runs and its times; its checklist; its PRs with their checks,
// whose move and their round; tickets, agents, the skills it used and what runs behind the turn — from the summary,
// by drawProps (from drawSides, rail.js). A row that opens something says so in data-open (openExternal); a value that
// can change is a button with its own menu (data-val, propsMenu), the context menu's rows. The rail's last switch, or
// the column's ×, puts it away (prefs.gProps).

// What a PR's checks and its turn say in a line under it.
const gpPrSub = pr =>
  [
    pr.state || '',
    pr.checks && (pr.state === 'open' || pr.state === 'draft')
      ? { pass: 'checks passed', fail: 'checks failing', pending: 'checks running' }[pr.checks]
      : '',
    pr.turn?.you ? `your move · ${pr.turn.why || ''}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** A PR's round in a line: the one open, else the one before and how it ended. */
const gpRound = (pr, session) => {
  const round = roundOf(pr);
  const said = round?.cur || round?.prev;

  return said ? `<small class="rnd">${esc(prevWords(said, session))}</small>` : '';
};

const gpRow = (label, value, title = '') =>
  value ? `<dt>${label}</dt><dd${title ? ` title="${esc(title)}"` : ''}>${value}</dd>` : '';

// a value with a menu of its own
const gpVal = (key, label, said, html, tip) =>
  `<button type="button" class="gpv" data-val="${key}" title="${esc(tip)}" aria-label="${esc(`${label}: ${said}`)}" aria-haspopup="menu">${html}</button>`;

/** Whether the chat is pinned, and its place among the pinned in view, in words (2026-12-14). */
function pinSaid(session) {
  if (!inPrio(session)) return 'Not pinned';
  if (asleep(session)) return 'Pinned · snoozed, its place kept';
  const list = secList();
  const at = list.indexOf(session);

  return at < 0 ? 'Pinned' : `Pinned · ${ordinal(at + 1)} of ${list.length}`;
}

/** @param {string} label @param {number | string} [count] @param {string} [more] */
const gpHead = (label, count = 0, more = '') => `<h3>${label}${count ? `<i>${count}</i>` : ''}${more}</h3>`;

function propsHtml(session) {
  const rank = rankOf(session);
  const color = repoColor(session.cwd);
  const branch = session.worktree?.branch || session.gitBranch || '';
  const prs = session.prs || [];
  const tickets = session.tickets || [];
  const agents = (session.agentRows || []).filter(row => !row.old);
  const tasks = session.tasks || [];
  const plan = session.todo;
  const folder = (session.cwd || '').split('/').filter(Boolean).slice(-2).join('/');

  const runs = session.alive ? (session.terminal ? 'in a drawer here' : 'outside the board') : 'not running';
  const pin = pinSaid(session);

  return `<header><b>Properties</b><button type="button" data-act="hide" title="Hide the properties" aria-label="Hide the properties">${ICON.close}</button></header>
    <dl>
      ${gpRow('Status', gpVal('status', 'Status', LANES[rank]?.[0] || rank, `<i class="gpst" data-rank="${esc(rank)}"></i>${esc(LANES[rank]?.[0] || rank)}`, 'Done, snooze, mute'))}
      ${gpRow('Pin', gpVal('pin', 'Pin', pin, `<i class="gppin${inPrio(session) ? ' on' : ''}">${ICON.prio}</i>${esc(pin)}`, 'Pin or unpin it, or move it among the pinned · ⌥⌘I'))}
      ${gpRow('Project', gpVal('project', 'Project', session.project || '', `<i class="gppj" style="${repoStyle(color)}"></i>${esc(session.project || '')}`, 'Show only this project’s chats, or every project’s; pin it'))}
      ${gpRow('Folder', gpVal('folder', 'Folder', folder, esc(folder), session.cwd || ''))}
      ${gpRow('Branch', branch && branch !== 'HEAD' ? gpVal('branch', 'Branch', branch, esc(branch), 'Its changes, or copy the name') : '')}
      ${gpRow('Model', esc((session.model || '').replace(/^claude-/, '')))}
      ${gpRow('Runs', gpVal('runs', 'Runs', runs, runs, session.alive && session.terminal ? 'Go to its drawer · ⌥⌘C' : session.alive ? 'Take it over here · ⌥⌘C' : 'Resume it here · ⌥⌘C'))}
      ${gpRow('Started', session.startedAt ? `<time data-at="${esc(session.startedAt)}"></time>` : '')}
      ${gpRow('Last word', session.lastActivity ? `<time data-at="${esc(session.lastActivity)}"></time>` : '')}
    </dl>
    ${
      plan?.items.length
        ? `${gpHead('Plan', `${plan.done}/${plan.total}`)}<div class="gplist plan">${plan.items
            .map(
              item =>
                `<div class="gpitem" data-st="${esc(item.st)}"><i class="gptd"></i><span>${esc(item.text)}</span></div>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      prs.length
        ? `${gpHead('Pull requests', prs.length, '<button type="button" class="gpmore" data-act="timeline" title="The chat and its PRs in one order · ⌥⌘J">Timeline</button>')}<div class="gplist">${prs
            .map(
              pr =>
                `<button type="button" class="gpitem" data-open="${esc(pr.url)}" title="${esc(pr.url)}"><i class="gpsq" data-state="${esc(pr.state || '')}"></i><span><b>${esc(pr.label || '')}</b> ${esc(pr.title || '')}<small${pr.turn?.you ? ' class="you"' : ''}>${esc(gpPrSub(pr))}</small>${gpRound(pr, session)}</span></button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      tickets.length
        ? `${gpHead('Tickets', tickets.length)}<div class="gplist">${tickets
            .map(
              ticket =>
                `<button type="button" class="gpitem" data-open="${esc(ticket.url)}" title="${esc(ticket.url)}"><i class="gpsq tk" data-cat="${esc(ticket.cat || '')}"></i><span><b>${esc(ticket.key)}</b> ${esc(ticket.summary || '')}<small>${esc(ticket.status || '')}</small></span></button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      agents.length
        ? `${gpHead('Agents', agents.length)}<div class="gplist tree">${agents
            .map(
              row =>
                `<div class="gpitem" data-st="${esc(row.st || '')}"><span><b>${esc(row.name || row.type || 'agent')}</b> ${esc(row.asked || '')}<small>${esc(AG_SAID[row.st] || row.st || '')}</small></span></div>`,
            )
            .join('')}</div>`
        : ''
    }
    ${gpSkills(session)}
    ${
      tasks.length
        ? `${gpHead('Behind the turn', tasks.length)}<div class="gplist">${tasks
            .map(
              task =>
                `<div class="gpitem"><i class="gpst" data-rank="watching"></i><span><b>${task.kind === 'monitor' ? 'Monitor' : 'Running'}</b> ${esc(task.what || '')}</span></div>`,
            )
            .join('')}</div>`
        : ''
    }`;
}

/** The skills this chat used, and how many its listing had (2026-12-12): each opens its page in Skills. */
function gpSkills(session) {
  const data = skillsOfChat(session.id, drawProps);

  if (!data) return '';
  const used = new Map();

  for (const use of data.uses) {
    const row = used.get(use.name) || { name: use.name, dir: null, claude: 0, you: 0 };

    row[use.how === 'claude' ? 'claude' : 'you']++;
    row.dir ||= use.dir;
    used.set(use.name, row);
  }

  const listed = data.listing ? Object.keys(data.listing.chars).length : 0;

  if (!used.size && !listed) return '';

  return `${gpHead('Skills', used.size, listed ? `<button type="button" class="gpmore" data-act="skills" title="What its listing held — every skill it could reach, and their cost">${listed} listed</button>` : '')}<div class="gplist">${
    used.size
      ? [...used.values()]
          .map(
            row =>
              `<button type="button" class="gpitem" data-skill="${esc(row.name)}"${row.dir ? ` data-skd="${esc(row.dir)}"` : ''} title="Its page in Skills"><i class="gpsk">${ICON.book}</i><span><b>${esc(row.name)}</b><small>${[row.claude && `Claude picked it ${row.claude}×`, row.you && `you typed it ${row.you}×`].filter(Boolean).join(' · ')}</small></span></button>`,
          )
          .join('')
      : '<div class="gpitem"><span><small>none used yet</small></span></div>'
  }</div>`;
}

const gpCopy = (text, anchor) =>
  navigator.clipboard.writeText(text).then(
    () => note(anchor, 'Copied'),
    () => note(anchor, 'Could not copy it', true),
  );

/** A value's menu, under it. */
function propsMenu(key, session, anchor) {
  const box = anchor.getBoundingClientRect();
  const at = [box.left, box.bottom + 4];
  const card = document.querySelector(`#slist > .card[data-id="${CSS.escape(session.id)}"]`) || anchor;
  const mine = projectList().find(project => project.key !== ALL && project.sessions.includes(session));

  if (key === 'runs') return runHotkey('KeyC', 'altcmd');

  const rows = {
    status: () => [
      ...(session.done
        ? [{ t: 'Bring back', sub: 'untick it', fn: () => tickDone(session.id, false, card) }]
        : canTick(session)
          ? [{ t: 'Mark done', sub: 'it comes back on new activity', fn: () => tickDone(session.id, true, card) }]
          : [{ t: 'Mark done', sub: 'not while it is at work', off: true }]),
      asking(session)
        ? { t: 'Snooze…', sub: 'it is asking you — a question wakes a snooze', off: true }
        : { t: asleep(session) ? 'Snoozed — change it…' : 'Snooze…', n: '⌥⌘S', fn: () => snoozeMenu(session, ...at) },
      {
        t: session.muted ? 'Unmute' : 'Mute',
        sub: 'no banner, sound or count',
        fn: () => setMuted(session.id, !session.muted),
      },
    ],
    pin: () => prioRows(session, card).filter((row, index) => index || !row.hr), // the card's, its rule off the top
    project: () => [
      mine && prefs.project !== mine.key
        ? { t: `Only ${mine.name}`, sub: 'narrow the list to it', fn: () => selectProject(mine.key) }
        : { t: 'Every project', sub: 'the list as a whole', off: prefs.project === ALL, fn: () => selectProject(ALL) },
      // its folder's pin, as the card's menu and the launcher have it (2026-12-13)
      ...(session.cwd
        ? [
            projPinned(projDir(session.cwd))
              ? {
                  t: 'Unpin the project',
                  sub: 'back among the rest in ⌥⌘P and ⌥⌘N',
                  fn: () => pinProject(projDir(session.cwd), session.project, false, anchor),
                }
              : {
                  t: 'Pin the project',
                  sub: 'first in ⌥⌘P and ⌥⌘N, in the order pinned',
                  fn: () => pinProject(projDir(session.cwd), session.project, true, anchor),
                },
          ]
        : []),
      { t: 'Another project…', n: '⌥⌘P', fn: () => runHotkey('KeyP', 'altcmd') },
    ],
    folder: () => [
      { t: 'Open in the editor', n: '⌥⌘V', fn: () => runHotkey('KeyV', 'altcmd') },
      { t: 'A zsh there', n: '⌥⌘T', fn: () => runHotkey('KeyT', 'altcmd') },
      { t: 'Copy its path', fn: () => gpCopy(session.cwd || '', anchor) },
    ],
    branch: () => [
      { t: 'Its changes', n: '⌥⌘D', fn: () => runHotkey('KeyD', 'altcmd') },
      { t: 'Copy its name', fn: () => gpCopy(session.worktree?.branch || session.gitBranch || '', anchor) },
    ],
  }[key];

  if (rows) ctxShow(rows(), ...at, 'props');
}

/** The open chat's properties, shown while a chat is open, the switch on and Skills away, and its switch on the rail. */
function drawProps() {
  const props = document.getElementById('props');
  const session = openChat();
  const show = !!session && !!prefs.gProps && !skillsOn(); // Skills has the chat's column (2026-12-12)

  if (props.classList.contains('show') !== show) props.classList.toggle('show', show);

  // pressed is what shows: a window too narrow for the column has it away whatever the switch says
  document
    .querySelector('#rail [data-rail="props"]')
    .setAttribute('aria-pressed', String(show && getComputedStyle(props).display !== 'none'));

  if (!show) return;
  setHtml(props, propsHtml(session));
  fillAges(props);
}

document.getElementById('props').addEventListener('click', event => {
  const session = openChat();
  const opens = /** @type {Element} */ (event.target).closest('[data-open]');
  const value = /** @type {Element} */ (event.target).closest('[data-val]');
  const act = /** @type {Element} */ (event.target).closest('[data-act]')?.dataset.act;

  if (opens && session) return openExternal(opens.dataset.open, { s: session });
  const skill = /** @type {Element} */ (event.target).closest('[data-skill]');

  if (skill && session) return skillsAt(skill.dataset.skd || null, skill.dataset.skill, session.cwd);
  if (value && session) return propsMenu(value.dataset.val, session, value);
  if (!act) return;

  if (act === 'hide') {
    prefs.gProps = false;
    savePrefs();
  } else if (act === 'timeline') hotTimeline();
  else if (act === 'skills') skOpen('budget');

  drawSides();
});
