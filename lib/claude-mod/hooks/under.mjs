// Rows kept under a block of a reply, for what the board's page lays there: the rows a query gave (2026-12-28; the
// server's terminals/under.mjs, public/js/chat/answers.js). The message is drawn by Claude Code in parts, cut where the
// block ends, with the rows between them. By the message and not by the block: a CodeBlock drawn says only what is in it,
// so the same query in two replies would be one, and a block in a list is never asked about.
import { keptRows } from './laid.mjs';

/** The message with what is kept in it. `keeps`: those of its own, in order; `next`: Claude Code's drawing. */
export async function withKept(ui, event, next, keeps) {
  const { text } = event.props;
  const { Box } = ui;
  const parts = [];

  const said = async (from, to) => {
    const words = text.slice(from, to);

    if (!words.trim()) return;
    if (!from) return parts.push(await next({ ...event, props: { ...event.props, text: words } }));
    const rest = await next({ ...event, props: { ...event.props, text: words, isFirstOfReply: false } });

    parts.push(h(Box, { marginLeft: 2, flexDirection: 'column' }, rest)); // where the first part's words begin
  };

  let from = 0;

  for (const { nr, rows, wide, cut, ground } of keeps) {
    await said(from, cut);
    parts.push(keptRows({ ...ui, wide, colors: { card: ground } }, nr, rows));
    from = cut;
  }

  await said(from, text.length);
  return h(Box, { flexDirection: 'column' }, ...parts);
}
