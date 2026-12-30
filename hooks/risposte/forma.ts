// Riconosce nel testo di una risposta le parti che si possono disegnare meglio:
// avvisi, tabelle, codice, scelte e procedure. Solo funzioni pure. Quello che non
// e' riconosciuto, o non e' ancora finito, resta Markdown.

export type AvvisoKind = 'info' | 'tip' | 'important' | 'warn' | 'danger'
export type Task = { text: string; isDone: boolean }
export type Pezzo =
  | { kind: 'md'; text: string }
  | { kind: 'avviso'; type: AvvisoKind; text: string; raw: string }
  | { kind: 'tabella'; rows: string[][]; aligns: Align[]; raw: string }
  | { kind: 'codice'; lang: string; code: string; raw: string }
  | { kind: 'scelte'; options: string[]; raw: string }
  | { kind: 'procedura'; tasks: Task[]; raw: string }
export type Align = 'left' | 'right' | 'center' | ''

// ---- Avvisi -----------------------------------------------------------------

const MARK = /^\s*(?:\[!(note|tip|important|warning|caution)\]|(?:\*\*)?(nota|note|suggerimento|consiglio|tip|importante|important|attenzione|warning|pericolo|danger|caution)(?:\*\*\s*:|\s*:(?:\*\*)?))\s*/i
const BY_WORD: Record<string, AvvisoKind> = {
  note: 'info', nota: 'info', tip: 'tip', suggerimento: 'tip', consiglio: 'tip', important: 'important', importante: 'important',
  warning: 'warn', attenzione: 'warn', caution: 'danger', pericolo: 'danger', danger: 'danger',
}

/** Una citazione che e' un avviso: vale la parola coi due punti, non «Nota bene che…». */
export function avvisoOf(lines: readonly string[]): { type: AvvisoKind; text: string } | null {
  const first = lines[0] ?? ''
  const m = MARK.exec(first)
  const type = m && BY_WORD[(m[1] ?? m[2] ?? '').toLowerCase()]
  if (!m || !type) return null
  const rest = first.slice(m[0].length)
  const text = [rest.charAt(0).toUpperCase() + rest.slice(1), ...lines.slice(1)].join('\n').trim()
  return text ? { type, text } : null
}

// ---- Tabelle ----------------------------------------------------------------

/** Le celle di una riga: una barra dentro `codice` o dopo \ non divide. */
export function cellsOf(line: string): string[] {
  const out: string[] = []
  let cell = ''
  let isCode = false
  const s = line.trim().replace(/^\|/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i)
    if (c === '\\' && s.charAt(i + 1) === '|') {
      cell += '|'
      i++
    } else if (c === '|' && !isCode) {
      out.push(cell.trim())
      cell = ''
    } else {
      if (c === '`') isCode = !isCode
      cell += c
    }
  }
  if (cell.trim() || !s.endsWith('|')) out.push(cell.trim())
  return out
}

const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const alignsOf = (line: string): Align[] => cellsOf(line).map(s =>
  s.startsWith(':') && s.endsWith(':') ? 'center' : s.endsWith(':') ? 'right' : s.startsWith(':') ? 'left' : '')

/** Il testo senza segni di Markdown, per misurare e per copiare. */
export const plain = (text: string): string => text
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/~~(.+?)~~/g, '$1')
  .replace(/`([^`]+)`/g, '$1').replace(/(^|\s)\*([^*\s][^*]*)\*(?=\s|$|[.,;:])/g, '$1$2').trim()

export const tsvOf = (rows: readonly string[][]): string => rows.map(row => row.map(cell => plain(cell).replace(/\s+/g, ' ')).join('\t')).join('\n')

/** «1.234,5», «12 %», «€ 45», «3,2 GB»: il valore; null per IP, versioni, date e codici. */
export function numberOf(text: string): number | null {
  const m = /^([-+−]?)\s*(?:[€$£]\s*)?(\d{1,3}(?:[. ']\d{3})+|\d+)(?:[,.](\d+))?\s*(?:%|€|\$|£|[kKMGT]?B|ms|s|min|h|gg|giorni|ore|°C?|x|×|pz|kWh?|W|Mbps|Gbps)?$/u.exec(plain(text).replace(/[\u00a0\u202f]/g, ' '))
  if (!m) return null
  const n = Number(`${(m[2] ?? '').replace(/[. ']/g, '')}${m[3] ? `.${m[3]}` : ''}`)
  return Number.isFinite(n) ? (m[1] && m[1] !== '+' ? -n : n) : null
}

const NOT_AMOUNT = /(^|[^\p{L}])(anno|year|id|codice|code|cod|n[°º.]?|num(ero)?|porta|porte|port|versione|version|ver|ip|vlan|cap|tel|telefono|interno|ext|ordine|order|ticket|matricola|serial|seriale|build|data|passo|priorità)($|[^\p{L}])/iu

export type Stato = 'ok' | 'bad' | 'warn' | 'off'
const LEAD = /^(✅|✔️?|✓|🟢|❌|✗|✖️?|🔴|⛔|⚠️?|🟡|🟠|⚪|⚫)\s*/u
// Sì e No restano senza colore: «Scaduto: Sì» in verde direbbe il contrario.
const STATES: readonly (readonly [RegExp, Stato])[] = [
  [/^(ok|attiv[oaie]|online|on|up|funziona|fatt[oa]|completat[oa]|riuscit[oa]|superat[oa]|aggiornat[oa]|risolt[oa]|abilitat[oa]|acces[oa]|conness[oa]|valid[oa]|pass|passed|success|done|active|enabled|running|healthy)$/i, 'ok'],
  [/^(ko|errore|error|offline|down|fallit[oa]|failed|fail|guast[oa]|scadut[oa]|critic[oa]|bloccat[oa]|non funziona|mancante|disconness[oa]|non valid[oa]|stopped|missing|expired)$/i, 'bad'],
  [/^(attenzione|warning|avviso|in attesa|pending|da fare|parziale|in corso|lent[oa]|da verificare|in scadenza|degradat[oa]|todo|partial)$/i, 'warn'],
  [/^(n\/d|n\/a|off|disabilitat[oa]|spent[oa]|sconosciut[oa]|disabled|unknown|nessuno)$/i, 'off'],
]
const BY_MARK: readonly (readonly [RegExp, Stato])[] = [[/^(✅|✔|✓|🟢)/u, 'ok'], [/^(❌|✗|✖|🔴|⛔)/u, 'bad'], [/^(⚠|🟡|🟠)/u, 'warn'], [/^(⚪|⚫)/u, 'off']]

export function statoOf(cell: string): { type: Stato; text: string } | null {
  const s = plain(cell)
  if (!s || s.length > 26) return null
  const text = s.replace(LEAD, '')
  const type = STATES.find(([re]) => re.test(text))?.[1] ?? (text === '' ? BY_MARK.find(([re]) => re.test(s))?.[1] : undefined)
  return type ? { type, text } : null
}

export type Colonna = { align: Align; isNumber: boolean; bars: (number | null)[] | null; chars: number }

/** Come si disegna ogni colonna: allineamento, quota di ogni valore sul massimo, larghezza in caratteri. */
export function colonneOf(rows: readonly string[][], aligns: readonly Align[]): Colonna[] {
  const [head = [], ...body] = rows
  return head.map((title, c) => {
    const values = body.map(row => row[c] ?? '')
    const filled = values.filter(v => !/^[-—]?$/.test(plain(v)))
    const nums = values.map(numberOf)
    const known = nums.filter((n): n is number => n !== null)
    const isNumber = c > 0 && filled.length > 0 && known.length >= Math.ceil(filled.length * 0.8)
    const max = Math.max(0, ...known)
    const isYears = known.every(n => Number.isInteger(n) && n >= 1900 && n <= 2100)
    const hasBars = isNumber && known.length >= 3 && !isYears && max > 0 && known.every(n => n >= 0) && !NOT_AMOUNT.test(plain(title))
    const lengths = [title, ...values].map(v => plain(v).length)
    const word = Math.max(...[title, ...values].map(v => Math.max(0, ...plain(v).split(/\s+/).map(w => w.length))))
    return {
      align: aligns[c] || (isNumber ? 'right' : 'left'),
      isNumber,
      bars: hasBars ? nums.map(n => (!n ? null : Math.max(2, Math.round((n / max) * 100)))) : null,
      chars: Math.max(5, Math.min(34, Math.max(...lengths)), Math.min(word, 40)),
    }
  })
}

/** Le larghezze in percentuale intera: la loro somma e' 100. */
export function percentsOf(columns: readonly Colonna[]): number[] {
  const total = columns.reduce((sum, one) => sum + one.chars + 2, 0)
  const out = columns.map(one => Math.floor(((one.chars + 2) / total) * 100))
  const widest = out.indexOf(Math.max(...out))
  return out.map((one, i) => (i === widest ? one + 100 - out.reduce((a, b) => a + b, 0) : one))
}

// ---- Codice, scelte, procedure ------------------------------------------------

const FIELD = /\{\{\s*([\p{L}\p{N}_ .-]{1,30}?)\s*(?:\|([^{}\n]{0,60}))?\}\}/gu
export type Campo = { name: string; example: string }

export function campiOf(code: string): Campo[] {
  const out: Campo[] = []
  for (const m of code.matchAll(FIELD)) {
    const name = (m[1] ?? '').trim()
    if (name && !out.some(one => one.name.toLowerCase() === name.toLowerCase())) out.push({ name, example: (m[2] ?? '').trim() })
  }
  return out.slice(0, 12)
}

/** Il codice coi valori scritti; un campo vuoto resta {{Nome}} e si conta in `missing`. */
export function riempi(code: string, values: Readonly<Record<string, string>>): { code: string; missing: number } {
  const missing = new Set<string>()
  const filled = code.replace(FIELD, (whole: string, raw: string) => {
    const value = (values[raw.trim().toLowerCase()] ?? '').trim()
    if (!value) missing.add(raw.trim().toLowerCase())
    return value || whole
  })
  return { code: filled, missing: missing.size }
}

export function scelteOf(body: readonly string[]): string[] {
  const out = body.map(line => line.trim().replace(/^(?:[-*•]|\d{1,2}[.)])\s+/, '').trim()).filter(line => line && line.length <= 120)
  return out.length >= 2 ? out.slice(0, 6) : []
}

const EXTENSIONS: Record<string, string> = {
  powershell: 'ps1', ps1: 'ps1', pwsh: 'ps1', bash: 'sh', sh: 'sh', shell: 'sh', zsh: 'sh', cmd: 'cmd', bat: 'bat', batch: 'bat',
  python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', tsx: 'tsx', jsx: 'jsx', json: 'json', yaml: 'yml', yml: 'yml',
  html: 'html', css: 'css', sql: 'sql', xml: 'xml', csv: 'csv', ini: 'ini', toml: 'toml', markdown: 'md', md: 'md', csharp: 'cs', cs: 'cs',
  java: 'java', go: 'go', rust: 'rs', php: 'php', ruby: 'rb', vbs: 'vbs', reg: 'reg',
}
const WINDOWS = new Set(['ps1', 'cmd', 'bat', 'reg', 'vbs'])

export type Programma = 'powershell' | 'cmd' | 'bash' | 'python' | 'node'
const PROGRAMS: Record<string, Programma> = { ps1: 'powershell', cmd: 'cmd', bat: 'cmd', sh: 'bash', py: 'python', js: 'node' }

/** Il programma che esegue un blocco; undefined per dati, configurazioni e testo. */
export const programmaOf = (lang: string): Programma | undefined => PROGRAMS[EXTENSIONS[lang.toLowerCase()] ?? '']

/** Il file da salvare: PowerShell 5 legge gli accenti solo col BOM, e gli script di Windows vogliono CRLF. */
export function fileOf(code: string, lang: string): { extension: string; text: string } {
  const extension = EXTENSIONS[lang.toLowerCase()] ?? 'txt'
  const text = WINDOWS.has(extension) ? `${code.replace(/\r?\n/g, '\r\n')}\r\n` : `${code}\n`
  return { extension, text: extension === 'ps1' ? `\ufeff${text}` : text }
}

// ---- Divisione ----------------------------------------------------------------

const TASK = /^(?:[-*+]|\d{1,3}[.)])\s+\[( |x|X)\]\s+(.*)$/

/** I pezzi della risposta nell'ordine. Solo blocchi a inizio riga: dentro un elenco restano dove sono. */
export function dividi(text: string): Pezzo[] {
  // Coi rimandi in fondo ([1]: https://…) dividere il testo romperebbe i link.
  if (/^ {0,3}\[[^\]]+\]:\s*\S/m.test(text)) return [{ kind: 'md', text }]
  const lines = text.split('\n')
  const at = (i: number) => lines[i] ?? ''
  const out: Pezzo[] = []
  let md: string[] = []
  const push = (piece: Pezzo) => {
    if (md.join('').trim()) out.push({ kind: 'md', text: md.join('\n') })
    md = []
    out.push(piece)
  }
  const raw = (from: number, to: number) => lines.slice(from, to).join('\n')

  for (let i = 0; i < lines.length;) {
    const fence = /^( {0,3})(`{3,}|~{3,})\s*([^\s`]*)/.exec(at(i))
    if (fence) {
      const mark = fence[2] ?? '```'
      const close = new RegExp(`^ {0,3}${mark.charAt(0) === '~' ? '~' : '`'}{${mark.length},}\\s*$`)
      let end = i + 1
      while (end < lines.length && !close.test(at(end))) end++
      const isWhole = end < lines.length && fence[1] === ''
      const body = lines.slice(i + 1, end)
      const lang = (fence[3] ?? '').toLowerCase()
      const options = lang === 'scelte' ? scelteOf(body) : []
      if (isWhole && options.length > 0) push({ kind: 'scelte', options, raw: raw(i, end + 1) })
      else if (isWhole && lang !== 'scelte' && body.join('').trim()) push({ kind: 'codice', lang, code: body.join('\n'), raw: raw(i, end + 1) })
      else md.push(...lines.slice(i, end + 1))
      i = end + 1
      continue
    }

    if (at(i).startsWith('>')) {
      let end = i
      while (end < lines.length && at(end).startsWith('>')) end++
      const found = avvisoOf(lines.slice(i, end).map(line => line.replace(/^> ?/, '')))
      if (found) push({ kind: 'avviso', ...found, raw: raw(i, end) })
      else md.push(...lines.slice(i, end))
      i = end
      continue
    }

    if (at(i).includes('|') && !/^\s{2,}/.test(at(i)) && SEPARATOR.test(at(i + 1)) && at(i + 1).includes('-')) {
      const head = cellsOf(at(i))
      const aligns = alignsOf(at(i + 1))
      let end = i + 2
      while (end < lines.length && at(end).trim() !== '' && at(end).includes('|')) end++
      if (head.length >= 2 && aligns.length === head.length && end > i + 2) {
        const rows = [head, ...lines.slice(i + 2, end).map(line => {
          const cells = cellsOf(line)
          return head.map((_, c) => cells[c] ?? '')
        })]
        push({ kind: 'tabella', rows, aligns, raw: raw(i, end) })
        i = end
        continue
      }
    }

    if (TASK.test(at(i))) {
      const tasks: Task[] = []
      let end = i
      while (end < lines.length) {
        const m = TASK.exec(at(end))
        const last = tasks.at(-1)
        if (m) tasks.push({ isDone: m[1] !== ' ', text: (m[2] ?? '').trim() })
        else if (last && /^\s{2,}\S/.test(at(end)) && !/^\s*(`{3,}|~{3,})/.test(at(end))) last.text += `\n${at(end).trim()}`
        else if (!(at(end).trim() === '' && TASK.test(at(end + 1)))) break
        end++
      }
      if (tasks.length >= 2) {
        push({ kind: 'procedura', tasks, raw: raw(i, end) })
        i = end
        continue
      }
    }

    md.push(at(i))
    i++
  }
  if (md.join('').trim()) out.push({ kind: 'md', text: md.join('\n') })
  return out
}
