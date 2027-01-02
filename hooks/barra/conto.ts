// Il conto di una risposta: tappe, passaggi, file ed errori. Solo calcolo.
import type { Barra, FileCambiato, Voce } from '../../types'
import { azioneOf } from '../passaggi/passi'

export const VUOTA: Barra = { phase: 'off', seconds: 0, plan: [], steps: [], files: [], errors: [], end: 'answer', isOpen: false }

type Dati = Record<string, unknown>

/** Strumenti con cui Claude tiene in ordine il lavoro: non sono lavoro da contare. */
const SERVIZIO = /^(ToolSearch|TodoWrite|Task(Create|Update|List|Get)|mcp__ccd_turn__.+|mcp__ccd_session__mark_chapter|MarkChapter)$/
export const isServizio = (tool: string) => SERVIZIO.test(tool)

const cut = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** Che cosa sta facendo, in prima persona. */
export function fraseOf(tool: string, input: Dati): string {
  if (tool === 'AskUserQuestion' || tool === 'ExitPlanMode') return 'Aspetto la tua risposta'
  if (tool === 'Agent') return cut(`Ho affidato un pezzo a un sottoagente: ${String(input.description ?? '')}`)
  const known = azioneOf(tool, { ...input, run_in_background: undefined })
  if (known) return cut(`${known.now}${known.what === '' ? '' : `: ${known.what}`}`)
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  return mcp ? cut(`Uso ${mcp[1]!.replace(/[_-]+/g, ' ').trim()}: ${mcp[2]!.replace(/_/g, ' ')}`) : `Uso ${tool}`
}

const PHASE: Record<string, Voce['phase']> = { completed: 'ok', in_progress: 'run', pending: 'todo' }

/** Le tappe dopo una chiamata che le scrive o le fa avanzare; le stesse se la chiamata non c'entra. */
export function pianoOf(plan: Voce[], tool: string, input: Dati): Voce[] {
  const items = tool === 'TodoWrite' ? input.todos : tool === 'mcp__ccd_turn__update_plan' ? input.items : undefined
  if (Array.isArray(items)) {
    return items.slice(0, 20).map((one: Dati) => ({ text: cut(String(one.content ?? '')), phase: PHASE[String(one.status)] ?? 'todo' }))
  }
  // La chiusura spunta la tappa in corso, come fa l'app con la sua lista.
  if (tool === 'mcp__ccd_turn__wrap_up') return plan.map((one): Voce => (one.phase === 'run' ? { ...one, phase: 'ok' } : one))
  if (tool !== 'mcp__ccd_turn__update_plan') return plan
  const done = Array.isArray(input.done) ? input.done.map(Number) : []
  let next = plan.map((one, i): Voce => (done.includes(i + 1) ? { ...one, phase: 'ok' } : one))
  if (input.advance === true) {
    next = next.map((one): Voce => (one.phase === 'run' ? { ...one, phase: 'ok' } : one))
    const first = next.findIndex(one => one.phase === 'todo')
    next = next.map((one, i): Voce => (i === first ? { ...one, phase: 'run' } : one))
  }
  const start = Number(input.start)
  if (start > 0) next = next.map((one, i): Voce => (i === start - 1 ? { ...one, phase: 'run' } : one))
  return next
}

export const inizio = (bar: Barra, id: number, tool: string, input: Dati): Barra => ({
  ...bar,
  steps: [...bar.steps, { id, text: fraseOf(tool, input), phase: 'run' as const, isCommand: tool === 'Bash' || tool === 'PowerShell' }],
})

export function fine(bar: Barra, id: number, ok: boolean, error: string, change?: FileCambiato): Barra {
  const step = bar.steps.find(one => one.id === id)
  if (!step) return bar
  const old = change && bar.files.find(one => one.path === change.path)
  return {
    ...bar,
    steps: bar.steps.map(one => (one.id === id ? { ...one, phase: ok ? 'ok' as const : 'bad' as const } : one)),
    files: change
      ? [...bar.files.filter(one => one.path !== change.path), { path: change.path, added: change.added + (old?.added ?? 0), removed: change.removed + (old?.removed ?? 0) }]
      : bar.files,
    errors: ok ? bar.errors : [...bar.errors, { id, text: cut(`${step.text.replace(/^Eseguo: /, '')}${error === '' ? '' : ` — ${error}`}`, 200) }].slice(-6),
  }
}

/** I tentativi non riusciti la cui ripetizione e' andata bene: non sono piu' errori aperti. */
export const ripetuti = (bar: Barra, ids: readonly number[]): Barra => ({
  ...bar,
  steps: bar.steps.map(one => (one.phase === 'bad' && ids.includes(one.id) ? { ...one, phase: 'redo' as const } : one)),
  errors: bar.errors.filter(one => !ids.includes(one.id)),
})

/** Le tacche: le tappe se ci sono, se no i passaggi (gli ultimi 30, e quello che verra'). */
export function tacche(bar: Barra): Voce['phase'][] {
  if (bar.plan.length > 0) return bar.plan.map(one => (bar.phase === 'done' && one.phase === 'run' ? 'todo' : one.phase))
  const steps = bar.steps.slice(-30).map(one => one.phase)
  return bar.phase === 'work' && !steps.includes('run') ? [...steps, 'run'] : steps
}

export function titolo(bar: Barra): string {
  const running = bar.steps.filter(one => one.phase === 'run')
  if (running.length === 0) return 'Penso al prossimo passo'
  return `${running[running.length - 1]!.text}${running.length > 1 ? (running.length === 2 ? ' (e un altro)' : ` (e altri ${running.length - 1})`) : ''}`
}

/** «Tappa 2 di 4: Scrivere il codice»; vuoto senza tappe. */
export function tappa(bar: Barra): string {
  if (bar.plan.length === 0) return ''
  const at = bar.plan.findIndex(one => one.phase === 'run')
  if (at < 0) return `${bar.plan.filter(one => one.phase === 'ok').length} tappe su ${bar.plan.length}`
  return `Tappa ${at + 1} di ${bar.plan.length}: ${bar.plan[at]!.text}`
}

export function durata(seconds: number): string {
  const all = Math.max(0, Math.round(seconds))
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60]
  return h > 0 ? `${h} h ${m} min` : m > 0 ? `${m} min ${s} s` : `${s} s`
}

const FINALE: Record<Barra['end'], string> = { answer: 'Finito in', aborted: 'Interrotto dopo', refusal: 'Fermato dopo', error: 'Fermato da un errore dopo' }
export const finale = (bar: Barra) => `${FINALE[bar.end]} ${durata(bar.seconds)}`

export function conti(bar: Barra) {
  const good = bar.steps.filter(one => one.phase === 'ok')
  const commands = good.filter(one => one.isCommand).length
  return { files: bar.files.length, commands, others: good.length - commands, bad: bar.steps.filter(one => one.phase === 'bad').length, redo: bar.steps.filter(one => one.phase === 'redo').length }
}
