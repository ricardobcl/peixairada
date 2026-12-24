// ---- Settings › Slack (2026-12-24): the setup's `slack` — null, off, until it is switched on here -------------------
function slackSetDraw() {
  $('#slackOn').checked = slackOn();
}

/** One of the pane's switches: its part of the setup over what the rest say. */
const slackPut = (part, box) =>
  putConfig({ slack: { ...(state.config?.slack || {}), ...part } }, box).then(slackSetDraw);

$('#slackOn').addEventListener('change', event => {
  const box = /** @type {HTMLInputElement} */ (event.target);

  if (box.checked) slackPut({}, box);
  else putConfig({ slack: null }, box).then(slackSetDraw);
});
