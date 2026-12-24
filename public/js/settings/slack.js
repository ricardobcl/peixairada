// ---- Settings › Slack (2026-12-24): the setup's `slack` — null, off, until it is switched on here -------------------
function slackSetDraw() {
  const on = slackOn();
  const open = on && state.config.slack.open === 'app' ? 'app' : 'side';

  $('#slackOn').checked = on;
  $('#slackOpenRow').classList.toggle('off', !on);

  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (
    document.querySelectorAll('#slackOpenPick [data-open]')
  )) {
    button.setAttribute('aria-checked', String(on && button.dataset.open === open));
    button.disabled = !on;
  }

  $('#slackOpenSay').textContent = !on
    ? 'Slack in the board is off'
    : `${
        open === 'app'
          ? `Slack’s own app; with ⌥, ${inApp ? 'its page beside the chat' : 'its page in the browser'}`
          : inApp
            ? 'Slack’s own page on a tab of the chat: sign in there once, as in a browser. With ⌥, Slack’s app'
            : 'Its page, in the browser; with ⌥, Slack’s app'
      }`;
}

/** One of the pane's picks: its part of the setup over what the rest say. */
const slackPut = (part, box) =>
  putConfig({ slack: { ...(state.config?.slack || {}), ...part } }, box).then(slackSetDraw);

$('#slackOn').addEventListener('change', event => {
  const box = /** @type {HTMLInputElement} */ (event.target);

  if (box.checked) slackPut({}, box);
  else putConfig({ slack: null }, box).then(slackSetDraw);
});

for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (
  document.querySelectorAll('#slackOpenPick [data-open]')
)) {
  button.addEventListener('click', () => slackPut({ open: button.dataset.open }, button));
}
