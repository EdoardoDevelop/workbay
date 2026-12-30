// Divide una risposta lunga nei suoi capitoli. Solo calcolo: ogni pezzo resta il Markdown di partenza.
import { dividi } from '../risposte/forma'

export type Capitolo = { title: string; body: string; hint: string; /** Avvisi di rischio: si vedono anche a capitolo chiuso. */ notices: string[] }
export type Diviso = { intro: string; chapters: Capitolo[]; /** Cio' che chiede una risposta: resta sempre in vista. */ tail: string }

const MIN_CHARS = 1200
const MIN_CHAPTERS = 3
const FENCE = /^\s*(`{3,}|~{3,})/

const plain = (text: string) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim()
const titleOf = (line: string): { level: number; title: string } | undefined => {
  const hash = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
  if (hash) return { level: hash[1]!.length, title: plain(hash[2]!) }
  // Una riga tutta in grassetto fa da titolo, se non e' una frase.
  const bold = /^\*\*([^*]{2,80})\*\*:?\s*$/.exec(line)
  return bold && !/[.!?;]$/.test(bold[1]!) ? { level: 7, title: plain(bold[1]!).replace(/:$/, '') } : undefined
}

function hintOf(body: string): string {
  for (const line of body.replace(/```[\s\S]*?(```|$)/g, '').split('\n')) {
    const text = plain(line.replace(/^\s*(?:[>#*+-]+\s+|\d+[.)]\s+)*(?:\[[ xX]\]\s+)?/, ''))
    if (text !== '' && !text.startsWith('|')) return text.length > 90 ? `${text.slice(0, 89).trimEnd()}…` : text
  }
  return body.includes('```') ? 'Codice' : 'Tabella'
}

/** Stacca dal fondo la domanda finale e i pulsanti di scelta. */
function codaOf(body: string): [string, string] {
  let [rest, tail] = [body.trimEnd(), '']
  const pick = /\n?```scelte[ \t]*\n[\s\S]*?\n```$/.exec(rest)
  if (pick) {
    tail = rest.slice(pick.index).trim()
    rest = rest.slice(0, pick.index).trimEnd()
  }
  const at = rest.lastIndexOf('\n\n')
  const last = rest.slice(at < 0 ? 0 : at).trim()
  const isInFence = rest.slice(0, Math.max(at, 0)).split('\n').filter(line => FENCE.test(line)).length % 2 === 1
  if (at >= 0 && !isInFence && /\?["”»*_)]*$/.test(last) && !/^\s*([-*+>|]|\d+[.)])\s?/.test(last)) {
    tail = `${last}${tail === '' ? '' : `\n\n${tail}`}`
    rest = rest.slice(0, at).trimEnd()
  }
  return [rest, tail]
}

/** I capitoli, o undefined quando la risposta e' breve o non ne ha almeno tre. */
export function capitoliOf(text: string): Diviso | undefined {
  if (text.length < MIN_CHARS) return undefined
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const found: { at: number; level: number; title: string }[] = []
  let fence = ''
  lines.forEach((line, at) => {
    const mark = FENCE.exec(line)?.[1]
    if (fence !== '') {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = ''
      return
    }
    if (mark) {
      fence = mark
      return
    }
    const title = titleOf(line)
    if (title) found.push({ at, ...title })
  })
  // Un blocco ancora aperto: la risposta non e' finita.
  if (fence !== '') return undefined
  const level = [1, 2, 3, 4, 5, 6, 7].find(one => found.filter(title => title.level === one).length >= MIN_CHAPTERS)
  if (level === undefined) return undefined
  // Un titolo piu' importante sotto il primo capitolo farebbe confusione: meglio non dividere.
  const marks = found.filter(one => one.level === level)
  if (found.some(one => one.level < level && one.at > marks[0]!.at)) return undefined
  const bodies = marks.map((mark, i) => lines.slice(mark.at + 1, marks[i + 1]?.at ?? lines.length).join('\n').trim())
  const [body, tail] = codaOf(bodies[bodies.length - 1]!)
  bodies[bodies.length - 1] = body
  if (bodies.some(one => one === '')) return undefined
  return {
    intro: lines.slice(0, marks[0]!.at).join('\n').trim(),
    chapters: marks.map((mark, i) => ({
      title: mark.title,
      body: bodies[i]!,
      hint: hintOf(bodies[i]!),
      notices: dividi(bodies[i]!).flatMap(one => (one.kind === 'avviso' && (one.type === 'warn' || one.type === 'danger' || one.type === 'important') ? [one.raw] : [])),
    })),
    tail,
  }
}

/** Un nome breve e stabile per una risposta. */
export function nomeOf(text: string): string {
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0
  return `${hash.toString(36)}${text.length.toString(36)}`
}
