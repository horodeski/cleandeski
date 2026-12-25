import { describe, expect, it } from 'vitest';
import { answerAll, setup, toPlan } from './helpers';
import { buildDoors } from '../src/services/overview';
import { PROMPT, standardsText } from '../src/agents/prompts';
import { isShallow, proposalMarkdown } from '../src/services/company';

describe('porta 1 · refinar', () => {
  it('o PO refina só as issues rasas da fila, e elas chegam na porta 1', async () => {
    const { company } = await setup();
    company.setWeek([40, 21]); await company.idle();
    const door = buildDoors(company.state)[0]!;
    expect(door).toMatchObject({ n: 1, role: 'po', count: 2 });
    expect(door.items[0]!.sub).toMatch(/proposta pronta/);
    expect(Object.keys(company.state.proposals)).toEqual(['21', '40']);
    expect(company.state.plans).toEqual({});
  });

  it('issue que já está clara vai direto para o Tech Lead', async () => {
    const { company } = await setup();
    const { number } = await company.createTask('Exportar o diário', 'Pronto quando: o botão baixa um arquivo .md');
    company.setWeek([number]); await company.idle();
    expect(company.state.proposals[number]).toBeUndefined();
    expect(company.state.plans[number]!.status).toBe('pending');
  });

  it('com o PO desligado, a fila vai direto para o Tech Lead', async () => {
    const { company } = await setup();
    company.updateSettings({ roles: { ...company.state.settings.roles, po: { enabled: false, model: 'big' } } });
    company.setWeek([40]); await company.idle();
    expect(company.state.plans[40]!.status).toBe('pending');
  });

  it('aceitar uma issue da fila começa o plano; fora da fila, ela só fica refinada', async () => {
    const { company } = await setup();
    company.setWeek([40]); await company.idle();
    company.setWeek([21]); await company.idle();
    await company.acceptProposal(40); await company.idle();
    expect(company.state.plans[40]).toBeUndefined();
    await company.acceptProposal(21); await company.idle();
    expect(company.state.plans[21]!.status).toBe('pending');
    // Já refinada: ao voltar para a fila, não passa pelo PO de novo.
    company.setWeek([21, 40]); await company.idle();
    expect(company.state.plans[40]!.status).toBe('pending');
    expect(company.state.usage.filter(u => u.issue === 40).map(u => u.role)).toEqual(['po', 'tl']);
  });

  it('devolver ao backlog libera a vaga e guarda o tamanho que o PO mediu', async () => {
    const { company, runner } = await setup();
    company.setWeek([33]); await company.idle();
    const size = company.state.proposals[33]!.size;
    company.returnToBacklog(33, 'grande demais agora');
    expect(company.state.backlog.week).toEqual([]);
    expect(company.state.backlog.order.at(-1)).toBe(33);
    expect(company.state.plans[33]).toBeUndefined();
    expect(company.state.decisions[0]).toMatchObject({ issue: 33, door: 1, outcome: 'rejected', reason: 'grande demais agora' });
    expect(() => company.returnToBacklog(33)).toThrow(/não está esperando/);
    let prompt = '';
    const run = runner.run.bind(runner);
    runner.run = async req => { prompt = req.prompt; return run(req); };
    company.prioritize(); await company.idle();
    expect(prompt).toContain(`#33 Pomodoro timer integrado [${size}, medido no refinamento]`);
  });

  it('aceitar atualiza a issue no GitHub e registra as decisões', async () => {
    const { company, github } = await setup();
    company.setWeek([40]); await company.idle();
    answerAll(company, 'proposal', 40);
    await company.acceptProposal(40);
    expect(github.updates[0]!.n).toBe(40);
    expect(github.updates[0]!.body).toContain('### Pronto quando');
    expect(company.state.proposals[40]!.status).toBe('accepted');
    expect(company.state.decisions.filter(d => d.door === 1 && d.issue === 40).map(d => d.outcome)).toEqual(['accepted', 'followed']);
  });

  it('marca como “diferente” quando você foge da recomendação', async () => {
    const { company } = await setup();
    company.setWeek([40]); await company.idle();
    const q = company.state.proposals[40]!.questions[0]!;
    company.answerProposal(40, q.id, q.options[1]!);
    await company.acceptProposal(40);
    expect(company.state.decisions.find(d => d.title === q.text)!.outcome).toBe('different');
  });

  it('não aceita duas vezes', async () => {
    const { company } = await setup();
    company.setWeek([40]); await company.idle();
    await company.acceptProposal(40);
    await expect(company.acceptProposal(40)).rejects.toThrow(/não está esperando/);
  });
});

describe('tarefa nova', () => {
  it('só com o título, entra no fim do backlog e no diário, sem chamar nenhum agente', async () => {
    const { company, github } = await setup();
    const created = await company.createTask('Implementar uma calculadora');
    expect(github.issues.at(-1)).toMatchObject({ title: 'Implementar uma calculadora', body: '' });
    expect(company.state.backlog.order.at(-1)).toBe(created.number);
    expect(company.state.decisions[0]).toMatchObject({ issue: created.number, door: null, title: 'Nova tarefa' });
    await company.idle();
    expect(company.state.usage).toEqual([]);
  });

  it('sem token, explica o que falta', async () => {
    const { company, github } = await setup();
    github.canWrite = false;
    await expect(company.createTask('Calculadora')).rejects.toThrow(/GITHUB_TOKEN/);
  });

  it('ao ordenar, o PO lê o começo da descrição, sem levar o texto todo', () => {
    const i = { number: 1, title: 'x', body: `primeira\nlinha ${'a'.repeat(500)}fim`, labels: [], state: 'open' as const, url: '', createdAt: '' };
    const p = PROMPT.prioritize([i], { repo: '', repoPath: '', goals: [], capacity: 1, roles: {} as never }, []);
    expect(p).toContain('primeira linha');
    expect(p).not.toContain('fim');
  });
});

describe('opção que vira uma issue separada', () => {
  it('vai para o GitHub, o backlog e o diário, e não pode mais ser escolhida', async () => {
    const { company, github } = await setup();
    company.setWeek([40]); await company.idle();
    const q = company.state.proposals[40]!.questions[0]!;
    const option = q.options[0]!;
    company.answerProposal(40, q.id, option);
    const created = await company.createFollowUp(1, 40, q.id, option, 'Implementar testes E2E');
    expect(github.issues.at(-1)).toMatchObject({ number: created.number, title: 'Implementar testes E2E', body: expect.stringContaining('#40') });
    expect(company.state.backlog.order.at(-1)).toBe(created.number);
    expect(isShallow(created)).toBe(true);
    expect(company.state.proposals[40]!.answers[q.id]).toBeUndefined();
    expect(company.state.decisions[0]).toMatchObject({ issue: 40, door: 1, outcome: 'adjusted' });
    expect(() => company.answerProposal(40, q.id, option)).toThrow(/já virou/);
    await expect(company.createFollowUp(1, 40, q.id, option, 'De novo')).rejects.toThrow(/já virou/);
    company.answerProposal(40, q.id, q.options[1]!);
    await company.acceptProposal(40);
    expect(github.updates.at(-1)!.body).toContain(`ficou para a #${created.number}`);
    expect(PROMPT.plan(company.state.issues[0]!, company.state.proposals[40])).toContain(`ficou para a #${created.number}`);
  });

  it('com todas as opções em issues, a pergunta não trava a aprovação do plano', async () => {
    const { company } = await setup();
    await toPlan(company, 21);
    const plan = company.state.plans[21]!;
    expect(plan.questions.length).toBeGreaterThan(0);
    for (const q of plan.questions) for (const o of q.options) await company.createFollowUp(2, 21, q.id, o, `Fazer ${o}`);
    company.approvePlan(21); await company.idle();
    expect(company.state.plans[21]!.status).toBe('approved');
  });

  it('sem token, explica o que falta', async () => {
    const { company, github } = await setup();
    company.setWeek([40]); await company.idle();
    github.canWrite = false;
    const q = company.state.proposals[40]!.questions[0]!;
    await expect(company.createFollowUp(1, 40, q.id, q.options[0]!, 'Testes')).rejects.toThrow(/GITHUB_TOKEN/);
  });
});

describe('porta 1 · a ordem de prioridade', () => {
  it('a sugestão do PO sobe a issue da sua meta e mostra de onde para onde', async () => {
    const { company } = await setup();
    company.prioritize(); await company.idle();
    const sug = company.state.backlog.suggestion!;
    expect(sug.highlight!.issue).toBe(23);
    expect(sug.highlight!.to).toBeLessThan(sug.highlight!.from);
    expect(buildDoors(company.state)[0]).toMatchObject({ n: 1, role: 'po', count: 1 });
    expect(company.state.backlog.sizes).toMatchObject({ 22: 'P', 32: 'M' });
  });

  it('avisa enquanto o PO monta a ordem e, se ele parar, dá para pedir de novo', async () => {
    const { company, runner } = await setup();
    const run = runner.run.bind(runner);
    runner.run = async () => { throw new Error('caiu'); };
    company.prioritize();
    expect(company.state.backlog.ordering).toBe('working');
    expect(() => company.prioritize()).toThrow(/já está montando/);
    await company.idle();
    expect(company.state.backlog).toMatchObject({ ordering: 'error', suggestion: null });
    runner.run = run;
    company.prioritize(); await company.idle();
    expect(company.state.backlog.ordering).toBe('idle');
    expect(company.state.backlog.suggestion!.at).toBeTruthy();
  });

  it('se o servidor reinicia no meio da ordem, ela não fica esperando para sempre', async () => {
    const { company, runner } = await setup();
    runner.run = () => new Promise(() => {});
    company.prioritize();
    company.recover();
    expect(company.state.backlog.ordering).toBe('error');
  });

  it('a ordem nova e as propostas somam na mesma porta', async () => {
    const { company } = await setup();
    company.setWeek([40]); await company.idle();
    company.prioritize(); await company.idle();
    const door = buildDoors(company.state)[0]!;
    expect(door).toMatchObject({ count: 2, title: 'decisões no backlog' });
    expect(door.items.map(i => i.issue)).toEqual([0, 40]);
  });

  it('aceitar troca a ordem; recusar mantém', async () => {
    const a = await setup();
    a.company.prioritize(); await a.company.idle();
    a.company.decideSuggestion(true);
    expect(a.company.state.backlog.order).toEqual(a.company.state.backlog.suggestion!.order);
    const b = await setup();
    const before = [...b.company.state.backlog.order];
    b.company.prioritize(); await b.company.idle();
    b.company.decideSuggestion(false, 'prefiro bugs primeiro');
    expect(b.company.state.backlog.order).toEqual(before);
    expect(b.company.state.decisions[0]!.reason).toBe('prefiro bugs primeiro');
  });

  it('mexer na ordem sugerida vale como resposta ao PO', async () => {
    const { company } = await setup();
    company.prioritize(); await company.idle();
    const mine = [...company.state.backlog.suggestion!.order].reverse();
    company.reorder(mine);
    expect(company.state.backlog.order).toEqual(mine);
    expect(buildDoors(company.state)[0]!.count).toBe(0);
    expect(company.state.decisions[0]).toMatchObject({ door: 1, outcome: 'adjusted', choice: 'ajustou a ordem do PO' });
  });

  it('reordenar à mão registra o que você moveu', async () => {
    const { company } = await setup();
    const o = [...company.state.backlog.order];
    const moved = [o[3]!, ...o.filter((_, i) => i !== 3)];
    company.reorder(moved);
    expect(company.state.decisions[0]!.title).toBe(`Você moveu a #${o[3]}`);
  });

  it('a semana respeita as vagas', async () => {
    const { company } = await setup();
    expect(() => company.setWeek([33, 22, 40, 26, 32])).toThrow(/4 vagas/);
  });
});

describe('portas 2 e 3 · do plano ao PR', () => {
  it('fluxo completo: fila → PO → plano → Dev → QA → PR', async () => {
    const { company, git, github } = await setup();
    await toPlan(company, 33);
    expect(buildDoors(company.state)[1]!.count).toBe(1);
    expect(() => company.approvePlan(33)).toThrow(/Falta responder/);
    answerAll(company, 'plan', 33);
    company.approvePlan(33); await company.idle();
    expect(git.branches[0]).toBe('cleandeski/33-pomodoro-timer-integrado');
    const run = company.state.runs[33]!;
    expect(run.phase).toBe('preview');
    expect(run.log.some(l => l.role === 'dv')).toBe(true);
    const doors = buildDoors(company.state);
    expect(doors[2]!.count).toBe(1);
    expect(git.pushed).toEqual([]);
    const url = await company.openPR(33);
    expect(url).toMatch(/pull/);
    expect(git.pushed).toEqual(['cleandeski/33-pomodoro-timer-integrado']);
    expect(github.prs[0]!.title).toContain('#33');
    expect(company.state.decisions[0]).toMatchObject({ issue: 33, door: 3, choice: 'abriu o PR em rascunho' });
    await expect(company.openPR(33)).rejects.toThrow(/já tem PR/);
    expect(company.state.runs[33]!.phase).toBe('done');
    expect(company.state.backlog.week).not.toContain(33);
  });

  it('depois de aprovar, a resposta do plano não muda mais', async () => {
    const { company } = await setup();
    await toPlan(company, 33);
    answerAll(company, 'plan', 33);
    const q = company.state.plans[33]!.questions[0]!;
    const chosen = company.state.plans[33]!.answers[q.id];
    company.approvePlan(33);
    expect(() => company.answerPlan(33, q.id, q.options.find(o => o !== chosen)!)).toThrow(/não está esperando/);
    expect(company.state.plans[33]!.answers[q.id]).toBe(chosen);
    await company.idle();
  });

  it('o que você pede na revisão volta para o Dev, com as sugestões aceitas', async () => {
    const { company, runner } = await setup();
    await toPlan(company, 22);
    answerAll(company, 'plan', 22); company.approvePlan(22); await company.idle();
    expect(() => company.sendAdjustments(22)).toThrow(/Nada para ajustar/);
    const original = runner.run.bind(runner);
    let prompt = '';
    runner.run = async req => { if (req.role === 'dv') prompt = req.prompt; return original(req); };
    company.decideReviewSuggestion(22, 0, 'accepted');
    company.sendAdjustments(22, 'voltou 2 min atrasado');
    expect(company.state.runs[22]!.phase).toBe('build');
    await expect(company.openPR(22)).rejects.toThrow(/ainda estão com esta issue/);
    await company.idle();
    expect(prompt).toContain('voltou 2 min atrasado');
    expect(prompt).toContain('Extrair a lógica repetida');
    expect(company.state.runs[22]!.phase).toBe('preview');
    expect(company.state.reviews[22]!.feedback).toBeUndefined();
    expect(company.state.decisions.some(d => d.reason === 'voltou 2 min atrasado')).toBe(true);
  });

  it('comentário numa linha vai para o Dev e o QA com o arquivo e o trecho, e entra no diário', async () => {
    const { company, runner } = await setup();
    await toPlan(company, 22);
    const c = { path: 'src/a.ts', line: 12, side: 'new' as const, code: '  const t = 25;', text: 'use a constante' };
    expect(() => company.addComment(22, c)).toThrow(/Sem revisão/);
    answerAll(company, 'plan', 22); company.approvePlan(22); await company.idle();
    expect((await company.changes(22)).files.length).toBeGreaterThan(0);
    const extra = company.addComment(22, { ...c, text: 'mudei de ideia' });
    company.removeComment(22, extra.id);
    company.addComment(22, c);
    company.addComment(22, { ...c, line: 9, side: 'old', text: 'volte esta' });
    const sent: Record<string, string> = {};
    const original = runner.run.bind(runner);
    runner.run = async req => { sent[req.role] = req.prompt; return original(req); };
    company.sendAdjustments(22);
    expect(() => company.addComment(22, c)).toThrow(/não está esperando/);
    await company.idle();
    for (const role of ['dv', 'qa']) {
      expect(sent[role]).toContain('Ela comentou em src/a.ts, linha 12 (`const t = 25;`): use a constante');
      expect(sent[role]).toContain('na linha removida 9');
      expect(sent[role]).not.toContain('mudei de ideia');
    }
    expect(company.state.reviews[22]!.comments).toBeUndefined();
    expect(company.state.decisions.find(d => d.reason === 'use a constante')).toMatchObject({ issue: 22, door: 3, title: 'Comentário em src/a.ts, linha 12', outcome: 'adjusted' });
  });

  it('pedir ajuste no plano manda o Tech Lead replanejar com o seu comentário', async () => {
    const { company } = await setup();
    await toPlan(company, 26);
    company.requestPlanChanges(26, 'use o store que já existe');
    expect(company.state.plans[26]!.feedback).toBe('use o store que já existe');
    await company.idle();
    expect(company.state.plans[26]!.status).toBe('pending');
  });

  it('um erro do agente aparece no run, sem derrubar o servidor', async () => {
    const { company, git } = await setup();
    git.prepare = async () => { throw new Error('Não consegui instalar as dependências.'); };
    await toPlan(company, 21);
    answerAll(company, 'plan', 21); company.approvePlan(21); await company.idle();
    expect(company.state.runs[21]!.status).toBe('error');
    expect(company.state.runs[21]!.note).toMatch(/instalar as dependências/);
  });
});

describe('o que passa de um agente para o outro', () => {
  /** Guarda o último pedido que cada papel recebeu. */
  async function listening() {
    const all = await setup();
    const sent: Record<string, string> = {};
    const run = all.runner.run.bind(all.runner);
    all.runner.run = async req => { sent[req.role] = req.prompt; return run(req); };
    return { ...all, sent };
  }

  it('critérios e respostas dela ao PO chegam ao Tech Lead, ao Dev e ao QA', async () => {
    const { company, sent } = await listening();
    company.setWeek([33]); await company.idle();
    const q = company.state.proposals[33]!.questions[0]!;
    company.answerProposal(33, q.id, q.options[1]!);
    await company.acceptProposal(33, { criteria: ['O timer toca ao zerar'] }); await company.idle();
    const t = company.state.plans[33]!.questions[0]!;
    company.answerPlan(33, t.id, t.options[1]!);
    company.approvePlan(33); await company.idle();
    for (const role of ['tl', 'dv', 'qa']) {
      expect(sent[role]).toContain('- O timer toca ao zerar');
      expect(sent[role]).toContain(`${q.text} → ${q.options[1]}`);
    }
    for (const role of ['dv', 'qa']) {
      expect(sent[role]).toContain(`${t.text} → ${t.options[1]}`);
      expect(sent[role]).toContain('1. Modelo e dados: O que muda no banco ou nos tipos');
    }
    expect(sent.qa).toContain('Relato do Dev: Implementei os passos do plano da #33.');
    expect(sent.qa).toContain('npm test · 23 passaram');
  });

  it('pergunta do PO sem resposta chega ao Tech Lead como em aberto', async () => {
    const { company, sent } = await listening();
    await toPlan(company, 33);
    expect(sent.tl).toContain('que ela não respondeu');
    expect(sent.tl).toContain(company.state.proposals[33]!.questions[0]!.text);
    expect(sent.tl).not.toContain('Decisões dela');
  });

  it('issue que pulou o PO leva a descrição até o Dev e o QA', async () => {
    const { company, sent } = await listening();
    const { number } = await company.createTask('Exportar o diário', 'Pronto quando: o botão baixa um arquivo .md');
    company.setWeek([number]); await company.idle();
    answerAll(company, 'plan', number); company.approvePlan(number); await company.idle();
    for (const role of ['tl', 'dv', 'qa']) expect(sent[role]).toContain('o botão baixa um arquivo .md');
  });

  it('no ajuste, o Tech Lead vê o plano anterior, e o que ela decidiu segue até o Dev, mesmo depois de um erro', async () => {
    const { company, runner, sent } = await listening();
    await toPlan(company, 26);
    const q = company.state.plans[26]!.questions[0]!;
    const moved = await company.createFollowUp(2, 26, q.id, q.options[0]!, 'Fazer depois');
    company.answerPlan(26, q.id, q.options[1]!);
    const ok = runner.run;
    runner.run = async () => { throw new Error('caiu'); };
    company.requestPlanChanges(26, 'use o store que já existe'); await company.idle();
    expect(company.state.plans[26]!.status).toBe('error');
    // O plano novo não repete a pergunta: a resposta antiga precisa chegar ao Dev mesmo assim.
    runner.run = async req => { const out = await ok(req); return req.role === 'tl' ? { ...out, questions: [] } : out; };
    company.retry(26); await company.idle();
    expect(sent.tl).toContain('O seu plano anterior:');
    expect(sent.tl).toContain('1. Modelo e dados');
    expect(sent.tl).toContain('Ajuste que ela pediu nesse plano: use o store que já existe');
    company.approvePlan(26); await company.idle();
    for (const role of ['tl', 'dv', 'qa']) {
      expect(sent[role]).toContain(`${q.text} → ${q.options[1]}`);
      expect(sent[role]).toContain(`ficou para a #${moved.number}`);
    }
    expect(sent.dv).toContain('Ajuste pedido no plano → use o store que já existe');
  });

  it('se a mesma pergunta volta no plano novo, vale a resposta nova', async () => {
    const { company, sent } = await listening();
    await toPlan(company, 26);
    const q = company.state.plans[26]!.questions[0]!;
    company.answerPlan(26, q.id, q.options[0]!);
    company.requestPlanChanges(26, 'mais simples'); await company.idle();
    company.answerPlan(26, q.id, q.options[1]!);
    company.approvePlan(26); await company.idle();
    expect(sent.dv).toContain(`${q.text} → ${q.options[1]}`);
    expect(sent.dv).not.toContain(`${q.text} → ${q.options[0]}`);
  });

  it('o ajuste da revisão chega ao Dev com os critérios, e o QA sabe o que conferir', async () => {
    const { company, sent } = await listening();
    await toPlan(company, 22);
    answerAll(company, 'plan', 22); company.approvePlan(22); await company.idle();
    company.sendAdjustments(22, 'voltou 2 min atrasado'); await company.idle();
    for (const role of ['dv', 'qa']) {
      expect(sent[role]).toContain('voltou 2 min atrasado');
      expect(sent[role]).toContain(`- ${company.state.proposals[22]!.criteria[0]}`);
    }
  });
});

describe('padrões do projeto', () => {
  const standards = { architecture: 'controller, service e repository', design: '', code: '', tests: '', avoid: 'não instalar bibliotecas' };
  it('os quatro agentes recebem os padrões em toda issue, e a ordem do backlog não', async () => {
    const { company, runner } = await setup();
    company.updateSettings({ standards });
    const seen: Array<[string, boolean]> = [];
    const run = runner.run.bind(runner);
    runner.run = async req => { seen.push([req.role, req.system.includes('Arquitetura:\ncontroller, service e repository') && req.system.includes('O que não fazer:\nnão instalar')]); expect(req.system).not.toContain('Design e interface'); return run(req); };
    company.prioritize(); await company.idle();
    await toPlan(company, 33);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    expect(seen).toEqual([['po', false], ['po', true], ['tl', true], ['dv', true], ['qa', true]]);
  });
  it('sem nada escrito, o pedido não muda', () => { expect(standardsText({ ...standards, architecture: '', avoid: '' })).toBe(''); expect(standardsText()).toBe(''); });
});

describe('quando um agente para com erro', () => {
  it('a proposta sai de “refinando”, e tentar de novo resolve', async () => {
    const { company, runner } = await setup();
    const run = runner.run.bind(runner);
    runner.run = async () => { throw new Error('caiu'); };
    company.setWeek([40]); await company.idle();
    expect(company.state.proposals[40]).toMatchObject({ status: 'error', error: 'caiu' });
    runner.run = run;
    company.retry(40); await company.idle();
    expect(company.state.proposals[40]!.status).toBe('pending');
    expect(() => company.retry(40)).toThrow(/não parou com erro/);
  });

  it('ao reiniciar, o que ficou pela metade vira erro', async () => {
    const { company, runner } = await setup();
    runner.run = () => new Promise(() => {});
    company.setWeek([21]);
    company.recover();
    expect(company.state.proposals[21]!.status).toBe('error');
    expect(company.state.runs[21]).toMatchObject({ status: 'error', note: expect.stringMatching(/reiniciado/) });
  });
});

describe('utilitários', () => {
  it('issue rasa = pouca descrição e sem critério', () => {
    expect(isShallow({ number: 1, title: 'x', body: '', labels: [], state: 'open', url: '', createdAt: '' })).toBe(true);
    expect(isShallow({ number: 1, title: 'x', body: 'Critérios de aceite: ...', labels: [], state: 'open', url: '', createdAt: '' })).toBe(false);
  });
  it('o markdown da issue refinada guarda a descrição original', () => {
    const md = proposalMarkdown({ number: 1, title: 'x', body: 'texto antigo', labels: [], state: 'open', url: '', createdAt: '' }, { problem: 'P', criteria: ['a'], files: ['f.ts'], size: 'P', goal: null, answers: {}, questions: [] });
    expect(md).toContain('- [ ] a');
    expect(md).toContain('<summary>Descrição original</summary>');
  });
});

describe('uma pasta por issue', () => {
  it('duas issues aprovadas juntas andam ao mesmo tempo, cada uma na sua pasta', async () => {
    const { company, runner } = await setup();
    await toPlan(company, 33, 22);
    answerAll(company, 'plan', 33); answerAll(company, 'plan', 22);
    const original = runner.run.bind(runner);
    const dirs = new Set<string>();
    let now = 0, most = 0;
    runner.run = async req => {
      if (req.role === 'dv') { dirs.add(req.cwd!); most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 20)); now--; }
      return original(req);
    };
    company.approvePlan(33); company.approvePlan(22);
    await company.idle();
    expect(most).toBe(2);
    expect(dirs.size).toBe(2);
    expect(company.state.runs[33]!.phase).toBe('preview');
    expect(company.state.runs[22]!.phase).toBe('preview');
  });
  it('o Tech Lead, o Dev e o QA trabalham na mesma pasta, e só o Dev precisa das dependências', async () => {
    const { company, git, runner } = await setup();
    const seen: Array<[string, string | undefined]> = [];
    const original = runner.run.bind(runner);
    runner.run = async req => { seen.push([req.role, req.cwd]); return original(req); };
    await toPlan(company, 33);
    expect(git.prepared).toEqual([]);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    const dir = company.state.runs[33]!.worktree;
    expect(seen).toEqual([['po', undefined], ['tl', dir], ['dv', dir], ['qa', dir]]);
    expect(git.prepared).toEqual([dir]);
  });
  it('avisa uma vez que o que está sem commit no clone não entra', async () => {
    const { company, git } = await setup();
    git.cloneDirty = true;
    await toPlan(company, 33);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    expect(company.state.runs[33]!.log.filter(l => /sem commit/.test(l.text))).toHaveLength(1);
  });
  it('com o PR aberto, a pasta sai', async () => {
    const { company, git } = await setup();
    await toPlan(company, 33);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    await company.openPR(33);
    expect(git.closed).toEqual([company.state.runs[33]!.branch]);
    expect(company.state.runs[33]!.worktree).toBeUndefined();
  });
});

describe('consumo', () => {
  it('cada trabalho conta na sua issue, com o papel que gastou', async () => {
    const { company } = await setup();
    await toPlan(company, 33);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    company.setWeek([40]); await company.idle();
    expect(company.state.usage.map(u => [u.issue, u.role])).toEqual([[33, 'po'], [33, 'tl'], [33, 'dv'], [33, 'qa'], [40, 'po']]);
    expect(company.state.usage[0]!.costUsd).toBeGreaterThan(0);
  });
  it('a ordem do PO é do backlog, e não de uma issue', async () => {
    const { company } = await setup();
    company.prioritize(); await company.idle();
    expect(company.state.usage).toMatchObject([{ issue: null, role: 'po' }]);
  });
  it('ordenar usa o modelo rápido, e refinar, o que a pessoa escolheu para o PO', async () => {
    const { company, runner } = await setup();
    const models: string[] = [];
    const run = runner.run.bind(runner);
    runner.run = async req => { models.push(req.model); return run(req); };
    company.prioritize(); await company.idle();
    company.setWeek([40]); await company.idle();
    expect(models).toEqual(['fast', 'big']);
  });
  it('um trabalho que para com erro também conta', async () => {
    const { company, runner } = await setup();
    runner.run = async req => { req.onUsage?.({ costUsd: 0.5, inputTokens: 10, outputTokens: 1 }); throw new Error('caiu'); };
    company.setWeek([40]); await company.idle();
    expect(company.state.runs[40]!.status).toBe('error');
    expect(company.state.usage).toMatchObject([{ issue: 40, costUsd: 0.5 }]);
  });
});
