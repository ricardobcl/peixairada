// ---- what you repeat, offered on Home; a loop's last week (2026-12-24) ------------------------------------------------------
// The server notices what you type by hand again and again (server/loops/habits.mjs) and offers it as a loop, one a day:
// a line under what wants you, with how often you did it. Before a yes, the last seven days with it (server/loops/week.mjs):
// what would have run, a mark a run, and what it would have asked. The same week is behind Last week with it in the box
// that makes a loop, and on the page of one that is off.
const WK_MARKS = { done: 'by itself', ask: 'asks you', off: 'nothing to do', run: 'a look' };

const wk = { at: '', busy: '', got: new Map(), wrong: '' }; // the week that is up, by whose it is; those read
const hb = { over: null, busy: false, wrong: '' }; // what became of the offer: { said, loop }

/** The week of `key`, when it is the one up; '' else. */
function wkHtml(key) {
  if (wk.at !== key) return '';
  const week = wk.got.get(key);

  if (!week) {
    return wk.wrong
      ? `<p class="lgerr" role="alert">${esc(wk.wrong)}</p>`
      : '<p class="lpnone" role="status">Reading the week…</p>';
  }

  // a weekend with nothing in it takes no room
  const days = week.days.filter(
    ({ at, runs }) => runs.length || (new Date(at).getDay() > 0 && new Date(at).getDay() < 6),
  );

  const said = `<p><b>${esc(week.said)}</b> ${esc(week.note)}</p>`;

  if (!days.some(({ runs }) => runs.length)) return `<div class="wkw">${said}</div>`;

  return `<div class="wkw" role="group" aria-label="The last seven days with it"><div class="wk" style="--days: ${days.length}">${days
    .map(
      ({ at, runs }) =>
        `<div><b>${esc(new Date(at).toLocaleDateString('en', { weekday: 'short' }))}</b>${
          runs
            .map(
              run =>
                `<span data-s="${run.s}" title="${esc([new Date(run.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), run.why].filter(Boolean).join(' · '))}"><i aria-hidden="true"></i>${esc(run.name)}<span class="vh">, ${WK_MARKS[run.s]}</span></span>`,
            )
            .join('') || '<span class="none">–</span>'
        }</div>`,
    )
    .join('')}</div>${said}</div>`;
}

/** The week of `key` up, or put away: read once for what is asked now. */
async function wkToggle(key, body, draw) {
  if (wk.at === key) {
    wk.at = '';
    return draw();
  }

  Object.assign(wk, { at: key, wrong: '' });
  wk.got.delete(key);
  draw();

  try {
    wk.got.set(key, await api('POST', '/api/loops/week', body));
  } catch (error) {
    wk.wrong = `Not read: ${error.message}`;
  }

  if (wk.at === key) draw();
}

/** The button that shows it, for a loop not on yet. */
const wkBtn = key =>
  `<button type="button" class="btn" data-wk="${esc(key)}" aria-expanded="${wk.at === key}" title="When it would have run in the last seven days, and what it would have asked you. Nothing runs for it">${wk.at === key ? 'Hide last week' : 'Last week with it'}</button>`;

// ---- Home's line -----------------------------------------------------------------------------------------------------------
function hbHtml() {
  if (hb.over) {
    return `<section class="habit over" role="status"><h3>${esc(hb.over.said)}</h3><p>${esc(hb.over.more)}</p>${hb.over.loop ? '<div class="hbb"><button type="button" class="btn" data-hb="open">Open it in Loops</button></div>' : ''}</section>`;
  }

  const offer = lp.data?.habit;

  if (!offer) return '';
  const key = `habit:${offer.at}`;
  const seen = wk.at === key;

  return `<section class="habit"><h3>${esc(offer.says)}</h3><p>${esc(offer.asks)}</p>${wkHtml(key)}${hb.wrong ? `<p class="lgerr" role="alert">${esc(hb.wrong)}</p>` : ''}<div class="hbb"><button type="button" class="btn${seen ? '' : ' main'}" data-hb="week">${seen ? 'Hide last week' : 'See last week with it'}</button><button type="button" class="btn${seen ? ' main' : ''}" data-hb="yes"${hb.busy ? ' disabled' : ''}>${seen ? 'Switch it on' : 'Yes'}</button><button type="button" class="btn quiet" data-hb="never"${hb.busy ? ' disabled' : ''}>Never offer this</button></div></section>`;
}

async function hbPress(act) {
  const offer = lp.data?.habit;

  if (act === 'open') return loopsAt(hb.over.loop);
  if (!offer || hb.busy) return;

  if (act === 'week') {
    const body = offer.loop ? { loop: offer.loop } : { auto: Object.keys(offer.auto)[0] };

    return void wkToggle(`habit:${offer.at}`, body, drawHome);
  }

  Object.assign(hb, { busy: true, wrong: '' });
  drawHome();

  try {
    const { loop } = await api('POST', `/api/loops/habits/${act}`);

    hb.over =
      act === 'never'
        ? { said: 'It won’t come up again', more: 'You can still make it yourself, in Settings › Loops.' }
        : {
            said: 'On, from now',
            more: offer.loop
              ? 'It is in Loops, with what it does and when.'
              : 'It is in Settings › Loops, with its words and its limits.',
            loop: loop?.id,
          };
  } catch (error) {
    hb.wrong = `Not done: ${error.message}`;
  }

  hb.busy = false;
  drawHome();
}

$('#log').addEventListener('click', event => {
  const act = /** @type {HTMLElement} */ (event.target).closest('#home [data-hb]')?.getAttribute('data-hb');

  if (act) void hbPress(act);
});

// said while you look at it: a chat opened, and it is over
hear('chat:opened', () => {
  hb.over = null;
});
