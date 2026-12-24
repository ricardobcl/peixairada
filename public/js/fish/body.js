// ---- the fish awake (2026-12-24) ----------------------------------------------------------------------------------------
// It keeps its pixels, on the bar. What an answer is about lights up on the list, when its card is in sight.
const fishSink = () => {};
const fishUp = () => {};
const fishDown = () => {};
const fishReads = () => {};
const [fishRise, fishThinks] = /** @type {((what: any) => void)[]} */ ([fishUp, fishDown]);

function fishShow(id) {
  const card = document.querySelector(`#slist > .card[data-id="${CSS.escape(id)}"]`);

  if (!card) return;
  card.classList.add('fishlit');
  setTimeout(() => card.classList.remove('fishlit'), 3200);
}
