// ---- the order of a strip's tabs (2026-12-24) --------------------------------------------------------------------
// Tabs stand by kind, in the order opened, until one is dragged along its strip: from then on the chat's order is the one
// you made, and what opens after goes to its end. The order may name tabs that are gone, so one that comes back (⇧⌘T)
// stands where it stood; a tab that becomes another (a new tab its page, the editor its address) keeps its place.
const tabOrder = new Map(); // chat id → its tabs' keys, once dragged
const ORDER_MAX = 100;
const tabNow = new Map(); // a tab that became another → that one, till the strip is drawn: no fold, no growing in

/** `keys`, a chat's tabs by kind, in the order you made. */
function ordered(session, keys) {
  const order = session && tabOrder.get(session.id);

  if (!order) return keys;

  return [...order.filter(key => keys.includes(key)), ...keys.filter(key => !order.includes(key))];
}

/** Tab `key` put before tab `before` on its strip, or, with none, after every tab of pane `group`. */
function orderTab(session, key, before, group) {
  const now = tabKeys(session);
  const had = tabOrder.get(session.id) || [];
  const kept = had.length > ORDER_MAX ? had.filter(known => now.includes(known)) : had; // a long life's gone ones let go of
  const order = [...kept, ...now.filter(known => !kept.includes(known))].filter(known => known !== key);
  const last = keysIn(session, group).findLast(known => known !== key);
  const at = before ? order.indexOf(before) : last ? order.indexOf(last) + 1 : order.length;

  order.splice(at, 0, key);
  tabOrder.set(session.id, order);
}

/** Tab `from` is `to` from now on: its pane, its place and whether it is in front are the new one's. */
function tabBecomes(session, from, to) {
  if (from === to) return;
  if (state.current === session.id) tabNow.set(from, to);
  const place = tabs.get(session.id);
  const homed = homes.get(session.id);
  const order = tabOrder.get(session.id);

  if (place) {
    tabs.set(
      session.id,
      place.map(key => (key === from ? to : key)),
    );
  }

  if (homed?.has(from)) {
    homed.set(to, homed.get(from));
    homed.delete(from);
  }

  if (order?.includes(from)) {
    tabOrder.set(
      session.id,
      order.filter(key => key !== to).map(key => (key === from ? to : key)),
    );
  }
}

/** Where a tab held at (x, y) would go on the strip under the pointer: the pane, and the tab it goes before (null: the
 *  end). Null off the strips, and `still` where letting go moves nothing. */
function slotAt(session, key, from, pointerX, pointerY) {
  const strip = /** @type {HTMLElement} */ (
    document.elementsFromPoint(pointerX, pointerY).find(el => el.matches('.ptabs'))
  );

  if (!strip || !session) return null;
  const group = Number(/** @type {HTMLElement} */ (strip.closest('.grp')).dataset.g);
  const track = strip.querySelector('.ptrack');
  const drawn = [...strip.querySelectorAll('.ptab[data-tab]')].map(el => /** @type {HTMLElement} */ (el));

  const next = drawn.find(el => {
    const rect = el.getBoundingClientRect();

    return pointerX < rect.left + rect.width / 2;
  });

  const at = drawn.findIndex(el => el.dataset.tab === key);
  const to = next ? drawn.indexOf(next) : drawn.length;

  return {
    group,
    track,
    next,
    before: next?.dataset.tab || null,
    still: group === from && (to === at || to === at + 1),
  };
}

const SLOT_EDGE = 36; // this near an end of a strip with more past it, a tab held there scrolls it

/** The line where a held tab would go, drawn on its strip — none for a null slot. */
function showSlot(slot, pointerX = 0) {
  const line = document.querySelector('.ptslot');

  if (!slot?.track || slot.still) line?.remove();
  else {
    const mark = /** @type {HTMLElement} */ (line || html2el('<i class="ptslot" aria-hidden="true"></i>'));
    const last = [...slot.track.querySelectorAll('.ptab[data-tab]')].at(-1);
    const left = slot.next ? slot.next.offsetLeft : last ? last.offsetLeft + last.offsetWidth + 4 : 4;

    if (mark.parentElement !== slot.track) slot.track.append(mark);
    mark.style.transform = `translateX(${left - 3}px)`;
  }

  if (!slot?.track) return;
  const rect = slot.track.getBoundingClientRect();

  if (pointerX < rect.left + SLOT_EDGE) slot.track.scrollLeft -= 14;
  else if (pointerX > rect.right - SLOT_EDGE) slot.track.scrollLeft += 14;
}
