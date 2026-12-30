// Il pannello che si apre da solo a ogni sessione, una volta sola: chi lo chiude non se lo ritrova davanti.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

const openOn = atom({ plugin: 'workbay', key: 'openOn' } as const, true)
// Nello stato e non nel modulo: un ricaricamento non deve riaprirlo.
const autoOpened = atom({ plugin: 'workbay', key: 'autoOpened' } as const, false)

export async function startAvvio($: EngineInterface) {
  const stored = await $.store.get('openOn')
  await update($, openOn, () => stored !== false)
}

export async function accendiAvvio($: EngineInterface, value: boolean) {
  await update($, openOn, () => value)
  await $.store.set('openOn', value)
}

/** Vero una volta per sessione, se l'interruttore e' acceso e la finestra dell'app e' collegata. */
export async function deveAprirsi($: EngineInterface): Promise<boolean> {
  if (!(await read($, openOn)) || (await read($, autoOpened))) return false
  if (!(await $.session.surfaces()).includes('desktop')) return false
  await update($, autoOpened, () => true)
  return true
}
