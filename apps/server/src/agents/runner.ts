import type { z } from 'zod';
import type { RoleId, Usage } from '@cleandeski/shared';

/** O que um trabalho gastou. */
export type Spent = Pick<Usage, 'costUsd' | 'inputTokens' | 'outputTokens'>;

/**
 * read: só lê o código (PO, Scrum, Tech Lead)
 * write: edita arquivos e roda testes numa branch (Dev)
 * test: lê e roda testes, sem editar (QA)
 */
export type AgentMode = 'read' | 'write' | 'test';

export interface AgentRequest<T> {
  role: RoleId;
  mode: AgentMode;
  /** A pasta onde o agente trabalha. Sem ela, é o clone. */
  cwd?: string;
  model: 'big' | 'fast';
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Dados de entrada, para o modo de exemplo montar uma resposta coerente. */
  context: Record<string, unknown>;
  onProgress?: (text: string) => void;
  /** Chamado uma vez, ao terminar, mesmo quando o agente para com erro: o que ele gastou conta igual. */
  onUsage?: (spent: Spent) => void;
}

export interface AgentRunner {
  readonly kind: 'claude' | 'mock';
  run<T>(req: AgentRequest<T>): Promise<T>;
}
