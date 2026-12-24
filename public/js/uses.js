// What you open and press, counted (server/uses.mjs), while Settings › Usage says so and not before: `used` says a kind
// of thing and how it went, never its address or its name. Where from is the press it is called in. Said together, a few
// seconds on, and as the page is left.
const USES_MS = 5000;
const usesHeld = new Map(); // `what place` → { what, place, times, failed }
let usesTimer = 0;

/** Where the press this runs in was: a terminal, the transcript, the header or a strip, a key. */
function usePlace() {
  const event = window.event;

  if (event instanceof KeyboardEvent) return 'key';
  const at = event instanceof Event && event.target instanceof Element ? event.target : null;

  if (at?.closest('.tbody')) return 'terminal';
  if (at?.closest('#log')) return 'words';
  if (at?.closest('#shead, .ptabs, #hmenu')) return 'bar';
  return 'else';
}

function used(what, { failed = false, place = usePlace() } = {}) {
  if (!state.tracking?.uses) return;
  const name = `${what} ${place}`;
  const held = usesHeld.get(name) || { what, place, times: 0, failed: 0 };

  held.times++;
  if (failed) held.failed++;
  usesHeld.set(name, held);
  usesTimer ||= setTimeout(usesSay, USES_MS);
}

async function usesSay() {
  clearTimeout(usesTimer);
  usesTimer = 0;
  const uses = [...usesHeld.values()];

  usesHeld.clear();
  if (!uses.length || !state.tracking?.uses) return;

  try {
    await api('POST', '/api/uses', { uses });
  } catch {
    // a count lost with the server away: worth no word, and no second try
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') usesSay();
});

/** What kind of thing an address is. */
function useKind(url, ide = false) {
  if (ide) return 'open:editor';
  const address = String(url || '');

  if (GH_PR.test(address)) return 'open:pr';
  if (/^mailto:/i.test(address)) return 'open:mail';
  if (/^[a-z-]+:\/\/file\//i.test(address)) return 'open:file';
  if (/^https?:\/\/(?:localhost|[\w-]+\.localhost|127\.[\d.]+|\[::1\])(?:[:/?#]|$)/i.test(address)) return 'open:local';
  if (/^https:\/\/[\w-]+\.slack\.com\//i.test(address)) return 'open:slack';
  if (/^https:\/\/[^/]+\/browse\/[A-Z][A-Z\d]+-\d+/.test(address)) return 'open:ticket';
  return IN_PANE.test(address) ? 'open:page' : 'open:other';
}

// The chat's own buttons, by the id each has in the page: one with none, or one made with a number in it, is not counted.
document.addEventListener(
  'click',
  event => {
    const button = event.isTrusted && event.target instanceof Element && event.target.closest('button[id]');

    if (button && button.closest('#chat, #hmenu') && /^[a-z][A-Za-z]{1,24}$/.test(button.id)) {
      used(`press:${button.id}`);
    }
  },
  true,
);

const USE_WORDS = {
  'open:pr': 'A PR opened',
  'open:page': 'A web page opened',
  'open:local': 'A page of this computer’s opened',
  'open:file': 'A file opened',
  'open:editor': 'VS Code Web opened',
  'open:ticket': 'A ticket opened',
  'open:slack': 'A Slack link opened',
  'open:mail': 'A mail link opened',
  'open:other': 'Another link opened',
};

const USE_MODS = { altcmd: 'alt', ctrlcmd: 'ctrl' }; // peixKey's mods, as KEYS writes them

/** A count's name in words: the key's own row, the button's own title. */
function useSay(what) {
  if (USE_WORDS[what]) return USE_WORDS[what];
  const [kind, name, code] = what.split(':');

  if (kind === 'tab') return `Tab: ${name}`;

  if (kind === 'press') {
    const button = $(`#${name}`);

    return `Button: ${button?.getAttribute('aria-label') || button?.dataset.tip || button?.title || button?.textContent.trim() || name}`;
  }

  const row = KEYS.find(entry => entry[4]?.includes(`${USE_MODS[name] || name}:${code}`));

  return row ? `${row[0]} ${String(row[2]).replace(/<[^>]+>/g, '')}` : `${name} ${code}`;
}

/** The list under the switch: the last two weeks, the most used first. */
async function usesShow() {
  const box = $('#usesList');

  await usesSay();

  try {
    const { uses, from } = await api('GET', '/api/uses');

    box.innerHTML = uses.length
      ? `<p>The last two weeks${from ? `, counted since ${esc(from)}` : ''}</p><table>${uses
          .map(
            use =>
              `<tr><td>${esc(useSay(use.what))}</td><td class="num">${use.times.toLocaleString()}</td><td>${use.failed ? `${use.failed.toLocaleString()} failed` : ''}</td></tr>`,
          )
          .join('')}</table>`
      : '<p>Nothing counted yet</p>';
  } catch (error) {
    box.textContent = `Could not read the counts: ${error.message}`;
  }
}

$('#usesShow').addEventListener('click', event => {
  const open = $('#usesList').hidden;

  $('#usesList').hidden = !open;
  event.currentTarget.setAttribute('aria-expanded', String(open));
  if (open) usesShow();
});
