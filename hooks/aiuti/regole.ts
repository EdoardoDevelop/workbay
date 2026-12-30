// Regole senza modello: che cosa proporre dopo una risposta, e a che punto era una conversazione.
import type { Ripresa } from '../../types'

export type Consiglio = readonly [label: string, text: string]
export const DOPO = 3 * 3600_000

const clip = (text: string, max: number) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}
const words = (markdown: string) => markdown
  .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '')
  .replace(/^\s*(?:\|.*\||#{1,6}\s.*)$/gm, '')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(?:>|[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, '')
  .replace(/[*_`]/g, '')

/** L'ultima domanda lasciata a chi legge, '' se non ce n'e'. */
export const domandaOf = (answer: string): string => {
  const lines = words(answer).split('\n').map(line => line.trim()).filter(Boolean)
  const last = lines.slice(-2).reverse().find(line => line.endsWith('?')) ?? ''
  return clip(last.split(/(?<=[.!?])\s+/).pop() ?? '', 160)
}

/** Al massimo tre richieste pronte; nessuna se la risposta aspetta gia' qualcosa. */
export function consigliOf(turn: { answer: string; files: readonly string[]; reason: string }): Consiglio[] {
  const { answer, files, reason } = turn
  if (reason === 'error') return [['Riprendi', 'Riprendi da dove ti sei fermato.']]
  if (reason !== 'answer' || /^```scelte/m.test(answer) || domandaOf(answer) !== '') return []
  const out: Consiglio[] = []
  if (files.length > 0) {
    out.push(['Controlla il lavoro', 'Ricontrolla le modifiche appena fatte: cerca errori e casi dimenticati, e dimmi che cosa hai provato davvero.'])
    out.push(['Cosa è cambiato', 'Spiegami in parole semplici che cosa hai cambiato e perché.'])
  }
  if (/^```(?:powershell|pwsh|ps1|cmd|bat|bash|sh)\b/im.test(answer)) out.push(['Spiega il comando', 'Spiegami riga per riga l’ultimo comando e che rischi ha.'])
  if ((answer.match(/^\s*\|.*\|\s*$/gm) ?? []).length >= 5) out.push(['Metti in Excel', 'Metti l’ultima tabella in un file Excel.'])
  if (new Set(answer.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? []).size >= 3 && !/^```(?:mermaid|dot)/m.test(answer)) out.push(['Fai uno schema', 'Disegna lo schema della rete di cui abbiamo parlato.'])
  if (words(answer).length > 2500) out.push(['In tre righe', 'Riassumi la tua ultima risposta in tre righe.'])
  return out.slice(0, 3)
}

export const ripresaOf = (at: number, question: string, answer: string, files: readonly string[]): Ripresa => ({
  at,
  question: clip(question, 140),
  answer: clip(words(answer).split(/(?<=[.!?])\s|\n/).map(one => one.trim()).find(one => one.length > 8) ?? '', 160),
  open: domandaOf(answer),
  files: files.map(file => file.split(/[\\/]/).pop() ?? file).slice(-4),
})

/** «da 5 ore», «da 2 giorni». */
export function fermaDa(ms: number): string {
  const hours = Math.max(1, Math.round(ms / 3600_000))
  if (hours < 48) return hours === 1 ? 'da un’ora' : `da ${hours} ore`
  return `da ${Math.round(hours / 24)} giorni`
}

export const citazione = (text: string) => `${text.trim().slice(0, 4000).split(/\r?\n/).map(line => `> ${line}`.trimEnd()).join('\n')}\n\n`
