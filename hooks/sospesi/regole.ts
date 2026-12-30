// Riconosce in una risposta cio' che aspetta l'utente. Solo calcolo, sul testo: nessuna chiamata al modello.
import type { Sospesi, Attesa } from '../../types'
import { keyOf } from '../ricche/lib'
import { dividi } from '../risposte/forma'

export type Turno = { id: string; answer: string }

const MAX_TEXT = 200
const PER_REPLY = { passo: 10, via: 1, controllo: 2 }

const cut = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text)
export const plain = (text: string) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim()
const bare = (line: string) => plain(line.replace(/^\s*(?:(?:>|#{1,6}|[-*+]|\d+[.)])\s+)+/, ''))

/** Aspetta un via: «quando me lo dici», «dimmi quando…», «aspetto il tuo sì». */
const VIA = /\b(finch[eé] non (me lo |mi )(dici|dai|confermi)|quando (me lo |mi )(dici|dai|confermi)|dimmi (quando|se|quale)|fammi sapere|aspett[oa] (il )?tuo (via|s[iì]|ok)|serve (il )?tuo (via|s[iì]|ok))/i
/** Da controllare: cio' che la risposta dice di non aver visto o verificato, e cio' che chiede di guardare. */
const CONTROLLO = /\b(non (l['’]ho|li ho|le ho|ho) (ancora |mai |potuto )?(vist|verific|provat|controllat|prova|vede|apert[oaie] (una |delle )?session)|(resta(no)?|è|sono) (ancora )?da (verificare|controllare|provare)|controlla (tu|se|che)|guarda se|prova (tu|ad? )|non (è|sono) (ancora )?(stat[oaie] )?(verificat|provat))/i

export function nomeOf(text: string): string {
  let hash = 5381
  for (const char of text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')) hash = ((hash * 33) ^ char.codePointAt(0)!) >>> 0
  return hash.toString(36)
}

/** La domanda che chiude la risposta. */
export function domandaOf(answer: string): string {
  const rest = answer.replace(/\r\n?/g, '\n').trimEnd().replace(/\n?```scelte[ \t]*\n[\s\S]*?\n```$/, '').trimEnd()
  const last = plain(rest.slice(rest.lastIndexOf('\n') + 1))
  if (!/\?["”»)]*$/.test(last)) return ''
  return cut(last.split(/(?<=[.!])\s+(?=[\p{Lu}«])/u).pop() ?? last)
}

/** Gli elenchi di passi come li disegna la chat, per ritrovarne le spunte. */
function cardsOf(answer: string): Map<string, NonNullable<Attesa['card']>> {
  const out = new Map<string, NonNullable<Attesa['card']>>()
  if (!/\[ \]/.test(answer)) return out
  for (const piece of dividi(answer)) {
    if (piece.kind !== 'procedura') continue
    const key = keyOf(piece.tasks.map(task => task.text).join('\n'))
    const start = piece.tasks.map(task => (task.isDone ? '1' : '0')).join('')
    piece.tasks.forEach((task, at) => out.set(nomeOf(plain(task.text.split('\n')[0]!)), { key, at, start }))
  }
  return out
}

/** Le voci di una risposta. La domanda finale vale solo per l'ultima: il messaggio dopo le ha gia' risposto. */
export function vociOf(turno: Turno, isLast: boolean): Attesa[] {
  const out: Attesa[] = []
  const count = { passo: 0, via: 0, controllo: 0 }
  const cards = cardsOf(turno.answer)
  const add = (kind: 'passo' | 'via' | 'controllo', text: string) => {
    if (text.length < 8 || count[kind] >= PER_REPLY[kind] || out.some(one => one.text === cut(text))) return
    count[kind]++
    const card = kind === 'passo' ? cards.get(nomeOf(text)) : undefined
    out.push({ id: nomeOf(text), reply: turno.id, kind, text: cut(text), at: 0, ...(card && { card }) })
  }
  const question = domandaOf(turno.answer)
  const body = turno.answer.replace(/\r\n?/g, '\n').replace(/```[\s\S]*?(```|$)/g, '')
  for (const line of body.split('\n')) {
    const task = /^\s*[-*+]\s+\[( |x|X)\]\s+(.+)$/.exec(line)
    if (task) {
      if (task[1] === ' ') add('passo', plain(task[2]!))
      continue
    }
    if (/^\s*\|/.test(line)) continue
    for (const phrase of bare(line).split(/(?<=[.!?;])\s+(?=[\p{Lu}«])/u)) {
      if (phrase.endsWith('?')) continue
      if (VIA.test(phrase)) add('via', phrase)
      else if (CONTROLLO.test(phrase)) add('controllo', phrase)
    }
  }
  if (isLast && question !== '') out.push({ id: `d-${turno.id}-${nomeOf(question)}`, reply: turno.id, kind: 'domanda', text: question, at: 0 })
  return out
}

export type Messaggio = { role: 'user' | 'assistant'; text: string; uuid?: string; toolResults?: readonly unknown[] }

/** Le risposte finite: l'ultimo testo prima di ogni messaggio dell'utente. Quelli prima raccontano il lavoro. */
export function turniOf(messages: readonly Messaggio[], isRunning: boolean): { turni: Turno[]; isAnswered: boolean } {
  const turni: Turno[] = []
  let last: Turno | undefined
  for (const one of messages) {
    if (one.role === 'assistant') {
      if (one.text.trim() !== '') last = { id: one.uuid ?? nomeOf(one.text), answer: one.text }
    } else if ((one.toolResults?.length ?? 0) === 0 && one.text.trim() !== '') {
      if (last) turni.push(last)
      last = undefined
    }
  }
  if (last && !isRunning) turni.push(last)
  return { turni, isAnswered: last === undefined || isRunning }
}

/** L'elenco aggiornato: restano le voci gia' note, anche se un riassunto ha tolto la risposta da cui vengono. */
export function unisci(before: Sospesi, turni: readonly Turno[], isAnswered: boolean, now: number): Sospesi {
  const found = turni.flatMap((one, i) => vociOf(one, i === turni.length - 1 && !isAnswered))
  const known = new Map(before.voci.filter(one => one.kind !== 'domanda' || found.some(two => two.id === one.id)).map(one => [one.id, one]))
  for (const one of found) {
    const old = known.get(one.id)
    // Ripetuta piu' avanti: conta la risposta piu' recente, e resta fatta se era fatta.
    known.set(one.id, old ? { ...old, reply: one.reply, ...(one.card && { card: one.card }) } : { ...one, at: now })
  }
  return { voci: [...known.values()].slice(-300), replies: [...new Set([...before.replies, ...turni.map(one => one.id)])].slice(-200) }
}

/** Dopo quante risposte una voce non si mostra piu' tra le attuali. */
const VALE = { domanda: 1, passo: 6, via: 12, controllo: 5 }

const radici = (text: string) => new Set((text.toLowerCase().match(/\p{L}{7,}/gu) ?? []).map(word => word.slice(0, 5)))

/** Attuali, vecchie e fatte. Un elenco di passaggi nuovo prende il posto di quello prima. */
export function dividiVoci({ voci, replies }: Sospesi): { ora: Attesa[]; vecchie: Attesa[]; fatte: Attesa[] } {
  const order = new Map(replies.map((id, i) => [id, replies.length - i]))
  const age = (one: Attesa) => order.get(one.reply) ?? Infinity
  const steps = Math.min(...voci.filter(one => one.kind === 'passo').map(age))
  const isNow = (one: Attesa) => one.kind === 'mia' || (age(one) <= VALE[one.kind] && (one.kind !== 'passo' || age(one) === steps))
  const open = voci.filter(one => !one.isDone)
  // Due attese sulla stessa cosa: resta la piu' recente.
  const waits = open.filter(one => one.kind === 'via' && isNow(one)).sort((a, b) => age(a) - age(b))
  const doppie = new Set(waits.filter((one, i) => waits.slice(0, i).some(two => [...radici(two.text)].some(word => radici(one.text).has(word)))).map(one => one.id))
  const isShown = (one: Attesa) => isNow(one) && !doppie.has(one.id)
  return { ora: open.filter(isShown), vecchie: open.filter(one => !isShown(one)).reverse(), fatte: voci.filter(one => one.isDone).reverse() }
}
