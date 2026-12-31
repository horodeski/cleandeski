import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IMAGE_MAX_BYTES, type NewImage, type TaskImage } from '@cleandeski/shared';

export class BadImage extends Error {}

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const NAME = /^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/;

/** O tipo vem do conteúdo, e não do nome: um SVG ou um HTML com nome de foto não entra. */
function kindOf(b: Buffer): string | undefined {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return 'gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
}

/** As imagens das tarefas: ficam nesta pasta do computador da pessoa e nunca vão para o GitHub. */
export class ImageStore {
  constructor(private dir: string) {}

  /** Confere todas antes de gravar a primeira: ou entram todas, ou nenhuma. */
  save(images: NewImage[]): TaskImage[] {
    const ready = images.map(({ name, data }) => {
      const bytes = Buffer.from(data, 'base64'), kind = kindOf(bytes);
      if (!kind) throw new BadImage(`“${name}” não é uma imagem PNG, JPG, GIF ou WebP.`);
      if (bytes.length > IMAGE_MAX_BYTES) throw new BadImage(`“${name}” passa de ${IMAGE_MAX_BYTES / 1024 / 1024} MB.`);
      return { name, bytes, file: `${randomUUID()}.${kind}` };
    });
    if (ready.length) mkdirSync(this.dir, { recursive: true });
    for (const r of ready) writeFileSync(join(this.dir, r.file), r.bytes, { mode: 0o600 });
    return ready.map(({ name, file }) => ({ name, file }));
  }
  remove(images: TaskImage[]) { for (const i of images) if (NAME.test(i.file)) rmSync(join(this.dir, i.file), { force: true }); }
  /** O caminho no disco. Só para um nome que esta classe criou, e se o arquivo ainda existe. */
  path(file: string): string | undefined {
    const p = NAME.test(file) ? join(this.dir, file) : undefined;
    return p && existsSync(p) ? p : undefined;
  }
  read(file: string) {
    const p = this.path(file);
    return p ? { type: TYPES[file.split('.').pop()!]!, bytes: readFileSync(p) } : undefined;
  }
}
