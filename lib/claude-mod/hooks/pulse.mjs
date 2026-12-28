// A message on its way (2026-12-28): a light that runs along a line. A module of its own, for Claude Code draws it by
// itself, on its own clock: the card round it is not drawn again.
const WIDE = 18;
const TAIL = 5;
const GAP = 6; // …of nothing, before it comes again

export default function Pulse({ on, off, ink, words }, surface) {
  const { Box, Text } = surface.elements;

  if (surface.state === undefined) {
    surface.setState(0);
    surface.every(90, () => surface.isMotionReduced || surface.setState((surface.state ?? 0) + 1));
  }

  const at = surface.isMotionReduced ? WIDE - 1 : (surface.state ?? 0) % (WIDE + GAP);

  const cells = Array.from({ length: WIDE }, (_, cell) =>
    h(Text, { color: at - cell >= 0 && at - cell < TAIL ? on : off }, '━'),
  );

  return h(Box, { gap: 1 }, h(Box, null, ...cells), h(Text, { color: ink }, words));
}
