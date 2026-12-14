// ---- home: the chat column with no chat open (2026-10-10) ---------------------------------------------------------
// What wants you, and why (2026-12-12; fastfetch's block of facts and a row per chat of the day before): under the
// sea's horizon a briefing — how many things want you, said in a paragraph —, then every project's chats that do, by
// reason, each row saying it (the question itself, the PR and its move, the reply, why it is back), the chats at work
// with what each is doing, lunch, and the day in a sentence. A row opens its chat. After the window was away its first
// line is what came meanwhile (`home.out`, the lane's cameBack). Shown wherever the column would say "Pick a chat"
// (showHome, from leaveChat and the snapshot), ⌥⌘0 from anywhere; the day is asked of the server (GET /api/today) on
// showing, every minute and when a turn lands, the rest is drawn from what the page holds. `chats`: the rail's Chats
// was pressed with home in the column, so the rail lights the list beside it, till Home is asked for or a chat is left.
// `left`: the chat Home was asked for from, which Chats opens again (homeBack).
const home = { day: null, asking: false, timer: 0, soon: 0, out: null, chats: false, left: null };

const dur = ms => {
  const minutes = Math.round((ms || 0) / 60_000);

  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
};
