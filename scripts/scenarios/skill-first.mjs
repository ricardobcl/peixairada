// New skill, and New agent, on a board with no project yet (2026-12-31): the box stands on yours, for every project, and
// says why "This project" is not to be pressed; the chat it starts is told that folder. It named "null/.claude/skills".
export const meta = { server: true, fake: true };

export default async function (ctx) {
  const { assert } = ctx;

  await ctx.waitFor(`window.peix && document.querySelector('#skNew')`, { what: 'the page' });

  await ctx.evaluate(`(() => {
    const real = window.fetch;
    window.sent = [];
    window.fetch = (url, how) => {
      if (!String(url).includes('/api/terminals') || how?.method !== 'POST') return real(url, how);
      window.sent.push(JSON.parse(how.body));
      return Promise.resolve(new Response('{"error":"not here"}', { status: 400, headers: { 'content-type': 'application/json' } }));
    };
  })()`);

  for (const [kind, folder] of [
    ['skill', 'skills'],
    ['agent', 'agents'],
  ]) {
    if (!(await ctx.evaluate(`!!document.querySelector('#skNew').offsetParent`))) await ctx.key('KeyA');
    await ctx.waitFor(`document.querySelector('#skNew').offsetParent`, { what: 'Skills' });
    await ctx.evaluate(`document.querySelector('#skhd [data-kind="${folder}"]').click()`);
    await ctx.evaluate(`document.querySelector('#skNew').click()`);
    await ctx.waitFor(`document.querySelector('#sknew[open] #sknewwords')`, { what: 'the box' });

    const box = await ctx.evaluate(`(box => ({
      where: box.querySelector('[data-where][aria-checked="true"]').dataset.where,
      off: box.querySelector('[data-where="project"]').disabled,
      why: box.querySelector('.skfield .skmute')?.textContent || '',
    }))(document.querySelector('#sknew'))`);

    assert.deepEqual([box.where, box.off], ['yours', true], kind);
    assert.match(box.why, /No project/);
    await ctx.settle();
    await ctx.shot(kind);
    await ctx.fill('#sknewwords', 'Draft the release notes');
    await ctx.evaluate(`document.querySelector('#sknew form').requestSubmit()`);
    const [asked] = await ctx.waitFor(`window.sent.length && window.sent.splice(0)`, { what: 'the chat, asked for' });

    assert.ok(
      JSON.stringify(asked).includes(`of mine, in ~/.claude/${folder}, for every project`),
      JSON.stringify(asked),
    );

    await ctx.evaluate(`document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close())`);
  }
}
