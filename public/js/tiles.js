// ---- a drawer drawn small (2026-10-10) ----------------------------------------------------------------------------
// A chat in a drawer here, as its screen: an xterm of its own, attached read-only — it never sends a resize, so the
// PTY keeps the size the chat's own view gave it. Space reads a question off one (`spAskOf`, a hidden host); the
// overview's tiles (⌥⌘A) were these too, until 2026-12-12.
// Its size is what the server says of the PTY, with the screen and as another page changes it (`snap`, `size`): the
// board's own word of it is as old as the chat's last news.
const MINI_AGAIN_MS = 1000; // after its socket dropped, before a redraw opens another

/** A drawer drawn small in `host`, one per terminal and surface (`reg`), kept across redraws — a redraw moves it in, and
 *  makes it anew where its socket dropped: a server started again. */
function mountMini(reg, host, term) {
  let mini = reg.get(term.id);

  if (mini?.ws.readyState > 1 && performance.now() - (mini.lostAt || 0) > MINI_AGAIN_MS) {
    dropMini(reg, term.id);
    mini = null;
  }

  if (!mini) {
    const el = document.createElement('div');

    el.className = 'mini';
    el.inert = true; // a picture: its helper textarea out of the tab order (2026-10-12)

    const xt = new Terminal({
      cols: term.cols || 120,
      rows: term.rows || 30,
      fontFamily: termFontFamily(),
      fontSize: 12,
      lineHeight: 1.1,
      scrollback: 0,
      cursorBlink: false,
      disableStdin: true,
      theme: xtTheme(),
      allowProposedApi: true, // for the widths' add-on, as the drawer's own (ensureXterm)
    });

    // the drawer's widths (ensureXterm), or a question read off this one is askew past an emoji
    xt.loadAddon(new UnicodeGraphemesAddon.UnicodeGraphemesAddon());
    xt.open(el);
    exactGlyphs(xt);
    const ws = new WebSocket(keyed(`${location.origin.replace(/^http/, 'ws')}/api/terminals/${term.id}/ws`));

    ws.binaryType = 'arraybuffer';

    ws.onmessage = event => {
      if (typeof event.data !== 'string') return xt.write(new Uint8Array(event.data));
      const message = JSON.parse(event.data);

      // each after what came before it is drawn
      if (message.t === 'clear') xt.write('', () => xt.clear());
      else if (message.t === 'snap' || message.t === 'size') xt.write('', () => xt.resize(message.cols, message.rows));
    };

    const made = { xt, ws, el, lostAt: 0 };

    ws.onclose = () => {
      made.lostAt = performance.now();
      doubtServer(); // as a drawer's own socket: whatever answers next proves itself before the key goes to it
    };

    reg.set(term.id, (mini = made));
  }

  if (mini.el.parentElement !== host) host.append(mini.el);
  mini.used = true;

  return mini;
}

function dropMini(reg, id) {
  const mini = reg.get(id);

  mini.ws.onmessage = null;
  mini.ws.onclose = null;
  mini.ws.close();
  mini.xt.dispose();
  mini.el.remove();
  reg.delete(id);
}

/** The minis a redraw did not use: their sockets closed, their xterms gone. All of them with `all`. */
function sweepMinis(reg, all = false) {
  for (const [id, mini] of reg) {
    if (!all && mini.used) {
      mini.used = false;
      continue;
    }

    dropMini(reg, id);
  }
}

const drawerOf = session =>
  session.terminal && session.terminal.exited === null && !session.terminal.shell ? session.terminal : null;

// ---- tiles: the board's panels (2026-10-10) ------------------------------------------------------------------------

// At the notch (2026-10-10): a panel the camera housing reaches is cut round it — the panel's clip-path the hole, the
// housing's own shape, no gap (2026-10-11, later), so the floating header has the room. Its lower corners are round, the
// housing's own (HOUSING_R, the radius of a MacBook's, by eye), and so are the panel's two corners beside its top, as
// the screen flares into the housing there (the flare's radius taken as the housing's own). From layoutNotch (the fill,
// every header drawn or resized).
function tileNotch() {
  const BW = TILE_BW;
  const MARGIN = 60;
  const notch = state.notch;

  const panels = [$('#sessions'), $('#chat')];

  if (!notch && !panels.some(panel => panel.classList.contains('ncutp'))) return;
  const rects = panels.map(panel => panel.getBoundingClientRect()); // every read, then every write

  panels.forEach((panel, index) => {
    const rect = rects[index];

    const cut =
      !!notch &&
      rect.width > 0 &&
      rect.top < notch.top + BW &&
      rect.left < notch.right + BW &&
      rect.right > notch.left - BW;

    if (!cut) {
      if (panel.classList.contains('ncutp')) {
        panel.classList.remove('ncutp');
        panel.style.clipPath = '';
      }

      return;
    }

    // in the panel's border box: the hole is the housing, its left to its right, down to its bottom; a side past the
    // panel's edge runs off that edge
    const x1 = notch.left - rect.left;
    const x2 = notch.right - rect.left;
    const y2 = notch.top - rect.top;
    const leftInside = x1 > 0;
    const rightInside = x2 < rect.width;

    const holeLeft = leftInside ? x1 : -MARGIN;
    const holeRight = rightInside ? x2 : rect.width + MARGIN;
    const cornerRadius = Math.min(HOUSING_R, (holeRight - holeLeft) / 2, y2); // the cut's lower corners

    const flare = Math.max(0, Math.min(HOUSING_R, y2 - cornerRadius)); // the panel's corners beside the cut's top
    const hole = `${leftInside ? `M${holeLeft - flare} ${-MARGIN}V0A${flare} ${flare} 0 0 1 ${holeLeft} ${flare}` : `M${holeLeft} ${-MARGIN}`}V${y2 - cornerRadius}A${cornerRadius} ${cornerRadius} 0 0 0 ${holeLeft + cornerRadius} ${y2}H${holeRight - cornerRadius}A${cornerRadius} ${cornerRadius} 0 0 0 ${holeRight} ${y2 - cornerRadius}${rightInside ? `V${flare}A${flare} ${flare} 0 0 1 ${holeRight + flare} 0` : ''}V${-MARGIN}Z`;

    panel.classList.add('ncutp');
    panel.style.clipPath = `path(evenodd, 'M${-MARGIN} ${-MARGIN}H${rect.width + MARGIN}V${rect.height + MARGIN}H${-MARGIN}Z ${hole}')`;
  });
}
