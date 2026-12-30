// Che cosa sta facendo Claude, in prima persona, e il testo intero di cio' che e' stato
// eseguito e risposto. Solo calcolo: il disegno e' in registra.tsx.

type Dati = Record<string, unknown>
export type Azione = {
  /** Mentre lavora ("Leggo"), a cose fatte ("Letto"). */
  now: string
  done: string
  what: string
  /** Il comando o la richiesta per esteso, e il suo linguaggio. */
  full: string
  lang?: string
}
export type Chiamata = { tool: string; input: unknown; output?: unknown; isRunning: boolean; isErrored: boolean; isInterrupted: boolean }

const MAX_LINES = 60
const MAX_CHARS = 8000

const nameOf = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path
const cut = (text: string, max = 110) => {
  const line = clean(text).replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}
/** Senza colori da terminale e caratteri di controllo, che farebbero rifiutare il disegno. */
export const clean = (text: string) => text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')

const MEMORIA: Record<string, readonly [string, string]> = {
  cerca: ['Cerco nella memoria', 'Cercato nella memoria'],
  pagina: ['Leggo la memoria', 'Letta la memoria'],
  scrivi: ['Scrivo nella memoria', 'Scritto nella memoria'],
  nota: ['Annoto nella memoria', 'Annotato nella memoria'],
  archivia: ['Archivio dalla memoria', 'Archiviato dalla memoria'],
  controlla: ['Controllo la memoria', 'Controllata la memoria'],
}

/** L'azione di uno strumento conosciuto; undefined per gli altri, che restano come li disegna l'app. */
export function azioneOf(tool: string, raw: unknown): Azione | undefined {
  const input = (raw ?? {}) as Dati
  const of = (name: string) => (typeof input[name] === 'string' ? (input[name] as string) : '')
  const path = of('file_path') || of('notebook_path')
  switch (tool) {
    case 'Read': return { now: 'Leggo', done: 'Letto', what: nameOf(path), full: path }
    case 'Edit': case 'NotebookEdit': return { now: 'Modifico', done: 'Modificato', what: nameOf(path), full: path }
    case 'Write': return { now: 'Scrivo', done: 'Scritto', what: nameOf(path), full: path }
    case 'Bash': case 'PowerShell':
      // Un comando in sottofondo ha nell'app i suoi controlli.
      if (input.run_in_background === true) return undefined
      return { now: 'Eseguo', done: 'Eseguito', what: cut(of('description') || of('command')), full: of('command'), lang: tool === 'Bash' ? 'bash' : 'powershell' }
    case 'Grep': case 'Glob': return { now: 'Cerco', done: 'Cercato', what: cut(of('pattern')), full: of('pattern') + (of('path') ? `\nin ${of('path')}` : '') + (of('glob') ? `\nfile ${of('glob')}` : '') }
    case 'WebSearch': return { now: 'Cerco sul web', done: 'Cercato sul web', what: cut(of('query')), full: of('query') }
    case 'WebFetch': return { now: 'Apro', done: 'Aperto', what: cut(of('url')), full: of('url') + (of('prompt') ? `\n${of('prompt')}` : '') }
    case 'ToolSearch': return { now: 'Cerco uno strumento', done: 'Trovato uno strumento', what: cut(of('query').replace(/^select:/, '')), full: of('query') }
    case 'Skill': return { now: 'Uso l’abilità', done: 'Usata l’abilità', what: of('skill'), full: of('skill') + (of('args') ? `\n${of('args')}` : '') }
  }
  const memory = /^mcp__workbay__memoria_(\w+)$/.exec(tool)
  const words = memory && MEMORIA[memory[1]!]
  if (!words) return undefined
  const what = of('query') || of('title') || of('text')
  return { now: words[0], done: words[1], what: cut(what), full: what }
}

/** True quando la riga la disegniamo noi: strumento conosciuto e risultato che sappiamo mostrare per intero. */
export function isNostro(tool: string, input: unknown, output: unknown): boolean {
  if (!azioneOf(tool, input)) return false
  if (output === null || typeof output !== 'object') return true
  const out = output as Dati
  // Immagini, PDF e comandi passati in sottofondo: l'app li mostra meglio.
  if (typeof out.backgroundTaskId === 'string' || out.isImage === true) return false
  return tool !== 'Read' || out.type === undefined || out.type === 'text' || out.type === 'file_unchanged'
}

/** Il testo di un risultato, com'e' arrivato. */
export function testoOf(tool: string, output: unknown): string {
  if (output === undefined || output === null) return ''
  if (typeof output === 'string') return clean(output)
  const out = output as Dati
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  if (typeof out.stdout === 'string' || typeof out.stderr === 'string') return clean([text(out.stdout), text(out.stderr)].filter(one => one.trim() !== '').join('\n'))
  if (tool === 'Read') return clean(text((out.file as Dati | undefined)?.content))
  if (Array.isArray(out.matches)) return clean(out.matches.map(String).join('\n'))
  if (Array.isArray(out.filenames) && text(out.content) === '') return clean(out.filenames.map(String).join('\n'))
  if (text(out.content) !== '') return clean(text(out.content))
  if (text(out.result) !== '') return clean(text(out.result))
  const parts = Array.isArray(output) ? output : Array.isArray(out.content) ? out.content : undefined
  if (parts?.length && parts.every(one => typeof (one as Dati | null)?.text === 'string')) return clean(parts.map(one => (one as { text: string }).text).join('\n'))
  return clean(JSON.stringify(output, null, 2) ?? '')
}

/** Il testo che entra nella riga aperta, e quante righe restano fuori. */
export function accorcia(text: string): { text: string; left: number } {
  const lines = text.replace(/\s+$/, '').split('\n')
  let kept = lines.slice(0, MAX_LINES).map(line => (line.length > 400 ? `${line.slice(0, 399)}…` : line))
  while (kept.length > 1 && kept.join('\n').length > MAX_CHARS) kept = kept.slice(0, -1)
  return { text: kept.join('\n'), left: lines.length - kept.length }
}

/** La prima riga utile di un errore. */
export const erroreOf = (tool: string, output: unknown): string => {
  const text = testoOf(tool, output).replace(/<\/?[a-z_]+>/g, '')
  const lines = text.split('\n').map(line => line.trim()).filter(line => line !== '' && !/^(?:Error: )?Exit code \d+$/.test(line))
  return cut((lines[0] ?? text).replace(/^Error: /, ''), 160)
}

const GROUPS: readonly (readonly [RegExp, string, string, string])[] = [
  [/^Read$/, 'letto', 'file', 'file'],
  [/^(Edit|NotebookEdit|Write)$/, 'cambiato', 'file', 'file'],
  [/^(Bash|PowerShell)$/, 'eseguito', 'comando', 'comandi'],
  [/^(Grep|Glob)$/, 'cercato', 'volta', 'volte'],
  [/^(WebSearch|WebFetch)$/, 'consultato il web', 'volta', 'volte'],
  [/^mcp__workbay__memoria_/, 'usato la memoria', 'volta', 'volte'],
]

/** «Letto 3 file, eseguito 1 comando». */
export function riassunto(calls: readonly { tool: string }[]): string {
  const parts: string[] = []
  let rest = calls.length
  for (const [match, verb, one, many] of GROUPS) {
    const n = calls.filter(call => match.test(call.tool)).length
    if (n === 0) continue
    rest -= n
    parts.push(`${verb} ${n} ${n === 1 ? one : many}`)
  }
  if (rest > 0) parts.push(`${rest} ${rest === 1 ? 'altro passaggio' : 'altri passaggi'}`)
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
