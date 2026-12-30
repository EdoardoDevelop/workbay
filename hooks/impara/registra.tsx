// Cio' che si vede della memoria che impara da sola: un avviso breve e i dati per la pagina Memoria.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Impara, Imparata, Memo } from '../../types'
import { loadMemo } from '../memoria'
import { imparate, isAcceso } from './impara'

const learn = atom({ plugin: 'workbay', key: 'learn' } as const, { isOn: true, list: [] } as Impara, { shape: 'learn-1' })
const memo = atom({ plugin: 'workbay', key: 'memo' } as const, null as Memo | null, { shape: 'memo-2' })

export const senzaData = (text: string) => text.replace(/^\d{4}-\d\d-\d\d:\s*/, '')

export async function ricaricaImparate($: EngineInterface) {
  const now: Impara = { isOn: await isAcceso($), list: (await imparate($)).filter(one => !one.isUndone).reverse() }
  await update($, learn, () => now)
}

/** Dopo un salvataggio: un avviso che va via da solo, mai una domanda. */
export async function mostra($: EngineInterface, saved: Imparata[]) {
  const added = saved.filter(one => one.kind !== 'gone').map(one => senzaData(one.text))
  const line = added.length > 0 ? `Ricordato: ${added.join(' · ')}` : 'Memoria: archiviata una nota superata'
  $.ui.toast(line.length > 160 ? `${line.slice(0, 159)}…` : line, { timeoutMs: 6000 })
  if ((await read($, memo)) === null) return
  await ricaricaImparate($)
  const loaded = await loadMemo($, true)
  await update($, memo, () => loaded)
}
