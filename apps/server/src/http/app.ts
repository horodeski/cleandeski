import Fastify, { type FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import { ReviewComment, Settings } from '@cleandeski/shared';
import { Company, Conflict, NotFound } from '../services/company';
import { buildOverview } from '../services/overview';
import type { EventBus } from '../events';

const N = z.object({ n: z.coerce.number().int() });
const Answer = z.object({ qid: z.string(), answer: z.string().min(1) });

export function buildApp(company: Company, bus: EventBus) {
  const app = Fastify({ logger: false });
  app.register(cors, { origin: true });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof NotFound) return reply.code(404).send({ error: err.message });
    if (err instanceof Conflict) return reply.code(409).send({ error: err.message });
    if (err instanceof z.ZodError) return reply.code(400).send({ error: err.issues[0]?.message ?? 'Dados inválidos' });
    return reply.code(500).send({ error: err instanceof Error ? err.message : 'Erro' });
  });

  const ok = (reply: FastifyReply, body: unknown = { ok: true }, code = 200) => reply.code(code).send(body);

  app.get('/api/overview', async () => buildOverview(company.state, company.agentKind));
  app.get('/api/state', async () => company.state);

  app.get('/api/events', (req, reply) => {
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'access-control-allow-origin': '*' });
    reply.raw.write('event: hello\ndata: {}\n\n');
    const off = bus.on(e => reply.raw.write(`event: change\ndata: ${JSON.stringify(e)}\n\n`));
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 20_000);
    req.raw.on('close', () => { off(); clearInterval(ping); });
  });

  app.post('/api/sync', async () => company.sync());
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

  app.post('/api/tasks', async (req, reply) => {
    const b = z.object({ title: z.string().trim().min(3, 'Escreva um título com pelo menos 3 letras.').max(200), body: z.string().trim().max(20_000).default('') }).parse(req.body);
    return ok(reply, await company.createTask(b.title, b.body), 201);
  });

  // porta 1: a ordem
  app.post('/api/backlog/prioritize', async (_req, reply) => { company.prioritize(); return ok(reply, { started: true }, 202); });
  app.post('/api/backlog/suggestion', async (req, reply) => { const b = z.object({ accept: z.boolean(), reason: z.string().optional() }).parse(req.body); company.decideSuggestion(b.accept, b.reason); return ok(reply); });
  app.put('/api/backlog/order', async (req, reply) => { company.reorder(z.object({ order: z.array(z.number().int()) }).parse(req.body).order); return ok(reply); });
  app.post('/api/week', async (req, reply) => { company.setWeek(z.object({ issues: z.array(z.number().int()) }).parse(req.body).issues); return ok(reply, { ok: true }, 202); });

  // porta 1: refinar
  app.post('/api/proposals/:n/answer', async (req, reply) => { const { qid, answer } = Answer.parse(req.body); company.answerProposal(N.parse(req.params).n, qid, answer); return ok(reply); });
  app.post('/api/proposals/:n/accept', async (req, reply) => { await company.acceptProposal(N.parse(req.params).n, z.object({ title: z.string().optional(), criteria: z.array(z.string()).optional() }).parse(req.body ?? {})); return ok(reply); });
  app.post('/api/proposals/:n/return', async (req, reply) => { company.returnToBacklog(N.parse(req.params).n, z.object({ reason: z.string().optional() }).parse(req.body ?? {}).reason); return ok(reply); });

  // porta 2
  app.post('/api/plans/:n/answer', async (req, reply) => { const { qid, answer } = Answer.parse(req.body); company.answerPlan(N.parse(req.params).n, qid, answer); return ok(reply); });
  app.post('/api/plans/:n/approve', async (req, reply) => { company.approvePlan(N.parse(req.params).n); return ok(reply, { ok: true }, 202); });
  app.post('/api/plans/:n/changes', async (req, reply) => { company.requestPlanChanges(N.parse(req.params).n, z.object({ feedback: z.string().min(3) }).parse(req.body).feedback); return ok(reply, { ok: true }, 202); });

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
