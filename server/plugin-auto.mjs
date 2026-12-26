// Plugins' updates taken by themselves (2026-12-21, Settings › Plugins' switch, off at first): only what a press of
// Update would take with no dialog of the Mac's — signed by a pinned key, one this board can run (weigh) —, never the
// commit you went back from, and only once the board is quiet: an update ends its plugins' processes and starts them
// again, so it waits for what they are at.
// **Quiet**, as far as the board can know (busyWhy): the board left be for UPDATE_QUIET_MS, as for its own updates; no
// command of a plugin's running in a tab (runInTab: its script may be read from the clone); and of the plugins that
// would start again (not those the update leaves running, plugin-reach.mjs), none answering a call, none with a page on its own socket, and none with a process of its own
// running, which would end with it — a build, a tunnel. What it cannot know: work inside a plugin's own process, with
// nobody waiting and no process started for it; whether a process that runs all day is one anybody uses — it waits for
// it all the same, says its name, and Update is there to press —; and one a plugin put in a session of its own, which
// is not ended by an update either.
import { findBin } from './bins.mjs';
import { execFileP } from './env.mjs';
import { entryId, newsOf, pluginEntries, plugins, pluginWaits, sayPlugins } from './plugins.mjs';
import { checkPlugins, updateEntry } from './plugin-updates.mjs';
import { pluginAuto } from './state.mjs';
import { terms } from './terminals/terms.mjs';
import { errText, quietLeft } from './update.mjs';

const AGAIN_MS = Number(process.env.PLUGIN_AUTO_MS || 60_000); // what a plugin is at, asked again

/** Whether the switch takes what is known past an entry's commit. */
const takes = news =>
  !!news?.count && !!news.tip && !news.why && !news.asks && !!news.signed?.ok && !news.held && !news.failed;

/** A process running in one of these plugins' groups beside its host (startHost: each leads one), as {plugin, runs}; null
 *  when there is none. */
async function childOf(running) {
  const ps = findBin('ps', 'what a plugin runs goes unseen');

  if (!ps) throw new Error('what its plugins run cannot be read');
  const { stdout } = await execFileP(ps, ['-axo', 'pid=,pgid=,stat=,comm='], { timeout: 5000 });

  for (const line of stdout.split('\n')) {
    const [, pid, group, stat, command] = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line) || [];
    const plugin = group && pid !== group && running.find(candidate => candidate.child?.pid === Number(group));

    if (plugin && !stat.startsWith('Z')) return { plugin, runs: command.split('/').pop() };
  }

  return null;
}

/** What one of these plugins is at that would end with its process, in words, or null: the board's own update, which
 *  starts them all again, waits for it too (update.mjs). */
export async function pluginAtWork(running) {
  const asked = running.find(plugin => plugin.asks.size || plugin.streams.size);

  if (asked) return `${asked.name} is in use`;
  const child = running.length ? await childOf(running) : null;

  return child && `${child.plugin.name} is running ${child.runs}`;
}

/** Why an entry's update is not taken by itself now, in words, or null: see the head. */
export async function busyWhy(entry, stay = []) {
  if (quietLeft() > 0) return 'the board is in use';
  const tab = [...terms.values()].find(term => term.run && term.ran == null && term.exited === null);

  if (tab) return `“${tab.run.title}” is running in a tab`;

  return pluginAtWork(
    plugins.filter(plugin => plugin.entry === entryId(entry) && plugin.child && !stay.includes(plugin.name)),
  );
}

let again = null; // the next try, of an update that waits
let turn = null; // the one under way

async function takeAll() {
  clearTimeout(again);
  const waited = JSON.stringify([...pluginWaits]);

  pluginWaits.clear();

  for (const entry of pluginAuto ? pluginEntries() : []) {
    const news = newsOf(entry);

    if (!pluginAuto || entry.off || !takes(news)) continue; // switched off meanwhile, too
    const id = entryId(entry);

    try {
      const why = await busyWhy(entry, news.stay);

      if (why) {
        pluginWaits.set(id, why);
        continue;
      }

      const done = await updateEntry(id, () => busyWhy(entry, news.stay));

      if ('error' in done) throw new Error(done.error);

      console.log(
        `[peixairada] plugins: ${id} updated by itself, ${entry.commit?.slice(0, 7)} → ${news.tip.slice(0, 7)}`,
      );
    } catch (error) {
      const why = await busyWhy(entry, news.stay).catch(() => null);

      if (why) {
        pluginWaits.set(id, why);
      } // taken up as it was about to move
      else {
        news.failed = errText(error); // said, and left until the next look weighs it anew
        console.error(`[peixairada] plugins: ${id} not updated by itself: ${news.failed}`);
      }
    }
  }

  if (pluginWaits.size) again = setTimeout(autoPlugins, quietLeft() > 0 ? quietLeft() + 100 : AGAIN_MS);
  if (JSON.stringify([...pluginWaits]) !== waited) sayPlugins();
}

/** The updates the switch takes, taken if the board is quiet, else tried again; with the switch off, none waits. */
export function autoPlugins() {
  turn ||= takeAll().finally(() => {
    turn = null;
  });

  return turn;
}

/** The clock's look: what is new, then what the switch takes of it. */
export async function lookPlugins() {
  await checkPlugins();
  await autoPlugins();
}
