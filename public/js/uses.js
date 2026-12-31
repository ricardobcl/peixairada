// What you open and press, counted (server/uses.mjs), while Settings › Usage says so and not before: `used` says a kind
// of thing and how it went, never its address or its name. Where from is the press it is called in. Said together, a few
// seconds on, and as the page is left.
const USES_MS = 5000;
const usesHeld = new Map(); // `what place` → { what, place, times, failed }
let usesTimer = 0;
const uses = { key: false }; // a hotkey at work (runHotkey)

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

/** A chat opened, by where the press that did it was. One the board opens by itself — the last one, as the page loads —
 *  comes off the stream or a timer, and is none. */
function usedChat() {
  const event = window.event;
  const at = event instanceof Event ? event.target : null;
  let from = 'other';

  if (uses.key || event instanceof KeyboardEvent) from = 'key';
  else if (event instanceof HashChangeEvent || (window.Notification && at instanceof Notification)) from = 'banner';
  else if (at instanceof Element) {
    from = at.closest('#slist') ? 'list' : at.closest('#home') ? 'home' : at.closest('#space') ? 'space' : 'other';
  } else if (event) return;

  used(`chat:${from}`, { place: from === 'key' ? 'key' : 'else' });
}

/** What a plugin's place is counted as. */
const placeUse = spec => `place:${spec.id.slice(2).replace(':', '-')}`;

/** A plugin's place about to open, by where from (2026-12-28). One open already is no opening, and one a reload brings
 *  back was no press: placeAgain says none. */
function usedPlace(spec, from) {
  if (spec?.id.startsWith('x:') && !spec.on()) used(placeUse(spec), { place: from });
}

async function usesSay() {
  clearTimeout(usesTimer);
  usesTimer = 0;
  const held = [...usesHeld.values()];

  usesHeld.clear();
  if (!held.length || !state.tracking?.uses) return;

  try {
    await api('POST', '/api/uses', { uses: held });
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
  if (/^https:\/\/[\w-]+(?:\.enterprise)?\.slack\.com\//i.test(address)) return 'open:slack';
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
  'open:commit': 'A commit opened',
  'open:slack': 'A Slack link opened',
  'press:headMark': 'The mark in a chat’s header opened',
  'press:slackCard': 'A press on a Slack card the board draws',
  'open:mail': 'A mail link opened',
  'open:other': 'Another link opened',
  'chat:list': 'A chat opened from the list',
  'chat:key': 'A chat opened by a key',
  'chat:banner': 'A chat opened from a banner or the menu bar',
  'chat:home': 'A chat opened from Home',
  'chat:space': 'A chat opened from Space',
  'chat:other': 'A chat opened from elsewhere',
  'yes:typed': 'A yes typed into a chat',
  'yes:foot': 'A yes pressed at a chat’s foot',
  'yes:banner': 'A yes pressed on a banner',
  'yes:sitting': 'A yes given in one sitting',
  'yes:fish': 'A yes pressed in the fish’s box',
  'yes:standing': 'A yes that went by itself',
  'offer:sql': 'A query of a reply’s used',
  'offer:shell': 'A command of a reply’s used',
  'offer:other': 'Another block of a reply’s used',
  'fish:line': 'A line the fish said',
  'fish:told': 'What the fish had for you, pressed in its line',
  'fish:back': 'The chat that asked while you were out, opened from its line',
  'fish:open': 'The fish’s box opened',
  'fish:pr': 'The fish’s box, opened with a PR of yours in it',
  'fish:mend': 'Its word for a PR of yours, pressed there',
  'fish:feed': 'A crumb for the fish',
  'fish:undo': 'A word taken back in the fish’s box before it went',
  'fish:later': 'A chat put off in the fish’s box',
  'fish:review': 'A review opened from the fish',
  'fish:ask': 'A question asked of the fish',
  'fish:over': 'Its talk started over',
  'fish:send': 'A message the fish wrote, sent',
  'fish:swim': 'A card the fish swam to',
};

const USE_MODS = { altcmd: 'alt', ctrlcmd: 'ctrl' }; // peixKey's mods, as KEYS writes them

/** A count's name in words: the key's own row, the button's own title. */
function useSay(what) {
  if (USE_WORDS[what]) return USE_WORDS[what];
  const [kind, name, code] = what.split(':');

  if (kind === 'tab') return `Tab: ${name}`;
  if (kind === 'place') return `Place: ${PLACES.find(spec => placeUse(spec) === what)?.title || name}`; // by its name once it is gone

  if (kind === 'press') {
    const button = $(`#${name}`);

    return `Button: ${button?.getAttribute('aria-label') || button?.dataset.tip || button?.title || button?.textContent.trim() || name.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`)}`; // a tab's bar: `changesCommit`, "changes commit"
  }

  const row = KEYS.find(entry => entry[4]?.includes(`${USE_MODS[name] || name}:${code}`));

  return row ? `${row[0]} ${String(row[2]).replace(/<[^>]+>/g, '')}` : `${name} ${code}`;
}

/** How many chats asked, worked and were ready at once, on average: the server looks once a minute (counted.mjs). */
function usesNow(counts) {
  const of = name => counts.find(use => use.what === `now:${name}`)?.times || 0;
  const looks = of('samples');
  const mean = name => (of(name) / looks).toLocaleString(undefined, { maximumFractionDigits: 1 });

  return looks
    ? `<p>At any minute: ${mean('asking')} chats asking, ${mean('clauding')} at work, ${mean('ready')} ready</p>`
    : '';
}

/** The list under the switch: the last two weeks, the most used first. */
async function usesShow() {
  const box = $('#usesList');

  await usesSay();

  try {
    const { uses: all, from } = await api('GET', '/api/uses');
    const counts = all.filter(use => !use.what.startsWith('now:'));

    box.innerHTML = all.length
      ? `<p>The last two weeks${from ? `, counted since ${esc(from)}` : ''}</p>${usesNow(all)}<table>${counts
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
