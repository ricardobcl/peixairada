// ---- places under another's button on the rail (2026-12-28, API 13: a place's `under`) ---------------------------------
// A plugin's place may stand under another's: while that one's button is on the rail, this one has none of its own and is
// a row of the menu that button opens — itself first, so ⏎ is still a way in —, with a few words of its own (`says`) and
// a pin that puts it on the rail (prefs.railPins). That one gone, or kept off the rail in Settings › Plugins
// (prefs.railOff), each has its button as before, so none is ever left with no way in. One that asks you has its red
// button whatever you chose (drawRail): a question is never hidden in a menu.
const RAIL_PIN =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.250 2.500h5.500M6.500 2.500v3.750L4.250 9.500h7.500L9.500 6.250V2.500M8 9.500v4.250"/></svg>';

/** Whether a place's button is on the rail with nothing open and nothing asking. */
const railSits = spec => !prefs.railOff.includes(spec.id) && (!spec.shown || !!spec.shown());

/** The place this one stands under, while that one's button is on the rail; null for a place with a button of its own.
 *  One deep: a place that stands under another holds none. */
function railOver(spec) {
  const over = spec.under ? PLACES.find(one => one.id === spec.under) : null;

  return over && over !== spec && over.rail && !over.under && railSits(over) ? over : null;
}

/** Whether you have its button on the rail: pinned there from the menu it stands in, or not switched off. */
const railOn = spec => (railOver(spec) ? prefs.railPins.includes(spec.id) : !prefs.railOff.includes(spec.id));

/** Its button put on the rail, or taken off it: from its pin, or its switch in Settings › Plugins. One that stands under
 *  another is off by not being pinned, so the day it no longer does its button is back. */
function railPut(spec, on) {
  const under = !!railOver(spec);
  const less = list => list.filter(id => id !== spec.id);

  prefs.railPins = on && under ? [...less(prefs.railPins), spec.id] : less(prefs.railPins);
  prefs.railOff = on || under ? less(prefs.railOff) : [...less(prefs.railOff), spec.id];
  savePrefs();
  drawSides();
  plugRails();
}

/** What stands under a place now, in the order each says (`order`), those with none after, as they came. */
const railUnder = over =>
  PLACES.filter(spec => railOver(spec) === over && (!spec.shown || spec.on() || spec.shown())).sort(
    (left, right) => left.order - right.order,
  );

/** The plugins' buttons in order: each where it came, then the pinned ones, the last pinned last, so what a pin adds moves
 *  none above it. */
function railOrder() {
  const list = document.querySelector('#rplugs .rplist');
  const last = spec => (railOver(spec) ? prefs.railPins.indexOf(spec.id) : -1);

  PLACES.filter(spec => spec.rail && railPlugin(spec))
    .map((spec, index) => ({ spec, index, pin: last(spec) }))
    .sort((left, right) => left.pin - right.pin || left.index - right.index)
    .forEach(({ spec }, index) => {
      const button = list.querySelector(`[data-place="${CSS.escape(spec.id)}"]`);

      if (button && list.children[index] !== button) list.insertBefore(button, list.children[index] || null);
    });
}

/** What a place says beside its name in the menu: its words, else its count; asking you, that. */
function railSays(spec) {
  const mark = spec.mark?.();

  return spec.says?.() || (mark?.asks ? 'asks you' : mark?.n ? String(mark.n) : '');
}

const railFrom = spec => `rail ${spec.id}`;

/** A place's menu beside its button; pressed again, shut. */
function railMenu(button, over) {
  const menu = $('#ctxm');

  if (menu.open && menu._from === railFrom(over)) return menu.close();
  if (ctxJustShut(railFrom(over))) return;
  const box = button.getBoundingClientRect();

  const row = spec => ({
    t: spec.title,
    ic: railIcon(spec.rail.icon),
    says: railSays(spec),
    asks: !!spec.mark?.()?.asks,
    lead: spec === over,
    here: spec.on(),
    tip: spec.on() ? `Leave ${spec.title}` : '',
    fn: () => placePress(spec, 'menu'),
    place: spec,
    ...(spec === over ? {} : { end: railPin(spec) }),
  });

  const names = [over, ...railUnder(over)].map(spec => spec.title.length);

  menu.style.setProperty('--names', `${Math.max(...names)}ch`); // the names' column, the same down the menu
  ctxShow([row(over), { hr: true }, ...railUnder(over).map(row)], box.right + 12, box.top - 6, railFrom(over));
  drawRail(); // its button lit while the menu is up
}

const railPin = spec => ({
  ic: RAIL_PIN,
  t: `${spec.title} on the rail`,
  tip: railOn(spec) ? `Take ${spec.title} off the rail` : `Put ${spec.title} on the rail`,
  on: railOn(spec),
  fn: () => {
    const button = /** @type {HTMLElement} */ (document.querySelector(`#rail [data-place="${CSS.escape(spec.id)}"]`));

    const was = button.hidden;

    railPut(spec, !railOn(spec));

    if (was && !button.hidden && !REDUCED.matches) {
      button.animate([{ transform: 'scale(0.5)' }, { transform: 'none' }], {
        duration: 320,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      });
    }

    return railPin(spec);
  },
});

/** The open menu's words as its places say them now: one read since it opened says so there. */
function railMenuFresh() {
  const menu = $('#ctxm');

  if (!menu.open || !String(menu._from).startsWith('rail ')) return;

  menu._rows.forEach((row, index) => {
    const words = row.place && menu.querySelector(`[data-i="${index}"] .csay`);
    const said = words ? railSays(row.place) : '';

    if (words && words.textContent !== said) words.textContent = said;
  });
}

$('#ctxm').addEventListener('close', () => drawRail());
