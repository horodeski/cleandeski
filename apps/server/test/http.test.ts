import { describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { buildApp } from '../src/http/app';

describe('API', () => {
  it('GET /api/overview devolve as 3 portas', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const res = await app.inject({ method: 'GET', url: '/api/overview' });
    expect(res.statusCode).toBe(200);
    expect(res.json().doors).toHaveLength(3);
    expect(res.json().agents).toBe('mock');
  });

  it('mudar só os padrões não mexe nos outros ajustes', async () => {
    const { company, bus } = await setup();
    const before = structuredClone(company.state.settings), standards = { architecture: 'uma pasta por tela', design: '', code: '', tests: '', avoid: '' };
    const res = await buildApp(company, bus).inject({ method: 'PUT', url: '/api/settings', payload: { standards } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ...before, standards });
  });

  it('mandar a fila responde 202 e o trabalho segue em segundo plano', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const res = await app.inject({ method: 'POST', url: '/api/week', payload: { issues: [40] } });
    expect(res.statusCode).toBe(202);
    await company.idle();
    expect(company.state.proposals[40]!.status).toBe('pending');
  });

  it('cria uma tarefa só com o título, e recusa título vazio', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const res = await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: ' Calculadora ' } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ title: 'Calculadora', body: '' });
    expect((await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: ' ' } })).statusCode).toBe(400);
  });

  it('409 com uma mensagem clara quando a ação não cabe agora', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const res = await app.inject({ method: 'POST', url: '/api/plans/33/approve' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatch(/não está esperando/);
  });

  it('400 quando o corpo vem errado', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const res = await app.inject({ method: 'POST', url: '/api/week', payload: { issues: 'x' } });
    expect(res.statusCode).toBe(400);
  });
});

describe('GitHub', () => {
  it('explica o erro de token em português', async () => {
    const { RestGitHub } = await import('../src/github/github');
    const gh = new RestGitHub('a/b', 'x', (async () => new Response('Bad credentials', { status: 401 })) as typeof fetch);
    await expect(gh.listIssues()).rejects.toThrow(/GITHUB_TOKEN/);
  });
  it('diz qual permissão falta quando o token não pode escrever', async () => {
    const { RestGitHub } = await import('../src/github/github');
    const gh = new RestGitHub('a/b', 'x', (async () => new Response('{"message":"Resource not accessible by personal access token","status":"403"}', { status: 403 })) as typeof fetch);
    await expect(gh.createIssue({ title: 't', body: '' })).rejects.toThrow(/a\/b com Issues \(leitura e escrita\)/);
  });
  it('ignora pull requests na lista de issues', async () => {
    const { RestGitHub } = await import('../src/github/github');
    const raw = [
      { number: 1, title: 'issue', body: null, labels: [{ name: 'bug' }], state: 'open', html_url: 'u', created_at: '' },
      { number: 2, title: 'pr', body: '', labels: [], state: 'open', html_url: 'u', created_at: '', pull_request: {} },
    ];
    const gh = new RestGitHub('a/b', '', (async () => new Response(JSON.stringify(raw), { status: 200 })) as typeof fetch);
    const list = await gh.listIssues();
    expect(list.map(i => i.number)).toEqual([1]);
    expect(list[0]!.labels).toEqual(['bug']);
  });
});

describe('documentação', () => {
  it('salva dentro de docs/, e recusa um caminho que sai da pasta', async () => {
    const { company, bus, git } = await setup();
    const app = buildApp(company, bus);
    const save = (path: string, text = '# Oi') => app.inject({ method: 'POST', url: '/api/docs/save', payload: { path, text } });
    for (const p of ['../fora.md', '/etc/x.md', 'adr/../../x.md', '.git/x.md', 'x.sh', 'a\\b.md']) expect((await save(p)).statusCode).toBe(400);
    expect((await save('README.md', '  ')).statusCode).toBe(400);
    expect((await save('README.md')).json()).toEqual({ committed: true });
    expect(git.files[0]!.text).toBe('# Oi\n');
    expect((await app.inject({ url: '/api/docs' })).json()).toMatchObject({ branch: 'main', pages: [{ path: 'README.md' }] });
  });
});
