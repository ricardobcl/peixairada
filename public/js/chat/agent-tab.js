// ---- one agent, in its chat's Sub-agents tab (agents-tab.js) --------------------------------------------------------------
// Claude's own view of what it did, drawn as the chat's is (entryHtml, the tool rows), read a piece at a time from
// GET …/agents/:id?after=n while it shows and the agent works; over it what it is, what it made and what can be asked of
// it. Nothing is said to an agent from here: a button types the ask into its chat's Claude, unsent.
const AGV_POLL_MS = 2500;
const AGV_FILES = 6;

const agv = {
  key: null,
  sid: null,
  id: null,
  n: 0,
  run: [],
  group: null,
  drawnRun: 0,
  timer: 0,
  gen: 0,
  asking: 0,
  info: null,
  files: false,
  gone: false,
};

/** The agent on show, as the tab's list has it, else as its chat's rows do: one of a round before, or a claude before. */
function agvRow(session, id = agv.id) {
  const is = row => row.id === id;

  return (
    (ags.sid === session.id && ags.data?.agents.find(is)) ||
    session.agentRows?.find(is) ||
    session.agentAll?.find(is) ||
    null
  );
}

/** Why the chat's Claude cannot be typed to from here, or ''. */
const agFar = session =>
  drawerOf(session)
    ? ''
    : session.alive
      ? 'Its chat runs outside the board, out of its reach'
      : 'No claude runs on its chat';

const agWho = row => row.name || row.asked || row.id;

/** What can be asked of an agent: through its chat's Claude, the words each types, for you to finish and send; or, of one
 *  that has ended, a chat of its own (`make`), wherever its chat runs. */
const agAsks = row =>
  row.end && row.st !== 'idle'
    ? [
        ...(row.run ? [] : [{ act: 'ask', t: 'Ask it more…', say: `Ask the agent “${agWho(row)}”: ` }]),
        { act: 'chat', t: 'Make it a chat', make: true },
      ]
    : row.run
      ? [] // its script's: Claude has no word with it
      : [
          { act: 'tell', t: 'Tell it…', say: `Tell the agent “${agWho(row)}”: ` },
          { act: 'stop', t: 'Stop', say: `Stop the agent “${agWho(row)}”.` },
        ];

/** An ask typed into the chat's Claude, there for you to finish and send. */
async function agSay(session, words, at) {
  const far = agFar(session);

  if (far) return note(at, far, true);
  if (state.current !== session.id) await openSession(session.id);
  showChat(session);
  syncTerm(session);
  const no = await drawerType(session, words, false);

  if (no) note(at, `Not typed: ${no}`, true);
  else focusTerm();
}

/** A chat from an agent that has ended: in its chat's folder, its first prompt what it was asked and what it reported. */
async function agMake(session, row, at) {
  let made;

  try {
    made = await withCheckout(`agent:${row.id}`, () =>
      api('POST', `/api/sessions/${session.id}/agents/${encodeURIComponent(row.id)}/chat`, {
        asked: row.asked || row.name || '',
        ...termSize(),
      }),
    );
  } catch (error) {
    return note(at, `Could not start a chat: ${error.message}`, true);
  }

  await openSession(made.sessionId, { locate: true });
}

function agAct(session, button) {
  const row = agvRow(session);
  const ask = row && agAsks(row).find(({ act }) => act === button.dataset.act);

  if (ask?.make) agMake(session, row, button);
  else if (ask) agSay(session, ask.say, button);
  else if (button.dataset.act === 'files') {
    agv.files = !agv.files;
    agvHead(session);
  }
}

/** The files it wrote, by its edits: what a command of its wrote is not known. */
function agvFilesHtml(session, files) {
  if (!files.length) return '';
  const shown = agv.files ? files : files.slice(0, AGV_FILES);

  const file = ({ path, made }) =>
    `<a class="agvf" href="${esc(fileUrl(path))}" title="${esc(`${path}\nclick: open it in ${editor().name}`)}">${made ? '<b title="It made this file">+</b> ' : ''}${esc(pathTail(path, session.cwd))}</a>`;

  return `<div class="agvfs">${shown.map(file).join('')}${files.length > AGV_FILES ? `<button type="button" class="agsrest" data-act="files" aria-expanded="${agv.files}">${agv.files ? 'Fewer' : `${files.length - AGV_FILES} more`}</button>` : ''}</div>`;
}

/** The agent's head: its state, its time, what it made, its buttons. True while it is out. */
function agvHead(session) {
  const el = $('#agv');
  const row = agvRow(session);
  const st = row ? agSt(row) : 'done';
  const out = st === 'run' || st === 'quiet' || st === 'wait';
  const info = agv.info;
  const by = row?.parent && agvRow(session, row.parent);
  const far = agFar(session);
  const tokens = info?.tokens || row?.tokens;

  const said =
    st === 'done' && row?.end
      ? `done in ${agDur(Date.parse(row.end) - Date.parse(row.at))}`
      : st === 'run' || st === 'wait'
        ? `${AG_SAID[st]} <span data-at="${esc(row.at)}"></span>`
        : st === 'quiet' || st === 'idle'
          ? `<span class="${st}">${AG_SAID[st]} <span data-at="${esc(row.lastAt)}"></span></span>`
          : st === 'fail'
            ? `<span class="fail">${esc(row?.why || 'It ended on an error')}</span>`
            : esc(AG_SAID[st] || 'done');

  const more = [
    tokens ? `${agTok(tokens)} tokens` : '',
    row?.kind && row.kind !== row.name ? esc(row.kind) : '',
    row?.branch ? `on <code>${esc(row.branch)}</code>` : '',
    by ? `started by “${esc(agWho(by))}”` : '',
  ].filter(Boolean);

  const prs = row
    ? agPrs(session, row, info?.prs || row.prs).map(
        pr =>
          `<span class="agvpr">${prLink(session, pr)}${pr.state ? `<span>${esc(pr.state.toLowerCase())}</span>` : ''}</span>`,
      )
    : [];

  const files = agvFilesHtml(session, info?.files || []);

  const html = `<button type="button" class="agsback">‹ All of them</button><div class="agvt" data-st="${st}"><i class="agd" aria-hidden="true"></i><b>${esc(row ? [row.name, row.asked].filter(Boolean).join(' · ') || 'An agent' : 'An agent')}</b></div><div class="say">${[said, ...more].join(' · ')}</div>${
    row && agAsks(row).length
      ? `<div class="agvacts">${agAsks(row)
          .map(
            ({ act, t: word, make }) =>
              `<button type="button" data-act="${act}"${make ? ' title="A new chat in this folder, from what it was asked and what it reported"' : far ? ` class="off" aria-disabled="true" title="${esc(far)}"` : ' title="Typed into the chat’s Claude — ⏎ is yours"'}>${word}</button>`,
          )
          .join('')}</div>`
      : ''
  }${prs.length || files ? `<div class="agvmade">${prs.join('')}${files}</div>` : ''}`;

  el.classList.toggle('working', out);
  const head = el.querySelector('.agvh');

  if (setHtml(head, html)) fillAges(head);
  return out;
}

function agvAdd(entries, session) {
  const log = $('#agv .agvlog');
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const cwd = session.cwd;

  for (const entry of entries) {
    if (entry.kind === 'tool_result' && entry.toolUseId) {
      toolRes.set(entry.toolUseId, !!entry.isError);
      const mark = log.querySelector(`.tst[data-tu="${CSS.escape(entry.toolUseId)}"]`);

      if (mark) mark.className = `tst ${toolMark(entry.toolUseId)}`;
    }
  }

  const group = () => {
    if (!agv.run.length || agv.drawnRun === agv.run.length) return;

    if (!agv.group) {
      const fragment = htmlNodes(toolGroupHtml(agv.run), cwd);

      agv.group = fragment.firstElementChild;
      agv.group.open = true;
      log.append(fragment);
    } // nearly all it does: open, unlike the chat's
    else {
      agv.group.append(
        htmlNodes(
          agv.run
            .slice(agv.drawnRun)
            .map(entry => entryHtml(entry))
            .join(''),
          cwd,
        ),
      );

      agv.group.querySelector(':scope > summary').innerHTML = toolSummaryHtml(agv.run);
    }

    agv.drawnRun = agv.run.length;
  };

  for (const entry of entries) {
    if (entry.kind === 'tool_use' || entry.kind === 'tool_result') {
      agv.run.push(entry);
      continue;
    }

    group();
    agv.run = [];
    agv.group = null;
    agv.drawnRun = 0;
    const fragment = htmlNodes(entryHtml(entry), cwd);

    if (entry.role === 'user') {
      const who = fragment.querySelector('.who span');

      if (who) {
        who.textContent = agvRow(session)?.parent
          ? 'The agent that started it asked'
          : agvRow(session)?.run
            ? 'Its workflow asked'
            : 'The chat asked';
      }
    } // not your words: Claude's, to its agent
    else if (entry.report || entry.told) {
      fragment.querySelector('.who span').textContent = entry.report ? 'Its report' : 'It told the chat';
      fragment.firstElementChild.classList.add('said');
    }

    log.append(fragment);
  }

  group();
  agv.n += entries.length;
  if (stick) log.scrollTop = log.scrollHeight;
}

/** Whether the agent's side is on screen: in a narrow pane the list has the room till one is picked. */
const agvSeen = () => !$('#agv').hidden && !!$('#agv .agso')?.getClientRects().length;

async function agvPoll() {
  clearTimeout(agv.timer);
  agv.timer = 0;

  const { sid, id, gen, n: count } = agv;
  const session = state.sessions.get(sid);

  if (!session || !id || !agvSeen() || agv.asking === gen) return; // one ask at a time: two would draw it twice

  if (!document.hidden) {
    agv.asking = gen;

    try {
      const data = await api('GET', `/api/sessions/${sid}/agents/${encodeURIComponent(id)}?after=${count}`);

      if (gen !== agv.gen) return; // another agent's by now
      agv.info = data;
      if (data.entries?.length) agvAdd(data.entries, session);
    } catch (error) {
      if (gen === agv.gen && error.status === 404) {
        agv.gone = true;
        $('#agv .agvlog').textContent = 'Its transcript is gone.';
        return;
      }
    } finally {
      if (agv.asking === gen) agv.asking = 0;
    }
  }

  if (gen !== agv.gen) return;
  const out = agvHead(state.sessions.get(sid) || session);

  if (out || agvUnread()) agv.timer = setTimeout(agvPoll, AGV_POLL_MS);
}

function agvStop() {
  clearTimeout(agv.timer);
  agv.timer = 0;
}

/** `id`'s agent on the tab's right: read from its start when it is another. */
function agvShow(session, id) {
  const key = id && `${session.id}:${id}`;

  if (agv.key !== key) {
    agvStop();

    Object.assign(agv, {
      key,
      sid: session.id,
      id,
      n: 0,
      run: [],
      group: null,
      drawnRun: 0,
      gen: agv.gen + 1,
      info: null,
      files: false,
      gone: false,
    });

    $('#agv .agvlog').replaceChildren();
    $('#agv .agvh').replaceChildren();
    $('#agv .agvh')._drawn = null;
    if (!id) return;
    agvHead(session);
    agvPoll();
  } else if (id && (agvHead(session) || agvUnread()) && !agv.timer) agvPoll();
}

/** Nothing of it drawn yet: picked by the list itself while its side was out of sight. */
const agvUnread = () => !agv.n && !agv.gone;

new ResizeObserver(() => {
  if (agv.id && !agv.timer && agvUnread()) agvPoll();
}).observe($('#agv')); // a pane made wide enough for both: the agent's side has come into sight
