// ---- a question answered from its node (2026-11-24; Settings › Space › Answer from the node, `prefs.spAnswer`) -------
// The line that asks reaches the transcript only with its answer, so the question is read off the drawer's own screen:
// a read-only xterm per asking chat whose claude runs in a drawer here (mountMini into a hidden host, `sp.minis`, never a
// resize), parsed for Claude Code's select — the question above, numbered answers, a description under each (`spAskOf`,
// `sp.asks`). The node's pill opens the panel (`#spaskp`); a digit or a click is that key on the same socket — the chat's
// own drawer; an answer that wants words (Type something, tell Claude…) opens the chat after.
// A screen that does not parse is shown as its text, the keys still going. A chat asking elsewhere: a pill saying where.
// A number answers the one question it was pressed on, and nothing is sent after it: Claude Code takes the number alone,
// and its next question can be up, in the same words, before a second key lands. But where it takes several answers a
// number only ticks one and nothing here submits them: that question is read here and answered in the chat (`many`).
const SP_OPT = /^(\s*)(?:([❯›>▶])\s*)?(\d{1,2})[.)]\s+(\S.*?)\s*$/;
const SP_HINT = /enter to|esc to|↑\/↓|to navigate|to select|tab to|ctrl\+/i;

const SP_RULE = /^[─━═╌┄╭╮╰╯┌┐└┘-]{4,}$/;
const SP_DASH = /^╌{4,}$/;
const SP_EDGE = /^[─▔]{4,}$/;
const SP_TOP = /^▔{4,}$/; // a plan's dialog, which scrolls within it: an arrow ends its first or last row
const SP_ARROW = /\s{2,}[↑↓]$/;
const SP_TICKED = /^\[.\]\s/u;
const SP_WORDS = /type something|tell claude|chat about/i;

/** The screen's lines, a row the terminal wrapped joined to the one before; a box's side bars off. */
const spScreen = xt => {
  const buffer = xt.buffer.active;
  const out = [];

  for (let row = 0; row < xt.rows; row++) {
    const line = buffer.getLine(buffer.viewportY + row);
    const text = (line?.translateToString(true) || '').replace(/^\s*[│┃]\s?/, '').replace(/\s*[│┃]\s*$/, '');

    if (line?.isWrapped && out.length) out[out.length - 1] += text;
    else out.push(text);
  }

  return out;
};

/** What a question is about, from the rule over it up: the block Claude Code draws between two ╌ lines — the command, the
 *  diff, the address, the plan — line for line, and its title, down from the dialog's edge. `cut`: its start is off the
 *  screen; `more`: its end is, as a plan's longer than the drawer is till it is scrolled. Null where there is none, as over
 *  a question of Claude's own. */
function spAboutOf(lines, over) {
  let end = over;

  while (end >= 0 && (!lines[end].trim() || /^─+$/.test(lines[end].trim()))) end--; // a plan's question has a rule of its own
  if (end < 0) return null;
  const more = !SP_DASH.test(lines[end].trim());
  const edge = lines.slice(0, end).findLastIndex(line => SP_TOP.test(line.trim()));

  if (more && edge < 0) return null;

  const start = more
    ? lines.findIndex((line, row) => row > edge && row <= end && SP_DASH.test(line.trim()))
    : lines.slice(0, end).lastIndexOf(lines[end]);

  const title = [];

  for (let row = start - 1; row >= 0 && title.length < 4 && !SP_EDGE.test(lines[row].trim()); row--) {
    if (lines[row].trim()) title.unshift(lines[row].trim());
  }

  const block = lines
    .slice((start < 0 ? edge : start) + 1, more ? end + 1 : end)
    .map(line => line.replace(SP_ARROW, '').trimEnd());

  const indent = Math.min(...block.filter(Boolean).map(line => line.search(/\S/)));

  return {
    title: title.join(' · '),
    text: block
      .map(line => line.slice(indent))
      .join('\n')
      .replace(/^\n+|\n+$/g, ''),
    cut: start < 0,
    more,
  };
}

/** Where the rest of it is, when its drawer's screen has not all of it. */
const askCutSaid = ({ cut, more }) =>
  cut || more
    ? `It ${[cut && 'starts above', more && 'goes on below'].filter(Boolean).join(' and ')} what its drawer shows: open the chat to read it whole.`
    : '';

/** What it is about, drawn over the question wherever it is answered from: to the letter, or that some of it is not here. */
const askAboutHtml = ({ about }) =>
  about
    ? `<div class="askon">${about.title ? `<p>${esc(about.title)}</p>` : ''}<pre tabindex="0" aria-label="What it asks about">${esc(about.text)}</pre>${askCutSaid(about) && `<p>${askCutSaid(about)}</p>`}</div>`
    : '';

/** Claude Code's question as its screen has it: { q, about, opts: [{ k, t, d }] }, or null. The last run of answers 1, 2,
 *  3… down the screen; a description the indented lines under one; the question the lines over the first, down from the
 *  block it is about (spAboutOf), else two paragraphs at most, the header of its tabs and rules left out. */
function spAskOf(lines) {
  let start = -1;

  for (let row = lines.length - 1; row >= 0; row--) {
    const match = SP_OPT.exec(lines[row]);

    if (match && match[3] === '1') {
      start = row;
      break;
    }
  }

  if (start < 0) return null;
  const opts = [];
  let cur = null;

  for (let row = start; row < lines.length; row++) {
    const line = lines[row];
    const match = SP_OPT.exec(line);

    if (match && +match[3] === opts.length + 1) {
      opts.push((cur = { k: +match[3], t: match[4], d: [], on: !!match[2] }));
      continue;
    }

    if (!line.trim()) continue;
    if (SP_HINT.test(line) || SP_RULE.test(line.trim())) break;
    if (cur && /^\s{2,}/.test(line)) cur.d.push(line.trim());
    else break;
  }

  if (opts.length < 2) return null;
  const paras = [[]]; // from the first answer up: a paragraph's lines one sentence
  const over = lines.slice(0, start).findLastIndex(line => SP_RULE.test(line.trim()));
  const about = spAboutOf(lines, over);

  for (let row = start - 1, taken = 0; row > over && (about || taken < 10); row--) {
    const line = lines[row].trim();

    if (!line) {
      if (paras[0].length) {
        if (paras.length === 2 && !about) break;
        paras.unshift([]);
      }

      continue;
    }

    if (SP_HINT.test(line)) break;
    if (/^(?:[☐☒✔◻■□]|Ask(?: · | {2}))/.test(line)) continue;
    paras[0].unshift(line);
    taken++;
  }

  const question = paras
    .filter(paragraph => paragraph.length)
    .map(paragraph => paragraph.join(' '))
    .join('\n');

  return {
    q: question,
    about,
    many: opts.some(option => SP_TICKED.test(option.t)),
    opts: opts.map(option => ({ k: option.k, t: option.t, d: option.d.join(' ') })),
    sel: opts.find(option => option.on)?.k || 0,
  }; // sel: the ringed one
}

/** The answers of a question that takes several, as the chat has them ticked: read here, pressed there. */
const askManyHtml = (ask, cls) =>
  `<pre class="${cls}">${esc(ask.opts.map(option => option.t).join('\n'))}</pre><p class="${cls}n">It takes several answers: tick them in the chat, and submit them there.</p>`;

/** Whether two reads of a screen are of one question: what it is about too, since the words over two commands are the same. */
const sameAsk = (one, other) =>
  one && other
    ? one.q === other.q &&
      one.about?.title === other.about?.title &&
      one.about?.text === other.about?.text &&
      one.opts.length === other.opts.length &&
      one.opts.every((option, index) => option.t === other.opts[index].t)
    : !one && !other;

function spAskPill(session) {
  if (prefs.spAnswer === false || !asking(session)) return '';
  const term = spDrawer(session);

  if (!term) {
    return `<span class="spask off" title="${esc(`It asks in ${entryLabel(session)} — answer it there, or take it over here (⌥⌘C)`)}">? In ${esc(entryLabel(session))}</span>`;
  }

  return `<span class="spask" role="button" tabindex="-1" data-tid="${esc(term.id)}" aria-haspopup="dialog" aria-expanded="false" title="Its question (⏎ on the node)">? <span class="spakn">Answer</span></span>`;
}

// the drawer a question is read from; the harness's stand-in (`window.peixSpDrawer`, by chat) where no drawer can run
const spDrawer = session => drawerOf(session) || window.peixSpDrawer?.[session.id] || null;

const spMiniHost = () =>
  document.getElementById('spminis') ||
  document.body.appendChild(Object.assign(document.createElement('div'), { id: 'spminis', ariaHidden: 'true' }));

/** A hidden xterm for each asking chat in a drawer here; the rest let go. Read every 400 ms while any is up. */
function spMinis(list) {
  if (prefs.space && prefs.spAnswer !== false) {
    for (const session of list) {
      const term = asking(session) && spDrawer(session);

      if (term) mountMini(sp.minis, spMiniHost(), term);
    }
  }

  sweepMinis(sp.minis);
  if (sp.ask && !sp.minis.has(sp.ask.tid)) spAskClose();
  clearInterval(sp.askT);
  sp.askT = sp.minis.size ? setInterval(spAskRead, 400) : 0;
  spAskRead();
}

function spAskRead() {
  for (const [tid, mini] of sp.minis) {
    const lines = spScreen(mini.xt);

    sp.asks.set(tid, { lines, ask: spAskOf(lines) });
  }

  for (const tid of [...sp.asks.keys()]) if (!sp.minis.has(tid)) sp.asks.delete(tid);

  for (const pill of document.querySelectorAll('#spgrid .spask[data-tid]')) {
    const ask = sp.asks.get(pill.dataset.tid)?.ask;
    const said = ask ? `${ask.opts.length} answers` : 'Answer';

    const label = pill.querySelector('.spakn');

    if (label && label.textContent !== said) label.textContent = said;
    pill.setAttribute('aria-expanded', String(sp.ask?.tid === pill.dataset.tid));
  }

  if (sp.ask) spAskDraw();
}

function spAskDraw() {
  const el = $('#spaskp');
  const panel = sp.ask;
  const read = sp.asks.get(panel.tid);
  const ask = read?.ask;

  const late = !ask && performance.now() - panel.at > 1500;
  const rows = ask && !ask.many ? ask.opts : [];

  panel.n = rows.length;
  panel.keys = rows.length || (late ? 9 : 0); // nothing is pressed on a screen not read yet
  panel.many = !!ask?.many;

  const html = ask
    ? askAboutHtml(ask) +
      (ask.q ? `<p class="spaq">${esc(ask.q)}</p>` : '') +
      (ask.many ? askManyHtml(ask, 'spapre') : '') +
      rows
        .map(
          (option, index) =>
            `<button type="button" class="spao${panel.sent === option.k ? ' sent' : panel.sel === index ? ' sel' : ''}" data-k="${option.k}"><span class="k">${option.k}</span><span>${esc(option.t)}${option.d ? `<small>${esc(option.d)}</small>` : ''}</span></button>`,
        )
        .join('')
    : late
      ? `<pre class="spapre">${esc((read?.lines || []).join('\n').replace(/\s+$/, '').split('\n').slice(-16).join('\n'))}</pre>`
      : '<p class="spaq">Reading its screen…</p>';

  const foot = `<div class="spaf"><button type="button" class="spaty">${ask?.many ? 'Open the chat' : 'Type an answer…'}</button><span>${ask?.many ? '<kbd>⏎</kbd> · ' : ask ? `<kbd>1–${rows.length}</kbd> answer · ` : late ? '<kbd>1–9</kbd> · ' : ''}<kbd>esc</kbd></span></div>`;
  const had = el.contains(document.activeElement);

  setHtml(el, `<p class="spah">Asking you</p>${html}${foot}`);
  if (had && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); // a redraw keeps the keys in it
  spAskPlace();
}

function spAskPlace() {
  const el = $('#spaskp');
  const pill = sp.ask && document.querySelector(`#spgrid .spask[data-tid="${CSS.escape(sp.ask.tid)}"]`);

  if (!pill) return spAskClose();

  const rect = pill.getBoundingClientRect();
  const width = el.offsetWidth;
  const height = el.offsetHeight;

  const left = Math.max(12, Math.min(innerWidth - width - 12, rect.left + rect.width / 2 - width / 2));
  const below = rect.bottom + 6 + height <= innerHeight - 12;

  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(below ? rect.bottom + 6 : Math.max(12, rect.top - 6 - height))}px`;
}

function spAskOpen(id, tid) {
  let el = $('#spaskp');

  if (!el) {
    el = document.body.appendChild(
      Object.assign(document.createElement('div'), { id: 'spaskp', role: 'dialog', tabIndex: -1 }),
    );

    el.setAttribute('aria-label', 'Its question');

    // the keys gone elsewhere — ⌘F, ⌥⌘C, a tab — take it down (2026-11-24, review); its own pill toggles it itself
    el.addEventListener('focusout', event => {
      const to = event.relatedTarget;

      if (sp.ask && to && !el.contains(to) && !to.closest?.('.spask[data-tid]')) spAskClose();
    });
  }

  sp.ask = { id, tid, at: performance.now(), sel: 0, sent: 0, n: 0, keys: 0, many: false };
  el.hidden = false;
  spAskRead();
  el.focus({ preventScroll: true });
}

function spAskClose() {
  if (!sp.ask) return;
  sp.ask = null;
  const el = $('#spaskp');

  if (el) {
    el.hidden = true;
    el._drawn = null;
  }

  for (const pill of document.querySelectorAll('#spgrid .spask[aria-expanded="true"]')) {
    pill.setAttribute('aria-expanded', 'false');
  }
}

// the answer of a tool a plugin lends Claude (lib/claude-mod/hooks/tools.mjs): what it asks about is cut and joined here
const LENT_YES = 'Yes, give it to Claude';

/** An answer's number into a chat's drawer, by the small terminal its question was read from; or, nothing sent, why not:
 *  another question has taken the place of the one drawn (`ask`), or words of yours are in the chat's prompt, which has
 *  the keys then, no answer ringed. */
function askPress(mini, ask, key) {
  if (mini?.ws.readyState !== 1) return 'Its drawer is not answering: open the chat';
  const now = spAskOf(spScreen(mini.xt));

  if (!sameAsk(now, ask)) return 'It asks something else now: nothing was sent';
  if (now?.opts.some(option => option.t === LENT_YES)) return 'Answer it in the chat, over what it would read';
  if (now && !now.sel) return 'A message of yours is in its prompt: open the chat, and send or clear it first';
  mini.ws.send(JSON.stringify({ t: 'in', d: String(key) }));
  return '';
}

/** An answer that wants words: its box comes up in the chat, which is to be opened on it. */
const askWants = (ask, key) => SP_WORDS.test(ask?.opts.find(option => option.k === key)?.t || '');

/** The answer's key into the chat's drawer; one that wants words opens the chat with the keys in its drawer. */
function spAnswer(key) {
  const panel = sp.ask;

  if (!panel || panel.sent) return;

  const mini = sp.minis.get(panel.tid);
  const ask = sp.asks.get(panel.tid)?.ask;

  const why = askPress(mini, ask, key);

  if (why) {
    spAskRead();
    return note($('#spaskp'), why, true);
  }

  const words = askWants(ask, key);
  const id = panel.id;

  panel.sent = key;
  noteMotion(panel.id, 'answer');
  spAskDraw();

  setTimeout(
    () => {
      if (sp.ask === panel) spAskClose();
      if (words) spAskChat(id);
    },
    REDUCED.matches ? 0 : 450,
  );
}

const spAskChat = id => {
  spAskClose();

  Promise.resolve(id === state.current ? null : openSession(id)).then(() => {
    const session = state.sessions.get(id);

    if (session) {
      showChat(session);
      focusTerm();
    }
  });
};

document.addEventListener(
  'keydown',
  event => {
    // the panel's keys only while it has them: a digit typed into ⌘F's box or a drawer is that box's (2026-11-24, review)
    if (!sp.ask || event.metaKey || event.ctrlKey || event.altKey || !$('#spaskp')?.contains(document.activeElement)) {
      return;
    }

    const panel = sp.ask;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return spAskClose();
    }

    if (/^[1-9]$/.test(event.key) && +event.key <= panel.keys) {
      event.preventDefault();
      event.stopPropagation();
      return spAnswer(+event.key);
    }

    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && panel.n) {
      event.preventDefault();
      event.stopPropagation();
      panel.sel = (panel.sel + (event.key === 'ArrowDown' ? 1 : panel.n - 1)) % panel.n;
      return spAskDraw();
    }

    if (event.key === 'Enter' && (panel.n || panel.many)) {
      event.preventDefault();
      event.stopPropagation();
      return panel.many ? spAskChat(panel.id) : spAnswer(panel.sel + 1);
    }
  },
  true,
);

document.addEventListener(
  'pointerdown',
  event => {
    if (sp.ask && !(/** @type {Element} */ (event.target).closest?.('#spaskp, .spask[data-tid]'))) spAskClose();
  },
  true,
);

addEventListener('resize', () => {
  if (sp.ask) spAskPlace();
});

document.addEventListener('click', event => {
  if (!sp.ask) return;
  const target = /** @type {Element} */ (event.target);
  const option = target.closest?.('#spaskp .spao[data-k]');

  if (option) return spAnswer(+option.dataset.k);
  if (target.closest?.('#spaskp .spaty')) spAskChat(sp.ask.id);
});

/** The node's ✓ or ↩, or D: a tick as the card's — only where the card has one (canTick) —, the chat on the right left open. */
function spTick(id, mark) {
  const session = state.sessions.get(id);

  if (!session) return;
  if (session.done) return tickDone(id, false, mark);
  if (canTick(session)) return tickDone(id, true, mark, mark);

  note(
    document.querySelector(`#spgrid .spt[data-id="${CSS.escape(id)}"]`) || $('#space'),
    asking(session) ? 'It is asking you — answer it first' : 'It is at work — tick it once it is idle',
  );
}

/** One agent's lane: its span on the clock (to now while it works), how long, its last step. */
function spLane(row, session, windowMs, now) {
  const st = spSt(row);
  const from = Date.parse(row.at);
  const end = row.end ? Date.parse(row.end) : now;
  const took = end - from;
  const kind = spKind(row);
  const hue = spHue(kind, row.color);

  const barStart = Math.max(0, 1 - (now - from) / windowMs);
  const barEnd = Math.max(0, 1 - (now - end) / windowMs);

  const bar =
    !Number.isFinite(from) || now - end >= windowMs
      ? ''
      : `<span class="spbar" data-st="${st}" style="left:${(barStart * 100).toFixed(2)}%;width:${Math.max(0.8, (barEnd - barStart) * 100).toFixed(2)}%"></span>`;

  const dur = !Number.isFinite(from)
    ? SP_WORD[st]
    : st === 'run'
      ? `at work · ${agDur(now - from)}`
      : st === 'quiet'
        ? `quiet ${agDur(now - Date.parse(row.lastAt))}`
        : st === 'wait'
          ? `waiting · ${agDur(now - from)}`
          : st === 'done'
            ? `done in ${agDur(took)}`
            : st === 'fail'
              ? `failed after ${agDur(took)}`
              : st === 'stop'
                ? `stopped after ${agDur(took)}`
                : SP_WORD[st];

  const open = AG_ID.test(String(row.id)) && row.st !== 'joined';

  return `<div class="splane" data-st="${st}"${open ? ` data-ag="${esc(row.id)}" role="button" tabindex="0"` : ''}>${spAgent(row, kind, hue, session)}<span class="splt"><span class="spla">${esc(row.asked || 'An agent')}</span><span class="spll">${agNow(row, session) || (st === 'joined' ? 'In the team, nothing asked of it yet' : esc(spCap(kind)))}</span></span><span class="sptrack">${bar}<i class="spnow"></i></span><span class="spld">${esc(dur)}</span></div>`;
}

/** The open chat's agents, a strip under the nodes (2026-11-18, v3): folded to its head by `prefs.spLanes`. */
function spSide(session) {
  if (!session) return '';

  const rows = spRows(session);
  const st = spState(session);
  const mates = rows.filter(row => row.mate).length;
  const minutes = spWin();
  const windowMs = minutes * 60_000;
  const now = Date.now();
  const open = prefs.spLanes !== false;

  const lanes = [...rows]
    .sort((left, right) => (left.at ? Date.parse(left.at) : Infinity) - (right.at ? Date.parse(right.at) : Infinity))
    .map(row => spLane(row, session, windowMs, now))
    .join('');

  const who = !rows.length
    ? 'no agents'
    : mates
      ? `an agent team · ${spCount(mates, 'teammate')}${rows.length > mates ? ` · ${spCount(rows.length - mates, 'agent')}` : ''}`
      : spCount(rows.length, 'agent');

  return (
    `<div class="spsh"><button type="button" class="spfold" aria-expanded="${open}" aria-controls="spls"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5l3-3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Agents · ${esc(session.project)}</button>` +
    `<span class="spstate"><span class="spw" data-st="${st}">${SP_ST[st]}</span><span>· ${who}</span></span>` +
    `<span class="spwin" role="group" aria-label="The lanes' span: the last…">${SP_WINS.map(choice => `<button type="button" data-w="${choice}" aria-pressed="${choice === minutes}">${choice === 60 ? '1h' : `${choice}m`}</button>`).join('')}</span></div>${
      !open
        ? ''
        : `<div class="spls" id="spls">${rows.length ? lanes : `<p class="spnone">${session.alive ? 'No agents in its last round. They show here as they start.' : 'Not running: agents show while its claude runs.'}</p>`}</div>`
    }`
  );
}

/** The chats of the project in view, in the states picked: by state as the list's lanes go, then by the last word. Idle and Done hold back, as a long lane does. */
// Favourites (2026-11-18, v11): a chat starred — its node's ★, or F on its node; the server's `fav` — is a category of
// its own: first, a row of its own, whatever its state, in or out by the ★ chip on top. The state chips count the rest.
const spCat = session => (session.fav ? 'fav' : spState(session));
// Find (2026-11-23; ⌘F with the keys in Space, its box on top): the list's fuzzy match over the chat's fields, its agents'
// types and its folder; while typed, only the matches, best first, from every state — a done one at half its worth, as
// ⌥⌘K's —, the chips counting them. ↑↓ ring one (sp.sel), ⏎ opens it, esc clears, then leaves the box.
const spQuery = () => sp.q.trim().toLowerCase();
