import type { Issue } from '@cleandeski/shared';

const at = '2026-12-02T12:00:00Z';
const mk = (number: number, title: string, body = '', labels: string[] = []): Issue => ({ number, title, body, labels, state: 'open', url: `https://github.com/horodeski/workspace/issues/${number}`, createdAt: at });

/** Algumas issues reais do horodeski/workspace, para o modo de exemplo. */
export const SAMPLE_ISSUES: Issue[] = [
  mk(33, 'Pomodoro timer integrado', '- Ciclos configuráveis\n- Vincular a uma atividade\n- Contador do dia', ['enhancement']),
  mk(22, 'PUT de anexos falha com muitos dados', 'Com o seed-bulk o upload trava.', ['bug']),
  mk(40, 'Melhorar o campo de hora', 'O campo de hora no formulário de lembrete é ruim de usar.'),
  mk(26, 'Board sem barreira em x:0 y:0', 'Tirar o clamp do drag.', ['bug']),
  mk(32, 'Habit Tracker', '', ['enhancement']),
  mk(23, 'Testes E2E com Playwright', ''),
  mk(35, 'Guias de alinhamento no board', '', ['enhancement']),
  mk(21, 'Lentidão no login', ''),
];
