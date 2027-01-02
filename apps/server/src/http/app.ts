import Fastify, { type FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import { KickoffAccept, KickoffAnswers, IMAGE_MAX_BYTES, IMAGE_MAX_COUNT, NewImage, PlanEdits, ProposalEdits, ReviewComment, Settings, isDocPath } from '@cleandeski/shared';
import { Company, Conflict, NotFound } from '../services/company';
import { buildOverview } from '../services/overview';
import { BadImage } from '../store/imageStore';
import { SetupError, type Setup } from '../services/setup';
import type { HarnessInfo } from '../services/harness';
import type { EventBus } from '../events';

const N = z.object({ n: z.coerce.number().int() });
const Path = z.object({ path: z.string().refine(isDocPath, 'O caminho precisa ser um arquivo .md dentro de docs/.') });
const Answer = z.object({ qid: z.string(), answer: z.string().min(1) });

export function buildApp(company: Company, bus: EventBus, setup?: Setup, info: HarnessInfo = { models: { big: 'claude-opus-5-5', fast: 'claude-sonnet-5-5' } }) {
  const app = Fastify({ logger: false });
  // Só a web local lê a API: outro site aberto no navegador não pode ver o estado nem as imagens.
  app.register(cors, { origin: /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof NotFound) return reply.code(404).send({ error: err.message });
    if (err instanceof Conflict) return reply.code(409).send({ error: err.message });
    if (err instanceof SetupError || err instanceof BadImage) return reply.code(400).send({ error: err.message });
    if (err instanceof z.ZodError) return reply.code(400).send({ error: err.issues[0]?.message ?? 'Dados inválidos' });
    return reply.code(500).send({ error: err instanceof Error ? err.message : 'Erro' });
  });

  const ok = (reply: FastifyReply, body: unknown = { ok: true }, code = 200) => reply.code(code).send(body);

  app.get('/api/overview', async () => buildOverview(company.state, company.agentKind));
  app.get('/api/state', async () => company.state);
  app.get('/api/connection', async () => company.connection());

  app.get('/api/events', (req, reply) => {
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    reply.raw.write('event: hello\ndata: {}\n\n');
    const off = bus.on(e => reply.raw.write(`event: change\ndata: ${JSON.stringify(e)}\n\n`));
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 20_000);
    req.raw.on('close', () => { off(); clearInterval(ping); });
  });

  app.post('/api/sync', async () => company.sync());
  app.get('/api/harness', async () => company.harness(info));

  // A primeira vez: sem token, repositório ou pasta, a web abre nela.
  const Token = z.object({ token: z.string().trim().min(1, 'Cole o token do GitHub.') });
  const Where = z.object({ path: z.string().trim().min(1, 'Escreva o caminho da pasta.'), repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/, 'Escolha um repositório.') });
  app.get('/api/setup', async () => setup?.status() ?? { needed: false, home: '' });
  app.post('/api/setup/claude', async () => setup!.claude());
  app.post('/api/setup/github', async req => setup!.github(Token.parse(req.body).token));
  app.post('/api/setup/pick', async req => setup!.pick(z.object({ start: z.string().default('') }).parse(req.body ?? {}).start));
  app.post('/api/setup/folder', async req => { const b = Where.parse(req.body); return setup!.folder(b.path, b.repo); });
  app.post('/api/setup/finish', async req => { const b = Token.merge(Where).extend({ branch: z.string().default('main') }).parse(req.body); return setup!.finish(b); });
  app.put('/api/settings', async req => {
    const patch = Settings.partial().parse(req.body);
    // O zod preenche os padrões do que não veio. Só o que foi enviado pode mudar.
    const sent = Object.keys(req.body as object);
    return company.updateSettings(Object.fromEntries(Object.entries(patch).filter(([k]) => sent.includes(k))));
  });

  app.post('/api/runs/:n/retry', async (req, reply) => { company.retry(N.parse(req.params).n); return ok(reply, { ok: true }, 202); });

  app.post('/api/issues', async (req, reply) => {
    const b = z.object({ door: z.union([z.literal(1), z.literal(2)]), from: z.number().int(), qid: z.string(), option: z.string(), title: z.string().trim().min(3).max(200) }).parse(req.body);
    return ok(reply, await company.createFollowUp(b.door, b.from, b.qid, b.option, b.title), 201);
  });

  app.get('/api/images/:file', async (req, reply) => {
    const img = company.image(z.object({ file: z.string() }).parse(req.params).file);
    return reply.header('x-content-type-options', 'nosniff').header('cache-control', 'private, max-age=86400').type(img.type).send(img.bytes);
  });

  // Em base64, cada imagem cresce um terço.
  app.post('/api/tasks', { bodyLimit: Math.ceil(IMAGE_MAX_COUNT * IMAGE_MAX_BYTES * 1.4) }, async (req, reply) => {
    const b = z.object({ title: z.string().trim().min(3, 'Escreva um título com pelo menos 3 letras.').max(200), body: z.string().trim().max(20_000).default(''), images: z.array(NewImage).max(IMAGE_MAX_COUNT, `Cabem até ${IMAGE_MAX_COUNT} imagens por tarefa.`).default([]) }).parse(req.body);
    return ok(reply, await company.createTask(b.title, b.body, b.images), 201);
  });

  // um projeto novo: as respostas dela viram uma proposta, e só o aceite cria tarefas
  app.post('/api/kickoff', async (req, reply) => { company.startKickoff(KickoffAnswers.parse(req.body)); return ok(reply, { ok: true }, 202); });
  app.post('/api/kickoff/adjust', async (req, reply) => { const b = KickoffAccept.extend({ feedback: z.string().trim().min(3, 'Escreva o que mudar.').max(4000) }).parse(req.body); const { feedback, ...edits } = b; company.adjustKickoff(feedback, edits); return ok(reply, { ok: true }, 202); });
  app.post('/api/kickoff/retry', async (_req, reply) => { company.retryKickoff(); return ok(reply, { ok: true }, 202); });
  app.post('/api/kickoff/accept', async (req, reply) => ok(reply, await company.acceptKickoff(KickoffAccept.parse(req.body)), 201));

  app.post('/api/tasks/:n/shelve', async (req, reply) => { company.shelve(N.parse(req.params).n); return ok(reply); });
  app.post('/api/tasks/:n/pull', async (req, reply) => { company.pullBack(N.parse(req.params).n); return ok(reply); });

  app.post('/api/tasks/:n/free', async (req, reply) => { company.freeDep(N.parse(req.params).n, z.object({ on: z.number().int() }).parse(req.body).on); return ok(reply); });

  app.post('/api/tasks/refine', async (req, reply) => { company.takeToRefine(z.object({ issues: z.array(z.number().int()).min(1) }).parse(req.body).issues); return ok(reply, { ok: true }, 202); });

  // documentação
  app.get('/api/docs', async () => company.docs());
  app.post('/api/docs/save', async req => { const b = Path.extend({ text: z.string().trim().min(1, 'A página está vazia.').max(200_000).transform(t => `${t}\n`), rev: z.string().optional() }).parse(req.body); return company.saveDoc(b.path, b.text, b.rev); });
  app.post('/api/docs/decide', async req => { const b = Path.extend({ choice: z.enum(['accept', 'reject']) }).parse(req.body); return company.decideDoc(b.path, b.choice); });
  app.post('/api/docs/adjust', async (req, reply) => { const b = Path.extend({ feedback: z.string().trim().min(3, 'Escreva o que precisa mudar.').max(4000) }).parse(req.body); await company.adjustDoc(b.path, b.feedback); return ok(reply, { ok: true }, 202); });
  app.post('/api/docs/review', async (req, reply) => { await company.reviewDoc(Path.parse(req.body).path); return ok(reply, { ok: true }, 202); });
  app.post('/api/docs/create', async (req, reply) => { await company.createDocs(z.object({ items: z.array(z.string()) }).parse(req.body).items); return ok(reply, { ok: true }, 201); });

  // porta 1: refinar
  app.post('/api/week', async (req, reply) => { company.setWeek(z.object({ issues: z.array(z.number().int()) }).parse(req.body).issues); return ok(reply, { ok: true }, 202); });

  app.post('/api/proposals/:n/answer', async (req, reply) => { const { qid, answer } = Answer.parse(req.body); company.answerProposal(N.parse(req.params).n, qid, answer); return ok(reply); });
  app.post('/api/proposals/:n/accept', async (req, reply) => { await company.acceptProposal(N.parse(req.params).n, ProposalEdits.parse(req.body ?? {})); return ok(reply); });
  app.post('/api/proposals/:n/return', async (req, reply) => { company.returnToBacklog(N.parse(req.params).n, z.object({ reason: z.string().optional() }).parse(req.body ?? {}).reason); return ok(reply); });

  // porta 2
  app.post('/api/plans/:n/answer', async (req, reply) => { const { qid, answer } = Answer.parse(req.body); company.answerPlan(N.parse(req.params).n, qid, answer); return ok(reply); });
  app.post('/api/plans/:n/approve', async (req, reply) => { await company.approveEditedPlan(N.parse(req.params).n, PlanEdits.parse(req.body ?? {})); return ok(reply, { ok: true }, 202); });
  app.post('/api/plans/:n/changes', async (req, reply) => { const b = z.object({ feedback: z.string().min(3), edits: PlanEdits.optional() }).parse(req.body); await company.changeEditedPlan(N.parse(req.params).n, b.feedback, b.edits); return ok(reply, { ok: true }, 202); });

  // porta 3
  app.post('/api/reviews/:n/suggestions/:i', async (req, reply) => {
    const { n, i } = z.object({ n: z.coerce.number().int(), i: z.coerce.number().int() }).parse(req.params);
    const b = z.object({ decision: z.enum(['accepted', 'rejected']), reason: z.string().optional() }).parse(req.body);
    company.decideReviewSuggestion(n, i, b.decision, b.reason); return ok(reply);
  });
  app.get('/api/changes/:n', async req => company.changes(N.parse(req.params).n));
  app.post('/api/reviews/:n/comments', async (req, reply) => {
    const b = ReviewComment.omit({ id: true }).extend({ code: z.string().transform(c => c.slice(0, 200)), text: z.string().trim().min(3, 'Escreva o que o Dev deve ajustar.').max(2000) }).parse(req.body);
    return ok(reply, company.addComment(N.parse(req.params).n, b), 201);
  });
  app.delete('/api/reviews/:n/comments/:id', async (req, reply) => { const p = N.extend({ id: z.string() }).parse(req.params); company.removeComment(p.n, p.id); return ok(reply); });
  app.post('/api/reviews/:n/adjust', async (req, reply) => { company.sendAdjustments(N.parse(req.params).n, z.object({ feedback: z.string().trim().min(3).optional() }).parse(req.body ?? {}).feedback); return ok(reply, { ok: true }, 202); });
  app.post('/api/reviews/:n/pr', async req => ({ url: await company.openPR(N.parse(req.params).n) }));

  return app;
}
