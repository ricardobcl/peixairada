// ---- the page's errors, in the server's log (2026-12-19) ------------------------------------------------------------
// A throw nothing caught was seen by no one: the app's web view has no inspector, and the console goes with the page. A
// half's drawers went blank for good once (term-heal.js), and nothing said why. So each goes to the server's log
// (/api/page-error) with the column's drawers as they stood (termSaid): the same one once, and PAGE_SAYS_MAX a page at
// most, as a throw in a loop is the one thing again and again.
const PAGE_SAYS_MAX = 20;
const pageSaid = new Set();
const pluginSaid = new Set(); // a plugin's faults, counted apart: they never take the board's own places

/** One thing for the server's log: an `error` thrown, a `rejection` nobody caught, a `drawer` put right, an `ask`
 *  nothing answered, a `plugin`'s fault, a `find` that failed. */
function pageSay(kind, message, where = '', stack = '') {
  const once = `${kind} ${message} ${where}`;
  const said = kind === 'plugin' ? pluginSaid : pageSaid;

  if (said.has(once) || said.size >= PAGE_SAYS_MAX) return;
  said.add(once);
  const local = text => String(text || '').replaceAll(location.origin, ''); // this server's own address said once, here
  let drawers;

  try {
    drawers = termsSaid();
  } catch (error) {
    drawers = [`the drawers not read: ${error.message}`]; // a throw as the page loads, before them
  }

  api('POST', '/api/page-error', {
    kind,
    message: local(message),
    where: local(where),
    stack: local(stack)
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .slice(0, 12)
      .join(' ← '),
    drawers,
  }).catch(error => console.warn(`the page's ${kind}, not in the log: ${error.message}`));
}

addEventListener('error', event => {
  const error = event.error;

  if (!error && /^ResizeObserver loop/.test(event.message)) return; // the browser's word for a layout in two passes, no throw

  pageSay(
    'error',
    error instanceof Error ? `${error.name}: ${error.message}` : event.message,
    event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : '',
    error?.stack,
  );
});

addEventListener('unhandledrejection', event => {
  const reason = event.reason;

  pageSay(
    'rejection',
    reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason),
    '',
    reason?.stack,
  );
});
