// Trova i documenti nei messaggi della sessione: consegnati, creati, allegati e letti. Solo calcolo.
import type { Documento } from '../../types'

type Uso = { tool?: string; name?: string; input?: unknown; text?: string; isError?: boolean }
export type Messaggio = { role: 'user' | 'assistant'; text: string; toolUses?: readonly Uso[]; toolResults?: readonly unknown[] }

const EXT = 'pdf|docx?|odt|rtf|xlsx?|ods|csv|tsv|pptx?|odp|md|txt|html?|png|jpe?g|webp|gif|svg|eml|msg'
const DOCUMENTO = new RegExp(`\\.(${EXT})$`, 'i')
/** Un percorso di Windows scritto in un testo, fino all'estensione. */
const PERCORSO = new RegExp(`[A-Za-z]:[\\\\/][^\\n"'<>|*?\`\\],;:]*?\\.(?:${EXT})(?![\\w.])`, 'gi')
const PAGINA = /https:\/\/claude\.ai\/[\w/-]*artifacts?\/[\w-]+/g
/** Strumenti di altri che producono un documento e ne scrivono il percorso o l'indirizzo nella risposta. */
const PRODUCE = /(create|write|pdf|export|publish|merge|save|edit)/i

export const isPagina = (path: string) => path.startsWith('https://')
export const isDocumento = (path: string) => DOCUMENTO.test(path)
/** Cio' che si puo' aprire col suo programma: mai qualcosa che si esegue o che porta con se' macro. */
export const siApre = (path: string) => isPagina(path) || isDocumento(path)
export function nomeOf(path: string): string {
  if (isPagina(path)) return `Pagina ${path.split('/').pop()!.slice(0, 8)}`
  const pasted = /\\images\\(\d+)\.\w+$/.exec(path)
  return pasted ? `Immagine incollata ${pasted[1]}` : (path.split(/[\\/]/).pop() ?? path)
}
export const cartellaOf = (path: string) => (isPagina(path) ? 'claude.ai' : /\\images\\\d+\.\w+$/.test(path) ? '' : (path.split(/[\\/]/).slice(-2, -1)[0] ?? ''))
export const chiaveOf = (path: string) => (isPagina(path) ? path : path.toLowerCase())

/** Il percorso intero, con le barre di Windows; vuoto se non lo e'. */
export function normale(raw: string, cwd: string): string {
  let path = raw.trim().replace(/^["']|["']$/g, '')
  if (/^https:\/\//.test(path)) return new RegExp(PAGINA.source).test(path) ? path : ''
  if (/[\u0000-\u001f<>|*?"]/.test(path) || path === '') return ''
  if (!/^[A-Za-z]:[\\/]/.test(path) && !/^\\\\/.test(path)) path = cwd === '' ? '' : `${cwd}/${path}`
  path = path.replace(/\//g, '\\')
  const parts: string[] = []
  for (const part of path.split('\\')) {
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  }
  return parts.join('\\')
}

/** File di servizio di Claude Code: risposte lunghe degli strumenti e simili. */
const DI_SERVIZIO = /\\(tool-results|\.claude\\projects\\[^\\]+\\[^\\]+\.jsonl)/i

const FORZA = { letto: 0, creato: 1, allegato: 2, consegnato: 3, aggiunto: 4 }

/** L'elenco aggiornato, dal piu' vecchio. Cio' che era gia' noto resta, anche se un riassunto ha tolto i messaggi. */
export function trova(before: readonly Documento[], messages: readonly Messaggio[], cwd: string): Documento[] {
  const found = new Map<string, Documento>()
  const add = (raw: string, kind: Documento['kind'], isAny = false) => {
    const path = normale(raw, cwd)
    if (path === '' || DI_SERVIZIO.test(path) || !(isAny || isPagina(path) || isDocumento(path))) return
    const key = chiaveOf(path)
    const old = found.get(key)
    found.delete(key)
    found.set(key, { path, kind: old && FORZA[old.kind] > FORZA[kind] ? old.kind : kind })
  }
  for (const one of messages) {
    if (one.role === 'user' && (one.toolResults?.length ?? 0) === 0) {
      const text = one.text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
      // Il riassunto e le istruzioni di un'abilita' li scrive il motore: i percorsi li' dentro non sono allegati.
      if (!/^\s*(This session is being continued|Base directory for this skill|<command-|<task-notification)/.test(text)) for (const path of text.match(PERCORSO) ?? []) add(path, 'allegato')
    }
    for (const use of one.toolUses ?? []) {
      if (use.isError === true) continue
      const tool = use.tool ?? use.name ?? ''
      const input = (use.input ?? {}) as Record<string, unknown>
      const file = typeof input.file_path === 'string' ? input.file_path : ''
      if (tool === 'SendUserFile' && Array.isArray(input.files)) for (const path of input.files) add(String(path), 'consegnato', true)
      else if ((tool === 'Write' || tool === 'Edit') && file !== '') add(file, 'creato')
      else if (tool === 'Read' && file !== '') add(file, 'letto')
      else if (tool.startsWith('mcp__') && PRODUCE.test(tool.split('__').pop() ?? '')) {
        for (const path of [...((use.text ?? '').match(PAGINA) ?? []), ...((use.text ?? '').match(PERCORSO) ?? [])].slice(0, 5)) add(path.replace(/\\\\/g, '\\'), 'creato')
      }
    }
  }
  const kept = before.filter(one => !found.has(chiaveOf(one.path)))
  const old = new Map(before.map(one => [chiaveOf(one.path), one]))
  const fresh = [...found].map(([key, one]): Documento => {
    const was = old.get(key)
    return was ? { ...was, kind: FORZA[was.kind] > FORZA[one.kind] ? was.kind : one.kind } : one
  })
  const all = [...kept, ...fresh]
  // Oltre 300 cadono i piu' vecchi, mai quelli fissati.
  const extra = all.length - 300
  let dropped = 0
  return extra <= 0 ? all : all.filter(one => one.isPinned || dropped++ >= extra)
}

/** Che cosa si vede: fissati in alto, poi gli altri dal piu' recente; i soli letti a parte. */
export function dividi(docs: readonly Documento[], query: string): { fissati: Documento[]; altri: Documento[]; letti: Documento[] } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = docs.filter(one => !one.isHidden && words.every(word => one.path.toLowerCase().includes(word)))
  const free = shown.filter(one => !one.isPinned).reverse()
  return { fissati: shown.filter(one => one.isPinned), altri: free.filter(one => one.kind !== 'letto'), letti: free.filter(one => one.kind === 'letto') }
}
