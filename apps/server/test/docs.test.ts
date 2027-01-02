import { describe, expect, it } from 'vitest';
import { State } from '@cleandeski/shared';
import { setup } from './helpers';
import { MemoryGit, revOf } from '../src/git/git';
import { docsText } from '../src/services/docs';
import { sampleState, sampleTasks } from '../src/mock/sampleState';
import { sampleDocs } from '../src/mock/sampleDocs';

const file = (path: string, text: string, at = '2026-01-01T00:00:00Z') => ({ path, text, rev: revOf(text), at, author: 'Você' });
const ADR = 'adr/0001-calcular-no-cliente.md';

/** Uma tarefa com plano pronto e uma decisão do Tech Lead esperando a pessoa. */
async function withDecision() {
  const all = await setup();
  all.github.issues.push({ number: 70, title: 'Recorrência mensal', body: '', labels: [], state: 'open', url: '', createdAt: '' });
  await all.company.sync();
  all.company.takeToRefine([70]); await all.company.idle();
  await all.company.acceptProposal(70); await all.company.idle();
  return all;
}

describe('a decisão do Tech Lead', () => {
  it('espera a pessoa fora do repositório, e o aceite vira um commit', async () => {
    const { company, git } = await withDecision();
    expect(git.commits).toEqual([]);
    expect((await company.docs()).pages).toMatchObject([{ path: ADR, draft: { status: 'pending', issue: 70, role: 'tl' } }]);
    await company.decideDoc(ADR, 'accept');
    expect(git.commits).toEqual([`docs: adiciona ${ADR}`]);
    expect(git.files[0]!.text).toMatch(/^---\nstatus: aceita\nautor: Tech Lead\ntarefa: 70\n---/);
    expect(company.state.docs).toEqual({});
    expect(company.state.decisions[0]).toMatchObject({ issue: 70, door: null, outcome: 'accepted' });
    await expect(company.decideDoc(ADR, 'accept')).rejects.toThrow(/não está esperando/);
  });

  it('recusar não grava nada e refaz o plano', async () => {
    const { company, git } = await withDecision();
    expect(await company.decideDoc(ADR, 'reject')).toEqual({ replan: true });
    expect(company.state.plans[70]).toMatchObject({ status: 'planning', feedback: expect.stringContaining('recusou') });
    expect(company.state.docs[ADR]!.status).toBe('rejected');
    await company.idle();
    expect(git.commits).toEqual([]);
  });

  it('pedir ajuste chama o Tech Lead, e ela volta a esperar', async () => {
    const { company } = await withDecision();
    await company.adjustDoc(ADR, 'explica melhor');
    expect(company.state.docs[ADR]!.status).toBe('writing');
    await expect(company.saveDoc(ADR, 'x')).rejects.toThrow(/reescrevendo/);
    await company.idle();
    expect(company.state.docs[ADR]).toMatchObject({ status: 'pending', text: expect.stringContaining('Revisto agora') });
    expect(company.state.docs[ADR]!.text).toContain('status: proposta');
    expect(company.state.decisions[0]).toMatchObject({ outcome: 'adjusted', reason: 'explica melhor' });
  });

  it('refazer o plano troca a proposta, sem criar outra', async () => {
    const { company } = await withDecision();
    company.requestPlanChanges(70, 'menos passos'); await company.idle();
    expect(Object.keys(company.state.docs)).toEqual([ADR]);
  });
});

describe('as páginas do Dev', () => {
  const build = async (docs: Array<{ path: string; text: string }>, files: ReturnType<typeof file>[] = []) => {
    const all = await withDecision(), { company, git, runner } = all;
    git.files = files;
    const run = runner.run.bind(runner);
    runner.run = (async (req: Parameters<typeof run>[0]) => { const out = await run(req); return req.role === 'dv' && !req.context.page ? { ...(out as object), docs } : out; }) as typeof runner.run;
    for (const q of company.state.plans[70]!.questions) company.answerPlan(70, q.id, q.options[0]!);
    company.approvePlan(70); await company.idle();
    return all;
  };

  it('esperam a pessoa, e o aceite vira um commit', async () => {
    const { company, git } = await build([{ path: 'docs/regras/recorrencia.md', text: '# Recorrência\n\n> Vale por mês.' }]);
    expect(git.commits).toEqual([]);
    expect(company.state.docs['regras/recorrencia.md']).toMatchObject({ role: 'dv', issue: 70, kind: 'new', status: 'pending' });
    await company.adjustDoc('regras/recorrencia.md', 'mais curto'); await company.idle();
    expect(company.state.docs['regras/recorrencia.md']).toMatchObject({ role: 'dv', status: 'pending', text: expect.stringContaining('Revisto agora') });
    await company.decideDoc('regras/recorrencia.md', 'accept');
    expect(git.files[0]!.text).toMatch(/^---\nautor: Dev\ntarefa: 70\n---\n\n# Recorrência/);
  });

  it('uma página que já existe vira revisão; a igual, a decisão e o caminho de fora não entram', async () => {
    const { company } = await build([
      { path: 'regras/a.md', text: '# A\n\n> Nova.' }, { path: 'regras/b.md', text: '# B' }, { path: ADR, text: '# Outra' }, { path: '../fora.md', text: '# X' },
    ], [file('regras/a.md', '# A\n\n> Velha.\n'), file('regras/b.md', '# B\n')]);
    expect(Object.keys(company.state.docs).sort()).toEqual([ADR, 'regras/a.md']);
    expect(company.state.docs['regras/a.md']).toMatchObject({ kind: 'review', rev: revOf('# A\n\n> Velha.\n') });
    expect(company.state.docs[ADR]).toMatchObject({ role: 'tl' });
    expect(company.state.runs[70]!.log.some(l => l.text.includes('../fora.md'))).toBe(true);
  });
});

describe('salvar uma página', () => {
  it('vira um commit, e não passa por cima do que mudou', async () => {
    const { company, git } = await setup();
    git.files = [file('README.md', '# Oi\n')];
    const { rev } = (await company.docs()).pages[0]!;
    expect(await company.saveDoc('README.md', '# Novo\n', rev)).toEqual({ committed: true });
    expect(git.commits).toEqual(['docs: atualiza README.md']);
    await expect(company.saveDoc('README.md', '# Outro\n', rev)).rejects.toThrow(/mudou no repositório/);
    await expect(company.saveDoc('README.md', '# Outro\n')).rejects.toThrow(/Já existe/);
  });

  it('numa proposta, só guarda: o commit sai no aceite', async () => {
    const { company, git } = await withDecision();
    expect(await company.saveDoc(ADR, '# Meu texto\n')).toEqual({ committed: false });
    expect(git.commits).toEqual([]);
    await company.decideDoc(ADR, 'accept');
    expect(git.files[0]!.text).toContain('# Meu texto');
  });

  it('cria só as primeiras páginas escolhidas', async () => {
    const { company, git } = await setup();
    await company.createDocs(['readme', 'adr']);
    expect(git.files.map(f => f.path)).toEqual(['README.md', 'adr/README.md']);
    expect(git.commits).toHaveLength(1);
    await expect(company.createDocs(['readme'])).rejects.toThrow(/pelo menos um/);
  });
});

describe('uma regra desatualizada', () => {
  const stale = async () => {
    const all = await setup();
    all.git.files = [file('regras/anexos.md', '# Anexos\n\n> Até 5 MB.\n')];
    all.store.update(s => {
      const x = sampleState('a/b', '/x');
      s.plans[22] = x.plans[22]!; s.runs[22] = x.runs[22]!;
    });
    return all;
  };

  it('avisa quando uma tarefa pronta mudou o que ela diz, e o PO revisa', async () => {
    const { company, git } = await stale();
    expect((await company.docs()).pages[0]).toMatchObject({ usedBy: [22], stale: { issue: 22, change: 'o envio de anexos' } });
    await company.reviewDoc('regras/anexos.md');
    expect((await company.docs()).pages[0]).toMatchObject({ text: '# Anexos\n\n> Até 5 MB.\n', draft: { status: 'writing', role: 'po' } });
    await company.idle();
    expect((await company.docs()).pages[0]).toMatchObject({ text: expect.stringContaining('Revisto agora'), draft: { status: 'pending', kind: 'review' } });
    expect(git.commits).toEqual([]);
    await company.decideDoc('regras/anexos.md', 'accept');
    expect(git.files[0]!.text).toContain('Revisto agora');
    expect((await company.docs()).pages[0]!.stale).toBeUndefined();
    await expect(company.reviewDoc('regras/anexos.md')).rejects.toThrow(/não parece desatualizada/);
  });

  it('não aceita a revisão se a página mudou no meio', async () => {
    const { company, git } = await stale();
    await company.reviewDoc('regras/anexos.md'); await company.idle();
    git.files = [file('regras/anexos.md', '# Outra coisa\n')];
    await expect(company.decideDoc('regras/anexos.md', 'accept')).rejects.toThrow(/mudou no repositório/);
    await company.decideDoc('regras/anexos.md', 'reject');
    expect(git.files[0]!.text).toBe('# Outra coisa\n');
  });

  it('um erro do agente fica na página, e não na tarefa', async () => {
    const { company, runner } = await stale();
    runner.run = () => Promise.reject(new Error('caiu'));
    await company.reviewDoc('regras/anexos.md'); await company.idle();
    expect(company.state.docs['regras/anexos.md']).toMatchObject({ status: 'error', error: 'caiu' });
    expect(company.state.runs[22]!.status).toBe('idle');
  });

  it('o que ficou pela metade vira erro ao reiniciar', async () => {
    const { company, store } = await withDecision();
    store.update(s => { s.docs[ADR]!.status = 'writing'; });
    company.recover();
    expect(company.state.docs[ADR]!.status).toBe('error');
  });
});

describe('o que os agentes leem', () => {
  it('decisões aceitas e regras por inteiro, nunca as propostas', () => {
    const text = docsText({ branch: 'main', files: [file('adr/0001-a.md', '# A\n\nvale'), file('adr/0002-b.md', '---\nstatus: proposta\n---\n# B\n\nnão vale'), file('regras/x.md', '# X\n\n> regra'), file('guias/setup.md', '# Setup\n\npasso')] });
    expect(text).toContain('vale'); expect(text).toContain('> regra'); expect(text).toContain('docs/guias/setup.md: Setup');
    expect(text).not.toContain('não vale'); expect(text).not.toContain('passo');
    expect(docsText({ branch: 'main', files: [] })).toBe('');
  });

  it('vai no pedido de todo agente que trabalha numa tarefa', async () => {
    const { company, git, runner } = await setup();
    git.files = [file('regras/x.md', '# X\n\n> regra do projeto\n')];
    const run = runner.run.bind(runner), seen: string[] = [];
    runner.run = req => { seen.push(req.system); return run(req); };
    company.takeToRefine([22]); await company.idle();
    expect(seen[0]).toContain('regra do projeto');
  });
});

it('o modo de exemplo é um estado válido, com 16 páginas', async () => {
  const s = State.parse(sampleState('a/b', '/x'));
  expect(new MemoryGit(sampleDocs()).files.length + Object.keys(s.docs).length).toBe(16);
  expect(sampleTasks()).toHaveLength(32);
});
