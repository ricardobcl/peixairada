// ---- a chat's Sub-agents tab: every agent it has run ---------------------------------------------------------------------
// One tab a chat (`agents`; ⇧⌘A, a row, a count). The list: its team by name, then its rounds, the newest first, the older
// ones a line each, a workflow's run among them by its phases; beside it the agent picked (agent-tab.js), or one at a time where the pane is narrow. Or its reports,
// one after another. Read from GET …/agents while the tab shows: past the summary's 40, each agent's PR, files and tokens too.
// One element, moved into its half, as the timeline's is.
const agentsOpen = new Set(); // chats with the tab, kept across a reload as the other tabs are (keepTabs)
const agentsAt = new Map(); // chat id → { id, view, open }: the agent picked, 'reports' or the list, the older rounds open
const AGS_POLL_MS = 4000;
const AGS_READ_MS = 10;
const AGS_FEW = 700; // a report's first words; a click opens the rest

const ags = {
  sid: null,
  data: null,
  whole: false,
  sig: '',
  why: '',
  auto: null,
  gen: 0,
  asking: 0,
  timer: 0,
  more: new Set(),
  md: new Map(), // a report's key → { of, rendered }: what it was drawn from, and as (agsMd)
  bar: null,
};

const agsAt = id => {
  if (!agentsAt.has(id)) agentsAt.set(id, {});
  return agentsAt.get(id);
};

/** A row's state as it is said: one at work that has gone silent is quiet. */
const agSt = row => (agQuiet(row) ? 'quiet' : row.st);
const agOut = row => row.st === 'run' || row.st === 'wait';

/** Whether the chat has run any, now or before, or has chats of its own to show there. */
const hasAgents = session =>
  !!(
    session.agentRows?.length ||
    session.agentAll?.length ||
    session.agents ||
    session.runs ||
    agentsOpen.has(session.id)
  ) || agKids(session).length > 0;

/** The tab, on `row` when one is named: a row, a count, the key and the menus all come here. */
function agOpen(session, row = null) {
  if (row && !AG_ID.test(String(row.id || ''))) return; // an id goes into a route's path (2026-11-06): an agent's, never `../`
  if (state.current !== session.id) openSession(session.id);
  const at = agsAt(session.id);

  if (row) {
    at.id = row.id;
    at.to = true; // brought into sight once it is in the list
    delete at.view;
  }

  if (!agentsOpen.has(session.id)) {
    agentsOpen.add(session.id);
    openNewTab(session, 'agents');
  } else setTab(session, 'agents');

  syncTerm(session);
  focusBoard();
  focusTerm();
}

function hotAgents() {
  const session = state.sessions.get(state.current);

  if (!session) return noChat();
  agOpen(session);
}

function hotAgentsKey() {
  return zoomAgain(key => key === 'agents') || hotAgents();
}

// ---- what the list is made of ----

const AGS_RANK = ['quiet', 'fail', 'run', 'wait', 'joined', 'idle', 'done', 'stop'];
const agsRank = row => AGS_RANK.indexOf(agSt(row));

/** An hour, its day before it when that is not today. */
const agsClock = (ts, day = dayOf(ts)) => `${dayOf(ts) === 'Today' ? '' : `${day} `}${hhmm(ts)}`;

/** When a round was out and how it ended, in words. */
function agsWhen(rows, run = null) {
  const count = st => rows.filter(row => row.st === st).length;
  const from = run?.at || rows.map(row => row.at).sort()[0];
  const done = count('done');

  if (run ? run.st === 'run' : rows.some(agOut)) {
    return `since ${agsClock(from, dayIn(from))}${done ? ` · ${done} done` : ''}`;
  }

  const to =
    run?.end ||
    rows
      .map(row => row.end)
      .sort()
      .at(-1);

  const bad = [
    [count('fail'), 'failed'],
    [count('stop'), 'stopped'],
  ].filter(([number]) => number);

  if (run && run.st !== 'done' && !bad.length) bad.push([1, AG_SAID[run.st]]); // the script's own end, no agent's

  const said = bad.length
    ? [...(done ? [[done, 'done']] : []), ...bad].map(([number, word]) => `${number} ${word}`).join(', ')
    : rows.length > 1
      ? 'all done'
      : 'done';

  return `${agsClock(from)}${hhmm(from) === hhmm(to) ? '' : `–${hhmm(to)}`} · ${said}`;
}

/** A workflow's run as a group: its agents under the phase each was in, a phase it has not reached said so. */
function agsRun(run, data, fresh) {
  const rows = data.agents
    .filter(row => row.run === run.id)
    .sort((left, right) => agsRank(left) - agsRank(right)) // by start already
    .map(row => ({ row, in: 0 }));

  const of = title => rows.filter(({ row }) => (row.phase || null) === title);
  const done = title => of(title).filter(({ row }) => row.st === 'done').length;

  const lines = [
    ...of(null),
    ...run.phases.flatMap(title => [
      {
        phase: title,
        said: of(title).length
          ? `${done(title)} of ${of(title).length} done`
          : run.st === 'run'
            ? 'not yet'
            : 'not reached',
      },
      ...of(title),
    ]),
  ];

  return {
    k: run.id,
    name: run.name,
    when: `workflow · ${agsWhen(
      rows.map(({ row }) => row),
      run,
    )}`,
    said: run.said,
    rows,
    lines,
    fresh: fresh || run.st === 'run',
  };
}

/** The list's groups, top first: { k, name, when, rows, fresh }; a run's `lines` are its rows and its phases' heads. A round's rows quiet first, each with the agents it
 *  started under it (`in`, how deep); older agents sent one after another share a group. */
function agsGroups(data) {
  const by = new Map(data.agents.map(row => [row.id, row]));
  const under = new Map();

  for (const row of data.agents) if (row.parent) under.set(row.parent, [...(under.get(row.parent) || []), row]);

  const nest = (row, depth = 0) => [
    { row, in: depth },
    ...(under.get(row.id) || []).flatMap(kid => nest(kid, depth + 1)),
  ];

  const lay = (rows, then) =>
    [...rows].sort((left, right) => agsRank(left) - agsRank(right) || then(left, right)).flatMap(row => nest(row));

  const byStart = (left, right) => String(left.at).localeCompare(String(right.at));
  const team = data.agents.filter(row => row.team);

  const groups = team.length
    ? [
        {
          k: 'team',
          name: 'Team',
          when: `${team.length} teammate${team.length === 1 ? '' : 's'}`,
          rows: lay(team, (left, right) => String(left.name).localeCompare(String(right.name))),
          fresh: true,
        },
      ]
    : [];

  let singles = [];

  const flush = () => {
    if (!singles.length) return;

    groups.push({
      k: singles.at(-1).id,
      name: singles.length === 1 ? '1 agent' : `${singles.length} sent one at a time`,
      when: agsWhen(singles),
      rows: singles.map(row => ({ row, in: 0 })),
      fresh: false,
    });

    singles = [];
  };

  const rounds = data.rounds.map(ids => ({ ids, run: null, at: by.get(ids[0])?.at }));

  const turns = [...rounds, ...(data.runs || []).map(run => ({ ids: [], run, at: run.at }))].sort((left, right) =>
    String(right.at).localeCompare(String(left.at)),
  );

  turns.forEach(({ ids, run }, index) => {
    if (run) {
      flush();
      groups.push(agsRun(run, data, !index));
      return;
    }

    const rows = lay(ids.map(id => by.get(id)).filter(Boolean), byStart);
    const all = rows.map(({ row }) => row); // those they started too: as many as the card's line says
    const out = all.some(agOut);

    if (index && all.length === 1 && !out) {
      singles.push(all[0]);
      return;
    }

    flush();

    groups.push({
      k: ids[0],
      name: `${all.length} agent${all.length === 1 ? '' : 's'}`,
      when: agsWhen(all),
      rows,
      fresh: !index || out,
    });
  });

  flush();
  return groups;
}

/** A PR an agent opened, as the chat holds it, else as its link says it. */
const agPr = (session, url) =>
  (session.prs || []).find(pr => pr.url === url) || {
    url,
    label: url.replace(/^.*?\/([^/]+)\/pull\/(\d+).*$/, '$1#$2'),
    number: Number(url.split('/').pop()),
  };

/** The PRs that are an agent's: those it opened, and the chat's PR on its worktree's branch. */
const agPrs = (session, row, urls = row.prs) => [
  ...new Map(
    [
      ...(urls || []).map(url => agPr(session, url)),
      ...(row.branch ? (session.prs || []).filter(pr => !pr.refs?.fork && pr.refs?.head === row.branch) : []),
    ].map(pr => [pr.url, pr]),
  ).values(),
];

/** How long, or since when: what moves with the clock is an age (fillAges), never in the markup. */
function agsAge(row) {
  const st = agSt(row);

  return st === 'run' || st === 'wait'
    ? `<em data-at="${esc(row.at)}"></em>`
    : st === 'quiet'
      ? `<em class="q">quiet <span data-at="${esc(row.lastAt)}"></span></em>`
      : st === 'idle'
        ? `<em>idle <span data-at="${esc(row.lastAt)}"></span></em>`
        : st === 'done'
          ? `<em>${agDur(Date.parse(row.end) - Date.parse(row.at))}</em>`
          : `<em>${esc(AG_SAID[st] || '')}</em>`;
}

function agsRowHtml(row, depth, session, pick) {
  const [pr] = agPrs(session, row);
  const st = agSt(row);

  return `<button type="button" class="agsw" data-ag="${esc(row.id)}" data-st="${st}" aria-pressed="${row.id === pick}"${depth ? ` style="--in:${Math.min(depth, 3)}"` : ''}${row.st === 'joined' ? ' disabled' : ''}><i class="agd" aria-hidden="true"></i><span class="agsm"><b>${row.name ? `${esc(row.name)}${row.asked ? ' · ' : ''}` : ''}${esc(row.asked || (row.name ? '' : 'An agent'))}</b><small>${row.st === 'joined' ? 'Nothing asked of it yet' : agNow(row, session)}</small></span><span class="agse">${pr ? pchip(session, pr) : ''}<span class="vh">${esc(AG_SAID[st] || '')}</span>${agsAge(row)}</span></button>`;
}

/** A chat it started, or one made from an agent of it: its own state and last words, a press the chat itself. */
function agsKidHtml([link, chat]) {
  const pr = subPr(chat);

  return `<button type="button" class="agsw" data-chat="${esc(chat.id)}" title="${esc(SUB_KINDS[link.k][1])}"><i class="gpst" data-rank="${esc(rankOf(chat))}" aria-hidden="true"></i><span class="agsm"><b>${ticks(esc(chat.title || 'A new chat'))}</b><small${asking(chat) ? ' class="fail"' : ''}>${ticks(esc((asking(chat) ? askWhat(chat) : chat.lastReply || chat.lastPrompt) || ''))}</small></span><span class="agse">${pr ? pchip(chat, pr) : ''}<span class="vh">${esc(LANES[rankOf(chat)]?.[0] || '')}</span>${chat.lastActivity ? `<em data-at="${esc(chat.lastActivity)}"></em>` : ''}</span></button>`;
}

const agsHeadHtml = (group, open) =>
  group.fresh
    ? `<div class="agsg"><b>${esc(group.name)}</b><span>${esc(group.when)}</span></div>`
    : `<button type="button" class="agsg" data-round="${esc(group.k)}" aria-expanded="${open}">${AG_CARET}<b>${esc(group.name)}</b><span>${esc(group.when)}</span>${open ? '' : `<small>${esc(group.said || group.rows[0]?.row.asked || group.rows[0]?.row.name || 'An agent')}${!group.said && group.rows.length > 1 ? `, +${group.rows.length - 1} more` : ''}</small>`}</button>`;

/** The agent on show: the one picked, else the one the list would have you look at first, held while the tab shows. */
function agsPick(session, groups) {
  const { id } = agsAt(session.id);

  if (id) return id;
  const rows = groups.flatMap(group => group.rows.map(({ row }) => row)).filter(row => row.st !== 'joined');

  if (!rows.some(row => row.id === ags.auto)) ags.auto = rows[0]?.id || null;
  return ags.auto;
}

// ---- its reports ----

/** The first words of a report, cut where a line ends. */
function agsFirst(text) {
  if (text.length <= AGS_FEW) return text;
  const at = text.lastIndexOf('\n', AGS_FEW);

  return at > AGS_FEW / 3 ? text.slice(0, at) : `${text.slice(0, AGS_FEW).replace(/\s+\S*$/, '')}…`;
}

/** Each thing an agent told the chat, the newest first: a report; a teammate's messages, its last word if it sent none. */
function agsReports(data) {
  return data.agents
    .flatMap(row => {
      const told = row.told || [];

      if (row.mate && told.length) {
        return told.map(({ ts, text }, index) => ({
          k: `${row.id}:${index}`,
          row,
          at: ts || row.lastAt,
          text,
          of: told.length > 1 ? `message ${index + 1} of ${told.length}` : '',
        }));
      }

      return row.end && row.report ? [{ k: row.id, row, at: row.end, text: row.report, of: '' }] : [];
    })
    .sort((left, right) => String(right.at).localeCompare(String(left.at)));
}

/** A report's words drawn: kept while they, and what md() writes into their links, are the same. The chat's every step
 *  draws the view again. */
function agsMd(key, text, cwd) {
  const of = [cwd, editor().name, ...CLAIMS.keys(), text].join('\n');

  if (ags.md.get(key)?.of !== of) ags.md.set(key, { of, rendered: md(text, cwd) });
  return ags.md.get(key).rendered;
}

function agsReportHtml({ k, row, at, text, of }, session) {
  const open = ags.more.has(k);
  const first = agsFirst(text);
  const rendered = agsMd(k, open ? text : first, session.cwd);
  const [pr] = agPrs(session, row);
  const took = row.mate ? '' : agDur(Date.parse(row.end) - Date.parse(row.at));
  const foot = [took, row.tokens ? `${agTok(row.tokens)} tokens` : '', of].filter(Boolean).join(' · ');

  return `<h4 data-st="${agSt(row)}"><i class="agd" aria-hidden="true"></i><button type="button" class="agsto" data-ag="${esc(row.id)}" title="Its steps and what it was asked">${agAsked(row)}</button>${pr ? prLink(session, pr) : ''}<time data-at="${esc(at)}"></time></h4><div class="text ${rendered.cls}">${rendered.html}</div>${first === text ? '' : `<button type="button" class="agsrest" data-more="${esc(k)}" aria-expanded="${open}">${open ? 'Show less' : 'Read the rest'}</button>`}<p class="agsf">${esc(foot)}</p>`;
}

// ---- drawing ----

/** Rows into a box by key: one whose markup is what it was keeps its node, its focus and its place. */
function agsPut(box, items, words = false) {
  const had = new Map([...box.children].map(child => [child.dataset.k, child]));
  let at = box.firstElementChild;

  for (const { k, html, cls = '' } of items) {
    let el = had.get(k);

    if (!el) {
      el = document.createElement('div');
      el.dataset.k = k;
      if (cls) el.className = cls;
    }

    had.delete(k);

    if (el._drawn !== html) {
      const focused = el.contains(document.activeElement);

      el._drawn = html;
      el.replaceChildren(words ? htmlNodes(html) : tplOf(html));
      if (focused) /** @type {HTMLElement} */ (el.querySelector('button'))?.focus({ preventScroll: true });
    }

    if (el !== at) box.insertBefore(el, at);
    else at = at.nextElementSibling;
  }

  for (const child of had.values()) child.remove();
}

const tplOf = html => {
  const template = document.createElement('template');

  template.innerHTML = html;
  return template.content;
};

/** How many of each, as the tab's bar says them: its parts. */
function agsSaid(rows) {
  const count = st => rows.filter(row => agSt(row) === st).length;

  return [
    [count('run'), 'at work'],
    [count('quiet'), 'quiet', 'q'],
    [count('wait'), 'waiting'],
    [count('fail'), 'failed', 'bad'],
    [count('idle'), 'idle'],
    [count('done'), 'done'],
  ]
    .filter(([number]) => number)
    .map(([number, word, tone]) => (tone ? `<b class="${tone}">${number} ${word}</b>` : `${number} ${word}`));
}

function agsDraw(session) {
  const el = $('#agv');
  const kids = agKids(session);
  const at = agsAt(session.id);
  const reports = at.view === 'reports';
  const data = ags.data;

  el.dataset.view = reports ? 'reports' : 'list';

  const view = (id, words, on, tip) => ({
    id,
    t: words,
    on,
    tip,
    fn: () => {
      if (id === 'reports') at.view = 'reports';
      else delete at.view;
      agsAnew(session);
    },
  });

  ags.bar.set({
    lead: [
      view('list', 'List', !reports, 'Its rounds, and beside them the agent you pick'),
      view('reports', 'Reports', reports, 'What each told the chat, one after another'),
    ],
    sub: [
      ...(data ? agsSaid(data.agents) : []),
      ...(kids.length ? [`${kids.length} chat${kids.length === 1 ? '' : 's'}`] : []),
    ],
  });

  const none = !data
    ? ags.why || 'Reading its agents…'
    : data.agents.length || kids.length
      ? ''
      : 'This chat has started no agents.';

  el.classList.toggle('none', !!none);
  setHtml(el.querySelector('.agsnone'), none ? `<p>${esc(none)}</p>` : '');
  if (none) return;

  if (reports) {
    const told = ags.whole ? agsReports(data) : [];
    const out = data.agents.filter(agOut).length;
    const box = el.querySelector('.agsr');

    agsPut(
      box,
      [
        ...told.map(one => ({ k: one.k, cls: 'agsa', html: agsReportHtml(one, session) })),
        ...(!ags.whole || data.reading
          ? [{ k: '_', html: '<p class="agsf">Reading the reports…</p>' }]
          : !told.length
            ? [{ k: '_', html: '<p class="agsf">No report yet.</p>' }]
            : out
              ? [{ k: '_', html: `<p class="agsf">${out} still at work.</p>` }]
              : []),
      ],
      true,
    );

    fillAges(box);
    return;
  }

  const groups = agsGroups(data);
  const pick = agsPick(session, groups);
  const box = el.querySelector('.agsl');

  el.toggleAttribute('data-one', !!at.id);

  agsPut(box, [
    ...(kids.length
      ? [
          { k: '_chats', html: '<div class="agsg"><b>Chats it started</b></div>' },
          ...kids.map(kid => ({ k: kid[1].id, html: agsKidHtml(kid) })),
        ]
      : []),
    ...groups.flatMap(group => {
      const open =
        group.fresh || !!at.open?.includes(group.k) || (!!at.id && group.rows.some(({ row }) => row.id === at.id));

      return [
        { k: `_${group.k}`, html: agsHeadHtml(group, open) },
        ...(open
          ? (group.lines || group.rows).map(({ row, in: depth, phase, said }) =>
              phase
                ? {
                    k: `_${group.k}:${phase}`,
                    html: `<div class="agsp"><b>${esc(phase)}</b><span>${esc(said)}</span></div>`,
                  }
                : { k: row.id, html: agsRowHtml(row, depth, session, pick) },
            )
          : []),
      ];
    }),
  ]);

  fillAges(box);

  if (at.to && data.agents.some(row => row.id === at.id)) {
    delete at.to;
    box.querySelector('.agsw[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  agvShow(session, pick);
}

async function agsRead() {
  clearTimeout(ags.timer);
  ags.timer = 0;
  const { sid, gen } = ags;
  const session = state.sessions.get(sid);

  if (!session || $('#agv').hidden || ags.asking === gen) return;
  const whole = agsAt(sid).view === 'reports';

  if (!document.hidden) {
    ags.asking = gen;

    try {
      const data = await api('GET', `/api/sessions/${sid}/agents${whole ? '?reports' : ''}`);

      if (gen !== ags.gen) return;
      Object.assign(ags, { data, whole, why: '' });
    } catch (error) {
      if (gen !== ags.gen) return;
      ags.why = `Its agents could not be read: ${error.message}`;
    } finally {
      if (ags.asking === gen) ags.asking = 0;
    }
  }

  agsDraw(state.sessions.get(sid) || session);

  if (ags.data?.reading) ags.timer = setTimeout(agsRead, AGS_READ_MS);
  else if (
    ags.why ||
    document.hidden ||
    ags.data?.agents.some(agOut) ||
    ags.data?.runs?.some(run => run.st === 'run')
  ) {
    ags.timer = setTimeout(agsRead, AGS_POLL_MS);
  }
}

/** Read again from the start: another chat, the other view. */
function agsAnew(session) {
  ags.gen++;

  if (ags.sid !== session.id) {
    Object.assign(ags, { sid: session.id, data: null, whole: false, why: '', auto: null });
    ags.md.clear();
  }

  agsDraw(session);
  agsRead();
}

function placeAgents(session, place) {
  const el = $('#agv');
  const half = session ? place.indexOf('agents') : -1;

  if (half < 0) {
    el.hidden = true;
    clearTimeout(ags.timer);
    ags.timer = 0;
    agvStop();
    return;
  }

  if (!el.firstElementChild) {
    el.innerHTML =
      '<div class="agsh"></div><div class="agsnone"></div><div class="agsb"><div class="agsl"></div><section class="agso" aria-label="The agent picked"><div class="agvh"></div><div class="agvlog"></div></section></div><div class="agsr"></div>';

    ags.bar = tabBar(el.querySelector('.agsh'), {}, 'agents');
  }

  const host = $(GEL[half].body);

  if (el.parentElement !== host) {
    const kept = [...el.querySelectorAll('.agsl, .agvlog, .agsr')].map(box => [box, box.scrollTop]);

    host.insertBefore(el, host.firstChild);
    for (const [box, top] of kept) box.scrollTop = top;
  }

  const was = el.hidden;

  const sig = JSON.stringify([
    session.alive,
    session.agents,
    session.runs,
    (session.agentRows || []).map(row => [row.id, row.st, row.end]),
  ]);

  el.hidden = false;

  if (ags.sid !== session.id || was) {
    ags.auto = null;
    ags.sig = sig;
    agsAnew(session);
    return;
  }

  agsDraw(session);

  if (ags.sig !== sig) {
    ags.sig = sig;
    agsRead();
  } // one started or ended: now, not at the next look
}

/** One of its chats moved: their rows, while the list shows. */
function agsKidsSoon(session) {
  if (ags.sid === session.id && !$('#agv').hidden) agsDraw(session);
}

$('#agv').addEventListener('click', event => {
  const session = state.sessions.get(ags.sid);
  const target = /** @type {HTMLElement} */ (event.target);

  if (!session) return;
  const at = agsAt(session.id);
  const on = selector => /** @type {HTMLElement} */ (target.closest(selector));

  if (on('[data-chat]')) return openSession(on('[data-chat]').dataset.chat, { locate: true });

  if (on('[data-round]')) {
    const key = on('[data-round]').dataset.round;
    const open = on('[data-round]').getAttribute('aria-expanded') === 'true';

    at.open = [...(at.open || []).filter(other => other !== key), ...(open ? [] : [key])];
    if (open) delete at.id; // the one picked holds its round open
  } else if (on('[data-more]')) {
    const key = on('[data-more]').dataset.more;

    if (!ags.more.delete(key)) ags.more.add(key);
  } else if (on('.agsback')) delete at.id;
  else if (on('.agsw, .agsto')) {
    at.id = on('.agsw, .agsto').dataset.ag;
    at.to = true;
    delete at.view;
  } else if (on('[data-act]')) return agAct(session, on('[data-act]'));
  else return;

  agsDraw(session);
  keepTabsSoon();
});
