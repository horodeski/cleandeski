import { EventEmitter } from 'node:events';

export type ChangeEvent = { topic: 'state'; reason: string; issue?: number };

/** Avisa a interface que algo mudou. A web só refaz as consultas. */
export class EventBus {
  private emitter = new EventEmitter();
  constructor() { this.emitter.setMaxListeners(50); }
  emit(e: ChangeEvent) { this.emitter.emit('change', e); }
  on(fn: (e: ChangeEvent) => void) { this.emitter.on('change', fn); return () => this.emitter.off('change', fn); }
}
