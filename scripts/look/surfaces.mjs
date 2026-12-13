// Graphite on the surfaces beside the list and the chat, on the made-up board, for looking at while they are drawn:
//   LOOK_OUT=<dir> npm run scenario -- scripts/look/surfaces.mjs
// Settings, a card's menu, a PR's hover card, Space, the changes and timeline tabs, the PR list, the
// home, a saved view, the Display menu, a control's name under the pointer. Stills go to LOOK_OUT (a temp folder by default). It checks nothing.
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chat, endBoard, kit, PAGE, userLine } from '../readme/board.mjs';

export { meta } from '../readme/board.mjs';

const OUT = process.env.LOOK_OUT || join(tmpdir(), 'peix-look');
const ONLY = (process.env.LOOK_ONLY || '').split(',').filter(Boolean);

export default async function (ctx) {
  const { theme, scale, board } = kit(ctx);

  const snap = async name => {
    await ctx.settle();
    await ctx.sleep(450);

    const response = await ctx.send('Page.captureScreenshot', { format: 'png' });
    const file = join(OUT, `${name}.png`);

    writeFileSync(file, Buffer.from(response.result.data, 'base64'));
    ctx.log(`→ ${file}`);
  };

  const run = js => ctx.evaluate(js);
  let tipTag = '';
  const shut = () => run(`document.querySelectorAll('dialog[open]').forEach(el => el.close())`);

  const idOf = title =>
    run(`window.peix.sessions().find(session => session.title.includes(${JSON.stringify(title)}))?.id`);

  const steps = {
    board: () => snap('board'),
    // a checklist and a branch, as Claude Code would leave them: a TodoWrite line at the end of one chat's transcript,
    // and a copy of another's under a new id (its first line's uuid kept, as /branch keeps it) with a word of its own
    made: async () => {
      const retry = chat('Retry declined payments');
      const node = chat('Bump Node to 22');
      const now = Date.now();
      const plan = ['Reproduce the decline', 'Add the backoff schedule', 'Skip hard refusals', 'Cover it with tests'];

      appendFileSync(
        retry.file,
        `${JSON.stringify({
          type: 'assistant',
          sessionId: retry.id,
          cwd: retry.cwd,
          uuid: randomUUID(),
          timestamp: new Date(now).toISOString(),
          message: {
            role: 'assistant',
            stop_reason: 'tool_use',
            content: [
              {
                type: 'tool_use',
                id: 'todo1',
                name: 'TodoWrite',
                input: {
                  todos: plan.map((content, index) => ({
                    content,
                    status: index < 2 ? 'completed' : index === 2 ? 'in_progress' : 'pending',
                  })),
                },
              },
            ],
          },
        })}\n`,
      );

      const branchId = randomUUID();

      const lines = readFileSync(node.file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => ({ ...JSON.parse(line), sessionId: branchId }));

      writeFileSync(
        join(dirname(node.file), `${branchId}.jsonl`),
        `${[
          ...lines,
          { type: 'custom-title', sessionId: branchId, customTitle: 'Node 22: the CI images' },
          userLine(branchId, node.cwd, 'Do the CI images in this copy.', new Date(now)),
        ]
          .map(line => JSON.stringify(line))
          .join('\n')}\n`,
      );

      await ctx.waitFor(`!!document.querySelector('#slist .gsr') && !!document.querySelector('#slist .card.plan')`, {
        what: 'the branch under its chat and the plan in a glyph',
        timeout: 20000,
      });

      await ctx.openChat(retry.id);
      await snap('plan-and-branch');
      await run(`document.querySelector('#slist .gsr')?.click()`);
      await ctx.sleep(600);
      await snap('branch-opened');
    },
    undo: async () => {
      const flaky = await idOf('Flaky test');

      await ctx.openChat(flaky);
      await run(`document.querySelector('#slist > .card.active .act[data-act="done"]').click()`);
      await ctx.sleep(1500);
      await snap('undo');
      await run(`document.querySelector('#slist > .gundo button')?.click()`);
      await ctx.sleep(1200);
      await snap('undone');
    },
    view: async () => {
      await run(`document.querySelector('#props [data-val="project"]')?.click()`);
      await snap('project-menu');
      await run(`document.querySelector('#ctxm button')?.click()`);
      await run(`document.querySelector('#gbar [data-bar="save"]')?.click()`);
      await snap('view-saved');
      await run(`document.querySelector('#gbar [data-x="project"]')?.click()`);
      await snap('view-left');
    },
    settings: async () => {
      for (const pane of ['general', 'list', 'projects', 'space']) {
        await run(`window.peixKey('Comma', 'cmd')`);
        await ctx.waitFor(`document.querySelector('#settings[open]')`, { what: 'the settings' });

        await run(
          `[...document.querySelectorAll('#settings .stabs [role="tab"]')].find(tab => (tab.dataset.tab || tab.textContent).toLowerCase().includes(${JSON.stringify(pane)}))?.click()`,
        );

        await snap(`settings-${pane}`);
        await shut();
      }
    },
    menu: async () => {
      await run(
        `(card => { const box = card.getBoundingClientRect(); card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 80, clientY: box.top + 12 })); })(document.querySelector('#slist > .card'))`,
      );

      await snap('menu');
      await shut();
    },
    hover: async () => {
      const at = await run(
        `(el => { if (!el) return null; const box = el.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; })(document.querySelector('#slist .card .tmx .mxs'))`,
      );

      if (!at) return;
      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] });
      await ctx.sleep(900);
      await snap('hover');
      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 500 });
    },
    prlist: async () => {
      await run(`document.querySelector('#prToggle')?.click()`);
      await snap('prlist');
      await run(`document.querySelector('#prToggle')?.click()`);
    },
    changes: async () => {
      await ctx.key('KeyD');
      await ctx.sleep(1200);
      await snap('changes');
    },
    timeline: async () => {
      await ctx.key('KeyJ');
      await ctx.sleep(1200);
      await snap('timeline');
      await ctx.key('KeyC');
    },
    space: async () => {
      await ctx.key('KeyX');
      await ctx.sleep(1500);
      await snap('space');
      await ctx.key('KeyX');
    },
    home: async () => {
      await ctx.key('Digit0');
      await ctx.waitFor(`document.querySelector('#home .hhead')`, { what: 'home' });
      await ctx.sleep(1200);
      await snap('home');
      await run(`(window.peixFront(false, Date.now() - 20 * 60_000), window.peixFront(true))`);
      await ctx.sleep(900);
      await snap('home-back');
    },
    display: async () => {
      await run(`document.querySelector('#gbar [data-bar="display"]')?.click()`);
      await snap('display');
      await shut();
    },
    filter: async () => {
      await run(`document.querySelector('#gbar [data-bar="add"]')?.click()`);
      await snap('filter-menu');
      await shut();
    },
    // a control's name under the pointer: on the rail, at the window's foot, in the toolbar
    tips: async () => {
      const hover = async (sel, name) => {
        const point = await run(
          `(el => { if (!el) return null; const box = el.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; })(document.querySelector(${JSON.stringify(sel)}))`,
        );

        if (!point) return ctx.log(`tips: no ${sel}`);
        await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point[0], y: point[1] });
        await ctx.sleep(700);
        await snap(`tip-${name}${tipTag}`);
      };

      await hover('#rail [data-place="home"]', 'rail');
      await hover('#rail [data-rail="list"]', 'switch');
      await hover('#slist > .card .act[data-act="done"], #slist > .card .act', 'card');
      await hover('#gbar [data-bar="display"]', 'bar');
      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 500 });
    },
    status: async () => {
      await run(`document.querySelector('#props [data-val="status"]')?.click()`);
      await snap('status-menu');
      await shut();
    },
  };

  try {
    mkdirSync(OUT, { recursive: true });
    await scale(1);
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
    await theme(true);
    await board({ theme: 'graphite', cards: 'compact', cardsEven: true });

    for (const [name, step] of Object.entries(steps)) {
      if (ONLY.length && !ONLY.includes(name)) continue;

      try {
        await step();
      } catch (error) {
        ctx.log(`${name}: ${error.message}`);
        await shut();
      }
    }

    if (process.env.LOOK_LIGHT) {
      await theme(false);
      await board({ theme: 'graphite', cards: 'compact', cardsEven: true });
      await snap('light');
      await ctx.key('Digit0');
      await ctx.waitFor(`document.querySelector('#home .hhead')`, { what: 'home' });
      await ctx.sleep(1200);
      await snap('light-home');
      tipTag = '-light';
      await steps.tips();
      await steps.settings();
    }

    return { ok: true, out: OUT };
  } finally {
    endBoard();
  }
}
