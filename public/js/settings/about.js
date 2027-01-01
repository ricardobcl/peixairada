// ---- About (2026-09-27) ----------------------------------------------------------------------------------------------
// Settings' last pane (2026-12-16; a box the rail's fish opened until then, and the fish is Home since): what the board
// is, its version and process, where it reads and writes, and the chats it holds. Drawn anew 2026-12-12: the icon
// afloat in a sea of its own (about.css), the name, the version and the link as pills — the link kept in step while it
// is up (aboutLinkSay) —, the chats in four counts that run up to their number as it shows, and the facts, each by its
// glyph, a path a button that copies it. Under them, rows the settings' search finds: the release notes and the
// details for a report. Drawn as the pane comes to the front (settingsTab); the tour and the keys are the sidebar's foot.
const ABOUT_COUNT_MS = 700;

// The form a problem is reported in (2026-12-31, .github/ISSUE_TEMPLATE/problem.yml): in your browser, where you are
// signed in to GitHub, whatever the links do.
const REPORT_URL = 'https://github.com/ricardobcl/peixairada/issues/new?template=problem.yml';

const aboutLink = () =>
  bar.conn
    ? '<span class="apill alink">connected</span>'
    : bar.lost
      ? '<span class="apill alink lost">turned away</span>'
      : '<span class="apill alink off">reconnecting</span>';

function aboutLinkSay() {
  const pill = $('#about .alink');

  if (pill) pill.outerHTML = aboutLink();
}

/** Settings, on About: the launcher's *About peixAIrada*. */
function aboutOpen() {
  if ($('#settings').open) {
    settingsTab('about');
    return;
  }

  sset.tab = 'about';
  settingsOpen(true); // which brings its pane to the front, drawn once
}

/** The pane in front: the counts run only while it is (its sea's CSS says the same). */
const aboutUp = () => $('#settings').open && !$('#spAbout').hidden;

function aboutDraw() {
  const about = state.about || {};
  const update = state.update || {};
  const projects = projectList();
  const all = projects[0] || {};

  const path = file =>
    `<button type="button" class="apath" data-copy="${esc(homePath(file))}" title="Copy the path">${esc(homePath(file))}</button>`;

  const facts = [
    [
      ICON.branch,
      'code',
      !update.checkout
        ? update.checkout === false
          ? 'not a git checkout'
          : '?'
        : `<code>${shortSha(update.head)}</code>${update.branch ? ` on ${esc(update.branch)}` : ''}${update.last ? ` · updated ${rel(update.last.at)} ago` : ''}${update.on ? ' · updates itself' : ''}`,
    ],
    [
      ICON.term,
      'server',
      `http://127.0.0.1:${about.port || location.port}${about.node ? ` · node ${esc(about.node)}` : ''}${about.pid ? ` · pid ${about.pid}` : ''}${about.since ? ` · up ${rel(about.since)}` : ''}`,
    ],
    [
      ICON.view,
      'reads',
      `${path(about.claudeDir || '~/.claude')} <span>— and writes there only the skills and agents you edit</span>`,
    ],
    [ICON.cog, 'setup', path(about.configFile || '?')],
    [ICON.folder, 'state', path(about.stateFile || '?')],
  ];

  const counts = [
    [[...state.sessions.values()].filter(session => session.alive).length, 'live'],
    [all.working ?? 0, 'clauding'],
    [all.ready ?? 0, 'ready'],
    [Math.max(0, projects.length - 1), 'projects'],
  ];

  $('#about').innerHTML =
    `<div class="ahero" aria-hidden="true"><i class="ray"></i><i class="ray"></i><i class="ray"></i><i class="caus"></i><span class="afish"><span class="abob">${appIcon('about')}</span></span><span class="abubs">${'<i></i>'.repeat(7)}</span></div>` +
    `<div class="abody"><h3>peix<em>AI</em>rada</h3><p class="tag">One board for every Claude Code chat on this Mac.</p>` +
    `<div class="apills"><span class="apill">version <b>${esc(update.version || about.version || '?')}</b></span>${aboutLink()}</div>` +
    `<div class="anums">${counts.map(([count, label]) => `<div><b data-n="${count}">${count}</b><span>${label}</span></div>`).join('')}</div>` +
    `<dl class="afacts">${facts.map(([icon, label, value]) => `<div><dt>${icon}${label}</dt><dd>${value}</dd></div>`).join('')}</dl></div>`;

  if (inApp) post({ type: 'details' }); // asked now: by the click the clipboard wants its text at once
  if (!REDUCED.matches) aboutCount();
}

/** The counts run up to their number as the pane rises, easing out; left before the end, they are their number. */
function aboutCount() {
  const nums = [...$('#about').querySelectorAll('.anums b')];
  const start = performance.now();

  const step = now => {
    const done = Math.min(1, (now - start) / ABOUT_COUNT_MS);
    const eased = 1 - (1 - done) ** 3;
    const going = done < 1 && aboutUp();

    for (const el of nums) el.textContent = going ? Math.round(Number(el.dataset.n) * eased) : el.dataset.n;
    if (going) requestAnimationFrame(step);
  };

  requestAnimationFrame(step); // its first frame says 0, under the fish rising
}

$('#spAbout').addEventListener('click', event => {
  const pathEl = event.target.closest('.apath');

  if (event.target.closest('#aboutNotes')) relNotesOpen();
  else if (event.target.closest('#aboutCopy')) copyDetails();
  else if (event.target.closest('#aboutReport')) openExternal(REPORT_URL, { way: 'out' });
  else if (pathEl) {
    copyText(pathEl.dataset.copy).then(ok => note(pathEl, ok ? 'Copied' : 'Could not copy it', !ok));
  }
}); // the release notes and a path copied (2026-12-12)

// What a report wants (2026-11-04): which board it is and what shape its window is, since a bug of one shape never reaches
// the Mac that lives in another. No chat, path or address: a page's tab is its kind, a view its place. The shell's part
// comes when About shows (`details` → peixDetails: the view as placed, in the window's terms); an app older than this
// says nothing, which says that much.
let shellDetails = null;

window.peixDetails = details => {
  shellDetails = details;
};

function detailsText() {
  const about = state.about || {};
  const update = state.update || {};
  const details = shellDetails;
  const session = state.sessions.get(state.current);

  const code = !update.checkout
    ? update.checkout === false
      ? 'not a git checkout'
      : '?'
    : `commit ${shortSha(update.head)}${update.branch ? ` on ${update.branch}` : ''}`;

  const lines = [`peixAIrada ${update.version || about.version || '?'} · ${code}`];

  // the likeliest cause of a board gone quiet (2026-12-31): each version a live chat runs, the open one's first
  const claudes = [session, ...state.sessions.values()].map(chat => chat?.live?.version).filter(Boolean);

  lines.push(
    `Claude Code ${[...new Set(claudes)].join(', ') || 'in no chat now'} · Node ${about.node || '?'} · ${about.shell || '?'}`,
  );

  if (!inApp) lines.push(`a browser: ${navigator.userAgent}`, `window: ${innerWidth}×${innerHeight}`);
  else if (!details) {
    lines.push(
      `the app: says nothing of its window, so older than this page${update.app?.behind ? ' (behind this checkout)' : ''}`,
    );
  } else if (onLinux) {
    lines.push(`the app: ${details.app}`, `desktop: ${details.desktop}`, `window: ${details.window}`);
  } else {
    lines.push(
      `the app: ${details.app || 'not a bundle'}${update.app ? (update.app.behind ? ', behind this checkout' : ', built from this checkout') : ''}`,
      `macOS: ${details.macos}`,
      `window: ${{ fill: 'the fill', full: "macOS's full screen", window: 'a normal window' }[details.mode] || details.mode}, ${details.w}×${details.h}, the page ${details.inset} pt down, zoom ${details.zoom}`,
      `screen: ${details.screen ? `${details.screen[0]}×${details.screen[1]} @${details.screen[2]}×${details.housing ? ', a camera housing' : ''}` : 'none'}, ${details.screens} in all`,
    );
  }

  if (session) {
    const place = placeOf(session);

    const edgeOf = (sel, side) => {
      const rect = $(sel).getBoundingClientRect();

      return Math.round(rect[side]);
    };

    lines.push(
      `column: ${splitNow() ? (stackNow() ? 'stacked' : 'side by side') : 'one pane'} · tabs ${place.map(key => (key || 'none').split(':')[0]).join(' | ')} · the keys in pane ${focusG + 1}`,
    );

    place.forEach((key, half) => {
      if (key && isPaneTab(key)) {
        lines.push(
          `pane ${half + 1} in the page's px: strip ${edgeOf(GEL[half].tabs, 'top')}–${edgeOf(GEL[half].tabs, 'bottom')}, body ${edgeOf(GEL[half].body, 'top')}–${edgeOf(GEL[half].body, 'bottom')}, from x ${edgeOf(GEL[half].body, 'left')}`,
        );
      }
    });

    if (details?.views?.length) {
      lines.push(
        `pages' views in the window's pt: ${details.views.map(view => `${view[2]}×${view[3]} at ${view[0]},${view[1]}`).join(' · ')}`,
      );
    }
  }

  if (inApp) {
    lines.push(
      `settings: ${onLinux ? '' : `⌃⌘F ${prefs.fullSpace ? 'its own Space' : 'the fill'} · `}${prefs.pagesOut ? 'some pages' : 'every page'} in the board · the in-app editor ${prefs.inEditor || 'code'} · text size ${prefs.pageZoom || 1}`,
    );
  }

  return lines.join('\n');
}

async function copyDetails() {
  const button = $('#aboutCopy');
  const box = $('#aboutDetails');
  const text = detailsText();

  box.textContent = text;
  box.hidden = false; // what goes, in sight — and there to select by hand if the clipboard says no
  let ok = await copyText(text);

  if (!ok) {
    const range = document.createRange();

    range.selectNodeContents(box);
    const sel = getSelection();

    sel.removeAllRanges();
    sel.addRange(range);

    try {
      ok = document.execCommand('copy');
    } catch {
      // ok stays false: the button says to copy it by hand
    }
  }

  button.textContent = ok ? 'Copied' : 'Select it and ⌘C';
  clearTimeout(button.timer);

  button.timer = setTimeout(() => {
    button.textContent = 'Copy details';
  }, 1600);
}
