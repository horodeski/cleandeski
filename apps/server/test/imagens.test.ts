import { existsSync, readdirSync, rmSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { IMAGE_MAX_BYTES } from '@cleandeski/shared';
import { buildApp } from '../src/http/app';
import type { AgentRequest } from '../src/agents/runner';
import { answerAll, setup, toPlan } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const png = { name: 'tela.png', data: PNG.toString('base64') };
const dirs: string[] = [];
const start = async () => { const x = await setup(); dirs.push(x.imagesDir); return x; };
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe('imagens da tarefa', () => {
  it('ficam na pasta local, e o GitHub recebe só o texto', async () => {
    const { company, github, imagesDir } = await start();
    const { number } = await company.createTask('Botão torto', 'veja a foto', [png]);
    const [img] = company.state.images[number]!;
    expect(img!.name).toBe('tela.png');
    expect(company.image(img!.file).bytes.equals(PNG)).toBe(true);
    expect(readdirSync(imagesDir)).toEqual([img!.file]);
    expect((await github.listIssues()).find(i => i.number === number)!.body).toBe('veja a foto');
  });

  it('todo agente da tarefa recebe o caminho; as outras tarefas, não', async () => {
    const { company, runner } = await start();
    const seen: Array<{ role: string; prompt: string }> = [], run = runner.run.bind(runner);
    runner.run = (async (r: AgentRequest<unknown>) => { seen.push({ role: r.role, prompt: r.prompt }); return run(r); }) as typeof runner.run;
    const { number } = await company.createTask('Botão torto', '', [png]);
    await toPlan(company, number);
    answerAll(company, 'plan', number);
    await company.approvePlan(number); await company.idle();
    expect(new Set(seen.map(x => x.role))).toEqual(new Set(['po', 'tl', 'dv', 'qa']));
    for (const x of seen) expect(x.prompt, x.role).toContain(company.state.images[number]![0]!.file);
    const other = await company.createTask('Sem foto');
    seen.length = 0;
    company.takeToRefine([other.number]); await company.idle();
    expect(seen[0]!.prompt).not.toContain('Imagens que ela juntou');
  });

  it('se o GitHub falha, as imagens não ficam perdidas na pasta', async () => {
    const { company, github, imagesDir } = await start();
    github.createIssue = async () => { throw new Error('fora do ar'); };
    await expect(company.createTask('Botão torto', '', [png])).rejects.toThrow('fora do ar');
    expect(readdirSync(imagesDir)).toEqual([]);
    expect(company.state.images).toEqual({});
  });

  it('pela API: recusa o que não é imagem e só entrega as que guardou', async () => {
    const { company, bus, imagesDir } = await start();
    const app = buildApp(company, bus), before = company.state.issues.length;
    const post = (images: unknown[]) => app.inject({ method: 'POST', url: '/api/tasks', payload: { title: 'Botão torto', images } });
    const svg = await post([png, { name: 'x.png', data: Buffer.from('<svg onload="alert(1)"/>').toString('base64') }]);
    expect(svg.statusCode).toBe(400);
    expect(svg.json().error).toMatch(/“x.png” não é uma imagem/);
    expect((await post([{ name: 'g.png', data: Buffer.concat([PNG, Buffer.alloc(IMAGE_MAX_BYTES)]).toString('base64') }])).json().error).toMatch(/passa de 5 MB/);
    expect((await post(Array(7).fill(png))).json().error).toMatch(/até 6 imagens/);
    expect(existsSync(imagesDir)).toBe(false);
    expect(company.state.issues).toHaveLength(before);

    const { number } = (await post([png])).json();
    const got = await app.inject(`/api/images/${company.state.images[number]![0]!.file}`);
    expect(got.headers['content-type']).toBe('image/png');
    expect(got.rawPayload.equals(PNG)).toBe(true);
    expect((await app.inject('/api/images/..%2F..%2Fpackage.json')).statusCode).toBe(404);
  });

  it('outro site aberto no navegador não lê a API', async () => {
    const { company, bus } = await start();
    const app = buildApp(company, bus);
    const from = async (origin: string) => (await app.inject({ url: '/api/state', headers: { origin } })).headers['access-control-allow-origin'];
    expect(await from('https://outro.site')).toBeUndefined();
    expect(await from('http://localhost.outro.site')).toBeUndefined();
    expect(await from('http://localhost:5317')).toBe('http://localhost:5317');
  });
});
