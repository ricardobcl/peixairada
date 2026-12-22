// ---- a row of choices, shared across places (API 9, 2026-12-22: handle.choices(box, {id, options, …})) ---------------
// One press picks one of a few things a place is about, and every place whose row has the same `id` opens on it, whatever
// plugin's it is. The board knows the ids and the labels, never what they are.
//   A button moves you: the last one pressed is yours, in every place, over a restart (`peixairada-choices`, read each
//   time it is wanted, so two pages of the board never write over each other).
//   A link visits: opened `at` one, or `go(id, {visit: true})`, the row shows it and yours stays, a way back beside it.
//   A `visit` option is ever a visit, by whatever way: never kept, no key, over as the place is left.
//   What a place cannot do is dimmed and says why, and yours being one of those, the last one it can do is shown.
// The row never rearranges: a mark is drawn in the room each name has before it, and short of width the names go down to
// three letters, in their order. Made again while its place is open (a plugin that draws itself anew), it is where it was.
const CHOICES_KEY = 'peixairada-choices';
const CHOICE_ROW = /^[a-z][a-z0-9-]{0,31}$/;
const CHOICE_ID = /^[\w.:-]{1,64}$/;
const CHOICES_KEPT = 9; // a row's last ones, newest first: what a place that cannot do yours falls back on

/** @type {Set<any>} */
const choiceRows = new Set(); // the rows drawn now
const choiceVisits = new Map(); // a row's id → the ids any plugin said are only visits: never kept, whoever asks
const choiceStood = new Map(); // where each row of the open place stands, by its id, for one made again there

/** The rows' memory: a row's id → its ids pressed, the newest first. */
function choicesRead() {
  try {
    const kept = JSON.parse(localStorage.getItem(CHOICES_KEY) || '{}');

    return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  } catch {
    return choicesRead.held; // no storage to be had, or not JSON
  }
}

choicesRead.held = /** @type {Record<string, string[]>} */ ({});

function choicesWrite(kept) {
  choicesRead.held = kept;

  try {
    localStorage.setItem(CHOICES_KEY, JSON.stringify(kept));
  } catch {
    // storage refused: kept as long as the page
  }
}

/** A row's ids pressed, the newest first, without one that is only ever a visit. */
const choicesOf = row => {
  const ids = choicesRead()[row];

  return (Array.isArray(ids) ? ids : []).filter(
    one => typeof one === 'string' && CHOICE_ID.test(one) && !choiceVisits.get(row)?.has(one),
  );
};

/** One pressed is yours: first of its row's. One that is only a visit is never written, whoever asks. */
function choiceKeep(row, id) {
  if (choiceVisits.get(row)?.has(id)) return;
  choicesWrite({ ...choicesRead(), [row]: [id, ...choicesOf(row).filter(one => one !== id)].slice(0, CHOICES_KEPT) });
}

/** What a plugin gives as its options, as the row has them; or a throw saying what is wrong. */
function choiceOptions(given) {
  if (!Array.isArray(given) || !given.length) throw new Error('choices: options, a list of {id, label}');

  const seen = new Set();

  return given.map(option => {
    const id = String(option?.id ?? '');

    if (!CHOICE_ID.test(id) || id === 'all') throw new Error(`choices: "${id}" is not an option's id`);
    if (seen.has(id)) throw new Error(`choices: two options are "${id}"`);
    seen.add(id);
    const label = extText(option.label ?? id, 40) || id;

    return {
      id,
      label,
      short: extText(option.short || [...label].slice(0, 3).join(''), 6),
      tip: extText(option.tip, 200),
      visit: option.visit === true,
      apart: option.apart === true || option.visit === true,
      say: extText(option.say, 60),
    };
  });
}

/** The words a plugin's `off` or `dot` gives for an option, or none. */
const choiceWord = (row, what, id) => {
  const said = typeof row.given[what] === 'function' ? extCall(row.name, what, () => row.given[what](id)) : null;

  return said ? extText(said === true ? '' : said, 200) || ' ' : '';
};

const choiceOption = (row, id) => row.options.find(option => option.id === id) || null;

/** Yours as this row can show it: the last one pressed that it can do, else its first. `kept` is the last one pressed,
 *  whether it can or not. */
function choiceHome(row) {
  const kept = choicesOf(row.id).filter(id => choiceOption(row, id));
  const can = id => !row.offs.get(id);

  return {
    kept: kept[0] || null,
    id: kept.find(can) || row.options.find(option => !option.visit && can(option.id))?.id || row.options[0].id,
  };
}

/** A row's button, its parts there from the start: what changes on it is written in place, so it never moves. */
function choiceButton(option, at) {
  const button = document.createElement('button');

  button.type = 'button';
  button.className = 'xchb';
  button.dataset.choice = option.id;

  button.innerHTML = option.visit
    ? `${ICON.lock}<span class="xchf">${esc(option.label)}</span><span class="xchs">${esc(option.short)}</span><i class="xchd" hidden></i>`
    : `${at ? `<i class="xchk" aria-hidden="true">${at}</i>` : ''}<i class="xchd" hidden></i><span class="xchf">${esc(option.label)}</span><span class="xchs">${esc(option.short)}</span>`;

  return button;
}

/** A row's trays: All, the options in order, a new tray at each one that sits apart. */
function choiceDraw(row) {
  const trays = [];

  const tray = (visit = false) => {
    const el = document.createElement('div');

    el.className = `xcht${visit ? ' xchv' : ''}`;
    trays.push(el);
    return el;
  };

  if (row.all) tray().append(choiceButton({ id: 'all', label: row.all, short: row.all }, 0));

  let at = 0;
  let last = null;

  for (const option of row.options) {
    if (!last || option.apart) last = tray(option.visit);
    if (!option.visit) at += 1;
    last.append(choiceButton(option, !option.visit && at <= 9 ? at : 0));
    if (option.apart) last = null;
  }

  row.el.replaceChildren(...trays);
}

/** An attribute written when it changed; a title the tip has taken (tip.js) is looked at where it is. */
function choiceSay(el, name, value) {
  const now = name === 'title' ? (el.dataset.tip ?? el.getAttribute('title')) : el.getAttribute(name);

  if (now === value) return;
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}

/** What the row says now: which is pressed, what is off and why, what wants you, the line under it. */
function choiceShow(row) {
  let at = 0;

  for (const option of [...(row.all ? [{ id: 'all', label: row.all, tip: '', visit: false }] : []), ...row.options]) {
    const button = row.el.querySelector(`[data-choice="${CSS.escape(option.id)}"]`);
    const off = row.offs.get(option.id) || '';
    const dot = off ? '' : row.dots.get(option.id) || '';
    const said = (off || dot || option.tip || (option.visit ? 'a visit: it ends when you leave' : '')).trim();
    const key = option.id !== 'all' && !option.visit && ++at <= 9 ? ` · ⌃${at}` : '';

    choiceSay(button, 'aria-pressed', String(row.value === option.id));
    choiceSay(button, 'aria-disabled', off ? 'true' : null);
    choiceSay(button, 'aria-label', `${option.label}${said ? `: ${said}` : ''}`);
    choiceSay(button, 'title', said || key ? `${option.label}${said ? ` — ${said}` : ''}${key}` : null);
    button.querySelector('.xchd').hidden = !dot;
  }

  const shown = choiceOption(row, row.value);
  const only = row.visiting && !!shown?.visit; // a visit by what it is, not by how it was opened

  setHtml(row.line, choiceLine(row, shown));
  row.line.hidden = !row.line.childElementCount;
  row.line.classList.toggle('xchonly', only);
  row.root?.classList.toggle('xvisit', only);
}

const choiceCap = text => text.charAt(0).toUpperCase() + text.slice(1);

/** The line under the row: whose this is and the way back, on a visit; why it is not yours, where yours cannot be. */
function choiceLine(row, shown) {
  if (!shown) return '';
  const home = choiceHome(row);
  const yours = row.label ? `Your ${esc(row.label.toLowerCase())} is` : 'Yours is';
  const label = id => esc(id === 'all' ? row.all : choiceOption(row, id).label);
  const back = `<button type="button" class="btn" data-chback>Back to ${label(choiceBackTo(row))}</button>`;

  if (row.visiting && shown.visit) {
    return `<span><b>${esc(choiceCap(shown.label))}${shown.say ? `, ${esc(shown.say)}` : ''}.</b> A visit: it ends when you leave ${esc(choiceWhere(row))}.</span>${back}`;
  }

  if (row.visiting) {
    return `<span>${row.how ? `Opened from ${esc(row.how)} on` : 'A visit to'} ${esc(shown.label)}. ${yours} still ${label(home.kept || home.id)}.</span>${back}<button type="button" class="btn" data-chstay>Stay on ${esc(shown.label)}</button>`;
  }

  const wanted = row.wanted || (home.kept !== shown.id && home.id === shown.id ? home.kept : null);
  const why = wanted && row.offs.get(wanted);

  return why
    ? `<span>${esc(choiceCap(why.trim() || `${choiceOption(row, wanted).label} is not here`))}, so this is ${esc(shown.label)}.${wanted === home.kept ? ` ${yours} still ${label(wanted)}.` : ''}</span>`
    : '';
}

/** The place a row is in, by its name. */
const choiceWhere = row => PLACES.find(spec => spec.id === row.root?.dataset.place)?.title || 'this tab';

/** What `off` and `dot` say, asked again, and the row by it. */
function choiceLook(row) {
  for (const { id } of row.options) {
    row.offs.set(id, choiceWord(row, 'off', id));
    row.dots.set(id, choiceWord(row, 'dot', id));
  }

  if (row.all) row.dots.set('all', '');
}

/** The row on another one, drawn, and its plugin told when anything changed. */
function choiceTurn(row, id, { visiting = false, from = null, how = '' } = {}) {
  const was = row.value;
  const same = was === id && row.visiting === visiting;

  Object.assign(row, { value: id, visiting, from, how, wanted: null });
  choiceStand(row);
  choiceShow(row);
  choiceFit(row);
  if (!same) extCall(row.name, 'choices: onChange', () => row.given.onChange?.(id, { visit: visiting, was }));
}

/** One pressed, which is yours from then on, or one visited, which leaves yours as it is. */
function choiceTo(row, id, { visit = false, how = '' } = {}) {
  const option = choiceOption(row, id);

  // yours, opened by a link, is no visit
  if (option?.visit || (option && visit && id !== choiceHome(row).id)) {
    return choiceTurn(row, id, { visiting: true, from: row.visiting ? row.from : row.value, how });
  }

  if (option) choiceKeep(row.id, id);
  choiceTurn(row, id);
}

/** Where the way back from a visit goes: to what the row was on before it, else to yours. */
const choiceBackTo = row => (row.from && !row.offs.get(row.from) ? row.from : choiceHome(row).id);

/** Where a row stands in the open place, for one made again there. */
const choiceStand = row => {
  if (choiceInPlace(row)) {
    choiceStood.set(row.id, { value: row.value, visiting: row.visiting, from: row.from, how: row.how });
  }
};

/** Whether a row is the open place's, not a tab's. */
const choiceInPlace = row => !!xp.on && row.root?.dataset.place === xp.on;

/** A press of an option, by the pointer or its key; one this place cannot do says why. */
function choicePress(row, id) {
  const why = row.offs.get(id);

  if (why) {
    note(row.el.querySelector(`[data-choice="${CSS.escape(id)}"]`), choiceCap(why.trim() || 'Not here'));
    return;
  }

  if (row.value === id && !(row.visiting && !choiceOption(row, id)?.visit)) return;
  choiceTo(row, id);
}

/** The names as long as there is room for: whole, then the pressed one whole and three letters of the rest, then three
 *  of each; the row on a line of its own where the head has no room for it beside the rest. */
function choiceFit(row) {
  const { box, el, line } = row;
  const head = box.parentElement;

  if (!el.isConnected || !el.clientWidth) return;
  box.classList.remove('xchown');
  el.dataset.fit = '0';

  // beside a title and buttons, all on one line, or the row has the next
  if (head && getComputedStyle(head).display === 'flex') {
    const middles = [...head.children]
      .filter(child => child !== line && /** @type {HTMLElement} */ (child).offsetParent)
      .map(child => (rect => rect.top + rect.height / 2)((child === box ? el : child).getBoundingClientRect()));

    box.classList.toggle('xchown', Math.max(...middles) - Math.min(...middles) > 14);
  }

  for (const fit of ['1', '2']) {
    if (el.scrollWidth <= el.clientWidth + 1) return;
    el.dataset.fit = fit;
  }
}

const choiceSight =
  'ResizeObserver' in window
    ? new ResizeObserver(entries => {
        for (const { target, contentRect } of entries) {
          for (const row of choiceRows) {
            if (row.sees !== target || row.width === Math.round(contentRect.width)) continue; // its height is not the row's

            row.width = Math.round(contentRect.width);
            choiceFit(row);
          }
        }
      })
    : null;

/** handle.choices: the row drawn in `box`, on yours, on All or `at` a visit; `onChange` hears what changes it after. */
function extChoices(name, box, given = {}) {
  extBox('choices', box);
  if (!CHOICE_ROW.test(String(given.id))) throw new Error(`choices: "${given.id}" is not a row's id`);

  const options = choiceOptions(given.options);
  const line = given.line instanceof HTMLElement ? given.line : document.createElement('div');

  const row = {
    name,
    id: String(given.id),
    given,
    options,
    all: given.all ? extText(given.all, 40) : '',
    label: extText(given.label, 40),
    box,
    line,
    root: /** @type {HTMLElement | null} */ (extRoot(box)),
    el: document.createElement('div'),
    offs: new Map(),
    dots: new Map(),
    value: null,
    visiting: false,
    from: null, // what the row was on before a visit
    how: '', // what opened it on a visit, in its plugin's words
    wanted: null, // one it was opened at and cannot do
    sees: null,
    width: 0,
  };

  // the ids that are only visits, whoever says so: out of what was kept before one was
  const visits = options.filter(option => option.visit).map(option => option.id);

  if (visits.length) {
    choiceVisits.set(row.id, new Set([...(choiceVisits.get(row.id) || []), ...visits]));
    const kept = choicesRead();
    const left = choicesOf(row.id);

    if (Array.isArray(kept[row.id]) && kept[row.id].length !== left.length) choicesWrite({ ...kept, [row.id]: left });
  }

  // one row of an id in a place: a plugin that draws itself again draws it again
  for (const other of [...choiceRows]) if (other.id === row.id && other.root === row.root) other.close();

  row.el.className = 'xch';
  row.el.setAttribute('role', 'group');
  row.el.setAttribute('aria-label', row.label || 'Choices');
  line.classList.add('xchl');
  line.classList.toggle('xchbar', line === given.line); // a bar of its own, across the place
  line.setAttribute('role', 'status');
  box.classList.add('xchbox');
  box.append(row.el);

  // its line: where the plugin says, else the next of the head the row is in, else under the row
  if (line !== given.line) {
    const head = box.parentElement;

    (head && getComputedStyle(head).display === 'flex' ? head : box).append(line);
  }

  choiceDraw(row);
  choiceLook(row);

  const home = choiceHome(row);
  const at = given.at == null ? null : String(given.at);
  const stood = choiceInPlace(row) ? choiceStood.get(row.id) : null;

  row.value = row.all && given.start === 'all' ? 'all' : home.id;

  if (at !== null && !choiceOption(row, at)) extSlip(name, 'choices', new Error(`at: there is no "${at}"`));
  else if (at !== null && row.offs.get(at)) Object.assign(row, { wanted: at, value: home.id });
  else if (at === home.id) row.value = at;
  else if (at !== null) {
    Object.assign(row, { from: row.value, value: at, visiting: true, how: extText(given.from, 60) });
  } else if (
    stood &&
    (stood.value === 'all' ? row.all : choiceOption(row, stood.value) && !row.offs.get(stood.value))
  ) {
    Object.assign(row, stood);
  }

  const press = event => {
    const button = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('button'));

    if (!button) return;
    if ('chback' in button.dataset) choiceTurn(row, choiceBackTo(row));
    else if ('chstay' in button.dataset) choiceTo(row, row.value);
    else if (button.dataset.choice) choicePress(row, button.dataset.choice);
  };

  const gone = extKeep(box, () => {
    choiceRows.delete(row);
    postChoices();
    if (![...choiceRows].some(other => other.sees === row.sees)) choiceSight?.unobserve(row.sees);
    row.root?.classList.remove('xvisit');
    row.el.remove();
    line.removeEventListener('click', press);
    line.className = line.className.replace(/\bxch\w+\b ?/g, '');
    if (line === given.line) line.replaceChildren();
    else line.remove();
    line._drawn = null;
    box.classList.remove('xchbox', 'xchown');
  });

  row.close = gone;
  row.el.addEventListener('click', press);
  line.addEventListener('click', press);
  choiceRows.add(row);
  postChoices();
  choiceStand(row);
  choiceShow(row);
  choiceFit(row);
  row.sees = row.root || box;
  choiceSight?.observe(row.sees);

  return Object.freeze({
    get value() {
      return row.value;
    },
    get visiting() {
      return row.visiting;
    },
    go: (id, { visit = false, from = '' } = {}) => {
      if (!choiceRows.has(row) || !(id === 'all' ? row.all : choiceOption(row, id)) || row.offs.get(id)) return false;
      choiceTo(row, String(id), { visit: visit === true, how: extText(from, 60) });
      return true;
    },
    redraw: () => {
      if (!choiceRows.has(row)) return;
      choiceLook(row);
      choiceShow(row);
      choiceFit(row);
    },
    close: gone,
  });
}

// yours pressed on another page of the board: what a row says of it is said again, and what it shows stays
window.addEventListener('storage', event => {
  if (event.key === CHOICES_KEY) for (const row of choiceRows) choiceShow(row);
});

// ---- its keys ------------------------------------------------------------------------------------------------------
/** The row ⌃ and a digit press: the open place's, the first of it. */
const choiceKeyed = () =>
  document.activeElement?.closest('.tbody') // a terminal beside a place in the list's column keeps its own
    ? null
    : [...choiceRows].find(row => choiceInPlace(row) && row.el.isConnected) || null;

/** …and which of its options ⌃ and that digit is, or null: the key is then no key of the board's. */
const choiceAt = at => choiceKeyed()?.options.filter(option => !option.visit)[at] || null;

/** The app told how many of the keys there are now, for one pressed on a page in the place (Keys.swift's choiceKeys):
 *  after a row is made or closed, once the place has shut or drawn itself. */
const postChoices = () =>
  queueMicrotask(() => {
    const count = inApp ? Math.min(9, choiceKeyed()?.options.filter(option => !option.visit).length || 0) : 0;

    if (!inApp || postChoices.count === count) return;
    postChoices.count = count;
    post({ type: 'choices', count });
  });

postChoices.count = 0;

/** ⌃1 to ⌃9: an option of the open place's row by its place in it, one that is only a visit never. */
function hotChoice(at) {
  const option = choiceAt(at);

  if (!option) return false;
  choicePress(choiceKeyed(), option.id);
  return true;
}

// ⌃ held: each option's digit shown in the room its mark has
for (const type of ['keydown', 'keyup', 'blur']) {
  window.addEventListener(
    type,
    event => {
      const on = type === 'keydown' && /** @type {KeyboardEvent} */ (event).key === 'Control';

      if (type === 'keydown' && !on) return;
      if (type === 'keyup' && /** @type {KeyboardEvent} */ (event).key !== 'Control') return;
      for (const row of choiceRows) row.el.classList.toggle('xchkeys', on && row === choiceKeyed());
    },
    true,
  );
}
