// ---- a page its chat's Claude may look at by itself (2026-12-24) ----------------------------------------------------
// One tab, shared with a press: Claude is told, typed unsent, of a command that shows it the page as it is then — the
// same picture, address and errors as Give to Claude, asked of this page on its stream (server/shares.mjs). The tab wears
// an eye while it is shared, filled while Claude looks; a press on the eye ends it, and so do its tab closed and an hour.
// Never a page you are in as yourself: that one is given at your press alone.
const PAGE_NAME = crypto.randomUUID(); // this page's, on its stream
const LOOKING_MS = 1600; // a look is seen, however quick

const EYE =
  '<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8Z"/><circle cx="8" cy="8" r="1.9"/></svg>';

const clockAt = at => new Date(at).toLocaleTimeString('en-GB').slice(0, 5);

/** What a page is to its chat's Claude: '', 'shared' or 'looking'. */
const shareState = key => (!sharing.has(key) ? '' : sharing.get(key).looking ? 'looking' : 'shared');

/** The eye on a tab, by its key in the strip. */
function shareMark(session, tab) {
  const [, share] = [...sharing].find(([, one]) => one.tab === tab && one.chat === session?.id) || [];

  if (!share) return '';

  const says = share.looking
    ? 'Claude is looking at this page'
    : `Claude can look at this page until ${clockAt(share.until)}`;

  return `<span class="pshare${share.looking ? ' looking' : ''}" title="${esc(`${says} — a click stops it`)}">${EYE}<span class="vh">${esc(says)}</span></span>`;
}

function shareDraw(share) {
  const session = state.sessions.get(state.current);

  if (session?.id === share.chat) renderTabs(session);
  share.draw();
}

/** Its Claude may look no more. */
function unshare(key, { told = true } = {}) {
  const share = sharing.get(key);

  if (!share) return false;
  sharing.delete(key);
  shareDraw(share);

  if (told) {
    api('DELETE', `/api/shares/${share.id}`).catch(error =>
      note($('#shead'), `Still shared with Claude: ${error.message}`, true),
    );
  }

  return true;
}

/** The pages shared that are on no tab any more. */
function shareSweep() {
  for (const [key, share] of sharing) {
    const session = state.sessions.get(share.chat);

    if (xPages.has(key) || (session && tabKeys(session).includes(key))) continue;
    unshare(key);
  }
}

/** The tab shared, or no more. True once its Claude was told; dropped at the sheet, it is not shared. */
async function sharePage(key, { chat = state.current, title = '', draw = () => {} } = {}) {
  if (unshare(key)) return false;
  if (!trialOn('pages')) throw new Error(PAGES_OFF);
  const looks = pageLooks(key);

  if (!looks) throw new Error('no picture of this page is given');
  if (looks === 'yours') throw new Error('you are in this page as yourself: Claude is given it only at your press');
  const own = xPageTab(xPages.get(key));

  try {
    const { id, until, command } = await api('POST', '/api/shares', { chat, page: PAGE_NAME });
    const share = { id, chat, until, looking: 0, draw, tab: own?.dataset.tab || key };

    sharing.set(key, share);
    shareDraw(share);
    used('press:sharePage');

    const told = await giveToChat(chat, {
      title: `let it look at ${title || plainAddress(paneUrl(key)).replace(/^https?:\/\//, '')}`,
      text:
        `You can look at the page beside this chat by yourself, until ${clockAt(until)} or until I stop it. Run this, as often as you need:\n${command}\n` +
        'It prints the page’s address and last errors, and the path of a picture of it as it is then. ',
    });

    if (!told) unshare(key);
    return told;
  } catch (error) {
    unshare(key);
    used('press:sharePage', { failed: true });
    throw error;
  }
}

const sharePageTab = key => sharePage(key).catch(error => note($('#shead'), `Not shared: ${error.message}`, true));

/** The server's word on a page shared from here: a look asked, or its end. */
async function shareNews({ id, look, ended }) {
  const [key, share] = [...sharing].find(([, one]) => one.id === id) || [];

  if (ended) return void (key && unshare(key, { told: false }));
  const say = answer => api('POST', `/api/shares/${id}/answer`, { look, ...answer });

  if (!share) return void say({ error: 'it is no longer shared' }).catch(() => {}); // the look's own clock says it too
  share.looking++;
  shareDraw(share);

  setTimeout(() => {
    share.looking--;
    if (sharing.get(key) === share) shareDraw(share);
  }, LOOKING_MS);

  try {
    const { address, title, errors, picture } = await lookAtPage(key);

    await say({ address, title, errors, picture: picture.path });
  } catch (error) {
    await say({ error: error.message }).catch(() => {}); // a server gone answers nobody
  }
}

/** The server's list of what this page shares, with each snapshot: one started since knows of none. */
function sharesHeld(ids = []) {
  for (const [key, share] of sharing) if (!ids.includes(share.id)) unshare(key, { told: false });
}
