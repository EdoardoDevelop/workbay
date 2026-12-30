// «Apri la mappa»: la memoria come dati per la pagina mappa-grande.html, e la pagina con i dati dentro.
import type { ColorMode, Memo } from '../../types'
import { check, findPage, same } from '../memoria'

type Nodo = { id: string; kind: 'page' | 'missing' | 'note'; label: string; date: string; text: string; weight: number; origin?: string }
type Arco = { from: string; to: string; label: string; strength: number }
type Evento = { date: string; lane: 'note' | 'page'; text: string; node: string }
export type Grafo = { nodes: Nodo[]; edges: Arco[]; events: Evento[]; check: string[]; inbox: string[]; folder: string }

const MAX_TEXT = 6000
const DATE = /^(\d{4}-\d\d-\d\d)\b:?\s*/
// L'intestazione tra due righe di tre trattini: qui si legge gia' nel riquadro.
const FRONT = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/
const isDay = (text: string) => (DATE.exec(text)?.[1] ?? '')
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** `texts`: il testo di ogni pagina, nello stesso ordine di `memo.pages`; dove manca resta il riassunto. */
export function grafoDi(memo: Memo, texts: string[]): Grafo {
  const { pages } = memo
  const nodes: Nodo[] = pages.map((page, i) => ({
    id: `p:${i}`, kind: 'page', label: page.title, date: isDay(page.updated),
    text: ((texts[i] ?? '').replace(FRONT, '').trim() || page.summary).trim().slice(0, MAX_TEXT), weight: 0,
    ...(page.kind === 'native' ? { origin: 'in sola lettura' } : {}),
  }))
  const edges = new Map<string, Arco>()
  const link = (from: string, to: string, label: string, strength: number) => {
    const key = from < to ? `${from} ${to}` : `${to} ${from}`
    if (from !== to && (edges.get(key)?.strength ?? 0) < strength) edges.set(key, { from, to, label, strength })
  }
  const missing: Nodo[] = []
  const idOf = (title: string) => {
    const page = findPage(pages, title)
    if (page) return `p:${pages.indexOf(page)}`
    let one = missing.find(node => same(node.label, title))
    if (!one) missing.push(one = { id: `m:${missing.length}`, kind: 'missing', label: title, date: '', text: '', weight: 0 })
    return one.id
  }
  pages.forEach((page, i) => {
    for (const { to, relation, isDeduced } of page.links) link(`p:${i}`, idOf(to), relation, isDeduced ? 2 : 3)
  })
  // Una nota si lega alle pagine che nomina: per intero, o tra doppie quadre.
  const named = pages.flatMap((page, i) => [page.title, ...page.aliases].filter(name => name.length > 2).map(name => ({
    id: `p:${i}`, is: new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'iu'),
  })))
  const notes: Nodo[] = [...memo.notes, ...memo.others].map((note, i) => {
    const text = note.replace(DATE, '')
    const id = `n:${i}`
    for (const hit of text.matchAll(/\[\[([^\]|#]{1,80})[^\]]*\]\]/g)) link(id, idOf(hit[1]!.trim()), '', 3)
    for (const one of named) if (one.is.test(text)) link(id, one.id, '', 2)
    return {
      id, kind: 'note', label: text.length > 60 ? `${text.slice(0, 59)}…` : text, date: isDay(note), text, weight: 0,
      ...(i >= memo.notes.length ? { origin: 'in sola lettura' } : {}),
    }
  })
  const all = [...nodes, ...missing, ...notes]
  const byId = new Map(all.map(node => [node.id, node]))
  for (const edge of edges.values()) for (const id of [edge.from, edge.to]) byId.get(id)!.weight++
  return {
    nodes: all, edges: [...edges.values()],
    events: all.filter(node => node.date !== '').map(node => ({
      date: node.date, lane: node.kind === 'note' ? 'note' : 'page', text: node.kind === 'note' ? node.text : node.label, node: node.id,
    })),
    check: check(memo), inbox: memo.inbox, folder: '',
  }
}

/** La pagina con i dati dentro. Nessun testo della memoria puo' chiudere il blocco dei dati: `<` ci entra solo scritto \u003c. */
export function paginaGrande(template: string, graph: Grafo, scheme: ColorMode) {
  const data = JSON.stringify({ ...graph, scheme }).replace(/[<>&\u2028\u2029]/g, one => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return template.replace('__DATI__', () => data)
}
