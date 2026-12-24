import type { Door, RoleId, RunState, State } from '@cleandeski/shared';
import { plural } from '../../lib/format';

const DOING: Partial<Record<RunState['phase'], string>> = { refine: 'refinando', plan: 'planejando', review: 'revisando' };
export const runLabel = (r: RunState) => (r.status === 'error' ? 'erro' : DOING[r.phase] ?? 'trabalhando');

const list = (ns: number[]) => ns.map(n => `#${n}`).join(', ').replace(/, (?=[^,]*$)/, ' e ');

/** O que cada papel está fazendo, em poucas palavras: trabalhando, parado com erro, esperando você ou livre. */
export function roleNow(role: RoleId, s: State, doors: Door[]): string {
  if (s.settings.roles[role]?.enabled === false) return 'desligado';
  const mine = Object.values(s.runs).filter(r => r.role === role);
  const working = mine.filter(r => r.status === 'working');
  if (working.length) {
    const verb = role === 'dv' ? undefined : DOING[working[0]!.phase];
    return verb ? `${verb} a ${list(working.map(r => r.issue))}` : list(working.map(r => r.issue));
  }
  const failed = mine.filter(r => r.status === 'error');
  if (failed.length) return `erro na ${list(failed.map(r => r.issue))}`;
  const door = doors.find(d => d.role === role && d.count > 0);
  if (!door) return 'livre';
  if (role === 'sm') return `sugeriu ${plural(door.count, 'mudança', 'mudanças')}`;
  const first = door.items[0]?.issue;
  if (!first) return 'esperando você';
  return role === 'po' ? `refinou a #${first}` : `esperando você na #${first}`;
}
