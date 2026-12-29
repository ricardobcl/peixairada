// The small inks, measured in the page (2026-11-01, round XV): Graphite's two halves, the light one in its dark frame
// too (round XVII) — worn in turn on the root, each small-text colour read off the page where it is set (the chat, or the
// frame: the list and the status bar) and held against the grounds it sits on there, a chip's or the asking red's wash
// of itself included, the open row's own inks, asking and not (2026-12-21), what plugins say on a row, plain and wrong, on each
// ground a row has (2026-12-22), and the project's tab on any colour (2026-11-03, round XXI), a probe of it on a row and in the toolbar. The page puts back what it wore. An expression for cdp.evaluate; it returns
// { looks, worst: [{ look, ink, on, ratio, min? }] } — the least over its floor first, a floor 4.5 unless said.
export const INK_CHECK = `(() => {
  const root = document.documentElement, was = { ...root.dataset };
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const paint = (...cols) => { cx.clearRect(0, 0, 1, 1); for (const c of cols) { cx.fillStyle = '#f0f'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); } return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const tok = (el, n) => { const i = document.createElement('i'); i.style.color = 'var(--' + n + ')'; el.append(i); const v = getComputedStyle(i).color; i.remove(); return v; };
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const mix = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t));
  const STATES = ['pr-open', 'pr-merged', 'pr-closed', 'pr-draft', 'tk-todo', 'tk-doing', 'tk-done'], SIGNS = ['needs', 'watch', 'idle', 'you', 'working-ink'];
  const HL = ['hl-com', 'hl-key', 'hl-str', 'hl-num', 'hl-fn', 'hl-cls', 'hl-var', 'hl-meta'];
  const sheet = document.body, frame = document.querySelector('#sessions');
  const out = [], looks = [];
  // the project's tab: its ink and fill are read off a probe of each, its colour any
  const TABS = ['#000000', '#ffffff', '#808080', ...[20, 80, 140, 200, 260, 320].flatMap(h => [[.45, .2], [.62, .22], [.7, .2], [.9, .1]].map(([l, c]) => 'oklch(' + l + ' ' + c + ' ' + h + ')'))];
  const rowProbe = document.createElement('div'), barProbe = document.createElement('span');
  rowProbe.className = 'card'; rowProbe.innerHTML = '<div class="top"><span class="repo">x</span></div>'; barProbe.className = 'repo';
  document.querySelector('#slist').append(rowProbe); document.querySelector('#shead h2').append(barProbe);
  const rowTab = rowProbe.querySelector('.repo');
  // the open row, and one asking: its project's name, a PR's move and a step's count, each read off it, on its own ground
  const openProbes = ['card active', 'card active asking'].map(className => { const probe = document.createElement('div'); probe.className = className;
  probe.innerHTML = '<div class="top"><span class="repo">x</span></div>' + ['reply', 'fix', 'review', 'merge', 'done', ''].map(k => '<div class="state prmove" data-step="' + k + '"><b class="ymove">x</b><span class="stc">x</span></div>').join('');
  document.querySelector('#slist').append(probe); return probe; });
  const openInks = openProbes.flatMap(probe => [...probe.querySelectorAll('.repo, .ymove, .stc')].map(el => [probe, el]));
  // what plugins say on a row: at rest, under the pointer, asking, open, and both
  const wordProbes = [['at rest', 'card'], ['under the pointer', 'card', 'var(--g-fill)'], ['asking', 'card asking'], ['asking, under the pointer', 'card asking', 'color-mix(in srgb, var(--needs) 14%, transparent)'], ['open', 'card active'], ['open, asking', 'card active asking']].map(([on, className, hover]) => {
    const probe = document.createElement('div'); probe.className = className; if (hover) probe.style.background = hover;
    probe.innerHTML = '<div class="xline"><span class="xund">x</span><span class="xund xwrong">x</span></div>'; document.querySelector('#slist').append(probe); return [on, probe]; });
  const wordInks = wordProbes.flatMap(([on, probe]) => [...probe.querySelectorAll('.xund')].map(el => [on, probe, el]));
  for (const el of [rowProbe, rowTab, barProbe, ...openProbes, ...openInks.map(([, el]) => el), ...wordInks.flatMap(([, probe, el]) => [probe, el])]) el.style.transition = 'none';   // each look's colours at rest, not on their way from the last look's
  // the rail and the properties (2026-12-13): the frame's column of places, and the open chat's facts beside the chat —
  // on the chat's panel when a light chat sits in the dark frame
  const rail = document.querySelector('#rail'), props = document.querySelector('#props');
  const propsProbe = document.createElement('div');
  propsProbe.innerHTML = '<dl><dt>x</dt></dl><h3>x<i>1</i></h3><div class="gpitem"><span>x<small class="you">x</small></span></div><div class="gpitem" data-st="fail"><span>x<small>x</small></span></div>';
  props.append(propsProbe);
  const PROPS_INKS = [['label', 'dt'], ['count', 'h3 i'], ['your move', 'small.you'], ['a failure', '[data-st="fail"] small']].map(([what, sel]) => [what, propsProbe.querySelector(sel)]);
  for (const el of PROPS_INKS.map(([, el]) => el)) el.style.transition = 'none';
  const skills = document.querySelector('#skills');   // Skills, in the list's place on the frame (2026-12-26)
  // words on a fill of the accent's, as drawn (2026-12-26): a Slack draft's Send it now, a count
  const solids = document.createElement('div');
  solids.innerHTML = '<div class="slkdf"><button class="btn go">x</button></div><span class="badge">1</span>'; sheet.append(solids);
  const SOLIDS = [['Send it now', '.btn'], ['a count', '.badge']].map(([what, sel]) => [what, solids.querySelector(sel)]);
  for (const [, el] of SOLIDS) el.style.transition = 'none';
  // a goal's plate on a row, plain and gold, and the head of its sheet (2026-12-29): each word on the ground under it
  const goalProbes = document.createElement('div');
  goalProbes.innerHTML = '<span class="glplate"><em>1 of 5</em></span><span class="glplate won"><em>Reached</em></span>' + ['', ' won'].map(won => '<header class="glscore palette-dark' + won + '"><div><p class="glnum"><b>1</b> of 5</p><div><h2>x</h2><p>x</p></div></div></header>').join('');
  document.querySelector('#goalv').append(goalProbes);
  const GOAL_INKS = [['plate', '.glplate:not(.won) em'], ['gold plate', '.glplate.won em'], ...['', '.won'].flatMap(won => ['.glnum', '.glnum b', 'h2 + p'].map(sel => ['sheet ' + won + sel, '.glscore' + (won || ':not(.won)') + ' ' + sel]))].map(([what, sel]) => [what, goalProbes.querySelector(sel)]);
  const goalGround = el => { const s = getComputedStyle(el.closest('.glplate, .glscore')); return paint(s.backgroundImage === 'none' ? s.backgroundColor : tok(el, 'gold-lo')); };
  // [name, data-theme, data-frame]: each half, the light one in the dark frame too
  const all = [['dark', 'dark', 'dark'], ['light', 'light', 'light'], ['light, dark frame', 'light', 'dark']];
  for (const [name, look, fr] of all) {
    Object.assign(root.dataset, { theme: look, frame: fr });
    looks.push(name);
    for (const [where, el] of [['chat', sheet], ['frame', frame]]) {
      const c = n => paint(tok(el, n)), bg = c('bg'), panel = c('panel'), side = c('side'), bar = c('bar');
      const flat = where === 'chat' ? { bg, panel } : { bg, panel, side, bar };
      const check = (ink, grounds, tint = 0, min = 4.5) => { const col = c(ink);
        for (const [on, g] of Object.entries(grounds)) { const r = ratio(col, tint ? mix(col, g, tint) : g); out.push({ look: name, ink: where + ' ' + ink, on: on + (tint ? ' ' + Math.round(tint * 100) + '% wash' : ''), ratio: +r.toFixed(2), ...(min !== 4.5 && { min }) }); } };
      check('muted', where === 'chat' ? { ...flat, bubble: c('user-bg'), tool: c('tool-bg') } : flat);
      for (const k of SIGNS) check(k, flat);
      // a PR's step (2026-12-14): its colour towards the ink — a count's words on the bare ground, a tag's on a wash of that colour
      for (const k of ['accent', 'needs', 'working-ink', 'idle']) { const col = mix(c(k), c('ink'), .7);
        for (const [on, g] of Object.entries(flat)) for (const tint of [0, .18]) out.push({ look: name, ink: where + ' step ' + k, on: on + (tint ? ' 18% wash' : ''), ratio: +ratio(col, tint ? mix(c(k), g, tint) : g).toFixed(2) }); }
      check('needs', { bg, panel, ...(where === 'frame' ? { side } : {}) }, .15);
      for (const k of STATES) { check(k, { bg, panel, ...(where === 'frame' ? { side } : {}) }); check(k, { bg, panel, ...(where === 'frame' ? { side } : {}) }, .12); }
      if (where === 'chat') {
        check('accent', { bg, panel });
        const il = tok(el, 'inline-bg'); check('code-ink', { 'inline on bg': paint(tok(el, 'bg'), il), 'inline on panel': paint(tok(el, 'panel'), il), 'inline on bubble': paint(tok(el, 'user-bg'), il) });
        for (const k of HL) check(k, { code: c('code-bg') });
        // a drawer's sixteen colours on its ground (2026-12-14): 4.5:1, but for the one that is the ground's own (the
        // dark half's black) and the faintest grey at 3:1 (its bright black; the light half's bright white)
        const floor = look === 'dark' ? { 0: 0, 8: 3 } : { 15: 3 };
        for (let n = 0; n < 16; n++) {
          if (!getComputedStyle(el).getPropertyValue('--ansi-' + n).trim()) out.push({ look: name, ink: 'ansi-' + n, on: 'none set: xterm’s own', ratio: 0 });
          else if (floor[n] !== 0) check('ansi-' + n, { terminal: c('term-bg') }, 0, floor[n]);
        }
      }
    }
    // text on the accent's fills (2026-12-13): white on its one depth (--g-primary: Resume, Commit) and under the pointer
    // (--g-primary-hi, 2026-12-14), the ground on the accent itself (the dialogs' and the tour's buttons)
    const fill = paint(tok(sheet, 'g-primary')), fillHi = paint(tok(sheet, 'g-primary-hi')), accentFill = paint(tok(sheet, 'accent'));
    out.push({ look: name, ink: 'white', on: 'the accent’s fill', ratio: +ratio([255, 255, 255], fill).toFixed(2) });
    out.push({ look: name, ink: 'white', on: 'the accent’s fill under the pointer', ratio: +ratio([255, 255, 255], fillHi).toFixed(2) });
    out.push({ look: name, ink: 'bg', on: 'the accent', ratio: +ratio(paint(tok(sheet, 'bg')), accentFill).toFixed(2) });
    for (const [what, el] of SOLIDS) out.push({ look: name, ink: what, on: 'its fill', ratio: +ratio(paint(getComputedStyle(el).color), paint(getComputedStyle(el).backgroundColor)).toFixed(2) });
    const railOn = paint(tok(rail, 'frame')), propsOn = paint(tok(props, look === 'light' && fr === 'dark' ? 'panel' : 'frame'));
    out.push({ look: name, ink: 'rail', on: 'frame', ratio: +ratio(paint(getComputedStyle(rail).color), railOn).toFixed(2) });
    for (const [what, el] of GOAL_INKS) { const s = getComputedStyle(el), on = goalGround(el); out.push({ look: name, ink: 'a goal’s ' + what, on: 'its ground', ratio: +ratio(mix(paint('rgb(' + on.join(' ') + ')', s.color), on, +s.opacity), on).toFixed(2) }); }
    for (const ink of ['ink', 'muted', 'working-ink']) for (const on of ['side', 'bg', 'code-bg']) out.push({ look: name, ink: 'Skills ' + ink, on, ratio: +ratio(paint(tok(skills, ink)), paint(tok(skills, on))).toFixed(2) });
    out.push({ look: name, ink: 'Skills words', on: 'side', ratio: +ratio(paint(getComputedStyle(skills).color), paint(tok(skills, 'side'))).toFixed(2) });
    for (const [what, el] of PROPS_INKS) out.push({ look: name, ink: 'properties ' + what, on: look === 'light' && fr === 'dark' ? 'panel' : 'frame', ratio: +ratio(paint(getComputedStyle(el).color), propsOn).toFixed(2) });
    const side = paint(tok(frame, 'side')), panel = paint(tok(sheet, 'panel')), under = (...cols) => paint('rgb(' + side.join(' ') + ')', ...cols);
    const wash = [['rest', []], ['pointer', ['color-mix(in srgb, ' + tok(frame, 'ink') + ' 6%, transparent)']], ['asking, under the pointer', ['color-mix(in srgb, ' + tok(frame, 'needs') + ' 15%, transparent)']]];
    for (const [probe, el] of openInks) {
      const s = getComputedStyle(el), step = el.parentElement.dataset.step;
      out.push({ look: name, ink: 'open row ' + el.className + (step ? ' ' + step : ''), on: 'its ground' + (probe.classList.contains('asking') ? ', asking' : ''), ratio: +ratio(paint(s.color), under(getComputedStyle(probe).backgroundColor, s.backgroundColor)).toFixed(2) });
    }
    for (const [on, probe, el] of wordInks) out.push({ look: name, ink: 'a plugin’s words' + (el.classList.contains('xwrong') ? ', wrong' : ''), on: 'row ' + on, ratio: +ratio(paint(getComputedStyle(el).color), under(getComputedStyle(probe).backgroundColor)).toFixed(2) });
    for (const col of TABS) {
      rowProbe.style.setProperty('--repo', col); barProbe.style.setProperty('--repo', col);
      const r = getComputedStyle(rowTab), b = getComputedStyle(barProbe), rowInk = paint(r.color), barInk = paint(b.color);
      for (const [on, cols] of wash) out.push({ look: name, ink: 'tab ' + col, on: 'row ' + on, ratio: +ratio(rowInk, under(...cols, r.backgroundColor)).toFixed(2) });
      out.push({ look: name, ink: 'tab ' + col, on: 'toolbar', ratio: +ratio(barInk, paint('rgb(' + panel.join(' ') + ')', b.backgroundColor)).toFixed(2) });
    }
  }
  rowProbe.remove(); for (const probe of [...openProbes, ...wordProbes.map(([, probe]) => probe)]) probe.remove(); barProbe.remove(); propsProbe.remove(); solids.remove(); goalProbes.remove();
  for (const k of ['theme', 'frame']) if (was[k] === undefined) delete root.dataset[k]; else root.dataset[k] = was[k];
  out.sort((a, b) => a.ratio - (a.min || 4.5) - (b.ratio - (b.min || 4.5)));
  return JSON.stringify({ looks, worst: out.slice(0, 12), checked: out.length });
})()`;
