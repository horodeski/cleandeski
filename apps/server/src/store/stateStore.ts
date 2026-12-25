import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { STATE_VERSION, State } from '@cleandeski/shared';

type Saved = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Leva um estado salvo por uma versão antiga ao formato de hoje, antes de validar: um papel que não existe mais seria recusado. */
function migrate(s: Saved): Saved {
  const from = s.version ?? 1;
  // Até a 1, Refinar era a porta 1 e Priorizar, a 2. O diário guarda o número da porta.
  if (from < 2) s = { ...s, decisions: s.decisions.map((d: Saved) => ({ ...d, door: d.door === 1 ? 2 : d.door === 2 ? 1 : d.door })) };
  // Até a 2, um papel à parte (sm) ordenava o backlog. O que ele fez conta como do PO.
  if (from < 3) {
    const { sm: _, ...roles } = s.settings.roles;
    s = { ...s, settings: { ...s.settings, roles }, usage: (s.usage ?? []).map((u: Saved) => (u.role === 'sm' ? { ...u, role: 'po' } : u)) };
  }
  // Até a 3, eram 4 portas: priorizar, refinar, plano e prévia. As duas primeiras viraram o Backlog.
  if (from < 4) s = { ...s, decisions: s.decisions.map((d: Saved) => ({ ...d, door: d.door === null ? null : Math.max(1, d.door - 1) })) };
  return { ...s, version: Math.max(from, STATE_VERSION) };
}

/** Guarda o estado num arquivo JSON. Simples de inspecionar e de apagar para recomeçar. */
export class StateStore {
  private state: State;
  constructor(private file: string | null, initial: State) {
    this.state = initial;
    if (file && existsSync(file)) {
      const parsed = State.safeParse(migrate(JSON.parse(readFileSync(file, 'utf8'))));
      if (parsed.success) this.state = parsed.data;
    }
  }
  get(): State { return this.state; }
  update(fn: (draft: State) => void): State {
    const next = structuredClone(this.state);
    fn(next);
    this.state = next;
    this.persist();
    return next;
  }
  private persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    renameSync(tmp, this.file);
  }
}
