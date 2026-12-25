import type { z } from 'zod';
import type { RoleId } from '@cleandeski/shared';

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
}

export interface AgentRunner {
  readonly kind: 'claude' | 'mock';
  run<T>(req: AgentRequest<T>): Promise<T>;
}
