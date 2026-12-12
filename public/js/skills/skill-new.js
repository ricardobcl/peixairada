// ---- Skills: making one, and what a chat does for the board (2026-12-12, night, later still) ------------------------
// A new skill three ways: described, and a chat writes it with skill-creator; learnt from a chat, which a new chat reads
// and drafts from (the card's menu and the header's ··· have it too); or begun blank by the board — in a project's
// .claude/skills or yours, ~/.claude/skills — and opened in the editor here, the caret on its description (2026-12-12).
// A copy or a move home and a plugin installed are each a chat started with its words, which you watch and approve. And
// a skill's use as a line of its own in the transcript (renderLog), its page a click away.
const skn = { mode: 'describe', where: 'project', dir: null, chat: null };

const skNewWhere = () => (skn.where === 'yours' ? 'yours' : skn.dir);

function skNewHtml() {
  const folders = projectList()
    .filter(project => !project.custom && project.key.startsWith('/'))
    .map(project => project.key);

  const chats = [...state.sessions.values()]
    .filter(
      session =>
        visible(session) && session.file && (!skn.dir || projDir(session.cwd) === skn.dir || session.id === skn.chat),
    )
    .sort((left, right) => String(wordAt(right)).localeCompare(String(wordAt(left))))
    .slice(0, 40);

  return `<form method="dialog" class="sknewf"><header><b>New skill</b><button type="button" class="skx" data-act="close" aria-label="Close" title="Close · esc">×</button></header>
    <div class="skseg" role="tablist" aria-label="How">${[
      ['describe', 'Describe it'],
      ['chat', 'From a chat'],
      ['blank', 'Blank'],
    ]
      .map(
        ([mode, label]) =>
          `<button type="button" role="tab" data-mode="${mode}" aria-selected="${skn.mode === mode}">${label}</button>`,
      )
      .join('')}</div>
    <div class="skfield"><span class="skl">Where</span><div class="skradio" role="radiogroup" aria-label="Where it lives"><button type="button" role="radio" data-where="project" aria-checked="${skn.where === 'project'}">This project</button><button type="button" role="radio" data-where="yours" aria-checked="${skn.where === 'yours'}">Yours, every project</button></div>
      ${skn.where === 'project' ? `<select id="sknewdir" aria-label="The project">${folders.map(cwd => `<option value="${esc(cwd)}"${cwd === skn.dir ? ' selected' : ''} title="${esc(homePath(cwd))}">${esc(skFolderName(cwd))}</option>`).join('')}</select>` : ''}</div>
    ${
      skn.mode === 'describe'
        ? '<label class="skfield"><span class="skl">What should it do, and when should Claude use it?</span><textarea id="sknewwords" rows="5" placeholder="When a PR touches checkout/, run the payment fixtures against the sandbox and post the summary on the PR"></textarea></label>'
        : skn.mode === 'chat'
          ? `<label class="skfield"><span class="skl">The chat it learns from</span><select id="sknewchat">${chats.map(session => `<option value="${esc(session.id)}"${session.id === skn.chat ? ' selected' : ''}>${esc(session.title)} — ${esc(session.project || folderName(session.cwd))}</option>`).join('')}</select></label><label class="skfield"><span class="skl">What to keep from it — optional</span><textarea id="sknewhint" rows="3" placeholder="the way it checked the migration against a copy first"></textarea></label>`
          : `<label class="skfield"><span class="skl">Its name</span><input id="sknewname" placeholder="release-notes" autocomplete="off" spellcheck="false" pattern="[a-z0-9][a-z0-9-]*"></label><label class="skfield"><span class="skl">What it does, and when to use it</span><textarea id="sknewdesc" rows="3" placeholder="Draft the release notes from the commits since the last tag. Use when asked to cut a release."></textarea></label>`
    }
    <footer><span class="skmute" id="sknewsay">${
      skn.mode === 'blank'
        ? `The board makes its folder${skn.where === 'yours' ? ' in ~/.claude/skills' : ''} and a SKILL.md, and opens it here to write.`
        : skn.mode === 'chat'
          ? 'A new chat reads that one and shows you a draft before it writes anything.'
          : 'A chat starts with skill-creator and your words. You watch, then keep or drop it.'
    }</span><button type="submit" class="skbtn pri" id="sknewgo">${skn.mode === 'blank' ? 'Make it' : 'Start the chat'}</button></footer></form>`;
}

function skNewDraw() {
  const box = $('#sknew');
  const words = box.querySelector('textarea')?.value;

  box.innerHTML = skNewHtml();
  if (words) box.querySelector('textarea').value = words; // what was typed outlives a switch of how
  (box.querySelector('textarea:not([disabled]), input:not([disabled])') || box.querySelector('#sknewgo'))?.focus();
}

/** The new skill's box: `mode` how, `chat` the one it learns from (its folder the project). */
function skNewOpen({ mode = 'describe', chat = null } = {}) {
  const from = chat && state.sessions.get(chat);

  skn.mode = mode;
  skn.chat = chat || state.current || null;
  skn.where = 'project';

  skn.dir = from?.cwd
    ? projDir(from.cwd)
    : sk.cwds.length === 1
      ? sk.cwds[0]
      : projDir(state.sessions.get(state.current)?.cwd || '') || sk.cwds[0] || null;

  skNewDraw();
  $('#sknew').showModal();
  repostPane();
  ($('#sknew textarea:not([disabled]), #sknew input:not([disabled])') || $('#sknewgo'))?.focus(); // the words, not the ×
}

$('#sknew').addEventListener('click', event => {
  const mode = event.target.closest('[data-mode]')?.dataset.mode;
  const where = event.target.closest('[data-where]')?.dataset.where;

  if (mode) {
    skn.mode = mode;
    return skNewDraw();
  }

  if (where) {
    skn.where = where;
    return skNewDraw();
  }

  if (event.target.closest('[data-act="close"]')) $('#sknew').close();
});

$('#sknew').addEventListener('change', event => {
  if (event.target.id === 'sknewdir') {
    skn.dir = event.target.value;
    if (skn.mode === 'chat') skNewDraw();
  }

  if (event.target.id === 'sknewchat') skn.chat = event.target.value;
});

$('#sknew').addEventListener('submit', async event => {
  event.preventDefault();
  const box = $('#sknew');
  const say = (text, err = true) => note(box.querySelector('#sknewgo'), text, err);

  if (skn.mode === 'blank') {
    const name = box.querySelector('#sknewname').value.trim();
    const description = box.querySelector('#sknewdesc').value.trim();

    try {
      const made = await api('POST', '/api/skills', { cwd: skn.dir, name, description, where: skn.where });

      box.close();
      if (!sk.on) skOpen(made.dir);
      await skLoad();
      const skill = skById(made.dir);

      // here, the caret on its description (2026-12-12); a folder not in view, its page is elsewhere: your editor
      if (skill) {
        skSelect(made.dir);
        skEdStart(skill, 'SKILL.md', { caret: 'description' });
      } else openExternal(fileUrl(made.file, 6), { s: null });
    } catch (error) {
      say(error.message);
    }

    return;
  }

  if (skn.mode === 'describe') {
    const words = box.querySelector('#sknewwords').value.trim();

    if (!words) return say('Say what it should do');
    box.close();
    return skChat(skNewWhere() === 'yours' ? null : skn.dir, skPrompt('describe', { words }));
  }

  const chat = state.sessions.get(box.querySelector('#sknewchat')?.value || skn.chat);

  if (!chat?.file) return say('Pick a chat with a transcript');
  box.close();
  return skChat(
    skNewWhere() === 'yours' ? null : projDir(chat.cwd),
    skPrompt('chat', { chat, hint: box.querySelector('#sknewhint').value.trim() }),
  );
});

const skWhereWords = () =>
  skNewWhere() === 'yours'
    ? 'of mine, in ~/.claude/skills, for every project'
    : `for this project, in ${skn.dir}/.claude/skills`;

/** The first words of a chat the board starts for a skill. */
function skPrompt(kind, { words = '', chat = null, hint = '', skill = null } = {}) {
  if (kind === 'describe') {
    return `Make a new Claude Code skill ${skWhereWords()}. What it should do, in my words:\n\n${words}\n\nUse the skill-creator skill if you have it. Give it a short lowercase name, a description that says what it does and when to use it — that is how you will know to pick it — and the steps in its SKILL.md. Show me the SKILL.md before you write it, and tell me where it went.`;
  }

  if (kind === 'chat') {
    return `Make a Claude Code skill from the work in another chat, "${chat.title}" (${homePath(chat.cwd || '')}). Its transcript is ${chat.file} — JSON lines; the user's words, your replies and the tools used are what matter.\n\nFind what was done there that is worth doing the same way again: the steps that worked, the checks, the commands, what to avoid.${hint ? ` What to keep, in my words: ${hint}` : ''}\n\nThen draft one skill ${skWhereWords()}, with the skill-creator skill if you have it: a short lowercase name, a description that says when to use it, and the steps. Show me the draft before you write anything, and write it only when I say so.`;
  }

  const uses = skUsesOf(skill);
  const picked = uses.filter(use => use.how === 'claude').length;
  const folder = skill.dir.split('/').pop();

  if (kind === 'copy') {
    return `Copy the Claude Code skill at ${skill.dir} into ~/.claude/skills/${folder} — the whole folder, as it is, so it is mine in every project. If a skill named ${folder} is there already, stop and tell me. Then list what you copied.`;
  }

  if (kind === 'move') {
    return `Move the Claude Code skill at ${skill.dir} to ~/.claude/skills/${folder}, so it is mine in every project: copy the whole folder first (stop if ${folder} is there already), check the copy is whole, then ask me before you remove it from the project — with git rm if git tracks it.`;
  }

  return `Improve the Claude Code skill at ${skill.file}. In the transcripts on this Mac${sk.usage?.since ? ` since ${new Date(sk.usage.since).toDateString()}` : ''}, Claude picked it ${picked} time${picked === 1 ? '' : 's'} and it was typed ${uses.length - picked} time${uses.length - picked === 1 ? '' : 's'}.${skHealth(skill, uses).length ? ` What the board noticed: ${skHealth(skill, uses).join('; ')}.` : ''}\n\nRead it, and propose a better description — one that says when to use it, so it is picked when it should be — and anything in its steps that is unclear or out of date. Use the skill-creator skill if you have it. Show me the changes before you make them.`;
}

/** A chat for a skill: in its project's folder, else the board's own no-folder; Skills gives the column back to it. */
function skChat(cwd, prompt) {
  skClose();
  newChat(cwd || state.about.scratch || null, null, { prompt });
}

/** A chat for a skill already there: in its project's folder, else the one in view, else no folder. */
function skChatDo(kind, skill, cwd) {
  skChat(skill.scope === 'project' ? skill.at[0] : cwd, skPrompt(kind, { skill }));
}

/** Install or remove a plugin: a chat that runs Claude Code's own command, for you or for the project in view. */
function skPluginDo(key, act) {
  const cwd = sk.cwds.length === 1 ? sk.cwds[0] : null;
  const button = document.querySelector(`#skpage [data-plugin="${CSS.escape(key)}"]`);
  const box = button?.getBoundingClientRect() || { left: 200, bottom: 200 };

  const run = (scope, folder) =>
    skChat(
      folder,
      act === 'install'
        ? `Install the Claude Code plugin ${key} ${scope === 'user' ? 'for me, in every project' : 'for this project alone'}: run \`claude plugin install ${key} --scope ${scope}\`. Before you run it, tell me what it will install — its skills, agents, hooks, MCP servers and any scripts — from its marketplace's copy on this Mac if you can find it. Once it is in, say whether it takes effect in new chats only.`
        : `Remove the Claude Code plugin ${key}: run \`claude plugin uninstall ${key}\`. Tell me first what goes with it, and ask before you run it.`,
    );

  ctxShow(
    [
      {
        t: act === 'install' ? 'For you, every project' : 'Remove it',
        sub: act === 'install' ? 'claude plugin install --scope user' : 'claude plugin uninstall',
        fn: () => run('user', null),
      },
      ...(act === 'install' && cwd
        ? [
            {
              t: `For ${skFolderName(cwd)} alone`,
              sub: 'claude plugin install --scope project, in that folder',
              fn: () => run('project', cwd),
            },
          ]
        : []),
    ],
    box.left,
    box.bottom + 4,
    'skills',
  );
}

/** The card's and the header's row: a skill from this chat. */
const skillFromRows = session => [
  {
    t: 'Make a skill from it…',
    ...(session.file
      ? { sub: 'a new chat reads this one and drafts a skill of what worked' }
      : { off: true, sub: 'nothing in it to learn from yet' }),
    fn: () => skNewOpen({ mode: 'chat', chat: session.id }),
  },
];

// ---- a skill's use in the transcript: Claude's call, your /name — a line out of the fold, its page a click away ------
function skCallHtml(entry) {
  const typed = entry.kind === 'skill';
  const name = typed ? entry.name : entry.text;

  return `<button type="button" class="tool skcall" data-skill="${esc(name)}"${entry.dir ? ` data-skd="${esc(entry.dir)}"` : ''} data-tu="${esc(entry.toolUseId || '')}" title="Its page in Skills">${typed ? '' : `<i class="tst ${toolMark(entry.toolUseId)}" data-tu="${esc(entry.toolUseId || '')}" aria-hidden="true"></i>`}${ICON.book}<b>${esc(name)}</b><span>${typed ? 'you used it' : 'Claude used it'}${entry.args ? ` · ${esc(entry.args)}` : ''}</span><span class="go">its page ›</span></button>`;
}

$('#log').addEventListener('click', event => {
  const line = event.target.closest('.skcall');

  if (!line) return;
  skillsAt(line.dataset.skd || null, line.dataset.skill, state.sessions.get(state.current)?.cwd || null);
});
