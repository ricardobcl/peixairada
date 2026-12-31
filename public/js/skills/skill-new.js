// ---- Skills: making one, and what a chat does for the board (2026-12-12, night, later still) ------------------------
// A new skill three ways: described, and a chat writes it with skill-creator; learnt from a chat, which a new chat reads
// and drafts from (the card's menu and the header's ··· have it too); or begun blank by the board — in a project's
// .claude/skills or yours, ~/.claude/skills — and opened in the editor here, the caret on its description (2026-12-12).
// A copy or a move home and a plugin installed are each a chat started with its words, which you watch and approve. And
// a skill's use as a line of its own in the transcript (renderLog), its page a click away. A new agent the same three
// ways, from the Agents tab and the card's "Make an agent from it…": the box asks by kind (`skn.kind`, SKN_KIND).
const skn = { mode: 'describe', where: 'project', dir: null, chat: null, kind: 'skill', name: '' };

/** What the new box says for each kind. */
const SKN_KIND = {
  skill: {
    title: 'New skill',
    folder: 'skills',
    words: 'What should it do, and when should Claude use it?',
    wordsEg: 'When a PR touches checkout/, run the payment fixtures against the sandbox and post the summary on the PR',
    keep: 'the way it checked the migration against a copy first',
    name: 'release-notes',
    desc: 'Draft the release notes from the commits since the last tag. Use when asked to cut a release.',
    blank: where =>
      `The board makes its folder${where === 'yours' ? ' in ~/.claude/skills' : ''} and a SKILL.md, and opens it here to write.`,
    describe: 'A chat starts with skill-creator and your words. You watch, then keep or drop it.',
  },
  agent: {
    title: 'New agent',
    folder: 'agents',
    words: 'What should it do, and when should Claude hand work to it?',
    wordsEg: 'Review a diff against main the way the team does: risks first, nits last; never edit anything',
    keep: 'the way it read the failing tests before touching the code',
    name: 'reviewer',
    desc: 'Reviews the diff against main and lists what to fix, risks first. Use after a change, before a PR.',
    blank: where =>
      `The board writes its .md${where === 'yours' ? ' in ~/.claude/agents' : ' in the project’s .claude/agents'}, and opens it here to write.`,
    describe: 'A chat starts with your words and writes the agent’s file. You watch, then keep or drop it.',
  },
};

const skNewWhere = () => (skn.where === 'yours' ? 'yours' : skn.dir);

/** The projects one can be made in. */
const skNewDirs = () =>
  projectList()
    .filter(project => !project.custom && project.key.startsWith('/'))
    .map(project => project.key);

function skNewHtml() {
  const folders = skNewDirs();

  if (skn.dir && !folders.includes(skn.dir)) folders.unshift(skn.dir); // taken off the list: still where it goes

  const chats = [...state.sessions.values()]
    .filter(
      session =>
        visible(session) && session.file && (!skn.dir || projDir(session.cwd) === skn.dir || session.id === skn.chat),
    )
    .sort((left, right) => String(wordAt(right)).localeCompare(String(wordAt(left))))
    .slice(0, 40);

  const kind = SKN_KIND[skn.kind];

  return `<form method="dialog" class="sknewf"><header><b>${kind.title}</b><button type="button" class="skx" data-act="close" aria-label="Close" title="Close · esc">×</button></header>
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
    <div class="skfield"><span class="skl">Where</span><div class="skradio" role="radiogroup" aria-label="Where it lives"><button type="button" role="radio" data-where="project" aria-checked="${skn.where === 'project'}"${folders.length ? '' : ' disabled'}>This project</button><button type="button" role="radio" data-where="yours" aria-checked="${skn.where === 'yours'}">Yours, every project</button></div>
      ${skn.where === 'project' ? `<select id="sknewdir" aria-label="The project">${folders.map(cwd => `<option value="${esc(cwd)}"${cwd === skn.dir ? ' selected' : ''} title="${esc(homePath(cwd))}">${esc(skFolderName(cwd))}</option>`).join('')}</select>` : folders.length ? '' : '<span class="skmute">No project on the board yet: one is there from its first chat.</span>'}</div>
    ${
      skn.mode === 'describe'
        ? `<label class="skfield"><span class="skl">${esc(kind.words)}</span><textarea id="sknewwords" rows="5" placeholder="${esc(kind.wordsEg)}"></textarea></label>`
        : skn.mode === 'chat'
          ? `<label class="skfield"><span class="skl">The chat it learns from</span><select id="sknewchat">${chats.map(session => `<option value="${esc(session.id)}"${session.id === skn.chat ? ' selected' : ''}>${esc(session.title)} — ${esc(session.project || folderName(session.cwd))}</option>`).join('')}</select></label><label class="skfield"><span class="skl">What to keep from it — optional</span><textarea id="sknewhint" rows="3" placeholder="${esc(kind.keep)}"></textarea></label>`
          : `<label class="skfield"><span class="skl">Its name</span><input id="sknewname" placeholder="${esc(kind.name)}" autocomplete="off" spellcheck="false"></label><label class="skfield"><span class="skl">What it does, and when to use it</span><textarea id="sknewdesc" rows="3" placeholder="${esc(kind.desc)}"></textarea></label>`
    }
    <footer><span class="skmute" id="sknewsay">${
      skn.mode === 'blank'
        ? esc(kind.blank(skn.where))
        : skn.mode === 'chat'
          ? 'A new chat reads that one and shows you a draft before it writes anything.'
          : esc(kind.describe)
    }</span><button type="submit" class="skbtn pri" id="sknewgo">${skn.mode === 'blank' ? 'Make it' : 'Start the chat'}</button></footer></form>`;
}

function skNewDraw() {
  const box = $('#sknew');
  const words = box.querySelector('textarea')?.value;
  const nameOf = () => /** @type {HTMLInputElement | null} */ (box.querySelector('#sknewname'));

  skn.name = nameOf()?.value ?? skn.name;
  box.innerHTML = skNewHtml();
  if (words) box.querySelector('textarea').value = words; // what was typed outlives a switch of how, or of where
  if (nameOf()) nameOf().value = skn.name;
  (box.querySelector('textarea:not([disabled]), input:not([disabled])') || box.querySelector('#sknewgo'))?.focus();
}

/** The new skill's box — or agent's, `kind` — : `mode` how, `chat` the one it learns from (its folder the project). */
function skNewOpen({ mode = 'describe', chat = null, kind = sk.on && skaOn() ? 'agent' : 'skill' } = {}) {
  const from = chat && state.sessions.get(chat);

  skn.kind = kind;
  skn.mode = mode;
  skn.chat = chat || state.current || null;
  skn.name = '';
  $('#sknewname')?.remove(); // the last one's

  skn.dir = from?.cwd
    ? projDir(from.cwd)
    : sk.cwds.length === 1
      ? sk.cwds[0]
      : projDir(state.sessions.get(state.current)?.cwd || '') || sk.cwds[0] || skNewDirs()[0] || null;

  skn.where = skn.dir ? 'project' : 'yours'; // a board with no project yet (2026-12-31): the chat was told "null/.claude"
  skNewDraw();
  $('#sknew').setAttribute('aria-label', kind === 'agent' ? 'A new agent' : 'A new skill');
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

  if (skn.mode === 'blank' && skn.kind === 'agent') {
    const name = box.querySelector('#sknewname').value.trim();
    const description = box.querySelector('#sknewdesc').value.trim();

    try {
      const made = await api('POST', '/api/skills/agents', { cwd: skn.dir, name, description, where: skn.where });

      box.close();
      skKind('agents');
      if (!sk.on) skOpen(made.file);
      await skLoad();
      const agent = skaById(made.file);

      // here, the caret on its description; a folder not in view, its page is elsewhere: your editor
      if (agent) {
        skSelect(made.file);
        skEdStart(agent, '', { caret: 'description' });
      } else openExternal(fileUrl(made.file, 3), { s: null });
    } catch (error) {
      say(error.message);
    }

    return;
  }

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
    ? `of mine, in ~/.claude/${SKN_KIND[skn.kind].folder}, for every project`
    : `for this project, in ${skn.dir}/.claude/${SKN_KIND[skn.kind].folder}`;

/** The first words of a chat the board starts for a skill. */
function skPrompt(kind, { words = '', chat = null, hint = '', skill = null } = {}) {
  if (skn.kind === 'agent' && (kind === 'describe' || kind === 'chat')) return skaPrompt(kind, { words, chat, hint });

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

/** The first words of a chat the board starts for a new agent: described, or drafted from another chat's work. */
function skaPrompt(kind, { words = '', chat = null, hint = '' }) {
  const shape =
    'one Markdown file with a YAML header: a short lowercase name, a description that says when to hand work to it — that is how you will know to — and only the tools it needs; its prompt below the header';

  if (kind === 'describe') {
    return `Make a new Claude Code agent (a subagent) ${skWhereWords()}. What it should do, in my words:\n\n${words}\n\nWrite it as ${shape}. Show me the file before you write it, and tell me where it went.`;
  }

  return `Make a Claude Code agent (a subagent) from the work in another chat, "${chat.title}" (${homePath(chat.cwd || '')}). Its transcript is ${chat.file} — JSON lines; the user's words, your replies and the tools used are what matter.\n\nFind a part of that work worth handing to an agent of its own next time: what it was asked, how it went about it, what it needed, what to avoid.${hint ? ` What to keep, in my words: ${hint}` : ''}\n\nThen draft one agent ${skWhereWords()}, as ${shape}. Show me the draft before you write anything, and write it only when I say so.`;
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

/** The card's and the header's rows: a skill, or an agent, from this chat. */
const skillFromRows = session => [
  {
    t: 'Make a skill from it…',
    ...(session.file
      ? { sub: 'a new chat reads this one and drafts a skill of what worked' }
      : { off: true, sub: 'nothing in it to learn from yet' }),
    fn: () => skNewOpen({ mode: 'chat', chat: session.id, kind: 'skill' }),
  },
  {
    t: 'Make an agent from it…',
    ...(session.file
      ? { sub: 'a new chat reads this one and drafts an agent to hand that work to' }
      : { off: true, sub: 'nothing in it to learn from yet' }),
    fn: () => skNewOpen({ mode: 'chat', chat: session.id, kind: 'agent' }),
  },
];

// ---- a skill's use in the transcript: Claude's call, your /name — a line out of the fold, its page a click away ------
function skCallHtml(entry) {
  const typed = entry.kind === 'skill';
  const name = typed ? entry.name : entry.text;

  return `<button type="button" class="tool skcall" data-skill="${esc(name)}"${entry.dir ? ` data-skd="${esc(entry.dir)}"` : ''} data-tu="${esc(entry.toolUseId || '')}"${typed ? ` data-ts="${esc(entry.ts || '')}"` : ''} title="Its page in Skills">${typed ? '' : `<i class="tst ${toolMark(entry.toolUseId)}" data-tu="${esc(entry.toolUseId || '')}" aria-hidden="true"></i>`}${ICON.book}<b>${esc(name)}</b><span>${typed ? 'you used it' : 'Claude used it'}${entry.args ? ` · ${esc(entry.args)}` : ''}</span><span class="go">its page ›</span></button>`;
}

$('#log').addEventListener('click', event => {
  const line = event.target.closest('.skcall');

  if (!line) return;
  skillsAt(line.dataset.skd || null, line.dataset.skill, state.sessions.get(state.current)?.cwd || null);
});
