// Slack's own app (2026-12-24): a permalink opened there, by `open -a Slack <permalink>`. What is opened is the link as
// the board reads one (slack/read.mjs), so nothing else a page asks for reaches `open`.
import { execFile } from 'node:child_process';
import { findBin } from '../bins.mjs';
import { slackLinks } from './read.mjs';

const OPEN_MS = 15_000;

const PLACE = /^https:\/\/[\w-]+(?:\.enterprise)?\.slack\.com\/archives\/[A-Z0-9]{8,14}$/;

/** The one address a page asks for, a message's or a conversation's, with nothing around it; or null. */
export const oneLink = url => {
  const [link] = slackLinks(url);

  return link?.url === url ? link : PLACE.test(url) ? { url } : null;
};

/** Opened in Slack's app; a throw says why it was not. */
export function openInSlack(link) {
  const bin = findBin('open', 'a Slack link cannot be opened in its app');

  if (!bin) return Promise.reject(new Error('no `open` on this Mac'));

  return /** @type {Promise<void>} */ (
    new Promise((done, fail) => {
      execFile(bin, ['-a', 'Slack', link.url], { timeout: OPEN_MS }, (error, stdout, stderr) =>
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
