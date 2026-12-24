import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { State } from '@cleandeski/shared';

/** Guarda o estado num arquivo JSON. Simples de inspecionar e de apagar para recomeçar. */
export class StateStore {
  private state: State;
  constructor(private file: string | null, initial: State) {
    this.state = initial;
    if (file && existsSync(file)) {
      const parsed = State.safeParse(JSON.parse(readFileSync(file, 'utf8')));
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
