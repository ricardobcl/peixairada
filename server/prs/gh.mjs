// One call of gh's for the PRs place (2026-12-22): what it asks or sends goes on stdin, never on a command line, and a
// no comes back in GitHub's own words.
import { spawn } from 'node:child_process';
import { ghBin } from '../bins.mjs';
import { drawerEnv } from '../terminals/terms.mjs';

const CALL_MS = 30_000;
const CALL_MAX = 24e6;
const LATE = 'GitHub did not answer in time';

/** Why a gh that execFile ran failed, in a line: its own words, else that it was ended at its time limit, where Node's
 *  message is the whole command. */
export function failedWith(error, stderr) {
  const said = String(stderr || '').trim() || (error?.killed && LATE) || error?.message || 'no data';

  return (said.startsWith('Command failed') ? `gh ended with ${error.code ?? error.signal}` : said)
    .split('\n')[0]
    .slice(0, 200);
}

/** What GitHub said a no with, out of an answer's body and gh's own line: its message, then each error's. */
function saidNo(stdout, stderr) {
  const words = [];

  try {
    const body = JSON.parse(stdout);

    if (typeof body.message === 'string') words.push(body.message);

    for (const error of Array.isArray(body.errors) ? body.errors : []) {
      words.push(typeof error === 'string' ? error : error?.message);
    }
  } catch {
    // no JSON: gh's own line says it
  }

  const said = [...new Set(words.filter(Boolean).map(text => String(text).trim()))].join(': ');

  if (said) return said.slice(0, 400);

  // GitHub gave up on it, or its answer was cut: no words of its own
  const gave = /\bHTTP (50[0234])\b/.exec(stderr)?.[1];

  if (gave || /unexpected end of JSON/i.test(stderr)) return `${LATE}${gave ? ` (${gave})` : ''}`;

  return String(stderr)
    .trim()
    .split('\n')[0]
    .replace(/^gh: /, '')
    .replace(/ \(HTTP \d+\)$/, '')
    .slice(0, 300);
}

/**
 * gh run with `args`, `input` on its stdin; what it printed. Throws GitHub's reason; `error.stdout` has what came with
 * it, since a query that fails in one part still answers the others.
 * @param {string[]} args @param {{ input?: string | null, timeout?: number }} [how]
 * @returns {Promise<string>}
 */
export function gh(args, { input = null, timeout = CALL_MS } = {}) {
  const bin = ghBin();

  if (!bin) return Promise.reject(new Error('gh, GitHub’s command line, is not installed here'));

  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: drawerEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let why = '';

    const stop = said => {
      why = said;
      child.kill();
    };

    const timer = setTimeout(() => stop(LATE), timeout);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', chunk => {
      stdout += chunk;
      if (stdout.length > CALL_MAX) stop('GitHub’s answer is too long to read');
    });

    child.stderr.on('data', chunk => {
      if (stderr.length < 10_000) stderr += chunk;
    });

    child.stdin.on('error', () => {}); // one that ends before it reads: its own end says why
    child.on('error', error => stop(error.message));

    child.on('close', code => {
      clearTimeout(timer);
      if (!code && !why) return resolve(stdout);

      reject(Object.assign(new Error(why || saidNo(stdout, stderr) || `gh ended with ${code}`), { stdout }));
    });

    child.stdin.end(input ?? '');
  });
}

/** A GraphQL query's data, its variables beside it. One that failed in part is a failure, unless `part` takes the rest. */
export async function ghQuery(query, variables = {}, { part = false, timeout = CALL_MS } = {}) {
  let text;

  try {
    text = await gh(['api', 'graphql', '--input', '-'], { input: JSON.stringify({ query, variables }), timeout });
  } catch (error) {
    if (!part) throw error;

    try {
      const { data } = JSON.parse(error.stdout || '');

      if (data) return data;
    } catch {
      // nothing in it that reads
    }

    throw error;
  }

  const { data, errors } = JSON.parse(text);

  if (!data || (errors?.length && !part)) throw new Error(errors?.[0]?.message || 'GitHub answered with nothing');
  return data;
}

/** One REST call that changes something: its body, JSON, on stdin; what GitHub answered. */
export async function ghSend(method, path, body = null) {
  const args = ['api', '--method', method, path, ...(body ? ['--input', '-'] : [])];
  const text = await gh(args, { input: body && JSON.stringify(body), timeout: 60_000 });

  try {
    return JSON.parse(text || '{}');
  } catch {
    return {}; // done, and nothing said
  }
}
