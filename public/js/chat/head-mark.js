// ---- a mark in the chat's header: where its work is (2026-12-28, API 13) ----------------------------------------------
// The chat:head slot (core.js), a plugin's `head(chat)`: a few of the six marks (css/marks.css) on a line and a word or
// two, after the PRs' squares, and a box under it at a press. Each is one node from draw to draw, put back where it was
// in a header drawn anew: what changed is an attribute of it, so the ink runs on once, and nothing moves on a first draw.
// When the row is short its word goes first (fitHeadPrs), an amber one's after the controls, then all but one mark, and
// in the narrowest column that one too: ··· has a row for each at any width, and its box opens under ··· then.
const headMarks = { id: null, chips: new Map() }; // the chat they are of; plugin → {el, lead, given}
const headBox = $('#headBox');
/** @type {{ from: string, end: (() => void) | null } | null} */
let headBoxOf = null; // the mark whose box is open

const MARK_PART = ['none', 'low', 'high'];

/** The mark that stays when there is room for one: what broke, else the furthest it is; never the bar, else the first. */
const leadOf = marks => {
  const said = marks.findIndex(mark => mark.lead);
  const broke = marks.findIndex(mark => mark.mark === 'broke');
  const there = marks.findLastIndex(mark => mark.mark === 'on' || mark.mark === 'part');

  return [said, broke, there, 0].find(index => index >= 0);
};

const attr = (el, name, value) => {
  if (value == null || value === false) delete el.dataset[name];
  else el.dataset[name] = value === true ? '' : value;
};

/** One mark's chip, its parts as many as its marks. */
function headChip(given) {
  const el = document.createElement('button');

  el.type = 'button';
  el.className = 'pxmway';
  el.dataset.plugin = given.plugin;
  el.setAttribute('aria-haspopup', 'dialog');
  el.setAttribute('aria-expanded', 'false');

  el.innerHTML = `<span class="pxmline" aria-hidden="true">${given.marks
    .map((mark, index) => `${index ? '<s></s>' : ''}<i class="pxm"></i>`)
    .join('')}</span><span class="pxmword" aria-hidden="true"></span>`;

  // by the dialog itself: one Esc has just shut is told so a moment later, and a press opens it again
  el.onclick = () => (headBox.open && headBoxOf?.from === given.plugin ? headBoxShut() : headBoxOpen(given.plugin));
  return el;
}

/** What it says now, written on the chip it has. */
function headSay({ el, given }) {
  const line = el.querySelector('.pxmline');
  const word = el.querySelector('.pxmword');
  const lead = leadOf(given.marks);

  line.classList.toggle('pxmold', given.old);

  el.querySelectorAll('.pxm').forEach((mark, index) => {
    const now = given.marks[index];

    attr(mark, 'm', now.mark);
    attr(mark, 'p', now.mark === 'part' ? now.level || 'none' : null);
    attr(mark, 'now', now.mark === 'broke' && now.now);
    attr(mark, 'shut', now.mark === 'gate' && now.shut);
    attr(mark, 'lead', index === lead);
  });

  el.querySelectorAll('s').forEach((leg, index) => attr(leg, 'l', given.marks[index].leg || 'road'));
  if (word.textContent !== given.words) word.textContent = given.words;
  attr(el, 'new', given.tone === 'news');
  attr(el, 'needs', given.tone === 'warn');
  el.setAttribute('aria-label', given.label);
  el.title = given.label;
}

/** The marks of the open chat, on the header as it is drawn: true when one came, went or is another size. */
function headMarksDraw(session) {
  const at = $('#headAt');

  if (!at || session?.id !== state.current) return false;

  if (headMarks.id !== session.id) {
    headMarks.id = session.id;
    headMarks.chips.clear();
    headBoxShut();
  }

  const given = fill('chat:head', session);
  let moved = false;

  for (const [plugin, chip] of headMarks.chips) {
    if (given.some(one => one.plugin === plugin && one.marks.length === chip.given.marks.length)) continue;
    chip.el.remove();
    headMarks.chips.delete(plugin);
    if (headBoxOf?.from === plugin && !given.some(one => one.plugin === plugin)) headBoxShut();
    moved = true;
  }

  for (const one of given) {
    const chip = headMarks.chips.get(one.plugin) || { el: headChip(one), given: one };

    if (chip.given.words !== one.words || chip.given.tone !== one.tone) moved = true;
    chip.given = one;
    headSay(chip);
    headMarks.chips.set(one.plugin, chip);

    if (!chip.el.isConnected) {
      at.before(chip.el);
      moved = true;
    }
  }

  return moved;
}

hear('board:drawn', () => {
  const session = state.sessions.get(state.current);

  if (session && headMarksDraw(session)) fitHeadPrs();
});

// ---- its box ----------------------------------------------------------------------------------------------------------

/** Under the header, its right edge the chip's, or ···'s while the chip is folded into it, 12 px from the window's sides; the app's page is lowered meanwhile. */
function headBoxPlace() {
  const chip = headBoxOf && headMarks.chips.get(headBoxOf.from)?.el;

  if (!chip?.isConnected) return;
  const from = chip.classList.contains('hfold') ? $('#moreBtn') : chip;
  const rect = from.getBoundingClientRect();
  const width = headBox.offsetWidth;

  headBox.style.top = `${Math.round(Math.min($('#shead').getBoundingClientRect().bottom, rect.bottom + 9) + 6)}px`;
  headBox.style.left = `${Math.round(Math.max(12, Math.min(rect.right, innerWidth - 12) - width))}px`;
}

function headBoxOpen(plugin) {
  const chip = headMarks.chips.get(plugin);

  if (!chip) return;
  headBoxShut();
  used('press:headMark');

  const inside = document.createElement('div');

  headBox.replaceChildren(inside);
  headBox.setAttribute('aria-label', chip.given.label);
  const here = { from: plugin, end: null };

  headBoxOf = here;
  here.end = chip.given.open(inside, () => headBoxOf === here && headBoxShut()); // kept past its box, it shuts no other
  if (headBoxOf !== here) return here.end(); // it shut its own as it opened, with no end to tell yet
  chip.el.setAttribute('aria-expanded', 'true');
  headBox.show();
  headBox.focus(); // the box itself, so none of its buttons wears a ring you did not ask for
  headBoxPlace();
  repostPane();
}

function headBoxShut() {
  if (headBox.open) headBox.close();
  if (!headBoxOf) return;
  const { from, end } = headBoxOf;

  headBoxOf = null;
  headBox.replaceChildren();
  headMarks.chips.get(from)?.el.setAttribute('aria-expanded', 'false');
  end?.();
}

headBox.addEventListener('close', () => !headBox.open && headBoxShut()); // Esc and a key shut the dialog alone, and it says so a task later

// A press anywhere else, by its path, as ···'s: what was pressed may be gone by now. A menu the box opened is its own.
document.addEventListener('click', event => {
  if (!headBoxOf) return;

  const inside = event
    .composedPath()
    .some(node => node instanceof Element && node.matches('#headBox, #ctxm, .pxmway, [data-mark]'));

  if (!inside) headBoxShut();
});

window.addEventListener('resize', headBoxPlace);

/** Its rows in ···: what each says, and its box at a press. */
const headMarkRows = () =>
  [...headMarks.chips.values()].map(
    ({ given }, index) =>
      `<button class="hmi" id="headRow${index}" data-mark="${esc(given.plugin)}" aria-haspopup="dialog" title="${esc(given.label)}"><span></span><span class="lbl">${esc(given.words[0].toUpperCase() + given.words.slice(1))}…</span><span class="k"></span></button>`,
  );
