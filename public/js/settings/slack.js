// ---- Settings › Slack (2026-12-24): the setup's `slack` — null, off, until it is switched on here -------------------
function slackSetDraw() {
  const on = slackOn();
  const open = on && state.config.slack.open === 'side' ? 'side' : 'app';

  $('#slackOn').checked = on;
  $('#slackOpenRow').classList.toggle('off', !on);

  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (
    document.querySelectorAll('#slackOpenPick [data-open]')
  )) {
    button.setAttribute('aria-checked', String(on && button.dataset.open === open));
    button.disabled = !on;
  }

  $('#slackCards').checked = on && state.config.slack.cards === true;
  $('#slackCards').disabled = !on;
  $('#slackCardsRow').classList.toggle('off', !on);

  $('#slackCardsSay').textContent = on
    ? 'Over Claude Code’s own, in a chat that runs here: real type, a draft you can edit in its place, a box to answer a thread. On trial'
    : 'Slack in the board is off';

  const watch = on && state.config.slack.watch === true;
  const last = watch && state.slackLook?.watch;

  $('#slackWatch').checked = watch;
  $('#slackWatch').disabled = !on;
  $('#slackWatchRow').classList.toggle('off', !on);

  $('#slackWatchSay').textContent = !on
    ? 'Slack in the board is off'
    : `Every 15 minutes, for up to 8 threads that chats not done came from: a look through your Claude, about 10 seconds and a cent or two each time. The card says “2 new replies”, and nothing notifies you. Not in the loops’ quiet hours, nor while you are away${
        last?.error
          ? `. The last look failed: ${last.error}`
          : last?.at
            ? `. Last looked ${slackTime(last.at)}, at ${several(last.threads, 'thread')}`
            : ''
      }`;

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

$('#slackCards').addEventListener('change', event => {
  const box = /** @type {HTMLInputElement} */ (event.target);

  slackPut({ cards: box.checked }, box);
});

$('#slackWatch').addEventListener('change', event => {
  const box = /** @type {HTMLInputElement} */ (event.target);

  slackPut({ watch: box.checked }, box);
});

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
