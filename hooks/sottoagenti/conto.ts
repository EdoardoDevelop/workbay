// I sottoagenti: chi lavora, su cosa, da quanto. Solo calcolo.
import type { AgentInfo } from 'claude-code'

import type { Sottoagente, StatoSottoagente } from '../../types'
import { azioneOf } from '../passaggi/passi'

const MAX = 40
const MAX_ANSWER = 3000
const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)
const line = (text: string, max: number) => cut(clean(text).replace(/\s+/g, ' ').trim(), max)

export const isAttivo = (one: Sottoagente) => one.state === 'lavora' || one.state === 'attende'

export const nuovo = (id: string, text: string, type: string, since: number): Sottoagente => ({
  id, text: line(text, 120) || 'Compito senza nome', type, model: '', effort: '', state: 'lavora', since, worked: 0,
  doing: '', steps: 0, bad: 0, tokens: 0, max: 0, parent: '', answer: '', isListed: false,
})

const change = (crew: Sottoagente[], id: string, edit: (one: Sottoagente) => Sottoagente) => crew.map(one => (one.id === id ? edit(one) : one))

/** Parte, o riparte se c'era gia': il tempo gia' lavorato resta. */
export function parte(crew: Sottoagente[], id: string, now: number, from?: Pick<Sottoagente, 'text' | 'type' | 'model' | 'parent'>): Sottoagente[] {
  const old = crew.find(one => one.id === id)
  if (old) return isAttivo(old) ? crew : change(crew, id, one => ({ ...one, state: 'lavora', since: now, doing: '', answer: '' }))
  if (!from) return crew
  const all = [...crew, { ...nuovo(id, from.text, from.type, now), model: from.model, parent: from.parent }]
  // Oltre il limite escono i piu' vecchi, ma mai chi sta lavorando.
  const extra = all.length - MAX
  const out = new Set(all.filter(one => !isAttivo(one)).slice(0, Math.max(0, extra)).map(one => one.id))
  return all.filter(one => !out.has(one.id))
}

/** Gli strumenti di servizio non sono lavoro da raccontare. */
const SERVIZIO = /^(ToolSearch|TodoWrite|SubagentHandback|Task(Create|Update|List|Get)|mcp__ccd_turn__.+)$/

export function fraseOf(tool: string, input: Record<string, unknown>): string {
  if (tool === 'Agent') return line(`Affida un pezzo: ${String(input.description ?? '')}`, 110)
  const command = typeof input.command === 'string' ? input.command : ''
  if (command !== '' && !input.description) return comandoOf(command)
  if (tool === 'Grep' || tool === 'Glob') {
    const words = String(input.pattern ?? '')
    const where = String(input.path ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? ''
    // Un'espressione di ricerca non dice nulla a chi legge: meglio dove sta cercando.
    return /^[\p{L}\p{N} _.,:-]{1,40}$/u.test(words) ? `Cerca: ${words}` : line(`Cerca nei file${where === '' ? '' : `: ${where}`}`, 110)
  }
  const known = azioneOf(tool, { ...input, run_in_background: undefined })
  // «Leggo» detto da un altro: «Legge».
  if (known) return line(`${TERZA[known.now] ?? known.now}${known.what === '' ? '' : `: ${known.what}`}`, 110)
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  return mcp ? line(`Usa ${mcp[1]!.replace(/[_-]+/g, ' ').trim()}: ${mcp[2]!.replace(/_/g, ' ')}`, 110) : `Usa ${tool}`
}
/** Un comando senza descrizione: che tipo di lavoro e', non il testo tecnico. */
function comandoOf(command: string): string {
  const first = command.split(/&&|\|\||[;|\n]/).map(one => one.trim()).find(one => one !== '' && !/^(cd|Set-Location|export|set)\b|^\$?\w+\s*=/i.test(one)) ?? ''
  const name = (/^&?\s*["']?([^\s"']+)/.exec(first)?.[1] ?? '').split(/[\\/]/).pop() ?? ''
  if (/^(cat|head|tail|less|wc|Get-Content)$/i.test(name) || (name === 'sed' && /\s-n\b/.test(first))) return 'Legge dei file'
  if (/^(grep|rg|find|ls|dir|tree|Get-ChildItem|Select-String)$/i.test(name)) return 'Cerca nei file'
  return name === '' ? 'Esegue un comando' : line(`Esegue un comando: ${name}`, 60)
}
const TERZA: Record<string, string> = {
  Leggo: 'Legge', Modifico: 'Modifica', Scrivo: 'Scrive', Eseguo: 'Esegue', Cerco: 'Cerca', 'Cerco sul web': 'Cerca sul web', Apro: 'Apre', 'Uso l’abilità': 'Usa l’abilità',
  'Cerco nella memoria': 'Cerca nella memoria', 'Leggo la memoria': 'Legge la memoria', 'Scrivo nella memoria': 'Scrive nella memoria',
  'Annoto nella memoria': 'Annota nella memoria', 'Archivio dalla memoria': 'Archivia dalla memoria', 'Controllo la memoria': 'Controlla la memoria',
}

export const passo = (crew: Sottoagente[], id: string, tool: string, input: Record<string, unknown>) =>
  SERVIZIO.test(tool) ? crew : change(crew, id, one => ({ ...one, doing: fraseOf(tool, input), steps: one.steps + 1 }))

export const esito = (crew: Sottoagente[], id: string, tool: string, ok: boolean) =>
  ok || SERVIZIO.test(tool) ? crew : change(crew, id, one => ({ ...one, bad: one.bad + 1 }))

export const chiude = (crew: Sottoagente[], id: string, reason: string, answer: string, ms: number) => change(crew, id, one => ({
  ...one, state: reason === 'answer' ? 'finito' : reason === 'aborted' ? 'fermato' : 'errore',
  // Se l'elenco l'ha chiuso per primo, il tempo di questo giro c'e' gia'.
  worked: isAttivo(one) ? one.worked + Math.max(0, ms) : one.worked, doing: '', answer: cut(clean(answer).trim(), MAX_ANSWER),
}))

const STATO: Record<AgentInfo['status'], StatoSottoagente> = { pending: 'lavora', running: 'lavora', waiting: 'attende', idle: 'attende', completed: 'finito', failed: 'errore', killed: 'fermato' }

/** Mette insieme quello che si sapeva e quello che l'app dice adesso. */
export function unisci(crew: Sottoagente[], list: readonly AgentInfo[], now: number): Sottoagente[] {
  let next = crew
  for (const info of list) {
    const said = STATO[info.status]
    if (!next.some(one => one.id === info.id)) {
      // L'app tiene in elenco anche chi ha finito da un pezzo: chi e' stato tolto da qui non torna.
      if (said !== 'lavora' && said !== 'attende') continue
      next = parte(next, info.id, info.startTime, { text: info.description, type: info.type, model: '', parent: info.parentId ?? '' })
    }
    next = change(next, info.id, one => {
      // Chi ha finito riparte solo quando l'app annuncia un giro nuovo: l'elenco puo' essere indietro.
      const state = isAttivo(one) ? said : one.state
      const ended = isAttivo(one) && said !== 'lavora' && said !== 'attende'
      return {
        ...one, state, isListed: true,
        worked: ended ? one.worked + Math.max(0, now - one.since) : one.worked,
        doing: ended ? '' : one.doing,
        model: info.model ?? one.model,
        effort: String(info.lastRequest?.effort ?? info.effort ?? one.effort),
        tokens: info.tokenCount || one.tokens, max: info.contextWindowSize ?? one.max, parent: info.parentId ?? one.parent,
      }
    })
  }
  // Uscito dall'elenco senza annunciare la fine: non e' piu' al lavoro.
  const ids = new Set(list.map(one => one.id))
  return next.map(one => (isAttivo(one) && one.isListed && !ids.has(one.id) ? { ...one, state: 'fermato', doing: '', worked: one.worked + Math.max(0, now - one.since) } : one))
}

export const tempo = (one: Sottoagente, now: number) => one.worked + (isAttivo(one) ? Math.max(0, now - one.since) : 0)

export function durata(ms: number): string {
  const all = Math.round(ms / 1000)
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60]
  return h > 0 ? `${h} h ${m} min` : m > 0 ? `${m} min ${s} s` : `${s} s`
}

const TIPI: Record<string, string> = { 'general-purpose': 'Generico', claude: 'Generico', Explore: 'Ricerca nei file', Plan: 'Progetto', fork: 'Copia di questa sessione', 'web-fetch': 'Pagine web', teammate: 'Compagno' }
export const tipoOf = (type: string) => TIPI[type] ?? type.replace(/^[^:]*:/, '')

/** «claude-sonnet-5-6» -> «Sonnet 5.6». */
export function modelloOf(id: string): string {
  const found = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(id)
  if (!found) return id.replace(/^claude-/, '').replace(/\[.*$/, '')
  return `${found[1]!.charAt(0).toUpperCase()}${found[1]!.slice(1).toLowerCase()} ${found[2]}${found[3] ? `.${found[3]}` : ''}`
}
const IMPEGNO: Record<string, string> = { low: 'basso', medium: 'medio', high: 'alto', xhigh: 'molto alto', max: 'massimo' }

export function dettagli(one: Sottoagente, crew: readonly Sottoagente[]): string {
  const boss = crew.find(other => other.id === one.parent)
  return [
    tipoOf(one.type), modelloOf(one.model), one.effort !== '' && `impegno ${IMPEGNO[one.effort] ?? one.effort}`,
    one.steps > 0 && `${one.steps} ${one.steps === 1 ? 'passaggio' : 'passaggi'}`,
    one.bad > 0 && `${one.bad} non ${one.bad === 1 ? 'riuscito' : 'riusciti'}`,
    boss && `chiamato da «${cut(boss.text, 40)}»`,
  ].filter(Boolean).join('  ·  ')
}

export const quota = (one: Sottoagente) => (one.max > 0 ? Math.min(100, Math.round((one.tokens / one.max) * 100)) : 0)
