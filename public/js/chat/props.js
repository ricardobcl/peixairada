// ---- the properties (2026-12-12): the open chat's facts in a column at its right ------------------------------------
// #props: state, whether it is pinned and where, project, folder, branch, model, where it runs and its times; its checklist; its PRs by what each
// needs (gpPrs); tickets, Slack threads, every other link it names (gpLinks), agents, the skills it used and what runs behind the turn — from the summary,
// by drawProps (from drawSides, rail.js). A row that opens something says so in data-open (openExternal); a value that
// can change is a button with its own menu (data-val, propsMenu), the context menu's rows. The switch at the chat
// header's right end, over the column, puts it away and brings it back (prefs.gProps, propsCtl; the rail's foot and
// the column's own × before 2026-12-14).

// ---- its PRs, by what each needs (2026-12-14) ------------------------------------------------------------------------
// One flat list before, newest named first: fifteen PRs ran 1 400 px, merged ones between the open, each row saying
// its move twice and nothing of its review. Now a section a step, in the steps' order — Reply, Fix, Review, Merge,
// Waiting, Draft —, each row its repo#n and title, then what stands where in short words (prBadges); a stack is one
// block, its layers base first, in the section of its lowest layer that waits on you (gpUnits); the PRs merged or
// closed fold at the end (prefs.gpDone), and the ones the chat only names come last, each saying where it lives. A row
// opens its PR; its ⋯, or a right-click, has the rest (prMenuRows); Merge… types the command into the chat's zsh, unrun.
const GP_STEPS = ['reply', 'fix', 'review', 'merge', 'wait', 'draft'];
const GP_WORK = ['reply', 'fix', 'review']; // what a stack is placed by: its lowest layer with work for you

const bdg = (text, cls = '') => `<span class="bdg${cls ? ` ${cls}` : ''}">${esc(text)}</span>`;

/** Where a PR stands, in short words with a mark: why it is yours to reply to or review, what is in the way of its
 *  merge, its review and whose, its threads, its checks, its place in a stack — what there is to do first. */
function prBadges(pr, chain = [pr]) {
  const kind = stepK(pr);
  const review = pr.review;
  const out = [];
  const why = kind === 'reply' || kind === 'review' ? stepWhy(pr).split(' · ').filter(Boolean) : [];
  const checks = prCk(pr);
  const merge = mergeSaid(pr);

  for (const part of why) {
    out.push(bdg(part.replace(/^changes asked by /, 'changes · '), kind === 'reply' ? 'you' : 'warn'));
  }

  if (checks === 'fail') out.push(bdg('× CI', 'bad'));
  if (merge && merge[1] === 'bad') out.push(bdg(merge[0], 'bad'));

  if (review?.decision === 'approved') {
    out.push(bdg(`approved${review.by?.length ? ` · ${review.by.join(', ')}` : ''}`, 'ok'));
  } else if (review?.decision === 'changes' && !why.some(part => part.startsWith('changes asked'))) {
    out.push(bdg(`changes${review.by?.length ? ` · ${review.by.join(', ')}` : ''}`, 'bad'));
  } else if (review?.asked && kind !== 'done') {
    out.push(bdg(`asked · ${review.askedOf?.length ? review.askedOf.join(', ') : review.asked}`));
  }

  if (review && kind !== 'done') {
    if (review.answered) out.push(bdg(`${review.answered} answered`));

    if (review.wait == null && review.open - (review.outdated || 0) > 0) {
      out.push(bdg(`${review.open - (review.outdated || 0)} open`));
    }
  }

  if (checks === 'pass') out.push(bdg('✓ CI', 'ok'));
  else if (checks === 'pending') out.push(bdg('CI running', 'warn'));
  if (merge && !merge[1] && merge[0] !== 'blocked') out.push(bdg(merge[0]));
  const stack = chain.length === 1 ? stackOf(pr, chain) : null;

  if (stack) out.push(bdg(`stack ${stack.at}/${stack.size}`));
  return out.join('');
}

/** The chat's own open PRs as the list's units: each stack one — GitHub's own (`pr.stack`, in one repo) where a repo
 *  has them, else the chain of their branches (prChain) —, a PR on its own apart; `step` is where a unit goes: a lone
 *  PR's, a stack's lowest layer with work for you, else its lowest ready to merge, else its base's; '' while GitHub
 *  has answered for none of it. */
function gpUnits(prs) {
  const placed = new Set();
  const units = [];

  for (const pr of prs) {
    if (placed.has(pr)) continue;

    const mates = pr.stack
      ? prs
          .filter(other => other.stack?.n === pr.stack.n && prRepo(other) === prRepo(pr))
          .sort((left, right) => left.stack.at - right.stack.at)
      : prChain(
          prs.filter(other => !placed.has(other) && !other.stack),
          pr,
        );

    for (const mate of mates) placed.add(mate);

    const lead =
      mates.find(mate => GP_WORK.includes(stepK(mate))) ||
      mates.find(mate => stepK(mate) === 'merge') ||
      mates.find(stepK) ||
      mates[0];

    units.push({ prs: mates, lead, step: stepK(lead) });
  }

  return units;
}

const gpMore = (pr, session) =>
  `<button type="button" class="gpdo" data-prmenu="${esc(pr.url)}" aria-haspopup="menu" aria-label="${esc(`More for ${pr.label}`)}" title="Its timeline, its diff, its branch, a round let go — more">${ICON.more}</button>${
    stepK(pr) === 'merge' && pr.home !== false && session.cwd
      ? `<span class="gpunder"><button type="button" class="gpmerge" data-merge="${esc(pr.url)}" title="Type gh pr merge into this chat’s zsh, unrun — ⏎ there merges it">Merge…</button></span>`
      : ''
  }`;

/** A PR the chat only names: one line, and the chat it lives on — a way there. */
function gpFarRow(pr, session) {
  const home = holdersOf(pr.url).find(
    holder => holder.id !== session.id && holder.prs.some(entry => entry.url === pr.url && entry.home),
  );

  return `<div class="gprow far" data-url="${esc(pr.url)}" data-step="${stepK(pr)}"><button type="button" class="gpitem" data-open="${esc(pr.url)}" title="${esc(pr.url)}"><i class="gpsq far" data-state="${esc(pr.state || '')}"></i><span><b>${esc(pr.label || '')}</b> ${esc(pr.title || '')}</span></button>${gpMore(pr, session)}${
    home
      ? `<span class="gpunder"><button type="button" class="gphome" data-chat="${esc(home.id)}" style="${repoStyle(chatColor(home))}" title="Its home — open that chat"><i></i>${ticks(esc(home.title))}</button></span>`
      : ''
  }</div>`;
}

/** A PR's row: its square in its step's colour, repo#n and title, its badges — and a round let go, said. */
const gpPrRow = (pr, session) =>
  `<div class="gprow" data-url="${esc(pr.url)}" data-step="${stepK(pr)}"><button type="button" class="gpitem" data-open="${esc(pr.url)}" title="${esc(`${pr.url}\n${STEP_SAY[stepK(pr)] || 'Not heard from GitHub yet'}${stepWhy(pr) ? ` — ${stepWhy(pr)}` : ''}`)}"><i class="gpsq${farPr(pr) ? ' far' : ''}" data-state="${esc(pr.state || '')}" data-step="${stepK(pr)}"></i><span><b>${esc(pr.label || '')}</b> ${esc(pr.title || '')}<small class="gpb">${prBadges(pr)}${pr.turn?.waived ? bdg('let go') : ''}</small></span></button>${gpMore(pr, session)}</div>`;

/** A stack's block: its name and size, then a line a layer, base first — the one that waits on you in ink. */
function gpStack(unit, session) {
  const repo = unit.prs[0].label.replace(/#.*$/, '');

  const layer = pr => {
    const kind = stepK(pr);
    const said = kind === 'merge' ? 'ready to merge' : stepWhy(pr) || (STEP_SAY[kind] || '').toLowerCase();

    return `<div class="gprow lay${pr === unit.lead ? ' now' : ''}" data-url="${esc(pr.url)}" data-step="${kind}"><button type="button" class="gpitem" data-open="${esc(pr.url)}" title="${esc(`${pr.label}${pr.title ? ` — ${pr.title}` : ''}\n${STEP_SAY[kind] || ''}${stepWhy(pr) ? ` — ${stepWhy(pr)}` : ''}`)}"><i class="gpsq" data-state="${esc(pr.state || '')}" data-step="${kind}"></i><span><b>#${pr.number}</b> ${esc(said)}</span></button>${gpMore(pr, session)}</div>`;
  };

  return `<div class="gpstk" data-step="${unit.step}"><div class="gpstkh"><b>${esc(repo)} stack</b> · ${unit.prs.length} open</div>${unit.prs.map(layer).join('')}</div>`;
}

function gpPrs(session) {
  const all = session.prs || [];

  if (!all.length) return '';

  const far = all.filter(farPr);
  const own = all.filter(pr => !farPr(pr));
  const done = own.filter(pr => stepK(pr) === 'done').sort((left, right) => prUpdatedAt(right) - prUpdatedAt(left));
  const units = gpUnits(prGroups(own.filter(pr => stepK(pr) !== 'done')).flat());
  const open = !!prefs.gpDone;

  const sections = [...GP_STEPS, ''].map(kind => {
    const mine = units.filter(unit => unit.step === kind);

    return mine.length
      ? `<div class="gpsec" data-step="${kind}" data-sec="${kind}">${kind ? stepTag(kind) : '<b class="stg">Not heard from GitHub yet</b>'}<i>${mine.length}</i></div>${mine
          .map(unit => (unit.prs.length > 1 ? gpStack(unit, session) : gpPrRow(unit.prs[0], session)))
          .join('')}`
      : '';
  });

  const away = far.length
    ? `<div class="gpsec" data-sec="far"><b class="stg">Only named here</b><i>${far.length}</i></div>${far
        .map(pr => gpFarRow(pr, session))
        .join('')}`
    : '';

  const folded = done.length
    ? `<button type="button" class="gpfold" data-act="prdone" aria-expanded="${open}" title="${open ? 'Fold them away' : 'List them'}"><span class="chev" aria-hidden="true">›</span><span>Done</span><i>${done.length}</i></button>${open ? done.map(pr => gpPrRow(pr, session)).join('') : ''}`
    : '';

  return `${gpHead('Pull requests', all.length, '<button type="button" class="gpmore" data-act="timeline" title="The chat and its PRs in one order · ⌥⌘J">Timeline</button>')}<div class="gplist prs" id="gpPrs">${sections.join('')}${away}${folded}</div>`;
}

/** The properties at the PRs, at a step's section when one is named — from a card's count, the header's chip or its PR
 *  count. True when the column took it: not while it is put away, nor where the window has no room for it — the list
 *  under the header unfolds then (prsShow). */
function gpShowStep(session, step = '') {
  if (!session || !prefs.gProps) return false;
  drawSides();
  const props = $('#props');

  if (getComputedStyle(props).display === 'none') return false;

  // a chat with no PR: its tickets, else its Slack threads, which the header's count counts too
  const at =
    (step && props.querySelector(`.gpsec[data-sec="${CSS.escape(step)}"]`)) ||
    props.querySelector('#gpPrs')?.previousElementSibling ||
    props.querySelector(':is(h3[data-h="tickets"], h3[data-h="slack"])');

  if (!at) return false;
  at.scrollIntoView({ block: 'start', behavior: REDUCED.matches ? 'auto' : 'smooth' });

  for (const el of [at, ...(step ? [] : [props.querySelector('#gpPrs')])].filter(Boolean)) {
    el.classList.remove('lit');
    void el.offsetWidth;
    el.classList.add('lit');
  }

  return true;
}

/** A chat's PRs shown at a step: the properties, else the list under the header unfolded. */
function prsShow(session, step = '') {
  if (!session || gpShowStep(session, step) || prefs.prsOpen) return;
  prefs.prsOpen = true;
  savePrefs();
  renderHead(session);
}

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
const gpHead = (label, count = 0, more = '') =>
  `<h3 data-h="${label.toLowerCase().replace(/\W+/g, '-')}">${label}${count ? `<i>${count}</i>` : ''}${more}</h3>`;

/** Its agents, how they stand: the way to their tab. */
function gpAgents(session) {
  const rows = agAbout(session);

  if (!rows.length && !session.agents) return '';

  const { said, quiet, bad } = rows.length
    ? agStand(rows, agMore(session))
    : { said: `${session.agents} at work`, quiet: '', bad: '' }; // a workflow's have no row

  return gpRow(
    'Sub-agents',
    `<button type="button" class="gpv" data-act="agents" title="Every one, on a tab · ⇧⌘A">${bad ? `<b class="agbad">${bad}</b>, ` : ''}${said}${quiet ? `, <b class="agq">${quiet.replace(/ \S+$/, '')}</b>` : ''}</button>`,
  );
}

function propsHtml(session) {
  const rank = rankOf(session);
  const color = repoColor(session.cwd);
  const branch = session.worktree?.branch || session.gitBranch || '';
  const tickets = session.tickets || [];
  const tasks = session.tasks || [];
  const plan = session.todo;
  const folder = (session.cwd || '').split('/').filter(Boolean).slice(-2).join('/');

  const runs = runsSaid(session);
  const pin = pinSaid(session);

  return `<header><b>Properties</b></header>
    <dl>
      ${gpRow('Status', gpVal('status', 'Status', LANES[rank]?.[0] || rank, `<i class="gpst" data-rank="${esc(rank)}"></i>${esc(LANES[rank]?.[0] || rank)}`, 'Done, snooze, mute'))}
      ${gpRow('Pin', gpVal('pin', 'Pin', pin, `<i class="gppin${inPrio(session) ? ' on' : ''}">${ICON.prio}</i>${esc(pin)}`, 'Pin or unpin it, or move it among the pinned · ⌥⌘I'))}
      ${gpRow('Project', gpVal('project', 'Project', session.project || '', `<i class="gppj" style="${repoStyle(color)}"></i>${esc(session.project || '')}`, 'Show only this project’s chats, or every project’s; pin it'))}
      ${gpRow('Folder', gpVal('folder', 'Folder', folder, esc(folder), session.cwd || ''))}
      ${gpRow('Branch', branch && branch !== 'HEAD' ? gpVal('branch', 'Branch', branch, esc(branch), 'Its changes, or copy the name') : '')}
      ${gpRow('Model', esc((session.model || '').replace(/^claude-/, '')))}
      ${gpRow('Runs', gpVal('runs', 'Runs', runs, runs, runs === 'in a drawer here' ? 'Go to its drawer · ⌥⌘C' : session.alive ? `${entryLabel(session)} — take it over here · ⌥⌘C` : 'Resume it here · ⌥⌘C'))}
      ${gpAgents(session)}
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
    ${gpPrs(session)}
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
    ${slackProps(session)}
    ${gpLinks(session)}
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
    }
    ${gpSlots(session)}`;
}

const gpFns = []; // the slot's rows that do something, by their place in the last draw

/** What parts outside the core say of the chat (the chat:props slot: a plugin's), a section each: a row with an
 *  address opens it, one with a `fn` does it, the rest are words. */
function gpSlots(session) {
  gpFns.length = 0;

  return fill('chat:props', session)
    .map(
      section =>
        `${gpHead(esc(section.title), section.items.length)}<div class="gplist">${section.items
          .map(item => {
            const words = `<span><b>${esc(item.t)}</b>${item.sub ? `<small>${esc(item.sub)}</small>` : ''}</span>`;

            if (item.href) {
              return `<button type="button" class="gpitem" data-open="${esc(item.href)}" title="${esc(item.tip || item.href)}">${words}</button>`;
            }

            if (item.fn) {
              return `<button type="button" class="gpitem" data-xfn="${gpFns.push(item.fn) - 1}"${item.tip ? ` title="${esc(item.tip)}"` : ''}>${words}</button>`;
            }

            return `<div class="gpitem"${item.tip ? ` title="${esc(item.tip)}"` : ''}>${words}</div>`;
          })
          .join('')}</div>`,
    )
    .join('');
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
    // the card's, its rule off the top: the chat's pin, its moves, its project's pin
    pin: () => prioRows(session, card).filter((row, index) => index || !row.hr),
    project: () => [
      mine && prefs.project !== mine.key
        ? { t: `Only ${mine.name}`, sub: 'narrow the list to it', fn: () => selectProject(mine.key) }
        : { t: 'Every project', sub: 'the list as a whole', off: prefs.project === ALL, fn: () => selectProject(ALL) },
      // its folder's pin, worded as the card's menu and the launcher word it (2026-12-13)
      ...[projPinRow(session, anchor)].filter(Boolean),
      { t: 'Another project…', n: '⌥⌘P', fn: () => runHotkey('KeyP', 'altcmd') },
    ],
    folder: () => [
      { t: 'Open in the editor', n: '⌥⌘V', fn: () => runHotkey('KeyV', 'altcmd') },
      { t: 'A zsh there', n: '⌥⌘T', fn: () => runHotkey('KeyT', 'altcmd') },
      { t: 'Copy its path', fn: () => gpCopy(session.cwd || '', anchor) },
    ],
    branch: () => [
      { t: 'Its changes', n: '⇧⌘C', fn: () => runHotkey('KeyC', 'cmdshift') },
      { t: 'Copy its name', fn: () => gpCopy(session.worktree?.branch || session.gitBranch || '', anchor) },
    ],
  }[key];

  if (rows) ctxShow(rows(), ...at, 'props');
}

/** The open chat's properties, shown while a chat is open, the switch on and Skills away, and its switch in the header. */
function drawProps() {
  const props = document.getElementById('props');
  const session = openChat();

  if (!session) pover.on = false; // no chat, nothing over it: the next one opens without
  const over = !!session && propsOver(); // a narrow window's, over the chat (2026-12-14)
  const show = !!session && (!!prefs.gProps || over) && !placeOpen('main'); // a place has the chat's column

  if (props.classList.contains('show') !== show) props.classList.toggle('show', show);
  if (props.classList.contains('over') !== over) props.classList.toggle('over', over);
  if (over) propsPlace(props);
  if (session) propsSync(session); // pressed is what shows: a window too narrow has it away whatever the switch says
  if (!show) return;
  setHtml(props, propsHtml(session));
  fillAges(props);
}

const gpAsking = new Set(); // the PRs GitHub is being asked about: one press, one command

/** Merge…: the command typed into the chat's zsh, ⏎ left to you — but not where GitHub's merge would leave commits
 *  nobody signed, which is asked first and said at the button. */
async function gpMerge(session, button) {
  const url = button.dataset.merge;

  if (gpAsking.has(url)) return;
  gpAsking.add(url);
  button.disabled = true;
  let why;

  try {
    ({ why } = await api('GET', `/api/prs/signed?url=${encodeURIComponent(url)}`));
  } catch (error) {
    why = `Not typed: ${error.message}`;
  } finally {
    gpAsking.delete(url);
    button.disabled = false;
  }

  if (state.current !== session.id) return; // you went on to another chat
  const at = document.querySelector(`#props .gpmerge[data-merge="${CSS.escape(url)}"]`) || button; // drawn again since

  if (why) return note(at, why, true);
  return typeInShell(session, `gh pr merge ${url}`, at);
}

document.getElementById('props').addEventListener('click', event => {
  const session = openChat();
  const opens = /** @type {Element} */ (event.target).closest('[data-open]');
  const value = /** @type {Element} */ (event.target).closest('[data-val]');
  const act = /** @type {Element} */ (event.target).closest('[data-act]')?.dataset.act;

  const more = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-prmenu]'));
  const merge = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-merge]'));
  const slotted = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-xfn]'));

  if (slotted) return gpFns[+slotted.dataset.xfn]?.(); // a part's own row (gpSlots)
  const draft = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-draft]'));

  if (draft && session) return void draftOpen(session, draft.dataset.draft);

  if (more && session) {
    const box = more.getBoundingClientRect();

    return ctxShow(prMenuRows(session, more.dataset.prmenu, more), box.left, box.bottom + 4, 'pr');
  }

  if (merge && session) return gpMerge(session, merge);
  const chat = /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-chat]'));

  if (chat) return openSession(chat.dataset.chat, { locate: true });
  if (opens && session) return openExternal(opens.dataset.open, { s: session });
  const skill = /** @type {Element} */ (event.target).closest('[data-skill]');

  if (skill && session) return skillsAt(skill.dataset.skd || null, skill.dataset.skill, session.cwd);

  const link =
    session &&
    lnFind(
      session,
      /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-ln]'))?.dataset.ln,
    );

  if (link && act === 'link') return lnGo(session, link, /** @type {Element} */ (event.target).closest('.gpitem'));

  if (link && act === 'linkmenu') {
    const at = /** @type {Element} */ (event.target).closest('.gpdo');
    const box = at.getBoundingClientRect();

    return ctxShow(lnMenu(session, link, at), box.left, box.bottom + 4, 'link');
  }

  if (value && session) return propsMenu(value.dataset.val, session, value);
  if (!act) return;

  if (act === 'timeline') hotTimeline();
  else if (act === 'agents') hotAgents();
  else if (act === 'skills') skOpen('budget');
  else if (act === 'linkfold') {
    lnFold(
      session,
      /** @type {HTMLElement} */ (/** @type {Element} */ (event.target).closest('[data-kind]')).dataset.kind,
    );
  } else if (act === 'prdone') {
    prefs.gpDone = !prefs.gpDone;
    savePrefs();
  }

  drawSides();
});
