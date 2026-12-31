import type { Decision, Delivery, State } from '@cleandeski/shared';
import { plural } from './format';
import { money } from './usage';

/** O do meio: uma tarefa que ficou parada um mês não estraga o número. */
export function median(list: number[]) {
  if (!list.length) return undefined;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** "8 min", "1 h 20", "2 dias e 3 h". */
export function duration(ms: number) {
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'menos de 1 min';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
  const h = Math.round(m / 60), rest = h % 24;
  return `${plural(Math.floor(h / 24), 'dia', 'dias')}${rest ? ` e ${rest} h` : ''}`;
}

const sum = (list: number[]) => list.reduce((a, n) => a + n, 0);
/** As respostas às perguntas dos agentes: só elas têm uma recomendação para seguir ou não. */
const answers = (list: Decision[]) => list.filter(d => d.outcome === 'followed' || d.outcome === 'different');

/** Os números das tarefas que viraram PR. O que não foi contado fica vazio, e não zero. */
export function numbers(s: Pick<State, 'deliveries' | 'decisions'>) {
  const list = s.deliveries, timed = list.flatMap(d => d.time ?? []), code = list.flatMap(d => d.code ?? []);
  const redos = list.flatMap(d => d.redos ?? []), asked = answers(s.decisions);
  return {
    count: list.length,
    timed: timed.length,
    agentsMs: median(timed.map(t => t.agentsMs)),
    waitingMs: median(timed.map(t => t.waitingMs)),
    costEach: list.length ? sum(list.map(d => d.costUsd)) / list.length : undefined,
    counted: redos.length,
    firstTry: redos.filter(n => n === 0).length,
    code: code.length ? { files: sum(code.map(c => c.files)), additions: sum(code.map(c => c.additions)), deletions: sum(code.map(c => c.deletions)) } : undefined,
    decisions: s.decisions.filter(d => d.door !== null).length,
    answers: asked.length,
    own: asked.filter(d => d.outcome === 'different').length,
  };
}

export const integer = (n: number) => n.toLocaleString('pt-BR');
export const redosText = (d: Delivery) => (d.redos === undefined ? '—' : d.redos ? plural(d.redos, 'ajuste', 'ajustes') : 'de primeira');

/** O resumo para colar num post. Sem o nome do projeto nem das tarefas. */
export function summary(s: Pick<State, 'deliveries' | 'decisions'>) {
  const n = numbers(s);
  return [
    'Meu projeto com o cleandeski, em números:',
    '',
    `• ${plural(n.count, 'tarefa virou PR', 'tarefas viraram PR')}`,
    n.agentsMs !== undefined && `• ${duration(n.agentsMs)} de trabalho dos agentes por tarefa (mediana)`,
    n.costEach !== undefined && n.costEach > 0 && `• ${money(n.costEach)} de IA por tarefa, em média (estimativa pelo preço da API)`,
    n.counted > 0 && `• ${n.firstTry} de ${n.counted} sem nenhum pedido de ajuste`,
    n.code && `• ${integer(n.code.additions)} linhas novas e ${integer(n.code.deletions)} removidas`,
    n.decisions > 0 && `• ${plural(n.decisions, 'decisão minha', 'decisões minhas')} no caminho`,
  ].filter(x => x !== false && x !== undefined).join('\n');
}
