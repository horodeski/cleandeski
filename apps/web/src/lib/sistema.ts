/** As notificações do sistema operacional, pelo navegador. */
const supported = () => typeof Notification !== 'undefined';
export const blocked = () => supported() && Notification.permission === 'denied';

/** Pede permissão só na primeira vez. Depois disso, o navegador já sabe a resposta. */
export async function askPermission(): Promise<boolean> {
  if (!supported()) return false;
  if (Notification.permission !== 'default') return Notification.permission === 'granted';
  try { return await Notification.requestPermission() === 'granted'; } catch { return false; }
}

export type Sent = 'sent' | 'blocked' | 'none';
/** A `tag` evita repetir: com duas abas abertas, o mesmo aviso aparece uma vez só. */
export async function sendSystem(p: { title: string; text: string; tag: string; onClick?: () => void }): Promise<Sent> {
  if (!supported()) return 'none';
  if (!await askPermission()) return 'blocked';
  try {
    const n = new Notification(p.title, { body: p.text, tag: `cleandeski:${p.tag}` });
    n.onclick = () => { window.focus(); n.close(); p.onClick?.(); };
    return 'sent';
  } catch { return 'none'; } // o Chrome do Android não deixa abrir por aqui
}
