import type { z } from 'zod';
import type { RoleId, Skip, Usage } from '@cleandeski/shared';

/** O que um trabalho gastou. */
export type Spent = Pick<Usage, 'costUsd' | 'inputTokens' | 'outputTokens'>;

/**
 * read: só lê o código (PO, Tech Lead)
 * write: edita arquivos e roda testes numa branch (Dev)
 * test: lê e roda testes, e só escreve testes de navegador em e2e/ (QA)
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
  /** Quanto este trabalho ainda pode gastar, em dólar. Ao passar disso, ele para com OverBudget. */
  budgetUsd?: number;
  /** O que a pessoa tirou deste papel em Time. Só restringe. */
  skip?: Skip[];
  /** Variáveis a mais para os comandos do agente, como o endereço local do site da tarefa (BASE_URL). */
  env?: Record<string, string>;
  onProgress?: (text: string) => void;
  /** Chamado uma vez, ao terminar, mesmo quando o agente para com erro: o que ele gastou conta igual. */
  onUsage?: (spent: Spent) => void;
}

export interface AgentRunner {
  readonly kind: 'claude' | 'mock';
  run<T>(req: AgentRequest<T>): Promise<T>;
  /** O login funciona? Não chama o modelo, então não gasta nada. */
  loggedIn(): Promise<boolean>;
}

/** O trabalho parou porque gastou tudo o que podia. */
export class OverBudget extends Error {}
