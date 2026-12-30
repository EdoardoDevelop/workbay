// I limiti di utilizzo del piano, come li riferisce il motore dopo ogni risposta.
import type { SessionRateLimit } from 'claude-code'

import type { Limiti } from '../../types'

const NOMI: Record<string, string> = { five_hour: 'Limite di 5 ore', seven_day: 'Settimanale · tutti i modelli', spend_limit: 'Limite di spesa' }
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab']
const two = (n: number) => String(n).padStart(2, '0')

export const leggi = (from: readonly SessionRateLimit[], at: number): Limiti => ({
  at, windows: from.map(one => ({ kind: one.kind, percent: one.percentUsed, resetsAt: one.resetsAt ?? '' })),
})

/** Una riga per finestra. Passata l'ora di azzeramento la percentuale letta prima non vale piu': si riparte da zero. */
export function righe(from: Limiti, now: number): { kind: string; name: string; percent: number; note: string }[] {
  return from.windows.map(one => {
    const name = NOMI[one.kind] ?? one.kind
    const reset = Date.parse(one.resetsAt)
    if (Number.isNaN(reset)) return { kind: one.kind, name, percent: Math.round(one.percent), note: one.percent > 0 ? '' : 'Inizia con il primo messaggio' }
    if (reset <= now) return { kind: one.kind, name, percent: 0, note: 'Inizia con il primo messaggio' }
    const day = new Date(reset)
    const time = `${two(day.getHours())}:${two(day.getMinutes())}`
    const isToday = new Date(now).toDateString() === day.toDateString()
    const isNear = reset - now < 6 * 86_400_000
    return {
      kind: one.kind, name, percent: Math.round(one.percent),
      note: isToday ? `Si azzera alle ${time}` : `Si azzera ${GIORNI[day.getDay()]}${isNear ? '' : ` ${day.getDate()}/${day.getMonth() + 1}`} ${time}`,
    }
  })
}
