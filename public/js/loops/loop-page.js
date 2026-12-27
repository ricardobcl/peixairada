// ---- a clock loop's page (2026-12-14) ---------------------------------------------------------------------------------
// Its sentence and its buttons (Run now, on or off, Edit, Delete), what holds it, its runs newest first, and the run
// picked: what it found — a brief, a sweep's items with a button each, a command's output, a claude's report —, and,
// for a claude's run, its transcript read-only, its diff, and Continue in a drawer.

/** What it is told, or runs, where its sentence has only the start of it; or what the recipe it is does. */
function lpToldHtml(loop) {
  if ((loop.prompt || loop.cmd || '').length > LS_TOLD || /\n/.test(loop.prompt || loop.cmd || '')) {
    return loop.prompt
      ? `<div class="lptold"><span>It is told</span><div>${esc(loop.prompt)}</div></div>`
      : `<div class="lptold"><span>It runs</span><code>${esc(loop.cmd)}</code></div>`;
  }

  if (loop.prompt || loop.cmd) return '';
  const recipe = lp.data?.recipes.find(one => one.id === loop.recipe || one.do === loop.do);

  return recipe ? `<p class="lpsays">${esc(recipe.says)}</p>` : '';
}

const lpTook = run => (run.end ? Math.max(0, Date.parse(run.end) - Date.parse(run.at)) : null);

const lpTookWords = ms => (ms == null ? 'running' : ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : dur(ms));

const lpAt = iso =>
  `${dayOf(iso)} ${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;

function lpRunsHtml(loop) {
  const runs = [...(lp.runsOf.get(loop.id) || [])].reverse();

  if (!runs.length) {
    return `<p class="lpnone">No run yet${loop.next ? `; the first <span data-in="${esc(loop.next)}"></span>` : ''}.</p>`;
  }

  return `<div class="lptable" role="listbox" aria-label="Its runs, newest first">${runs
    .map(
      run =>
        `<div class="lprunrow${run.id === lp.run ? ' sel' : ''}" role="option" aria-selected="${run.id === lp.run}" data-run="${esc(run.id)}"><i class="lpst ${run.ok === null ? 'run' : !run.ok ? 'fail' : run.found ? 'found' : ''}" aria-hidden="true"></i><span class="when">${esc(lpAt(run.at))}</span><span class="why">${esc(LP_WHY[run.why] || run.why)}</span><span class="took">${esc(lpTookWords(run.took))}</span><span class="said">${esc(run.said || '')}</span><span class="landed${run.waits ? ' waits' : ''}">${esc(run.waits ? 'waits on you' : LP_LANDED[run.landed] || (run.ok === null ? '' : run.landed || ''))}</span></div>`,
    )
    .join('')}</div>`;
}

/** Morning catch's brief: what merged, what is at your move, who asks, the week's plan. */
function lpBriefHtml(brief) {
  const prs = list =>
    list
      .map(
        pr =>
          `<li><button type="button" class="sklink" data-url="${esc(pr.url)}">${esc(pr.ref)}</button> ${esc(pr.title)}${pr.why ? ` <small>${esc(pr.why)}</small>` : ''}</li>`,
      )
      .join('');

  const part = (title, items) => (items ? `<div class="lpbp"><h4>${title}</h4><ul>${items}</ul></div>` : '');

  return `<div class="lpbrief">${part('Merged', prs(brief.merged || []))}${part('At your move', prs(brief.round || []))}${part(
    'Asking you',
    (brief.asking || [])
      .map(
        chat =>
          `<li><button type="button" class="sklink" data-chat="${esc(chat.id)}">${esc(chat.title || 'A chat')}</button> <small>${esc(chat.project || '')}</small></li>`,
      )
      .join(''),
  )}${brief.usage ? `<p class="lpusage"><b>${brief.usage.left}%</b> of the week’s plan left${brief.usage.resetsAt ? `, back to full <span data-in="${esc(brief.usage.resetsAt)}"></span>` : ''}.</p>` : ''}</div>`;
}

/** A sweep's items, a button each; what was done says so. */
function lpItemsHtml(run) {
  const verb = { tree: 'Remove', branch: 'Delete', shell: 'End it' };

  return `<ul class="lpitems">${run.items
    .map(
      (item, index) =>
        `<li><span class="what"><b>${esc(item.said)}</b><small>${esc(item.why)}</small></span>${item.done ? `<span class="done">${esc(item.done)}</span>` : `<button type="button" class="btn" data-item="${index}">${verb[item.kind] || 'Do it'}</button>`}</li>`,
    )
    .join('')}</ul>`;
}

/** A unified diff as the changes tab draws one: a file's head, then its lines, + and − marked. */
function lpDiffHtml(text) {
  if (!text.trim()) return '<p class="lpnone">No diff kept.</p>';

  return text
    .split(/^(?=diff --git )/m)
    .filter(Boolean)
    .map(part => {
      const file = /^diff --git a\/(.+?) b\//.exec(part)?.[1] || 'a file';

      return `<div class="lpdf"><div class="lpdfh">${esc(file)}</div>${diffLines(part)
        .map(line => `<div class="dl ${line.t}"><span class="dt">${esc(line.text)}</span></div>`)
        .join('')}</div>`;
    })
    .join('');
}

async function lpView(run, view) {
  const key = `${run.id}:${view}`;

  lp.view = lp.view === view ? null : view;
  lpPageDraw();
  if (!lp.view || lp.views.has(key)) return;

  try {
    if (view === 'diff') lp.views.set(key, lpDiffHtml((await api('GET', `/api/loops/runs/${run.id}/diff`)).diff));
    else {
      const { entries } = await api('GET', `/api/sessions/${encodeURIComponent(run.session)}/messages`);

      lp.views.set(
        key,
        `<div class="lptx">${entries.map(entry => entryHtml(entry)).join('') || '<p class="lpnone">Nothing in it.</p>'}</div>`,
      );
    }
  } catch (error) {
    lp.views.set(key, `<p class="lpnone">Could not read it: ${esc(error.message)}</p>`);
  }

  lpPageDraw();
}

function lpRunHtml(loop, run) {
  const detail = lp.runs.get(run.id);
  const full = detail?.run || run;
  const out = detail?.out;

  const acts = [
    full.session && full.end ? '<button type="button" class="btn" data-run-act="transcript">Transcript</button>' : '',
    full.chat && state.sessions.has(full.chat)
      ? '<button type="button" class="btn pri" data-run-act="chat">Open its chat</button>'
      : '',
    full.diff?.files ? '<button type="button" class="btn" data-run-act="diff">Diff</button>' : '',
    full.session && full.end
      ? '<button type="button" class="btn pri" data-run-act="drawer" title="Its chat on the list, resumed in a drawer">Continue in a drawer</button>'
      : '',
    full.waits || full.home ? '<button type="button" class="btn" data-run-act="away">Put it away</button>' : '',
  ].filter(Boolean);

  const view = lp.view && lp.views.get(`${run.id}:${lp.view}`);

  return `<div class="lprd" data-run="${esc(run.id)}"><h3>${esc(lpAt(full.at))} <small>${esc(LP_WHY[full.why] || full.why)}${full.end ? ` · ${esc(lpTookWords(lpTook(full)))}` : ''}</small></h3><p class="lpsaid${full.ok === false ? ' err' : ''}">${esc(full.said || (full.end ? '' : 'Running…'))}</p>${full.diff?.files ? `<p class="lpdiffstat">${full.diff.files} file${full.diff.files === 1 ? '' : 's'} changed <span class="plus">+${full.diff.plus}</span> <span class="minus">−${full.diff.minus}</span> in <code title="${esc(full.tree || '')}">${esc(full.branch || '')}</code></p>` : ''}${full.brief ? lpBriefHtml(full.brief) : ''}${full.items?.length ? lpItemsHtml(full) : ''}${full.report ? `<div class="lpreport text md">${md(full.report, full.cwd || loop.cwd).html}</div>` : ''}${out ? `<pre class="lpout">${esc(out)}</pre>` : ''}${acts.length ? `<div class="lpacts">${acts.join('')}</div>` : ''}${lp.view ? `<div class="lpview">${view || '<p class="lpnone">Reading…</p>'}</div>` : ''}</div>`;
}

/** A page's runs, read again when what stands behind them (`mark`) moved. */
function lpRunsFresh(id, mark) {
  const had = lp.runsOf.get(id) || [];

  if (lp.runsOf.has(id) && had.stale === mark) return;
  had.stale = mark;
  lp.runsOf.set(id, had);
  void lpRunsLoad(id);
}

async function lpRunsLoad(loopId) {
  try {
    const { runs } = await api('GET', `/api/loops/${encodeURIComponent(loopId)}/runs`);

    const { stale } = lp.runsOf.get(loopId) || {};

    lp.runsOf.set(
      loopId,
      Object.assign(
        runs.map(run => ({ ...run, took: lpTook(run) })),
        { stale },
      ),
    );
  } catch {
    // the page says what it last had
  }

  lpPageDraw();
}

async function lpRunLoad(runId) {
  try {
    lp.runs.set(runId, await api('GET', `/api/loops/runs/${runId}`));
  } catch {
    // its row stays as the list had it
  }

  lpPageDraw();
}

function lpPageDraw() {
  const page = $('#lppage');

  if (!lp.on) return;

  if (lp.compose) {
    if (!page.querySelector('.lccomp')) lcDraw();
    else lcTriedDraw();
    return;
  } // the composer has the page

  if (lp.box) return lgBoxDraw(); // …or the box a loop is said in
  if (lsDraw()) return; // every sentence, or one of the board's own (sentences.js)
  if (lgDraw()) return; // a loop with a goal (goals.js)
  const loop = lpLoop(lp.sel);

  lpRunsFresh(loop.id, loop.count + (loop.running || ''));
  const runs = lp.runsOf.get(loop.id) || [];
  const run = runs.find(one => one.id === lp.run) || null;

  if (run && !lp.runs.has(run.id)) {
    lp.runs.set(run.id, { run, out: null });
    lpRunLoad(run.id);
    if (run.waits && !run.session) api('POST', `/api/loops/runs/${run.id}/seen`, { waits: false }).catch(() => {}); // seen here
  }

  const hold = loop.held
    ? '<div class="lphold">Held after two failures in a row. <button type="button" class="btn" data-page-act="resume">Resume it</button></div>'
    : loop.holding
      ? `<div class="lphold">Holding: ${esc(loop.holding.said)}${loop.holding.until ? `, till <span data-in="${esc(loop.holding.until)}"></span>` : ''}.${lpCapButton(loop)}</div>`
      : '';

  setHtml(
    page,
    `<div class="lpph" data-id="${esc(loop.id)}"><div class="lpph-top"><h2>${lpGlyph(loop)}${esc(loop.name)}</h2><span class="lpkind">${esc(LP_KIND[loop.do] || loop.do)}</span><span class="grow"></span>${loop.do === 'asker' ? '' : `<button type="button" class="btn pri" data-page-act="run"${loop.running ? ' disabled' : ''}>${loop.running ? 'Running…' : 'Run now'}</button>`}<button type="button" class="btn" data-page-act="onoff">${loop.on ? 'Pause' : 'Turn on'}</button>${loop.on ? '' : wkBtn(`loop:${loop.id}`)}<button type="button" class="btn" data-page-act="edit">Edit</button><button type="button" class="btn quiet" data-page-act="delete">${lp.delArmed === loop.id ? 'Delete it?' : 'Delete'}</button></div><p class="alsent">${lsSentence(loop.id, loop)}</p>${lpToldHtml(loop)}${loop.on ? '' : wkHtml(`loop:${loop.id}`)}${hold}</div><div class="lpruns"><h3 class="lph3">Runs <span class="n">${loop.count || ''}</span></h3>${lpRunsHtml(loop)}</div>${run ? lpRunHtml(loop, run) : ''}`,
  );

  fillAges(page);
  if (run) highlight(page);
}

/** Runs a day, in words: its own, else every loop's (Settings), else none. */
function lpCapWords(loop) {
  const every = lp.data?.rules?.perDay;

  return loop.perDay
    ? `At most ${loop.perDay} a day, its own`
    : every
      ? `At most ${every} a day, as every loop`
      : 'No cap';
}

/** A loop held by its cap: the way to its own, where its edit has one (a goal loop's, a clock due more than daily). */
function lpCapButton(loop) {
  if (loop.holding?.why !== 'cap') return '';
  const form = isGoal(loop) ? '' : lcWhen(loop.when).form;

  return isGoal(loop) || form === 'hours' || form === 'cron'
    ? ' <button type="button" class="btn" data-page-act="cap">Change its cap</button>'
    : '';
}

async function lpPageAct(act, el) {
  const loop = lpLoop(lp.sel);

  if (!loop) return;
  const id = encodeURIComponent(loop.id);

  try {
    if (act === 'run') {
      const { run } = await api('POST', `/api/loops/${id}/run`);

      lp.run = run.id;
      lp.view = null;
    } else if (act === 'look') await api('POST', `/api/loops/${id}/look`);
    else if (act === 'onoff') await api('PUT', `/api/loops/${id}`, { on: !loop.on });
    else if (act === 'resume') await api('POST', `/api/loops/${id}/resume`);
    else if (act === 'edit') return isGoal(loop) ? lgBox(loop) : lpCompose(loop);
    else if (act === 'cap') {
      if (isGoal(loop)) lgBox(loop);
      else lpCompose(loop);
      return $('#lppage [data-h="perDay"], #lcCap')?.focus();
    } else if (act === 'delete') {
      if (lp.delArmed !== loop.id) {
        lp.delArmed = loop.id; // a second press deletes

        setTimeout(() => {
          if (lp.delArmed === loop.id) {
            lp.delArmed = null;
            lpPageDraw();
          }
        }, 3000);

        return lpPageDraw();
      }

      lp.delArmed = null;
      await api('DELETE', `/api/loops/${id}`);
      lp.sel = null;
    }
  } catch (error) {
    note(el, error.message, true);
  }

  lpLoad();
}

async function lpRunAct(act, el) {
  const run = (lp.runsOf.get(lp.sel) || []).find(one => one.id === lp.run);

  if (!run) return;

  try {
    if (act === 'transcript' || act === 'diff') return lpView(run, act);

    if (act === 'away') {
      await api('POST', `/api/loops/runs/${run.id}/seen`, {});
      lp.runs.delete(run.id);
      return lpLoad();
    }

    if (act === 'chat') {
      lpClose();
      return void openSession(run.chat, { locate: true });
    }

    if (act === 'drawer') {
      const { session: id } = await api('POST', `/api/loops/runs/${run.id}/show`);

      lpClose();
      await waitForChat(id);
      await openSession(id, { locate: true });
      const session = state.sessions.get(id);

      if (session) openTerminalFor(session);
    }
  } catch (error) {
    note(el, error.message, true);
  }
}

/** A chat the board was just told to show: here once the stream has said it. */
function waitForChat(id, ms = 5000) {
  const t0 = Date.now();

  return new Promise(resolve => {
    const look = () =>
      state.sessions.get(id)?.runOf?.shown !== false || Date.now() - t0 > ms ? resolve(null) : setTimeout(look, 100);

    look();
  });
}

$('#lppage').addEventListener('click', async event => {
  const week = event.target.closest('[data-wk]')?.dataset.wk;

  if (week?.startsWith('auto:')) return wkToggle(week, { auto: week.slice('auto:'.length) }, lpPageDraw);
  if (week === 'box') return wkToggle(week, { loop: lp.box.read.draft }, lpPageDraw);
  if (week) return wkToggle(week, { id: week.slice('loop:'.length) }, lpPageDraw);
  const pageAct = event.target.closest('[data-page-act]');

  if (pageAct) return lpPageAct(pageAct.dataset.pageAct, pageAct);
  const runAct = event.target.closest('[data-run-act]');

  if (runAct) return lpRunAct(runAct.dataset.runAct, runAct);
  const row = event.target.closest('.lprunrow[data-run]');

  if (row) {
    lp.run = lp.run === row.dataset.run ? null : row.dataset.run;
    lp.view = null;
    return lpPageDraw();
  }

  const item = event.target.closest('button[data-item]');

  if (item) {
    item.disabled = true;

    try {
      const { run } = await api('POST', `/api/loops/runs/${lp.run}/act`, { item: Number(item.dataset.item) });

      lp.runs.set(run.id, { ...(lp.runs.get(run.id) || {}), run });
      lpPageDraw();
    } catch (error) {
      item.disabled = false;
      note(item, error.message, true);
    }

    return;
  }

  const url = event.target.closest('[data-url]')?.dataset.url;

  if (url) return lpOpenPage(url);
  const chat = event.target.closest('[data-chat]')?.dataset.chat;

  if (chat) openSession(chat, { locate: true });
});
