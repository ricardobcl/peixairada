// Slack's own app (2026-12-24): a message opened there, by `open -a Slack slack://channel?…`. The app reads that scheme
// alone: given a permalink it only comes to the front (2026-12-28). The address is made of the link as the board reads one
// (slack/read.mjs), so nothing else a page asks for reaches `open`.
import { execFile } from 'node:child_process';
import { IS_LINUX } from '../../lib/platform.mjs';
import { findBin } from '../bins.mjs';
import { openUrl } from '../linux/desktop.mjs';
import { slackLinks } from './read.mjs';

const OPEN_MS = 15_000;

const PLACE = /^https:\/\/[\w-]+(?:\.enterprise)?\.slack\.com\/archives\/([A-Z0-9]{8,14})$/;
const TEAM = /^[TE][A-Z0-9]{6,14}$/;

/** The one address a page asks for, a message's or a conversation's, with nothing around it; or null. */
export const oneLink = url => {
  const [link] = slackLinks(url);

  if (link?.url === url) return link;
  const channel = PLACE.exec(url)?.[1];

  return channel ? { url, channel } : null;
};

/** The app's own address for a link: its message, and the thread that is in. With no `team`, the workspace it is on. */
export function appAddress({ channel, ts, thread }, team) {
  const parts = { ...(TEAM.test(team) && { team }), id: channel, ...(ts && { message: ts }) };

  return `slack://channel?${new URLSearchParams({ ...parts, ...(thread && { thread_ts: thread }) })}`;
}

/** Opened in Slack's app; a throw says why it was not. Linux has no way to name the app: the link goes to the browser,
 *  where Slack's own page hands it on. */
export async function openInSlack(link, team = '') {
  if (IS_LINUX) return openUrl(link.url);
  const bin = findBin('open', 'a Slack link cannot be opened in its app');

  if (!bin) throw new Error('no `open` on this Mac');

  return /** @type {Promise<void>} */ (
    new Promise((done, fail) => {
      execFile(bin, ['-a', 'Slack', appAddress(link, team)], { timeout: OPEN_MS }, (error, stdout, stderr) =>
        error
          ? fail(
              new Error(
                String(stderr || error.message)
                  .trim()
                  .split('\n')
                  .pop() || 'open failed',
              ),
            )
          : done(),
      ).stdin?.end();
    })
  );
}
