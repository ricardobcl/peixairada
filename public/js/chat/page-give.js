// ---- a page beside a chat, given to its Claude (2026-12-24) ---------------------------------------------------------
// A picture of it as it stands, its address with nothing in it that signs anyone in, and the last errors it met: all of
// it in the sheet of give.js first, typed unsent at your press. Only a page of this Mac's, and a plugin's own opened as
// one that may be looked at (pageIn's `looks`): the shell holds the same rule and gives no other (PageLook.swift), so a
// page in your own logins is never one. `looks: 'yours'` is a plugin's word that you are in it as yourself: said there.
const LOOK_WAIT_MS = 10_000;
const ERRORS_MAX = 8;
const lookWaits = new Map(); // seq → what the shell's answer settles
let lookSeq = 0;

window.peixPageLook = (seq, error, got) => lookWaits.get(seq)?.(error, got);

/** A page asked of the shell: its answer, or a rejection in words. */
function askLook(message, wait = LOOK_WAIT_MS) {
  const seq = ++lookSeq;

  return new Promise((res, rej) => {
    const timer =
      wait &&
      setTimeout(() => {
        lookWaits.delete(seq);
        rej(new Error('the app gave no answer'));
      }, wait);

    lookWaits.set(seq, (error, got) => {
      clearTimeout(timer);
      lookWaits.delete(seq);
      if (error) rej(new Error(error));
      else res(got);
    });

    post({ ...message, seq });
  });
}

/** Whether a page, by its key, may be given to Claude: false, true, or 'yours' for one you are in as yourself. */
const pageLooks = key =>
  inApp &&
  !!window.PEIX_CAN?.includes('look') &&
  (xPages.has(key) ? xPages.get(key).looks : isPageTab(key) && !/^ghk/.test(key) && !!localPage(pageUrl(key)));

// ---- what a page says, with nothing in it that signs anyone in
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SIGNS = /tok|key|secret|pass|pwd|auth|sess|sid|sig|code|state|ticket|otp|jwt|cred|nonce|cookie|email/i;

/** A word too long and too mixed to be read: a token, not a name. */
const opaque = word =>
  /^eyJ/.test(word) || (word.length >= 24 && /\d/.test(word) && /[a-z]/i.test(word) && !UUID.test(word));

/** An address without its secrets: no login, a value left out where its name or its look is a secret's. */
function plainAddress(url) {
  let parsed;

  try {
    parsed = new URL(url);
  } catch {
    return '';
  }

  if (!/^https?:$/.test(parsed.protocol)) return `${parsed.protocol}…`;
  const parts = path => path.split('/').map(part => (opaque(part) ? '…' : part));

  const query = [...parsed.searchParams].map(([name, value]) => {
    const open = !SIGNS.test(name) && /^[\w.,:+ -]{0,40}$/.test(value) && !opaque(value);

    return `${opaque(name) ? '…' : encodeURIComponent(name)}=${open ? encodeURIComponent(value) : '…'}`;
  });

  const hash = /^#!?[\w/.-]{1,120}$/.test(parsed.hash) ? parts(parsed.hash).join('/') : parsed.hash ? '#…' : '';

  return `${parsed.origin}${parts(parsed.pathname).join('/')}${query.length ? `?${query.join('&')}` : ''}${hash}`;
}

/** A page's own words, on one line, the same way. */
const plainPageWords = (text, max = 300) =>
  cutTo(
    String(text)
      .replace(/https?:\/\/[^\s"'<>()]+/g, url => plainAddress(url) || '…')
      .replace(/\b(bearer|basic)\s+[\w+/=.~-]+/gi, '$1 …')
      .replace(
        /((?:token|secret|passw(?:or)?d|api[-_]?key|authorization|cookie|session(?:[-_]?id)?|email)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}&]+)/gi,
        '$1…',
      )
      .replace(/\beyJ[\w-]{8,}(?:\.[\w-]*)*/g, '…')
      .replace(/[\w+=-]{24,}/g, word => (opaque(word) ? '…' : word))
      .replace(/\s+/g, ' ')
      .trim(),
    max,
  );

const cutTo = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The last errors of a page, as it wrote them, one line each; the same one again only counted. */
function pageErrors(said) {
  let given;

  try {
    given = JSON.parse(said);
  } catch {
    return []; // the page's own word for it, which it may have changed
  }

  const lines = new Map();

  for (const one of Array.isArray(given) ? given.slice(-60) : []) {
    const text = plainPageWords(one?.text ?? '');
    const at = Number(one?.at);

    if (!text) continue;
    const held = lines.get(text);

    lines.delete(text); // the newest of it says where it stands
    lines.set(text, { text, at: Number.isFinite(at) ? at : 0, times: (held?.times || 0) + 1 });
  }

  return [...lines.values()].slice(-ERRORS_MAX);
}

/** Its last errors in words for Claude, said to be the page's. */
function errorWords(errors) {
  if (!errors.length) return 'No errors in it since it loaded.';

  const lines = errors.map(({ text, at, times }) => {
    const when = at ? `${new Date(at).toLocaleTimeString('en-GB')} ` : '';

    return `- ${when}${text}${times > 1 ? ` (${times} times)` : ''}`;
  });

  return `Its last errors, in the page's own words:\n${lines.join('\n')}`;
}

/** A page looked at: where it is, what it says it is, its last errors and a picture, kept by the server for a day.
 *  @param {string} key
 *  @param {{ left: number, top: number, width: number, height: number } | null} [cut] a part of it alone, in its px */
async function lookAtPage(key, cut = null) {
  if (!pageLooks(key)) throw new Error('no picture of this page is given');
  const url = paneUrl(key);
  const got = await askLook({ type: 'pageLook', key, ...(cut && { cut }) });
  const png = Uint8Array.from(atob(got.png), char => char.charCodeAt(0));

  await keySafe();
  const response = await fetch('/api/pictures', { method: 'PUT', body: png, headers: keyHeaders() });
  const kept = await response.json().catch(() => ({}));

  if (!response.ok) throw new Error(kept.error || `the picture was not kept (HTTP ${response.status})`);

  return {
    address: plainAddress(url),
    title: plainPageWords(got.title || '', 80),
    errors: pageErrors(got.errors),
    picture: { path: kept.path, url: `data:image/png;base64,${got.png}`, width: got.width, height: got.height },
  };
}

/** Give to Claude, on a page beside a chat: every button and row for it comes here.
 *  @returns {Promise<boolean>} typed, or dropped; rejects in words */
async function givePage(key, { chat = state.current, title = '' } = {}) {
  const yours = pageLooks(key) === 'yours';

  try {
    const page = await lookAtPage(key);

    used('press:givePage');

    return await giveToChat(chat, {
      title: title || page.title || page.address.replace(/^https?:\/\//, ''),
      text: `The page beside this chat: ${page.address}${page.title ? ` (${page.title})` : ''}\n${errorWords(page.errors)}`,
      files: [page.picture],
      warn: yours ? 'You are in this page as yourself: look at the picture before you type it.' : '',
    });
  } catch (error) {
    used('press:givePage', { failed: true });
    throw error;
  }
}

/** …from a tab of the chat's own, where a failure is said on its strip. */
const givePageTab = key => givePage(key).catch(error => note($('#shead'), `Not given: ${error.message}`, true));
