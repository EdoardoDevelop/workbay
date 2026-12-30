// L'elenco delle domande, messo insieme da cio' che la sessione ha salvato e da cio' che la chat mostra. Solo calcolo.
import type { Riga, Stella } from '../../types'

export type Messaggio = { role: 'user' | 'assistant'; text: string; uuid?: string; toolResults?: readonly unknown[] }
export type Vista = { id: string; text: string; isPersona: boolean }

const MAX_TEXT = 160
export const MAX_STELLA = 4000

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)
const safe = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')

/** La domanda come la si e' scritta: via le note che l'app e il motore aggiungono intorno. */
export function pulisci(raw: string): string {
  let text = safe(raw)
  text = text.replace(/<(system-reminder|local-command-caveat|local-command-stdout|local-command-stderr|command-message|command-args|ide_[a-z_]+)>[\s\S]*?<\/\1>/g, '')
  text = text.replace(/<command-name>\s*([\s\S]*?)\s*<\/command-name>/g, '$1')
  return cut(text.replace(/\s+/g, ' ').trim(), MAX_TEXT)
}

/** Righe che il motore scrive a nome dell'utente: non sono domande. */
const MOTORE = /^(<[a-z][a-z_-]*[ >]|\[Request interrupted|\[Image|This session is being continued|Caveat: |Tool loaded\.?$|Base directory for this skill)/
export const isDomanda = (text: string) => text !== '' && !MOTORE.test(text)

/** La prima frase utile della risposta, senza segni di formattazione. */
export function primaRiga(answer: string): string {
  for (const line of safe(answer).replace(/```[\s\S]*?(```|$)/g, '').split('\n')) {
    const text = line.replace(/^[\s>#*+-]+/, '').replace(/^\d+\.\s+/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim()
    if (text !== '' && !/^\|/.test(text)) return cut(text, 110)
  }
  return ''
}

/** La risposta intera a una domanda: l'ultimo testo prima di quella dopo. Vuota se un riassunto l'ha tolta. */
export function rispostaDi(messages: readonly Messaggio[], row: { id: string; uuid: string }): string {
  let isHere = false
  let answer = ''
  for (const one of messages) {
    if (one.role === 'assistant') {
      if (isHere && one.text.trim() !== '') answer = one.text.trim()
    } else if ((one.toolResults?.length ?? 0) === 0 && isDomanda(pulisci(one.text))) {
      if (isHere) break
      const uuid = one.uuid ?? ''
      isHere = uuid !== '' && (uuid === row.uuid || row.id.includes(uuid))
    }
  }
  return answer
}

/**
 * Le domande in ordine. `before` tiene quelle che un riassunto della conversazione ha tolto dai messaggi salvati,
 * `seen` quelle che la chat ha disegnato; `sent` e' l'ora dell'ultima domanda inviata.
 */
export function domandeOf(messages: readonly Messaggio[], seen: readonly Vista[], before: readonly Riga[], sent?: { text: string; at: number }): Riga[] {
  const used = new Set<string>()
  const others = new Set(seen.filter(one => !one.isPersona).map(one => one.id))
  const vistaOf = (uuid: string, text: string) => {
    const byId = seen.find(one => uuid !== '' && one.id.includes(uuid))
    const found = byId ?? seen.find(one => one.isPersona && !used.has(one.id) && pulisci(one.text) === text)
    if (found) used.add(found.id)
    return found
  }
  const rows: Riga[] = []
  let answer = ''
  const close = () => {
    const last = rows[rows.length - 1]
    if (last && answer !== '') rows[rows.length - 1] = { ...last, answer }
    answer = ''
  }
  for (const one of messages) {
    if (one.role === 'assistant') {
      // L'ultimo testo e' la risposta: quelli prima raccontano il lavoro.
      if (one.text.trim() !== '') answer = primaRiga(one.text) || answer
      continue
    }
    const text = pulisci(one.text)
    if ((one.toolResults?.length ?? 0) > 0 || !isDomanda(text)) continue
    const uuid = one.uuid ?? ''
    const vista = vistaOf(uuid, text)
    if (vista && others.has(vista.id)) continue
    close()
    rows.push({ id: vista?.id ?? uuid, uuid, text, answer: '', at: 0 })
  }
  close()

  const isSame = (a: Riga, b: Riga) => a.id === b.id || (a.uuid !== '' && a.uuid === b.uuid)
  const merged = rows.map(row => {
    const old = before.find(one => isSame(one, row))
    return { ...row, at: old?.at ?? 0, answer: row.answer || (old?.answer ?? '') }
  })
  const kept = before.filter(old => !rows.some(row => isSame(old, row)) && !others.has(old.id))
  const known = new Set([...merged, ...kept].map(one => one.id))
  const older = seen
    .filter(one => one.isPersona && !used.has(one.id) && !known.has(one.id) && isDomanda(pulisci(one.text)))
    .map((one): Riga => ({ id: one.id, uuid: '', text: pulisci(one.text), answer: '', at: 0 }))
  const all = [...older, ...kept, ...merged].slice(-400)
  const last = all[all.length - 1]
  if (sent && last && last.at === 0 && pulisci(sent.text) === last.text) all[all.length - 1] = { ...last, at: sent.at }
  return all
}

export const stessa = (a: Riga[], b: Riga[]) => JSON.stringify(a) === JSON.stringify(b)

export function conStella(stars: readonly Stella[], star: Stella): Stella[] {
  const one = { ...star, text: cut(safe(star.text).trim(), MAX_STELLA) }
  if (one.text === '' || stars.some(old => old.id === one.id && old.text === one.text)) return [...stars]
  return [...stars, one].slice(-60)
}

const two = (value: number) => String(value).padStart(2, '0')
/** «09:12», e il giorno quando non e' oggi; vuoto se l'ora non si conosce. */
export function oraDi(at: number, now: number): string {
  if (at === 0) return ''
  const [then, today] = [new Date(at), new Date(now)]
  const time = `${two(then.getHours())}:${two(then.getMinutes())}`
  return then.toDateString() === today.toDateString() ? time : `${then.getDate()}/${then.getMonth() + 1} ${time}`
}
