// Le spunte degli elenchi di passi: una sola fonte per la chat e per «In sospeso».
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Attesa, Sospesi } from '../../types'

/** Le spunte delle procedure, per procedura: "101" = primo e terzo passo fatti. */
const checks = atom({ plugin: 'workbay', key: 'checks' } as const, {} as Record<string, string>, { shape: 'checks-1' })
const KEPT = 300

async function salvate($: EngineInterface) {
  const stored = await $.store.get('spunte')
  return (stored && typeof stored === 'object' ? stored : {}) as Record<string, string>
}

export async function startSpunte($: EngineInterface) {
  const stored = await salvate($)
  await update($, checks, () => stored)
}

/** Cambia le spunte di una o piu' procedure. */
export async function salvaSpunte($: EngineInterface, change: (stored: Readonly<Record<string, string>>) => Record<string, string>) {
  // Un'altra sessione puo' averne segnate altre: si riparte da cio' che e' salvato.
  const stored = await salvate($)
  const changed = change(stored)
  const rest = Object.entries(stored).filter(([key]) => !(key in changed))
  const all = Object.fromEntries([...rest, ...Object.entries(changed)].slice(-KEPT))
  await update($, checks, () => all)
  await $.store.set('spunte', all)
}

const conFatta = (one: Attesa, isDone: boolean): Attesa => {
  const { isDone: _, ...rest } = one
  return isDone ? { ...rest, isDone: true } : rest
}

/** Le voci come le vede la chat: se l'elenco ha spunte sue, valgono quelle. */
export async function conSpunte($: EngineInterface, list: Sospesi): Promise<Sospesi> {
  const kept = await read($, checks)
  return {
    ...list,
    voci: list.voci.map(one => {
      const marks = one.card ? kept[one.card.key] : undefined
      return one.card && marks?.length === one.card.start.length ? conFatta(one, marks.charAt(one.card.at) === '1') : one
    }),
  }
}

/** Dal pannello alla chat: `voci` sono quelle da segnare, `all` tutte, per non perdere cio' che era gia' fatto. */
export async function segnaInChat($: EngineInterface, voci: readonly Attesa[], all: readonly Attesa[], isDone: boolean) {
  const cards = voci.flatMap(one => (one.card ? [one.card] : []))
  if (cards.length === 0) return
  await salvaSpunte($, stored => {
    const out: Record<string, string> = {}
    for (const { key, at, start } of cards) {
      const old = out[key] ?? stored[key]
      const marks = old?.length === start.length
        ? [...old]
        : [...start].map((mark, i) => (all.some(one => one.isDone && one.card?.key === key && one.card.at === i) ? '1' : mark))
      marks[at] = isDone ? '1' : '0'
      out[key] = marks.join('')
    }
    return out
  })
}
