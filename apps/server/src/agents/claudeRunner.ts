import { isAbsolute, relative, resolve } from 'node:path';
import { query, type CanUseTool, type HookCallback, type SDKPartialAssistantMessage, type SDKResultMessage } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { PO_WRITING, type Skip } from '@cleandeski/shared';
import { OverBudget, type AgentMode, type AgentRequest, type AgentRunner, type Spent } from './runner';

export const TOOLS: Record<AgentMode, string[]> = {
  read: ['Read', 'Grep', 'Glob'],
  test: ['Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write'],
  write: ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash'],
};

/** Comandos que nunca rodam, em nenhum papel: nada sai do seu computador sem você. */
/** Os comandos que ninguém roda, em palavras, para a tela Harness. O teste confere que cada um bate com BLOCKED. */
export const BLOCKED_LABELS = ['git push', 'git reset --hard', 'rm -rf / ou ~', 'curl', 'wget', 'npm publish', 'gh', 'playwright install'];
const BLOCKED = [/\bgit\s+push\b/, /\bgit\s+reset\s+--hard\b/, /\brm\s+-rf?\s+[/~]/, /\bcurl\b|\bwget\b/, /\bnpm\s+publish\b/, /\bgh\s+/, /\bplaywright\s+install\b/];
const TEST_ONLY = [/\b(npm|pnpm|yarn|npx)\s+(run\s+)?(test|vitest|jest|lint|typecheck|tsc)\b/, /\bgit\s+(status|diff|log|show)\b/, /^\s*(ls|cat|pwd)\b/, /^\s*npx\s+playwright\s+test\b/];

const RUNS_TESTS = TEST_ONLY[0]!, READS_GIT = TEST_ONLY[1]!, BROWSER = TEST_ONLY[3]!;
const COMMITS = /^\s*git\s+(add|commit|status|diff)\b/;

/** As regras do papel vêm primeiro. O que a pessoa tirou em Time só acrescenta recusas: nunca libera nada. */
export function bashPolicy(mode: AgentMode, command: string, skip: Skip[] = []): { ok: true } | { ok: false; why: string } {
  if (BLOCKED.some(r => r.test(command))) return { ok: false, why: 'Comando bloqueado pelo cleandeski: push, rede e apagar ficam com você.' };
  if (mode === 'test' && !TEST_ONLY.some(r => r.test(command))) return { ok: false, why: 'O QA só roda testes e lê o git.' };
  if (mode === 'read') return { ok: false, why: 'Este papel só lê o código.' };
  if (mode === 'test' && skip.includes('tests') && RUNS_TESTS.test(command)) return { ok: false, why: 'Você tirou o rodar testes do QA em Time.' };
  if (mode === 'test' && skip.includes('git') && READS_GIT.test(command)) return { ok: false, why: 'Você tirou o consultar o git do QA em Time.' };
  if (mode === 'test' && skip.includes('e2e') && BROWSER.test(command)) return { ok: false, why: 'Você tirou o testar no navegador do QA em Time.' };
  if (mode === 'write' && skip.includes('commands') && !COMMITS.test(command)) return { ok: false, why: 'Você tirou o rodar comandos do Dev em Time. Ele só faz commit.' };
  return { ok: true };
}

/** A ferramenta que o Claude Code usa para devolver a resposta no formato pedido. */
const ANSWER = 'StructuredOutput';

const inside = (dir: string, file: string) => { const r = relative(dir, resolve(dir, file)); return r !== '' && !/^\.\.(\/|$)/.test(r) && !isAbsolute(r); };

/** O que cada papel pode usar. Vale para qualquer ferramenta, inclusive as de conectores. */
export function toolPolicy(mode: AgentMode, tool: string, input: Record<string, unknown>, cwd = process.cwd(), skip: Skip[] = []): { ok: true } | { ok: false; why: string } {
  if (tool === ANSWER) return { ok: true };
  if (tool === 'Bash') return bashPolicy(mode, String(input.command ?? ''), skip);
  if ((tool === 'Grep' || tool === 'Glob') && skip.includes('search') && TOOLS[mode].includes(tool)) return { ok: false, why: 'Você tirou o procurar deste papel em Time.' };
  // Cada issue tem a sua pasta: ninguém edita o seu clone nem a pasta de outra issue.
  if ((tool === 'Edit' || tool === 'Write') && !inside(cwd, String(input.file_path ?? ''))) return { ok: false, why: 'Só dá para editar dentro da pasta desta issue.' };
  // O QA só escreve os testes de navegador, na pasta e2e/ da tarefa. O código é do Dev.
  if ((tool === 'Edit' || tool === 'Write') && mode === 'test' && (skip.includes('e2e') || !inside(resolve(cwd, 'e2e'), String(input.file_path ?? '')))) return { ok: false, why: skip.includes('e2e') ? 'Você tirou o testar no navegador do QA em Time.' : 'O QA só escreve testes, na pasta e2e/.' };
  return TOOLS[mode].includes(tool) ? { ok: true } : { ok: false, why: `${tool} não está liberado para este papel.` };
}

/** O formato da resposta. O Claude Code só valida o draft-07 e recusa o 2020-12, que é o padrão do zod. */
export function outputSchema(schema: z.ZodType): Record<string, unknown> {
  return z.toJSONSchema(schema, { target: 'draft-7' }) as Record<string, unknown>;
}

export function explainFailure(text: string): string {
  if (/authenticat|oauth|not logged in|\/login|invalid api key/i.test(text)) return 'O seu login do Claude expirou. Rode "claude auth login" no terminal e tente de novo.';
  return `O Claude não respondeu: ${text}`;
}

/** Usa o seu Claude, pelo Claude Agent SDK: o mesmo login do Claude Code (assinatura ou chave de API). */
export class ClaudeRunner implements AgentRunner {
  readonly kind = 'claude' as const;
  constructor(private cwd: string, private models: { big: string; fast: string }) {}

  /** Abre o Claude Code sem mandar nenhuma mensagem, só para ler a conta. */
  async loggedIn() {
    let close = () => {};
    const silent = (async function* (): AsyncGenerator<never> { await new Promise<void>(r => { close = r; }); })();
    const q = query({ prompt: silent, options: { cwd: this.cwd, tools: [], settingSources: [] } });
    const late = new Promise<never>((_, no) => { setTimeout(() => no(new Error('O Claude Code não respondeu.')), 15_000).unref(); });
    try {
      const a = await Promise.race([q.accountInfo(), late]);
      const has = (v?: string) => Boolean(v) && v !== 'none';
      return Boolean(a.email) || has(a.tokenSource) || has(a.apiKeySource) || (a.apiProvider !== undefined && a.apiProvider !== 'firstParty');
    } catch { return false; } finally { close(); q.close(); }
  }

  async run<T>(req: AgentRequest<T>): Promise<T> {
    const cwd = req.cwd ?? this.cwd;
    const canUseTool: CanUseTool = async (tool, input) => {
      const verdict = toolPolicy(req.mode, tool, input, cwd, req.skip);
      return verdict.ok ? { behavior: 'allow' } : { behavior: 'deny', message: verdict.why };
    };
    // O Claude Code libera sozinho comandos de leitura e o que estiver nas suas permissões, sem chamar canUseTool.
    // O hook roda antes de toda ferramenta: é ele que garante a regra do papel.
    const guard: HookCallback = async input => {
      if (input.hook_event_name !== 'PreToolUse') return {};
      const verdict = toolPolicy(req.mode, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, cwd, req.skip);
      return verdict.ok ? {} : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: verdict.why } };
    };

    const q = query({
      prompt: req.prompt,
      options: {
        cwd,
        model: this.models[req.model],
        systemPrompt: { type: 'preset', preset: 'claude_code', append: req.system },
        tools: TOOLS[req.mode].filter(t => !(req.skip?.includes('search') && (t === 'Grep' || t === 'Glob')) && !(req.mode === 'test' && req.skip?.includes('e2e') && (t === 'Edit' || t === 'Write'))),
        ...(req.env && { env: { ...process.env, ...req.env } }),
        allowedTools: (req.mode === 'read' ? TOOLS.read : ['Read', 'Grep', 'Glob']).filter(t => !(req.skip?.includes('search') && (t === 'Grep' || t === 'Glob'))),
        permissionMode: 'default',
        canUseTool,
        hooks: { PreToolUse: [{ hooks: [guard] }] },
        maxBudgetUsd: req.budgetUsd,
        maxTurns: req.mode === 'write' ? 60 : 25,
        // Só o PO: a tela dele mostra quando a leitura acaba e a escrita começa.
        includePartialMessages: req.role === 'po',
        outputFormat: { type: 'json_schema', schema: outputSchema(req.schema) },
      },
    });

    let writing = false;
    for await (const msg of q) {
      if (!writing && msg.type === 'stream_event' && startsAnswer(msg.event)) { writing = true; req.onProgress?.(PO_WRITING); }
      if (msg.type === 'assistant') {
        for (const block of msg.message.content) {
          if (block.type === 'tool_use' && block.name !== ANSWER) req.onProgress?.(describeTool(block.name, block.input as Record<string, unknown>));
        }
      }
      if (msg.type === 'result') {
        req.onUsage?.(spentOf(msg)); // antes dos erros: um trabalho que falhou também gastou
        if (msg.subtype === 'error_max_budget_usd') throw new OverBudget();
        if (msg.subtype !== 'success') throw new Error(`O ${req.role.toUpperCase()} parou: ${msg.subtype}`);
        // Falhas de login ou de limite chegam como "success", com is_error e o motivo em texto.
        if (msg.is_error) throw new Error(explainFailure(msg.result));
        const parsed = req.schema.safeParse(msg.structured_output ?? JSON.parse(msg.result));
        if (!parsed.success) throw new Error(`Resposta fora do formato: ${parsed.error.issues[0]?.message ?? 'inválida'}`);
        return parsed.data;
      }
    }
    throw new Error('O agente terminou sem resposta.');
  }
}

/** A resposta começou a ser escrita. O aviso completo só chega quando ela termina. */
export function startsAnswer(event: SDKPartialAssistantMessage['event']): boolean {
  return event.type === 'content_block_start' && event.content_block.type === 'tool_use' && event.content_block.name === ANSWER;
}

/** Soma todos os modelos da chamada. O modelUsage inclui o que o Claude Code usou por dentro. */
export function spentOf(msg: Pick<SDKResultMessage, 'total_cost_usd' | 'modelUsage'>): Spent {
  const models = Object.values(msg.modelUsage);
  return {
    costUsd: msg.total_cost_usd,
    inputTokens: models.reduce((a, m) => a + m.inputTokens + m.cacheReadInputTokens + m.cacheCreationInputTokens, 0),
    outputTokens: models.reduce((a, m) => a + m.outputTokens, 0),
  };
}

export function describeTool(name: string, input: Record<string, unknown>): string {
  const file = String(input.file_path ?? input.path ?? input.pattern ?? '').replace(/^.*\/(?=[^/]+\/[^/]+$)/, '');
  switch (name) {
    case 'Read': return `Leu ${file}`;
    case 'Grep': case 'Glob': return `Procurou ${file}`;
    case 'Edit': case 'Write': return `Editou ${file}`;
    case 'Bash': return `Rodou ${String(input.command ?? '').slice(0, 80)}`;
    default: return name;
  }
}
