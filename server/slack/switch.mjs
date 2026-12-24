// Settings › Slack changed (2026-12-24): every chat with a thread says it, or no longer does, and Home's catch-up goes
// when it is off.
import { schedulePush } from '../sse.mjs';
import { sessions } from '../state.mjs';
import { catchReset } from './catchup.mjs';

export function slackReset() {
  for (const session of sessions.values()) if (session.slack) schedulePush(session);
  catchReset();
}
