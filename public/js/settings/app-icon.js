// ---- The app's icon (2026-12-21) --------------------------------------------------------------------------------------
// The one the setup picks (`icon`; the names are lib/app-icon.mjs's), drawn by hand by the numbers of mac/icon/<name>'s
// SVGs, terracotta by day and on graphite at night as the Mac's own, by the board's half (--icon-*, tokens.css). About, the
// lock page, the welcome and the tour show it; Settings › Appearance picks it, which goes on the installed app at once
// (wearIcon in server/update.mjs), and the browser's tab asks for its own.
const ICON_FISH =
  'M169.5 512C275.5 353 402.7 273.5 535.2 273.5C641.2 273.5 715.4 315.9 768.4 400.7L879.7 278.8Q832 512 879.7 745.2L768.4 623.3C715.4 708.1 641.2 750.5 535.2 750.5C402.7 750.5 275.5 671 169.5 512Z';

/** The rail's fish, filled, moved by `to`, its eye and its gill cut through; `id` a name this copy's defs begin with. */
const iconFish = (id, to) =>
  `<mask id="${id}-cuts"><rect x="-600" y="-600" width="2400" height="2400" fill="white"/><circle cx="341.8" cy="464.3" r="50"/><path d="M466.3 358.3Q561.7 512 466.3 665.7" fill="none" stroke="black" stroke-width="38" stroke-linecap="round"/></mask>` +
  `<g transform="${to} scale(.84) translate(-524.6 -512)"><path mask="url(#${id}-cuts)" d="${ICON_FISH}" fill="url(#${id}-mark)" stroke="url(#${id}-mark)" stroke-width="44" stroke-linejoin="round"/></g>`;

/** A star of `rays` round `at`, one a turn of `ray`: an asterisk's, thin at its middle and round at its end. */
const iconStar = (at, rays, ray) =>
  Array.from(
    { length: rays },
    (_, index) => `<path transform="translate(${at}) rotate(${(index * 360) / rays})" d="${ray}"/>`,
  ).join('');

// The first is the default, as lib/app-icon.mjs has it. Thinking's stars are Claude Code's while it works, drawn as the
// plain asterisks they are: Claude's own mark is Anthropic's, and no part of this app's icon.
const APP_ICONS = {
  thinking: {
    name: 'Thinking',
    say: 'A dot that grows into a star as it rises, as Claude Code’s does while it thinks',
    art: id =>
      `<g style="fill: var(--icon-air)"><circle cx="186" cy="450" r="32"/>${iconStar(
        '256 310',
        4,
        'M-8 0L-20 -56A20 20 0 0 1 20 -56L8 0Z',
      )}${iconStar('436 188', 8, 'M-8 0L-20 -106A20 20 0 0 1 20 -106L8 0Z')}</g>${iconFish(id, 'translate(586 604)')}`,
  },
  breath: {
    name: 'Breath',
    say: 'Three bubbles rising from its mouth',
    art: id =>
      `<g fill="none" style="stroke: var(--icon-air)"><circle cx="214" cy="404" r="30" stroke-width="22"/><circle cx="258" cy="292" r="40" stroke-width="24"/><circle cx="212" cy="166" r="52" stroke-width="26"/></g>${iconFish(
        id,
        'translate(578 566)',
      )}`,
  },
  surface: {
    name: 'Surface',
    say: 'Tilted up at the surface, behind a wave',
    art: id =>
      `${iconFish(
        id,
        'translate(500 520) rotate(19)',
      )}<path fill="url(#${id}-wave)" d="M-40 742C80 690 170 690 290 742S500 794 620 742S830 690 950 742S1100 780 1100 780V1100H-40Z"/>`,
  },
  spinnaker: {
    name: 'Spinnaker',
    say: 'Four sails that make a fish',
    art: id =>
      `<mask id="${id}-cuts" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="white"/><circle cx="30" cy="52" r="4.7"/></mask>` +
      `<g transform="translate(41.67 70) scale(9.4066)"><path mask="url(#${id}-cuts)" d="M12 54 35 31 46 53 41 76ZM42 29 64 15 57 36 66 44 52 50ZM53 57 67 51 67 61 48 77ZM74 46 87 32 84 54 87 73 74 61Z" fill="url(#${id}-mark)" stroke="url(#${id}-mark)" stroke-width="2.6" stroke-linejoin="round"/></g>`,
  },
};

/** The icon the setup picks, as the page last heard it. */
const iconPicked = () => (state.config?.icon in APP_ICONS ? state.config.icon : Object.keys(APP_ICONS)[0]);

/** An icon as SVG, its gradients and masks named for `where` it is drawn (2026-12-12): a paint server is found by its id
 *  in the whole document, the first copy's, and draws nothing from a box that is not drawn. */
function appIcon(where, name = iconPicked()) {
  const id = `ic-${where}`;

  const grad = part =>
    `<linearGradient id="${id}-${part}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: var(--icon-${part})"/><stop offset="1" style="stop-color: var(--icon-${part}-lo)"/></linearGradient>`;

  return `<svg class="logo" viewBox="0 0 1024 1024" aria-hidden="true"><defs>${['tile', 'mark', 'wave'].map(grad).join('')}<clipPath id="${id}-box"><rect width="1024" height="1024" rx="236"/></clipPath></defs><g transform="translate(100 100) scale(.8047)" clip-path="url(#${id}-box)"><rect width="1024" height="1024" fill="url(#${id}-tile)"/>${APP_ICONS[name].art(id)}<rect width="1024" height="1024" rx="236" fill="none" style="stroke: var(--icon-rim)" stroke-width="28"/></g></svg>`;
}

/** Settings › Appearance's row: each of them, the one picked, and what the app does about it. */
function showAppIcon() {
  const picked = iconPicked();
  const box = $('#iconPick');

  if (!box.firstChild) {
    box.innerHTML = Object.entries(APP_ICONS)
      .map(
        ([name, icon]) =>
          `<button type="button" role="radio" data-icon="${name}" title="${esc(icon.say)}">${appIcon(`pick-${name}`, name)}<span>${icon.name}</span></button>`,
      )
      .join('');
  }

  for (const button of box.children) button.setAttribute('aria-checked', String(button.dataset.icon === picked));
  $('#iconSay').innerHTML = appIconSay(picked);
}

/** What the pick means for the app: `worn` the icon the installed one has ('' before there were others, null no app),
 *  `can` whether this server gives it another. */
function appIconSay(picked) {
  const { icon, building, build } = state.update || {};

  if (building && build?.what === 'icon') return 'Going on the app: it closes and opens again';

  if (!icon || icon.worn === null) return 'The browser tab’s; the app is not installed here';

  if (icon.worn === picked) {
    return `In the Dock, dark when the Mac’s icons are dark${icon.can ? '. Picking another closes the app and opens it again' : ''}`;
  }

  if (!icon.can) return '<code>mac/build.sh install</code> puts it on the app';

  if (build?.what === 'icon' && build.ok === false) {
    return `<span class="uerr">The app kept its icon: ${esc(build.why || '')}</span>. Pick it again to try again`;
  }

  return building ? 'On the app once it is rebuilt' : 'Not on the app yet: pick it again to put it there';
}

/** The setup heard: the browser tab's icon, the row, and the tour's picture, drawn once. */
function iconSync() {
  const href = `/favicon.ico?${iconPicked()}`;
  const link = $('link[rel="icon"]');

  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  $('#tourLogo').replaceChildren();
  showAppIcon();
}

$('#iconPick').addEventListener('click', event => {
  const button = event.target.closest('[data-icon]');

  if (button) putConfig({ icon: button.dataset.icon }, button);
});
