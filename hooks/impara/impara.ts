// La memoria che impara da sola: finita una risposta, domanda e risposta vanno
// a un modello leggero, in sottofondo e una alla volta. Cio' che vale si scrive,
// senza chiedere; ogni voce sta in imparato.jsonl e si annulla dalla pagina Memoria.
import type { EngineInterface } from 'claude-code'

import type { Imparata } from '../../types'
import { addNote, appendFact, archiveNote, archivePage, badTitle, edit, findPage, loadMemo, readOr, removeFact, restoreNote, rootOf, same, textOf } from '../memoria'
import {
  daImparare, domandaPulita, isNoto, isPersona, isVietato, maschera, numerate, richiesta, segreti, SISTEMA, vieneDa, vociOf,
} from './regole'

const MODEL = 'haiku'
const MAX_LOG = 200

type Mandata = { text: string; isPerson: boolean }
let sent: Mandata[] = []
let turn: { question: string; isPerson: boolean } | undefined
let queue: Promise<unknown> = Promise.resolve()

/** Da prompt.submit. Un messaggio arrivato a turno aperto entra in quel turno: se non e' di una persona, il turno non insegna. */
export function onMessaggio(text: string, origin: string, isMeta: boolean, isDuring: boolean) {
  const isPerson = isPersona(origin) && !isMeta
  sent = [...sent.slice(-9), { text, isPerson }]
  if (!isDuring || !turn) return
  if (isPerson) turn.question += `\n\n${domandaPulita(text)}`
  else turn.isPerson = false
}

/** Da turn.start: di chi e' il testo con cui il turno comincia. Se non si sa, non si impara. */
export function onTurno(text: string) {
  const from = [...sent].reverse().find(one => one.text.trim() === text.trim())
  turn = { question: domandaPulita(text), isPerson: text.trim() !== '' && from?.isPerson === true }
}

export async function isAcceso($: EngineInterface) {
  return (await $.store.get('learnOn')) !== false
}

/** Da turn.complete, senza aspettarla: la chat non rallenta. */
export function onRisposta($: EngineInterface, answer: string, reason: string, done: (saved: Imparata[]) => Promise<void>) {
  const mine = turn
  turn = undefined
  if (!mine?.isPerson || reason !== 'answer' || !daImparare(mine.question, answer)) return
  queue = queue.then(async () => {
    if (!(await isAcceso($))) return
    const saved = await impara($, mine.question, answer)
    if (saved.length > 0) await done(saved)
  }).catch(error => $.ui.log(`memoria dopo la risposta: non riuscita: ${String(error).slice(0, 200)}`))
}

async function logOf($: EngineInterface) {
  return `${await rootOf($)}/imparato.jsonl`
}
const parse = (text: string) =>
  text.split('\n').flatMap(line => {
    try {
      return line.trim() ? [JSON.parse(line) as Imparata] : []
    } catch {
      return []
    }
  })
const print = (list: Imparata[]) => list.map(one => `${JSON.stringify(one)}\n`).join('')

export async function imparate($: EngineInterface) {
  return parse(await readOr($, await logOf($)))
}

export async function impara($: EngineInterface, question: string, answer: string): Promise<Imparata[]> {
  const before = await loadMemo($, false)
  const secrets = segreti(`${question}\n${answer}`)
  const reply = await $.model.complete({
    model: MODEL,
    system: SISTEMA,
    prompt: richiesta(maschera(question, secrets), maschera(answer, secrets), before.notes, before.pages.map(page => page.title)),
    maxTokens: 1000,
    timeoutMs: 60_000,
  })
  if (!reply.isAnswered) {
    $.ui.log(`memoria dopo la risposta: nessuna risposta (${reply.reason})`)
    return []
  }
  const items = vociOf(reply.text)
  const undone = (await imparate($)).filter(one => one.isUndone).map(one => one.text).join('\n')
  const at = await $.clock.now()
  const saved: Imparata[] = []
  const keep = (one: Omit<Imparata, 'id' | 'at'>) => saved.push({ id: `${at}-${Math.random().toString(36).slice(2, 8)}`, at, ...one })

  // Prima le superate: la versione nuova somiglia alla vecchia e sembrerebbe un doppione.
  for (const item of items) {
    if (item.kind !== 'gone') continue
    const note = numerate(before.notes)[item.n - 1]
    if (note && vieneDa(note, question) && (await archiveNote($, note))) keep({ kind: 'gone', text: note })
  }
  for (const item of items) {
    if (item.kind === 'gone' || isVietato(item.text, secrets) || isNoto(item.text, undone)) continue
    if (item.kind === 'rule') {
      if (!vieneDa(item.text, question)) continue
      const line = await addNote($, item.text, notes => isNoto(item.text, [...notes, ...before.others].join('\n')))
      if (!line.no) keep({ kind: 'rule', text: line.note })
      continue
    }
    const { pages } = await loadMemo($, false)
    const found = findPage(pages, item.page)?.title ?? item.page
    // Una pagina letta da un'altra cartella non si tocca: il fatto va in una pagina di questa con lo stesso titolo.
    const page = pages.find(one => same(one.title, found))?.title ?? found
    if (isNoto(item.text, await textOf($, pages, page))) continue
    if (badTitle(page) || isVietato(page, secrets)) continue
    const line = await appendFact($, page, item.text, text => isNoto(item.text, text))
    if (line) keep({ kind: 'fact', page, text: line.text, isNewPage: line.isNew })
  }
  if (saved.length > 0) await edit($, await logOf($), text => print([...parse(text), ...saved].slice(-MAX_LOG)))
  const use = reply.usage
  $.ui.log(`memoria dopo la risposta: ${saved.length} voci; token ${use.input_tokens + use.cache_read_input_tokens + use.cache_creation_input_tokens} letti, ${use.output_tokens} scritti`)
  return saved
}

/** Toglie una voce imparata: finisce in archivio, e non si impara di nuovo. */
export async function annulla($: EngineInterface, id: string) {
  const one = (await imparate($)).find(voce => voce.id === id && !voce.isUndone)
  if (!one) return
  if (one.kind === 'rule') await archiveNote($, one.text)
  else if (one.kind === 'gone') await restoreNote($, one.text)
  else if (one.page && (await removeFact($, one.page, one.text)) && one.isNewPage) await archivePage($, one.page)
  await edit($, await logOf($), text => print(parse(text).map(voce => (voce.id === id ? { ...voce, isUndone: true } : voce))))
}
