import { query, type CanUseTool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { AgentMode, AgentRequest, AgentRunner } from './runner';

const TOOLS: Record<AgentMode, string[]> = {
  read: ['Read', 'Grep', 'Glob'],
  test: ['Read', 'Grep', 'Glob', 'Bash'],
  write: ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash'],
};

/** Comandos que nunca rodam, em nenhum papel: nada sai do seu computador sem você. */
const BLOCKED = [/\bgit\s+push\b/, /\bgit\s+reset\s+--hard\b/, /\brm\s+-rf?\s+[/~]/, /\bcurl\b|\bwget\b/, /\bnpm\s+publish\b/, /\bgh\s+/];
const TEST_ONLY = [/\b(npm|pnpm|yarn|npx)\s+(run\s+)?(test|vitest|jest|lint|typecheck|tsc)\b/, /\bgit\s+(status|diff|log|show)\b/, /^\s*(ls|cat|pwd)\b/];

export function bashPolicy(mode: AgentMode, command: string): { ok: true } | { ok: false; why: string } {
  if (BLOCKED.some(r => r.test(command))) return { ok: false, why: 'Comando bloqueado pela mini empresa: push, rede e apagar ficam com você.' };
  if (mode === 'test' && !TEST_ONLY.some(r => r.test(command))) return { ok: false, why: 'O QA só roda testes e lê o git.' };
  if (mode === 'read') return { ok: false, why: 'Este papel só lê o código.' };
  return { ok: true };
}

/** Usa o seu Claude, pelo Claude Agent SDK: o mesmo login do Claude Code (assinatura ou chave de API). */
export class ClaudeRunner implements AgentRunner {
  readonly kind = 'claude' as const;
  constructor(private cwd: string, private models: { big: string; fast: string }) {}

  async run<T>(req: AgentRequest<T>): Promise<T> {
    const canUseTool: CanUseTool = async (tool, input) => {
      if (tool === 'Bash') {
        const verdict = bashPolicy(req.mode, String(input.command ?? ''));
        return verdict.ok ? { behavior: 'allow' } : { behavior: 'deny', message: verdict.why };
      }
      if ((tool === 'Edit' || tool === 'Write') && req.mode !== 'write') return { behavior: 'deny', message: 'Este papel não edita arquivos.' };
      return TOOLS[req.mode].includes(tool) ? { behavior: 'allow' } : { behavior: 'deny', message: `${tool} não está liberado para este papel.` };
    };

    const q = query({
      prompt: req.prompt,
      options: {
        cwd: this.cwd,
        model: this.models[req.model],
        systemPrompt: { type: 'preset', preset: 'claude_code', append: req.system },
        allowedTools: req.mode === 'read' ? TOOLS.read : ['Read', 'Grep', 'Glob'],
        permissionMode: 'default',
        canUseTool,
        maxTurns: req.mode === 'write' ? 60 : 25,
        outputFormat: { type: 'json_schema', schema: z.toJSONSchema(req.schema) as Record<string, unknown> },
      },
    });

    for await (const msg of q) {
      if (msg.type === 'assistant') {
        for (const block of msg.message.content) {
          if (block.type === 'tool_use') req.onProgress?.(describeTool(block.name, block.input as Record<string, unknown>));
        }
      }
      if (msg.type === 'result') {
        if (msg.subtype !== 'success') throw new Error(`O ${req.role.toUpperCase()} parou: ${msg.subtype}`);
        const parsed = req.schema.safeParse(msg.structured_output ?? JSON.parse(msg.result));
        if (!parsed.success) throw new Error(`Resposta fora do formato: ${parsed.error.issues[0]?.message ?? 'inválida'}`);
        return parsed.data;
      }
    }
    throw new Error('O agente terminou sem resposta.');
  }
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
